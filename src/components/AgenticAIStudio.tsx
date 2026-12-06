import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Bot,
  FileText,
  Compass,
  AlertCircle,
  PlusCircle,
  CheckCircle2,
  Globe,
  Zap,
  Plus,
  Trash2,
  Download,
  SlidersHorizontal,
  Wrench,
  Play,
  ArrowRight,
} from 'lucide-react';
import type {
  ActiveSection,
  AgentBotPersonaId,
  AgentClientAction,
  AgentRunResult,
  AgentThinkingDepth,
  AutopilotRunReport,
  ChatSession,
  NlpAnalysisResult,
  TrainedMLModel,
  UserTable,
  WorkflowRule,
} from '../types/data';
import { buildDatasetContextForAI, computeTableAnalytics, generateId } from '../lib/analytics';
import { AGENT_PERSONAS, getPersonaById } from '../lib/agentPersonas';
import type { SuggestedAutopilotTask } from '../lib/autopilotEngine';
import { AgentMessageCard } from './AgentMessageCard';
import { GoogleWorkspaceActionBar, type GoogleBridgeProps } from './GoogleWorkspaceActionBar';

interface AgenticAIStudioProps {
  tables: UserTable[];
  activeTable: UserTable | null;
  models: TrainedMLModel[];
  onDeployWorkflow: (rule: WorkflowRule) => void;
  onNavigate: (section: ActiveSection) => void;
  chatSessions: ChatSession[];
  activeChatSession: ChatSession;
  chatLoading: boolean;
  chatError: string | null;
  autopilotRunning: boolean;
  lastAutopilotReport: AutopilotRunReport | null;
  suggestedTasks: SuggestedAutopilotTask[];
  onRunFullAutopilot: () => void;
  onSelectChatSession: (id: string) => void;
  onCreateChatSession: (personaId?: AgentBotPersonaId) => void;
  onDeleteChatSession: (id: string) => void;
  onUpdateChatSettings: (patch: Partial<Pick<ChatSession, 'personaId' | 'enableWebSearch' | 'thinkingDepth' | 'autoExecuteActions' | 'customPrompt'>>) => void;
  onSendAgentChat: (text: string) => void;
  onApplyAgentAction: (messageId: string, action: AgentClientAction) => void;
  googleBridge?: GoogleBridgeProps;
}

const CONNECTED_AGENT_TOOLS = [
  'run_full_autopilot',
  'train_ml_pipeline',
  'clean_table_data',
  'inspect_workspace_inventory',
  'query_table_records',
  'create_table_blueprint',
  'deploy_automated_workflow',
  'trigger_workflow_execution',
  'evaluate_domain_metrics',
  'dispatch_verified_webhook',
  'navigate_workspace_view',
];

