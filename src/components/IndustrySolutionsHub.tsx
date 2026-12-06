import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, Check, Upload, Calculator } from 'lucide-react';
import type { ActiveSection, ColumnSchema, UserTable } from '../types/data';
import { generateId } from '../lib/analytics';
import { ResilientImage } from './ResilientImage';

export const INDUSTRY_IMAGES = {
  hero: '/src/assets/images/hero_enterprise_hub_1796556328234.jpg',
  dataScience: '/src/assets/images/industry_data_science_1796556329716.jpg',
  commerce: '/src/assets/images/industry_commerce_1796556331199.jpg',
  aiEngineering: '/src/assets/images/industry_ai_engineering_1796556331444.jpg',
  financeOps: '/src/assets/images/industry_finance_ops_1796556332268.jpg',
} as const;

type IndustryDomainFilter = 'all' | 'data-science' | 'commerce' | 'ai-engineering' | 'finance-ops';

interface IndustryBlueprint {
  id: Exclude<IndustryDomainFilter, 'all'>;
  index: string;
  domain: string;
  title: string;
  subtitle: string;
  image: string;
  imageAlt: string;
  targetSection: ActiveSection;
  targetActionLabel: string;
  capabilities: string[];
  schemaName: string;
  schemaDescription: string;
  columns: ColumnSchema[];
}

const INDUSTRY_BLUEPRINTS: IndustryBlueprint[] = [
  {
    id: 'data-science',
    index: '01',
    domain: 'Data Science',
    title: 'Quantitative Modeling & Statistical Discovery',
    subtitle: 'End-to-end feature profiling, multivariate anomaly detection, and predictive regression built for data teams.',
    image: INDUSTRY_IMAGES.dataScience,
    imageAlt: 'Optical glass prisms and dark slate geometric blocks representing quantitative data science modeling',
    targetSection: 'ml-pipelines',
    targetActionLabel: 'Open ML Studio',
    capabilities: [
      'Automatic column profiling with null rate, mean, median, and standard deviation',
      'Pearson correlation matrix and interactive scatter feature explorer',
      'Multivariate Z-score heatmap and anomaly isolation thresholds',
      'Ridge-stabilized Multiple Linear Regression and K-Means++ clustering',
    ],
    schemaName: 'DS Experiment Feature Store',
    schemaDescription: 'Empty typed schema for experiment cohorts, statistical metrics, and predictive modeling.',
    columns: [
      { name: 'experiment_id', type: 'string', required: true },
      { name: 'cohort_date', type: 'date' },
      { name: 'variant', type: 'category' },
      { name: 'sample_size', type: 'number' },
      { name: 'feature_score', type: 'number' },
      { name: 'conversion_rate', type: 'number' },
      { name: 'p_value', type: 'number' },
      { name: 'analyst_notes', type: 'string' },
    ],
  },
  {
    id: 'commerce',
    index: '02',
    domain: 'Commerce & Retail',
    title: 'Omnichannel Commerce & Revenue Operations',
    subtitle: 'Track orders, inventory velocity, fulfillment SLAs, pricing elasticity, and customer feedback intelligence.',
    image: INDUSTRY_IMAGES.commerce,
    imageAlt: 'Automated commerce fulfillment hub with steel sorting conveyors and organized inventory parcels',
    targetSection: 'database',
    targetActionLabel: 'Open Database Manager',
    capabilities: [
      'Relational order, SKU, channel, and fulfillment latency tracking',
      'Revenue distribution by segment, channel, and regional cohorts',
      'NLP sentiment, topic extraction, and NER over customer reviews',
      'Real-time threshold workflows and outbound webhook fulfillment alerts',
    ],
    schemaName: 'Commerce Orders & Fulfillment',
    schemaDescription: 'Empty typed schema for omnichannel orders, pricing, fulfillment SLA, and customer reviews.',
    columns: [
      { name: 'order_id', type: 'string', required: true },
      { name: 'order_date', type: 'date' },
      { name: 'channel', type: 'category' },
      { name: 'product_category', type: 'category' },
      { name: 'units_sold', type: 'number' },
      { name: 'unit_price', type: 'number' },
      { name: 'gross_revenue', type: 'number' },
      { name: 'fulfillment_hours', type: 'number' },
      { name: 'customer_feedback', type: 'string' },
    ],
  },
  {
    id: 'ai-engineering',
    index: '03',
    domain: 'AI Engineering',
    title: 'Deep Learning, LLM Grounding & Agentic Systems',
    subtitle: 'Train Multi-Layer Perceptron neural networks, ground LLMs on live telemetry, and orchestrate automated agents.',
    image: INDUSTRY_IMAGES.aiEngineering,
    imageAlt: 'Brushed aluminum enterprise AI compute server hall with clean architectural symmetry',
    targetSection: 'ai-studio',
    targetActionLabel: 'Open Agentic AI Studio',
    capabilities: [
      'Configurable Multi-Layer Perceptron (MLP) with backpropagation loss curves',
      'Real-time inference sandbox using serialized trained model weights',
      'Server-side LLM chatbot grounded strictly in your database telemetry',
      'Multi-step Agentic AI orchestrator with one-click workflow deployment',
    ],
    schemaName: 'AI Inference & Eval Telemetry',
    schemaDescription: 'Empty typed schema for LLM prompt evaluations, token throughput, and model latency tracking.',
    columns: [
      { name: 'request_id', type: 'string', required: true },
      { name: 'timestamp', type: 'date' },
      { name: 'model_name', type: 'category' },
      { name: 'prompt_tokens', type: 'number' },
      { name: 'completion_tokens', type: 'number' },
      { name: 'latency_ms', type: 'number' },
      { name: 'eval_score', type: 'number' },
      { name: 'status', type: 'category' },
      { name: 'prompt_summary', type: 'string' },
    ],
  },
  {
    id: 'finance-ops',
    index: '04',
    domain: 'Finance & Enterprise Ops',
    title: 'Corporate Governance, Risk & Automated Workflows',
    subtitle: 'Enforce data hygiene, audit financial variances via heatmaps, monitor Gantt execution SLAs, and sync SQL warehouses.',
    image: INDUSTRY_IMAGES.financeOps,
    imageAlt: 'Modern corporate financial analytics boardroom overlooking a daylight business skyline',
    targetSection: 'workflows',
    targetActionLabel: 'Open Automated Workflows',
    capabilities: [
      'Automated row deduplication and numeric column mean imputation rules',
      'Workflow reliability charts and 20-run Gantt bottleneck profiling',
      'Natural-language to structured filter & aggregation query translation',
      'Portable CSV, JSON, SQL DDL export and live SSE REST ingestion API',
    ],
    schemaName: 'Enterprise Treasury & Risk Ledger',
    schemaDescription: 'Empty typed schema for budget vs actual tracking, variance risk auditing, and executive summaries.',
    columns: [
      { name: 'entry_id', type: 'string', required: true },
      { name: 'posting_date', type: 'date' },
      { name: 'cost_center', type: 'category' },
      { name: 'region', type: 'category' },
      { name: 'budget_usd', type: 'number' },
      { name: 'actual_usd', type: 'number' },
      { name: 'variance_pct', type: 'number' },
      { name: 'risk_flag', type: 'boolean' },
      { name: 'audit_notes', type: 'string' },
    ],
  },
];

