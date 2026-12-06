import type {
  AgentBotPersonaId,
  AgentThinkingDepth,
  BusinessIntegration,
  ChatSession,
  TrainedMLModel,
  UserBusinessProfile,
  UserTable,
  WorkflowRule,
} from '../types/data';
import { generateId } from './analytics';

export interface AgentPersonaDefinition {
  id: AgentBotPersonaId;
  name: string;
  role: string;
  summary: string;
  toolsHighlight: string;
  starterPrompts: string[];
}

export const AGENT_PERSONAS: AgentPersonaDefinition[] = [
  {
    id: 'data-scientist',
    name: 'Data Science & ML Agent',
    role: 'Statistical Analysis · Queries · Anomaly Audits',
    summary:
      'Inspects your live tables, runs deterministic aggregations, diagnoses statistical outliers, and builds empty analytical schemas.',
    toolsHighlight: 'Full Autopilot · Automatic Regression & MLP · Auto-Clean · Workflow Deploy',
    starterPrompts: [
      'Run full autopilot on my active table: clean data, train automatic OLS regression + MLP deep learning, and deploy & run a monitoring workflow',
      'Run automatic Multiple Linear Regression (OLS) on my active table and explain the key numeric drivers',
      'Create an empty Data Science experiment tracking table and deploy an automated on-ingest hygiene workflow',
    ],
  },
  {
    id: 'commerce-strategist',
    name: 'Commerce & Revenue Agent',
    role: 'Retail Operations · Unit Economics · Segmentation',
    summary:
      'Designs e-commerce order schemas, queries revenue columns, and computes exact Gross Margin, CAC contribution, and break-even ROAS.',
    toolsHighlight: 'Unit Economics Math · Commerce Blueprints · Live Web Grounding · Table Queries',
    starterPrompts: [
      'Calculate unit economics for $92 AOV, $29 COGS, $18 CAC, 6% return rate, and 3,500 monthly orders',
      'Create an empty Commerce Orders & Customer Retention table blueprint ready for CSV upload',
      'Inspect my active dataset and query the highest-value records or segment totals',
    ],
  },
  {
    id: 'ai-architect',
    name: 'AI Engineering Architect',
    role: 'LLM Systems · Deep Learning · Token Sizing',
    summary:
      'Architects LLM evaluation schemas, calculates exact monthly token spend and peak throughput, and audits neural network pipelines.',
    toolsHighlight: 'LLM Capacity Estimator · Eval Blueprints · Web Research · ML Audit',
    starterPrompts: [
      'Estimate LLM monthly cost and peak tokens/sec for 45,000 daily requests, 1,200 input tokens, 350 output tokens at $0.80 per 1M tokens',
      'Create an empty AI Model Evaluation & Latency Telemetry table for tracking prompts and eval scores',
      'Audit my trained ML models and recommend next deep learning architecture improvements',
    ],
  },
  {
    id: 'ops-copilot',
    name: 'Workflow & Ops Copilot',
    role: 'Automation Rules · Data Hygiene · Webhooks',
    summary:
      'Builds event-driven deduplication and imputation workflows, executes rules on demand, and dispatches verified HTTPS webhook alerts.',
    toolsHighlight: 'Workflow Deployment · Instant Rule Execution · Verified HTTPS Webhooks',
    starterPrompts: [
      'Create an automated data hygiene workflow that deduplicates rows and imputes missing numeric means on ingest',
      'Inspect all configured workflows and run the primary monitoring rule on my active table',
      'Create an empty Finance & Risk Audit Ledger table and open the Database Manager',
    ],
  },
];

export function getPersonaById(id: AgentBotPersonaId): AgentPersonaDefinition {
  return AGENT_PERSONAS.find((p) => p.id === id) ?? AGENT_PERSONAS[0];
}

export function createDefaultChatSession(personaId: AgentBotPersonaId = 'data-scientist'): ChatSession {
  const persona = getPersonaById(personaId);
  const now = new Date().toISOString();
  return {
    id: generateId('chat'),
    title: `${persona.name} Session`,
    personaId,
    messages: [],
    enableWebSearch: false,
    thinkingDepth: 'medium' as AgentThinkingDepth,
    autoExecuteActions: true,
    customPrompt: '',
    createdAt: now,
    updatedAt: now,
  };
}

export function buildWorkspaceSnapshotForAgent(
  tables: UserTable[],
  activeTable: UserTable | null,
  models: TrainedMLModel[],
  workflows: WorkflowRule[],
  activeProfile?: UserBusinessProfile | null,
  businessIntegrations: BusinessIntegration[] = [],
  realTimeSummary?: {
    streamConnected: boolean;
    totalStreamBatches: number;
    totalStreamRecords: number;
    championModelName: string | null;
    latestDriftScore: number | null;
  }
) {
  return {
    userProfile: activeProfile
      ? {
          id: activeProfile.id,
          fullName: activeProfile.fullName,
          roleTitle: activeProfile.roleTitle,
          organization: activeProfile.organization,
          industry: activeProfile.industry,
          companySize: activeProfile.companySize,
          location: activeProfile.location,
          bio: activeProfile.bio,
          linkedTableIds: activeProfile.linkedTableIds,
          customInputs: activeProfile.customInputs.slice(0, 20),
          objectives: activeProfile.objectives.slice(0, 15),
        }
      : null,
    businessIntegrations: businessIntegrations.slice(0, 20).map((b) => ({
      id: b.id,
      name: b.name,
      provider: b.provider,
      direction: b.direction,
      linkedTableId: b.linkedTableId ?? null,
      eventTrigger: b.eventTrigger,
      enabled: b.enabled,
      deliveryCount: b.deliveryCount,
    })),
    bigDataRealtime: realTimeSummary ?? null,
    tables: tables.slice(0, 25).map((t) => ({
      id: t.id,
      name: t.name,
      rowCount: t.rows.length,
      columns: t.columns.slice(0, 25).map((c) => ({ name: c.name, type: c.type })),
    })),
    activeTable: activeTable
      ? {
          id: activeTable.id,
          name: activeTable.name,
          columns: activeTable.columns.slice(0, 25).map((c) => ({ name: c.name, type: c.type })),
        }
      : null,
    activeTableRows: activeTable ? activeTable.rows.slice(0, 400) : [],
    models: models.slice(0, 15).map((m) => ({
      id: m.id,
      name: m.name,
      tableName: m.tableName,
      algorithm: m.algorithm,
      metrics: m.metrics,
      features: m.features,
      target: m.target,
    })),
    workflows: workflows.slice(0, 25).map((w) => ({
      id: w.id,
      name: w.name,
      tableId: w.tableId,
      enabled: w.enabled,
      trigger: w.trigger,
      actions: w.actions,
      runCount: w.runCount,
    })),
  };
}
