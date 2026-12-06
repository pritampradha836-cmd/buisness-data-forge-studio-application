import type {
  BusinessIntegration,
  BusinessIntegrationDirection,
  BusinessIntegrationProvider,
  ColumnSchema,
  DashboardAggregation,
  DashboardChartType,
  DashboardPaletteId,
  DashboardTemplateId,
} from '../types/data';

export interface DashboardTemplateDefinition {
  id: DashboardTemplateId;
  name: string;
  category: string;
  industries: string;
  summary: string;
  layoutSpec: string[];
  defaultChartType: DashboardChartType;
  defaultAggregation: DashboardAggregation;
  defaultPalette: DashboardPaletteId;
  secondaryChartKind: 'distribution' | 'scatter' | 'pie' | 'trend' | 'anomaly';
  starterTableName: string;
  starterColumns: ColumnSchema[];
}

export const DASHBOARD_TEMPLATES: DashboardTemplateDefinition[] = [
  {
    id: 'executive_kpi',
    name: 'Executive KPI & Trend Suite',
    category: 'Leadership & Board Reporting',
    industries: 'Google · Microsoft · Enterprise SaaS',
    summary:
      '4-metric headline strip paired with a primary grouped performance chart, a trend trajectory panel, and a ranked dimension scorecard.',
    layoutSpec: [
      '4-Column Executive KPI Strip',
      '8-Col Primary Metric Comparison + 4-Col Share Breakdown',
      'Full-Width Ranked Dimension Summary & Filtered Ledger',
    ],
    defaultChartType: 'area',
    defaultAggregation: 'sum',
    defaultPalette: 'blue',
    secondaryChartKind: 'pie',
    starterTableName: 'Executive Performance Ledger',
    starterColumns: [
      { name: 'period', type: 'date', required: true },
      { name: 'business_unit', type: 'category', required: true },
      { name: 'region', type: 'category' },
      { name: 'revenue', type: 'number', required: true },
      { name: 'operating_cost', type: 'number' },
      { name: 'active_accounts', type: 'number' },
    ],
  },
  {
    id: 'financial_risk',
    name: 'Financial & Institutional Risk Desk',
    category: 'Capital Markets & Treasury',
    industries: 'JPMorgan Chase · BlackRock · Banking',
    summary:
      'Institutional exposure monitoring with portfolio metric KPIs, distribution histogram, multi-factor scatter correlation, and Z-score outlier audit.',
    layoutSpec: [
      'Exposure, Volatility & Outlier KPI Strip',
      '6-Col Value Concentration Bar + 6-Col Risk Factor Scatter',
      'High-Severity Z-Score Anomaly & Compliance Audit Table',
    ],
    defaultChartType: 'bar',
    defaultAggregation: 'sum',
    defaultPalette: 'emerald',
    secondaryChartKind: 'scatter',
    starterTableName: 'Institutional Risk & Portfolio Exposure',
    starterColumns: [
      { name: 'trade_date', type: 'date', required: true },
      { name: 'asset_class', type: 'category', required: true },
      { name: 'desk', type: 'category' },
      { name: 'notional_value', type: 'number', required: true },
      { name: 'var_95', type: 'number' },
      { name: 'sharpe_ratio', type: 'number' },
      { name: 'drawdown_pct', type: 'number' },
    ],
  },
  {
    id: 'cloud_enterprise_ops',
    name: 'Cloud & Enterprise IT Operations',
    category: 'Infrastructure & Telemetry',
    industries: 'Google Cloud · Microsoft Azure · Oracle Cloud',
    summary:
      'Dual-axis composed telemetry dashboard combining workload throughput bars with latency/cost trend lines and service share breakdown.',
    layoutSpec: [
      'Throughput, Latency & Completeness KPI Strip',
      '7-Col Composed Dual-Metric Chart + 5-Col Service Share Donut',
      'Real-Time SLA & Threshold Variance Grid',
    ],
    defaultChartType: 'composed',
    defaultAggregation: 'avg',
    defaultPalette: 'slate',
    secondaryChartKind: 'pie',
    starterTableName: 'Cloud Infrastructure & SLA Telemetry',
    starterColumns: [
      { name: 'timestamp', type: 'date', required: true },
      { name: 'cloud_service', type: 'category', required: true },
      { name: 'cluster_region', type: 'category' },
      { name: 'requests_per_min', type: 'number', required: true },
      { name: 'p95_latency_ms', type: 'number' },
      { name: 'compute_cost_usd', type: 'number' },
      { name: 'error_rate_pct', type: 'number' },
    ],
  },
  {
    id: 'commerce_growth',
    name: 'Commerce & Revenue Growth Board',
    category: 'Retail & Digital Commerce',
    industries: 'Omnichannel Retail · Enterprise ERP',
    summary:
      'Channel and category revenue tracking with primary bar breakdown, cumulative trajectory line, and top-performing segment analysis.',
    layoutSpec: [
      'Gross Volume, Average Value & Segment KPI Strip',
      '7-Col Channel Performance Bar + 5-Col Trend Trajectory',
      'Top Segments & Order Quality Inspection Table',
    ],
    defaultChartType: 'bar',
    defaultAggregation: 'sum',
    defaultPalette: 'amber',
    secondaryChartKind: 'trend',
    starterTableName: 'Commerce Revenue & Channel Analytics',
    starterColumns: [
      { name: 'order_date', type: 'date', required: true },
      { name: 'channel', type: 'category', required: true },
      { name: 'product_category', type: 'category' },
      { name: 'order_value', type: 'number', required: true },
      { name: 'unit_cost', type: 'number' },
      { name: 'units_sold', type: 'number' },
    ],
  },
  {
    id: 'consulting_delivery',
    name: 'Consulting & Global Delivery Hub',
    category: 'Systems Integration & Practice Ops',
    industries: 'Accenture · Cognizant · Infosys · Capgemini',
    summary:
      'Multi-client program delivery workbench measuring billable utilization, sprint velocity, margin efficiency scatter, and engagement milestones.',
    layoutSpec: [
      'Practice Volume, Utilization & Margin KPI Strip',
      '6-Col Client / Practice Bar + 6-Col Efficiency Frontier Scatter',
      'Program Delivery & Risk Escalation Ledger',
    ],
    defaultChartType: 'bar',
    defaultAggregation: 'avg',
    defaultPalette: 'blue',
    secondaryChartKind: 'scatter',
    starterTableName: 'Global Consulting Delivery & Utilization',
    starterColumns: [
      { name: 'reporting_week', type: 'date', required: true },
      { name: 'practice_unit', type: 'category', required: true },
      { name: 'client_sector', type: 'category' },
      { name: 'billable_hours', type: 'number', required: true },
      { name: 'utilization_pct', type: 'number' },
      { name: 'gross_margin_pct', type: 'number' },
      { name: 'sla_compliance_pct', type: 'number' },
    ],
  },
  {
    id: 'statistical_explorer',
    name: 'Deep Statistical & Correlation Explorer',
    category: 'Data Science & Quantitative Research',
    industries: 'Data Science · AI Research · Quantitative Analytics',
    summary:
      'Quantitative EDA canvas highlighting X-vs-Y scatter correlation, numeric distribution histogram, and automated anomaly flagging.',
    layoutSpec: [
      'Mean, Median, StdDev & Correlation KPI Strip',
      '7-Col X vs Y Scatter Explorer + 5-Col Distribution Histogram',
      'Automated Outlier & Feature Correlation Table',
    ],
    defaultChartType: 'scatter',
    defaultAggregation: 'avg',
    defaultPalette: 'slate',
    secondaryChartKind: 'distribution',
    starterTableName: 'Quantitative Experiment & Feature Lab',
    starterColumns: [
      { name: 'experiment_id', type: 'string', required: true },
      { name: 'cohort', type: 'category', required: true },
      { name: 'feature_x', type: 'number', required: true },
      { name: 'feature_y', type: 'number', required: true },
      { name: 'target_metric', type: 'number', required: true },
      { name: 'latency_ms', type: 'number' },
    ],
  },
];

