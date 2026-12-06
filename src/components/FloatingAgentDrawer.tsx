import React, { useEffect, useRef, useState } from 'react';
import { X, Send, Bot, Globe, Zap, AlertCircle, Maximize2, RotateCcw, Play } from 'lucide-react';
import type {
  ActiveSection,
  AgentBotPersonaId,
  AgentClientAction,
  ChatSession,
} from '../types/data';
import { AGENT_PERSONAS, getPersonaById } from '../lib/agentPersonas';
import type { SuggestedAutopilotTask } from '../lib/autopilotEngine';
import { AgentMessageCard } from './AgentMessageCard';

interface FloatingAgentDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  session: ChatSession;
  loading: boolean;
  autopilotRunning: boolean;
  error: string | null;
  activeTableName: string | null;
  canRunAutopilot: boolean;
  suggestedTasks: SuggestedAutopilotTask[];
  onSendMessage: (text: string) => void;
  onRunFullAutopilot: () => void;
  onChangePersona: (personaId: AgentBotPersonaId) => void;
  onToggleWebSearch: () => void;
  onToggleAutoExecute: () => void;
  onApplyAction: (messageId: string, action: AgentClientAction) => void;
  onNewSession: (personaId?: AgentBotPersonaId) => void;
  onOpenFullStudio: () => void;
  onNavigate?: (section: ActiveSection) => void;
}

export const FloatingAgentDrawer: React.FC<FloatingAgentDrawerProps> = ({
  isOpen,
  onClose,
  session,
  loading,
  autopilotRunning,
  error,
  activeTableName,
  canRunAutopilot,
  suggestedTasks,
  onSendMessage,
  onRunFullAutopilot,
  onChangePersona,
  onToggleWebSearch,
  onToggleAutoExecute,
  onApplyAction,
  onNewSession,
  onOpenFullStudio,
}) => {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const persona = getPersonaById(session.personaId);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [session.messages.length, loading, autopilotRunning, isOpen]);

  if (!isOpen) return null;

  const busy = loading || autopilotRunning;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    setInput('');
    onSendMessage(trimmed);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Agentic AI Copilot">
      <div className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                Agentic AI Copilot
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 font-mono">
              {activeTableName ? `Table: ${activeTableName}` : 'Workspace-wide agent mode'}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onNewSession(session.personaId)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="New conversation"
              aria-label="New conversation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullStudio();
              }}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Expand to full Agentic Studio"
              aria-label="Expand to full Agentic Studio"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close copilot"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Persona, Autopilot & Integration Bar */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 space-y-2">
          <div className="flex items-center gap-2">
            <select
              value={session.personaId}
              onChange={(e) => onChangePersona(e.target.value as AgentBotPersonaId)}
              aria-label="Select AI Agent Persona"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
            >
              {AGENT_PERSONAS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {canRunAutopilot && (
              <button
                type="button"
                onClick={onRunFullAutopilot}
                disabled={busy}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3 h-3" />
                Autopilot
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <button
              type="button"
              onClick={onToggleWebSearch}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap ${
                session.enableWebSearch
                  ? 'border-blue-500/50 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Globe className="w-3 h-3" />
              Web Search: {session.enableWebSearch ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={onToggleAutoExecute}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap ${
                session.autoExecuteActions
                  ? 'border-emerald-500/50 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Zap className="w-3 h-3" />
              Auto-Act: {session.autoExecuteActions ? 'On' : 'Approve'}
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {session.messages.length === 0 ? (
            <div className="py-5 space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {persona.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {persona.summary}
                </p>
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  App-Suggested Autonomous Tasks
                </p>
                {suggestedTasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() =>
                      task.directAutopilot ? onRunFullAutopilot() : onSendMessage(task.prompt)
                    }
                    disabled={busy}
                    className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500/60 bg-slate-50 dark:bg-slate-950/60 transition-colors space-y-0.5"
                  >
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {task.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                      {task.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            session.messages.map((msg) => (
              <AgentMessageCard
                key={msg.id}
                message={msg}
                onApplyAction={onApplyAction}
                compact
              />
            ))
          )}

          {busy && (
            <div className="text-xs font-mono text-blue-600 dark:text-blue-400">
              {autopilotRunning
                ? 'Running Full Autopilot: hygiene, automatic regression, deep learning & workflow...'
                : 'Executing agentic reasoning & tool calls...'}
            </div>
          )}
          <div ref={endRef} />
        </div>

        {error && (
          <div className="mx-4 mb-2 flex items-start gap-2 text-xs text-red-600 dark:text-red-400">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask the agent to run automatic regression, clean data, or automate workflows..."
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="inline-flex items-center justify-center p-2 text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors shrink-0"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </div>
  );
};
