import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Upload, Database, ArrowRight, Cpu, Workflow, AlertTriangle, Building2 } from 'lucide-react';
import type {
  ActiveSection,
  IngestEventLog,
  TrainedMLModel,
  UserTable,
  WorkflowExecutionLog,
} from '../types/data';
import { computeTableAnalytics } from '../lib/analytics';
import { ResilientImage } from './ResilientImage';
import { INDUSTRY_IMAGES } from './IndustrySolutionsHub';
import { GoogleWorkspaceActionBar, type GoogleBridgeProps } from './GoogleWorkspaceActionBar';

interface OverviewDashboardProps {
  tables: UserTable[];
  activeTable: UserTable | null;
  models: TrainedMLModel[];
  workflowLogs: WorkflowExecutionLog[];
  ingestEvents: IngestEventLog[];
  onOpenImport: () => void;
  onNavigate: (section: ActiveSection) => void;
  googleBridge?: GoogleBridgeProps;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  tables,
  activeTable,
  models,
  workflowLogs,
  ingestEvents,
  onOpenImport,
  onNavigate,
  googleBridge,
}) => {
  const analytics = useMemo(() => (activeTable ? computeTableAnalytics(activeTable) : null), [activeTable]);

  const [selectedMetricCol, setSelectedMetricCol] = useState<string>('');
  const [selectedCategoryCol, setSelectedCategoryCol] = useState<string>('');
  const [chartStyle, setChartStyle] = useState<'area' | 'bar'>('area');

  const metricCol = useMemo(() => {
    if (!analytics || analytics.numericColumns.length === 0) return '';
    if (selectedMetricCol && analytics.numericColumns.includes(selectedMetricCol)) return selectedMetricCol;
    return analytics.numericColumns[0];
  }, [analytics, selectedMetricCol]);

  const categoryCol = useMemo(() => {
    if (!analytics) return '';
    const candidates = [...analytics.categoricalColumns, ...analytics.textColumns];
    if (candidates.length === 0) return '';
    if (selectedCategoryCol && candidates.includes(selectedCategoryCol)) return selectedCategoryCol;
    return candidates[0];
  }, [analytics, selectedCategoryCol]);

  const xAxisCol = useMemo(() => {
    if (!analytics) return '';
    if (analytics.dateColumns.length > 0) return analytics.dateColumns[0];
    if (analytics.categoricalColumns.length > 0) return analytics.categoricalColumns[0];
    return '';
  }, [analytics]);

  const seriesData = useMemo(() => {
    if (!activeTable || !metricCol) return [];
    return activeTable.rows.slice(0, 80).map((row, i) => {
      const raw = row[metricCol];
      const val = typeof raw === 'number' ? raw : Number(raw);
      return {
        label: xAxisCol && row[xAxisCol] !== null ? String(row[xAxisCol]).slice(0, 16) : `#${i + 1}`,
        value: Number.isFinite(val) ? Number(val.toFixed(3)) : 0,
      };
    });
  }, [activeTable, metricCol, xAxisCol]);

  const categoryAggregation = useMemo(() => {
    if (!activeTable || !categoryCol) return [];
    const buckets = new Map<string, { count: number; sum: number }>();
    for (const row of activeTable.rows) {
      const key = row[categoryCol] !== null && row[categoryCol] !== undefined ? String(row[categoryCol]) : '(Empty)';
      const curr = buckets.get(key) || { count: 0, sum: 0 };
      curr.count += 1;
      if (metricCol) {
        const v = Number(row[metricCol]);
        if (Number.isFinite(v)) curr.sum += v;
      }
      buckets.set(key, curr);
    }
    return Array.from(buckets.entries())
      .map(([name, stats]) => ({
        name: name.slice(0, 20),
        count: stats.count,
        sum: Number(stats.sum.toFixed(2)),
      }))
      .sort((a, b) => (metricCol ? b.sum - a.sum : b.count - a.count))
      .slice(0, 10);
  }, [activeTable, categoryCol, metricCol]);

  const topCorrelation = analytics?.correlations[0] ?? null;

  const scatterData = useMemo(() => {
    if (!activeTable || !topCorrelation) return [];
    const points: { x: number; y: number }[] = [];
    for (const row of activeTable.rows.slice(0, 180)) {
      const x = Number(row[topCorrelation.colA]);
      const y = Number(row[topCorrelation.colB]);
      if (row[topCorrelation.colA] !== null && row[topCorrelation.colB] !== null && Number.isFinite(x) && Number.isFinite(y)) {
        points.push({ x, y });
      }
    }
    return points;
  }, [activeTable, topCorrelation]);

  // Empty Workspace Onboarding State (Strictly Zero Sample Data)
  if (tables.length === 0 || !activeTable || !analytics) {
    const industryHighlights = [
      {
        index: '01',
        title: 'Data Science',
        summary: 'Feature profiling, Pearson correlation matrices, multivariate Z-score heatmaps, and Ridge OLS models.',
        image: INDUSTRY_IMAGES.dataScience,
        alt: 'Optical glass prisms and dark slate geometric blocks representing quantitative data science modeling',
      },
      {
        index: '02',
        title: 'Commerce & Retail',
        summary: 'Order ledger schemas, customer K-Means++ segmentation, SKU demand signals, and unit economics calculators.',
        image: INDUSTRY_IMAGES.commerce,
        alt: 'Automated modern retail fulfillment warehouse with dark matte robotics representing commerce operations',
      },
      {
        index: '03',
        title: 'AI Engineering',
        summary: 'MLP neural networks with backpropagation, server-side Gemini NL-to-Query, NLP NER, and token capacity sizing.',
        image: INDUSTRY_IMAGES.aiEngineering,
        alt: 'Precision semiconductor silicon wafer and optical fiber interconnects representing AI engineering',
      },
      {
        index: '04',
        title: 'Finance & Enterprise Ops',
        summary: 'Automated anomaly alerts, deduplication hygiene workflows, execution Gantt telemetry, and HTTPS webhooks.',
        image: INDUSTRY_IMAGES.financeOps,
        alt: 'Minimalist glass skyscraper architecture at dusk representing enterprise finance and risk operations',
      },
    ];

    return (
      <div className="space-y-6">
        {googleBridge && (
          <GoogleWorkspaceActionBar
            bridge={googleBridge}
            title="Google Workspace & Firebase Cloud"
            subtitle="Pull spreadsheets or CSV/JSON files straight from Google Drive Picker, or sync your workspace to Firebase Cloud."
            actions={['driveImport', 'firestoreSync']}
            compact
          />
        )}
        {/* Balanced Split Hero Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-2">
                User-Owned Enterprise Data Platform
              </p>
              <h1 className="text-2xl lg:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Start with your own business data
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-3 leading-relaxed max-w-xl">
                This workspace contains zero sample or pre-loaded records. Upload CSV or JSON files, provision an empty industry schema blueprint, or stream live JSON records over REST to activate real-time analytics, machine learning pipelines, and agentic AI workflows.
              </p>
              <div className="flex flex-wrap items-center gap-3 mt-6">
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-4 h-4" />
                  Upload CSV / JSON or Create Table
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('industries')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Explore Industry Solutions
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('integrations')}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
                >
                  Connect REST Endpoint
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 mt-8 pt-6 border-t border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">01</p>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  Database & Schema Ops
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  CSV/JSON inference, inline CRUD grid, anomaly heatmap, and SQL DDL export.
                </p>
              </div>
              <div>
                <p className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">02</p>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  ML & Deep Learning
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  MLP neural nets, OLS regression, K-Means++ clustering, and live inference.
                </p>
              </div>
              <div>
                <p className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">03</p>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  Agentic AI & Workflows
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Multi-step LLM reasoning, NLP NER extraction, and webhook automation.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[260px] bg-slate-900">
            <ResilientImage
              src={INDUSTRY_IMAGES.hero}
              alt="Modern dark architectural enterprise data command center representing real-time industrial intelligence"
              className="w-full h-full object-cover"
              fallbackLabel="Enterprise Data Architecture"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent flex flex-col justify-end p-6">
              <p className="text-xs font-medium text-white">
                Built for Production Industry Workloads
              </p>
              <p className="text-[11px] text-slate-300 mt-1">
                Data Science · Commerce · AI Engineering · Enterprise Ops
              </p>
            </div>
          </div>
        </div>

        {/* 4-Vertical Industry Solutions Showcase */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Industry Vertical Capabilities
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Deploy empty typed table blueprints and domain calculators tailored to Data Science, Commerce, AI Engineering, and Finance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('industries')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Open Industry Solutions Hub
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {industryHighlights.map((item) => (
              <button
                key={item.index}
                type="button"
                onClick={() => onNavigate('industries')}
                className="group text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/60 dark:hover:border-blue-500/60 rounded-xl overflow-hidden transition-colors flex flex-col"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-900 relative">
                  <ResilientImage
                    src={item.image}
                    alt={item.alt}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    fallbackLabel={item.title}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />
                  <span className="absolute bottom-3 left-3 text-[11px] font-mono tabular-nums text-slate-200">
                    {item.index} · {item.title}
                  </span>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                      {item.summary}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 mt-3">
                    Configure blueprint
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const activeMetricProfile = analytics.profiles.find((p) => p.name === metricCol);
  const tableModels = models.filter((m) => m.tableId === activeTable.id);

  return (
    <div className="space-y-6">
      {googleBridge && (
        <GoogleWorkspaceActionBar
          bridge={googleBridge}
          title="Google Workspace & Cloud Operations"
          subtitle="Import from Drive/Sheets, export this dataset, publish executive Docs or Slides, email summaries, or sync to Firebase."
          actions={['driveImport', 'sheetsExport', 'docsReport', 'slidesDeck', 'gmailSend', 'firestoreSync']}
          tableToExport={activeTable}
          getReportContent={() => ({
            title: `Executive Analytics Overview — ${activeTable.name}`,
            subtitle: `${analytics.rowCount.toLocaleString()} rows · ${analytics.columnCount} columns · ${analytics.completeness}% completeness`,
            body: [
              `EXECUTIVE ANALYTICS OVERVIEW: ${activeTable.name}`,
              `Records: ${analytics.rowCount.toLocaleString()} | Columns: ${analytics.columnCount} | Completeness: ${analytics.completeness}%`,
              activeMetricProfile
                ? `Primary Metric (${activeMetricProfile.name}): Mean ${activeMetricProfile.mean?.toFixed(2) ?? 'N/A'}, Sum ${activeMetricProfile.sum?.toFixed(2) ?? 'N/A'}`
                : '',
              `Trained Models on Dataset: ${tableModels.length}`,
              `Statistical Outliers (|Z| >= 2.5): ${analytics.anomalies.length}`,
              `Generated by DataForge Studio · ${new Date().toLocaleString()}`,
            ]
              .filter(Boolean)
              .join('\n'),
          })}
          compact
        />
      )}
      {/* Top KPI Strip (Single-Elevation, Hairline Divided) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Records</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {analytics.rowCount.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {analytics.columnCount} columns · {activeTable.source.toUpperCase()} source
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Data Completeness</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {analytics.completeness}%
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {analytics.completeness >= 95 ? 'Nominal quality' : 'Null imputation recommended'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {activeMetricProfile ? `Mean · ${activeMetricProfile.name}` : 'Numeric Metrics'}
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {activeMetricProfile?.mean !== undefined
              ? activeMetricProfile.mean.toLocaleString(undefined, { maximumFractionDigits: 2 })
              : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {activeMetricProfile?.sum !== undefined
              ? `Sum ${activeMetricProfile.sum.toLocaleString(undefined, { maximumFractionDigits: 1 })}`
              : 'Add a numeric column to compute'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Statistical Outliers (|Z| ≥ 2.5)</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums mt-1.5 ${
              analytics.anomalies.length > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {analytics.anomalies.length.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {tableModels.length} ML models trained
          </p>
        </div>
      </div>

      {/* Empty Rows Notice if User Created Schema Manually Without Rows Yet */}
      {activeTable.rows.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
          <Database className="w-7 h-7 mx-auto text-slate-400 mb-3" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Table "{activeTable.name}" has {activeTable.columns.length} columns and 0 records
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto">
            Insert records manually in Database Manager or send JSON payloads to the live REST endpoint to populate real-time charts.
          </p>
          <div className="flex items-center justify-center gap-3 mt-5">
            <button
              type="button"
              onClick={() => onNavigate('database')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Add Records in Database Manager
            </button>
            <button
              type="button"
              onClick={() => onNavigate('integrations')}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Open API Ingest
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Primary Charts Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            {/* Series Trend Chart */}
            <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Metric Distribution & Trend
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {metricCol
                      ? `Showing first ${seriesData.length} records for "${metricCol}"`
                      : 'No numeric columns detected in this table'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {analytics.numericColumns.length > 0 && (
                    <select
                      value={metricCol}
                      onChange={(e) => setSelectedMetricCol(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                    >
                      {analytics.numericColumns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setChartStyle('area')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        chartStyle === 'area'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Area
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartStyle('bar')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        chartStyle === 'bar'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Bar
                    </button>
                  </div>
                </div>
              </div>

              {metricCol && seriesData.length > 0 ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {chartStyle === 'area' ? (
                      <AreaChart data={seriesData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="metricFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                            <stop offset="95%" stopColor="#2563eb" stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            border: '1px solid #1e293b',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="value"
                          name={metricCol}
                          stroke="#2563eb"
                          strokeWidth={2}
                          fill="url(#metricFill)"
                        />
                      </AreaChart>
                    ) : (
                      <BarChart data={seriesData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            border: '1px solid #1e293b',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                        />
                        <Bar dataKey="value" name={metricCol} fill="#2563eb" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-72 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                  Add or import at least one numeric column to plot series analytics.
                </div>
              )}
            </div>

            {/* Category Breakdown */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-5">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    Segment Breakdown
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {categoryCol ? `Grouped by ${categoryCol}` : 'No categorical column'}
                  </p>
                </div>
                {(analytics.categoricalColumns.length > 0 || analytics.textColumns.length > 0) && (
                  <select
                    value={categoryCol}
                    onChange={(e) => setSelectedCategoryCol(e.target.value)}
                    className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 max-w-[130px]"
                  >
                    {[...analytics.categoricalColumns, ...analytics.textColumns].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {categoryAggregation.length > 0 ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={categoryAggregation}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis dataKey="name" type="category" width={90} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid #1e293b',
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: '#f8fafc',
                        }}
                      />
                      <Bar
                        dataKey={metricCol ? 'sum' : 'count'}
                        name={metricCol ? `Sum(${metricCol})` : 'Records'}
                        fill="#0f766e"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-72 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                  No categorical fields available for grouping.
                </div>
              )}
            </div>
          </div>

          {/* Second Row: Correlation Scatter + Operational Activity */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            {/* Pearson Correlation & Scatter */}
            <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Statistical Correlation Discovery
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {topCorrelation
                      ? `Strongest numeric pair: ${topCorrelation.colA} vs ${topCorrelation.colB} (Pearson r = ${topCorrelation.r})`
                      : 'Requires at least two numeric columns with 3+ rows'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('ml-pipelines')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  Train Predictive Model
                </button>
              </div>

              {topCorrelation && scatterData.length > 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
                  <div className="lg:col-span-2 h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                        <XAxis
                          type="number"
                          dataKey="x"
                          name={topCorrelation.colA}
                          tick={{ fontSize: 11, fill: '#64748b' }}
                        />
                        <YAxis
                          type="number"
                          dataKey="y"
                          name={topCorrelation.colB}
                          tick={{ fontSize: 11, fill: '#64748b' }}
                        />
                        <Tooltip
                          cursor={{ strokeDasharray: '3 3' }}
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            border: '1px solid #1e293b',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                        />
                        <Scatter data={scatterData} fill="#2563eb" fillOpacity={0.75} />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-2.5 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 pt-4 lg:pt-0 lg:pl-5">
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Top Feature Pairs
                    </p>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {analytics.correlations.slice(0, 5).map((c) => (
                        <div
                          key={`${c.colA}-${c.colB}`}
                          className="py-2 flex items-center justify-between text-xs gap-2"
                        >
                          <span className="text-slate-600 dark:text-slate-300 truncate">
                            {c.colA} / {c.colB}
                          </span>
                          <span
                            className={`font-mono tabular-nums font-medium shrink-0 ${
                              Math.abs(c.r) >= 0.7
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            r = {c.r.toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="h-44 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                  Import a table with multiple numeric columns to compute Pearson correlations automatically.
                </div>
              )}
            </div>

            {/* Real-Time Events & Anomaly Alerts */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Live Operations & Alerts
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('workflows')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  <Workflow className="w-3.5 h-3.5" />
                  Workflows
                </button>
              </div>

              <div className="space-y-4 flex-1">
                {analytics.anomalies.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Top Statistical Outliers
                    </p>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {analytics.anomalies.slice(0, 3).map((a) => (
                        <div key={`${a.rowId}-${a.column}`} className="py-1.5 flex items-center justify-between text-xs gap-2">
                          <span className="text-slate-700 dark:text-slate-300 truncate">
                            Row #{a.rowIndex + 1} · {a.column}
                          </span>
                          <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 shrink-0">
                            {a.value} (Z {a.zScore})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Recent API & Workflow Runs
                  </p>
                  {ingestEvents.length === 0 && workflowLogs.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      No automated workflow runs or live API ingestion events recorded yet. Trigger a workflow or post to the REST endpoint to observe live execution telemetry here.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {ingestEvents.slice(0, 3).map((ev) => (
                        <div key={ev.id} className="py-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              API Ingest · {ev.tableName}
                            </span>
                            <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                              +{ev.recordCount} rows
                            </span>
                          </div>
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            {ev.source} · {new Date(ev.receivedAt).toLocaleTimeString()}
                          </p>
                        </div>
                      ))}
                      {workflowLogs.slice(0, 3).map((log) => (
                        <div key={log.id} className="py-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {log.workflowName}
                            </span>
                            <span
                              className={`font-mono shrink-0 ${
                                log.status === 'completed'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {log.status}
                            </span>
                          </div>
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            {log.rowsAffected} rows · {log.durationMs}ms
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
