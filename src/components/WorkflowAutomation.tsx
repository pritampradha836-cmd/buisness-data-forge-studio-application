import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
  ReferenceLine,
} from 'recharts';
import { Play, Plus, Trash2, Power, Upload, AlertCircle, Search, X } from 'lucide-react';
import type {
  BusinessIntegration,
  UserTable,
  WorkflowActionType,
  WorkflowExecutionLog,
  WorkflowRule,
  WorkflowTrigger,
} from '../types/data';
import { generateId } from '../lib/analytics';
import { GoogleWorkspaceActionBar, type GoogleBridgeProps } from './GoogleWorkspaceActionBar';

interface WorkflowAutomationProps {
  tables: UserTable[];
  workflows: WorkflowRule[];
  logs: WorkflowExecutionLog[];
  runningWorkflowId: string | null;
  savedIntegrations?: BusinessIntegration[];
  onCreateWorkflow: (rule: WorkflowRule) => void;
  onToggleWorkflow: (id: string) => void;
  onDeleteWorkflow: (id: string) => void;
  onRunWorkflow: (rule: WorkflowRule, triggeredBy: string) => Promise<void>;
  onOpenImport: () => void;
  googleBridge?: GoogleBridgeProps;
}

const ACTION_LABELS: Record<WorkflowActionType, string> = {
  clean_deduplicate: 'Deduplicate Exact Rows',
  impute_missing_means: 'Impute Missing Numbers (Column Mean)',
  run_anomaly_scan: 'Run Statistical Anomaly Scan (|Z| ≥ 2.5)',
  generate_ai_brief: 'Generate Gemini AI Executive Brief',
  outbound_webhook: 'Push Summary to HTTPS Outbound Webhook',
};

const TRIGGER_LABELS: Record<WorkflowTrigger, string> = {
  manual: 'Manual Control Trigger',
  on_ingest: 'On Live API Ingestion',
  threshold_breach: 'Numeric Threshold Breach',
  anomaly_detected: 'Statistical Anomaly Detected',
};