interface IndustrySolutionsHubProps {
  onCreateTable: (table: UserTable) => void;
  onNavigate: (section: ActiveSection) => void;
  onOpenImport: () => void;
}

export const IndustrySolutionsHub: React.FC<IndustrySolutionsHubProps> = ({
  onCreateTable,
  onNavigate,
  onOpenImport,
}) => {
  const [domainFilter, setDomainFilter] = useState<IndustryDomainFilter>('all');
  const [provisionedIds, setProvisionedIds] = useState<Record<string, boolean>>({});

  // Interactive Commerce Unit Economics Calculator (User-entered inputs, zero mock records)
  const [aov, setAov] = useState('');
  const [cogs, setCogs] = useState('');
  const [cac, setCac] = useState('');
  const [returnRate, setReturnRate] = useState('');
  const [monthlyOrders, setMonthlyOrders] = useState('');

  // Interactive AI Engineering Capacity Estimator (User-entered inputs)
  const [dailyRequests, setDailyRequests] = useState('');
  const [avgInputTokens, setAvgInputTokens] = useState('');
  const [avgOutputTokens, setAvgOutputTokens] = useState('');
  const [costPerMillion, setCostPerMillion] = useState('');

  const visibleBlueprints = useMemo(() => {
    if (domainFilter === 'all') return INDUSTRY_BLUEPRINTS;
    return INDUSTRY_BLUEPRINTS.filter((b) => b.id === domainFilter);
  }, [domainFilter]);

  const commerceCalc = useMemo(() => {
    const aovVal = Number(aov);
    const cogsVal = Number(cogs);
    const cacVal = Number(cac);
    const retVal = Number(returnRate);
    const ordersVal = Number(monthlyOrders);
    if (!Number.isFinite(aovVal) || aovVal <= 0) return null;

    const safeCogs = Number.isFinite(cogsVal) && cogsVal >= 0 ? cogsVal : 0;
    const safeCac = Number.isFinite(cacVal) && cacVal >= 0 ? cacVal : 0;
    const safeRet = Number.isFinite(retVal) && retVal >= 0 ? Math.min(100, retVal) / 100 : 0;
    const safeOrders = Number.isFinite(ordersVal) && ordersVal > 0 ? ordersVal : 0;

    const netRevenuePerOrder = aovVal * (1 - safeRet);
    const grossProfitPerOrder = netRevenuePerOrder - safeCogs;
    const grossMarginPct = netRevenuePerOrder > 0 ? (grossProfitPerOrder / netRevenuePerOrder) * 100 : 0;
    const contributionPerOrder = grossProfitPerOrder - safeCac;
    const breakEvenRoas = grossProfitPerOrder > 0 ? aovVal / grossProfitPerOrder : null;
    const monthlyNetContribution = contributionPerOrder * safeOrders;

    return {
      grossMarginPct: Number(grossMarginPct.toFixed(1)),
      contributionPerOrder: Number(contributionPerOrder.toFixed(2)),
      breakEvenRoas: breakEvenRoas !== null ? Number(breakEvenRoas.toFixed(2)) : null,
      monthlyNetContribution: Number(monthlyNetContribution.toFixed(2)),
    };
  }, [aov, cogs, cac, returnRate, monthlyOrders]);

  const aiCapacityCalc = useMemo(() => {
    const reqs = Number(dailyRequests);
    const inTok = Number(avgInputTokens);
    const outTok = Number(avgOutputTokens);
    const rate = Number(costPerMillion);
    if (!Number.isFinite(reqs) || reqs <= 0) return null;

    const safeIn = Number.isFinite(inTok) && inTok >= 0 ? inTok : 0;
    const safeOut = Number.isFinite(outTok) && outTok >= 0 ? outTok : 0;
    const safeRate = Number.isFinite(rate) && rate >= 0 ? rate : 0;

    const monthlyRequests = reqs * 30;
    const monthlyTokens = monthlyRequests * (safeIn + safeOut);
    const monthlyCost = (monthlyTokens / 1_000_000) * safeRate;
    const avgRps = reqs / 86400;

    return {
      monthlyRequests,
      monthlyTokens,
      monthlyCost: Number(monthlyCost.toFixed(2)),
      avgRps: Number(avgRps.toFixed(3)),
    };
  }, [dailyRequests, avgInputTokens, avgOutputTokens, costPerMillion]);

  const handleProvisionSchema = (bp: IndustryBlueprint) => {
    const now = new Date().toISOString();
    const newTable: UserTable = {
      id: generateId('tbl'),
      name: bp.schemaName,
      description: bp.schemaDescription,
      source: 'manual',
      columns: bp.columns.map((c) => ({ ...c })),
      rows: [],
      createdAt: now,
      updatedAt: now,
    };
    onCreateTable(newTable);
    setProvisionedIds((prev) => ({ ...prev, [bp.id]: true }));
    setTimeout(() => {
      onNavigate('database');
    }, 350);
  };

  return (
    <div className="space-y-8">
      {/* Enterprise Editorial Hero Banner */}
      <section className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 min-h-[280px] sm:min-h-[320px] flex items-end">
        <div className="absolute inset-0">
          <ResilientImage
            src={INDUSTRY_IMAGES.hero}
            alt="Modern enterprise AI and data engineering headquarters workspace"
            fallbackTitle="Enterprise Data & AI Headquarters"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/55 to-slate-950/20" />
        </div>

        <div className="relative z-10 p-6 sm:p-8 lg:p-10 w-full flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-blue-300 mb-2">
              Enterprise Solutions · Data Science · Commerce · AI Engineering
            </p>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-semibold tracking-tight text-white">
              Industry-grade data and AI architecture on your own data
            </h1>
            <p className="text-xs sm:text-sm text-slate-200 mt-3 leading-relaxed">
              Deploy structured empty schema blueprints tailored for Data Science, Commerce, AI Engineering, and Finance Operations—then ingest your own CSV, JSON, or live REST streams without relying on dummy datasets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Business Data
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ml-pipelines')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-white/12 hover:bg-white/20 backdrop-blur-xs border border-white/20 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Launch ML & DL Studio
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Domain Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Industry Verticals & Schema Blueprints
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Select a domain to explore platform capabilities or provision a clean, empty relational table schema ready for your records.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
          {(
            [
              { id: 'all', label: 'All Verticals' },
              { id: 'data-science', label: 'Data Science' },
              { id: 'commerce', label: 'Commerce' },
              { id: 'ai-engineering', label: 'AI Engineering' },
              { id: 'finance-ops', label: 'Finance & Ops' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDomainFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                domainFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Industry Verticals Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {visibleBlueprints.map((bp) => {
          const isProvisioned = Boolean(provisionedIds[bp.id]);
          return (
            <article
              key={bp.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
            >
              <div className="relative aspect-[4/3] sm:aspect-[16/10] bg-slate-100 dark:bg-slate-950 overflow-hidden">
                <ResilientImage
                  src={bp.image}
                  alt={bp.imageAlt}
                  fallbackTitle={bp.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent" />
                <div className="absolute bottom-3.5 left-4 right-4 flex items-center justify-between text-xs text-slate-200">
                  <span className="font-medium">
                    {bp.index}. {bp.domain}
                  </span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {bp.columns.length} typed fields
                  </span>
                </div>
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {bp.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {bp.subtitle}
                    </p>
                  </div>

                  <ul className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-700 dark:text-slate-300">
                    {bp.capabilities.map((cap, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono text-slate-400 mt-0.5">—</span>
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                    Schema: {bp.columns.map((c) => c.name).join(' · ')}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleProvisionSchema(bp)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {isProvisioned ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Schema Created
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          Create Empty Schema
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate(bp.targetSection)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {bp.targetActionLabel}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Interactive Industry Calculators (Commerce + AI Engineering) */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Interactive Domain Calculators
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Enter your own business parameters below to model Commerce unit economics and AI Engineering inference budgets live.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Commerce Unit Economics Simulator */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Commerce Unit Economics & Margin Modeler
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Compute net gross margin, break-even ROAS, and monthly contribution from your own figures.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Avg Order Value ($)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={aov}
                  onChange={(e) => setAov(e.target.value)}
                  placeholder="Enter AOV"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Unit COGS ($)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={cogs}
                  onChange={(e) => setCogs(e.target.value)}
                  placeholder="Enter COGS"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">CAC / Order ($)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={cac}
                  onChange={(e) => setCac(e.target.value)}
                  placeholder="Enter CAC"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Return Rate (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  value={returnRate}
                  onChange={(e) => setReturnRate(e.target.value)}
                  placeholder="0–100"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div className="col-span-2 sm:col-span-2">
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Monthly Order Volume</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={monthlyOrders}
                  onChange={(e) => setMonthlyOrders(e.target.value)}
                  placeholder="Enter monthly orders"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <p className="text-[11px] text-slate-500">Net Gross Margin</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {commerceCalc ? `${commerceCalc.grossMarginPct}%` : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Profit / Order</p>
                <p
                  className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${
                    commerceCalc && commerceCalc.contributionPerOrder < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {commerceCalc ? `$${commerceCalc.contributionPerOrder.toLocaleString()}` : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Break-Even ROAS</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {commerceCalc?.breakEvenRoas !== null && commerceCalc !== null
                    ? `${commerceCalc.breakEvenRoas}x`
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Monthly Net</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {commerceCalc ? `$${commerceCalc.monthlyNetContribution.toLocaleString()}` : '—'}
                </p>
              </div>
            </div>
          </div>

          {/* AI Engineering LLM & Inference Capacity Estimator */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                AI Engineering LLM Token & Throughput Estimator
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Size monthly token consumption, average RPS, and API cost for production LLM and agentic workloads.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Daily API Requests</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={dailyRequests}
                  onChange={(e) => setDailyRequests(e.target.value)}
                  placeholder="Enter requests/day"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Blended $/1M Tokens</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={costPerMillion}
                  onChange={(e) => setCostPerMillion(e.target.value)}
                  placeholder="Enter $/1M tokens"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Avg Prompt Tokens</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={avgInputTokens}
                  onChange={(e) => setAvgInputTokens(e.target.value)}
                  placeholder="Enter input tokens"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Avg Completion Tokens</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={avgOutputTokens}
                  onChange={(e) => setAvgOutputTokens(e.target.value)}
                  placeholder="Enter output tokens"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <p className="text-[11px] text-slate-500">Monthly Requests</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {aiCapacityCalc ? aiCapacityCalc.monthlyRequests.toLocaleString() : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Monthly Tokens</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {aiCapacityCalc ? `${(aiCapacityCalc.monthlyTokens / 1_000_000).toFixed(2)}M` : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Avg Throughput</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {aiCapacityCalc ? `${aiCapacityCalc.avgRps} req/s` : '—'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Est. Monthly Cost</p>
                <p className="text-sm font-semibold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
                  {aiCapacityCalc ? `$${aiCapacityCalc.monthlyCost.toLocaleString()}` : '—'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