export type EnterpriseSector =
  | 'Cloud & Hyperscalers'
  | 'Financial Services & Asset Mgmt'
  | 'Global IT & Consulting'
  | 'Enterprise ERP & Data Cloud';

export interface EnterpriseIntegrationBlueprint {
  provider: BusinessIntegrationProvider;
  company: string;
  platformName: string;
  sector: EnterpriseSector;
  monogram: string;
  summary: string;
  defaultDirection: BusinessIntegrationDirection;
  defaultTrigger: BusinessIntegration['eventTrigger'];
  endpointPlaceholder: string;
  capabilities: string[];
  recommendedTemplate: DashboardTemplateId;
  starterTableName: string;
  starterColumns: ColumnSchema[];
}

export const ENTERPRISE_INTEGRATIONS: EnterpriseIntegrationBlueprint[] = [
  {
    provider: 'google_cloud',
    company: 'Google',
    platformName: 'Google Cloud · BigQuery, Looker & Vertex AI',
    sector: 'Cloud & Hyperscalers',
    monogram: 'GC',
    summary:
      'Stream analytical batches to BigQuery webhooks, sync Looker KPI definitions, and push ML scoring events into Vertex AI pipelines.',
    defaultDirection: 'bidirectional',
    defaultTrigger: 'on_ingest',
    endpointPlaceholder: 'https://us-central1-your-project.cloudfunctions.net/bigquery-ingest',
    capabilities: ['BigQuery Streaming Sink', 'Looker Metric Alerts', 'Vertex AI Drift Webhooks'],
    recommendedTemplate: 'cloud_enterprise_ops',
    starterTableName: 'Google Cloud BigQuery Analytics Events',
    starterColumns: [
      { name: 'event_date', type: 'date', required: true },
      { name: 'dataset_zone', type: 'category', required: true },
      { name: 'query_bytes_gb', type: 'number', required: true },
      { name: 'slot_ms', type: 'number' },
      { name: 'estimated_cost_usd', type: 'number' },
    ],
  },
  {
    provider: 'microsoft_azure',
    company: 'Microsoft',
    platformName: 'Microsoft Azure · Fabric, Synapse & Power BI',
    sector: 'Cloud & Hyperscalers',
    monogram: 'MS',
    summary:
      'Push real-time datasets into Microsoft Fabric Eventstreams, trigger Power BI dataset refreshes, and sync Azure Synapse pipelines.',
    defaultDirection: 'bidirectional',
    defaultTrigger: 'on_ingest',
    endpointPlaceholder: 'https://your-org.azurewebsites.net/api/fabric-webhook',
    capabilities: ['Microsoft Fabric Eventstream', 'Power BI Push Alerts', 'Azure Logic Apps'],
    recommendedTemplate: 'executive_kpi',
    starterTableName: 'Microsoft Fabric & Power BI Metrics',
    starterColumns: [
      { name: 'snapshot_date', type: 'date', required: true },
      { name: 'workspace_name', type: 'category', required: true },
      { name: 'capacity_units', type: 'number', required: true },
      { name: 'refresh_duration_sec', type: 'number' },
      { name: 'active_viewers', type: 'number' },
    ],
  },
  {
    provider: 'oracle_cloud',
    company: 'Oracle',
    platformName: 'Oracle Cloud · Fusion ERP, NetSuite & OCI',
    sector: 'Enterprise ERP & Data Cloud',
    monogram: 'OR',
    summary:
      'Connect Oracle Fusion Financials and NetSuite ledger webhooks for automated reconciliation, anomaly detection, and ERP reporting.',
    defaultDirection: 'bidirectional',
    defaultTrigger: 'anomaly_detected',
    endpointPlaceholder: 'https://your-tenant.fa.ocs.oraclecloud.com/fscmRestApi/webhook',
    capabilities: ['Oracle Fusion ERP Sync', 'NetSuite Ledger Ingest', 'OCI Anomaly Escalation'],
    recommendedTemplate: 'commerce_growth',
    starterTableName: 'Oracle Fusion ERP & NetSuite Ledger',
    starterColumns: [
      { name: 'posting_date', type: 'date', required: true },
      { name: 'cost_center', type: 'category', required: true },
      { name: 'subsidiary', type: 'category' },
      { name: 'booked_amount', type: 'number', required: true },
      { name: 'variance_amount', type: 'number' },
    ],
  },
  {
    provider: 'jpmorgan',
    company: 'JPMorgan Chase',
    platformName: 'J.P. Morgan · Payments, Treasury & Risk APIs',
    sector: 'Financial Services & Asset Mgmt',
    monogram: 'JP',
    summary:
      'Integrate treasury settlement feeds, liquidity monitoring webhooks, and real-time transaction outlier alerts for banking operations.',
    defaultDirection: 'bidirectional',
    defaultTrigger: 'anomaly_detected',
    endpointPlaceholder: 'https://api-gateway.your-bank-ops.com/jpmorgan/treasury-events',
    capabilities: ['Treasury Settlement Feed', 'Liquidity Threshold Alerts', 'Real-Time Fraud Z-Score'],
    recommendedTemplate: 'financial_risk',
    starterTableName: 'JPMorgan Treasury & Payments Flow',
    starterColumns: [
      { name: 'settlement_date', type: 'date', required: true },
      { name: 'payment_rail', type: 'category', required: true },
      { name: 'currency', type: 'category' },
      { name: 'settlement_amount', type: 'number', required: true },
      { name: 'processing_fee', type: 'number' },
      { name: 'risk_score', type: 'number' },
    ],
  },
  {
    provider: 'blackrock',
    company: 'BlackRock',
    platformName: 'BlackRock · Aladdin Portfolio & Risk Cloud',
    sector: 'Financial Services & Asset Mgmt',
    monogram: 'BR',
    summary:
      'Route portfolio holdings, factor exposures, VaR stress tests, and automated drift alerts between DataForge ML models and Aladdin workflows.',
    defaultDirection: 'bidirectional',
    defaultTrigger: 'anomaly_detected',
    endpointPlaceholder: 'https://aladdin-bridge.your-firm.com/webhooks/risk-signal',
    capabilities: ['Aladdin Exposure Sync', 'VaR & Factor Drift Alerts', 'Quantitative ML Scoring'],
    recommendedTemplate: 'financial_risk',
    starterTableName: 'BlackRock Aladdin Portfolio Analytics',
    starterColumns: [
      { name: 'as_of_date', type: 'date', required: true },
      { name: 'portfolio_code', type: 'category', required: true },
      { name: 'sector', type: 'category' },
      { name: 'market_value_usd', type: 'number', required: true },
      { name: 'portfolio_beta', type: 'number' },
      { name: 'tracking_error_bps', type: 'number' },
    ],
  },
  {
    provider: 'accenture',
    company: 'Accenture',
    platformName: 'Accenture · SynOps & Cloud First AI',
    sector: 'Global IT & Consulting',
    monogram: 'AC',
    summary:
      'Automate multi-enterprise transformation KPIs, SynOps process telemetry, and AI-assisted executive program briefs across client portfolios.',
    defaultDirection: 'outbound_webhook',
    defaultTrigger: 'workflow_complete',
    endpointPlaceholder: 'https://synops-gateway.your-enterprise.com/api/v1/events',
    capabilities: ['SynOps Automation Hooks', 'Client SLA Scorecards', 'AI Transformation Briefs'],
    recommendedTemplate: 'consulting_delivery',
    starterTableName: 'Accenture SynOps Program Telemetry',
    starterColumns: [
      { name: 'sprint_date', type: 'date', required: true },
      { name: 'engagement_unit', type: 'category', required: true },
      { name: 'automation_rate_pct', type: 'number', required: true },
      { name: 'cycle_time_hrs', type: 'number' },
      { name: 'cost_savings_usd', type: 'number' },
    ],
  },
  {
    provider: 'cognizant',
    company: 'Cognizant',
    platformName: 'Cognizant · Neuro AI & Enterprise Operations',
    sector: 'Global IT & Consulting',
    monogram: 'CG',
    summary:
      'Connect Neuro AI decision pipelines, healthcare/banking modernization datasets, and real-time operational anomaly escalations.',
    defaultDirection: 'bidirectional',
    defaultTrigger: 'on_ingest',
    endpointPlaceholder: 'https://neuro-ops.your-enterprise.com/webhooks/ingest',
    capabilities: ['Neuro AI Pipeline Bridge', 'Managed Ops Telemetry', 'Automated SLA Alerts'],
    recommendedTemplate: 'consulting_delivery',
    starterTableName: 'Cognizant Neuro AI Operations Grid',
    starterColumns: [
      { name: 'log_date', type: 'date', required: true },
      { name: 'service_line', type: 'category', required: true },
      { name: 'tickets_resolved', type: 'number', required: true },
      { name: 'mttr_minutes', type: 'number' },
      { name: 'csat_score', type: 'number' },
    ],
  },
  {
    provider: 'infosys',
    company: 'Infosys',
    platformName: 'Infosys · Topaz AI & Cobalt Cloud',
    sector: 'Global IT & Consulting',
    monogram: 'IN',
    summary:
      'Integrate Infosys Topaz generative workflows and Cobalt cloud migration metrics with automated regression forecasting and webhook notifications.',
    defaultDirection: 'bidirectional',
    defaultTrigger: 'workflow_complete',
    endpointPlaceholder: 'https://cobalt-api.your-enterprise.com/topaz/webhook',
    capabilities: ['Topaz AI Workflow Sync', 'Cobalt Migration Metrics', 'Predictive Delivery ML'],
    recommendedTemplate: 'consulting_delivery',
    starterTableName: 'Infosys Topaz & Cobalt Cloud Delivery',
    starterColumns: [
      { name: 'milestone_date', type: 'date', required: true },
      { name: 'program_track', type: 'category', required: true },
      { name: 'workloads_migrated', type: 'number', required: true },
      { name: 'defect_density', type: 'number' },
      { name: 'utilization_pct', type: 'number' },
    ],
  },
  {
    provider: 'capgemini',
    company: 'Capgemini',
    platformName: 'Capgemini · Perform AI & Insights & Data',
    sector: 'Global IT & Consulting',
    monogram: 'CP',
    summary:
      'Link Capgemini Insights & Data lakehouse pipelines, intelligent industry telemetry, and multi-region executive reporting webhooks.',
    defaultDirection: 'outbound_webhook',
    defaultTrigger: 'on_ingest',
    endpointPlaceholder: 'https://insights-hub.your-enterprise.com/capgemini/events',
    capabilities: ['Perform AI Model Alerts', 'Intelligent Industry Sync', 'Lakehouse Governance'],
    recommendedTemplate: 'consulting_delivery',
    starterTableName: 'Capgemini Insights & Data Operations',
    starterColumns: [
      { name: 'report_date', type: 'date', required: true },
      { name: 'industry_vertical', type: 'category', required: true },
      { name: 'pipeline_runs', type: 'number', required: true },
      { name: 'data_quality_pct', type: 'number' },
      { name: 'delivery_margin_pct', type: 'number' },
    ],
  },
  {
    provider: 'aws',
    company: 'Amazon Web Services',
    platformName: 'AWS · Redshift, Kinesis & SageMaker',
    sector: 'Cloud & Hyperscalers',
    monogram: 'AW',
    summary:
      'Connect AWS API Gateway or Lambda webhook endpoints for real-time Kinesis stream relays and SageMaker model drift notifications.',
    defaultDirection: 'bidirectional',
    defaultTrigger: 'on_ingest',
    endpointPlaceholder: 'https://your-id.execute-api.us-east-1.amazonaws.com/prod/ingest',
    capabilities: ['API Gateway / Lambda Hook', 'Redshift Metric Sync', 'SageMaker Drift Alerts'],
    recommendedTemplate: 'cloud_enterprise_ops',
    starterTableName: 'AWS Cloud & Redshift Telemetry',
    starterColumns: [
      { name: 'event_date', type: 'date', required: true },
      { name: 'aws_region', type: 'category', required: true },
      { name: 'records_processed', type: 'number', required: true },
      { name: 'lambda_duration_ms', type: 'number' },
      { name: 'daily_spend_usd', type: 'number' },
    ],
  },
  {
    provider: 'sap',
    company: 'SAP',
    platformName: 'SAP · S/4HANA & Datasphere',
    sector: 'Enterprise ERP & Data Cloud',
    monogram: 'SP',
    summary:
      'Sync supply-chain, procurement, and S/4HANA finance batches with real-time anomaly scanning and outbound webhook triggers.',
    defaultDirection: 'bidirectional',
    defaultTrigger: 'anomaly_detected',
    endpointPlaceholder: 'https://your-tenant.s4hana.cloud.sap/api/webhooks/analytics',
    capabilities: ['S/4HANA Finance Feed', 'Datasphere Governance', 'Supply Chain Alerts'],
    recommendedTemplate: 'commerce_growth',
    starterTableName: 'SAP S/4HANA Supply & Finance Metrics',
    starterColumns: [
      { name: 'doc_date', type: 'date', required: true },
      { name: 'plant_code', type: 'category', required: true },
      { name: 'order_value_usd', type: 'number', required: true },
      { name: 'lead_time_days', type: 'number' },
      { name: 'fulfillment_pct', type: 'number' },
    ],
  },
  {
    provider: 'snowflake',
    company: 'Snowflake',
    platformName: 'Snowflake · AI Data Cloud & Snowpipe',
    sector: 'Enterprise ERP & Data Cloud',
    monogram: 'SF',
    summary:
      'Coordinate Snowpipe REST streaming batches, warehouse credit governance, and real-time ML scoring webhooks.',
    defaultDirection: 'bidirectional',
    defaultTrigger: 'on_ingest',
    endpointPlaceholder: 'https://your-account.snowflakecomputing.com/api/v2/webhooks',
    capabilities: ['Snowpipe Stream Ingest', 'Credit Governance Alerts', 'Data Cloud Sharing'],
    recommendedTemplate: 'statistical_explorer',
    starterTableName: 'Snowflake Warehouse & Query Governance',
    starterColumns: [
      { name: 'usage_date', type: 'date', required: true },
      { name: 'warehouse_name', type: 'category', required: true },
      { name: 'credits_used', type: 'number', required: true },
      { name: 'queries_executed', type: 'number' },
      { name: 'avg_exec_ms', type: 'number' },
    ],
  },
];

export const DASHBOARD_PALETTES: Record<
  DashboardPaletteId,
  { label: string; primary: string; secondary: string; series: string[] }
> = {
  blue: {
    label: 'Enterprise Blue',
    primary: '#2563eb',
    secondary: '#0f766e',
    series: ['#2563eb', '#0f766e', '#4f46e5', '#0284c7', '#64748b', '#0891b2'],
  },
  emerald: {
    label: 'Emerald Finance',
    primary: '#059669',
    secondary: '#0f172a',
    series: ['#059669', '#0d9488', '#2563eb', '#d97706', '#475569', '#16a34a'],
  },
  slate: {
    label: 'Slate Executive',
    primary: '#334155',
    secondary: '#2563eb',
    series: ['#334155', '#2563eb', '#0f766e', '#64748b', '#d97706', '#4f46e5'],
  },
  amber: {
    label: 'Amber Operations',
    primary: '#d97706',
    secondary: '#2563eb',
    series: ['#d97706', '#2563eb', '#059669', '#dc2626', '#475569', '#7c3aed'],
  },
};
