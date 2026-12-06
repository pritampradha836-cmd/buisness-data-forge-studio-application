import React, { useMemo, useState } from 'react';
import { Copy, Check, Send, Download, AlertCircle, Globe, Terminal } from 'lucide-react';
import type { BusinessIntegration, IngestEventLog, UserTable } from '../types/data';
import { downloadTextFile, exportTableToCsv, exportTableToSqlDdl } from '../lib/analytics';
import { GoogleWorkspaceActionBar, type GoogleBridgeProps } from './GoogleWorkspaceActionBar';

const GOOGLE_SERVICE_CATALOG = [
  { id: 'drive', name: 'Google Drive', capability: 'Browse, download & folder ops' },
  { id: 'sheets', name: 'Google Sheets', capability: 'Bidirectional table import/export' },
  { id: 'docs', name: 'Google Docs', capability: 'Publish AI & model reports' },
  { id: 'slides', name: 'Google Slides', capability: 'Generate executive slide decks' },
  { id: 'gmail', name: 'Gmail', capability: 'Read inbox & send alert briefs' },
  { id: 'calendar', name: 'Google Calendar', capability: 'Schedule ML & KPI reviews' },
  { id: 'tasks', name: 'Google Tasks', capability: 'Track data & model action items' },
  { id: 'chat', name: 'Google Chat', capability: 'Post alerts to team spaces' },
  { id: 'forms', name: 'Google Forms', capability: 'Ingest form responses to tables' },
  { id: 'keep', name: 'Google Keep', capability: 'Workspace research notes' },
  { id: 'meet', name: 'Google Meet', capability: 'Provision instant triage rooms' },
  { id: 'contacts', name: 'Google Contacts', capability: 'Stakeholder directory import' },
  { id: 'picker', name: 'Google Picker', capability: 'Interactive Drive file chooser' },
  { id: 'firestore', name: 'Firebase Firestore', capability: 'Cloud sync & audit logging' },
];

interface IntegrationsHubProps {
  tables: UserTable[];
  activeTable: UserTable | null;
  sseConnected: boolean;
  ingestEvents: IngestEventLog[];
  savedIntegrations?: BusinessIntegration[];
  activeProfileName?: string;
  onOpenProfileHub?: () => void;
  googleBridge?: GoogleBridgeProps;
}