export const WorkflowAutomation: React.FC<WorkflowAutomationProps> = ({
  tables,
  workflows,
  logs,
  runningWorkflowId,
  savedIntegrations = [],
  onCreateWorkflow,
  onToggleWorkflow,
  onDeleteWorkflow,
  onRunWorkflow,
  onOpenImport,
  googleBridge,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [tableId, setTableId] = useState(tables[0]?.id ?? '');
  const [trigger, setTrigger] = useState<WorkflowTrigger>('on_ingest');
  const [selectedActions, setSelectedActions] = useState<WorkflowActionType[]>([
    'clean_deduplicate',
    'run_anomaly_scan',
  ]);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [timeBucket, setTimeBucket] = useState<'minute' | 'day'>('minute');
  const [chartType, setChartType] = useState<'bar' | 'area'>('bar');
  const [ganttMode, setGanttMode] = useState<'waterfall' | 'aligned'>('waterfall');
  const [workflowFilter, setWorkflowFilter] = useState('');

  const effectiveTableId = tables.some((t) => t.id === tableId) ? tableId : tables[0]?.id ?? '';

  const filteredWorkflows = useMemo(() => {
    const q = workflowFilter.trim().toLowerCase();
    if (!q) return workflows;
    return workflows.filter((wf) => {
      const triggerLabel = TRIGGER_LABELS[wf.trigger].toLowerCase();
      return (
        wf.name.toLowerCase().includes(q) ||
        triggerLabel.includes(q) ||
        wf.trigger.toLowerCase().includes(q) ||
        wf.description.toLowerCase().includes(q)
      );
    });
  }, [workflows, workflowFilter]);

  const filteredLogs = useMemo(() => {
    const q = workflowFilter.trim().toLowerCase();
    if (!q) return logs;
    const wfMap = new Map(workflows.map((wf) => [wf.id, wf]));
    return logs.filter((log) => {
      const parentWf = wfMap.get(log.workflowId);
      const triggerLabel = parentWf ? TRIGGER_LABELS[parentWf.trigger].toLowerCase() : '';
      const triggerKey = parentWf ? parentWf.trigger.toLowerCase() : '';
      return (
        log.workflowName.toLowerCase().includes(q) ||
        log.triggeredBy.toLowerCase().includes(q) ||
        triggerLabel.includes(q) ||
        triggerKey.includes(q)
      );
    });
  }, [logs, workflows, workflowFilter]);

  const runStats = useMemo(() => {
    let successful = 0;
    let failed = 0;
    for (const log of filteredLogs) {
      if (log.status === 'completed') successful += 1;
      else failed += 1;
    }
    const total = filteredLogs.length;
    const successRate = total > 0 ? Number(((successful / total) * 100).toFixed(1)) : 0;
    return { total, successful, failed, successRate };
  }, [filteredLogs]);

  const monitoringSummary = useMemo(() => {
    const activeWorkflows = filteredWorkflows.filter((wf) => wf.enabled).length;
    const pausedWorkflows = filteredWorkflows.length - activeWorkflows;

    const todayKey = new Date().toDateString();
    let totalRunsToday = 0;
    let successfulRunsToday = 0;
    let totalLatencyMs = 0;
    let minLatencyMs = Infinity;
    let maxLatencyMs = 0;

    for (const log of filteredLogs) {
      const dur = Math.max(0, log.durationMs);
      totalLatencyMs += dur;
      if (dur < minLatencyMs) minLatencyMs = dur;
      if (dur > maxLatencyMs) maxLatencyMs = dur;

      if (new Date(log.startedAt).toDateString() === todayKey) {
        totalRunsToday += 1;
        if (log.status === 'completed') {
          successfulRunsToday += 1;
        }
      }
    }

    const avgLatencyMs =
      filteredLogs.length > 0 ? Math.round(totalLatencyMs / filteredLogs.length) : null;
    const todaySuccessRate =
      totalRunsToday > 0 ? Number(((successfulRunsToday / totalRunsToday) * 100).toFixed(1)) : null;

    return {
      activeWorkflows,
      pausedWorkflows,
      totalWorkflows: filteredWorkflows.length,
      successfulRunsToday,
      totalRunsToday,
      todaySuccessRate,
      avgLatencyMs,
      minLatencyMs: filteredLogs.length > 0 ? minLatencyMs : null,
      maxLatencyMs: filteredLogs.length > 0 ? maxLatencyMs : null,
    };
  }, [filteredWorkflows, filteredLogs]);

  const runsOverTime = useMemo(() => {
    if (filteredLogs.length === 0) return [];
    const chronological = [...filteredLogs].sort(
      (a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()
    );
    const buckets = new Map<string, { label: string; successful: number; failed: number }>();

    for (const log of chronological) {
      const dt = new Date(log.startedAt);
      const key =
        timeBucket === 'day'
          ? dt.toISOString().slice(0, 10)
          : `${dt.toISOString().slice(0, 16)}`;
      const label =
        timeBucket === 'day'
          ? dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
          : dt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

      const entry = buckets.get(key) ?? { label, successful: 0, failed: 0 };
      if (log.status === 'completed') entry.successful += 1;
      else entry.failed += 1;
      buckets.set(key, entry);
    }

    return Array.from(buckets.values()).slice(-24);
  }, [filteredLogs, timeBucket]);

  const ganttSummary = useMemo(() => {
    const recent20 = filteredLogs.slice(0, 20).reverse();
    if (recent20.length === 0) {
      return {
        rows: [] as {
          id: string;
          runLabel: string;
          workflowName: string;
          tableName: string;
          triggeredBy: string;
          startedAt: string;
          status: WorkflowExecutionLog['status'];
          offsetMs: number;
          durationMs: number;
          rowsAffected: number;
          isBottleneck: boolean;
        }[],
        avgDurationMs: 0,
        maxDurationMs: 0,
        bottleneckName: '',
      };
    }

    const durations = recent20.map((l) => Math.max(1, l.durationMs));
    const totalMs = durations.reduce((a, b) => a + b, 0);
    const avgDurationMs = Math.round(totalMs / recent20.length);
    const maxDurationMs = Math.max(...durations);
    const slowestRun = recent20.find((l) => Math.max(1, l.durationMs) === maxDurationMs);

    let cumulativeMs = 0;
    const rows = recent20.map((log, idx) => {
      const dur = Math.max(1, log.durationMs);
      const offsetMs = ganttMode === 'waterfall' ? cumulativeMs : 0;
      cumulativeMs += dur;
      const shortName =
        log.workflowName.length > 16 ? `${log.workflowName.slice(0, 15)}…` : log.workflowName;
      return {
        id: log.id,
        runLabel: `#${idx + 1} ${shortName}`,
        workflowName: log.workflowName,
        tableName: log.tableName,
        triggeredBy: log.triggeredBy,
        startedAt: log.startedAt,
        status: log.status,
        offsetMs,
        durationMs: dur,
        rowsAffected: log.rowsAffected,
        isBottleneck: dur >= Math.max(avgDurationMs * 1.5, maxDurationMs) && recent20.length > 1,
      };
    });

    return {
      rows,
      avgDurationMs,
      maxDurationMs,
      bottleneckName: slowestRun?.workflowName ?? '',
    };
  }, [filteredLogs, ganttMode]);

  const getStatusColor = (status: WorkflowExecutionLog['status']) => {
    if (status === 'completed') return '#16a34a';
    if (status === 'warning') return '#d97706';
    return '#dc2626';
  };

  if (tables.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          Automated Data & AI Workflows
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 max-w-md mx-auto leading-relaxed">
          Create or import a user dataset first to build automated data cleaning, anomaly monitoring, LLM briefing, and outbound webhook pipelines.
        </p>
        <button
          type="button"
          onClick={onOpenImport}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5" />
          Import User Dataset
        </button>
      </div>
    );
  }

  const toggleAction = (action: WorkflowActionType) => {
    setSelectedActions((prev) =>
      prev.includes(action) ? prev.filter((a) => a !== action) : [...prev, action]
    );
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Enter a workflow name.');
      return;
    }
    if (!effectiveTableId) {
      setFormError('Select a target table.');
      return;
    }
    if (selectedActions.length === 0) {
      setFormError('Select at least one automated step.');
      return;
    }
    if (selectedActions.includes('outbound_webhook') && !webhookUrl.trim().startsWith('https://')) {
      setFormError('Outbound webhook URL must start with https://.');
      return;
    }

    const rule: WorkflowRule = {
      id: generateId('wf'),
      name: name.trim(),
      description: description.trim(),
      tableId: effectiveTableId,
      enabled: true,
      trigger,
      actions: selectedActions,
      webhookUrl: selectedActions.includes('outbound_webhook') ? webhookUrl.trim() : undefined,
      createdAt: new Date().toISOString(),
      runCount: 0,
    };

    onCreateWorkflow(rule);
    setName('');
    setDescription('');
    setWebhookUrl('');
  };

  return (
    <div className="space-y-6">
      {googleBridge && (
        <GoogleWorkspaceActionBar
          bridge={googleBridge}
          title="Workflow Automation — Google Workspace Delivery & Audit"
          subtitle="Publish workflow run audits to Google Docs, notify channels via Gmail or Google Chat, log remediation Google Tasks, or export datasets to Sheets."
          actions={['sheetsExport', 'docsReport', 'gmailSend', 'chatPost', 'tasksCreate', 'calendarEvent', 'firestoreSync']}
          tableToExport={tables.find((t) => t.id === effectiveTableId) || tables[0] || null}
          defaultTaskTitle="Review automated workflow execution logs"
          defaultEventTitle="Automation Pipeline & Alerting Review"
          getReportContent={() => ({
            title: `Workflow Automation Audit Report (${workflows.length} Rules, ${logs.length} Runs)`,
            subtitle: `Active Rules: ${workflows.filter((w) => w.enabled).length} · Recent Runs: ${logs.length}`,
            body: [
              `WORKFLOW AUTOMATION AUDIT REPORT`,
              `Total Rules: ${workflows.length} (${workflows.filter((w) => w.enabled).length} enabled)`,
              `Total Logged Runs: ${logs.length}`,
              '',
              'ACTIVE RULES:',
              ...workflows.slice(0, 12).map((w) => `- ${w.name} [${w.trigger}] (${w.enabled ? 'Enabled' : 'Paused'}): ${w.actions.join(', ')}`),
              '',
              'RECENT RUNS:',
              ...logs.slice(0, 10).map((l) => `- [${l.status.toUpperCase()}] ${l.workflowName} (${new Date(l.startedAt).toLocaleString()}): ${l.stepResults.map((r) => r.detail).join('; ')}`),
            ].join('\n'),
          })}
          compact
        />
      )}
      {/* Top Filter Bar for Navigating Automated Rules & Trigger Events */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xl">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={workflowFilter}
            onChange={(e) => setWorkflowFilter(e.target.value)}
            placeholder="Filter workflows by name or triggered event (e.g. Manual, Live API, Threshold, Anomaly)..."
            aria-label="Filter workflows by name or triggered event"
            className="w-full pl-9 pr-9 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
          {workflowFilter && (
            <button
              type="button"
              onClick={() => setWorkflowFilter('')}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute right-2.5 top-1/2 -translate-y-1/2 rounded"
              aria-label="Clear workflow filter"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap shrink-0">
          {workflowFilter.trim()
            ? `${filteredWorkflows.length} of ${workflows.length} workflows · ${filteredLogs.length} of ${logs.length} runs`
            : `${workflows.length} workflow${workflows.length === 1 ? '' : 's'} · ${logs.length} total run${logs.length === 1 ? '' : 's'}`}
        </div>
      </div>

      {/* Quick-Glance Monitoring Summary Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Workflows</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {monitoringSummary.activeWorkflows.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {monitoringSummary.totalWorkflows === 0
              ? 'No rules configured yet'
              : `${monitoringSummary.pausedWorkflows} paused · ${monitoringSummary.totalWorkflows} total rules`}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Successful Runs Today</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums mt-1.5 ${
              monitoringSummary.successfulRunsToday > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {monitoringSummary.successfulRunsToday.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {monitoringSummary.totalRunsToday === 0
              ? 'No executions recorded today'
              : `${monitoringSummary.totalRunsToday} total today · ${monitoringSummary.todaySuccessRate}% success`}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Average Execution Latency</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {monitoringSummary.avgLatencyMs !== null ? `${monitoringSummary.avgLatencyMs.toLocaleString()} ms` : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {monitoringSummary.minLatencyMs !== null && monitoringSummary.maxLatencyMs !== null
              ? `Min ${monitoringSummary.minLatencyMs}ms · Max ${monitoringSummary.maxLatencyMs}ms`
              : 'Run a workflow to measure latency'}
          </p>
        </div>
      </div>

      {/* Top Analytics Row: Runs Over Time + Execution Duration Gantt */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
      {/* Workflow Reliability Chart: Successful vs Failed Runs Over Time */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Workflow Runs Over Time
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {runStats.total === 0
                ? 'Awaiting workflow executions'
                : `${runStats.total} total · ${runStats.successful} successful · ${runStats.failed} failed · ${runStats.successRate}% success rate`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setTimeBucket('minute')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  timeBucket === 'minute'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                By Minute
              </button>
              <button
                type="button"
                onClick={() => setTimeBucket('day')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  timeBucket === 'day'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                By Day
              </button>
            </div>

            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setChartType('bar')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  chartType === 'bar'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Bar
              </button>
              <button
                type="button"
                onClick={() => setChartType('area')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  chartType === 'area'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Area
              </button>
            </div>
          </div>
        </div>

        {runsOverTime.length === 0 ? (
          <div className="h-52 flex items-center justify-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-center px-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              Execute any automated workflow below to visualize successful versus failed runs over time.
            </p>
          </div>
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'bar' ? (
                <BarChart data={runsOverTime} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #1e293b',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="successful"
                    name="Successful Runs"
                    stackId="runs"
                    fill="#16a34a"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={44}
                  />
                  <Bar
                    dataKey="failed"
                    name="Failed Runs"
                    stackId="runs"
                    fill="#dc2626"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                  />
                </BarChart>
              ) : (
                <AreaChart data={runsOverTime} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="wfSuccessFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#16a34a" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#16a34a" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="wfFailFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#dc2626" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#dc2626" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #1e293b',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area
                    type="monotone"
                    dataKey="successful"
                    name="Successful Runs"
                    stroke="#16a34a"
                    strokeWidth={2}
                    fill="url(#wfSuccessFill)"
                  />
                  <Area
                    type="monotone"
                    dataKey="failed"
                    name="Failed Runs"
                    stroke="#dc2626"
                    strokeWidth={2}
                    fill="url(#wfFailFill)"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Gantt-Style Execution Duration & Status Chart (Last 20 Runs) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Execution Duration Gantt (Last 20 Runs)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums truncate">
              {ganttSummary.rows.length === 0
                ? 'Awaiting workflow runs to profile latency'
                : `Avg ${ganttSummary.avgDurationMs}ms · Max ${ganttSummary.maxDurationMs}ms${
                    ganttSummary.bottleneckName ? ` · Slowest: ${ganttSummary.bottleneckName}` : ''
                  }`}
            </p>
          </div>

          <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setGanttMode('waterfall')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                ganttMode === 'waterfall'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Gantt Waterfall
            </button>
            <button
              type="button"
              onClick={() => setGanttMode('aligned')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                ganttMode === 'aligned'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Compare Duration
            </button>
          </div>
        </div>

        {ganttSummary.rows.length === 0 ? (
          <div className="h-52 flex items-center justify-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-center px-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              Run workflows to render a Gantt timeline comparing execution durations and spotting performance bottlenecks across the last 20 runs.
            </p>
          </div>
        ) : (
          <div className="flex flex-col flex-1 space-y-2">
            <div className="w-full h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={ganttSummary.rows}
                  layout="vertical"
                  margin={{ top: 6, right: 20, left: 4, bottom: 4 }}
                  barCategoryGap="24%"
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickFormatter={(v: number) => `${v}ms`}
                  />
                  <YAxis
                    type="category"
                    dataKey="runLabel"
                    width={120}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const item = payload[0]?.payload as (typeof ganttSummary.rows)[number] | undefined;
                      if (!item) return null;
                      const statusLabel =
                        item.status === 'completed'
                          ? 'Completed'
                          : item.status === 'warning'
                            ? 'Warning'
                            : 'Failed';
                      return (
                        <div className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2.5 text-xs text-slate-100 shadow-lg space-y-1 max-w-xs">
                          <div className="font-semibold text-white truncate">{item.workflowName}</div>
                          <div className="text-slate-400 font-mono tabular-nums">
                            {new Date(item.startedAt).toLocaleTimeString()} · {item.tableName}
                          </div>
                          <div className="pt-1 border-t border-slate-800 flex items-center justify-between gap-4 font-mono tabular-nums">
                            <span className="text-slate-300">Duration: {item.durationMs}ms</span>
                            <span
                              className={`font-medium ${
                                item.status === 'completed'
                                  ? 'text-emerald-400'
                                  : item.status === 'warning'
                                    ? 'text-amber-400'
                                    : 'text-red-400'
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                            {item.triggeredBy} · {item.rowsAffected} rows affected
                            {item.isBottleneck ? ' · Bottleneck outlier' : ''}
                          </div>
                        </div>
                      );
                    }}
                  />
                  {ganttMode === 'aligned' && ganttSummary.avgDurationMs > 0 && (
                    <ReferenceLine
                      x={ganttSummary.avgDurationMs}
                      stroke="#64748b"
                      strokeDasharray="4 4"
                      label={{
                        value: `Avg ${ganttSummary.avgDurationMs}ms`,
                        position: 'insideTopRight',
                        fill: '#64748b',
                        fontSize: 10,
                      }}
                    />
                  )}
                  <Bar dataKey="offsetMs" stackId="gantt" fill="transparent" isAnimationActive={false} />
                  <Bar
                    dataKey="durationMs"
                    name="Duration (ms)"
                    stackId="gantt"
                    radius={[3, 3, 3, 3]}
                    maxBarSize={18}
                  >
                    {ganttSummary.rows.map((entry) => (
                      <Cell key={entry.id} fill={getStatusColor(entry.status)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              <div className="flex items-center gap-3 font-mono">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                  Completed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
                  Warning
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block" />
                  Failed
                </span>
              </div>
              <span className="font-mono tabular-nums">
                Showing {ganttSummary.rows.length} of last 20 runs
              </span>
            </div>
          </div>
        )}
      </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Workflow Builder Form */}
      <form
        onSubmit={handleCreate}
        className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Create Automated Workflow
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Chain real data transformations, AI briefings, and HTTPS webhook notifications.
          </p>
        </div>

        {formError && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Workflow Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Nightly Data Hygiene & AI Summary"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Target Table
            </label>
            <select
              value={effectiveTableId}
              onChange={(e) => setTableId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Trigger Condition
            </label>
            <select
              value={trigger}
              onChange={(e) => setTrigger(e.target.value as WorkflowTrigger)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {(Object.keys(TRIGGER_LABELS) as WorkflowTrigger[]).map((tr) => (
                <option key={tr} value={tr}>
                  {TRIGGER_LABELS[tr]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Pipeline Actions (Executed in Sequence)
          </label>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {(Object.keys(ACTION_LABELS) as WorkflowActionType[]).map((act) => (
              <label
                key={act}
                className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={selectedActions.includes(act)}
                  onChange={() => toggleAction(act)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>{ACTION_LABELS[act]}</span>
              </label>
            ))}
          </div>
        </div>

        {selectedActions.includes('outbound_webhook') && (
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              HTTPS Webhook Destination
            </label>
            {savedIntegrations.some(
              (b) => b.enabled && b.direction !== 'inbound_api' && b.endpointUrl.startsWith('https://')
            ) && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) setWebhookUrl(e.target.value);
                }}
                aria-label="Fill webhook from linked business integration"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200"
              >
                <option value="">Fill from linked Business Integration...</option>
                {savedIntegrations
                  .filter(
                    (b) =>
                      b.enabled && b.direction !== 'inbound_api' && b.endpointUrl.startsWith('https://')
                  )
                  .map((b) => (
                    <option key={b.id} value={b.endpointUrl}>
                      {b.name} ({b.provider})
                    </option>
                  ))}
              </select>
            )}
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Notes (Optional)
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Operational purpose of this automation"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Save Workflow Rule
        </button>
      </form>

      {/* Active Workflows & Real Execution Log */}
      <div className="xl:col-span-7 space-y-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Configured Workflows ({filteredWorkflows.length}
              {workflowFilter.trim() ? ` / ${workflows.length}` : ''})
            </h3>
          </div>

          {workflows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No automated workflows created yet. Configure a rule on the left or deploy one from the Agentic AI Planner.
            </div>
          ) : filteredWorkflows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <p>No workflows match "{workflowFilter.trim()}".</p>
              <button
                type="button"
                onClick={() => setWorkflowFilter('')}
                className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
              >
                Clear filter
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredWorkflows.map((wf) => {
                const targetTable = tables.find((t) => t.id === wf.tableId);
                const isRunning = runningWorkflowId === wf.id;
                return (
                  <div key={wf.id} className="p-4 flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {wf.name}
                        </h4>
                        <span
                          className={`text-xs font-mono ${
                            wf.enabled
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          · {wf.enabled ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Table: {targetTable?.name ?? 'Deleted Table'} · {TRIGGER_LABELS[wf.trigger]} ·{' '}
                        <span className="font-mono tabular-nums">{wf.runCount} runs</span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                        Steps: {wf.actions.map((a) => ACTION_LABELS[a]).join(' → ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isRunning || !targetTable}
                        onClick={() => onRunWorkflow(wf, 'Manual Run')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3 h-3" />
                        {isRunning ? 'Running...' : 'Run Now'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleWorkflow(wf.id)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={wf.enabled ? 'Pause workflow' : 'Enable workflow'}
                        aria-label={wf.enabled ? 'Pause workflow' : 'Enable workflow'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteWorkflow(wf.id)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600 hover:border-red-200 dark:hover:border-red-900"
                        aria-label="Delete workflow"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Execution History */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Execution Audit History ({filteredLogs.length}
              {workflowFilter.trim() ? ` / ${logs.length}` : ''})
            </h3>
          </div>

          {logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No workflow executions recorded yet. Click "Run Now" on any rule to execute and audit results.
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No execution logs match "{workflowFilter.trim()}".
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
              {filteredLogs.map((log) => (
                <div key={log.id} className="p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {log.workflowName}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {log.tableName} · {log.triggeredBy} · {log.durationMs}ms ·{' '}
                      <span
                        className={
                          log.status === 'completed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : log.status === 'warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                        }
                      >
                        {log.status}
                      </span>
                    </span>
                  </div>
                  <div className="space-y-1 text-slate-600 dark:text-slate-400">
                    {log.stepResults.map((st, idx) => (
                      <div key={idx} className="flex items-start justify-between gap-2">
                        <span>
                          {st.action}: {st.detail}
                        </span>
                        <span
                          className={`font-mono shrink-0 ${
                            st.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {st.ok ? 'OK' : 'ERR'}
                        </span>
                      </div>
                    ))}
                  </div>
                  {log.aiOutput && (
                    <div className="mt-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {log.aiOutput}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};
