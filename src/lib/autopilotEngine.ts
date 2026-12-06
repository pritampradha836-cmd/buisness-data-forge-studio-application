import type {
  AutopilotRunReport,
  AutopilotStepLog,
  DataRecord,
  MLAlgorithm,
  TrainedMLModel,
  UserTable,
  WorkflowRule,
} from '../types/data';
import { computeTableAnalytics, generateId } from './analytics';
import {
  trainAnomalyIsolation,
  trainGradientBoostedTrees,
  trainKMeansClustering,
  trainLinearRegression,
  trainNeuralNetworkMLP,
} from './mlEngine';

export interface CleanTableResult {
  updatedTable: UserTable;
  removedDuplicates: number;
  imputedCells: number;
}

export function cleanUserTable(
  table: UserTable,
  options: { deduplicate?: boolean; imputeMissingMeans?: boolean } = {}
): CleanTableResult {
  const deduplicate = options.deduplicate !== false;
  const imputeMissingMeans = options.imputeMissingMeans !== false;

  let workingRows = [...table.rows];
  let removedDuplicates = 0;
  let imputedCells = 0;

  if (deduplicate && workingRows.length > 1) {
    const seen = new Set<string>();
    const deduped: DataRecord[] = [];
    for (const row of workingRows) {
      const key = table.columns.map((c) => String(row[c.name] ?? '')).join('||');
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(row);
      }
    }
    removedDuplicates = workingRows.length - deduped.length;
    workingRows = deduped;
  }

  let updatedTable: UserTable = {
    ...table,
    rows: workingRows,
    updatedAt: new Date().toISOString(),
  };

  if (imputeMissingMeans && workingRows.length > 0) {
    const summary = computeTableAnalytics(updatedTable);
    const meanMap = new Map<string, number>();
    for (const p of summary.profiles) {
      if (p.type === 'number' && p.mean !== undefined && Number.isFinite(p.mean)) {
        meanMap.set(p.name, Number(p.mean.toFixed(3)));
      }
    }
    if (meanMap.size > 0) {
      workingRows = workingRows.map((row) => {
        let changed = false;
        const copy = { ...row };
        for (const [col, meanVal] of meanMap.entries()) {
          if (copy[col] === null || copy[col] === undefined || copy[col] === '') {
            copy[col] = meanVal;
            imputedCells += 1;
            changed = true;
          }
        }
        return changed ? copy : row;
      });
      updatedTable = {
        ...updatedTable,
        rows: workingRows,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  return { updatedTable, removedDuplicates, imputedCells };
}

export function selectOptimalRegressionColumns(
  table: UserTable,
  preferredTarget?: string
): { target: string; features: string[] } | null {
  const summary = computeTableAnalytics(table);
  const numericCols = summary.numericColumns;
  if (numericCols.length < 2) return null;

  let target =
    preferredTarget && numericCols.includes(preferredTarget)
      ? preferredTarget
      : numericCols[numericCols.length - 1];

  // If no explicit target requested, pick the strongest correlated pair's dependent column
  if (!preferredTarget && summary.correlations.length > 0) {
    const strongest = summary.correlations[0];
    if (numericCols.includes(strongest.colB)) {
      target = strongest.colB;
    }
  }

  const features = numericCols.filter((c) => c !== target).slice(0, 8);
  if (features.length === 0) return null;
  return { target, features };
}

export function trainAutomaticMLModel(
  table: UserTable,
  options: {
    algorithm: MLAlgorithm;
    targetColumn?: string;
    featureColumns?: string[];
    hiddenUnits?: number;
    epochs?: number;
    clustersK?: number;
  }
): { model: TrainedMLModel; summary: string } {
  const summary = computeTableAnalytics(table);
  const numericCols = summary.numericColumns;
  if (numericCols.length === 0) {
    throw new Error(`Table "${table.name}" has no numeric columns to train ML models.`);
  }

  const algo = options.algorithm;
  const isSupervised =
    algo === 'linear_regression' ||
    algo === 'gradient_boosted_trees' ||
    algo === 'neural_network_mlp';

  if (isSupervised) {
    const optimal = selectOptimalRegressionColumns(table, options.targetColumn);
    if (!optimal) {
      throw new Error(
        `Table "${table.name}" needs at least 2 numeric columns for supervised regression, GBDT, or MLP.`
      );
    }
    const target = optimal.target;
    const validProvided = (options.featureColumns ?? []).filter(
      (f) => numericCols.includes(f) && f !== target
    );
    const features = validProvided.length > 0 ? validProvided : optimal.features;

    if (algo === 'linear_regression') {
      const model = trainLinearRegression(table, features, target);
      return {
        model,
        summary: `Trained OLS Regression on "${target}" · Test R² = ${model.metrics.r2}, RMSE = ${model.metrics.rmse}`,
      };
    } else if (algo === 'gradient_boosted_trees') {
      const model = trainGradientBoostedTrees(table, features, target, {
        estimators: 45,
        learningRate: 0.12,
      });
      return {
        model,
        summary: `Trained Gradient Boosted Trees on "${target}" · Test R² = ${model.metrics.r2}, RMSE = ${model.metrics.rmse}`,
      };
    } else {
      const model = trainNeuralNetworkMLP(table, features, target, {
        hiddenUnits: options.hiddenUnits ?? 12,
        epochs: options.epochs ?? 80,
        learningRate: 0.02,
      });
      return {
        model,
        summary: `Trained Deep Learning MLP on "${target}" · Test R² = ${model.metrics.r2 ?? 'N/A'}, Val Loss = ${model.metrics.finalLoss}`,
      };
    }
  }

  const validUnsup = (options.featureColumns ?? []).filter((f) => numericCols.includes(f));
  const features = validUnsup.length > 0 ? validUnsup : numericCols.slice(0, 6);

  if (algo === 'kmeans_clustering') {
    const k = Math.min(8, Math.max(2, options.clustersK ?? 3));
    const model = trainKMeansClustering(table, features, k);
    return {
      model,
      summary: `Trained K-Means++ (K=${k}) · Silhouette = ${model.metrics.silhouette}, Inertia = ${model.metrics.inertia}`,
    };
  }

  const model = trainAnomalyIsolation(table, features, 2.4);
  return {
    model,
    summary: `Completed Anomaly Isolation · Flagged ${model.metrics.anomalyCount} outlier(s) (${model.metrics.anomalyRate}%)`,
  };
}

export interface AutopilotCallbacks {
  onUpdateTable: (table: UserTable) => void;
  onSaveModel: (model: TrainedMLModel) => void;
  onDeployWorkflow: (rule: WorkflowRule) => void;
  onRunWorkflow: (rule: WorkflowRule, triggeredBy: string, tableOverride?: UserTable) => Promise<void>;
}

export async function runEndToEndAutopilot(
  table: UserTable,
  callbacks: AutopilotCallbacks,
  options: {
    targetColumn?: string;
    includeDeepLearning?: boolean;
    deployAndRunWorkflow?: boolean;
  } = {}
): Promise<AutopilotRunReport> {
  const overallStart = performance.now();
  const startedAt = new Date().toISOString();
  const steps: AutopilotStepLog[] = [];
  const modelsTrained: string[] = [];
  let rowsCleaned = 0;
  let workflowDeployed: string | undefined;

  let workingTable = table;

  // Stage 1: Automatic Data Hygiene
  const s1Start = performance.now();
  try {
    const cleaned = cleanUserTable(workingTable, {
      deduplicate: true,
      imputeMissingMeans: true,
    });
    workingTable = cleaned.updatedTable;
    rowsCleaned = cleaned.removedDuplicates + cleaned.imputedCells;
    callbacks.onUpdateTable(workingTable);
    steps.push({
      id: generateId('ap'),
      stage: '01 · Data Hygiene',
      feature: 'Database Manager',
      status: 'completed',
      detail:
        rowsCleaned > 0
          ? `Removed ${cleaned.removedDuplicates} duplicate row(s) and imputed ${cleaned.imputedCells} missing numeric cell(s).`
          : `Verified ${workingTable.rows.length} row(s): zero duplicates and zero missing numeric cells.`,
      durationMs: Math.max(1, Math.round(performance.now() - s1Start)),
    });
  } catch (err) {
    steps.push({
      id: generateId('ap'),
      stage: '01 · Data Hygiene',
      feature: 'Database Manager',
      status: 'failed',
      detail: err instanceof Error ? err.message : 'Cleaning failed.',
      durationMs: Math.max(1, Math.round(performance.now() - s1Start)),
    });
  }

  // Stage 2: Statistical Profiling & Correlation Discovery
  const s2Start = performance.now();
  const analytics = computeTableAnalytics(workingTable);
  const topCorr = analytics.correlations[0];
  steps.push({
    id: generateId('ap'),
    stage: '02 · Statistical Audit',
    feature: 'Analytics Overview',
    status: 'completed',
    detail: `${analytics.completeness}% completeness · ${analytics.anomalies.length} Z-score outlier(s)${
      topCorr ? ` · Top pair ${topCorr.colA}/${topCorr.colB} (r=${topCorr.r})` : ''
    }.`,
    durationMs: Math.max(1, Math.round(performance.now() - s2Start)),
  });

  // Stage 3: Automatic Multiple Linear Regression (OLS)
  const s3Start = performance.now();
  const optimal = selectOptimalRegressionColumns(workingTable, options.targetColumn);
  if (optimal && workingTable.rows.length >= 6) {
    try {
      const ols = trainLinearRegression(workingTable, optimal.features, optimal.target);
      callbacks.onSaveModel(ols);
      modelsTrained.push(ols.name);
      steps.push({
        id: generateId('ap'),
        stage: '03 · Automatic Regression (OLS)',
        feature: 'ML & Deep Learning',
        status: 'completed',
        detail: `Predicted "${optimal.target}" from ${optimal.features.length} feature(s) · Test R² = ${ols.metrics.r2}, RMSE = ${ols.metrics.rmse}.`,
        durationMs: Math.max(1, Math.round(performance.now() - s3Start)),
      });
    } catch (err) {
      steps.push({
        id: generateId('ap'),
        stage: '03 · Automatic Regression (OLS)',
        feature: 'ML & Deep Learning',
        status: 'failed',
        detail: err instanceof Error ? err.message : 'OLS regression skipped.',
        durationMs: Math.max(1, Math.round(performance.now() - s3Start)),
      });
    }
  } else {
    steps.push({
      id: generateId('ap'),
      stage: '03 · Automatic Regression (OLS)',
      feature: 'ML & Deep Learning',
      status: 'skipped',
      detail: 'Requires at least 2 numeric columns and 6+ rows.',
      durationMs: Math.max(1, Math.round(performance.now() - s3Start)),
    });
  }

  // Stage 4: Automatic Deep Learning (MLP Neural Network)
  const s4Start = performance.now();
  if (options.includeDeepLearning !== false && optimal && workingTable.rows.length >= 8) {
    try {
      const mlp = trainNeuralNetworkMLP(workingTable, optimal.features, optimal.target, {
        hiddenUnits: 12,
        epochs: 75,
        learningRate: 0.02,
      });
      callbacks.onSaveModel(mlp);
      modelsTrained.push(mlp.name);
      steps.push({
        id: generateId('ap'),
        stage: '04 · Deep Learning MLP',
        feature: 'ML & Deep Learning',
        status: 'completed',
        detail: `Trained backpropagation MLP for "${optimal.target}" · Test R² = ${mlp.metrics.r2 ?? 'N/A'}, Val Loss = ${mlp.metrics.finalLoss}.`,
        durationMs: Math.max(1, Math.round(performance.now() - s4Start)),
      });
    } catch (err) {
      steps.push({
        id: generateId('ap'),
        stage: '04 · Deep Learning MLP',
        feature: 'ML & Deep Learning',
        status: 'failed',
        detail: err instanceof Error ? err.message : 'MLP training skipped.',
        durationMs: Math.max(1, Math.round(performance.now() - s4Start)),
      });
    }
  } else {
    steps.push({
      id: generateId('ap'),
      stage: '04 · Deep Learning MLP',
      feature: 'ML & Deep Learning',
      status: 'skipped',
      detail:
        options.includeDeepLearning === false
          ? 'Disabled by configuration.'
          : 'Requires at least 2 numeric columns and 8+ rows.',
      durationMs: Math.max(1, Math.round(performance.now() - s4Start)),
    });
  }

  // Stage 5: Automatic Unsupervised Anomaly Isolation
  const s5Start = performance.now();
  if (analytics.numericColumns.length >= 1 && workingTable.rows.length >= 5) {
    try {
      const anomModel = trainAnomalyIsolation(
        workingTable,
        analytics.numericColumns.slice(0, 6),
        2.4
      );
      callbacks.onSaveModel(anomModel);
      modelsTrained.push(anomModel.name);
      steps.push({
        id: generateId('ap'),
        stage: '05 · Anomaly Isolation',
        feature: 'ML & Deep Learning',
        status: 'completed',
        detail: `Scanned ${workingTable.rows.length} rows · Flagged ${anomModel.metrics.anomalyCount} multivariate outlier(s) (${anomModel.metrics.anomalyRate}%).`,
        durationMs: Math.max(1, Math.round(performance.now() - s5Start)),
      });
    } catch (err) {
      steps.push({
        id: generateId('ap'),
        stage: '05 · Anomaly Isolation',
        feature: 'ML & Deep Learning',
        status: 'failed',
        detail: err instanceof Error ? err.message : 'Anomaly isolation skipped.',
        durationMs: Math.max(1, Math.round(performance.now() - s5Start)),
      });
    }
  } else {
    steps.push({
      id: generateId('ap'),
      stage: '05 · Anomaly Isolation',
      feature: 'ML & Deep Learning',
      status: 'skipped',
      detail: 'Requires at least 1 numeric column and 5+ rows.',
      durationMs: Math.max(1, Math.round(performance.now() - s5Start)),
    });
  }

  // Stage 6: Automated Workflow Deployment & Immediate Live Execution
  const s6Start = performance.now();
  if (options.deployAndRunWorkflow !== false) {
    try {
      const rule: WorkflowRule = {
        id: generateId('wf'),
        name: `Autopilot Guard · ${workingTable.name}`,
        description: `Autonomous data hygiene, anomaly scan, and monitoring workflow created by Agentic AI for ${workingTable.name}.`,
        tableId: workingTable.id,
        enabled: true,
        trigger: 'on_ingest',
        actions: ['clean_deduplicate', 'impute_missing_means', 'run_anomaly_scan'],
        createdAt: new Date().toISOString(),
        runCount: 0,
      };
      callbacks.onDeployWorkflow(rule);
      workflowDeployed = rule.name;
      await callbacks.onRunWorkflow(rule, 'Agentic Full Autopilot', workingTable);
      steps.push({
        id: generateId('ap'),
        stage: '06 · Automated Workflow',
        feature: 'Workflow Automation',
        status: 'completed',
        detail: `Deployed & executed "${rule.name}" (on_ingest · dedupe, mean imputation & anomaly scan).`,
        durationMs: Math.max(1, Math.round(performance.now() - s6Start)),
      });
    } catch (err) {
      steps.push({
        id: generateId('ap'),
        stage: '06 · Automated Workflow',
        feature: 'Workflow Automation',
        status: 'failed',
        detail: err instanceof Error ? err.message : 'Workflow deployment failed.',
        durationMs: Math.max(1, Math.round(performance.now() - s6Start)),
      });
    }
  }

  return {
    id: generateId('autopilot'),
    tableName: workingTable.name,
    startedAt,
    totalDurationMs: Math.max(1, Math.round(performance.now() - overallStart)),
    rowsCleaned,
    modelsTrained,
    workflowDeployed,
    steps,
  };
}

export interface SuggestedAutopilotTask {
  id: string;
  label: string;
  prompt: string;
  directAutopilot?: boolean;
}

export function buildDynamicSuggestedTasks(
  activeTable: UserTable | null,
  models: TrainedMLModel[],
  workflows: WorkflowRule[]
): SuggestedAutopilotTask[] {
  if (!activeTable) {
    return [
      {
        id: 'create-ds-blueprint',
        label: 'Create Data Science Blueprint + On-Ingest Workflow',
        prompt:
          'Create an empty Data Science Experiment Feature Store table blueprint and deploy an automated on_ingest data hygiene and anomaly workflow on it.',
      },
      {
        id: 'create-commerce-blueprint',
        label: 'Create Commerce Orders Schema + Calculate Unit Economics',
        prompt:
          'Create an empty Commerce Orders & Revenue Ledger table blueprint and navigate me to Database Manager so I can upload or insert records.',
      },
      {
        id: 'create-ai-blueprint',
        label: 'Create AI Engineering Eval Schema',
        prompt:
          'Create an empty AI Model Evaluation & Latency Telemetry table blueprint with prompt_id, model_name, latency_ms, token_count, cost_usd, and accuracy_score columns.',
      },
    ];
  }

  const analytics = computeTableAnalytics(activeTable);
  const tasks: SuggestedAutopilotTask[] = [];

  if (activeTable.rows.length >= 6 && analytics.numericColumns.length >= 2) {
    tasks.push({
      id: 'full-autopilot',
      label: `Run Full Autopilot on "${activeTable.name}"`,
      prompt: `Run full autopilot on "${activeTable.name}": clean duplicates and missing values, run automatic OLS Regression and Deep Learning MLP training, detect anomalies, and deploy and execute an automated monitoring workflow.`,
      directAutopilot: true,
    });
    tasks.push({
      id: 'auto-regression',
      label: `Run Automatic Regression on "${activeTable.name}"`,
      prompt: `Run automatic Multiple Linear Regression (OLS) on "${activeTable.name}" using the strongest correlated numeric columns, save the model, and interpret the metrics.`,
    });
  } else if (activeTable.rows.length > 0) {
    tasks.push({
      id: 'clean-and-audit',
      label: `Auto-Clean & Audit "${activeTable.name}"`,
      prompt: `Clean "${activeTable.name}" (deduplicate rows and impute missing numeric means), inspect anomalies, and deploy an automated monitoring workflow.`,
    });
  } else {
    tasks.push({
      id: 'deploy-ingest-guard',
      label: `Deploy On-Ingest Automation for "${activeTable.name}"`,
      prompt: `Deploy an automated on_ingest workflow on "${activeTable.name}" that deduplicates records, imputes missing numeric means, and scans for anomalies whenever data arrives.`,
    });
  }

  if (models.length > 0) {
    tasks.push({
      id: 'audit-models',
      label: `Audit ${models.length} Trained Model(s) & Next ML Step`,
      prompt:
        'Inspect my workspace inventory and trained ML models, compare their metrics, and train a complementary model (e.g. K-Means++ clustering or Deep Learning MLP) automatically.',
    });
  }

  if (workflows.length > 0) {
    tasks.push({
      id: 'run-workflow',
      label: `Execute "${workflows[0].name}" Now`,
      prompt: `Trigger immediate execution of my workflow "${workflows[0].name}" and summarize the workspace status.`,
    });
  }

  return tasks.slice(0, 4);
}
