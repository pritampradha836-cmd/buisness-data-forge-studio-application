import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  ComposedChart,
  ScatterChart,
  Scatter,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  LayoutGrid,
  SlidersHorizontal,
  BarChart3,
  Building2,
  Plus,
  Save,
  Copy,
  Trash2,
  Download,
  Upload,
  Bot,
  Check,
  Filter,
  RotateCcw,
  Plug,
  Database,
  Search,
  AlertCircle,
} from 'lucide-react';
import type {
  ActiveSection,
  BusinessIntegration,
  BusinessIntegrationDirection,
  DashboardAggregation,
  DashboardChartType,
  DashboardPaletteId,
  DashboardTemplateId,
  SavedDashboardConfig,
  UserBusinessProfile,
  UserTable,
} from '../types/data';
import {
  computeTableAnalytics,
  downloadTextFile,
  exportTableToCsv,
  generateId,
} from '../lib/analytics';
import {
  DASHBOARD_PALETTES,
  DASHBOARD_TEMPLATES,
  ENTERPRISE_INTEGRATIONS,
  type DashboardTemplateDefinition,
  type EnterpriseIntegrationBlueprint,
  type EnterpriseSector,
} from '../lib/enterpriseCatalog';
import { GoogleWorkspaceActionBar, type GoogleBridgeProps } from './GoogleWorkspaceActionBar';

interface DataAnalysisDashboardsProps {
  tables: UserTable[];
  activeTable: UserTable | null;
  activeProfile: UserBusinessProfile | null;
  integrations: BusinessIntegration[];
  savedDashboards: SavedDashboardConfig[];
  onSelectTable: (tableId: string) => void;
  onCreateTable: (table: UserTable) => void;
  onSaveDashboard: (dashboard: SavedDashboardConfig) => void;
  onDeleteDashboard: (id: string) => void;
  onAddIntegration: (integration: BusinessIntegration) => void;
  onOpenImport: () => void;
  onNavigate: (section: ActiveSection) => void;
  onAskAgent: (prompt: string) => void;
  googleBridge?: GoogleBridgeProps;
}

type AnalysisTab = 'dashboard' | 'templates' | 'statistics' | 'enterprise';

function createDefaultConfig(table?: UserTable | null): SavedDashboardConfig {
  const now = new Date().toISOString();
  const numericCols = table
    ? table.columns.filter((c) => c.type === 'number').map((c) => c.name)
    : [];
  const dimCol = table
    ? table.columns.find((c) => c.type === 'category' || c.type === 'date' || c.type === 'string')
        ?.name ?? table.columns[0]?.name
    : undefined;
  return {
    id: generateId('dash'),
    name: table ? `${table.name} Executive Dashboard` : 'Executive Analytics Dashboard',
    description: 'Configurable multi-filter interactive dashboard.',
    templateId: 'executive_kpi',
    tableId: table?.id,
    groupByColumn: dimCol,
    primaryMetric: numericCols[0],
    secondaryMetric: numericCols[1],
    aggregation: 'sum',
    chartType: 'bar',
    palette: 'blue',
    topN: 12,
    searchQuery: '',
    filterColumn: '',
    filterValue: '',
    numericFilterColumn: '',
    numericMin: '',
    numericMax: '',
    excludeAnomalies: false,
    showGridlines: true,
    showDataTable: true,
    createdAt: now,
    updatedAt: now,
  };
}

/** Crisp architectural wireframe SVG showing how each dashboard template layout looks */
const TemplateWireframePreview: React.FC<{ template: DashboardTemplateDefinition }> = ({
  template,
}) => {
  const accent = DASHBOARD_PALETTES[template.defaultPalette].primary;
  return (
    <svg
      viewBox="0 0 320 156"
      className="w-full h-36 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
      role="img"
      aria-label={`${template.name} layout preview`}
    >
      {/* Top 4 KPI strip */}
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect
            x={10 + i * 76}
            y={10}
            width={68}
            height={26}
            rx={4}
            fill="currentColor"
            className="text-white dark:text-slate-900"
            stroke="#cbd5e1"
            strokeOpacity={0.6}
          />
          <rect x={16 + i * 76} y={16} width={28} height={3} rx={1.5} fill="#94a3b8" />
          <rect x={16 + i * 76} y={24} width={44} height={6} rx={2} fill={accent} fillOpacity={0.85} />
        </g>
      ))}

      {/* Main primary chart panel */}
      <rect
        x={10}
        y={44}
        width={186}
        height={66}
        rx={5}
        fill="currentColor"
        className="text-white dark:text-slate-900"
        stroke="#cbd5e1"
        strokeOpacity={0.6}
      />
      {template.defaultChartType === 'area' || template.defaultChartType === 'line' ? (
        <path
          d="M 20 96 L 48 80 L 78 86 L 112 64 L 146 72 L 184 54 L 184 100 L 20 100 Z"
          fill={accent}
          fillOpacity={0.18}
          stroke={accent}
          strokeWidth={2}
        />
      ) : template.defaultChartType === 'scatter' ? (
        <>
          {[
            [32, 92],
            [52, 82],
            [70, 76],
            [86, 84],
            [108, 66],
            [128, 70],
            [148, 58],
            [172, 54],
          ].map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r={3.5} fill={accent} fillOpacity={0.85} />
          ))}
        </>
      ) : (
        <>
          {[32, 54, 76, 98, 120, 142, 164].map((x, idx) => {
            const h = [26, 40, 32, 48, 36, 44, 30][idx];
            return (
              <rect
                key={x}
                x={x - 6}
                y={102 - h}
                width={12}
                height={h}
                rx={2}
                fill={accent}
                fillOpacity={0.82}
              />
            );
          })}
          {template.defaultChartType === 'composed' && (
            <path
              d="M 28 84 L 54 70 L 76 74 L 98 58 L 120 66 L 142 60 L 166 56"
              fill="none"
              stroke="#0f766e"
              strokeWidth={2}
            />
          )}
        </>
      )}

      {/* Right secondary visual panel */}
      <rect
        x={204}
        y={44}
        width={106}
        height={66}
        rx={5}
        fill="currentColor"
        className="text-white dark:text-slate-900"
        stroke="#cbd5e1"
        strokeOpacity={0.6}
      />
      {template.secondaryChartKind === 'pie' ? (
        <g transform="translate(257, 77)">
          <circle r={20} fill="none" stroke="#cbd5e1" strokeWidth={8} />
          <circle
            r={20}
            fill="none"
            stroke={accent}
            strokeWidth={8}
            strokeDasharray="78 126"
            transform="rotate(-90)"
          />
        </g>
      ) : template.secondaryChartKind === 'scatter' ? (
        <>
          {[
            [220, 96],
            [236, 86],
            [248, 78],
            [264, 72],
            [280, 62],
            [294, 56],
          ].map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r={3} fill="#0f766e" fillOpacity={0.85} />
          ))}
        </>
      ) : (
        <path
          d="M 214 96 L 234 84 L 254 88 L 274 68 L 298 60"
          fill="none"
          stroke={accent}
          strokeWidth={2}
        />
      )}

      {/* Bottom ranked summary / audit table strip */}
      <rect
        x={10}
        y={118}
        width={300}
        height={28}
        rx={4}
        fill="currentColor"
        className="text-white dark:text-slate-900"
        stroke="#cbd5e1"
        strokeOpacity={0.6}
      />
      <rect x={18} y={125} width={60} height={3.5} rx={1.5} fill="#94a3b8" />
      <rect x={110} y={125} width={45} height={3.5} rx={1.5} fill="#94a3b8" />
      <rect x={190} y={125} width={45} height={3.5} rx={1.5} fill="#94a3b8" />
      <rect x={260} y={125} width={38} height={3.5} rx={1.5} fill="#94a3b8" />
      <rect x={18} y={135} width={280} height={4} rx={2} fill={accent} fillOpacity={0.22} />
    </svg>
  );
};

