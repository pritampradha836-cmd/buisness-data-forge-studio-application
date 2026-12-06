import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Database,
  Cpu,
  Bot,
  Workflow,
  Plug,
  Upload,
  Moon,
  Sun,
  Menu,
  X,
  Briefcase,
  Trash2,
  Building2,
  UserCircle2,
  Layers,
  BarChart3,
  Cloud,
  BrainCircuit,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type {
  ActiveSection,
  AgentBotPersonaId,
  AgentClientAction,
  AutopilotRunReport,
  BusinessIntegration,
  CandidateProfile,
  CellValue,
  ChatMessage,
  ChatSession,
  ColumnSchema,
  DataRecord,
  IngestEventLog,
  MLAlgorithm,
  RealTimeScoreEvent,
  SavedDashboardConfig,
  TrainedMLModel,
  UserBusinessProfile,
  UserTable,
  WorkflowActionType,
  WorkflowExecutionLog,
  WorkflowRule,
  WorkflowTrigger,
} from './types/data';
import {
  clearAllWorkspaceData,
  EMPTY_CANDIDATE_PROFILE,
  loadWorkspace,
  saveActiveProfileId,
  saveBusinessIntegrations,
  saveCandidateProfile,
  saveChatSessions,
  saveModels,
  saveSavedDashboards,
  saveTables,
  saveUserProfiles,
  saveWorkflowLogs,
  saveWorkflows,
} from './lib/storage';
import {
  buildDatasetContextForAI,
  coerceCellValue,
  computeTableAnalytics,
  generateId,
  inferColumnSchemas,
} from './lib/analytics';
import {
  buildWorkspaceSnapshotForAgent,
  createDefaultChatSession,
  getPersonaById,
} from './lib/agentPersonas';
import {
  buildDynamicSuggestedTasks,
  cleanUserTable,
  runEndToEndAutopilot,
  trainAutomaticMLModel,
} from './lib/autopilotEngine';
import { evaluateRealTimeBatch, runAutoMLBenchmark } from './lib/bigDataEngine';
import { DataImportModal } from './components/DataImportModal';
import { OverviewDashboard } from './components/OverviewDashboard';
import { DatabaseManager } from './components/DatabaseManager';
import { MLPipelineStudio } from './components/MLPipelineStudio';
import { AgenticAIStudio } from './components/AgenticAIStudio';
import { WorkflowAutomation } from './components/WorkflowAutomation';
import { IntegrationsHub } from './components/IntegrationsHub';
import { CandidateBriefModal } from './components/CandidateBriefModal';
import { IndustrySolutionsHub } from './components/IndustrySolutionsHub';
import { FloatingAgentDrawer } from './components/FloatingAgentDrawer';
import { UserProfileHub } from './components/UserProfileHub';
import { BigDataMLHub } from './components/BigDataMLHub';
import { DataAnalysisDashboards } from './components/DataAnalysisDashboards';
import { GoogleWorkspaceHub } from './components/GoogleWorkspaceHub';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { DeepResearchLab } from './components/DeepResearchLab';
import type { GoogleBridgeProps } from './components/GoogleWorkspaceActionBar';
import { googleSignIn, initAuth, logoutGoogle } from './lib/firebase';
import { ensureUserAccountDoc, syncWorkspaceToFirestore } from './lib/firestoreSync';

const NAV_ITEMS: { id: ActiveSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Analytics Overview', icon: LayoutDashboard },
  { id: 'analysis', label: 'Analysis & Dashboards', icon: BarChart3 },
  { id: 'deep-lab', label: 'Deep AI & XAI Lab', icon: BrainCircuit },
  { id: 'workspace', label: 'Google Workspace & Cloud', icon: Cloud },
  { id: 'profile', label: 'User Profile & Hub', icon: UserCircle2 },
  { id: 'big-data', label: 'Big Data & ML Systems', icon: Layers },
  { id: 'industries', label: 'Industry Solutions', icon: Building2 },
  { id: 'database', label: 'Database Manager', icon: Database },
  { id: 'ml-pipelines', label: 'ML & Deep Learning', icon: Cpu },
  { id: 'ai-studio', label: 'Agentic AI & Chatbots', icon: Bot },
  { id: 'workflows', label: 'Automated Workflows', icon: Workflow },
  { id: 'integrations', label: 'Integrations & API', icon: Plug },
];

