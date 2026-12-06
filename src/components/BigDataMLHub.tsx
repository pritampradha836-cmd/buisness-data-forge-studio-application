import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Layers,
  Cpu,
  Activity,
  Radio,
  Play,
  Upload,
  Bot,
  Check,
  Copy,
  Download,
  Database,
  Plug,
  AlertCircle,
  Trophy,
  Send,
  UserCircle2,
  SlidersHorizontal,
  Compass,
} from 'lucide-react';
import type {
  ActiveSection,
  AutoMLBenchmarkEntry,
  BusinessIntegration,
  RealTimeScoreEvent,
  TrainedMLModel,
  UserBusinessProfile,
  UserTable,
} from '../types/data';
import { computeTableAnalytics, downloadTextFile } from '../lib/analytics';
import {
  computeBigDataProfile,
  createMaterializedTableFromPipeline,
  formatBytes,
  parseBatchStreamInput,
  runAutoMLBenchmark,
  runMapReducePipeline,
  type MapReduceOp,
  type MapReducePipelineResult,
} from '../lib/bigDataEngine';
import { GoogleWorkspaceActionBar, type GoogleBridgeProps } from './GoogleWorkspaceActionBar';

interface BigDataMLHubProps {
  tables: UserTable[];
  activeTable: UserTable | null;
  models: TrainedMLModel[];
  championModelId: string;
  activeProfile: UserBusinessProfile | null;
  profileIntegrations: BusinessIntegration[];
  sseConnected: boolean;
  realTimeEvents: RealTimeScoreEvent[];
  autoDispatchEnabled: boolean;
  onToggleAutoDispatch: () => void;
  onSelectTable: (tableId: string) => void;
  onCreateTable: (table: UserTable) => void;
  onSaveModels: (models: TrainedMLModel[]) => void;
  onSelectChampionModel: (modelId: string) => void;
  onToggleIntegration: (integration: BusinessIntegration) => void;
  onOpenImport: () => void;
  onNavigate: (section: ActiveSection) => void;
  onAskAgent: (prompt: string) => void;
  googleBridge?: GoogleBridgeProps;
}

type HubTab = 'lakehouse' | 'mapreduce' | 'automl' | 'streaming';

const ALGO_DISPLAY: Record<TrainedMLModel['algorithm'], string> = {
  linear_regression: 'Ridge OLS Regression',
  gradient_boosted_trees: 'Gradient Boosted Trees',
  neural_network_mlp: 'Deep Learning MLP',
  kmeans_clustering: 'K-Means++ Clustering',
  anomaly_isolation: 'Anomaly Isolation',
};