export const DataAnalysisDashboards: React.FC<DataAnalysisDashboardsProps> = ({
  tables,
  activeTable,
  activeProfile,
  integrations,
  savedDashboards,
  onSelectTable,
  onCreateTable,
  onSaveDashboard,
  onDeleteDashboard,
  onAddIntegration,
  onOpenImport,
  onNavigate,
  onAskAgent,
  googleBridge,
}) => {
  const [subTab, setSubTab] = useState<AnalysisTab>('dashboard');
  const [activeDashboardId, setActiveDashboardId] = useState<string>('');
  const [draft, setDraft] = useState<SavedDashboardConfig>(() => createDefaultConfig(activeTable));
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [showFiltersPanel, setShowFiltersPanel] = useState<boolean>(true);

  // Enterprise integrations filter & inline connection drawer state
  const [sectorFilter, setSectorFilter] = useState<'All' | EnterpriseSector>('All');
  const [enterpriseSearch, setEnterpriseSearch] = useState('');
  const [connectingProvider, setConnectingProvider] = useState<EnterpriseIntegrationBlueprint | null>(
    null
  );
  const [connName, setConnName] = useState('');
  const [connEndpoint, setConnEndpoint] = useState('');
  const [connDirection, setConnDirection] = useState<BusinessIntegrationDirection>('bidirectional');
  const [connTrigger, setConnTrigger] = useState<BusinessIntegration['eventTrigger']>('on_ingest');
  const [connTableId, setConnTableId] = useState('');
  const [connError, setConnError] = useState<string | null>(null);
  const [connSuccess, setConnSuccess] = useState<string | null>(null);

  const selectedTable = useMemo(() => {
    if (draft.tableId) {
      const exact = tables.find((t) => t.id === draft.tableId);
      if (exact) return exact;
    }
    return activeTable ?? tables[0] ?? null;
  }, [tables, activeTable, draft.tableId]);

  const currentTemplate = useMemo(
    () => DASHBOARD_TEMPLATES.find((t) => t.id === draft.templateId) ?? DASHBOARD_TEMPLATES[0],
    [draft.templateId]
  );

  const palette = DASHBOARD_PALETTES[draft.palette] ?? DASHBOARD_PALETTES.blue;

  const baseAnalytics = useMemo(
    () => (selectedTable ? computeTableAnalytics(selectedTable) : null),
    [selectedTable]
  );

  const numericCols = baseAnalytics?.numericColumns ?? [];
  const allCols = selectedTable?.columns ?? [];

  const resolvedGroupBy = useMemo(() => {
    if (!selectedTable || allCols.length === 0) return '';
    if (draft.groupByColumn && allCols.some((c) => c.name === draft.groupByColumn)) {
      return draft.groupByColumn;
    }
    const pref = allCols.find(
      (c) => c.type === 'category' || c.type === 'date' || c.type === 'string'
    );
    return pref?.name ?? allCols[0].name;
  }, [selectedTable, allCols, draft.groupByColumn]);

  const resolvedPrimaryMetric = useMemo(() => {
    if (numericCols.length === 0) return '';
    if (draft.primaryMetric && numericCols.includes(draft.primaryMetric)) return draft.primaryMetric;
    return numericCols[0];
  }, [numericCols, draft.primaryMetric]);

  const resolvedSecondaryMetric = useMemo(() => {
    if (numericCols.length < 2) return '';
    if (
      draft.secondaryMetric &&
      numericCols.includes(draft.secondaryMetric) &&
      draft.secondaryMetric !== resolvedPrimaryMetric
    ) {
      return draft.secondaryMetric;
    }
    return numericCols.find((c) => c !== resolvedPrimaryMetric) ?? '';
  }, [numericCols, draft.secondaryMetric, resolvedPrimaryMetric]);

  // Unique values for the selected categorical filter column
  const filterColumnValues = useMemo(() => {
    if (!selectedTable || !draft.filterColumn) return [];
    const set = new Set<string>();
    for (const r of selectedTable.rows) {
      const val = r[draft.filterColumn];
      if (val !== null && val !== undefined && val !== '') {
        set.add(String(val));
      }
      if (set.size >= 80) break;
    }
    return Array.from(set).sort();
  }, [selectedTable, draft.filterColumn]);

  // Apply all interactive dashboard filters deterministically
  const filteredTable = useMemo<UserTable | null>(() => {
    if (!selectedTable) return null;
    const anomalyRowIds = new Set(
      draft.excludeAnomalies && baseAnalytics
        ? baseAnalytics.anomalies.map((a) => a.rowId)
        : []
    );
    const q = draft.searchQuery.trim().toLowerCase();
    const minVal = draft.numericMin?.trim() !== '' ? Number(draft.numericMin) : null;
    const maxVal = draft.numericMax?.trim() !== '' ? Number(draft.numericMax) : null;

    const rows = selectedTable.rows.filter((row) => {
      if (draft.excludeAnomalies && anomalyRowIds.has(row._id)) return false;

      if (draft.filterColumn && draft.filterValue) {
        if (String(row[draft.filterColumn] ?? '') !== draft.filterValue) return false;
      }

      if (draft.numericFilterColumn && (minVal !== null || maxVal !== null)) {
        const raw = row[draft.numericFilterColumn];
        const num = typeof raw === 'number' ? raw : Number(raw);
        if (raw === null || raw === undefined || raw === '' || !Number.isFinite(num)) return false;
        if (minVal !== null && Number.isFinite(minVal) && num < minVal) return false;
        if (maxVal !== null && Number.isFinite(maxVal) && num > maxVal) return false;
      }

      if (q) {
        const match = selectedTable.columns.some((col) =>
          String(row[col.name] ?? '')
            .toLowerCase()
            .includes(q)
        );
        if (!match) return false;
      }

      return true;
    });

    return { ...selectedTable, rows };
  }, [selectedTable, baseAnalytics, draft]);

  const filteredAnalytics = useMemo(
    () => (filteredTable ? computeTableAnalytics(filteredTable) : null),
    [filteredTable]
  );

  // Grouped chart data for Bar, Line, Area, Composed, Pie
  const groupedChartData = useMemo(() => {
    if (!filteredTable || !resolvedGroupBy) return [];
    const buckets = new Map<
      string,
      {
        count: number;
        pSum: number;
        pCount: number;
        pMin: number;
        pMax: number;
        sSum: number;
        sCount: number;
      }
    >();

    for (const row of filteredTable.rows) {
      const rawKey = row[resolvedGroupBy];
      const key =
        rawKey === null || rawKey === undefined || rawKey === '' ? '(Empty)' : String(rawKey);
      let b = buckets.get(key);
      if (!b) {
        b = {
          count: 0,
          pSum: 0,
          pCount: 0,
          pMin: Infinity,
          pMax: -Infinity,
          sSum: 0,
          sCount: 0,
        };
        buckets.set(key, b);
      }
      b.count += 1;
      if (resolvedPrimaryMetric) {
        const v = row[resolvedPrimaryMetric];
        const n = typeof v === 'number' ? v : Number(v);
        if (v !== null && v !== undefined && v !== '' && Number.isFinite(n)) {
          b.pSum += n;
          b.pCount += 1;
          if (n < b.pMin) b.pMin = n;
          if (n > b.pMax) b.pMax = n;
        }
      }
      if (resolvedSecondaryMetric) {
        const v2 = row[resolvedSecondaryMetric];
        const n2 = typeof v2 === 'number' ? v2 : Number(v2);
        if (v2 !== null && v2 !== undefined && v2 !== '' && Number.isFinite(n2)) {
          b.sSum += n2;
          b.sCount += 1;
        }
      }
    }

    const list = Array.from(buckets.entries()).map(([label, b]) => {
      let primary = b.count;
      if (resolvedPrimaryMetric && draft.aggregation !== 'count') {
        if (draft.aggregation === 'sum') primary = Number(b.pSum.toFixed(2));
        else if (draft.aggregation === 'avg') {
          primary = b.pCount > 0 ? Number((b.pSum / b.pCount).toFixed(2)) : 0;
        } else if (draft.aggregation === 'max') {
          primary = Number.isFinite(b.pMax) ? Number(b.pMax.toFixed(2)) : 0;
        } else if (draft.aggregation === 'min') {
          primary = Number.isFinite(b.pMin) ? Number(b.pMin.toFixed(2)) : 0;
        }
      }

      const secondary =
        resolvedSecondaryMetric && b.sCount > 0
          ? Number(
              (draft.aggregation === 'avg' ? b.sSum / b.sCount : b.sSum).toFixed(2)
            )
          : b.count;

      return {
        name: label.length > 22 ? `${label.slice(0, 20)}…` : label,
        fullName: label,
        primary,
        secondary,
        count: b.count,
      };
    });

    const isDateAxis =
      selectedTable?.columns.find((c) => c.name === resolvedGroupBy)?.type === 'date';
    if (isDateAxis) {
      list.sort((a, b) => a.fullName.localeCompare(b.fullName));
    } else {
      list.sort((a, b) => b.primary - a.primary);
    }

    return list.slice(0, Math.max(3, Math.min(50, draft.topN)));
  }, [
    filteredTable,
    resolvedGroupBy,
    resolvedPrimaryMetric,
    resolvedSecondaryMetric,
    draft.aggregation,
    draft.topN,
    selectedTable,
  ]);

  // Scatter data for X-vs-Y correlation explorer
  const scatterData = useMemo(() => {
    if (!filteredTable || !resolvedPrimaryMetric) return [];
    const xKey = resolvedSecondaryMetric || resolvedPrimaryMetric;
    const yKey = resolvedPrimaryMetric;
    const pts: { x: number; y: number; label: string }[] = [];
    for (let i = 0; i < filteredTable.rows.length && pts.length < 250; i++) {
      const r = filteredTable.rows[i];
      const rx = r[xKey];
      const ry = r[yKey];
      const nx = typeof rx === 'number' ? rx : Number(rx);
      const ny = typeof ry === 'number' ? ry : Number(ry);
      if (
        rx !== null &&
        rx !== undefined &&
        rx !== '' &&
        ry !== null &&
        ry !== undefined &&
        ry !== '' &&
        Number.isFinite(nx) &&
        Number.isFinite(ny)
      ) {
        pts.push({
          x: Number(nx.toFixed(3)),
          y: Number(ny.toFixed(3)),
          label: String(r[resolvedGroupBy] ?? `Row ${i + 1}`),
        });
      }
    }
    return pts;
  }, [filteredTable, resolvedPrimaryMetric, resolvedSecondaryMetric, resolvedGroupBy]);

  // Histogram distribution for primary numeric metric
  const distributionData = useMemo(() => {
    if (!filteredTable || !resolvedPrimaryMetric) return [];
    const vals: number[] = [];
    for (const r of filteredTable.rows) {
      const raw = r[resolvedPrimaryMetric];
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (raw !== null && raw !== undefined && raw !== '' && Number.isFinite(n)) {
        vals.push(n);
      }
    }
    if (vals.length === 0) return [];
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const bins = 8;
    const span = max - min || 1;
    const step = span / bins;
    const counts = new Array<number>(bins).fill(0);
    for (const v of vals) {
      const idx = Math.min(bins - 1, Math.floor((v - min) / step));
      counts[idx] += 1;
    }
    return counts.map((count, i) => ({
      range: `${(min + i * step).toFixed(1)}–${(min + (i + 1) * step).toFixed(1)}`,
      count,
    }));
  }, [filteredTable, resolvedPrimaryMetric]);

  // Extended statistical metrics (quartiles & skewness) for Statistical Analysis tab
  const extendedStats = useMemo(() => {
    if (!filteredTable || !filteredAnalytics) return [];
    return filteredAnalytics.profiles
      .filter((p) => p.type === 'number')
      .map((prof) => {
        const vals: number[] = [];
        for (const r of filteredTable.rows) {
          const raw = r[prof.name];
          const n = typeof raw === 'number' ? raw : Number(raw);
          if (raw !== null && raw !== undefined && raw !== '' && Number.isFinite(n)) {
            vals.push(n);
          }
        }
        vals.sort((a, b) => a - b);
        const q = (p: number) => {
          if (vals.length === 0) return 0;
          const idx = Math.floor((vals.length - 1) * p);
          return vals[idx];
        };
        const mean = prof.mean ?? 0;
        const sd = prof.stdDev ?? 0;
        let skew = 0;
        if (vals.length >= 3 && sd > 1e-9) {
          const m3 = vals.reduce((s, v) => s + ((v - mean) / sd) ** 3, 0) / vals.length;
          skew = Number(m3.toFixed(2));
        }
        return {
          ...prof,
          p25: Number(q(0.25).toFixed(2)),
          p75: Number(q(0.75).toFixed(2)),
          skewness: skew,
        };
      });
  }, [filteredTable, filteredAnalytics]);

  // Filtered enterprise integrations directory
  const visibleEnterprises = useMemo(() => {
    const q = enterpriseSearch.trim().toLowerCase();
    return ENTERPRISE_INTEGRATIONS.filter((item) => {
      if (sectorFilter !== 'All' && item.sector !== sectorFilter) return false;
      if (!q) return true;
      return (
        item.company.toLowerCase().includes(q) ||
        item.platformName.toLowerCase().includes(q) ||
        item.sector.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });
  }, [sectorFilter, enterpriseSearch]);

  const handleLoadSavedDashboard = (id: string) => {
    setActiveDashboardId(id);
    const found = savedDashboards.find((d) => d.id === id);
    if (found) {
      setDraft({ ...found });
      if (found.tableId && tables.some((t) => t.id === found.tableId)) {
        onSelectTable(found.tableId);
      }
      setSubTab('dashboard');
    }
  };

  const handleSaveCurrentDashboard = () => {
    const now = new Date().toISOString();
    const toSave: SavedDashboardConfig = {
      ...draft,
      id: activeDashboardId || draft.id || generateId('dash'),
      tableId: selectedTable?.id,
      groupByColumn: resolvedGroupBy || undefined,
      primaryMetric: resolvedPrimaryMetric || undefined,
      secondaryMetric: resolvedSecondaryMetric || undefined,
      updatedAt: now,
    };
    onSaveDashboard(toSave);
    setActiveDashboardId(toSave.id);
    setDraft(toSave);
    setSaveNotice(`Saved "${toSave.name}" to workspace.`);
    setTimeout(() => setSaveNotice(null), 2600);
  };

  const handleCreateNewDashboard = (template?: DashboardTemplateDefinition) => {
    const base = createDefaultConfig(selectedTable);
    if (template) {
      base.name = `${template.name}${selectedTable ? ` · ${selectedTable.name}` : ''}`;
      base.description = template.summary;
      base.templateId = template.id;
      base.chartType = template.defaultChartType;
      base.aggregation = template.defaultAggregation;
      base.palette = template.defaultPalette;
    } else {
      base.name = `Dashboard ${savedDashboards.length + 1}`;
    }
    setActiveDashboardId(base.id);
    setDraft(base);
    onSaveDashboard(base);
    setSubTab('dashboard');
    setSaveNotice(`Created "${base.name}".`);
    setTimeout(() => setSaveNotice(null), 2600);
  };

  const handleApplyTemplate = (template: DashboardTemplateDefinition) => {
    setDraft((prev) => ({
      ...prev,
      templateId: template.id,
      chartType: template.defaultChartType,
      aggregation: template.defaultAggregation,
      palette: template.defaultPalette,
      description: template.summary,
    }));
    setSubTab('dashboard');
  };

  const handleCreateStarterSchema = (name: string, columns: { name: string; type: UserTable['columns'][number]['type']; required?: boolean }[], description: string) => {
    const now = new Date().toISOString();
    const newTable: UserTable = {
      id: generateId('tbl'),
      name,
      description,
      source: 'manual',
      columns,
      rows: [],
      createdAt: now,
      updatedAt: now,
    };
    onCreateTable(newTable);
    setDraft((prev) => ({ ...prev, tableId: newTable.id }));
    setSaveNotice(`Created empty schema "${newTable.name}" (${columns.length} columns). Import or insert your records to populate.`);
    setTimeout(() => setSaveNotice(null), 3500);
  };

  const handleResetFilters = () => {
    setDraft((prev) => ({
      ...prev,
      searchQuery: '',
      filterColumn: '',
      filterValue: '',
      numericFilterColumn: '',
      numericMin: '',
      numericMax: '',
      excludeAnomalies: false,
    }));
  };

  const handleExportFilteredCsv = () => {
    if (!filteredTable) return;
    const csv = exportTableToCsv(filteredTable);
    downloadTextFile(
      `${filteredTable.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_filtered_analysis.csv`,
      csv,
      'text/csv'
    );
  };

  const openEnterpriseConnector = (bp: EnterpriseIntegrationBlueprint) => {
    setConnectingProvider(bp);
    setConnName(`${bp.company} — ${bp.platformName.split('·')[1]?.trim() || 'Production Sync'}`);
    setConnEndpoint('');
    setConnDirection(bp.defaultDirection);
    setConnTrigger(bp.defaultTrigger);
    setConnTableId(selectedTable?.id ?? '');
    setConnError(null);
    setConnSuccess(null);
  };

  const handleSaveEnterpriseConnection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectingProvider) return;
    if (!connName.trim()) {
      setConnError('Provide an integration name.');
      return;
    }
    if (connDirection !== 'inbound_api' && !connEndpoint.trim().startsWith('https://')) {
      setConnError('Outbound or bidirectional enterprise integrations require a valid https:// webhook endpoint URL.');
      return;
    }
    const newIntegration: BusinessIntegration = {
      id: generateId('int'),
      profileId: activeProfile?.id ?? '',
      name: connName.trim(),
      provider: connectingProvider.provider,
      direction: connDirection,
      endpointUrl: connEndpoint.trim(),
      linkedTableId: connTableId || undefined,
      eventTrigger: connTrigger,
      enabled: true,
      customHeaders: [],
      notes: `${connectingProvider.company} (${connectingProvider.platformName}) connected via Data Analysis & Enterprise Hub.`,
      deliveryCount: 0,
      createdAt: new Date().toISOString(),
    };
    onAddIntegration(newIntegration);
    setConnSuccess(
      `Connected "${newIntegration.name}" (${connectingProvider.company}) to ${
        activeProfile ? activeProfile.fullName : 'your workspace'
      }. It is now available in Automated Workflows & Real-Time Auto-Sync.`
    );
    setConnectingProvider(null);
  };

  const primaryProfile = filteredAnalytics?.profiles.find((p) => p.name === resolvedPrimaryMetric);
  const secondaryProfile = filteredAnalytics?.profiles.find(
    (p) => p.name === resolvedSecondaryMetric
  );

  const primaryChartLabel =
    draft.aggregation === 'count' || !resolvedPrimaryMetric
      ? 'Record Count'
      : `${draft.aggregation.toUpperCase()}(${resolvedPrimaryMetric})`;

  const renderPrimaryVisualization = () => {
    if (!filteredTable || filteredTable.rows.length === 0) {
      return (
        <div className="py-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                Blueprint Preview · {currentTemplate.name}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {selectedTable
                  ? `"${selectedTable.name}" currently has 0 rows matching your filters. Import CSV/JSON data or adjust filters to render live charts.`
                  : 'Import a CSV/JSON dataset or create an empty schema from any template to visualize live data.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Dataset
            </button>
          </div>
          <TemplateWireframePreview template={currentTemplate} />
        </div>
      );
    }

    if (draft.chartType === 'scatter') {
      return (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart>
              {draft.showGridlines && (
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              )}
              <XAxis
                type="number"
                dataKey="x"
                name={resolvedSecondaryMetric || resolvedPrimaryMetric}
                tick={{ fontSize: 11 }}
              />
              <YAxis type="number" dataKey="y" name={resolvedPrimaryMetric} tick={{ fontSize: 11 }} />
              <Tooltip
                cursor={{ strokeDasharray: '3 3' }}
                contentStyle={{
                  fontSize: 12,
                  borderRadius: 8,
                  border: '1px solid #334155',
                  backgroundColor: '#0f172a',
                  color: '#f8fafc',
                }}
              />
              <Scatter
                name={`${resolvedSecondaryMetric || resolvedPrimaryMetric} vs ${resolvedPrimaryMetric}`}
                data={scatterData}
                fill={palette.primary}
              />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (draft.chartType === 'pie') {
      return (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={groupedChartData.slice(0, 8)}
                dataKey="primary"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={56}
                outerRadius={102}
                paddingAngle={2}
              >
                {groupedChartData.slice(0, 8).map((_, idx) => (
                  <Cell key={idx} fill={palette.series[idx % palette.series.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  fontSize: 12,
                  borderRadius: 8,
                  border: '1px solid #334155',
                  backgroundColor: '#0f172a',
                  color: '#f8fafc',
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (draft.chartType === 'line') {
      return (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={groupedChartData}>
              {draft.showGridlines && (
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              )}
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  fontSize: 12,
                  borderRadius: 8,
                  border: '1px solid #334155',
                  backgroundColor: '#0f172a',
                  color: '#f8fafc',
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line
                type="monotone"
                dataKey="primary"
                name={primaryChartLabel}
                stroke={palette.primary}
                strokeWidth={2}
                dot={{ r: 3 }}
              />
              {resolvedSecondaryMetric && (
                <Line
                  type="monotone"
                  dataKey="secondary"
                  name={resolvedSecondaryMetric}
                  stroke={palette.secondary}
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (draft.chartType === 'area') {
      return (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={groupedChartData}>
              {draft.showGridlines && (
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              )}
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  fontSize: 12,
                  borderRadius: 8,
                  border: '1px solid #334155',
                  backgroundColor: '#0f172a',
                  color: '#f8fafc',
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Area
                type="monotone"
                dataKey="primary"
                name={primaryChartLabel}
                stroke={palette.primary}
                fill={palette.primary}
                fillOpacity={0.18}
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (draft.chartType === 'composed') {
      return (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={groupedChartData}>
              {draft.showGridlines && (
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              )}
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  fontSize: 12,
                  borderRadius: 8,
                  border: '1px solid #334155',
                  backgroundColor: '#0f172a',
                  color: '#f8fafc',
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar
                yAxisId="left"
                dataKey="primary"
                name={primaryChartLabel}
                fill={palette.primary}
                radius={[4, 4, 0, 0]}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey={resolvedSecondaryMetric ? 'secondary' : 'count'}
                name={resolvedSecondaryMetric || 'Row Count'}
                stroke={palette.secondary}
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      );
    }

    return (
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={groupedChartData}>
            {draft.showGridlines && (
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
            )}
            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip
              contentStyle={{
                fontSize: 12,
                borderRadius: 8,
                border: '1px solid #334155',
                backgroundColor: '#0f172a',
                color: '#f8fafc',
              }}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar
              dataKey="primary"
              name={primaryChartLabel}
              fill={palette.primary}
              radius={[4, 4, 0, 0]}
            />
            {resolvedSecondaryMetric && (
              <Bar
                dataKey="secondary"
                name={resolvedSecondaryMetric}
                fill={palette.secondary}
                radius={[4, 4, 0, 0]}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  };

  const renderSecondaryVisualization = () => {
    if (!filteredTable || filteredTable.rows.length === 0) {
      return (
        <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
          Secondary analytical panel populates automatically once dataset records are loaded.
        </div>
      );
    }

    if (currentTemplate.secondaryChartKind === 'pie') {
      return (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={groupedChartData.slice(0, 6)}
                dataKey="primary"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={48}
                outerRadius={88}
                paddingAngle={2}
              >
                {groupedChartData.slice(0, 6).map((_, idx) => (
                  <Cell key={idx} fill={palette.series[idx % palette.series.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  fontSize: 12,
                  borderRadius: 8,
                  border: '1px solid #334155',
                  backgroundColor: '#0f172a',
                  color: '#f8fafc',
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (currentTemplate.secondaryChartKind === 'scatter' && scatterData.length > 0) {
      return (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              <XAxis
                type="number"
                dataKey="x"
                name={resolvedSecondaryMetric || resolvedPrimaryMetric}
                tick={{ fontSize: 11 }}
              />
              <YAxis type="number" dataKey="y" name={resolvedPrimaryMetric} tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  fontSize: 12,
                  borderRadius: 8,
                  border: '1px solid #334155',
                  backgroundColor: '#0f172a',
                  color: '#f8fafc',
                }}
              />
              <Scatter data={scatterData} fill={palette.secondary} name="Observed Records" />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (currentTemplate.secondaryChartKind === 'trend') {
      return (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={groupedChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  fontSize: 12,
                  borderRadius: 8,
                  border: '1px solid #334155',
                  backgroundColor: '#0f172a',
                  color: '#f8fafc',
                }}
              />
              <Line
                type="monotone"
                dataKey="count"
                name="Record Volume"
                stroke={palette.secondary}
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      );
    }

    return (
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={distributionData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
            <XAxis dataKey="range" tick={{ fontSize: 10 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip
              contentStyle={{
                fontSize: 12,
                borderRadius: 8,
                border: '1px solid #334155',
                backgroundColor: '#0f172a',
                color: '#f8fafc',
              }}
            />
            <Bar
              dataKey="count"
              name={`${resolvedPrimaryMetric || 'Metric'} Frequency`}
              fill={palette.secondary}
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {googleBridge && (
        <GoogleWorkspaceActionBar
          bridge={googleBridge}
          title="Publish & Sync Dashboard with Google Workspace"
          subtitle="Export filtered dashboard data to Google Sheets, publish executive Docs or Slides decks, email stakeholders via Gmail, or sync dashboards to Firebase."
          actions={[
            'driveImport',
            'sheetsExport',
            'docsReport',
            'slidesDeck',
            'gmailSend',
            'calendarEvent',
            'firestoreSync',
          ]}
          tableToExport={filteredTable || selectedTable}
          defaultEventTitle={`Dashboard Review: ${draft.name}`}
          getReportContent={() => ({
            title: `${draft.name} (${currentTemplate.name})`,
            subtitle: `Dataset: ${selectedTable?.name || 'None'} · ${
              filteredTable ? `${filteredTable.rows.length.toLocaleString()} filtered rows` : '0 rows'
            } · Template: ${currentTemplate.category}`,
            body: [
              `DASHBOARD REPORT: ${draft.name}`,
              `Template: ${currentTemplate.name} (${currentTemplate.category})`,
              `Dataset: ${selectedTable?.name || 'No table selected'}`,
              `Filtered Scope: ${filteredTable?.rows.length ?? 0} of ${selectedTable?.rows.length ?? 0} rows`,
              `Primary Metric: ${draft.primaryMetric || 'N/A'} (${draft.aggregation.toUpperCase()})`,
              draft.secondaryMetric ? `Secondary Metric: ${draft.secondaryMetric}` : '',
              draft.groupByColumn ? `Grouped By: ${draft.groupByColumn} (Top ${draft.topN})` : '',
              draft.filterColumn && draft.filterValue
                ? `Active Filter: ${draft.filterColumn} = ${draft.filterValue}`
                : '',
              `Generated by DataForge Studio · ${new Date().toLocaleString()}`,
            ]
              .filter(Boolean)
              .join('\n'),
          })}
          compact
        />
      )}
      {/* Top Multi-Dashboard Command Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Data Analysis & Dashboards Studio
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {currentTemplate.name} · {currentTemplate.category}
              {selectedTable && (
                <>
                  {' '}
                  · Dataset: <span className="font-medium text-slate-800 dark:text-slate-200">{selectedTable.name}</span>
                </>
              )}
              {filteredTable && selectedTable && (
                <>
                  {' '}
                  ·{' '}
                  <span className="font-mono tabular-nums">
                    {filteredTable.rows.length.toLocaleString()} / {selectedTable.rows.length.toLocaleString()} rows
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {savedDashboards.length > 0 && (
              <select
                value={activeDashboardId}
                onChange={(e) => handleLoadSavedDashboard(e.target.value)}
                aria-label="Switch saved dashboard"
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 max-w-[220px]"
              >
                <option value="">Saved Dashboards ({savedDashboards.length})</option>
                {savedDashboards.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => handleCreateNewDashboard()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Dashboard
            </button>
            <button
              type="button"
              onClick={handleSaveCurrentDashboard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              Save View
            </button>
            <button
              type="button"
              onClick={() =>
                onAskAgent(
                  `Analyze my "${currentTemplate.name}" dashboard on table "${
                    selectedTable?.name ?? 'workspace'
                  }" (${filteredTable?.rows.length ?? 0} filtered rows, grouped by "${
                    resolvedGroupBy || 'none'
                  }", metric "${resolvedPrimaryMetric || 'count'}"). Summarize key trends, statistical outliers, and recommended enterprise integrations.`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
            >
              <Bot className="w-3.5 h-3.5" />
              AI Analysis
            </button>
          </div>
        </div>

        {saveNotice && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{saveNotice}</span>
          </p>
        )}

        {/* Segmented Sub-Tab Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg gap-1">
            {(
              [
                { id: 'dashboard', label: 'Live Dashboard', icon: BarChart3 },
                {
                  id: 'templates',
                  label: `Dashboard Templates (${DASHBOARD_TEMPLATES.length})`,
                  icon: LayoutGrid,
                },
                { id: 'statistics', label: 'Statistical Analysis', icon: SlidersHorizontal },
                {
                  id: 'enterprise',
                  label: `Enterprise Integrations (${ENTERPRISE_INTEGRATIONS.length})`,
                  icon: Building2,
                },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    subTab === t.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {(subTab === 'dashboard' || subTab === 'statistics') && (
              <button
                type="button"
                onClick={() => setShowFiltersPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <Filter className="w-3.5 h-3.5" />
                {showFiltersPanel ? 'Hide Filters & Options' : 'Show Filters & Options'}
              </button>
            )}
            {filteredTable && filteredTable.rows.length > 0 && (
              <button
                type="button"
                onClick={handleExportFilteredCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
          </div>
        </div>
      </div>

      {/* INTERACTIVE FILTERS & DASHBOARD OPTIONS BAR */}
      {(subTab === 'dashboard' || subTab === 'statistics') && showFiltersPanel && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                aria-label="Dashboard title"
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-64"
              />
              {activeDashboardId && savedDashboards.some((d) => d.id === activeDashboardId) && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteDashboard(activeDashboardId);
                    setActiveDashboardId('');
                  }}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Saved
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
          </div>

          {/* Row 1: Dataset, Template, Chart Type, Aggregation, Palette */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Dataset Table
              </label>
              <select
                value={selectedTable?.id ?? ''}
                onChange={(e) => {
                  onSelectTable(e.target.value);
                  setDraft({
                    ...draft,
                    tableId: e.target.value,
                    filterColumn: '',
                    filterValue: '',
                    numericFilterColumn: '',
                    numericMin: '',
                    numericMax: '',
                  });
                }}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {tables.length === 0 && <option value="">No tables loaded</option>}
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.rows.length.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Dashboard Template
              </label>
              <select
                value={draft.templateId}
                onChange={(e) => {
                  const tmpl = DASHBOARD_TEMPLATES.find((t) => t.id === e.target.value);
                  if (tmpl) handleApplyTemplate(tmpl);
                }}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {DASHBOARD_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Primary Chart Type
              </label>
              <select
                value={draft.chartType}
                onChange={(e) =>
                  setDraft({ ...draft, chartType: e.target.value as DashboardChartType })
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="bar">Bar Chart</option>
                <option value="area">Area Trend Chart</option>
                <option value="line">Multi-Line Chart</option>
                <option value="composed">Composed Bar + Line</option>
                <option value="scatter">Scatter Correlation</option>
                <option value="pie">Donut / Share Breakdown</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Aggregation & Top-N
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  value={draft.aggregation}
                  onChange={(e) =>
                    setDraft({ ...draft, aggregation: e.target.value as DashboardAggregation })
                  }
                  className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="sum">SUM</option>
                  <option value="avg">AVG</option>
                  <option value="count">COUNT</option>
                  <option value="max">MAX</option>
                  <option value="min">MIN</option>
                </select>
                <select
                  value={draft.topN}
                  onChange={(e) => setDraft({ ...draft, topN: Number(e.target.value) })}
                  aria-label="Top N groups"
                  className="px-2 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {[6, 10, 12, 20, 35, 50].map((n) => (
                    <option key={n} value={n}>
                      Top {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Visual Palette
              </label>
              <select
                value={draft.palette}
                onChange={(e) =>
                  setDraft({ ...draft, palette: e.target.value as DashboardPaletteId })
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {(Object.keys(DASHBOARD_PALETTES) as DashboardPaletteId[]).map((pid) => (
                  <option key={pid} value={pid}>
                    {DASHBOARD_PALETTES[pid].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 2: Axis Columns & Interactive Data Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Group-By Dimension
              </label>
              <select
                value={resolvedGroupBy}
                onChange={(e) => setDraft({ ...draft, groupByColumn: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {allCols.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Primary Metric (Y)
              </label>
              <select
                value={resolvedPrimaryMetric}
                onChange={(e) => setDraft({ ...draft, primaryMetric: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {numericCols.length === 0 && <option value="">Row Count</option>}
                {numericCols.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Secondary Metric (X / Overlay)
              </label>
              <select
                value={resolvedSecondaryMetric}
                onChange={(e) => setDraft({ ...draft, secondaryMetric: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="">None</option>
                {numericCols.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Search All Fields
              </label>
              <input
                type="text"
                value={draft.searchQuery}
                onChange={(e) => setDraft({ ...draft, searchQuery: e.target.value })}
                placeholder="Filter rows..."
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Segment Filter
              </label>
              <div className="flex items-center gap-1">
                <select
                  value={draft.filterColumn ?? ''}
                  onChange={(e) =>
                    setDraft({ ...draft, filterColumn: e.target.value, filterValue: '' })
                  }
                  className="w-1/2 px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Column</option>
                  {allCols.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={draft.filterValue ?? ''}
                  onChange={(e) => setDraft({ ...draft, filterValue: e.target.value })}
                  disabled={!draft.filterColumn}
                  className="w-1/2 px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="">All</option>
                  {filterColumnValues.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Numeric Range Filter
              </label>
              <div className="flex items-center gap-1">
                <select
                  value={draft.numericFilterColumn ?? ''}
                  onChange={(e) => setDraft({ ...draft, numericFilterColumn: e.target.value })}
                  className="w-2/5 px-1.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Col</option>
                  {numericCols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={draft.numericMin ?? ''}
                  onChange={(e) => setDraft({ ...draft, numericMin: e.target.value })}
                  disabled={!draft.numericFilterColumn}
                  placeholder="Min"
                  className="w-[30%] px-1.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
                <input
                  type="number"
                  value={draft.numericMax ?? ''}
                  onChange={(e) => setDraft({ ...draft, numericMax: e.target.value })}
                  disabled={!draft.numericFilterColumn}
                  placeholder="Max"
                  className="w-[30%] px-1.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
              </div>
            </div>
          </div>

          {/* Row 3: Interactive Display Toggles */}
          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700 dark:text-slate-300 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.excludeAnomalies}
                onChange={(e) => setDraft({ ...draft, excludeAnomalies: e.target.checked })}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              Exclude Statistical Outliers (|Z| &gt; 2.5)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.showGridlines}
                onChange={(e) => setDraft({ ...draft, showGridlines: e.target.checked })}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              Show Chart Gridlines
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.showDataTable}
                onChange={(e) => setDraft({ ...draft, showDataTable: e.target.checked })}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              Show Filtered Data Grid
            </label>
          </div>
        </div>
      )}

      {/* TAB 1: LIVE INTERACTIVE DASHBOARD */}
      {subTab === 'dashboard' && (
        <div className="space-y-6">
          {/* 4-Column Executive KPI Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-2 lg:grid-cols-4 gap-5">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Filtered Records</p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {(filteredTable?.rows.length ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {filteredAnalytics ? `${filteredAnalytics.completeness}% completeness` : 'No dataset loaded'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {resolvedPrimaryMetric
                  ? `${draft.aggregation.toUpperCase()} · ${resolvedPrimaryMetric}`
                  : 'Primary Metric'}
              </p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {primaryProfile
                  ? (draft.aggregation === 'avg'
                      ? primaryProfile.mean ?? 0
                      : draft.aggregation === 'max'
                        ? primaryProfile.max ?? 0
                        : draft.aggregation === 'min'
                          ? primaryProfile.min ?? 0
                          : primaryProfile.sum ?? 0
                    ).toLocaleString(undefined, { maximumFractionDigits: 2 })
                  : '—'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {primaryProfile
                  ? `Mean ${(primaryProfile.mean ?? 0).toFixed(2)} · σ ${(primaryProfile.stdDev ?? 0).toFixed(2)}`
                  : 'Select numeric column'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {resolvedSecondaryMetric ? `Mean · ${resolvedSecondaryMetric}` : 'Unique Segments'}
              </p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {secondaryProfile
                  ? (secondaryProfile.mean ?? 0).toLocaleString(undefined, {
                      maximumFractionDigits: 2,
                    })
                  : groupedChartData.length.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {secondaryProfile
                  ? `Sum ${(secondaryProfile.sum ?? 0).toLocaleString(undefined, { maximumFractionDigits: 1 })}`
                  : `Grouped by ${resolvedGroupBy || 'dimension'}`}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Statistical Outliers</p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {(filteredAnalytics?.anomalies.length ?? 0).toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {filteredAnalytics && filteredAnalytics.correlations.length > 0
                  ? `Top r = ${filteredAnalytics.correlations[0].r.toFixed(2)}`
                  : 'Z-score audit (|Z| >= 2.5)'}
              </p>
            </div>
          </div>

          {/* Primary + Secondary Split Dashboard Viewport */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {primaryChartLabel} by {resolvedGroupBy || 'Dimension'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Template: {currentTemplate.name} · {draft.chartType.toUpperCase()} view
                  </p>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {groupedChartData.length} group(s) shown
                </span>
              </div>
              {renderPrimaryVisualization()}
            </div>

            <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {currentTemplate.secondaryChartKind === 'pie'
                    ? 'Segment Share Breakdown'
                    : currentTemplate.secondaryChartKind === 'scatter'
                      ? 'Multi-Factor Correlation Scatter'
                      : currentTemplate.secondaryChartKind === 'trend'
                        ? 'Volume Trajectory'
                        : 'Metric Distribution Histogram'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Synchronized live with active filters
                </p>
              </div>
              {renderSecondaryVisualization()}
            </div>
          </div>

          {/* Ranked Breakdown & Optional Filtered Records Table */}
          {draft.showDataTable && filteredTable && filteredTable.rows.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Filtered Analysis Records ({filteredTable.rows.length.toLocaleString()})
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Showing first {Math.min(30, filteredTable.rows.length)} matching rows
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      {filteredTable.columns.slice(0, 8).map((c) => (
                        <th
                          key={c.name}
                          className={`py-2 px-3 font-medium whitespace-nowrap ${
                            c.type === 'number' ? 'text-right' : 'text-left'
                          }`}
                        >
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {filteredTable.rows.slice(0, 30).map((row) => (
                      <tr key={row._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        {filteredTable.columns.slice(0, 8).map((c) => (
                          <td
                            key={c.name}
                            className={`py-2 px-3 whitespace-nowrap ${
                              c.type === 'number'
                                ? 'text-right font-mono tabular-nums text-slate-800 dark:text-slate-200'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {typeof row[c.name] === 'number'
                              ? (row[c.name] as number).toLocaleString()
                              : String(row[c.name] ?? '—')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MULTIPLE DASHBOARD TEMPLATES GALLERY */}
      {subTab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Industry Dashboard Blueprints & Layouts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Preview the exact structural layout of each dashboard template, apply it to your current data, save it as a separate dashboard, or create a matching empty schema.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {DASHBOARD_TEMPLATES.map((tmpl) => {
              const isSelected = draft.templateId === tmpl.id;
              return (
                <div
                  key={tmpl.id}
                  className={`bg-white dark:bg-slate-900 border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                    isSelected
                      ? 'border-blue-500 dark:border-blue-500'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-3">
                    <div>
                      <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                        {tmpl.category}
                      </p>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {tmpl.name}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {tmpl.industries}
                      </p>
                    </div>

                    <TemplateWireframePreview template={tmpl} />

                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {tmpl.summary}
                    </p>

                    <ul className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                      {tmpl.layoutSpec.map((line) => (
                        <li key={line}>• {line}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleApplyTemplate(tmpl)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
                    >
                      Apply Layout
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCreateNewDashboard(tmpl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                    >
                      <Copy className="w-3 h-3" />
                      Save as New
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCreateStarterSchema(
                          tmpl.starterTableName,
                          tmpl.starterColumns,
                          `Empty schema created from ${tmpl.name} dashboard template.`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap"
                    >
                      <Database className="w-3 h-3" />
                      Empty Schema
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: DEEP STATISTICAL ANALYSIS WORKBENCH */}
      {subTab === 'statistics' && (
        <div className="space-y-6">
          {!filteredTable || filteredTable.rows.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No filtered records available for statistical analysis
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Import a CSV/JSON dataset or clear active filters to inspect quartiles, skewness, Pearson correlations, and Z-score anomalies.
              </p>
            </div>
          ) : (
            <>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Numeric Column Quantitative Audit ({extendedStats.length} numeric fields)
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2 pr-3 font-medium">Column</th>
                        <th className="py-2 px-2.5 font-medium text-right">Non-Null</th>
                        <th className="py-2 px-2.5 font-medium text-right">Min</th>
                        <th className="py-2 px-2.5 font-medium text-right">P25</th>
                        <th className="py-2 px-2.5 font-medium text-right">Median</th>
                        <th className="py-2 px-2.5 font-medium text-right">Mean</th>
                        <th className="py-2 px-2.5 font-medium text-right">P75</th>
                        <th className="py-2 px-2.5 font-medium text-right">Max</th>
                        <th className="py-2 px-2.5 font-medium text-right">StdDev</th>
                        <th className="py-2 pl-2.5 font-medium text-right">Skew</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {extendedStats.map((s) => (
                        <tr key={s.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">
                            {s.name}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {s.nonNullCount.toLocaleString()}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {s.min?.toFixed(2)}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {s.p25}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                            {s.median?.toFixed(2)}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {s.mean?.toFixed(2)}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {s.p75}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {s.max?.toFixed(2)}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {s.stdDev?.toFixed(2)}
                          </td>
                          <td className="py-2 pl-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {s.skewness}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                {/* Pearson Correlations */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Pearson Correlation Pairs
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Click any pair to open it directly in the Live Dashboard Scatter view.
                    </p>
                  </div>
                  {filteredAnalytics && filteredAnalytics.correlations.length > 0 ? (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {filteredAnalytics.correlations.slice(0, 10).map((c) => (
                        <button
                          key={`${c.colA}_${c.colB}`}
                          type="button"
                          onClick={() => {
                            setDraft((prev) => ({
                              ...prev,
                              primaryMetric: c.colB,
                              secondaryMetric: c.colA,
                              chartType: 'scatter',
                            }));
                            setSubTab('dashboard');
                          }}
                          className="w-full py-2.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded"
                        >
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {c.colA} ↔ {c.colB}
                          </span>
                          <span
                            className={`text-xs font-mono tabular-nums font-semibold ${
                              Math.abs(c.r) >= 0.7
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            r = {c.r.toFixed(3)}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                      At least 2 numeric columns with 3+ rows are required to compute correlations.
                    </p>
                  )}
                </div>

                {/* Statistical Outlier Audit */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Z-Score Statistical Anomalies ({filteredAnalytics?.anomalies.length ?? 0})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Records deviating more than 2.5 standard deviations from the filtered column mean.
                    </p>
                  </div>
                  {filteredAnalytics && filteredAnalytics.anomalies.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                            <th className="py-2 pr-2 font-medium">Row</th>
                            <th className="py-2 px-2 font-medium">Column</th>
                            <th className="py-2 px-2 font-medium text-right">Value</th>
                            <th className="py-2 pl-2 font-medium text-right">Z-Score</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                          {filteredAnalytics.anomalies.slice(0, 12).map((a, idx) => (
                            <tr key={`${a.rowId}_${a.column}_${idx}`}>
                              <td className="py-2 pr-2 font-mono tabular-nums text-slate-500">
                                #{a.rowIndex + 1}
                              </td>
                              <td className="py-2 px-2 font-medium text-slate-900 dark:text-slate-100">
                                {a.column}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                {a.value.toLocaleString()}
                              </td>
                              <td className="py-2 pl-2 text-right font-mono tabular-nums font-semibold text-red-600 dark:text-red-400">
                                {a.zScore > 0 ? `+${a.zScore.toFixed(2)}` : a.zScore.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                      No extreme statistical outliers detected in the filtered view.
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: ENTERPRISE INDUSTRY BUSINESS INTEGRATIONS DIRECTORY */}
      {subTab === 'enterprise' && (
        <div className="space-y-5">
          {/* Sector Filter & Search Toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Enterprise Industry Integrations Hub
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Connect Google, Microsoft, Oracle, JPMorgan Chase, BlackRock, Accenture, Cognizant, Infosys, Capgemini, AWS, SAP, and Snowflake directly to your User Profile, Real-Time Auto-Sync, and Automated Workflows.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
              >
                <Plug className="w-3.5 h-3.5" />
                Manage Connected ({integrations.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg gap-1">
                {(
                  [
                    'All',
                    'Cloud & Hyperscalers',
                    'Financial Services & Asset Mgmt',
                    'Global IT & Consulting',
                    'Enterprise ERP & Data Cloud',
                  ] as const
                ).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSectorFilter(sec)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      sectorFilter === sec
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {sec}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={enterpriseSearch}
                  onChange={(e) => setEnterpriseSearch(e.target.value)}
                  placeholder="Search Google, JPMorgan, Infosys..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {connSuccess && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{connSuccess}</span>
              </p>
            )}
          </div>

          {/* Inline Enterprise Connector Setup Panel */}
          {connectingProvider && (
            <form
              onSubmit={handleSaveEnterpriseConnection}
              className="bg-white dark:bg-slate-900 border border-blue-500 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                    Connect Enterprise Integration · {connectingProvider.sector}
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {connectingProvider.company} — {connectingProvider.platformName}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setConnectingProvider(null)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Cancel
                </button>
              </div>

              {connError && (
                <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{connError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Connection Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={connName}
                    onChange={(e) => setConnName(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Direction
                  </label>
                  <select
                    value={connDirection}
                    onChange={(e) =>
                      setConnDirection(e.target.value as BusinessIntegrationDirection)
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="bidirectional">Bidirectional (REST Ingest + Webhook)</option>
                    <option value="outbound_webhook">Outbound HTTPS Webhook</option>
                    <option value="inbound_api">Inbound Live REST API</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Auto-Trigger Event
                  </label>
                  <select
                    value={connTrigger}
                    onChange={(e) =>
                      setConnTrigger(e.target.value as BusinessIntegration['eventTrigger'])
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="on_ingest">On Live Stream Ingest</option>
                    <option value="anomaly_detected">On Statistical Anomaly</option>
                    <option value="workflow_complete">On Workflow Completion</option>
                    <option value="manual">Manual Push Only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Linked Workspace Table
                  </label>
                  <select
                    value={connTableId}
                    onChange={(e) => setConnTableId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">All Workspace Tables</option>
                    {tables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {connDirection !== 'inbound_api' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Enterprise HTTPS Webhook Endpoint URL *
                  </label>
                  <input
                    type="url"
                    required
                    value={connEndpoint}
                    onChange={(e) => setConnEndpoint(e.target.value)}
                    placeholder={connectingProvider.endpointPlaceholder}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Linked to profile:{' '}
                  <strong className="font-medium text-slate-800 dark:text-slate-200">
                    {activeProfile ? activeProfile.fullName : 'Workspace Default'}
                  </strong>
                </p>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
                >
                  <Plug className="w-3.5 h-3.5" />
                  Save Enterprise Integration
                </button>
              </div>
            </form>
          )}

          {/* Enterprise Directory Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {visibleEnterprises.map((bp) => {
              const linkedCount = integrations.filter((i) => i.provider === bp.provider).length;
              return (
                <div
                  key={bp.provider}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-slate-900 dark:bg-slate-800 text-white font-mono text-xs font-semibold flex items-center justify-center shrink-0">
                          {bp.monogram}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {bp.company}
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {bp.sector}
                          </p>
                        </div>
                      </div>
                      {linkedCount > 0 && (
                        <span className="text-[11px] font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {linkedCount} linked
                        </span>
                      )}
                    </div>

                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {bp.platformName}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {bp.summary}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {bp.capabilities.join(' · ')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => openEnterpriseConnector(bp)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
                    >
                      <Plug className="w-3 h-3" />
                      Connect
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const tmpl = DASHBOARD_TEMPLATES.find(
                          (t) => t.id === bp.recommendedTemplate
                        );
                        if (tmpl) handleApplyTemplate(tmpl);
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                    >
                      Open Template
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCreateStarterSchema(
                          bp.starterTableName,
                          bp.starterColumns,
                          `Empty enterprise schema for ${bp.company} (${bp.platformName}).`
                        )
                      }
                      className="px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap"
                    >
                      + Empty Schema
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
