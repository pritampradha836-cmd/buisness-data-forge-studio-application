import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Trash2,
  Edit3,
  Check,
  X,
  ArrowUpDown,
  Code2,
  Sparkles,
  Upload,
  AlertCircle,
  AlertTriangle,
} from 'lucide-react';
import type { CellValue, ColumnType, DataRecord, UserTable } from '../types/data';
import {
  applyStructuredQuery,
  coerceCellValue,
  computeTableAnalytics,
  downloadTextFile,
  exportTableToCsv,
  exportTableToSqlDdl,
  generateId,
  type StructuredFilter,
} from '../lib/analytics';
import { GoogleWorkspaceActionBar, type GoogleBridgeProps } from './GoogleWorkspaceActionBar';

interface DatabaseManagerProps {
  tables: UserTable[];
  activeTable: UserTable | null;
  onSelectTable: (id: string) => void;
  onUpdateTable: (updated: UserTable) => void;
  onDeleteTable: (id: string) => void;
  onOpenImport: () => void;
  googleBridge?: GoogleBridgeProps;
}

export const DatabaseManager: React.FC<DatabaseManagerProps> = ({
  tables,
  activeTable,
  onSelectTable,
  onUpdateTable,
  onDeleteTable,
  onOpenImport,
  googleBridge,
}) => {
  const [subTab, setSubTab] = useState<'records' | 'heatmap' | 'schema' | 'sql'>('records');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortCol, setSortCol] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Heatmap visualization controls
  const [heatmapMode, setHeatmapMode] = useState<'combined' | 'high' | 'anomalies'>('combined');
  const [zThreshold, setZThreshold] = useState<number>(2.0);
  const [onlyAnomalyRows, setOnlyAnomalyRows] = useState(false);
  const [inspectedCell, setInspectedCell] = useState<{
    rowIndex: number;
    rowLabel: string;
    column: string;
    value: number;
    normalized: number;
    zScore: number;
    mean: number;
    stdDev: number;
    min: number;
    max: number;
    isAnomaly: boolean;
    isHighValue: boolean;
  } | null>(null);

  // Natural Language to Structured Query state
  const [nlQuery, setNlQuery] = useState('');
  const [nlLoading, setNlLoading] = useState(false);
  const [nlError, setNlError] = useState<string | null>(null);
  const [activeNlPlan, setActiveNlPlan] = useState<{
    explanation: string;
    filters: StructuredFilter[];
    sortBy?: string;
    sortDir?: string;
    aggregateColumn?: string;
    aggregateFn?: string;
  } | null>(null);

  // Add Record form state
  const [showAddRow, setShowAddRow] = useState(false);
  const [newRowDraft, setNewRowDraft] = useState<Record<string, string>>({});

  // Inline Edit Row state
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Record<string, string>>({});

  // Add Column state
  const [newColName, setNewColName] = useState('');
  const [newColType, setNewColType] = useState<ColumnType>('string');

  // Pagination & delete confirmation
  const [page, setPage] = useState(0);
  const [confirmDeleteTable, setConfirmDeleteTable] = useState(false);
  const PAGE_SIZE = 50;

  const analytics = useMemo(() => (activeTable ? computeTableAnalytics(activeTable) : null), [activeTable]);

  const filteredRows = useMemo(() => {
    if (!activeTable) return [];
    let rows = activeTable.rows;

    if (activeNlPlan) {
      rows = applyStructuredQuery(rows, activeNlPlan.filters, activeNlPlan.sortBy, activeNlPlan.sortDir);
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      rows = rows.filter((row) =>
        activeTable.columns.some((c) => String(row[c.name] ?? '').toLowerCase().includes(q))
      );
    }

    if (sortCol) {
      const dir = sortDir === 'asc' ? 1 : -1;
      rows = [...rows].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        if (av === bv) return 0;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
        return String(av).localeCompare(String(bv)) * dir;
      });
    }

    return rows;
  }, [activeTable, activeNlPlan, searchTerm, sortCol, sortDir]);

  const nlAggregateResult = useMemo(() => {
    if (!activeNlPlan?.aggregateColumn || !activeNlPlan?.aggregateFn) return null;
    const nums = filteredRows
      .map((r) => Number(r[activeNlPlan.aggregateColumn!]))
      .filter((n) => Number.isFinite(n));
    if (nums.length === 0) return null;
    const fn = activeNlPlan.aggregateFn.toLowerCase();
    if (fn === 'sum') return { label: `SUM(${activeNlPlan.aggregateColumn})`, value: nums.reduce((a, b) => a + b, 0) };
    if (fn === 'avg' || fn === 'mean')
      return { label: `AVG(${activeNlPlan.aggregateColumn})`, value: nums.reduce((a, b) => a + b, 0) / nums.length };
    if (fn === 'min') return { label: `MIN(${activeNlPlan.aggregateColumn})`, value: Math.min(...nums) };
    if (fn === 'max') return { label: `MAX(${activeNlPlan.aggregateColumn})`, value: Math.max(...nums) };
    if (fn === 'count') return { label: `COUNT(${activeNlPlan.aggregateColumn})`, value: nums.length };
    return null;
  }, [activeNlPlan, filteredRows]);

  // Compute numeric heatmap profiles & cell stats over the active filtered rows
  const heatmapData = useMemo(() => {
    if (!activeTable || !analytics) {
      return {
        numericCols: [] as string[],
        labelCol: null as string | null,
        colStats: new Map<string, { min: number; max: number; mean: number; stdDev: number }>(),
        rows: [] as {
          rowId: string;
          rowIndex: number;
          rowLabel: string;
          hasAnomaly: boolean;
          cells: Record<
            string,
            {
              value: number | null;
              normalized: number;
              zScore: number;
              isAnomaly: boolean;
              isSevereAnomaly: boolean;
              isHighValue: boolean;
            }
          >;
        }[],
        totalNumericCells: 0,
        highValueCells: 0,
        anomalyCells: 0,
      };
    }

    const numericCols = analytics.numericColumns;
    const labelCol =
      activeTable.columns.find((c) => c.type === 'string' || c.type === 'category' || c.type === 'date')?.name ??
      null;

    const colStats = new Map<string, { min: number; max: number; mean: number; stdDev: number }>();
    for (const p of analytics.profiles) {
      if (p.type === 'number' && p.min !== undefined && p.max !== undefined && p.mean !== undefined) {
        colStats.set(p.name, {
          min: p.min,
          max: p.max,
          mean: p.mean,
          stdDev: p.stdDev ?? 0,
        });
      }
    }

    let totalNumericCells = 0;
    let highValueCells = 0;
    let anomalyCells = 0;

    const rows = filteredRows.slice(0, 120).map((row, idx) => {
      const cells: Record<
        string,
        {
          value: number | null;
          normalized: number;
          zScore: number;
          isAnomaly: boolean;
          isSevereAnomaly: boolean;
          isHighValue: boolean;
        }
      > = {};
      let hasAnomaly = false;

      for (const col of numericCols) {
        const raw = row[col];
        const num = typeof raw === 'number' ? raw : Number(raw);
        const stats = colStats.get(col);
        if (raw === null || raw === undefined || raw === '' || !Number.isFinite(num) || !stats) {
          cells[col] = {
            value: null,
            normalized: 0,
            zScore: 0,
            isAnomaly: false,
            isSevereAnomaly: false,
            isHighValue: false,
          };
          continue;
        }

        totalNumericCells += 1;
        const span = stats.max - stats.min;
        const normalized = span > 1e-12 ? (num - stats.min) / span : 0.5;
        const zScore = stats.stdDev > 1e-9 ? (num - stats.mean) / stats.stdDev : 0;
        const absZ = Math.abs(zScore);
        const isAnomaly = absZ >= zThreshold;
        const isSevereAnomaly = absZ >= zThreshold + 1;
        const isHighValue = normalized >= 0.8;

        if (isAnomaly) {
          anomalyCells += 1;
          hasAnomaly = true;
        }
        if (isHighValue) {
          highValueCells += 1;
        }

        cells[col] = {
          value: num,
          normalized,
          zScore: Number(zScore.toFixed(2)),
          isAnomaly,
          isSevereAnomaly,
          isHighValue,
        };
      }

      const rawLabel = labelCol && row[labelCol] !== null && row[labelCol] !== undefined ? String(row[labelCol]) : '';
      return {
        rowId: row._id,
        rowIndex: idx + 1,
        rowLabel: rawLabel ? `#${idx + 1} · ${rawLabel}` : `#${idx + 1}`,
        hasAnomaly,
        cells,
      };
    });

    return {
      numericCols,
      labelCol,
      colStats,
      rows: onlyAnomalyRows ? rows.filter((r) => r.hasAnomaly) : rows,
      totalNumericCells,
      highValueCells,
      anomalyCells,
    };
  }, [activeTable, analytics, filteredRows, zThreshold, onlyAnomalyRows]);

  if (tables.length === 0 || !activeTable || !analytics) {
    return (
      <div className="space-y-5">
        {googleBridge && (
          <GoogleWorkspaceActionBar
            bridge={googleBridge}
            title="Import Database Table from Google Drive or Sheets"
            actions={['driveImport', 'firestoreSync']}
            compact
          />
        )}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Database Management System
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 max-w-md mx-auto leading-relaxed">
            No user tables exist yet. Create your own relational schema, import a CSV/JSON file, or pick a live Google Sheet from Drive to inspect columns, run natural-language queries, and perform full CRUD operations.
          </p>
          <button
            type="button"
            onClick={onOpenImport}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Create or Import First Table
          </button>
        </div>
      </div>
    );
  }

  const handleRunNlQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlQuery.trim()) return;
    setNlLoading(true);
    setNlError(null);
    try {
      const res = await fetch('/api/ai/nl-query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: nlQuery,
          columns: activeTable.columns.map((c) => `${c.name} (${c.type})`),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Natural language query failed.');
      setActiveNlPlan({
        explanation: data.explanation || 'Applied query filters.',
        filters: Array.isArray(data.filters) ? data.filters : [],
        sortBy: data.sortBy || undefined,
        sortDir: data.sortDir || undefined,
        aggregateColumn: data.aggregateColumn || undefined,
        aggregateFn: data.aggregateFn || undefined,
      });
      setPage(0);
    } catch (err) {
      setNlError(err instanceof Error ? err.message : 'Unable to execute query.');
    } finally {
      setNlLoading(false);
    }
  };

  const handleAddRecord = (e: React.FormEvent) => {
    e.preventDefault();
    const rec: DataRecord = { _id: generateId('row') };
    for (const col of activeTable.columns) {
      rec[col.name] = coerceCellValue(newRowDraft[col.name] ?? null, col.type);
    }
    onUpdateTable({
      ...activeTable,
      rows: [rec, ...activeTable.rows],
      updatedAt: new Date().toISOString(),
    });
    setNewRowDraft({});
    setShowAddRow(false);
  };

  const startEditRow = (row: DataRecord) => {
    setEditingRowId(row._id);
    const draft: Record<string, string> = {};
    for (const col of activeTable.columns) {
      draft[col.name] = row[col.name] === null || row[col.name] === undefined ? '' : String(row[col.name]);
    }
    setEditDraft(draft);
  };

  const saveEditRow = (rowId: string) => {
    const nextRows = activeTable.rows.map((r) => {
      if (r._id !== rowId) return r;
      const updated: DataRecord = { _id: r._id };
      for (const col of activeTable.columns) {
        updated[col.name] = coerceCellValue(editDraft[col.name] ?? null, col.type);
      }
      return updated;
    });
    onUpdateTable({
      ...activeTable,
      rows: nextRows,
      updatedAt: new Date().toISOString(),
    });
    setEditingRowId(null);
  };

  const deleteRow = (rowId: string) => {
    onUpdateTable({
      ...activeTable,
      rows: activeTable.rows.filter((r) => r._id !== rowId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddColumn = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed) return;
    if (activeTable.columns.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) return;
    onUpdateTable({
      ...activeTable,
      columns: [...activeTable.columns, { name: trimmed, type: newColType }],
      rows: activeTable.rows.map((r) => ({ ...r, [trimmed]: null })),
      updatedAt: new Date().toISOString(),
    });
    setNewColName('');
  };

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedRows = filteredRows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const sqlDdl = exportTableToSqlDdl(activeTable);

  return (
    <div className="space-y-5">
      {googleBridge && (
        <GoogleWorkspaceActionBar
          bridge={googleBridge}
          title="Google Drive, Sheets & Firebase Sync"
          subtitle="Import live sheets via Google Picker, export the active filtered grid to Google Sheets, publish SQL DDL to Docs, or sync metadata to Firebase."
          actions={['driveImport', 'sheetsExport', 'docsReport', 'firestoreSync']}
          tableToExport={{
            ...activeTable,
            rows: filteredRows,
          }}
          getReportContent={() => ({
            title: `Database Schema & DDL — ${activeTable.name}`,
            subtitle: `${activeTable.rows.length.toLocaleString()} rows · ${activeTable.columns.length} columns`,
            body: [
              `DATABASE SCHEMA SPECIFICATION: ${activeTable.name}`,
              `Total Rows: ${activeTable.rows.length} (Filtered View: ${filteredRows.length})`,
              `Completeness: ${analytics.completeness}% | Outliers: ${analytics.anomalies.length}`,
              '',
              'SQL DDL:',
              sqlDdl,
            ].join('\n'),
          })}
          compact
        />
      )}
      {/* Table Switcher & Actions Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <select
            value={activeTable.id}
            onChange={(e) => {
              onSelectTable(e.target.value);
              setActiveNlPlan(null);
              setSortCol('');
              setPage(0);
              setConfirmDeleteTable(false);
            }}
            className="px-3 py-1.5 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            {tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.rows.length.toLocaleString()} rows)
              </option>
            ))}
          </select>

          <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['records', 'heatmap', 'schema', 'sql'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setSubTab(tab);
                  setInspectedCell(null);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  subTab === tab
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab === 'records'
                  ? 'Data Grid'
                  : tab === 'heatmap'
                    ? 'Heatmap'
                    : tab === 'schema'
                      ? 'Schema & Profiling'
                      : 'SQL DDL'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddRow((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Insert Record
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                exportTableToCsv(activeTable),
                `${activeTable.name.replace(/\s+/g, '_').toLowerCase()}.csv`,
                'text/csv'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          {confirmDeleteTable ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onDeleteTable(activeTable.id);
                  setConfirmDeleteTable(false);
                }}
                className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteTable(false)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteTable(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Table
            </button>
          )}
        </div>
      </div>

      {/* Natural Language Query Bar */}
      {(subTab === 'records' || subTab === 'heatmap') && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <form onSubmit={handleRunNlQuery} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={nlQuery}
                onChange={(e) => setNlQuery(e.target.value)}
                placeholder="Ask in plain English to filter, sort, or aggregate this table..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={nlLoading || !nlQuery.trim()}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {nlLoading ? 'Translating...' : 'Run NLP Query'}
            </button>
            {activeNlPlan && (
              <button
                type="button"
                onClick={() => {
                  setActiveNlPlan(null);
                  setNlQuery('');
                }}
                className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Clear Filter
              </button>
            )}
          </form>

          {nlError && (
            <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{nlError}</span>
            </div>
          )}

          {activeNlPlan && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="text-slate-600 dark:text-slate-300">
                <span className="font-medium text-slate-900 dark:text-slate-100">Applied Query: </span>
                {activeNlPlan.explanation}
                <span className="text-slate-400 mx-1.5">·</span>
                <span className="font-mono tabular-nums">{filteredRows.length.toLocaleString()} matching rows</span>
              </div>
              {nlAggregateResult && (
                <div className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                  {nlAggregateResult.label} = {nlAggregateResult.value.toLocaleString(undefined, { maximumFractionDigits: 3 })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Insert Record Drawer */}
      {showAddRow && (
        <form
          onSubmit={handleAddRecord}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Insert New Record into {activeTable.name}
            </h3>
            <button
              type="button"
              onClick={() => setShowAddRow(false)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {activeTable.columns.map((col) => (
              <div key={col.name}>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  {col.name} <span className="font-mono text-slate-400">({col.type})</span>
                </label>
                <input
                  type={col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : 'text'}
                  step="any"
                  value={newRowDraft[col.name] ?? ''}
                  onChange={(e) => setNewRowDraft((prev) => ({ ...prev, [col.name]: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddRow(false)}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              Save Record
            </button>
          </div>
        </form>
      )}

      {/* Subtab Content */}
      {subTab === 'records' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(0);
                }}
                placeholder="Search across all columns..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Showing {pagedRows.length} of {filteredRows.length.toLocaleString()} records
            </div>
          </div>

          {pagedRows.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {activeTable.rows.length === 0
                ? 'No records in this table yet. Click "Insert Record" above to add your first row.'
                : 'No records match your current search or filter criteria.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
                    {activeTable.columns.map((col) => (
                      <th
                        key={col.name}
                        className={`px-4 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap ${
                          col.type === 'number' ? 'text-right' : 'text-left'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (sortCol === col.name) {
                              setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                            } else {
                              setSortCol(col.name);
                              setSortDir('asc');
                            }
                          }}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                        >
                          <span>{col.name}</span>
                          <ArrowUpDown className="w-3 h-3 text-slate-400" />
                        </button>
                      </th>
                    ))}
                    <th className="px-4 py-2.5 text-xs font-medium text-slate-500 text-right w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {pagedRows.map((row) => {
                    const isEditing = editingRowId === row._id;
                    return (
                      <tr
                        key={row._id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        {activeTable.columns.map((col) => {
                          const val: CellValue = row[col.name];
                          return (
                            <td
                              key={col.name}
                              className={`px-4 py-2.5 whitespace-nowrap max-w-[240px] truncate ${
                                col.type === 'number'
                                  ? 'text-right font-mono tabular-nums text-slate-900 dark:text-slate-100'
                                  : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editDraft[col.name] ?? ''}
                                  onChange={(e) =>
                                    setEditDraft((prev) => ({ ...prev, [col.name]: e.target.value }))
                                  }
                                  className="w-full min-w-[90px] px-2 py-1 text-xs rounded border border-blue-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                                />
                              ) : val === null || val === undefined ? (
                                <span className="text-slate-400 italic">null</span>
                              ) : (
                                String(val)
                              )}
                            </td>
                          );
                        })}
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => saveEditRow(row._id)}
                                className="p-1 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded"
                                aria-label="Save row"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingRowId(null)}
                                className="p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded"
                                aria-label="Cancel edit"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditRow(row)}
                                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 rounded"
                                aria-label="Edit row"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteRow(row._id)}
                                className="p-1 text-slate-400 hover:text-red-600 rounded"
                                aria-label="Delete row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Page {safePage + 1} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => setPage(Math.max(0, safePage - 1))}
                  className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-300"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage(Math.min(totalPages - 1, safePage + 1))}
                  className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-300"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'heatmap' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {/* Heatmap Header & Controls */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Numeric Intensity & Anomaly Heatmap
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                {heatmapData.numericCols.length} numeric columns · {heatmapData.totalNumericCells.toLocaleString()} cells ·{' '}
                {heatmapData.highValueCells.toLocaleString()} high values (≥80%) ·{' '}
                <span
                  className={
                    heatmapData.anomalyCells > 0
                      ? 'text-amber-600 dark:text-amber-400 font-medium'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {heatmapData.anomalyCells.toLocaleString()} anomalies (|Z| ≥ {zThreshold.toFixed(1)})
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    { id: 'combined', label: 'Value + Anomalies' },
                    { id: 'high', label: 'High Values' },
                    { id: 'anomalies', label: 'Anomalies Only' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setHeatmapMode(m.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      heatmapMode === m.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <label htmlFor="z-threshold-select" className="whitespace-nowrap">
                  |Z| Threshold
                </label>
                <select
                  id="z-threshold-select"
                  value={zThreshold}
                  onChange={(e) => setZThreshold(Number(e.target.value))}
                  className="px-2 py-1 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value={1.5}>1.5</option>
                  <option value={2.0}>2.0</option>
                  <option value={2.5}>2.5</option>
                  <option value={3.0}>3.0</option>
                </select>
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={onlyAnomalyRows}
                  onChange={(e) => setOnlyAnomalyRows(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                Anomaly rows only
              </label>
            </div>
          </div>

          {/* Color Scale Legend & Selected Cell Inspector */}
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3 text-[11px]">
            <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-400">
              {heatmapMode !== 'anomalies' && (
                <div className="flex items-center gap-1.5">
                  <span>Col Value Scale:</span>
                  <span className="font-mono">Low</span>
                  <span className="w-4 h-3 rounded-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
                  <span className="w-4 h-3 rounded-xs bg-blue-100 dark:bg-blue-900/50" />
                  <span className="w-4 h-3 rounded-xs bg-blue-200 dark:bg-blue-800/70" />
                  <span className="w-4 h-3 rounded-xs bg-blue-600 dark:bg-blue-500" />
                  <span className="font-mono">Peak (≥80%)</span>
                </div>
              )}
              {heatmapMode !== 'high' && (
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 h-3 rounded-xs bg-amber-200 dark:bg-amber-900/70 ring-1 ring-amber-500/60" />
                    <span>Outlier (|Z| ≥ {zThreshold.toFixed(1)})</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 h-3 rounded-xs bg-red-600" />
                    <span>Severe (|Z| ≥ {(zThreshold + 1).toFixed(1)})</span>
                  </span>
                </div>
              )}
            </div>
            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Showing up to first 120 filtered rows · Click any cell to inspect
            </span>
          </div>

          {inspectedCell && (
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-blue-50/60 dark:bg-blue-950/30 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-800 dark:text-slate-200">
                <span className="font-semibold">{inspectedCell.column}</span>
                <span className="text-slate-400">·</span>
                <span className="font-mono tabular-nums">{inspectedCell.rowLabel}</span>
                <span className="text-slate-400">·</span>
                <span className="font-mono tabular-nums font-semibold">
                  Value: {inspectedCell.value.toLocaleString()}
                </span>
                <span className="text-slate-400">·</span>
                <span className="font-mono tabular-nums">
                  Col Range: {(inspectedCell.normalized * 100).toFixed(0)}% ({inspectedCell.min.toFixed(2)} to{' '}
                  {inspectedCell.max.toFixed(2)})
                </span>
                <span className="text-slate-400">·</span>
                <span
                  className={`font-mono tabular-nums font-medium ${
                    inspectedCell.isAnomaly
                      ? 'text-amber-700 dark:text-amber-400'
                      : inspectedCell.isHighValue
                        ? 'text-blue-700 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Z = {inspectedCell.zScore} (μ {inspectedCell.mean.toFixed(2)}, σ {inspectedCell.stdDev.toFixed(2)}) ·{' '}
                  {inspectedCell.isAnomaly
                    ? 'Anomaly'
                    : inspectedCell.isHighValue
                      ? 'High Value'
                      : 'Nominal'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectedCell(null)}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                aria-label="Dismiss cell inspection"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Heatmap Grid Body */}
          {heatmapData.numericCols.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              This table has no numeric columns to plot. Add numeric fields in Schema & Profiling or import a dataset with numerical metrics.
            </div>
          ) : heatmapData.rows.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {onlyAnomalyRows
                ? `No rows contain anomalies at |Z| ≥ ${zThreshold.toFixed(1)}. Lower the threshold or uncheck "Anomaly rows only".`
                : 'No records available to visualize. Insert records or clear active filters.'}
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3.5 py-2.5 font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap min-w-[140px]">
                      Record{heatmapData.labelCol ? ` (${heatmapData.labelCol})` : ''}
                    </th>
                    {heatmapData.numericCols.map((col) => {
                      const st = heatmapData.colStats.get(col);
                      return (
                        <th
                          key={col}
                          className="px-3 py-2 font-medium text-right text-slate-700 dark:text-slate-200 whitespace-nowrap min-w-[116px]"
                        >
                          <div>{col}</div>
                          {st && (
                            <div className="text-[10px] font-mono tabular-nums font-normal text-slate-400">
                              {st.min.toLocaleString(undefined, { maximumFractionDigits: 1 })}–
                              {st.max.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                            </div>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {heatmapData.rows.map((row) => (
                    <tr key={row.rowId}>
                      <td className="px-3.5 py-2 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap max-w-[200px] truncate bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
                        {row.rowLabel}
                      </td>
                      {heatmapData.numericCols.map((col) => {
                        const cell = row.cells[col];
                        const stats = heatmapData.colStats.get(col);
                        if (!cell || cell.value === null || !stats) {
                          return (
                            <td
                              key={col}
                              className="px-3 py-2 text-right font-mono text-slate-400 italic bg-slate-50/50 dark:bg-slate-950/40 border-r border-slate-100 dark:border-slate-800/60"
                            >
                              null
                            </td>
                          );
                        }

                        const showAnomalyHighlight = heatmapMode !== 'high' && cell.isAnomaly;
                        const showValueHeat = heatmapMode !== 'anomalies';

                        let cellClass =
                          'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400';

                        if (showAnomalyHighlight) {
                          cellClass = cell.isSevereAnomaly
                            ? 'bg-red-600 text-white font-semibold ring-1 ring-inset ring-red-400/70'
                            : 'bg-amber-200/90 dark:bg-amber-900/70 text-amber-950 dark:text-amber-100 font-semibold ring-1 ring-inset ring-amber-500/60';
                        } else if (showValueHeat) {
                          if (cell.normalized >= 0.8) {
                            cellClass = 'bg-blue-600 dark:bg-blue-500 text-white font-semibold';
                          } else if (cell.normalized >= 0.6) {
                            cellClass =
                              'bg-blue-200 dark:bg-blue-800/70 text-slate-950 dark:text-blue-50 font-medium';
                          } else if (cell.normalized >= 0.4) {
                            cellClass =
                              'bg-blue-100 dark:bg-blue-900/45 text-slate-900 dark:text-blue-100';
                          } else if (cell.normalized >= 0.2) {
                            cellClass =
                              'bg-blue-50 dark:bg-blue-950/35 text-slate-700 dark:text-slate-200';
                          } else {
                            cellClass =
                              'bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400';
                          }
                        }

                        return (
                          <td
                            key={col}
                            onClick={() =>
                              setInspectedCell({
                                rowIndex: row.rowIndex,
                                rowLabel: row.rowLabel,
                                column: col,
                                value: cell.value!,
                                normalized: cell.normalized,
                                zScore: cell.zScore,
                                mean: stats.mean,
                                stdDev: stats.stdDev,
                                min: stats.min,
                                max: stats.max,
                                isAnomaly: cell.isAnomaly,
                                isHighValue: cell.isHighValue,
                              })
                            }
                            title={`${col}: ${cell.value} | Percentile: ${(cell.normalized * 100).toFixed(0)}% | Z-Score: ${cell.zScore}`}
                            className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap cursor-pointer transition-opacity hover:opacity-85 border-r border-white/40 dark:border-slate-950/40 ${cellClass}`}
                          >
                            <div className="flex items-center justify-end gap-1.5">
                              {showAnomalyHighlight && (
                                <AlertTriangle className="w-3 h-3 shrink-0" aria-label="Statistical anomaly" />
                              )}
                              <span>
                                {cell.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                              </span>
                            </div>
                            {showAnomalyHighlight && (
                              <div className="text-[10px] opacity-90 leading-tight">
                                Z {cell.zScore > 0 ? `+${cell.zScore}` : cell.zScore}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'schema' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Column Profiling & Schema Evolution
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live distribution statistics computed across {activeTable.rows.length.toLocaleString()} records.
              </p>
            </div>
            <form onSubmit={handleAddColumn} className="flex items-center gap-2">
              <input
                type="text"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="New column name"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              <select
                value={newColType}
                onChange={(e) => setNewColType(e.target.value as ColumnType)}
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              >
                <option value="string">string</option>
                <option value="number">number</option>
                <option value="category">category</option>
                <option value="date">date</option>
                <option value="boolean">boolean</option>
              </select>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
              >
                Add Column
              </button>
            </form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-2.5 font-medium">Column</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium text-right">Null Rate</th>
                  <th className="px-4 py-2.5 font-medium text-right">Unique</th>
                  <th className="px-4 py-2.5 font-medium text-right">Min / Max</th>
                  <th className="px-4 py-2.5 font-medium text-right">Mean (StdDev)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {analytics.profiles.map((p) => (
                  <tr key={p.name}>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{p.name}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-500 dark:text-slate-400">{p.type}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {(p.nullRate * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {p.uniqueCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {p.min !== undefined && p.max !== undefined
                        ? `${p.min.toFixed(2)} / ${p.max.toFixed(2)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {p.mean !== undefined && p.stdDev !== undefined
                        ? `${p.mean.toFixed(2)} (±${p.stdDev.toFixed(2)})`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'sql' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Code2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Generated SQL Schema DDL
            </div>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  sqlDdl,
                  `${activeTable.name.replace(/\s+/g, '_').toLowerCase()}.sql`,
                  'text/sql'
                )
              }
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
            >
              Download .sql
            </button>
          </div>
          <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
            {sqlDdl}
          </pre>
        </div>
      )}
    </div>
  );
};