export const BigDataMLHub: React.FC<BigDataMLHubProps> = ({
  tables,
  activeTable,
  models,
  championModelId,
  activeProfile,
  profileIntegrations,
  sseConnected,
  realTimeEvents,
  autoDispatchEnabled,
  onToggleAutoDispatch,
  onSelectTable,
  onCreateTable,
  onSaveModels,
  onSelectChampionModel,
  onToggleIntegration,
  onOpenImport,
  onNavigate,
  onAskAgent,
  googleBridge,
}) => {
  const [tab, setTab] = useState<HubTab>('lakehouse');

  // Lakehouse partitioning controls
  const [partitionCount, setPartitionCount] = useState(6);
  const [partitionKey, setPartitionKey] = useState('');

  // MapReduce ETL controls
  const [mrFilterCol, setMrFilterCol] = useState('');
  const [mrFilterOp, setMrFilterOp] = useState<'contains' | 'eq' | 'gt' | 'lt'>('contains');
  const [mrFilterVal, setMrFilterVal] = useState('');
  const [mrGroupBy, setMrGroupBy] = useState('');
  const [mrOperation, setMrOperation] = useState<MapReduceOp>('count');
  const [mrMetricCol, setMrMetricCol] = useState('');
  const [mrLimit, setMrLimit] = useState(25);
  const [mrResult, setMrResult] = useState<MapReducePipelineResult | null>(null);
  const [mrNotice, setMrNotice] = useState<string | null>(null);

  // AutoML Leaderboard state
  const [autoTargetCol, setAutoTargetCol] = useState('');
  const [benchmarkResults, setBenchmarkResults] = useState<AutoMLBenchmarkEntry[]>([]);
  const [benchmarkError, setBenchmarkError] = useState<string | null>(null);

  // Real-Time Big Data Stream Producer state
  const [streamSource, setStreamSource] = useState('External Stream Producer');
  const [streamPayload, setStreamPayload] = useState('');
  const [streamBusy, setStreamBusy] = useState(false);
  const [streamFeedback, setStreamFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const analytics = useMemo(
    () => (activeTable ? computeTableAnalytics(activeTable) : null),
    [activeTable]
  );
  const numericCols = analytics?.numericColumns ?? [];

  const resolvedPartitionKey = useMemo(() => {
    if (!activeTable || activeTable.columns.length === 0) return '_id';
    if (partitionKey && activeTable.columns.some((c) => c.name === partitionKey)) {
      return partitionKey;
    }
    return activeTable.columns[0].name;
  }, [activeTable, partitionKey]);

  const bigDataProfile = useMemo(() => {
    if (!activeTable) return null;
    return computeBigDataProfile(activeTable, partitionCount, resolvedPartitionKey);
  }, [activeTable, partitionCount, resolvedPartitionKey]);

  const totalWorkspaceRows = useMemo(
    () => tables.reduce((sum, t) => sum + t.rows.length, 0),
    [tables]
  );

  const totalWorkspaceBytes = useMemo(() => {
    return tables.reduce((sum, t) => {
      const p = computeBigDataProfile(t, 4);
      return sum + p.estimatedBytes;
    }, 0);
  }, [tables]);

  const tableModels = useMemo(() => {
    if (!activeTable) return models;
    return models.filter((m) => m.tableId === activeTable.id);
  }, [models, activeTable]);

  const championModel = useMemo(() => {
    if (championModelId) {
      const exact = models.find((m) => m.id === championModelId);
      if (exact) return exact;
    }
    if (activeTable) {
      const forTable = models.find(
        (m) => m.tableId === activeTable.id && m.inferenceArtifact && m.inferenceArtifact.type !== 'kmeans'
      );
      if (forTable) return forTable;
    }
    return models.find((m) => m.inferenceArtifact && m.inferenceArtifact.type !== 'kmeans') ?? models[0] ?? null;
  }, [models, championModelId, activeTable]);

  const effectiveGroupBy = useMemo(() => {
    if (!activeTable || activeTable.columns.length === 0) return '';
    if (mrGroupBy && activeTable.columns.some((c) => c.name === mrGroupBy)) return mrGroupBy;
    const cat = activeTable.columns.find((c) => c.type === 'category' || c.type === 'string');
    return cat?.name ?? activeTable.columns[0].name;
  }, [activeTable, mrGroupBy]);

  const effectiveMetricCol = useMemo(() => {
    if (numericCols.length === 0) return '';
    if (mrMetricCol && numericCols.includes(mrMetricCol)) return mrMetricCol;
    return numericCols[0];
  }, [numericCols, mrMetricCol]);

  const streamChartData = useMemo(() => {
    return [...realTimeEvents]
      .slice(0, 20)
      .reverse()
      .map((evt, idx) => ({
        batch: `#${idx + 1}`,
        time: new Date(evt.timestamp).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        records: evt.recordCount,
        anomalies: evt.anomalyCount,
        drift: evt.driftScore,
        latencyMs: evt.latencyMs,
      }));
  }, [realTimeEvents]);

  const autoDispatchCount = useMemo(
    () => realTimeEvents.reduce((sum, e) => sum + e.autoDispatchedIntegrations.length, 0),
    [realTimeEvents]
  );

  const handleRunMapReduce = () => {
    if (!activeTable || !effectiveGroupBy) return;
    const result = runMapReducePipeline(activeTable, {
      filterColumn: mrFilterCol || undefined,
      filterOperator: mrFilterOp,
      filterValue: mrFilterVal || undefined,
      groupByColumn: effectiveGroupBy,
      metricColumn: mrOperation === 'count' ? undefined : effectiveMetricCol || undefined,
      operation: mrOperation,
      sortDesc: true,
      limit: mrLimit,
    });
    setMrResult(result);
    setMrNotice(null);
  };

  const handleMaterializePipeline = () => {
    if (!activeTable || !mrResult || !effectiveGroupBy) return;
    const materialized = createMaterializedTableFromPipeline(
      activeTable.name,
      effectiveGroupBy,
      mrResult
    );
    onCreateTable(materialized);
    setMrNotice(`Materialized "${materialized.name}" (${materialized.rows.length} rows) and linked to your profile.`);
  };

  const handleExportPipelineNdjson = () => {
    if (!mrResult || !activeTable) return;
    const ndjson = mrResult.rows
      .map((r) => {
        const { _id, ...clean } = r;
        return JSON.stringify(clean);
      })
      .join('\n');
    downloadTextFile(
      `${activeTable.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_mapreduce.ndjson`,
      ndjson,
      'application/x-ndjson'
    );
  };

  const handleRunAutoML = () => {
    if (!activeTable) return;
    setBenchmarkError(null);
    try {
      const results = runAutoMLBenchmark(activeTable, {
        targetColumn: autoTargetCol || undefined,
      });
      setBenchmarkResults(results);
      if (results.length > 0) {
        onSaveModels(results.map((r) => r.model));
        onSelectChampionModel(results[0].model.id);
      }
    } catch (err) {
      setBenchmarkError(err instanceof Error ? err.message : 'AutoML benchmark failed.');
    }
  };

  const handleStreamBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable) return;
    setStreamBusy(true);
    setStreamFeedback(null);
    try {
      const records = parseBatchStreamInput(streamPayload);
      const res = await fetch(`/api/bigdata/stream-ingest/${encodeURIComponent(activeTable.id)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Data-Source': streamSource.trim() || 'Big Data Stream Producer',
        },
        body: JSON.stringify({
          source: streamSource.trim() || 'Big Data Stream Producer',
          records,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setStreamFeedback({
        ok: true,
        text: `Streamed ${data.recordCount} record(s) in ${data.durationMs}ms (${Number(data.throughputRecPerSec).toLocaleString()} rec/s) · Live scoring & auto-integrations triggered.`,
      });
      setStreamPayload('');
    } catch (err) {
      setStreamFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to stream batch.',
      });
    } finally {
      setStreamBusy(false);
    }
  };

  const curlSnippet = activeTable
    ? `curl -X POST "${origin}/api/bigdata/stream-ingest/${activeTable.id}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-Data-Source: Kafka-Bridge" \\\n  -d '{"records":[{${activeTable.columns
        .slice(0, 3)
        .map((c) => `"${c.name}":${c.type === 'number' ? '0' : '"value"'}`)
        .join(',')}}]}'`
    : '';

  const handleCopyCurl = () => {
    if (!curlSnippet) return;
    navigator.clipboard?.writeText(curlSnippet);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1800);
  };

  if (tables.length === 0 || !activeTable) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 max-w-3xl">
        <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
          Big Data & Real-Time ML Systems
        </p>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 mt-1.5">
          Distributed Partitioning, AutoML & Real-Time Analytics
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
          Import your own CSV/JSON dataset or create an empty schema to profile hash-partitioned lakehouse shards, execute Spark/MapReduce aggregations, benchmark OLS vs. Gradient Boosted Trees vs. Deep Learning MLP, and score live SSE streaming batches with automatic business integration dispatch.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Dataset
          </button>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <UserCircle2 className="w-3.5 h-3.5" />
            {activeProfile ? `Profile: ${activeProfile.fullName}` : 'Configure User Profile'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {googleBridge && (
        <GoogleWorkspaceActionBar
          bridge={googleBridge}
          title="Big Data & Real-Time Ops — Google Workspace Bridge"
          subtitle="Export lakehouse datasets to Sheets, post stream/AutoML alerts to Google Chat or Gmail, log triage Tasks, or open an instant Google Meet room."
          actions={[
            'driveImport',
            'sheetsExport',
            'docsReport',
            'gmailSend',
            'chatPost',
            'tasksCreate',
            'meetSpace',
            'firestoreSync',
          ]}
          tableToExport={activeTable}
          defaultTaskTitle={`Review Big Data & AutoML benchmark on ${activeTable.name}`}
          getReportContent={() => ({
            title: `Big Data & AutoML Operations Brief — ${activeTable.name}`,
            subtitle: `${activeTable.rows.length.toLocaleString()} records · ${models.length} models · ${realTimeEvents.length} stream events`,
            body: [
              `BIG DATA & REAL-TIME ML SYSTEMS BRIEF`,
              `Dataset: ${activeTable.name} (${activeTable.rows.length.toLocaleString()} rows × ${activeTable.columns.length} cols)`,
              `SSE Real-Time Stream: ${sseConnected ? 'Connected' : 'Reconnecting'} (${realTimeEvents.length} live scored events)`,
              `Trained Models: ${models.length}${championModelId ? ` | Active Champion ID: ${championModelId}` : ''}`,
              `Connected Profile Webhooks: ${profileIntegrations.filter((i) => i.enabled).length} enabled`,
              `Generated by DataForge Studio · ${new Date().toLocaleString()}`,
            ].join('\n'),
          })}
          compact
        />
      )}
      {/* Top Unified Header & KPI Summary Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Big Data & Real-Time ML Systems
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span>
                Table: <strong className="font-medium text-slate-800 dark:text-slate-200">{activeTable.name}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Profile:{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {activeProfile ? `${activeProfile.fullName}${activeProfile.organization ? ` (${activeProfile.organization})` : ''}` : 'Create Profile'}
                </button>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    sseConnected ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {sseConnected ? 'Real-Time SSE Stream Connected' : 'Reconnecting SSE Stream'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {googleBridge?.onOpenDeepXai && championModelId && (
              <button
                type="button"
                onClick={() => googleBridge.onOpenDeepXai?.(championModelId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/40 hover:bg-blue-100/70 rounded-lg whitespace-nowrap shrink-0"
              >
                <Compass className="w-3.5 h-3.5" />
                Explain Champion (XAI)
              </button>
            )}
            {tables.length > 1 && (
              <select
                value={activeTable.id}
                onChange={(e) => onSelectTable(e.target.value)}
                aria-label="Select Big Data table"
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.rows.length.toLocaleString()} rows)
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                setTab('automl');
                handleRunAutoML();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Cpu className="w-3.5 h-3.5" />
              Run AutoML
            </button>
            <button
              type="button"
              onClick={() =>
                onAskAgent(
                  `Analyze my Big Data table "${activeTable.name}" (${activeTable.rows.length} rows, ${bigDataProfile?.partitionCount ?? 6} shards, skew ${bigDataProfile?.skewRatio ?? 1}x), run run_automl_benchmark to compare OLS, GBDT, and MLP, and recommend real-time streaming & business integration actions for ${activeProfile ? activeProfile.fullName : 'my workspace'}.`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Bot className="w-3.5 h-3.5" />
              Ask AI Copilot
            </button>
          </div>
        </div>

        {/* 4-Column Tabular KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Lakehouse Volume</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {totalWorkspaceRows.toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {tables.length} table(s) · {formatBytes(totalWorkspaceBytes)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Partition Balance</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {bigDataProfile ? `${bigDataProfile.skewRatio.toFixed(2)}x` : '1.00x'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {bigDataProfile?.partitionCount ?? 6} shards · {formatBytes(bigDataProfile?.estimatedBytes ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Champion ML Model</p>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1 truncate">
              {championModel ? ALGO_DISPLAY[championModel.algorithm] : 'Not trained yet'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
              {championModel
                ? championModel.metrics.r2 !== undefined
                  ? `R² ${championModel.metrics.r2} · RMSE ${championModel.metrics.rmse}`
                  : championModel.metrics.accuracy !== undefined
                    ? `Accuracy ${(championModel.metrics.accuracy * 100).toFixed(1)}%`
                    : `${tableModels.length} model(s) on table`
                : 'Run AutoML to promote'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Real-Time Auto-Sync</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {realTimeEvents.length}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {autoDispatchCount} integration push(es) · {profileIntegrations.filter((i) => i.enabled).length} active
            </p>
          </div>
        </div>

        {/* Segmented Sub-View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg gap-1">
            {(
              [
                { id: 'lakehouse', label: 'Partitioning & Lakehouse', icon: Layers },
                { id: 'mapreduce', label: 'MapReduce ETL', icon: SlidersHorizontal },
                { id: 'automl', label: 'AutoML & Real-Time Scoring', icon: Cpu },
                { id: 'streaming', label: 'Live Stream & Integrations', icon: Radio },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    tab === item.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleAutoDispatch}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              autoDispatchEnabled
                ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            <Plug className="w-3.5 h-3.5" />
            {autoDispatchEnabled ? 'Auto-Integrations: On' : 'Auto-Integrations: Paused'}
          </button>
        </div>
      </div>

      {/* TAB 1: PARTITIONING & LAKEHOUSE */}
      {tab === 'lakehouse' && bigDataProfile && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Hash Partition Distribution */}
          <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Hash Partitioning & Shard Balance
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  FNV-1a deterministic sharding across {bigDataProfile.totalRows.toLocaleString()} records · Avg row{' '}
                  <span className="font-mono tabular-nums">{bigDataProfile.avgRowBytes} B</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={resolvedPartitionKey}
                  onChange={(e) => setPartitionKey(e.target.value)}
                  aria-label="Partition key column"
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {activeTable.columns.map((c) => (
                    <option key={c.name} value={c.name}>
                      Key: {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={partitionCount}
                  onChange={(e) => setPartitionCount(Number(e.target.value))}
                  aria-label="Shard count"
                  className="px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {[2, 4, 6, 8, 12, 16].map((n) => (
                    <option key={n} value={n}>
                      {n} Shards
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {bigDataProfile.totalRows === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                No rows in this table yet. Import CSV/JSON data or stream live records to inspect partition distribution.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={bigDataProfile.partitions}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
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
                    <Bar dataKey="rowCount" name="Rows" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-3">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 pr-3 font-medium">Shard</th>
                    <th className="py-2 px-3 font-medium text-right">Rows</th>
                    <th className="py-2 px-3 font-medium text-right">Share</th>
                    <th className="py-2 px-3 font-medium text-right">Footprint</th>
                    <th className="py-2 pl-3 font-medium text-right">Null Cells</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {bigDataProfile.partitions.map((p) => (
                    <tr key={p.partitionId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">
                        {p.label}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {p.rowCount.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {p.sharePct}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatBytes(p.estimatedBytes)}
                      </td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {p.nullCells.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Columnar Storage & Encoding Planner */}
          <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Columnar Storage & Cardinality Audit
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Recommended Parquet/ORC encoding based on live column cardinality.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 pr-2 font-medium">Column</th>
                    <th className="py-2 px-2 font-medium text-right">Unique</th>
                    <th className="py-2 pl-2 font-medium text-right">Encoding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {bigDataProfile.columnCompressionEstimate.map((col) => (
                    <tr key={col.column} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2 pr-2">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[160px]">
                          {col.column}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{col.type}</p>
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {col.cardinality.toLocaleString()}
                        <span className="block text-[10px] text-slate-400">
                          {col.cardinalityRatio}%
                        </span>
                      </td>
                      <td className="py-2 pl-2 text-right font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {col.recommendedEncoding}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MAPREDUCE & ETL PIPELINE */}
      {tab === 'mapreduce' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Spark / MapReduce Aggregation Pipeline
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Filter records, shuffle by group key, compute aggregations, and materialize the output as a linked user table.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunMapReduce}
                disabled={activeTable.rows.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                Execute Pipeline
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  1. Optional Filter Column
                </label>
                <select
                  value={mrFilterCol}
                  onChange={(e) => setMrFilterCol(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="">All records (no filter)</option>
                  {activeTable.columns.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} ({c.type})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Filter Condition
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={mrFilterOp}
                    onChange={(e) => setMrFilterOp(e.target.value as 'contains' | 'eq' | 'gt' | 'lt')}
                    disabled={!mrFilterCol}
                    className="px-2 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                  >
                    <option value="contains">contains</option>
                    <option value="eq">=</option>
                    <option value="gt">&gt;</option>
                    <option value="lt">&lt;</option>
                  </select>
                  <input
                    type="text"
                    value={mrFilterVal}
                    onChange={(e) => setMrFilterVal(e.target.value)}
                    disabled={!mrFilterCol}
                    placeholder="Value..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  2. Group-By Partition Key
                </label>
                <select
                  value={effectiveGroupBy}
                  onChange={(e) => setMrGroupBy(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {activeTable.columns.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  3. Reduce Aggregation
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={mrOperation}
                    onChange={(e) => setMrOperation(e.target.value as MapReduceOp)}
                    className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="count">COUNT</option>
                    <option value="sum" disabled={numericCols.length === 0}>SUM</option>
                    <option value="avg" disabled={numericCols.length === 0}>AVG</option>
                    <option value="min" disabled={numericCols.length === 0}>MIN</option>
                    <option value="max" disabled={numericCols.length === 0}>MAX</option>
                  </select>
                  {mrOperation !== 'count' && (
                    <select
                      value={effectiveMetricCol}
                      onChange={(e) => setMrMetricCol(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      {numericCols.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="number"
                    min={5}
                    max={250}
                    value={mrLimit}
                    onChange={(e) => setMrLimit(Number(e.target.value) || 25)}
                    title="Top N groups"
                    className="w-16 px-2 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>
          </div>

          {mrResult && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Pipeline Output
                  </span>{' '}
                  · <span className="font-mono tabular-nums">{mrResult.inputRows.toLocaleString()}</span> in →{' '}
                  <span className="font-mono tabular-nums">{mrResult.filteredRows.toLocaleString()}</span> filtered →{' '}
                  <span className="font-mono tabular-nums">{mrResult.groupsProduced.toLocaleString()}</span> groups in{' '}
                  <span className="font-mono tabular-nums">{mrResult.durationMs}ms</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleMaterializePipeline}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
                  >
                    <Database className="w-3.5 h-3.5" />
                    Materialize as Linked Table
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPipelineNdjson}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export NDJSON
                  </button>
                </div>
              </div>

              {mrNotice && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400">{mrNotice}</p>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      {mrResult.columns.map((c) => (
                        <th
                          key={c.name}
                          className={`py-2 px-3 font-medium ${
                            c.type === 'number' ? 'text-right' : 'text-left'
                          }`}
                        >
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {mrResult.rows.slice(0, 40).map((row) => (
                      <tr key={row._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        {mrResult.columns.map((c) => (
                          <td
                            key={c.name}
                            className={`py-2 px-3 ${
                              c.type === 'number'
                                ? 'text-right font-mono tabular-nums text-slate-700 dark:text-slate-300'
                                : 'text-slate-900 dark:text-slate-100 font-medium'
                            }`}
                          >
                            {typeof row[c.name] === 'number'
                              ? (row[c.name] as number).toLocaleString()
                              : String(row[c.name] ?? '')}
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

      {/* TAB 3: AUTOML LEADERBOARD & REAL-TIME SCORING */}
      {tab === 'automl' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  AutoML Competitive Model Leaderboard
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Trains Ridge OLS Regression, Gradient Boosted Decision Trees (GBDT), and Deep Learning MLP side-by-side and promotes the winning Champion model for real-time stream inference.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {numericCols.length >= 2 && (
                  <select
                    value={autoTargetCol}
                    onChange={(e) => setAutoTargetCol(e.target.value)}
                    aria-label="AutoML target column"
                    className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Target: Auto-Select</option>
                    {numericCols.map((c) => (
                      <option key={c} value={c}>
                        Target: {c}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={handleRunAutoML}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run AutoML Benchmark
                </button>
              </div>
            </div>

            {benchmarkError && (
              <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{benchmarkError}</span>
              </div>
            )}

            {benchmarkResults.length > 0 && (
              <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-3">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2 pr-3 font-medium">Rank</th>
                      <th className="py-2 px-3 font-medium">Algorithm</th>
                      <th className="py-2 px-3 font-medium">Target</th>
                      <th className="py-2 px-3 font-medium text-right">Primary Score</th>
                      <th className="py-2 px-3 font-medium text-right">RMSE</th>
                      <th className="py-2 px-3 font-medium text-right">Train Time</th>
                      <th className="py-2 pl-3 font-medium text-right">Live Deployment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {benchmarkResults.map((entry, idx) => {
                      const isChamp = championModel?.id === entry.model.id;
                      return (
                        <tr key={entry.model.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-500">
                            #{idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                            {ALGO_DISPLAY[entry.model.algorithm]}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                            {entry.model.target ?? 'Unsupervised'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {entry.primaryScoreLabel}: {entry.primaryScoreValue}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {entry.model.metrics.rmse ?? '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {entry.trainMs}ms
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            {isChamp ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                <Trophy className="w-3.5 h-3.5" />
                                Active Champion
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onSelectChampionModel(entry.model.id)}
                                className="px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                              >
                                Promote Champion
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Existing Registered Models for Active Table */}
            {tableModels.length > 0 && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Model Registry for "{activeTable.name}" ({tableModels.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('ml-pipelines')}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Open ML Studio
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {tableModels.slice(0, 6).map((m) => {
                    const isChamp = championModel?.id === m.id;
                    return (
                      <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {m.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {ALGO_DISPLAY[m.algorithm]} · {m.sampleCount.toLocaleString()} samples
                            {m.metrics.r2 !== undefined ? ` · R² ${m.metrics.r2}` : ''}
                            {m.metrics.rmse !== undefined ? ` · RMSE ${m.metrics.rmse}` : ''}
                          </p>
                        </div>
                        {isChamp ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            <Trophy className="w-3.5 h-3.5" />
                            Live Champion
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectChampionModel(m.id)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md whitespace-nowrap"
                          >
                            Set as Champion
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Live Real-Time Scoring & Feature Drift Log */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Real-Time ML Scoring & Feature Drift Ledger
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Every incoming SSE batch is scored live by the Champion ML model, audited for z-score drift, and routed to matching User Profile Business Integrations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('streaming')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Stream New Batch
              </button>
            </div>

            {realTimeEvents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                No real-time batches ingested yet. Use the Live Stream tab or POST JSON/NDJSON to{' '}
                <span className="font-mono">/api/bigdata/stream-ingest/{activeTable.id}</span>.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2 pr-3 font-medium">Time</th>
                      <th className="py-2 px-3 font-medium">Table / Source</th>
                      <th className="py-2 px-3 font-medium text-right">Records</th>
                      <th className="py-2 px-3 font-medium">Champion Prediction</th>
                      <th className="py-2 px-3 font-medium text-right">Drift |Z|</th>
                      <th className="py-2 px-3 font-medium text-right">Anomalies</th>
                      <th className="py-2 pl-3 font-medium text-right">Auto-Integrations</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {realTimeEvents.slice(0, 25).map((evt) => (
                      <tr key={evt.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 pr-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(evt.timestamp).toLocaleTimeString()}
                        </td>
                        <td className="py-2 px-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{evt.tableName}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{evt.source}</p>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {evt.recordCount.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          {evt.predictionSummary ?? (evt.modelName ? evt.modelName : 'No supervised champion')}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums ${
                            evt.driftScore >= 2
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {evt.driftScore.toFixed(2)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums ${
                            evt.anomalyCount > 0
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : 'text-slate-500'
                          }`}
                        >
                          {evt.anomalyCount}
                        </td>
                        <td className="py-2 pl-3 text-right text-[11px] text-slate-600 dark:text-slate-400">
                          {evt.autoDispatchedIntegrations.length > 0
                            ? evt.autoDispatchedIntegrations.join(', ')
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: LIVE STREAM PRODUCER & AUTOMATIC INTEGRATIONS */}
      {tab === 'streaming' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: High-Throughput NDJSON / JSON Batch Stream Console */}
          <form
            onSubmit={handleStreamBatch}
            className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                High-Throughput Stream Ingest Producer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Stream a JSON array or newline-delimited NDJSON batch (up to 2,500 records/call) directly into "{activeTable.name}" via SSE for real-time analytics, live Champion ML scoring, and automatic integration dispatch.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Producer Source Label
              </label>
              <input
                type="text"
                value={streamSource}
                onChange={(e) => setStreamSource(e.target.value)}
                placeholder="e.g. Kafka-Orders-Topic, IoT-Gateway, ERP-Sync"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  JSON Array or NDJSON Batch Payload
                </label>
                <span className="text-[11px] font-mono text-slate-400 truncate max-w-[260px]">
                  Columns: {activeTable.columns.map((c) => c.name).join(', ')}
                </span>
              </div>
              <textarea
                rows={7}
                required
                value={streamPayload}
                onChange={(e) => setStreamPayload(e.target.value)}
                placeholder={`Paste one JSON object per line (NDJSON) or a JSON array matching "${activeTable.name}" columns...`}
                className="w-full p-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            {streamFeedback && (
              <p
                className={`text-xs font-mono ${
                  streamFeedback.ok
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {streamFeedback.text}
              </p>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                POST /api/bigdata/stream-ingest/{activeTable.id}
              </span>
              <button
                type="submit"
                disabled={streamBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {streamBusy ? 'Streaming...' : 'Stream Batch Live'}
              </button>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  External Producer Command (cURL)
                </span>
                <button
                  type="button"
                  onClick={handleCopyCurl}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {copiedCurl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCurl ? 'Copied' : 'Copy cURL'}
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
                {curlSnippet}
              </pre>
            </div>
          </form>

          {/* Right: Live Throughput Chart + Automatic Business Integrations Routing */}
          <div className="xl:col-span-6 space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Real-Time Stream Volume & Drift Telemetry
                </h2>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  Last {streamChartData.length} batch(es)
                </span>
              </div>
              {streamChartData.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  <Activity className="w-5 h-5 mx-auto mb-2 text-slate-400" />
                  Stream your first live batch to chart real-time ingestion throughput and feature drift.
                </div>
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={streamChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                      <XAxis dataKey="time" tick={{ fontSize: 10 }} />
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
                        dataKey="records"
                        name="Ingested Records"
                        stroke="#2563eb"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="drift"
                        name="Feature Drift |Z|"
                        stroke="#d97706"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Automatic Business Integrations Routing
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Enabled outbound integrations on your User Profile fire automatically on live stream ingest or anomaly detection.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Manage Integrations
                </button>
              </div>

              {profileIntegrations.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  No business integrations connected to your active profile yet. Add Slack, Shopify, Stripe, Salesforce, HubSpot, Zapier, or custom webhooks in User Profile & Hub.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {profileIntegrations.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.provider} · Trigger: {item.eventTrigger} ·{' '}
                          <span className="font-mono tabular-nums">{item.deliveryCount}</span> push(es)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleIntegration({ ...item, enabled: !item.enabled })}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${
                          item.enabled
                            ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500'
                        }`}
                      >
                        {item.enabled ? 'Enabled' : 'Paused'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