export const AgenticAIStudio: React.FC<AgenticAIStudioProps> = ({
  tables,
  activeTable,
  models,
  onDeployWorkflow,
  onNavigate,
  chatSessions,
  activeChatSession,
  chatLoading,
  chatError,
  autopilotRunning,
  lastAutopilotReport,
  suggestedTasks,
  onRunFullAutopilot,
  onSelectChatSession,
  onCreateChatSession,
  onDeleteChatSession,
  onUpdateChatSettings,
  onSendAgentChat,
  onApplyAgentAction,
  googleBridge,
}) => {
  const [subTab, setSubTab] = useState<'chat' | 'nlp' | 'agent'>('chat');
  const [chatInput, setChatInput] = useState('');
  const [showCustomPrompt, setShowCustomPrompt] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // --- NLP Engine State ---
  const [nlpSourceMode, setNlpSourceMode] = useState<'column' | 'manual'>('column');
  const [selectedTextCol, setSelectedTextCol] = useState('');
  const [manualTextInput, setManualTextInput] = useState('');
  const [nlpLoading, setNlpLoading] = useState(false);
  const [nlpError, setNlpError] = useState<string | null>(null);
  const [nlpResult, setNlpResult] = useState<NlpAnalysisResult | null>(null);

  // --- Autonomous Workflow Planner State ---
  const [agentObjective, setAgentObjective] = useState('');
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [agentResult, setAgentResult] = useState<AgentRunResult | null>(null);
  const [deployedAgentWorkflow, setDeployedAgentWorkflow] = useState(false);

  const activePersona = getPersonaById(activeChatSession.personaId);

  useEffect(() => {
    if (subTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeChatSession.messages.length, chatLoading, subTab]);

  const textColumns = useMemo(() => {
    if (!activeTable) return [];
    return activeTable.columns.filter((c) => c.type === 'string' || c.type === 'category').map((c) => c.name);
  }, [activeTable]);

  const effectiveTextCol = useMemo(() => {
    if (textColumns.length === 0) return '';
    if (selectedTextCol && textColumns.includes(selectedTextCol)) return selectedTextCol;
    return textColumns[0];
  }, [textColumns, selectedTextCol]);

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || chatLoading) return;
    setChatInput('');
    onSendAgentChat(trimmed);
  };

  const handleExportTranscript = () => {
    const lines: string[] = [
      `# ${activeChatSession.title}`,
      `Agent Persona: ${activePersona.name}`,
      `Exported: ${new Date().toISOString()}`,
      '',
    ];
    for (const m of activeChatSession.messages) {
      lines.push(`## ${m.role === 'user' ? 'User' : activePersona.name} (${new Date(m.timestamp).toLocaleTimeString()})`);
      if (m.toolTrace && m.toolTrace.length > 0) {
        lines.push('**Tools Invoked:**');
        for (const t of m.toolTrace) {
          lines.push(`- \`${t.toolName}\` (${t.durationMs}ms): ${t.resultSummary}`);
        }
        lines.push('');
      }
      lines.push(m.content);
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeChatSession.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunNlp = async (e: React.FormEvent) => {
    e.preventDefault();
    setNlpError(null);
    let texts: string[] = [];
    let sourceLabel = 'Manual Text Input';

    if (nlpSourceMode === 'column' && activeTable && effectiveTextCol) {
      texts = activeTable.rows
        .map((r) => r[effectiveTextCol])
        .filter((v): v is string | number | boolean => v !== null && v !== undefined && String(v).trim() !== '')
        .map(String)
        .slice(0, 40);
      sourceLabel = `${activeTable.name}.${effectiveTextCol}`;
    } else {
      texts = manualTextInput
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 40);
    }

    if (texts.length === 0) {
      setNlpError('Provide at least one text record (either select a populated text column or enter text lines).');
      return;
    }

    setNlpLoading(true);
    try {
      const res = await fetch('/api/ai/nlp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts, sourceLabel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'NLP analysis failed.');
      setNlpResult(data as NlpAnalysisResult);
    } catch (err) {
      setNlpError(err instanceof Error ? err.message : 'NLP request failed.');
    } finally {
      setNlpLoading(false);
    }
  };

  const handleRunAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentObjective.trim()) return;
    setAgentLoading(true);
    setAgentError(null);
    setDeployedAgentWorkflow(false);

    try {
      const datasetSummary = activeTable
        ? computeTableAnalytics(activeTable)
        : buildDatasetContextForAI(tables);
      const relevantModel = activeTable ? models.find((m) => m.tableId === activeTable.id) : models[0];
      const mlSummary = relevantModel
        ? {
            name: relevantModel.name,
            algorithm: relevantModel.algorithm,
            metrics: relevantModel.metrics,
            features: relevantModel.features,
            target: relevantModel.target,
          }
        : null;

      const res = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          objective: agentObjective,
          datasetSummary,
          mlSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Agentic workflow planning failed.');
      setAgentResult({
        objective: agentObjective.trim(),
        executedAt: new Date().toISOString(),
        ...data,
      });
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Agentic run failed.');
    } finally {
      setAgentLoading(false);
    }
  };

  const handleDeploySuggestedWorkflow = () => {
    if (!agentResult || !activeTable) return;
    const rule: WorkflowRule = {
      id: generateId('wf'),
      name: agentResult.suggestedWorkflow.name || 'Agentic AI Workflow',
      description: agentResult.suggestedWorkflow.actionSummary || agentResult.executiveBrief.slice(0, 140),
      tableId: activeTable.id,
      enabled: true,
      trigger: 'manual',
      actions: ['run_anomaly_scan', 'generate_ai_brief'],
      createdAt: new Date().toISOString(),
      runCount: 0,
    };
    onDeployWorkflow(rule);
    setDeployedAgentWorkflow(true);
  };

  return (
    <div className="space-y-5">
      {googleBridge && (
        <GoogleWorkspaceActionBar
          bridge={googleBridge}
          title="Agentic AI & Autopilot — Google Workspace Delivery"
          subtitle="Publish AI agent sessions or Autopilot reports to Google Docs or Slides, email insights via Gmail, post to Google Chat, or log follow-up Google Tasks."
          actions={['docsReport', 'slidesDeck', 'gmailSend', 'tasksCreate', 'chatPost', 'calendarEvent', 'firestoreSync']}
          tableToExport={activeTable}
          defaultTaskTitle={`Act on AI Agent findings (${activeTable?.name || activeChatSession.title})`}
          defaultEventTitle={`AI Autopilot Review: ${activeTable?.name || activeChatSession.title}`}
          getReportContent={() => {
            const recentMsgs = activeChatSession.messages
              .slice(-8)
              .map((m) => `[${m.role.toUpperCase()}] ${m.content}`)
              .join('\n\n');
            const autopilotSection = lastAutopilotReport
              ? `\n\nLAST AUTOPILOT REPORT (${lastAutopilotReport.tableName}):\n${lastAutopilotReport.steps
                  .map((s) => `- [${s.stage}] ${s.feature}: ${s.detail}`)
                  .join('\n')}`
              : '';
            return {
              title: `Agentic AI Session Brief — ${activeChatSession.title}`,
              subtitle: `${activeChatSession.messages.length} messages · Dataset: ${activeTable?.name || 'None'} · Models: ${models.length}`,
              body: `AGENTIC AI & AUTOPILOT TRANSCRIPT\nSession: ${activeChatSession.title}\nDataset: ${
                activeTable?.name || 'None'
              }\n\n${recentMsgs || 'No messages yet.'}${autopilotSection}`,
            };
          }}
          compact
        />
      )}
      {/* Sub-navigation Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('chat')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'chat'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            Agentic AI Chatbots
          </button>
          <button
            type="button"
            onClick={() => setSubTab('nlp')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'nlp'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            NLP Text Intelligence
          </button>
          <button
            type="button"
            onClick={() => setSubTab('agent')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'agent'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            Autonomous Planner
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {activeTable
              ? `"${activeTable.name}" (${activeTable.rows.length.toLocaleString()} rows) · ${CONNECTED_AGENT_TOOLS.length} tools`
              : `${CONNECTED_AGENT_TOOLS.length} live agentic tools`}
          </p>
          {activeTable && activeTable.rows.length > 0 && (
            <button
              type="button"
              onClick={onRunFullAutopilot}
              disabled={autopilotRunning || chatLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              {autopilotRunning ? 'Running Full Autopilot...' : 'Run Full Autopilot'}
            </button>
          )}
        </div>
      </div>

      {/* Live Autonomous Autopilot Execution Report */}
      {lastAutopilotReport && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                Autonomous Execution Complete · {lastAutopilotReport.tableName}
              </h3>
              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                {lastAutopilotReport.modelsTrained.length} ML/DL model(s) trained · {lastAutopilotReport.rowsCleaned} cell/row cleanups · {lastAutopilotReport.totalDurationMs}ms total
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('ml-pipelines')}
                className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Inspect Trained Models
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('workflows')}
                className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap"
              >
                View Workflow Logs
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {lastAutopilotReport.steps.map((step) => (
              <div
                key={step.id}
                className="px-5 py-2.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center text-xs"
              >
                <div className="md:col-span-3 font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <span
                    className={`font-mono text-[11px] ${
                      step.status === 'completed'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : step.status === 'failed'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {step.status === 'completed' ? 'DONE' : step.status === 'failed' ? 'ERR' : 'SKIP'}
                  </span>
                  <span className="truncate">{step.stage}</span>
                </div>
                <div className="md:col-span-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {step.feature}
                </div>
                <div className="md:col-span-6 text-slate-600 dark:text-slate-300">
                  {step.detail}
                </div>
                <div className="md:col-span-1 text-right font-mono tabular-nums text-[11px] text-slate-400">
                  {step.durationMs}ms
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 1: Multi-Persona Agentic AI Chatbots with Tool Calling & Integrations */}
      {subTab === 'chat' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Configuration, Personas & Persistent Sessions Rail */}
          <div className="xl:col-span-4 space-y-4">
            {/* Specialized Agent Personas */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Specialized Agentic Bots
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  {AGENT_PERSONAS.length} personas
                </span>
              </div>
              <div className="space-y-2">
                {AGENT_PERSONAS.map((p) => {
                  const selected = activeChatSession.personaId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onUpdateChatSettings({ personaId: p.id })}
                      className={`w-full text-left p-3 rounded-lg border transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-600/5 dark:bg-blue-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {p.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {p.role}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AI Integrations & Reasoning Controls */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  AI Integrations & Guardrails
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCustomPrompt((v) => !v)}
                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  {showCustomPrompt ? 'Hide directive' : 'Custom directive'}
                </button>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <Globe className="w-3.5 h-3.5 text-slate-400" />
                    Google Search Grounding
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateChatSettings({ enableWebSearch: !activeChatSession.enableWebSearch })
                    }
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                      activeChatSession.enableWebSearch
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {activeChatSession.enableWebSearch ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <Zap className="w-3.5 h-3.5 text-slate-400" />
                    Workspace Actions
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateChatSettings({
                        autoExecuteActions: !activeChatSession.autoExecuteActions,
                      })
                    }
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                      activeChatSession.autoExecuteActions
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {activeChatSession.autoExecuteActions ? 'Auto-Execute' : 'Require Approval'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-700 dark:text-slate-300">Reasoning Depth</span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                    {(['low', 'medium', 'high'] as AgentThinkingDepth[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => onUpdateChatSettings({ thinkingDepth: lvl })}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded capitalize transition-colors ${
                          activeChatSession.thinkingDepth === lvl
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {lvl === 'low' ? 'Fast' : lvl === 'medium' ? 'Balanced' : 'Deep'}
                      </button>
                    ))}
                  </div>
                </div>

                {showCustomPrompt && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Custom System Instructions (Optional)
                    </label>
                    <textarea
                      rows={3}
                      value={activeChatSession.customPrompt ?? ''}
                      onChange={(e) => onUpdateChatSettings({ customPrompt: e.target.value })}
                      placeholder="e.g. Always present findings as executive bullet points with ROI estimates..."
                      className="w-full p-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              {/* Connected Tools Summary */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 inline-flex items-center gap-1.5 mb-1.5">
                  <Wrench className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                  Connected Server-Side Agent Tools ({CONNECTED_AGENT_TOOLS.length})
                </p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 leading-relaxed">
                  {CONNECTED_AGENT_TOOLS.join(' · ')}
                </p>
              </div>
            </div>

            {/* Persistent Chat Sessions */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Saved Conversations ({chatSessions.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onCreateChatSession(activeChatSession.personaId)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Chat
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                {chatSessions.map((sess) => {
                  const isActive = sess.id === activeChatSession.id;
                  return (
                    <div
                      key={sess.id}
                      onClick={() => onSelectChatSession(sess.id)}
                      className={`py-2 px-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-blue-50 dark:bg-blue-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {sess.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                          {sess.messages.length} msgs · {new Date(sess.updatedAt).toLocaleTimeString()}
                        </p>
                      </div>
                      {chatSessions.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteChatSession(sess.id);
                          }}
                          className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                          aria-label="Delete conversation"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Main Agentic Conversation Viewport */}
          <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col h-[680px]">
            {/* Chat Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {activePersona.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {activePersona.toolsHighlight}
                  {activeChatSession.enableWebSearch ? ' · Live Web Grounding Active' : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {activeChatSession.messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportTranscript}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export MD
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onCreateChatSession(activeChatSession.personaId)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Thread
                </button>
              </div>
            </div>

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {activeChatSession.messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center max-w-xl mx-auto text-center space-y-5">
                  <div>
                    <Bot className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto mb-2.5" />
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {activePersona.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                      {activePersona.summary} Every response runs through a multi-step Gemini function-calling loop with real tool traces and executable workspace actions.
                    </p>
                  </div>

                  <div className="w-full space-y-2 text-left">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      App-Suggested Autonomous Tasks
                    </p>
                    {suggestedTasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() =>
                          task.directAutopilot ? onRunFullAutopilot() : onSendAgentChat(task.prompt)
                        }
                        disabled={chatLoading || autopilotRunning}
                        className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500/60 bg-slate-50 dark:bg-slate-950/60 transition-colors space-y-0.5"
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {task.label}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {task.prompt}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                activeChatSession.messages.map((msg) => (
                  <AgentMessageCard
                    key={msg.id}
                    message={msg}
                    onApplyAction={onApplyAgentAction}
                  />
                ))
              )}

              {chatLoading && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-blue-600 dark:text-blue-400">
                  Executing multi-step agentic tool loop ({activeChatSession.thinkingDepth} reasoning
                  {activeChatSession.enableWebSearch ? ' + web grounding' : ''})...
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {chatError && (
              <div className="mx-5 mb-2 flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{chatError}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmitChat}
              className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask the agent to inspect data, run queries, create schemas, calculate unit economics, or deploy workflows..."
                className="flex-1 px-3.5 py-2.5 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Run Agent
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: NLP Text Intelligence */}
      {subTab === 'nlp' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleRunNlp}
            className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                NLP Extraction Pipeline
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sentiment scoring, Named Entity Recognition (NER), topic clustering, and intent detection.
              </p>
            </div>

            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setNlpSourceMode('column')}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                  nlpSourceMode === 'column'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                From Active Table Column
              </button>
              <button
                type="button"
                onClick={() => setNlpSourceMode('manual')}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                  nlpSourceMode === 'manual'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Paste Custom Text
              </button>
            </div>

            {nlpSourceMode === 'column' ? (
              textColumns.length > 0 && activeTable ? (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Text Column ({activeTable.name})
                  </label>
                  <select
                    value={effectiveTextCol}
                    onChange={(e) => setSelectedTextCol(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {textColumns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Analyzes up to the first 40 non-empty entries in this column.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No table with text columns is loaded. Switch to "Paste Custom Text" or import a table containing notes, feedback, or descriptions.
                </p>
              )
            ) : (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Enter Business Text (One Entry Per Line)
                </label>
                <textarea
                  rows={8}
                  value={manualTextInput}
                  onChange={(e) => setManualTextInput(e.target.value)}
                  placeholder="Paste customer reviews, executive notes, support tickets, or operational reports (one per line)..."
                  className="w-full p-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                />
              </div>
            )}

            {nlpError && (
              <div className="flex items-start gap-2 text-xs text-red-600 dark:text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{nlpError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={nlpLoading}
              className="w-full px-4 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {nlpLoading ? 'Running NLP Extraction...' : 'Run NLP Analysis'}
            </button>
          </form>

          <div className="xl:col-span-7 space-y-5">
            {!nlpResult ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  NLP Insights Will Appear Here
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto">
                  Run the pipeline on your own dataset column or custom business text to extract sentiment distribution, named entities, and topic clusters.
                </p>
              </div>
            ) : (
              <>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="p-5 border-b border-slate-200 dark:border-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Overall Sentiment:{' '}
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {nlpResult.overallSentiment}
                      </span>
                    </p>
                    <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 mt-2 leading-relaxed">
                      {nlpResult.executiveSummary}
                    </p>
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 text-center">
                    <div className="p-4">
                      <p className="text-xs text-slate-500">Positive</p>
                      <p className="text-xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                        {nlpResult.sentimentBreakdown.positive}
                      </p>
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-slate-500">Neutral</p>
                      <p className="text-xl font-semibold font-mono tabular-nums text-slate-700 dark:text-slate-300 mt-1">
                        {nlpResult.sentimentBreakdown.neutral}
                      </p>
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-slate-500">Negative</p>
                      <p className="text-xl font-semibold font-mono tabular-nums text-red-600 dark:text-red-400 mt-1">
                        {nlpResult.sentimentBreakdown.negative}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
                      Extracted Topics
                    </h4>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {nlpResult.topTopics.map((t, i) => (
                        <div key={i} className="py-2 text-xs flex items-center justify-between gap-2">
                          <span className="text-slate-800 dark:text-slate-200 font-medium">{t.topic}</span>
                          <span className="font-mono tabular-nums text-slate-500 shrink-0">
                            {t.mentions} mentions · {t.relevance}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
                      Named Entities (NER)
                    </h4>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {nlpResult.namedEntities.map((ent, i) => (
                        <div key={i} className="py-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">{ent.entity}</span>
                            <span className="font-mono text-slate-500">{ent.category}</span>
                          </div>
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5">{ent.context}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {nlpResult.recordScores.length > 0 && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Per-Record Intent & Key Phrases
                      </h4>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                            <th className="px-4 py-2 font-medium">#</th>
                            <th className="px-4 py-2 font-medium">Sentiment</th>
                            <th className="px-4 py-2 font-medium">Intent</th>
                            <th className="px-4 py-2 font-medium">Key Phrase</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {nlpResult.recordScores.map((r) => (
                            <tr key={r.index}>
                              <td className="px-4 py-2 font-mono tabular-nums text-slate-400">{r.index}</td>
                              <td className="px-4 py-2 font-medium text-slate-800 dark:text-slate-200">{r.sentiment}</td>
                              <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{r.intent}</td>
                              <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{r.keyPhrase}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Autonomous Agentic AI Planner */}
      {subTab === 'agent' && (
        <div className="space-y-6">
          <form
            onSubmit={handleRunAgent}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Multi-Step Agentic AI Orchestrator
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Define a high-level business goal. The agent audits your live schema telemetry, statistical correlations, and trained ML models to produce a step-by-step execution plan and deployable workflow.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={agentObjective}
                onChange={(e) => setAgentObjective(e.target.value)}
                placeholder="e.g. Audit data quality, identify key drivers of variance, and propose an automated monitoring workflow"
                className="flex-1 px-3.5 py-2.5 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              />
              <button
                type="submit"
                disabled={agentLoading || !agentObjective.trim()}
                className="px-5 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {agentLoading ? 'Executing Agent Loop...' : 'Run Agentic Analysis'}
              </button>
            </div>
            {agentError && (
              <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{agentError}</span>
              </div>
            )}
          </form>

          {agentResult && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-3xl">
                    <p className="text-xs font-mono text-slate-400">
                      Executive Synthesis · {new Date(agentResult.executedAt).toLocaleTimeString()}
                    </p>
                    <p className="text-sm text-slate-800 dark:text-slate-200 mt-2 leading-relaxed">
                      {agentResult.executiveBrief}
                    </p>
                  </div>
                  {activeTable && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {activeTable.rows.length > 0 && (
                        <button
                          type="button"
                          onClick={onRunFullAutopilot}
                          disabled={autopilotRunning}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                        >
                          <Play className="w-3.5 h-3.5" />
                          {autopilotRunning ? 'Executing All Tasks...' : 'Execute All Tasks Automatically'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleDeploySuggestedWorkflow}
                        disabled={deployedAgentWorkflow}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:bg-emerald-600 rounded-lg whitespace-nowrap shrink-0"
                      >
                        {deployedAgentWorkflow ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Workflow Deployed
                          </>
                        ) : (
                          <>
                            <PlusCircle className="w-3.5 h-3.5" />
                            Deploy Suggested Workflow
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {/* Agent Reasoning Chain */}
                <div className="border-t border-slate-200 dark:border-slate-800 pt-5">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    Agent Execution Trace
                  </h4>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {agentResult.steps.map((step, idx) => (
                      <div key={idx} className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
                        <div className="md:col-span-3">
                          <span className="font-mono text-slate-400 mr-2">0{idx + 1}.</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{step.phase}</span>
                          <p className="font-mono text-[11px] text-blue-600 dark:text-blue-400 mt-0.5">
                            {step.toolUsed}
                          </p>
                        </div>
                        <div className="md:col-span-5 text-slate-600 dark:text-slate-300 leading-relaxed">
                          {step.observation}
                        </div>
                        <div className="md:col-span-4 text-slate-800 dark:text-slate-200 font-medium leading-relaxed">
                          {step.outcome}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actionable Recommendations */}
                <div className="border-t border-slate-200 dark:border-slate-800 pt-5">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    Prioritized Business Actions
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {agentResult.recommendations.map((rec, i) => (
                      <div
                        key={i}
                        className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{rec.title}</span>
                          <span className="font-mono text-blue-600 dark:text-blue-400 shrink-0">{rec.priority}</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{rec.rationale}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                          Expected outcome: {rec.expectedImpact}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
