export type ColumnType = 'number' | 'string' | 'date' | 'boolean' | 'category';

export type CellValue = string | number | boolean | null;

export interface ColumnSchema {
  name: string;
  type: ColumnType;
  required?: boolean;
}

export interface DataRecord {
  _id: string;
  [key: string]: CellValue;
}

export interface UserTable {
  id: string;
  name: string;
  description: string;
  source: 'manual' | 'csv' | 'json' | 'api';
  columns: ColumnSchema[];
  rows: DataRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface ColumnProfile {
  name: string;
  type: ColumnType;
  nonNullCount: number;
  nullCount: number;
  nullRate: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  stdDev?: number;
  sum?: number;
  topValues: { value: string; count: number }[];
}

export interface TableAnalyticsSummary {
  tableId: string;
  tableName: string;
  rowCount: number;
  columnCount: number;
  completeness: number;
  numericColumns: string[];
  categoricalColumns: string[];
  dateColumns: string[];
  textColumns: string[];
  profiles: ColumnProfile[];
  correlations: { colA: string; colB: string; r: number }[];
  anomalies: {
    rowIndex: number;
    rowId: string;
    column: string;
    value: number;
    zScore: number;
  }[];
}

export type MLAlgorithm =
  | 'linear_regression'
  | 'gradient_boosted_trees'
  | 'neural_network_mlp'
  | 'kmeans_clustering'
  | 'anomaly_isolation';

export interface TrainedMLModel {
  id: string;
  name: string;
  tableId: string;
  tableName: string;
  algorithm: MLAlgorithm;
  features: string[];
  target?: string;
  trainedAt: string;
  sampleCount: number;
  trainCount: number;
  testCount: number;
  metrics: {
    r2?: number;
    rmse?: number;
    mae?: number;
    accuracy?: number;
    finalLoss?: number;
    inertia?: number;
    silhouette?: number;
    anomalyCount?: number;
    anomalyRate?: number;
  };
  lossHistory?: { epoch: number; trainLoss: number; valLoss: number }[];
  featureWeights?: { feature: string; weight: number }[];
  predictionsPreview?: { index: number; actual: number; predicted: number }[];
  clusterPoints?: { x: number; y: number; cluster: number; label?: string }[];
  clusterSummary?: { cluster: number; count: number; centroid: Record<string, number> }[];
  anomalyRecords?: { rowId: string; score: number; record: Record<string, CellValue> }[];
  // Serialized weights for real-time user inference
  inferenceArtifact?: {
    type: 'linear' | 'mlp' | 'kmeans' | 'gbdt';
    means: number[];
    stds: number[];
    targetMean?: number;
    targetStd?: number;
    isBinaryClassification?: boolean;
    linearWeights?: number[];
    linearBias?: number;
    mlpLayers?: { weights: number[][]; biases: number[] }[];
    centroids?: number[][];
    gbdtBase?: number;
    gbdtLearningRate?: number;
    gbdtStumps?: {
      featureIndex: number;
      threshold: number;
      leftValue: number;
      rightValue: number;
    }[];
  };
  aiAdvice?: string;
}

export type WorkflowTrigger = 'manual' | 'on_ingest' | 'threshold_breach' | 'anomaly_detected';
export type WorkflowActionType =
  | 'clean_deduplicate'
  | 'impute_missing_means'
  | 'run_anomaly_scan'
  | 'generate_ai_brief'
  | 'outbound_webhook';

export interface WorkflowRule {
  id: string;
  name: string;
  description: string;
  tableId: string;
  enabled: boolean;
  trigger: WorkflowTrigger;
  conditionColumn?: string;
  conditionOperator?: 'gt' | 'lt' | 'eq';
  conditionValue?: number;
  actions: WorkflowActionType[];
  webhookUrl?: string;
  createdAt: string;
  lastRunAt?: string;
  runCount: number;
}

export interface WorkflowExecutionLog {
  id: string;
  workflowId: string;
  workflowName: string;
  tableName: string;
  triggeredBy: string;
  startedAt: string;
  durationMs: number;
  status: 'completed' | 'warning' | 'failed';
  rowsAffected: number;
  stepResults: { action: string; detail: string; ok: boolean }[];
  aiOutput?: string;
}

export type AgentBotPersonaId =
  | 'data-scientist'
  | 'commerce-strategist'
  | 'ai-architect'
  | 'ops-copilot';

export type AgentThinkingDepth = 'low' | 'medium' | 'high';

export interface AgentToolTraceItem {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  resultSummary: string;
  status: 'ok' | 'error';
  durationMs: number;
}

export interface AgentGroundingSource {
  title: string;
  uri: string;
}

export interface AgentClientAction {
  id: string;
  type:
    | 'create_table'
    | 'deploy_workflow'
    | 'run_workflow'
    | 'navigate'
    | 'train_ml_pipeline'
    | 'clean_table_data'
    | 'run_full_autopilot'
    | 'run_automl_benchmark';
  label: string;
  summary: string;
  applied?: boolean;
  resultDetail?: string;
  payload: Record<string, unknown>;
}

export interface AutopilotStepLog {
  id: string;
  stage: string;
  feature: string;
  status: 'completed' | 'skipped' | 'failed';
  detail: string;
  durationMs: number;
}

export interface AutopilotRunReport {
  id: string;
  tableName: string;
  startedAt: string;
  totalDurationMs: number;
  rowsCleaned: number;
  modelsTrained: string[];
  workflowDeployed?: string;
  steps: AutopilotStepLog[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  toolTrace?: AgentToolTraceItem[];
  groundingSources?: AgentGroundingSource[];
  actions?: AgentClientAction[];
  rounds?: number;
  model?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  personaId: AgentBotPersonaId;
  messages: ChatMessage[];
  enableWebSearch: boolean;
  thinkingDepth: AgentThinkingDepth;
  autoExecuteActions: boolean;
  customPrompt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NlpAnalysisResult {
  executiveSummary: string;
  overallSentiment: string;
  sentimentBreakdown: { positive: number; neutral: number; negative: number };
  topTopics: { topic: string; mentions: number; relevance: string }[];
  namedEntities: { entity: string; category: string; context: string }[];
  recordScores: { index: number; sentiment: string; intent: string; keyPhrase: string }[];
}

export interface AgentRunResult {
  objective: string;
  executedAt: string;
  executiveBrief: string;
  steps: { phase: string; toolUsed: string; observation: string; outcome: string }[];
  recommendations: {
    priority: string;
    title: string;
    rationale: string;
    expectedImpact: string;
  }[];
  suggestedWorkflow: {
    name: string;
    triggerType: string;
    actionSummary: string;
  };
}

export interface IngestEventLog {
  id: string;
  tableId: string;
  tableName: string;
  source: string;
  recordCount: number;
  receivedAt: string;
}

export interface CandidateProfile {
  fullName: string;
  roleTitle: string;
  email: string;
  githubUrl: string;
  linkedinUrl: string;
  summary: string;
}

export interface UserCustomInput {
  id: string;
  label: string;
  value: string;
  unit?: string;
  category: 'financial' | 'operational' | 'technical' | 'marketing' | 'general';
}

export interface UserBusinessObjective {
  id: string;
  title: string;
  targetMetric: string;
  targetValue: string;
  linkedTableId?: string;
  status: 'active' | 'achieved' | 'paused';
}

export type BusinessIntegrationProvider =
  | 'google_cloud'
  | 'microsoft_azure'
  | 'oracle_cloud'
  | 'jpmorgan'
  | 'blackrock'
  | 'accenture'
  | 'cognizant'
  | 'infosys'
  | 'capgemini'
  | 'aws'
  | 'sap'
  | 'snowflake'
  | 'slack'
  | 'shopify'
  | 'stripe'
  | 'salesforce'
  | 'hubspot'
  | 'zapier'
  | 'notion'
  | 'jira'
  | 'custom_webhook'
  | 'rest_ingest';

export type BusinessIntegrationDirection = 'outbound_webhook' | 'inbound_api' | 'bidirectional';

export interface BusinessIntegration {
  id: string;
  profileId: string;
  name: string;
  provider: BusinessIntegrationProvider;
  direction: BusinessIntegrationDirection;
  endpointUrl: string;
  linkedTableId?: string;
  eventTrigger: 'manual' | 'on_ingest' | 'anomaly_detected' | 'workflow_complete';
  enabled: boolean;
  customHeaders: { key: string; value: string }[];
  notes: string;
  lastTestedAt?: string;
  lastStatusCode?: number;
  lastDeliveryOk?: boolean;
  deliveryCount: number;
  createdAt: string;
}

export interface UserBusinessProfile {
  id: string;
  fullName: string;
  roleTitle: string;
  email: string;
  phone: string;
  location: string;
  organization: string;
  industry: string;
  companySize: string;
  websiteUrl: string;
  githubUrl: string;
  linkedinUrl: string;
  bio: string;
  linkedTableIds: string[];
  customInputs: UserCustomInput[];
  objectives: UserBusinessObjective[];
  createdAt: string;
  updatedAt: string;
}

export interface BigDataPartitionMetric {
  partitionId: number;
  label: string;
  rowCount: number;
  estimatedBytes: number;
  nullCells: number;
  sharePct: number;
}

export interface BigDataTableProfile {
  tableId: string;
  tableName: string;
  totalRows: number;
  totalColumns: number;
  totalCells: number;
  estimatedBytes: number;
  avgRowBytes: number;
  partitionKey: string;
  partitionCount: number;
  skewRatio: number;
  partitions: BigDataPartitionMetric[];
  columnCompressionEstimate: {
    column: string;
    type: ColumnType;
    cardinality: number;
    cardinalityRatio: number;
    recommendedEncoding: 'Dictionary' | 'Delta / Bit-Pack' | 'Run-Length' | 'Plain UTF-8';
  }[];
}

export interface RealTimeScoreEvent {
  id: string;
  timestamp: string;
  tableId: string;
  tableName: string;
  source: string;
  recordCount: number;
  modelName?: string;
  predictionSummary?: string;
  anomalyCount: number;
  driftScore: number;
  autoDispatchedIntegrations: string[];
  latencyMs: number;
}

export interface AutoMLBenchmarkEntry {
  model: TrainedMLModel;
  trainMs: number;
  primaryScoreLabel: string;
  primaryScoreValue: number;
}

export type DashboardTemplateId =
  | 'executive_kpi'
  | 'financial_risk'
  | 'cloud_enterprise_ops'
  | 'commerce_growth'
  | 'consulting_delivery'
  | 'statistical_explorer';

export type DashboardChartType = 'bar' | 'line' | 'area' | 'composed' | 'scatter' | 'pie';
export type DashboardAggregation = 'sum' | 'avg' | 'count' | 'max' | 'min';
export type DashboardPaletteId = 'blue' | 'emerald' | 'slate' | 'amber';

export interface SavedDashboardConfig {
  id: string;
  name: string;
  description: string;
  templateId: DashboardTemplateId;
  tableId?: string;
  groupByColumn?: string;
  primaryMetric?: string;
  secondaryMetric?: string;
  aggregation: DashboardAggregation;
  chartType: DashboardChartType;
  palette: DashboardPaletteId;
  topN: number;
  searchQuery: string;
  filterColumn?: string;
  filterValue?: string;
  numericFilterColumn?: string;
  numericMin?: string;
  numericMax?: string;
  excludeAnomalies: boolean;
  showGridlines: boolean;
  showDataTable: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ActiveSection =
  | 'overview'
  | 'analysis'
  | 'deep-lab'
  | 'workspace'
  | 'profile'
  | 'big-data'
  | 'industries'
  | 'database'
  | 'ml-pipelines'
  | 'ai-studio'
  | 'workflows'
  | 'integrations';
