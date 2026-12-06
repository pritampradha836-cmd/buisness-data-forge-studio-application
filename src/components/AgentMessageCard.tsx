import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Wrench,
  CheckCircle2,
  AlertCircle,
  Globe,
  Play,
  ExternalLink,
} from 'lucide-react';
import type { AgentClientAction, ChatMessage } from '../types/data';

interface AgentMessageCardProps {
  message: ChatMessage;
  onApplyAction?: (messageId: string, action: AgentClientAction) => void;
  compact?: boolean;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const AgentMessageCard: React.FC<AgentMessageCardProps> = ({
  message,
  onApplyAction,
  compact = false,
}) => {
  const [traceExpanded, setTraceExpanded] = useState(false);

  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div
          className={`${
            compact ? 'max-w-[90%] px-3.5 py-2.5 text-xs' : 'max-w-[82%] px-4 py-3 text-xs sm:text-sm'
          } rounded-xl bg-blue-600 text-white leading-relaxed whitespace-pre-wrap`}
        >
          {message.content}
          <p className="text-[10px] font-mono tabular-nums text-blue-200 mt-1.5">
            {new Date(message.timestamp).toLocaleTimeString()}
          </p>
        </div>
      </div>
    );
  }

  const hasTools = Array.isArray(message.toolTrace) && message.toolTrace.length > 0;
  const hasActions = Array.isArray(message.actions) && message.actions.length > 0;
  const safeSources = (message.groundingSources ?? []).filter((s) => isSafeHttpUrl(s.uri));

  return (
    <div className="flex justify-start">
      <div
        className={`${
          compact ? 'max-w-[94%]' : 'max-w-[88%]'
        } w-full sm:w-auto rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 overflow-hidden`}
      >
        {/* Collapsible Agentic Tool Trace Header */}
        {hasTools && (
          <div className="border-b border-slate-200 dark:border-slate-700/70 bg-white/70 dark:bg-slate-900/60">
            <button
              type="button"
              onClick={() => setTraceExpanded((v) => !v)}
              className="w-full px-3.5 py-2 flex items-center justify-between gap-3 text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 font-medium truncate">
                <Wrench className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                Agentic Tool Trace · {message.toolTrace!.length} call
                {message.toolTrace!.length === 1 ? '' : 's'}
                {message.rounds ? ` · ${message.rounds} round${message.rounds === 1 ? '' : 's'}` : ''}
              </span>
              {traceExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              )}
            </button>

            {traceExpanded && (
              <div className="px-3.5 pb-3 pt-1 divide-y divide-slate-200/70 dark:divide-slate-800">
                {message.toolTrace!.map((item) => (
                  <div key={item.id} className="py-2 text-[11px] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                        {item.status === 'ok' ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3 h-3 text-red-600 dark:text-red-400 shrink-0" />
                        )}
                        {item.toolName}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400 shrink-0">
                        {item.durationMs}ms
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed pl-4">
                      {item.resultSummary}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Main Synthesized Answer */}
        <div
          className={`${
            compact ? 'px-3.5 py-2.5 text-xs' : 'px-4 py-3 text-xs sm:text-sm'
          } text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap`}
        >
          {message.content}
        </div>

        {/* Executable Agentic Workspace Actions */}
        {hasActions && (
          <div className="px-3.5 pb-3 space-y-2">
            {message.actions!.map((act) => (
              <div
                key={act.id}
                className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {act.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {act.summary}
                    </p>
                  </div>
                  {act.applied ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Executed Automatically
                    </span>
                  ) : (
                    onApplyAction && (
                      <button
                        type="button"
                        onClick={() => onApplyAction(message.id, act)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3 h-3" />
                        Approve & Run
                      </button>
                    )
                  )}
                </div>
                {act.resultDetail && (
                  <p className="text-[11px] font-mono text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/80 px-2.5 py-1.5 rounded border border-slate-100 dark:border-slate-800">
                    {act.resultDetail}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Verified Google Search Grounding Sources */}
        {safeSources.length > 0 && (
          <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-700/70 bg-white/60 dark:bg-slate-900/50 space-y-1.5">
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              <Globe className="w-3 h-3 text-blue-600 dark:text-blue-400" />
              Verified Web Grounding Sources
            </p>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {safeSources.map((src) => (
                <a
                  key={src.uri}
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline max-w-[240px] truncate"
                >
                  <span className="truncate">{src.title}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Metadata Footer */}
        <div className="px-3.5 pb-2 pt-0.5 flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-slate-400">
          <span>{new Date(message.timestamp).toLocaleTimeString()}</span>
          {message.model && <span>{message.model}</span>}
        </div>
      </div>
    </div>
  );
};
