import React, { useState, useRef } from 'react';
import { X, Upload, Plus, Trash2, FileSpreadsheet, Table as TableIcon, AlertCircle } from 'lucide-react';
import type { ColumnSchema, ColumnType, DataRecord, UserTable } from '../types/data';
import { generateId, parseCsvFile, parseJsonFile } from '../lib/analytics';

interface DataImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateTable: (table: UserTable) => void;
}

export const DataImportModal: React.FC<DataImportModalProps> = ({
  isOpen,
  onClose,
  onCreateTable,
}) => {
  const [mode, setMode] = useState<'upload' | 'manual'>('upload');
  const [tableName, setTableName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);

  // Upload state
  const [parsedPreview, setParsedPreview] = useState<{
    columns: ColumnSchema[];
    rows: DataRecord[];
    source: 'csv' | 'json';
    fileName: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Manual schema builder state
  const [manualColumns, setManualColumns] = useState<ColumnSchema[]>([
    { name: '', type: 'string', required: false },
    { name: '', type: 'number', required: false },
  ]);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setTableName('');
    setDescription('');
    setError(null);
    setParsedPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setManualColumns([
      { name: '', type: 'string', required: false },
      { name: '', type: 'number', required: false },
    ]);
    onClose();
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setParsing(true);
    try {
      const lower = file.name.toLowerCase();
      let result: { columns: ColumnSchema[]; rows: DataRecord[] };
      let source: 'csv' | 'json';

      if (lower.endsWith('.csv')) {
        result = await parseCsvFile(file);
        source = 'csv';
      } else if (lower.endsWith('.json')) {
        result = await parseJsonFile(file);
        source = 'json';
      } else {
        throw new Error('Please upload a .csv or .json file.');
      }

      setParsedPreview({ ...result, source, fileName: file.name });
      if (!tableName.trim()) {
        const cleanBase = file.name.replace(/\.(csv|json)$/i, '').replace(/[_-]+/g, ' ').trim();
        setTableName(cleanBase || 'User Dataset');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse file.');
      setParsedPreview(null);
    } finally {
      setParsing(false);
    }
  };

  const handleUploadConfirm = () => {
    if (!parsedPreview) {
      setError('Select a CSV or JSON file first.');
      return;
    }
    const name = tableName.trim();
    if (!name) {
      setError('Enter a name for this table.');
      return;
    }
    const now = new Date().toISOString();
    const newTable: UserTable = {
      id: generateId('tbl'),
      name,
      description: description.trim(),
      source: parsedPreview.source,
      columns: parsedPreview.columns,
      rows: parsedPreview.rows,
      createdAt: now,
      updatedAt: now,
    };
    onCreateTable(newTable);
    resetAndClose();
  };

  const handleManualConfirm = () => {
    setError(null);
    const name = tableName.trim();
    if (!name) {
      setError('Enter a table name.');
      return;
    }
    const validCols = manualColumns
      .map((c) => ({ ...c, name: c.name.trim() }))
      .filter((c) => c.name.length > 0);

    if (validCols.length === 0) {
      setError('Define at least one column with a valid name.');
      return;
    }
    const uniqueNames = new Set(validCols.map((c) => c.name.toLowerCase()));
    if (uniqueNames.size !== validCols.length) {
      setError('Column names must be unique.');
      return;
    }

    const now = new Date().toISOString();
    const newTable: UserTable = {
      id: generateId('tbl'),
      name,
      description: description.trim(),
      source: 'manual',
      columns: validCols,
      rows: [],
      createdAt: now,
      updatedAt: now,
    };
    onCreateTable(newTable);
    resetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 id="import-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Ingest User Data
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Import your own CSV/JSON dataset or design a custom relational table schema.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-4">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('upload');
                setError(null);
              }}
              className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'upload'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Upload CSV / JSON
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('manual');
                setError(null);
              }}
              className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'manual'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              Create Custom Table
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Table Name
              </label>
              <input
                type="text"
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                placeholder="e.g. Quarterly Operations Ledger"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Description (Optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Business context for AI & analytics"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>
          </div>

          {mode === 'upload' ? (
            <div className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFileChange(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 rounded-xl p-7 text-center bg-slate-50/70 dark:bg-slate-950/60 transition-colors"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    e.target.value = '';
                    void handleFileChange(picked);
                  }}
                />
                <Upload className="w-6 h-6 mx-auto text-slate-400 dark:text-slate-500 mb-2.5" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {parsing ? 'Parsing and inferring schema...' : 'Drop a CSV or JSON file here, or click to browse'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Columns and data types (number, date, category, boolean, string) are inferred automatically.
                </p>
              </div>

              {parsedPreview && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {parsedPreview.fileName}
                    </span>
                    <span className="font-mono tabular-nums shrink-0 ml-3">
                      {parsedPreview.rows.length.toLocaleString()} rows · {parsedPreview.columns.length} columns
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-48 overflow-y-auto">
                    {parsedPreview.columns.map((col, idx) => (
                      <div
                        key={col.name}
                        className="px-4 py-2 flex items-center justify-between text-xs gap-4"
                      >
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {col.name}
                        </span>
                        <select
                          value={col.type}
                          onChange={(e) => {
                            const nextType = e.target.value as ColumnType;
                            setParsedPreview((prev) => {
                              if (!prev) return prev;
                              const nextCols = [...prev.columns];
                              nextCols[idx] = { ...nextCols[idx], type: nextType };
                              return { ...prev, columns: nextCols };
                            });
                          }}
                          className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 font-mono"
                        >
                          <option value="number">number</option>
                          <option value="string">string</option>
                          <option value="category">category</option>
                          <option value="date">date</option>
                          <option value="boolean">boolean</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Schema Columns
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setManualColumns((prev) => [...prev, { name: '', type: 'string', required: false }])
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Column
                </button>
              </div>
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {manualColumns.map((col, idx) => (
                  <div key={idx} className="flex items-center gap-2.5">
                    <input
                      type="text"
                      value={col.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setManualColumns((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, name: val } : c))
                        );
                      }}
                      placeholder={`Column ${idx + 1} name`}
                      className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                    <select
                      value={col.type}
                      onChange={(e) => {
                        const t = e.target.value as ColumnType;
                        setManualColumns((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, type: t } : c))
                        );
                      }}
                      className="w-32 px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                    >
                      <option value="string">string</option>
                      <option value="number">number</option>
                      <option value="category">category</option>
                      <option value="date">date</option>
                      <option value="boolean">boolean</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setManualColumns((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
                      }
                      disabled={manualColumns.length <= 1}
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-30 transition-colors"
                      aria-label="Remove column"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                After creating the table, you can insert records manually in Database Manager or stream live JSON records via the REST Integration endpoint.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/80 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={resetAndClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={mode === 'upload' ? handleUploadConfirm : handleManualConfirm}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {mode === 'upload' ? 'Import Dataset' : 'Create Table'}
          </button>
        </div>
      </div>
    </div>
  );
};