export const IntegrationsHub: React.FC<IntegrationsHubProps> = ({
  tables,
  activeTable,
  sseConnected,
  ingestEvents,
  savedIntegrations = [],
  activeProfileName,
  onOpenProfileHub,
  googleBridge,
}) => {
  const [selectedTableId, setSelectedTableId] = useState<string>(activeTable?.id ?? '');
  const [customTableSlug, setCustomTableSlug] = useState('live_business_stream');
  const [snippetLang, setSnippetLang] = useState<'curl' | 'python' | 'javascript'>('curl');
  const [copied, setCopied] = useState(false);

  // Interactive Live API Test Runner
  const [testPayload, setTestPayload] = useState('{\n  "event_name": "",\n  "metric_value": 0\n}');
  const [testSource, setTestSource] = useState('REST API Client');
  const [testSending, setTestSending] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // Outbound Webhook Tester
  const [outboundUrl, setOutboundUrl] = useState('');
  const [outboundSending, setOutboundSending] = useState(false);
  const [outboundResult, setOutboundResult] = useState<string | null>(null);
  const [outboundError, setOutboundError] = useState<string | null>(null);

  const effectiveTable = useMemo(() => {
    if (tables.length === 0) return null;
    return tables.find((t) => t.id === selectedTableId) ?? activeTable ?? tables[0];
  }, [tables, selectedTableId, activeTable]);

  const targetEndpointId = effectiveTable ? effectiveTable.id : customTableSlug.replace(/[^a-zA-Z0-9_-]/g, '_') || 'live_stream';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const endpointUrl = `${origin}/api/ingest/${targetEndpointId}`;

  const schemaExampleJson = useMemo(() => {
    if (!effectiveTable || effectiveTable.columns.length === 0) {
      return JSON.stringify({ record_key: 'value', amount: 0 }, null, 2);
    }
    const obj: Record<string, string | number | boolean> = {};
    for (const c of effectiveTable.columns) {
      if (c.type === 'number') obj[c.name] = 0;
      else if (c.type === 'boolean') obj[c.name] = true;
      else if (c.type === 'date') obj[c.name] = new Date().toISOString().slice(0, 10);
      else obj[c.name] = '';
    }
    return JSON.stringify(obj, null, 2);
  }, [effectiveTable]);

  const codeSnippet = useMemo(() => {
    if (snippetLang === 'curl') {
      return `curl -X POST "${endpointUrl}" \\
  -H "Content-Type: application/json" \\
  -H "X-Data-Source: External Pipeline" \\
  -d '${schemaExampleJson.replace(/\n/g, ' ')}'`;
    }
    if (snippetLang === 'python') {
      return `import requests

url = "${endpointUrl}"
payload = ${schemaExampleJson}
headers = {"Content-Type": "application/json", "X-Data-Source": "Python ETL"}

response = requests.post(url, json=payload, headers=headers, timeout=10)
print(response.json())`;
    }
    return `await fetch("${endpointUrl}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-Data-Source": "Web / Node Integration"
  },
  body: JSON.stringify(${schemaExampleJson})
});`;
  }, [snippetLang, endpointUrl, schemaExampleJson]);

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(codeSnippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleSendTestIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestError(null);
    setTestResult(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(testPayload);
    } catch {
      setTestError('Invalid JSON payload. Enter a valid JSON object or array of objects.');
      return;
    }

    setTestSending(true);
    try {
      const res = await fetch(`/api/ingest/${targetEndpointId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Data-Source': testSource.trim() || 'Interactive API Runner',
        },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Ingestion request failed.');
      setTestResult(
        `Accepted batch ${data.batchId} (${data.recordCount} record${data.recordCount === 1 ? '' : 's'}) into "${targetEndpointId}".`
      );
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setTestSending(false);
    }
  };

  const handleTestOutbound = async (e: React.FormEvent) => {
    e.preventDefault();
    setOutboundError(null);
    setOutboundResult(null);
    if (!outboundUrl.trim().startsWith('https://')) {
      setOutboundError('Outbound webhook URL must use https://.');
      return;
    }
    setOutboundSending(true);
    try {
      const res = await fetch('/api/integrations/webhook-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: outboundUrl.trim(),
          payload: {
            source: 'DataForge Studio',
            table: effectiveTable?.name ?? 'workspace',
            rowCount: effectiveTable?.rows.length ?? 0,
            timestamp: new Date().toISOString(),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Webhook push failed.');
      setOutboundResult(`Delivered with HTTP ${data.statusCode} at ${new Date(data.deliveredAt).toLocaleTimeString()}.`);
    } catch (err) {
      setOutboundError(err instanceof Error ? err.message : 'Webhook delivery failed.');
    } finally {
      setOutboundSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {googleBridge && (
        <div className="space-y-4">
          <GoogleWorkspaceActionBar
            bridge={googleBridge}
            title="Unified Google Workspace (13 APIs) & Firebase Cloud"
            subtitle="All Google integrations are shared across Overview, Analysis, Database, ML Pipelines, Big Data, Deep AI & XAI Lab, Workflows, and Profile Hub."
            actions={[
              'driveImport',
              'sheetsExport',
              'docsReport',
              'slidesDeck',
              'gmailSend',
              'calendarEvent',
              'tasksCreate',
              'meetSpace',
              'firestoreSync',
            ]}
            tableToExport={effectiveTable}
            compact
          />

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Google Workspace & Firebase Cloud Matrix
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {googleBridge.googleUser && googleBridge.accessToken
                    ? `Active OAuth session for ${googleBridge.googleUser.email || googleBridge.googleUser.displayName} · All 14 Google services ready`
                    : 'Sign in with Google above to activate live client-side Workspace APIs and Cloud Firestore sync.'}
                </p>
              </div>
              <button
                type="button"
                onClick={googleBridge.onOpenWorkspaceHub}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Open Full Google Workspace Console
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2">
              {GOOGLE_SERVICE_CATALOG.map((svc) => {
                const live = Boolean(googleBridge.googleUser && googleBridge.accessToken);
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={googleBridge.onOpenWorkspaceHub}
                    className="text-left rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {svc.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {svc.capability}
                    </p>
                    <p
                      className={`text-[10px] font-mono mt-1 ${
                        live
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {live ? 'Connected' : 'Sign in required'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Live Inbound REST Collector */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Cross-Platform Live Data Ingestion API
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
              Stream JSON records directly from Python scripts, Zapier, Make, n8n, IoT devices, or external backend services into your workspace database over HTTP POST with live Server-Sent Events (SSE) sync.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-300">
            <span
              className={`w-2 h-2 rounded-full ${
                sseConnected ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <span>{sseConnected ? 'SSE Stream Connected' : 'Connecting Stream...'}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
          <div className="lg:col-span-5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Target Table Destination
            </label>
            {tables.length > 0 ? (
              <select
                value={effectiveTable?.id ?? ''}
                onChange={(e) => setSelectedTableId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.id})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={customTableSlug}
                onChange={(e) => setCustomTableSlug(e.target.value)}
                placeholder="live_business_stream"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            )}
          </div>
          <div className="lg:col-span-7">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Live POST Endpoint URL
            </label>
            <div className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 truncate">
              POST {endpointUrl}
            </div>
          </div>
        </div>

        {/* Code Snippets */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1">
              {(['curl', 'python', 'javascript'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setSnippetLang(lang)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                    snippetLang === lang
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {lang === 'curl' ? 'cURL' : lang === 'python' ? 'Python' : 'JavaScript'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleCopySnippet}
              className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Snippet'}
            </button>
          </div>
          <pre className="p-4 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
            {codeSnippet}
          </pre>
        </div>
      </div>

      {/* Interactive Test Runner + Outbound Connectors */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Live API Test Runner */}
        <form
          onSubmit={handleSendTestIngest}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Terminal className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Test Live API Ingestion
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Fire a real HTTP POST to ingest JSON records directly into your active table.
              </p>
            </div>
            {effectiveTable && (
              <button
                type="button"
                onClick={() => setTestPayload(schemaExampleJson)}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                Use Table Schema
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Source Label (X-Data-Source Header)
            </label>
            <input
              type="text"
              value={testSource}
              onChange={(e) => setTestSource(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              JSON Record Payload (Object or Array)
            </label>
            <textarea
              rows={6}
              value={testPayload}
              onChange={(e) => setTestPayload(e.target.value)}
              className="w-full p-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          {testError && (
            <div className="flex items-start gap-2 text-xs text-red-600 dark:text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{testError}</span>
            </div>
          )}
          {testResult && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-mono">{testResult}</p>
          )}

          <button
            type="submit"
            disabled={testSending}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            {testSending ? 'Sending POST...' : 'Send Live POST Request'}
          </button>
        </form>

        {/* Outbound Webhook + Portable Data Export */}
        <div className="space-y-6">
          <form
            onSubmit={handleTestOutbound}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Outbound HTTPS Webhook Connector
                </h3>
                {onOpenProfileHub && (
                  <button
                    type="button"
                    onClick={onOpenProfileHub}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Manage in User Profile
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Push workspace alerts or table summaries to Slack, Microsoft Teams, Zapier, Make, or custom HTTPS services.
              </p>
            </div>
            {savedIntegrations.filter((i) => i.direction !== 'inbound_api').length > 0 && (
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                  Saved Integrations{activeProfileName ? ` (${activeProfileName})` : ''}
                </label>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setOutboundUrl(e.target.value);
                  }}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Select a profile-linked webhook...</option>
                  {savedIntegrations
                    .filter((i) => i.direction !== 'inbound_api')
                    .map((i) => (
                      <option key={i.id} value={i.endpointUrl}>
                        {i.name} ({i.provider})
                      </option>
                    ))}
                </select>
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="url"
                value={outboundUrl}
                onChange={(e) => setOutboundUrl(e.target.value)}
                placeholder="https://your-service.example.com/webhook"
                className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={outboundSending || !outboundUrl.trim()}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
              >
                {outboundSending ? 'Sending...' : 'Test Push'}
              </button>
            </div>
            {outboundError && (
              <p className="text-xs text-red-600 dark:text-red-400">{outboundError}</p>
            )}
            {outboundResult && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-mono">{outboundResult}</p>
            )}
          </form>

          {/* Portable Cross-Platform Exports */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cross-Platform Data Export
            </h3>
            {effectiveTable ? (
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      exportTableToCsv(effectiveTable),
                      `${effectiveTable.name.replace(/\s+/g, '_').toLowerCase()}.csv`,
                      'text/csv'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      JSON.stringify(
                        effectiveTable.rows.map(({ _id, ...rest }) => rest),
                        null,
                        2
                      ),
                      `${effectiveTable.name.replace(/\s+/g, '_').toLowerCase()}.json`,
                      'application/json'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      exportTableToSqlDdl(effectiveTable),
                      `${effectiveTable.name.replace(/\s+/g, '_').toLowerCase()}.sql`,
                      'text/sql'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export SQL DDL
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ingest or create a table to unlock CSV, JSON, and SQL DDL exports.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Live Ingestion Stream Log */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Live Ingestion Stream Log ({ingestEvents.length})
          </h3>
        </div>
        {ingestEvents.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No API ingestion events received during this session yet. Use the Test Runner above or send a cURL request to observe live updates.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {ingestEvents.map((ev) => (
              <div key={ev.id} className="px-5 py-3 flex items-center justify-between gap-4">
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{ev.tableName}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="text-slate-600 dark:text-slate-400">{ev.source}</span>
                </div>
                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                  +{ev.recordCount} rows · {new Date(ev.receivedAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