export default function App() {
  const [section, setSection] = useState<ActiveSection>('overview');
  const [darkMode, setDarkMode] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [briefModalOpen, setBriefModalOpen] = useState(false);
  const [copilotDrawerOpen, setCopilotDrawerOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Core User-Owned State (Zero Sample Data)
  const [tables, setTables] = useState<UserTable[]>([]);
  const [activeTableId, setActiveTableId] = useState<string>('');
  const [models, setModels] = useState<TrainedMLModel[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowRule[]>([]);
  const [workflowLogs, setWorkflowLogs] = useState<WorkflowExecutionLog[]>([]);
  const [ingestEvents, setIngestEvents] = useState<IngestEventLog[]>([]);
  const [candidateProfile, setCandidateProfile] = useState<CandidateProfile>(EMPTY_CANDIDATE_PROFILE);
  const [userProfiles, setUserProfiles] = useState<UserBusinessProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const [businessIntegrations, setBusinessIntegrations] = useState<BusinessIntegration[]>([]);
  const [savedDashboards, setSavedDashboards] = useState<SavedDashboardConfig[]>([]);

  // Multi-Session Agentic AI Chatbot State
  const [chatSessions, setChatSessions] = useState<ChatSession[]>(() => [
    createDefaultChatSession('data-scientist'),
  ]);
  const [activeChatSessionId, setActiveChatSessionId] = useState<string>('');
  const [agentChatLoading, setAgentChatLoading] = useState(false);
  const [agentChatError, setAgentChatError] = useState<string | null>(null);
  const [autopilotRunning, setAutopilotRunning] = useState(false);
  const [lastAutopilotReport, setLastAutopilotReport] = useState<AutopilotRunReport | null>(null);

  const [sseConnected, setSseConnected] = useState(false);
  const [runningWorkflowId, setRunningWorkflowId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [championModelId, setChampionModelId] = useState<string>('');
  const [realTimeEvents, setRealTimeEvents] = useState<RealTimeScoreEvent[]>([]);
  const [autoDispatchEnabled, setAutoDispatchEnabled] = useState<boolean>(true);

  // Firebase Auth & In-Memory Google Workspace OAuth Token State
  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<string | null>(null);
  const [googleAuthLoading, setGoogleAuthLoading] = useState<boolean>(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);
  const [focusXaiModelId, setFocusXaiModelId] = useState<string | null>(null);

  const tablesRef = useRef(tables);
  tablesRef.current = tables;
  const workflowsRef = useRef(workflows);
  workflowsRef.current = workflows;
  const activeProfileIdRef = useRef(activeProfileId);
  activeProfileIdRef.current = activeProfileId;
  const modelsRef = useRef(models);
  modelsRef.current = models;
  const championModelIdRef = useRef(championModelId);
  championModelIdRef.current = championModelId;
  const businessIntegrationsRef = useRef(businessIntegrations);
  businessIntegrationsRef.current = businessIntegrations;
  const autoDispatchEnabledRef = useRef(autoDispatchEnabled);
  autoDispatchEnabledRef.current = autoDispatchEnabled;

  // Hydrate persisted user workspace from IndexedDB
  useEffect(() => {
    let mounted = true;
    loadWorkspace().then((snap) => {
      if (!mounted) return;
      setTables(snap.tables);
      if (snap.tables.length > 0) setActiveTableId(snap.tables[0].id);
      setModels(snap.models);
      setWorkflows(snap.workflows);
      setWorkflowLogs(snap.workflowLogs);
      setCandidateProfile(snap.candidateProfile);
      setUserProfiles(snap.userProfiles);
      setActiveProfileId(snap.activeProfileId || snap.userProfiles[0]?.id || '');
      setBusinessIntegrations(snap.businessIntegrations);
      setSavedDashboards(snap.savedDashboards);
      if (snap.chatSessions.length > 0) {
        setChatSessions(snap.chatSessions);
        setActiveChatSessionId(snap.chatSessions[0].id);
      }
      setHydrated(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Sync Tailwind v4 dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // Subscribe to Firebase Auth & in-memory Google Workspace OAuth token state
  useEffect(() => {
    const unsubscribe = initAuth(({ user, accessToken }) => {
      setGoogleUser(user);
      setWorkspaceAccessToken(accessToken);
    });
    return unsubscribe;
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setGoogleAuthLoading(true);
    setGoogleAuthError(null);
    try {
      const result = await googleSignIn();
      setGoogleUser(result.user);
      setWorkspaceAccessToken(result.accessToken);
      try {
        await ensureUserAccountDoc(result.user);
      } catch (firestoreErr) {
        console.warn('Firestore user profile sync deferred:', firestoreErr);
      }
    } catch (err) {
      setGoogleAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleAuthLoading(false);
    }
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    setGoogleAuthError(null);
    await logoutGoogle();
    setGoogleUser(null);
    setWorkspaceAccessToken(null);
  }, []);

  // Persist changes back to IndexedDB after initial hydration
  useEffect(() => {
    if (hydrated) saveTables(tables);
  }, [tables, hydrated]);

  useEffect(() => {
    if (hydrated) saveModels(models);
  }, [models, hydrated]);

  useEffect(() => {
    if (hydrated) saveWorkflows(workflows);
  }, [workflows, hydrated]);

  useEffect(() => {
    if (hydrated) saveWorkflowLogs(workflowLogs);
  }, [workflowLogs, hydrated]);

  useEffect(() => {
    if (hydrated) saveChatSessions(chatSessions);
  }, [chatSessions, hydrated]);

  useEffect(() => {
    if (hydrated) saveUserProfiles(userProfiles);
  }, [userProfiles, hydrated]);

  useEffect(() => {
    if (hydrated) saveActiveProfileId(activeProfileId);
  }, [activeProfileId, hydrated]);

  useEffect(() => {
    if (hydrated) saveBusinessIntegrations(businessIntegrations);
  }, [businessIntegrations, hydrated]);

  useEffect(() => {
    if (hydrated) saveSavedDashboards(savedDashboards);
  }, [savedDashboards, hydrated]);

  const activeTable = useMemo(() => {
    if (tables.length === 0) return null;
    return tables.find((t) => t.id === activeTableId) ?? tables[0];
  }, [tables, activeTableId]);

  const activeProfile = useMemo(() => {
    if (userProfiles.length === 0) return null;
    return userProfiles.find((p) => p.id === activeProfileId) ?? userProfiles[0];
  }, [userProfiles, activeProfileId]);

  const activeProfileIntegrations = useMemo(() => {
    if (!activeProfile) return [];
    return businessIntegrations.filter((i) => i.profileId === activeProfile.id);
  }, [businessIntegrations, activeProfile]);

  const activeChatSession = useMemo(() => {
    return chatSessions.find((s) => s.id === activeChatSessionId) ?? chatSessions[0];
  }, [chatSessions, activeChatSessionId]);

  const suggestedTasks = useMemo(
    () => buildDynamicSuggestedTasks(activeTable, models, workflows),
    [activeTable, models, workflows]
  );

  const tempTableIdMapRef = useRef<Map<string, string>>(new Map());

  const handleUpdateTable = useCallback((updated: UserTable) => {
    setTables((prev) => {
      const next = prev.map((t) => (t.id === updated.id ? updated : t));
      tablesRef.current = next;
      return next;
    });
  }, []);

  // Real Workflow Execution Engine
  const executeWorkflow = useCallback(
    async (rule: WorkflowRule, triggeredBy: string, tableOverride?: UserTable) => {
      const start = performance.now();
      const target = tableOverride ?? tablesRef.current.find((t) => t.id === rule.tableId);
      if (!target) return;

      setRunningWorkflowId(rule.id);
      let workingTable: UserTable = {
        ...target,
        rows: [...target.rows],
      };
      const stepResults: { action: string; detail: string; ok: boolean }[] = [];
      let rowsAffected = 0;
      let aiOutput: string | undefined;
      let hasFailure = false;

      for (const action of rule.actions) {
        if (action === 'clean_deduplicate') {
          const seen = new Set<string>();
          const deduped: DataRecord[] = [];
          for (const row of workingTable.rows) {
            const key = workingTable.columns.map((c) => String(row[c.name] ?? '')).join('||');
            if (!seen.has(key)) {
              seen.add(key);
              deduped.push(row);
            }
          }
          const removed = workingTable.rows.length - deduped.length;
          rowsAffected += removed;
          workingTable = { ...workingTable, rows: deduped, updatedAt: new Date().toISOString() };
          stepResults.push({
            action: 'Deduplicate Rows',
            detail: removed > 0 ? `Removed ${removed} duplicate row(s).` : 'No duplicate rows found.',
            ok: true,
          });
        } else if (action === 'impute_missing_means') {
          const summary = computeTableAnalytics(workingTable);
          const meanMap = new Map<string, number>();
          for (const p of summary.profiles) {
            if (p.type === 'number' && p.mean !== undefined) {
              meanMap.set(p.name, Number(p.mean.toFixed(3)));
            }
          }
          let filled = 0;
          const nextRows = workingTable.rows.map((row) => {
            let changed = false;
            const copy = { ...row };
            for (const [col, meanVal] of meanMap.entries()) {
              if (copy[col] === null || copy[col] === undefined || copy[col] === '') {
                copy[col] = meanVal;
                filled += 1;
                changed = true;
              }
            }
            return changed ? copy : row;
          });
          rowsAffected += filled;
          workingTable = { ...workingTable, rows: nextRows, updatedAt: new Date().toISOString() };
          stepResults.push({
            action: 'Impute Missing Numbers',
            detail: filled > 0 ? `Imputed ${filled} null cell(s) using column means.` : 'No missing numeric cells.',
            ok: true,
          });
        } else if (action === 'run_anomaly_scan') {
          const summary = computeTableAnalytics(workingTable);
          stepResults.push({
            action: 'Anomaly Scan',
            detail: `Scanned ${summary.rowCount} rows; flagged ${summary.anomalies.length} outlier cell(s) (|Z| ≥ 2.5).`,
            ok: true,
          });
        } else if (action === 'generate_ai_brief') {
          try {
            const ctx = buildDatasetContextForAI([workingTable], workingTable.id);
            const res = await fetch('/api/ai/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                messages: [
                  {
                    role: 'user',
                    content: `Provide a concise 4-bullet executive operational brief on table "${workingTable.name}" covering data health, key metrics, and immediate risks.`,
                  },
                ],
                datasetContext: ctx,
              }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'AI brief failed');
            aiOutput = data.reply;
            stepResults.push({
              action: 'Gemini AI Brief',
              detail: 'Generated structured executive brief from current table metrics.',
              ok: true,
            });
          } catch (err) {
            hasFailure = true;
            stepResults.push({
              action: 'Gemini AI Brief',
              detail: err instanceof Error ? err.message : 'AI generation failed.',
              ok: false,
            });
          }
        } else if (action === 'outbound_webhook' && rule.webhookUrl) {
          try {
            const summary = computeTableAnalytics(workingTable);
            const res = await fetch('/api/integrations/webhook-push', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                url: rule.webhookUrl,
                payload: {
                  workflow: rule.name,
                  table: workingTable.name,
                  rowCount: summary.rowCount,
                  completeness: summary.completeness,
                  anomalyCount: summary.anomalies.length,
                  aiBrief: aiOutput,
                  executedAt: new Date().toISOString(),
                },
              }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Webhook push failed');
            stepResults.push({
              action: 'Outbound Webhook',
              detail: `Delivered HTTP ${data.statusCode} to external endpoint.`,
              ok: Boolean(data.delivered),
            });
          } catch (err) {
            hasFailure = true;
            stepResults.push({
              action: 'Outbound Webhook',
              detail: err instanceof Error ? err.message : 'Webhook failed.',
              ok: false,
            });
          }
        }
      }

      handleUpdateTable(workingTable);

      const now = new Date().toISOString();
      setWorkflows((prev) =>
        prev.map((w) =>
          w.id === rule.id ? { ...w, lastRunAt: now, runCount: w.runCount + 1 } : w
        )
      );

      const log: WorkflowExecutionLog = {
        id: generateId('wflog'),
        workflowId: rule.id,
        workflowName: rule.name,
        tableName: workingTable.name,
        triggeredBy,
        startedAt: now,
        durationMs: Math.max(1, Math.round(performance.now() - start)),
        status: hasFailure ? 'warning' : 'completed',
        rowsAffected,
        stepResults,
        aiOutput,
      };
      setWorkflowLogs((prev) => [log, ...prev].slice(0, 100));
      setRunningWorkflowId(null);
    },
    [handleUpdateTable]
  );

  // Live Cross-Platform SSE Ingestion Stream Listener
  useEffect(() => {
    const es = new EventSource('/api/ingest/stream');

    es.addEventListener('connected', () => {
      setSseConnected(true);
    });

    es.addEventListener('ingest', (event: MessageEvent) => {
      try {
        const batch = JSON.parse(event.data) as {
          id: string;
          tableId: string;
          source: string;
          receivedAt: string;
          records: Record<string, unknown>[];
        };
        if (!batch || !Array.isArray(batch.records) || batch.records.length === 0) return;

        let resolvedTableName = batch.tableId;
        let resolvedTableId = batch.tableId;
        let updatedTableForWorkflow: UserTable | undefined;

        setTables((prev) => {
          const existing = prev.find((t) => t.id === batch.tableId);
          if (existing) {
            resolvedTableName = existing.name;
            resolvedTableId = existing.id;
            const colMap = new Map(existing.columns.map((c) => [c.name, c]));
            const incomingKeys = new Set<string>();
            for (const rec of batch.records) {
              for (const k of Object.keys(rec)) {
                if (k !== '_id') incomingKeys.add(k);
              }
            }
            const nextColumns = [...existing.columns];
            for (const k of incomingKeys) {
              if (!colMap.has(k)) {
                const sample = coerceCellValue(batch.records[0][k]);
                nextColumns.push({
                  name: k,
                  type: typeof sample === 'number' ? 'number' : typeof sample === 'boolean' ? 'boolean' : 'string',
                });
              }
            }
            const newRows: DataRecord[] = batch.records.map((raw) => {
              const r: DataRecord = { _id: generateId('ing') };
              for (const c of nextColumns) {
                r[c.name] = coerceCellValue(raw[c.name] ?? null, c.type);
              }
              return r;
            });
            const mergedTable: UserTable = {
              ...existing,
              columns: nextColumns,
              rows: [...newRows, ...existing.rows],
              updatedAt: batch.receivedAt,
            };
            updatedTableForWorkflow = mergedTable;
            const next = prev.map((t) => (t.id === existing.id ? mergedTable : t));
            tablesRef.current = next;
            return next;
          }

          // Auto-create table on first API push to a new tableId slug
          const inferred = inferColumnSchemas(batch.records);
          const created: UserTable = {
            id: batch.tableId,
            name: batch.tableId.replace(/[_-]+/g, ' '),
            description: `Live API table created from ${batch.source}`,
            source: 'api',
            columns: inferred.columns,
            rows: inferred.rows,
            createdAt: batch.receivedAt,
            updatedAt: batch.receivedAt,
          };
          resolvedTableName = created.name;
          resolvedTableId = created.id;
          updatedTableForWorkflow = created;
          const next = [created, ...prev];
          tablesRef.current = next;
          return next;
        });

        const scoreStart = performance.now();
        setActiveTableId((curr) => curr || resolvedTableId);

        setIngestEvents((prev) =>
          [
            {
              id: batch.id,
              tableId: resolvedTableId,
              tableName: resolvedTableName,
              source: batch.source,
              recordCount: batch.records.length,
              receivedAt: batch.receivedAt,
            },
            ...prev,
          ].slice(0, 50)
        );

        // Automatically score incoming real-time stream batch, detect feature drift,
        // dispatch matching enabled Business Integrations, and trigger matching workflows.
        queueMicrotask(() => {
          const tableForScoring = updatedTableForWorkflow;
          let anomalyCount = 0;
          let driftScore = 0;
          let predictionSummary: string | undefined;
          let scoredModelName: string | undefined;

          if (tableForScoring) {
            const champ =
              modelsRef.current.find((m) => m.id === championModelIdRef.current) ??
              modelsRef.current.find(
                (m) =>
                  m.tableId === resolvedTableId &&
                  m.inferenceArtifact &&
                  m.inferenceArtifact.type !== 'kmeans'
              ) ??
              null;
            scoredModelName = champ?.name;
            const evalRes = evaluateRealTimeBatch(
              tableForScoring,
              batch.records as Record<string, CellValue>[],
              champ
            );
            anomalyCount = evalRes.anomalyCount;
            driftScore = evalRes.driftScore;
            predictionSummary = evalRes.predictionSummary;
          }

          // Automatic Business Integration Webhook Dispatch
          const matchedIntegrations = autoDispatchEnabledRef.current
            ? businessIntegrationsRef.current.filter((item) => {
                if (!item.enabled || item.direction === 'inbound_api') return false;
                if (!item.endpointUrl || !item.endpointUrl.startsWith('https://')) return false;
                if (item.profileId && activeProfileIdRef.current && item.profileId !== activeProfileIdRef.current) {
                  return false;
                }
                if (item.linkedTableId && item.linkedTableId !== resolvedTableId) return false;
                if (item.eventTrigger === 'on_ingest') return true;
                if (item.eventTrigger === 'anomaly_detected' && anomalyCount > 0) return true;
                return false;
              })
            : [];

          const dispatchedNames = matchedIntegrations.map((m) => m.name);

          for (const integration of matchedIntegrations) {
            const headerMap: Record<string, string> = {};
            for (const h of integration.customHeaders) {
              if (h.key.trim()) headerMap[h.key.trim()] = h.value;
            }
            void fetch('/api/integrations/webhook-push', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                url: integration.endpointUrl,
                headers: headerMap,
                payload: {
                  event: anomalyCount > 0 ? 'realtime_anomaly_alert' : 'realtime_stream_ingest',
                  integrationName: integration.name,
                  provider: integration.provider,
                  tableId: resolvedTableId,
                  tableName: resolvedTableName,
                  source: batch.source,
                  recordCount: batch.records.length,
                  driftScore,
                  anomalyCount,
                  championModel: scoredModelName ?? null,
                  predictionSummary: predictionSummary ?? null,
                  receivedAt: batch.receivedAt,
                },
              }),
            })
              .then(async (resp) => {
                const body = await resp.json().catch(() => ({}));
                setBusinessIntegrations((prev) =>
                  prev.map((x) =>
                    x.id === integration.id
                      ? {
                          ...x,
                          lastTestedAt: new Date().toISOString(),
                          lastStatusCode: typeof body.status === 'number' ? body.status : resp.status,
                          lastDeliveryOk: Boolean(resp.ok && body.delivered !== false),
                          deliveryCount: x.deliveryCount + 1,
                        }
                      : x
                  )
                );
              })
              .catch(() => {
                setBusinessIntegrations((prev) =>
                  prev.map((x) =>
                    x.id === integration.id
                      ? {
                          ...x,
                          lastTestedAt: new Date().toISOString(),
                          lastDeliveryOk: false,
                        }
                      : x
                  )
                );
              });
          }

          const scoreEvent: RealTimeScoreEvent = {
            id: batch.id,
            timestamp: batch.receivedAt,
            tableId: resolvedTableId,
            tableName: resolvedTableName,
            source: batch.source,
            recordCount: batch.records.length,
            modelName: scoredModelName,
            predictionSummary,
            anomalyCount,
            driftScore,
            autoDispatchedIntegrations: dispatchedNames,
            latencyMs: Math.max(1, Math.round(performance.now() - scoreStart)),
          };
          setRealTimeEvents((prev) => [scoreEvent, ...prev].slice(0, 50));

          const matching = workflowsRef.current.filter(
            (w) =>
              w.enabled &&
              w.tableId === resolvedTableId &&
              (w.trigger === 'on_ingest' || (w.trigger === 'anomaly_detected' && anomalyCount > 0))
          );
          for (const wf of matching) {
            void executeWorkflow(wf, `Live Stream (${batch.source})`, updatedTableForWorkflow);
          }
        });
      } catch (err) {
        console.error('Failed to process SSE ingest event:', err);
      }
    });

    es.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      es.close();
    };
  }, [executeWorkflow]);

  const syncCandidateFromProfile = useCallback((profile: UserBusinessProfile) => {
    const synced: CandidateProfile = {
      fullName: profile.fullName,
      roleTitle: profile.roleTitle,
      email: profile.email,
      githubUrl: profile.githubUrl,
      linkedinUrl: profile.linkedinUrl,
      summary: profile.bio,
    };
    setCandidateProfile(synced);
    void saveCandidateProfile(synced);
  }, []);

  const linkTableToActiveProfile = useCallback((tableId: string) => {
    const targetProfileId = activeProfileIdRef.current;
    setUserProfiles((prev) => {
      if (prev.length === 0) return prev;
      const resolvedId =
        targetProfileId && prev.some((p) => p.id === targetProfileId) ? targetProfileId : prev[0].id;
      return prev.map((p) =>
        p.id === resolvedId && !p.linkedTableIds.includes(tableId)
          ? { ...p, linkedTableIds: [tableId, ...p.linkedTableIds], updatedAt: new Date().toISOString() }
          : p
      );
    });
  }, []);

  const handleCreateTable = (table: UserTable) => {
    setTables((prev) => {
      const next = [table, ...prev];
      tablesRef.current = next;
      return next;
    });
    setActiveTableId(table.id);
    linkTableToActiveProfile(table.id);
  };

  const googleBridge: GoogleBridgeProps = {
    googleUser,
    accessToken: workspaceAccessToken,
    authLoading: googleAuthLoading,
    onGoogleSignIn: handleGoogleSignIn,
    onSyncToCloud: async () => {
      if (!googleUser) return null;
      return syncWorkspaceToFirestore(googleUser, {
        activeProfile,
        tables,
        dashboards: savedDashboards,
        integrations: businessIntegrations,
      });
    },
    onImportTable: handleCreateTable,
    onOpenWorkspaceHub: () => setSection('workspace'),
    onOpenDeepXai: (modelId?: string) => {
      if (modelId) {
        const found = models.find((m) => m.id === modelId);
        if (found?.tableId) setActiveTableId(found.tableId);
      }
      setFocusXaiModelId(modelId ?? null);
      setSection('deep-lab');
    },
  };

  const handleDeleteTable = (id: string) => {
    setTables((prev) => {
      const next = prev.filter((t) => t.id !== id);
      tablesRef.current = next;
      if (activeTableId === id) {
        setActiveTableId(next[0]?.id ?? '');
      }
      return next;
    });
    setUserProfiles((prev) =>
      prev.map((p) =>
        p.linkedTableIds.includes(id)
          ? { ...p, linkedTableIds: p.linkedTableIds.filter((tid) => tid !== id) }
          : p
      )
    );
    setBusinessIntegrations((prev) =>
      prev.map((i) => (i.linkedTableId === id ? { ...i, linkedTableId: undefined } : i))
    );
  };

  const handleCreateProfile = useCallback(
    (profile: UserBusinessProfile) => {
      setUserProfiles((prev) => [profile, ...prev]);
      setActiveProfileId(profile.id);
      syncCandidateFromProfile(profile);
    },
    [syncCandidateFromProfile]
  );

  const handleUpdateProfile = useCallback(
    (updated: UserBusinessProfile) => {
      setUserProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      if (!activeProfileIdRef.current || activeProfileIdRef.current === updated.id) {
        syncCandidateFromProfile(updated);
      }
    },
    [syncCandidateFromProfile]
  );

  const handleDeleteProfile = useCallback(
    (profileId: string) => {
      setUserProfiles((prev) => {
        const next = prev.filter((p) => p.id !== profileId);
        if (activeProfileIdRef.current === profileId) {
          const fallback = next[0];
          setActiveProfileId(fallback?.id ?? '');
          if (fallback) syncCandidateFromProfile(fallback);
        }
        return next;
      });
      setBusinessIntegrations((prev) => prev.filter((i) => i.profileId !== profileId));
    },
    [syncCandidateFromProfile]
  );

  const handleImportProfileBundle = useCallback(
    (profile: UserBusinessProfile, importedIntegrations: BusinessIntegration[]) => {
      setUserProfiles((prev) => [profile, ...prev]);
      setActiveProfileId(profile.id);
      if (importedIntegrations.length > 0) {
        setBusinessIntegrations((prev) => [...importedIntegrations, ...prev]);
      }
      syncCandidateFromProfile(profile);
    },
    [syncCandidateFromProfile]
  );

  const handleSaveCandidateProfile = (profile: CandidateProfile) => {
    setCandidateProfile(profile);
    saveCandidateProfile(profile);
  };

  const handleSaveDashboard = useCallback((dashboard: SavedDashboardConfig) => {
    setSavedDashboards((prev) => {
      const exists = prev.some((d) => d.id === dashboard.id);
      if (exists) {
        return prev.map((d) => (d.id === dashboard.id ? dashboard : d));
      }
      return [dashboard, ...prev];
    });
  }, []);

  const handleDeleteDashboard = useCallback((id: string) => {
    setSavedDashboards((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const handleResetWorkspace = async () => {
    await clearAllWorkspaceData();
    setTables([]);
    setActiveTableId('');
    setModels([]);
    setWorkflows([]);
    setWorkflowLogs([]);
    setIngestEvents([]);
    setBusinessIntegrations([]);
    setSavedDashboards([]);
    setRealTimeEvents([]);
    setChampionModelId('');
    setUserProfiles((prev) => prev.map((p) => ({ ...p, linkedTableIds: [] })));
    const fresh = createDefaultChatSession('data-scientist');
    setChatSessions([fresh]);
    setActiveChatSessionId(fresh.id);
    setConfirmClear(false);
  };

  // --- Shared Agentic AI Chatbot & Full Autopilot Controller ---
  const executeAgentClientAction = useCallback(
    async (action: AgentClientAction): Promise<string | undefined> => {
      if (action.type === 'create_table') {
        const p = action.payload as {
          tempTableId?: string;
          name?: string;
          description?: string;
          columns?: ColumnSchema[];
        };
        if (p.name && Array.isArray(p.columns) && p.columns.length > 0) {
          const now = new Date().toISOString();
          const created: UserTable = {
            id: generateId('tbl'),
            name: p.name,
            description: p.description || 'Agent-created empty schema',
            source: 'manual',
            columns: p.columns,
            rows: [],
            createdAt: now,
            updatedAt: now,
          };
          if (p.tempTableId) {
            tempTableIdMapRef.current.set(p.tempTableId, created.id);
          }
          tempTableIdMapRef.current.set(p.name.toLowerCase(), created.id);
          setTables((prev) => {
            const next = [created, ...prev];
            tablesRef.current = next;
            return next;
          });
          setActiveTableId(created.id);
          linkTableToActiveProfile(created.id);
          return `Created empty schema "${created.name}" (${created.columns.length} columns).`;
        }
      } else if (action.type === 'deploy_workflow') {
        const p = action.payload as {
          name?: string;
          description?: string;
          tableId?: string;
          tableName?: string;
          trigger?: WorkflowTrigger;
          actions?: WorkflowActionType[];
        };
        const resolvedTableId =
          (p.tableId && tempTableIdMapRef.current.get(p.tableId)) ||
          (p.tableName && tempTableIdMapRef.current.get(p.tableName.toLowerCase())) ||
          (p.tableId && tablesRef.current.some((t) => t.id === p.tableId) ? p.tableId : undefined) ||
          tablesRef.current[0]?.id;
        if (p.name && resolvedTableId) {
          const rule: WorkflowRule = {
            id: generateId('wf'),
            name: p.name,
            description: p.description || 'Automated workflow deployed by Agentic AI',
            tableId: resolvedTableId,
            enabled: true,
            trigger: p.trigger || 'manual',
            actions: Array.isArray(p.actions) && p.actions.length > 0 ? p.actions : ['run_anomaly_scan'],
            createdAt: new Date().toISOString(),
            runCount: 0,
          };
          setWorkflows((prev) => {
            const next = [rule, ...prev];
            workflowsRef.current = next;
            return next;
          });
          return `Deployed enabled workflow "${rule.name}" (${rule.trigger}).`;
        }
      } else if (action.type === 'run_workflow') {
        const wfId = String(action.payload.workflowId || '');
        const targetRule = workflowsRef.current.find((w) => w.id === wfId);
        if (targetRule) {
          await executeWorkflow(targetRule, 'Agentic AI Chatbot');
          return `Executed "${targetRule.name}" and logged telemetry.`;
        }
      } else if (action.type === 'navigate') {
        const targetSec = action.payload.section as ActiveSection | undefined;
        if (targetSec) {
          setSection(targetSec);
          return `Opened "${targetSec}" workspace view.`;
        }
      } else if (action.type === 'clean_table_data') {
        const tableId = String(action.payload.tableId || '');
        const target =
          tablesRef.current.find((t) => t.id === tableId) ?? tablesRef.current[0] ?? null;
        if (target) {
          const res = cleanUserTable(target, {
            deduplicate: action.payload.deduplicate !== false,
            imputeMissingMeans: action.payload.imputeMissingMeans !== false,
          });
          handleUpdateTable(res.updatedTable);
          return `Removed ${res.removedDuplicates} duplicate row(s) and imputed ${res.imputedCells} numeric cell(s).`;
        }
      } else if (action.type === 'train_ml_pipeline') {
        const tableId = String(action.payload.tableId || '');
        const target =
          tablesRef.current.find((t) => t.id === tableId) ?? tablesRef.current[0] ?? null;
        if (target) {
          try {
            const trained = trainAutomaticMLModel(target, {
              algorithm: (action.payload.algorithm as MLAlgorithm) || 'linear_regression',
              targetColumn:
                typeof action.payload.targetColumn === 'string'
                  ? action.payload.targetColumn
                  : undefined,
              featureColumns: Array.isArray(action.payload.featureColumns)
                ? action.payload.featureColumns.map(String)
                : undefined,
              hiddenUnits: Number(action.payload.hiddenUnits) || 12,
              epochs: Number(action.payload.epochs) || 80,
              clustersK: Number(action.payload.clustersK) || 3,
            });
            setModels((prev) => [trained.model, ...prev]);
            return trained.summary;
          } catch (err) {
            return err instanceof Error ? `Training skipped: ${err.message}` : 'Training failed.';
          }
        }
      } else if (action.type === 'run_full_autopilot') {
        const tableId = String(action.payload.tableId || '');
        const target =
          tablesRef.current.find((t) => t.id === tableId) ?? tablesRef.current[0] ?? null;
        if (target) {
          setAutopilotRunning(true);
          try {
            const report = await runEndToEndAutopilot(
              target,
              {
                onUpdateTable: handleUpdateTable,
                onSaveModel: (m) => setModels((prev) => [m, ...prev]),
                onDeployWorkflow: (rule) => setWorkflows((prev) => [rule, ...prev]),
                onRunWorkflow: executeWorkflow,
              },
              {
                targetColumn:
                  typeof action.payload.targetColumn === 'string'
                    ? action.payload.targetColumn
                    : undefined,
                includeDeepLearning: action.payload.includeDeepLearning !== false,
                deployAndRunWorkflow: action.payload.deployAndRunWorkflow !== false,
              }
            );
            setLastAutopilotReport(report);
            if (action.payload.navigateAfter) {
              setSection('ml-pipelines');
            }
            return `Completed ${report.steps.filter((s) => s.status === 'completed').length}/${report.steps.length} stages · ${report.modelsTrained.length} ML/DL model(s) trained · ${report.totalDurationMs}ms`;
          } finally {
            setAutopilotRunning(false);
          }
        }
      } else if (action.type === 'run_automl_benchmark') {
        const tableId = String(action.payload.tableId || '');
        const target =
          tablesRef.current.find((t) => t.id === tableId) ?? tablesRef.current[0] ?? null;
        if (target) {
          try {
            const entries = runAutoMLBenchmark(target, {
              targetColumn:
                typeof action.payload.targetColumn === 'string'
                  ? action.payload.targetColumn
                  : undefined,
            });
            if (entries.length > 0) {
              setModels((prev) => [...entries.map((e) => e.model), ...prev]);
              setChampionModelId(entries[0].model.id);
              if (action.payload.openBigDataHub) {
                setSection('big-data');
              }
              return `Benchmarked ${entries.length} models · Champion: ${entries[0].model.name} (${entries[0].primaryScoreLabel} ${entries[0].primaryScoreValue}).`;
            }
          } catch (err) {
            return err instanceof Error ? `AutoML skipped: ${err.message}` : 'AutoML benchmark failed.';
          }
        }
      }
      return undefined;
    },
    [executeWorkflow, handleUpdateTable, linkTableToActiveProfile]
  );

  const handleApplyAgentAction = useCallback(
    async (messageId: string, action: AgentClientAction) => {
      const detail = await executeAgentClientAction(action);
      setChatSessions((prev) =>
        prev.map((sess) => {
          if (sess.id !== activeChatSession.id) return sess;
          return {
            ...sess,
            messages: sess.messages.map((m) =>
              m.id === messageId && m.actions
                ? {
                    ...m,
                    actions: m.actions.map((a) =>
                      a.id === action.id ? { ...a, applied: true, resultDetail: detail } : a
                    ),
                  }
                : m
            ),
          };
        })
      );
    },
    [activeChatSession.id, executeAgentClientAction]
  );

  const runAutopilotForTable = useCallback(
    async (target: UserTable) => {
      if (autopilotRunning) return;
      setAutopilotRunning(true);
      setAgentChatError(null);
      try {
        const report = await runEndToEndAutopilot(
          target,
          {
            onUpdateTable: handleUpdateTable,
            onSaveModel: (m) => setModels((prev) => [m, ...prev]),
            onDeployWorkflow: (rule) => setWorkflows((prev) => [rule, ...prev]),
            onRunWorkflow: executeWorkflow,
          },
          {
            includeDeepLearning: true,
            deployAndRunWorkflow: true,
          }
        );
        setLastAutopilotReport(report);

        // Record an audit message inside the active chat session
        const summaryLines = [
          `Completed Full Autopilot on "${report.tableName}" in ${report.totalDurationMs}ms:`,
          ...report.steps.map(
            (s) => `• ${s.stage} (${s.status.toUpperCase()}): ${s.detail}`
          ),
        ].join('\n');

        const autoMsg: ChatMessage = {
          id: generateId('msg'),
          role: 'assistant',
          content: summaryLines,
          timestamp: new Date().toISOString(),
          toolTrace: report.steps.map((s) => ({
            id: s.id,
            toolName: s.stage,
            args: {},
            resultSummary: s.detail,
            status: s.status === 'failed' ? 'error' : 'ok',
            durationMs: s.durationMs,
          })),
          actions: [
            {
              id: generateId('act'),
              type: 'run_full_autopilot',
              label: `Full Autopilot on "${report.tableName}"`,
              summary: `${report.modelsTrained.length} ML/DL model(s) saved · Workflow executed`,
              applied: true,
              resultDetail:
                report.modelsTrained.length > 0
                  ? `Trained: ${report.modelsTrained.join(' · ')}`
                  : `Cleaned ${report.rowsCleaned} cell(s)/row(s) and ran monitoring workflow.`,
              payload: { tableId: target.id },
            },
          ],
          rounds: 1,
          model: 'autopilot-engine',
        };

        setChatSessions((prev) =>
          prev.map((s) =>
            s.id === activeChatSession.id
              ? {
                  ...s,
                  messages: [...s.messages, autoMsg],
                  updatedAt: autoMsg.timestamp,
                }
              : s
          )
        );
      } finally {
        setAutopilotRunning(false);
      }
    },
    [activeChatSession.id, autopilotRunning, executeWorkflow, handleUpdateTable]
  );

  const handleRunFullAutopilot = useCallback(async () => {
    if (!activeTable) return;
    await runAutopilotForTable(activeTable);
  }, [activeTable, runAutopilotForTable]);

  const handleRunFullAutopilotOnTable = useCallback(
    (tableId: string) => {
      const target = tablesRef.current.find((t) => t.id === tableId);
      if (!target) return;
      setActiveTableId(target.id);
      setSection('ai-studio');
      void runAutopilotForTable(target);
    },
    [runAutopilotForTable]
  );

  const handleCreateChatSession = useCallback((personaId: AgentBotPersonaId = 'data-scientist') => {
    const fresh = createDefaultChatSession(personaId);
    setChatSessions((prev) => [fresh, ...prev].slice(0, 30));
    setActiveChatSessionId(fresh.id);
    setAgentChatError(null);
  }, []);

  const handleDeleteChatSession = useCallback(
    (id: string) => {
      setChatSessions((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (next.length === 0) {
          const fallback = createDefaultChatSession('data-scientist');
          setActiveChatSessionId(fallback.id);
          return [fallback];
        }
        if (activeChatSession.id === id) {
          setActiveChatSessionId(next[0].id);
        }
        return next;
      });
    },
    [activeChatSession.id]
  );

  const handleUpdateChatSettings = useCallback(
    (
      patch: Partial<
        Pick<
          ChatSession,
          'personaId' | 'enableWebSearch' | 'thinkingDepth' | 'autoExecuteActions' | 'customPrompt'
        >
      >
    ) => {
      setChatSessions((prev) =>
        prev.map((sess) => {
          if (sess.id !== activeChatSession.id) return sess;
          const nextPersona = patch.personaId ?? sess.personaId;
          const shouldRetitle = sess.messages.length === 0 && patch.personaId;
          return {
            ...sess,
            ...patch,
            title: shouldRetitle ? `${getPersonaById(nextPersona).name} Session` : sess.title,
            updatedAt: new Date().toISOString(),
          };
        })
      );
    },
    [activeChatSession.id]
  );

  const handleSendAgentChat = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || agentChatLoading) return;

      const sessionSnapshot = activeChatSession;
      const now = new Date().toISOString();
      const userMsg: ChatMessage = {
        id: generateId('msg'),
        role: 'user',
        content: trimmed,
        timestamp: now,
      };
      const updatedMessages = [...sessionSnapshot.messages, userMsg];
      const nextTitle =
        sessionSnapshot.messages.length === 0
          ? trimmed.slice(0, 44) + (trimmed.length > 44 ? '…' : '')
          : sessionSnapshot.title;

      setChatSessions((prev) =>
        prev.map((s) =>
          s.id === sessionSnapshot.id
            ? { ...s, title: nextTitle, messages: updatedMessages, updatedAt: now }
            : s
        )
      );
      setAgentChatLoading(true);
      setAgentChatError(null);

      try {
        const datasetContext = buildDatasetContextForAI(tables, activeTable?.id);
        const champModel =
          models.find((m) => m.id === championModelId) ??
          models.find((m) => m.tableId === activeTable?.id) ??
          models[0] ??
          null;
        const workspaceSnapshot = buildWorkspaceSnapshotForAgent(
          tables,
          activeTable,
          models,
          workflows,
          activeProfile,
          activeProfileIntegrations,
          {
            streamConnected: sseConnected,
            totalStreamBatches: realTimeEvents.length,
            totalStreamRecords: realTimeEvents.reduce((s, e) => s + e.recordCount, 0),
            championModelName: champModel?.name ?? null,
            latestDriftScore: realTimeEvents[0]?.driftScore ?? null,
          }
        );
        const res = await fetch('/api/ai/agent-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: updatedMessages.map((m) => ({ role: m.role, content: m.content })),
            personaId: sessionSnapshot.personaId,
            datasetContext,
            workspaceSnapshot,
            enableWebSearch: sessionSnapshot.enableWebSearch,
            thinkingDepth: sessionSnapshot.thinkingDepth,
            customPrompt: sessionSnapshot.customPrompt,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Agentic chat request failed.');

        const rawActions: AgentClientAction[] = Array.isArray(data.clientActions)
          ? data.clientActions
          : [];

        const resolvedActions: AgentClientAction[] = [];
        for (const act of rawActions) {
          if (sessionSnapshot.autoExecuteActions) {
            const detail = await executeAgentClientAction(act);
            resolvedActions.push({ ...act, applied: true, resultDetail: detail });
          } else {
            resolvedActions.push({ ...act, applied: false });
          }
        }

        const assistantMsg: ChatMessage = {
          id: generateId('msg'),
          role: 'assistant',
          content: data.reply || 'No response returned.',
          timestamp: data.generatedAt || new Date().toISOString(),
          toolTrace: Array.isArray(data.toolTrace) ? data.toolTrace : [],
          groundingSources: Array.isArray(data.groundingSources) ? data.groundingSources : [],
          actions: resolvedActions,
          rounds: typeof data.rounds === 'number' ? data.rounds : 1,
          model: typeof data.model === 'string' ? data.model : undefined,
        };

        setChatSessions((prev) =>
          prev.map((s) =>
            s.id === sessionSnapshot.id
              ? {
                  ...s,
                  messages: [...s.messages, assistantMsg],
                  updatedAt: assistantMsg.timestamp,
                }
              : s
          )
        );
      } catch (err) {
        setAgentChatError(err instanceof Error ? err.message : 'Unable to reach Agentic AI.');
      } finally {
        setAgentChatLoading(false);
      }
    },
    [
      activeChatSession,
      activeProfile,
      activeProfileIntegrations,
      activeTable,
      agentChatLoading,
      executeAgentClientAction,
      models,
      tables,
      workflows,
    ]
  );

  const handleAskAgentWithProfile = useCallback(
    (prompt: string) => {
      setCopilotDrawerOpen(true);
      void handleSendAgentChat(prompt);
    },
    [handleSendAgentChat]
  );

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === section)?.label ?? 'Overview';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30">
        {/* Brand Wordmark */}
        <div className="h-14 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSection('overview')}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            DataForge Studio
          </button>
        </div>

        {/* Active User Profile Switcher */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSection('profile')}
            className="w-full flex items-center gap-2.5 text-left rounded-lg px-2 py-1.5 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors"
          >
            <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
              {activeProfile
                ? activeProfile.fullName
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase() || '')
                    .join('') || 'UP'
                : 'UP'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeProfile ? activeProfile.fullName : 'Create User Profile'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {activeProfile
                  ? activeProfile.organization || activeProfile.industry
                  : 'Link data & business tools'}
              </p>
            </div>
          </button>
        </div>

        {/* Active Dataset Switcher */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
            Active User Table
          </label>
          {tables.length > 0 ? (
            <select
              value={activeTable?.id ?? ''}
              onChange={(e) => setActiveTableId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 truncate"
            >
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.rows.length.toLocaleString()})
                </option>
              ))}
            </select>
          ) : (
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="w-full px-2.5 py-1.5 text-xs text-left text-slate-500 dark:text-slate-400 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
            >
              + Add first table...
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Workspace sections">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Utility Links */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex justify-center">
            <GoogleSignInButton
              user={googleUser}
              hasWorkspaceToken={Boolean(workspaceAccessToken)}
              loading={googleAuthLoading}
              onSignIn={() => void handleGoogleSignIn()}
              onSignOut={() => void handleGoogleSignOut()}
            />
          </div>
          <button
            type="button"
            onClick={() => setBriefModalOpen(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 rounded-lg transition-colors whitespace-nowrap"
          >
            <Briefcase className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {candidateProfile.fullName ? candidateProfile.fullName : 'Recruiter Brief & Stack'}
            </span>
          </button>

          {tables.length > 0 && (
            confirmClear ? (
              <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 space-y-2">
                <p className="text-[11px] text-red-700 dark:text-red-300">Clear all local tables & runs?</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetWorkspace}
                    className="px-2.5 py-1 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50/70 dark:hover:bg-red-950/30 rounded-lg transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Clear Workspace</span>
              </button>
            )
          )}
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800 z-10">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                DataForge Studio
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500"
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg ${
                      active
                        ? 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setBriefModalOpen(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                <Briefcase className="w-4 h-4 shrink-0" />
                <span>Recruiter Brief & Stack</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Contextual Top Bar (Breadcrumb left, max 2 single-line actions right) */}
        <header className="sticky top-0 z-20 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0 truncate">
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">Workspace</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentNavLabel}
              </span>
              {activeTable && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">/</span>
                  <span className="text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                    {activeTable.name}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setCopilotDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Bot className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              AI Copilot
            </button>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Data
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {section === 'overview' && (
            <OverviewDashboard
              tables={tables}
              activeTable={activeTable}
              models={models}
              workflowLogs={workflowLogs}
              ingestEvents={ingestEvents}
              onOpenImport={() => setImportModalOpen(true)}
              onNavigate={setSection}
              googleBridge={googleBridge}
            />
          )}

          {section === 'analysis' && (
            <DataAnalysisDashboards
              tables={tables}
              activeTable={activeTable}
              activeProfile={activeProfile}
              integrations={businessIntegrations}
              savedDashboards={savedDashboards}
              onSelectTable={setActiveTableId}
              onCreateTable={handleCreateTable}
              onSaveDashboard={handleSaveDashboard}
              onDeleteDashboard={handleDeleteDashboard}
              onAddIntegration={(item) => setBusinessIntegrations((prev) => [item, ...prev])}
              onOpenImport={() => setImportModalOpen(true)}
              onNavigate={setSection}
              onAskAgent={handleAskAgentWithProfile}
              googleBridge={googleBridge}
            />
          )}

          {section === 'deep-lab' && (
            <DeepResearchLab
              tables={tables}
              activeTable={activeTable}
              models={models}
              activeProfile={activeProfile}
              integrations={businessIntegrations}
              googleUser={googleUser}
              accessToken={workspaceAccessToken}
              onSelectTable={setActiveTableId}
              onSaveModel={(m) => setModels((prev) => [m, ...prev])}
              onCreateTable={handleCreateTable}
              onOpenImport={() => setImportModalOpen(true)}
              onNavigate={setSection}
              googleBridge={googleBridge}
              focusXaiModelId={focusXaiModelId}
            />
          )}

          {section === 'workspace' && (
            <GoogleWorkspaceHub
              googleUser={googleUser}
              accessToken={workspaceAccessToken}
              authLoading={googleAuthLoading}
              authError={googleAuthError}
              activeTable={activeTable}
              tables={tables}
              savedDashboards={savedDashboards}
              integrations={businessIntegrations}
              activeProfile={activeProfile}
              onGoogleSignIn={handleGoogleSignIn}
              onGoogleSignOut={handleGoogleSignOut}
              onImportTable={handleCreateTable}
              onNavigate={setSection}
            />
          )}

          {section === 'profile' && (
            <UserProfileHub
              profiles={userProfiles}
              activeProfile={activeProfile}
              tables={tables}
              models={models}
              workflows={workflows}
              integrations={businessIntegrations}
              onSelectProfile={(id) => {
                setActiveProfileId(id);
                const chosen = userProfiles.find((p) => p.id === id);
                if (chosen) syncCandidateFromProfile(chosen);
              }}
              onCreateProfile={handleCreateProfile}
              onUpdateProfile={handleUpdateProfile}
              onDeleteProfile={handleDeleteProfile}
              onAddIntegration={(item) => setBusinessIntegrations((prev) => [item, ...prev])}
              onUpdateIntegration={(item) =>
                setBusinessIntegrations((prev) => prev.map((x) => (x.id === item.id ? item : x)))
              }
              onDeleteIntegration={(id) =>
                setBusinessIntegrations((prev) => prev.filter((x) => x.id !== id))
              }
              onImportProfileBundle={handleImportProfileBundle}
              onSelectTable={setActiveTableId}
              onCreateWorkflow={(rule) => setWorkflows((prev) => [rule, ...prev])}
              onRunWorkflow={executeWorkflow}
              onRunFullAutopilotOnTable={handleRunFullAutopilotOnTable}
              onOpenImportTable={() => setImportModalOpen(true)}
              onNavigate={setSection}
              onAskAgentWithProfile={handleAskAgentWithProfile}
              googleBridge={googleBridge}
            />
          )}

          {section === 'big-data' && (
            <BigDataMLHub
              tables={tables}
              activeTable={activeTable}
              models={models}
              championModelId={championModelId}
              activeProfile={activeProfile}
              profileIntegrations={activeProfileIntegrations}
              sseConnected={sseConnected}
              realTimeEvents={realTimeEvents}
              autoDispatchEnabled={autoDispatchEnabled}
              onToggleAutoDispatch={() => setAutoDispatchEnabled((v) => !v)}
              onSelectTable={setActiveTableId}
              onCreateTable={handleCreateTable}
              onSaveModels={(newModels) => setModels((prev) => [...newModels, ...prev])}
              onSelectChampionModel={setChampionModelId}
              onToggleIntegration={(updated) =>
                setBusinessIntegrations((prev) =>
                  prev.map((x) => (x.id === updated.id ? updated : x))
                )
              }
              onOpenImport={() => setImportModalOpen(true)}
              onNavigate={setSection}
              onAskAgent={handleAskAgentWithProfile}
              googleBridge={googleBridge}
            />
          )}

          {section === 'industries' && (
            <IndustrySolutionsHub
              onCreateTable={handleCreateTable}
              onNavigate={setSection}
              onOpenImport={() => setImportModalOpen(true)}
            />
          )}

          {section === 'database' && (
            <DatabaseManager
              tables={tables}
              activeTable={activeTable}
              onSelectTable={setActiveTableId}
              onUpdateTable={handleUpdateTable}
              onDeleteTable={handleDeleteTable}
              onOpenImport={() => setImportModalOpen(true)}
              googleBridge={googleBridge}
            />
          )}

          {section === 'ml-pipelines' && (
            <MLPipelineStudio
              tables={tables}
              activeTable={activeTable}
              models={models}
              onSaveModel={(m) => setModels((prev) => [m, ...prev])}
              onUpdateModel={(m) => setModels((prev) => prev.map((x) => (x.id === m.id ? m : x)))}
              onDeleteModel={(id) => setModels((prev) => prev.filter((x) => x.id !== id))}
              onOpenImport={() => setImportModalOpen(true)}
              googleBridge={googleBridge}
            />
          )}

          {section === 'ai-studio' && (
            <AgenticAIStudio
              tables={tables}
              activeTable={activeTable}
              models={models}
              onDeployWorkflow={(rule) => setWorkflows((prev) => [rule, ...prev])}
              onNavigate={setSection}
              chatSessions={chatSessions}
              activeChatSession={activeChatSession}
              chatLoading={agentChatLoading}
              chatError={agentChatError}
              autopilotRunning={autopilotRunning}
              lastAutopilotReport={lastAutopilotReport}
              suggestedTasks={suggestedTasks}
              onRunFullAutopilot={handleRunFullAutopilot}
              onSelectChatSession={setActiveChatSessionId}
              onCreateChatSession={handleCreateChatSession}
              onDeleteChatSession={handleDeleteChatSession}
              onUpdateChatSettings={handleUpdateChatSettings}
              onSendAgentChat={handleSendAgentChat}
              onApplyAgentAction={handleApplyAgentAction}
              googleBridge={googleBridge}
            />
          )}

          {section === 'workflows' && (
            <WorkflowAutomation
              tables={tables}
              workflows={workflows}
              logs={workflowLogs}
              runningWorkflowId={runningWorkflowId}
              savedIntegrations={activeProfileIntegrations}
              onCreateWorkflow={(rule) => setWorkflows((prev) => [rule, ...prev])}
              onToggleWorkflow={(id) =>
                setWorkflows((prev) =>
                  prev.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w))
                )
              }
              onDeleteWorkflow={(id) => setWorkflows((prev) => prev.filter((w) => w.id !== id))}
              onRunWorkflow={executeWorkflow}
              onOpenImport={() => setImportModalOpen(true)}
              googleBridge={googleBridge}
            />
          )}

          {section === 'integrations' && (
            <IntegrationsHub
              tables={tables}
              activeTable={activeTable}
              sseConnected={sseConnected}
              ingestEvents={ingestEvents}
              savedIntegrations={activeProfileIntegrations}
              activeProfileName={activeProfile?.fullName}
              onOpenProfileHub={() => setSection('profile')}
              googleBridge={googleBridge}
            />
          )}
        </main>
      </div>

      {/* Global Slide-Over Agentic AI Copilot Drawer */}
      <FloatingAgentDrawer
        isOpen={copilotDrawerOpen}
        onClose={() => setCopilotDrawerOpen(false)}
        session={activeChatSession}
        loading={agentChatLoading}
        autopilotRunning={autopilotRunning}
        error={agentChatError}
        activeTableName={activeTable?.name ?? null}
        canRunAutopilot={Boolean(activeTable && activeTable.rows.length > 0)}
        suggestedTasks={suggestedTasks}
        onSendMessage={handleSendAgentChat}
        onRunFullAutopilot={handleRunFullAutopilot}
        onChangePersona={(personaId) => handleUpdateChatSettings({ personaId })}
        onToggleWebSearch={() =>
          handleUpdateChatSettings({ enableWebSearch: !activeChatSession.enableWebSearch })
        }
        onToggleAutoExecute={() =>
          handleUpdateChatSettings({ autoExecuteActions: !activeChatSession.autoExecuteActions })
        }
        onApplyAction={handleApplyAgentAction}
        onNewSession={handleCreateChatSession}
        onOpenFullStudio={() => setSection('ai-studio')}
      />

      {/* Modals */}
      <DataImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onCreateTable={handleCreateTable}
      />

      <CandidateBriefModal
        isOpen={briefModalOpen}
        profile={candidateProfile}
        onSaveProfile={handleSaveCandidateProfile}
        onClose={() => setBriefModalOpen(false)}
      />
    </div>
  );
}
