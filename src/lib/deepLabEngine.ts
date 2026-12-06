import type { CellValue, DataRecord, TrainedMLModel, UserTable } from '../types/data';
import { generateId } from './analytics';
import { scoreNumericPrediction } from './mlEngine';

export type DeepActivation = 'relu' | 'leaky_relu' | 'tanh' | 'gelu';

export interface DeepLayerWeights {
  weights: number[][]; // [outDim][inDim]
  biases: number[];    // [outDim]
}

export interface CustomDeepNetConfig {
  features: string[];
  target: string;
  hiddenLayers: number[]; // e.g., [12, 8] or [16, 12, 6]
  activation: DeepActivation;
  learningRate: number;
  l2Lambda: number;
  epochs: number;
}

export interface CustomDeepNetResult {
  model: TrainedMLModel;
  activation: DeepActivation;
  layerSizes: number[];
  layers: DeepLayerWeights[];
  featureNames: string[];
  targetName: string;
  means: number[];
  stds: number[];
  targetMean: number;
  targetStd: number;
  parameterCount: number;
  trainMs: number;
  lossHistory: { epoch: number; trainLoss: number; valLoss: number }[];
  metrics: { r2: number; rmse: number; mae: number; finalLoss: number };
  predictionsPreview: { index: number; actual: number; predicted: number }[];
}

export interface ShapContribution {
  feature: string;
  value: number;
  contribution: number;
  absContribution: number;
  datasetMean: number;
  datasetStd: number;
  zScore: number;
  waterfallStart: number;
  waterfallEnd: number;
}

export interface FeatureStatBound {
  feature: string;
  min: number;
  max: number;
  mean: number;
  std: number;
}

export interface ShapExplanationResult {
  rowIndex: number;
  rowId: string;
  isCustomInput?: boolean;
  baseValue: number;
  predictedValue: number;
  actualValue?: number;
  localContributions: ShapContribution[];
  globalImportance: { feature: string; meanAbsShap: number }[];
  featureBounds: FeatureStatBound[];
}

export interface LimeFeatureWeight {
  feature: string;
  value: number;
  datasetMean: number;
  datasetStd: number;
  zScore: number;
  linearWeight: number; // Surrogate slope per +1 std dev
  localEffect: number;  // Exact local contribution: linearWeight * zScore
  absEffect: number;
  direction: 'positive' | 'negative';
  conditionLabel: string;
}

export interface LimeNeighborhoodPoint {
  index: number;
  distance: number;
  weight: number;
  modelPred: number;
  surrogatePred: number;
}

export interface LimeExplanationResult {
  rowIndex: number;
  rowId: string;
  isCustomInput?: boolean;
  intercept: number;
  modelPrediction: number;
  surrogatePrediction: number;
  localR2: number;
  localMae: number;
  kernelWidth: number;
  sampleCount: number;
  ridgeAlpha: number;
  weights: LimeFeatureWeight[];
  neighborhoodSamples: LimeNeighborhoodPoint[];
}

export interface XaiComparisonRow {
  feature: string;
  value: number;
  shapContribution: number;
  limeEffect: number;
  shapRank: number;
  limeRank: number;
  sameDirection: boolean;
}

export interface XaiComparisonResult {
  pearsonCorrelation: number;
  signAgreementCount: number;
  totalFeatures: number;
  signAgreementPct: number;
  rows: XaiComparisonRow[];
}

export interface RowPredictionPreview {
  rowIndex: number;
  rowId: string;
  label: string;
  predicted: number;
  actual?: number;
  residual?: number;
  absResidual?: number;
}

export type XaiPredictor =
  | { kind: 'custom'; net: CustomDeepNetResult }
  | { kind: 'saved'; model: TrainedMLModel };

export interface CounterfactualDelta {
  feature: string;
  originalValue: number;
  suggestedValue: number;
  delta: number;
  pctChange: number;
}

export interface CounterfactualResult {
  originalPrediction: number;
  targetPrediction: number;
  achievedPrediction: number;
  gapRemaining: number;
  stepsUsed: number;
  deltas: CounterfactualDelta[];
}

export interface PcaPoint {
  rowId: string;
  pc1: number;
  pc2: number;
  segment: string;
}

export interface PcaResult {
  features: string[];
  points: PcaPoint[];
  explainedVarianceRatio: [number, number];
  totalVarianceCaptured: number;
  loadings: { feature: string; pc1: number; pc2: number; magnitude: number }[];
}

export interface EngineeredFeatureCandidate {
  id: string;
  name: string;
  formula: string;
  kind: 'ratio' | 'product' | 'log1p' | 'squared' | 'zscore';
  sourceCols: string[];
  correlationWithTarget: number;
  absGainOverBestSource: number;
  previewValues: number[];
}

export interface FeatureDriftMetric {
  column: string;
  psi: number;
  ksStatistic: number;
  baselineMean: number;
  currentMean: number;
  meanShiftPct: number;
  status: 'stable' | 'moderate_drift' | 'severe_drift';
  bins: { label: string; baselinePct: number; currentPct: number }[];
}

export interface DriftAnalysisResult {
  comparisonMode: 'temporal_split' | 'table_comparison';
  baselineLabel: string;
  currentLabel: string;
  baselineRows: number;
  currentRows: number;
  overallStatus: 'stable' | 'moderate_drift' | 'severe_drift';
  maxPsi: number;
  metrics: FeatureDriftMetric[];
}

export interface WelchABTestResult {
  metricColumn: string;
  groupColumn: string;
  groupALabel: string;
  groupBLabel: string;
  nA: number;
  nB: number;
  meanA: number;
  meanB: number;
  stdA: number;
  stdB: number;
  liftPct: number;
  tStatistic: number;
  degreesOfFreedom: number;
  pValue: number;
  cohensD: number;
  ci95Low: number;
  ci95High: number;
  significantAt05: boolean;
}

// --- Activation Functions ---
function activate(x: number, fn: DeepActivation): number {
  if (fn === 'relu') return x > 0 ? x : 0;
  if (fn === 'leaky_relu') return x > 0 ? x : 0.05 * x;
  if (fn === 'tanh') return Math.tanh(x);
  // GELU approximation: 0.5 * x * (1 + tanh(sqrt(2/pi) * (x + 0.044715 * x^3)))
  const inner = 0.7978845608 * (x + 0.044715 * x * x * x);
  return 0.5 * x * (1 + Math.tanh(inner));
}

function activateDeriv(preAct: number, postAct: number, fn: DeepActivation): number {
  if (fn === 'relu') return preAct > 0 ? 1 : 0;
  if (fn === 'leaky_relu') return preAct > 0 ? 1 : 0.05;
  if (fn === 'tanh') return 1 - postAct * postAct;
  // GELU derivative approx via finite difference for numerical stability
  const eps = 1e-4;
  return (activate(preAct + eps, 'gelu') - activate(preAct - eps, 'gelu')) / (2 * eps);
}

function extractNumericDataset(
  table: UserTable,
  features: string[],
  target?: string
): { X: number[][]; y: number[]; rowIds: string[]; rawRows: DataRecord[] } {
  const X: number[][] = [];
  const y: number[] = [];
  const rowIds: string[] = [];
  const rawRows: DataRecord[] = [];

  for (const row of table.rows) {
    const vec: number[] = [];
    let ok = true;
    for (const f of features) {
      const val = row[f];
      const num = typeof val === 'number' ? val : Number(val);
      if (val === null || val === undefined || val === '' || !Number.isFinite(num)) {
        ok = false;
        break;
      }
      vec.push(num);
    }
    if (!ok) continue;

    if (target) {
      const tVal = row[target];
      const tNum = typeof tVal === 'number' ? tVal : Number(tVal);
      if (tVal === null || tVal === undefined || tVal === '' || !Number.isFinite(tNum)) continue;
      y.push(tNum);
    }
    X.push(vec);
    rowIds.push(row._id);
    rawRows.push(row);
  }
  return { X, y, rowIds, rawRows };
}

function standardize(X: number[][]): { norm: number[][]; means: number[]; stds: number[] } {
  const n = X.length;
  const d = X[0].length;
  const means = new Array<number>(d).fill(0);
  const stds = new Array<number>(d).fill(1);
  for (let j = 0; j < d; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += X[i][j];
    means[j] = sum / n;
    let v = 0;
    for (let i = 0; i < n; i++) v += (X[i][j] - means[j]) ** 2;
    const sd = Math.sqrt(v / n);
    stds[j] = sd > 1e-9 ? sd : 1;
  }
  const norm = X.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  return { norm, means, stds };
}

function seededRng(seedStart = 4242): () => number {
  let s = seedStart;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function forwardCustomNet(
  xNorm: number[],
  layers: DeepLayerWeights[],
  activation: DeepActivation
): { preActs: number[][]; acts: number[][]; output: number } {
  const preActs: number[][] = [];
  const acts: number[][] = [xNorm];
  let curr = xNorm;

  for (let l = 0; l < layers.length; l++) {
    const layer = layers[l];
    const isLast = l === layers.length - 1;
    const z = new Array<number>(layer.weights.length);
    const a = new Array<number>(layer.weights.length);

    for (let i = 0; i < layer.weights.length; i++) {
      let sum = layer.biases[i];
      const wRow = layer.weights[i];
      for (let j = 0; j < curr.length; j++) {
        sum += wRow[j] * curr[j];
      }
      z[i] = sum;
      a[i] = isLast ? sum : activate(sum, activation);
    }
    preActs.push(z);
    acts.push(a);
    curr = a;
  }

  return { preActs, acts, output: curr[0] ?? 0 };
}

export function predictCustomDeepNet(
  net: CustomDeepNetResult,
  inputMap: Record<string, number>
): number {
  const xNorm = net.featureNames.map((f, j) => {
    const raw = Number.isFinite(inputMap[f]) ? inputMap[f] : net.means[j];
    return (raw - net.means[j]) / (net.stds[j] || 1);
  });
  const outNorm = forwardCustomNet(xNorm, net.layers, net.activation).output;
  return outNorm * net.targetStd + net.targetMean;
}

/**
 * 1. Train a Custom Multi-Layer Deep Neural Network (1–3 hidden layers) with
 *    He/Xavier initialization, L2 regularization, and Adam-style momentum.
 */
export function trainCustomDeepNetwork(
  table: UserTable,
  config: CustomDeepNetConfig
): CustomDeepNetResult {
  const startMs = performance.now();
  const { X, y } = extractNumericDataset(table, config.features, config.target);
  if (X.length < 10) {
    throw new Error('At least 10 complete numeric rows are required to train a custom deep neural network.');
  }

  const { norm: Xnorm, means, stds } = standardize(X);
  const targetMean = y.reduce((a, b) => a + b, 0) / y.length;
  const targetVar = y.reduce((a, b) => a + (b - targetMean) ** 2, 0) / y.length;
  const targetStd = Math.sqrt(targetVar) > 1e-9 ? Math.sqrt(targetVar) : 1;
  const yNorm = y.map((v) => (v - targetMean) / targetStd);

  // Deterministic 80/20 split
  const rng = seededRng(2026);
  const indices = Array.from({ length: Xnorm.length }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const trainSize = Math.max(6, Math.floor(indices.length * 0.8));
  const trainIdx = indices.slice(0, trainSize);
  const valIdx = indices.slice(trainSize);
  const evalIdx = valIdx.length >= 2 ? valIdx : trainIdx;

  const cleanHidden = config.hiddenLayers
    .slice(0, 3)
    .map((h) => Math.max(2, Math.min(24, Math.round(h))));
  const layerSizes = [config.features.length, ...cleanHidden, 1];

  // Initialize weights (He for ReLU/LeakyReLU/GELU, Xavier for Tanh) & momentum buffers
  const layers: DeepLayerWeights[] = [];
  const velW: number[][][] = [];
  const velB: number[][] = [];
  let parameterCount = 0;

  for (let l = 0; l < layerSizes.length - 1; l++) {
    const inDim = layerSizes[l];
    const outDim = layerSizes[l + 1];
    const scale =
      config.activation === 'tanh' ? Math.sqrt(1 / inDim) : Math.sqrt(2 / Math.max(1, inDim));
    const weights: number[][] = [];
    const vw: number[][] = [];
    for (let i = 0; i < outDim; i++) {
      const row: number[] = [];
      const vRow: number[] = [];
      for (let j = 0; j < inDim; j++) {
        row.push((rng() * 2 - 1) * scale);
        vRow.push(0);
      }
      weights.push(row);
      vw.push(vRow);
    }
    const biases = new Array<number>(outDim).fill(0);
    layers.push({ weights, biases });
    velW.push(vw);
    velB.push(new Array<number>(outDim).fill(0));
    parameterCount += outDim * inDim + outDim;
  }

  const epochs = Math.max(15, Math.min(250, Math.round(config.epochs)));
  const lr = Math.max(0.0005, Math.min(0.1, config.learningRate));
  const l2 = Math.max(0, Math.min(0.05, config.l2Lambda));
  const momentum = 0.85;
  const lossHistory: { epoch: number; trainLoss: number; valLoss: number }[] = [];

  for (let epoch = 1; epoch <= epochs; epoch++) {
    // Accumulate full-batch gradients for smooth deterministic convergence
    const gradW = layers.map((lay) => lay.weights.map((row) => new Array<number>(row.length).fill(0)));
    const gradB = layers.map((lay) => new Array<number>(lay.biases.length).fill(0));

    let trainLossSum = 0;
    for (const idx of trainIdx) {
      const x = Xnorm[idx];
      const yTrue = yNorm[idx];
      const { preActs, acts, output } = forwardCustomNet(x, layers, config.activation);
      const err = output - yTrue;
      trainLossSum += err * err;

      // Backpropagation through arbitrary depth
      let delta: number[] = [2 * err];
      for (let l = layers.length - 1; l >= 0; l--) {
        const prevAct = acts[l];
        const currWeights = layers[l].weights;

        for (let i = 0; i < delta.length; i++) {
          const d = Math.max(-5, Math.min(5, delta[i]));
          gradB[l][i] += d;
          for (let j = 0; j < prevAct.length; j++) {
            gradW[l][i][j] += d * prevAct[j];
          }
        }

        if (l > 0) {
          const nextDelta = new Array<number>(prevAct.length).fill(0);
          for (let j = 0; j < prevAct.length; j++) {
            let acc = 0;
            for (let i = 0; i < delta.length; i++) {
              acc += currWeights[i][j] * delta[i];
            }
            nextDelta[j] =
              acc * activateDeriv(preActs[l - 1][j], acts[l][j], config.activation);
          }
          delta = nextDelta;
        }
      }
    }

    const invN = 1 / trainIdx.length;
    for (let l = 0; l < layers.length; l++) {
      for (let i = 0; i < layers[l].weights.length; i++) {
        const gb = gradB[l][i] * invN;
        velB[l][i] = momentum * velB[l][i] - lr * gb;
        layers[l].biases[i] += velB[l][i];

        for (let j = 0; j < layers[l].weights[i].length; j++) {
          const gw = gradW[l][i][j] * invN + l2 * layers[l].weights[i][j];
          velW[l][i][j] = momentum * velW[l][i][j] - lr * gw;
          layers[l].weights[i][j] += velW[l][i][j];
        }
      }
    }

    if (epoch === 1 || epoch === epochs || epoch % Math.max(1, Math.floor(epochs / 25)) === 0) {
      let valLossSum = 0;
      for (const idx of evalIdx) {
        const pred = forwardCustomNet(Xnorm[idx], layers, config.activation).output;
        valLossSum += (pred - yNorm[idx]) ** 2;
      }
      lossHistory.push({
        epoch,
        trainLoss: Number((trainLossSum / trainIdx.length).toFixed(4)),
        valLoss: Number((valLossSum / evalIdx.length).toFixed(4)),
      });
    }
  }

  // Evaluate on holdout split
  const actuals: number[] = [];
  const preds: number[] = [];
  const predictionsPreview: { index: number; actual: number; predicted: number }[] = [];

  evalIdx.forEach((idx, pos) => {
    const outNorm = forwardCustomNet(Xnorm[idx], layers, config.activation).output;
    const predVal = outNorm * targetStd + targetMean;
    const actVal = y[idx];
    actuals.push(actVal);
    preds.push(predVal);
    if (pos < 40) {
      predictionsPreview.push({
        index: pos + 1,
        actual: Number(actVal.toFixed(3)),
        predicted: Number(predVal.toFixed(3)),
      });
    }
  });

  const meanA = actuals.reduce((a, b) => a + b, 0) / actuals.length;
  let ssRes = 0;
  let ssTot = 0;
  let absErr = 0;
  for (let i = 0; i < actuals.length; i++) {
    const e = actuals[i] - preds[i];
    ssRes += e * e;
    ssTot += (actuals[i] - meanA) ** 2;
    absErr += Math.abs(e);
  }
  const rmse = Math.sqrt(ssRes / actuals.length);
  const mae = absErr / actuals.length;
  const r2 = ssTot > 1e-12 ? 1 - ssRes / ssTot : 0;
  const finalLoss = lossHistory[lossHistory.length - 1]?.valLoss ?? 0;
  const trainMs = Math.max(1, Math.round(performance.now() - startMs));

  // Estimate input feature salience from Layer-0 weight magnitudes
  const featureWeights = config.features.map((feature, j) => {
    let mag = 0;
    for (let i = 0; i < layers[0].weights.length; i++) {
      mag += Math.abs(layers[0].weights[i][j]);
    }
    return { feature, weight: Number((mag / layers[0].weights.length).toFixed(4)) };
  });

  const model: TrainedMLModel = {
    id: generateId('mdl'),
    name: `DeepNet [${layerSizes.join('→')}] (${config.activation.toUpperCase()}) → ${config.target}`,
    tableId: table.id,
    tableName: table.name,
    algorithm: 'neural_network_mlp',
    features: config.features,
    target: config.target,
    trainedAt: new Date().toISOString(),
    sampleCount: X.length,
    trainCount: trainIdx.length,
    testCount: evalIdx.length,
    metrics: {
      r2: Number(r2.toFixed(4)),
      rmse: Number(rmse.toFixed(4)),
      mae: Number(mae.toFixed(4)),
      finalLoss: Number(finalLoss.toFixed(4)),
    },
    lossHistory,
    featureWeights,
    predictionsPreview,
    // Store first 2 layers in standard inferenceArtifact if 1 hidden layer, otherwise keep artifact clean
    inferenceArtifact:
      layers.length === 2
        ? {
            type: 'mlp',
            means,
            stds,
            targetMean,
            targetStd,
            mlpLayers: layers,
          }
        : undefined,
  };

  return {
    model,
    activation: config.activation,
    layerSizes,
    layers,
    featureNames: config.features,
    targetName: config.target,
    means,
    stds,
    targetMean,
    targetStd,
    parameterCount,
    trainMs,
    lossHistory,
    metrics: {
      r2: Number(r2.toFixed(4)),
      rmse: Number(rmse.toFixed(4)),
      mae: Number(mae.toFixed(4)),
      finalLoss: Number(finalLoss.toFixed(4)),
    },
    predictionsPreview,
  };
}

// --- 2. EXPLAINABLE AI (PERMUTATION / MARGINAL SHAP ATTRIBUTION) ---
function evalPredictor(
  predictor: { kind: 'custom'; net: CustomDeepNetResult } | { kind: 'saved'; model: TrainedMLModel },
  inputMap: Record<string, number>
): number {
  if (predictor.kind === 'custom') {
    return predictCustomDeepNet(predictor.net, inputMap);
  }
  const val = scoreNumericPrediction(predictor.model, inputMap);
  return val ?? 0;
}

export function computeShapExplanation(
  table: UserTable,
  predictor: XaiPredictor,
  rowIndex: number,
  overrideInput?: Record<string, number>
): ShapExplanationResult {
  const features =
    predictor.kind === 'custom' ? predictor.net.featureNames : predictor.model.features;
  const target =
    predictor.kind === 'custom' ? predictor.net.targetName : predictor.model.target;

  const { X, y, rowIds } = extractNumericDataset(table, features, target);
  if (X.length < 3) {
    throw new Error('At least 3 valid numeric rows are needed for SHAP attribution.');
  }

  const safeIdx = Math.max(0, Math.min(X.length - 1, rowIndex));
  const bgSampleCount = Math.min(40, X.length);
  const bgStep = Math.max(1, Math.floor(X.length / bgSampleCount));
  const bgRows: number[][] = [];
  for (let i = 0; i < X.length && bgRows.length < bgSampleCount; i += bgStep) {
    bgRows.push(X[i]);
  }

  // Full dataset feature stats for bounds & z-scores
  const featureBounds: FeatureStatBound[] = features.map((feature, j) => {
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    for (let i = 0; i < X.length; i++) {
      const v = X[i][j];
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    const mean = sum / X.length;
    const variance = X.reduce((acc, r) => acc + (r[j] - mean) ** 2, 0) / X.length;
    const std = Math.sqrt(variance) > 1e-9 ? Math.sqrt(variance) : 1;
    return {
      feature,
      min: Number(min.toFixed(4)),
      max: Number(max.toFixed(4)),
      mean: Number(mean.toFixed(4)),
      std: Number(std.toFixed(4)),
    };
  });

  // Feature background means
  const bgMeans = features.map((_, j) => {
    const s = bgRows.reduce((acc, r) => acc + r[j], 0);
    return s / bgRows.length;
  });

  const toMap = (vec: number[]) => {
    const m: Record<string, number> = {};
    features.forEach((f, j) => {
      m[f] = vec[j];
    });
    return m;
  };

  // Baseline expected prediction over background sample
  const baseValue =
    bgRows.reduce((acc, r) => acc + evalPredictor(predictor, toMap(r)), 0) / bgRows.length;

  const isCustomInput = Boolean(overrideInput);
  const targetVec = isCustomInput
    ? features.map((f, j) => {
        const v = overrideInput?.[f];
        return typeof v === 'number' && Number.isFinite(v) ? v : X[safeIdx][j];
      })
    : X[safeIdx];
  const predictedValue = evalPredictor(predictor, toMap(targetVec));

  // Local Shapley approximation via paired Coalition marginal contributions (add-in + leave-out average)
  // scaled cleanly so sum(contributions) == predictedValue - baseValue (Exact Efficiency Axiom)
  const rawContribs = features.map((feature, j) => {
    const baseVec = [...bgMeans];
    const baseWithJ = [...bgMeans];
    baseWithJ[j] = targetVec[j];
    const addMarginal =
      evalPredictor(predictor, toMap(baseWithJ)) - evalPredictor(predictor, toMap(baseVec));

    const withoutJ = [...targetVec];
    withoutJ[j] = bgMeans[j];
    const removeMarginal = predictedValue - evalPredictor(predictor, toMap(withoutJ));

    return {
      feature,
      value: targetVec[j],
      mean: featureBounds[j].mean,
      std: featureBounds[j].std,
      raw: 0.5 * (addMarginal + removeMarginal),
    };
  });

  const rawSum = rawContribs.reduce((a, b) => a + b.raw, 0);
  const actualDiff = predictedValue - baseValue;
  const residual = actualDiff - rawSum;
  const totalAbsRaw = rawContribs.reduce((a, b) => a + Math.abs(b.raw), 0);

  const sortedRaw = rawContribs
    .map((item) => {
      const share = totalAbsRaw > 1e-9 ? Math.abs(item.raw) / totalAbsRaw : 1 / rawContribs.length;
      const calibrated = item.raw + residual * share;
      const zScore = (item.value - item.mean) / (item.std || 1);
      return {
        feature: item.feature,
        value: Number(item.value.toFixed(4)),
        contribution: Number(calibrated.toFixed(4)),
        absContribution: Number(Math.abs(calibrated).toFixed(4)),
        datasetMean: item.mean,
        datasetStd: item.std,
        zScore: Number(zScore.toFixed(2)),
      };
    })
    .sort((a, b) => b.absContribution - a.absContribution);

  // Build cumulative waterfall bounds starting from baseValue -> predictedValue
  let running = baseValue;
  const localContributions: ShapContribution[] = sortedRaw.map((item) => {
    const start = running;
    const end = running + item.contribution;
    running = end;
    return {
      ...item,
      waterfallStart: Number(start.toFixed(4)),
      waterfallEnd: Number(end.toFixed(4)),
    };
  });

  // Global Mean |SHAP| over sampled dataset rows
  const globalTotals = new Array<number>(features.length).fill(0);
  const evalRows = bgRows.slice(0, 20);
  for (const rowVec of evalRows) {
    const fullPred = evalPredictor(predictor, toMap(rowVec));
    for (let j = 0; j < features.length; j++) {
      const muted = [...rowVec];
      muted[j] = bgMeans[j];
      globalTotals[j] += Math.abs(fullPred - evalPredictor(predictor, toMap(muted)));
    }
  }

  const globalImportance = features
    .map((feature, j) => ({
      feature,
      meanAbsShap: Number((globalTotals[j] / evalRows.length).toFixed(4)),
    }))
    .sort((a, b) => b.meanAbsShap - a.meanAbsShap);

  return {
    rowIndex: safeIdx,
    rowId: rowIds[safeIdx],
    isCustomInput,
    baseValue: Number(baseValue.toFixed(4)),
    predictedValue: Number(predictedValue.toFixed(4)),
    actualValue: !isCustomInput && target ? Number(y[safeIdx].toFixed(4)) : undefined,
    localContributions,
    globalImportance,
    featureBounds,
  };
}

// --- 2B. LIME (LOCAL INTERPRETABLE MODEL-AGNOSTIC EXPLANATIONS) ---
// Weighted Ridge Regression on Gaussian perturbations around the individual instance
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    // Partial pivoting
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const cand = Math.abs(M[r][col]);
      if (cand > maxAbs) {
        maxAbs = cand;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = Math.abs(M[col][col]) > 1e-12 ? M[col][col] : 1e-12;
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / diag;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    const diag = Math.abs(M[i][i]) > 1e-12 ? M[i][i] : 1e-12;
    x[i] = sum / diag;
  }
  return x;
}

export function computeLimeExplanation(
  table: UserTable,
  predictor: XaiPredictor,
  rowIndex: number,
  options?: {
    numSamples?: number;
    kernelWidth?: number;
    ridgeAlpha?: number;
    overrideInput?: Record<string, number>;
  }
): LimeExplanationResult {
  const features =
    predictor.kind === 'custom' ? predictor.net.featureNames : predictor.model.features;
  const target =
    predictor.kind === 'custom' ? predictor.net.targetName : predictor.model.target;

  const { X, rowIds } = extractNumericDataset(table, features, target);
  if (X.length < 3) {
    throw new Error('At least 3 valid numeric rows are needed for LIME local surrogate modeling.');
  }

  const d = features.length;
  const safeIdx = Math.max(0, Math.min(X.length - 1, rowIndex));
  const sampleCount = Math.max(60, Math.min(600, Math.round(options?.numSamples ?? 240)));
  const kernelWidth = Math.max(0.2, Math.min(3.0, options?.kernelWidth ?? 0.75));
  const ridgeAlpha = Math.max(1e-4, Math.min(10, options?.ridgeAlpha ?? 0.05));

  // Dataset mean & std per feature
  const means = features.map((_, j) => X.reduce((acc, r) => acc + r[j], 0) / X.length);
  const stds = features.map((_, j) => {
    const v = X.reduce((acc, r) => acc + (r[j] - means[j]) ** 2, 0) / X.length;
    return Math.sqrt(v) > 1e-9 ? Math.sqrt(v) : 1;
  });

  const isCustomInput = Boolean(options?.overrideInput);
  const x0 = isCustomInput
    ? features.map((f, j) => {
        const v = options?.overrideInput?.[f];
        return typeof v === 'number' && Number.isFinite(v) ? v : X[safeIdx][j];
      })
    : X[safeIdx];

  const z0 = x0.map((v, j) => (v - means[j]) / stds[j]);

  const toMap = (vec: number[]) => {
    const m: Record<string, number> = {};
    features.forEach((f, j) => {
      m[f] = vec[j];
    });
    return m;
  };

  const modelPrediction = evalPredictor(predictor, toMap(x0));

  // Seeded Gaussian generator around z0 (Mulberry32 deterministic PRNG)
  let rngState = (4242 + safeIdx * 97 + d * 13 + sampleCount) >>> 0;
  const rng = () => {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const randNormal = () => {
    const u1 = Math.max(1e-7, rng());
    const u2 = rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  const sigma = kernelWidth * Math.sqrt(Math.max(1, d));
  const Z: number[][] = [];
  const yPreds: number[] = [];
  const sampleWeights: number[] = [];
  const distances: number[] = [];

  // Include exact anchor instance at k = 0 with weight 1.0
  Z.push([1, ...z0]);
  yPreds.push(modelPrediction);
  sampleWeights.push(1.0);
  distances.push(0);

  for (let k = 1; k < sampleCount; k++) {
    // Mix tight local neighborhood (65%) and medium neighborhood (35%) for well-conditioned slopes
    const noiseScale = k < sampleCount * 0.65 ? kernelWidth * 0.85 : kernelWidth * 1.65;
    const zPert = z0.map((zj) => zj + randNormal() * noiseScale);
    const xPert = zPert.map((zj, j) => zj * stds[j] + means[j]);

    let distSq = 0;
    for (let j = 0; j < d; j++) {
      const diff = zPert[j] - z0[j];
      distSq += diff * diff;
    }
    const dist = Math.sqrt(distSq);
    const w = Math.exp(-distSq / (sigma * sigma));

    Z.push([1, ...zPert]);
    yPreds.push(evalPredictor(predictor, toMap(xPert)));
    sampleWeights.push(Math.max(1e-6, w));
    distances.push(dist);
  }

  // Solve Weighted Ridge Regression: (Z^T W Z + alpha * I_no_intercept) beta = Z^T W y
  const p = d + 1;
  const XtWX: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const XtWy: number[] = new Array<number>(p).fill(0);

  for (let k = 0; k < sampleCount; k++) {
    const w = sampleWeights[k];
    const zk = Z[k];
    const yk = yPreds[k];
    for (let i = 0; i < p; i++) {
      const wzi = w * zk[i];
      XtWy[i] += wzi * yk;
      for (let j = i; j < p; j++) {
        XtWX[i][j] += wzi * zk[j];
      }
    }
  }
  for (let i = 0; i < p; i++) {
    for (let j = 0; j < i; j++) {
      XtWX[i][j] = XtWX[j][i];
    }
    if (i > 0) {
      XtWX[i][i] += ridgeAlpha;
    } else {
      XtWX[0][0] += 1e-8;
    }
  }

  const beta = solveLinearSystem(XtWX, XtWy);
  const intercept = beta[0];
  const featureBetas = beta.slice(1);

  const predictSurrogate = (zRow: number[]) => {
    let pred = intercept;
    for (let j = 0; j < d; j++) {
      pred += featureBetas[j] * zRow[j + 1];
    }
    return pred;
  };

  const surrogatePrediction = predictSurrogate(Z[0]);

  // Weighted R^2 & Weighted MAE fidelity in the local neighborhood
  const weightSum = sampleWeights.reduce((a, b) => a + b, 0) || 1;
  const weightedMeanY =
    yPreds.reduce((acc, yk, k) => acc + sampleWeights[k] * yk, 0) / weightSum;

  let ssRes = 0;
  let ssTot = 0;
  let weightedAbsErr = 0;
  const allPoints: LimeNeighborhoodPoint[] = [];

  for (let k = 0; k < sampleCount; k++) {
    const surPred = predictSurrogate(Z[k]);
    const err = yPreds[k] - surPred;
    ssRes += sampleWeights[k] * err * err;
    ssTot += sampleWeights[k] * (yPreds[k] - weightedMeanY) ** 2;
    weightedAbsErr += sampleWeights[k] * Math.abs(err);
    allPoints.push({
      index: k,
      distance: Number(distances[k].toFixed(3)),
      weight: Number(sampleWeights[k].toFixed(3)),
      modelPred: Number(yPreds[k].toFixed(4)),
      surrogatePred: Number(surPred.toFixed(4)),
    });
  }

  const localR2 = ssTot > 1e-12 ? Math.max(-1, Math.min(1, 1 - ssRes / ssTot)) : 1;
  const localMae = weightedAbsErr / weightSum;

  const weights: LimeFeatureWeight[] = features
    .map((feature, j) => {
      const val = x0[j];
      const zVal = z0[j];
      const linW = featureBetas[j];
      const effect = linW * zVal;
      const cmp = val >= means[j] ? '>' : '<';
      const zSign = zVal >= 0 ? '+' : '';
      return {
        feature,
        value: Number(val.toFixed(4)),
        datasetMean: Number(means[j].toFixed(4)),
        datasetStd: Number(stds[j].toFixed(4)),
        zScore: Number(zVal.toFixed(2)),
        linearWeight: Number(linW.toFixed(4)),
        localEffect: Number(effect.toFixed(4)),
        absEffect: Number(Math.abs(effect).toFixed(4)),
        direction: (effect >= 0 ? 'positive' : 'negative') as 'positive' | 'negative',
        conditionLabel: `${val.toFixed(2)} (${cmp} μ ${means[j].toFixed(2)}, ${zSign}${zVal.toFixed(1)}σ)`,
      };
    })
    .sort((a, b) => b.absEffect - a.absEffect);

  // Subsample up to 70 highest-weight neighborhood points for crisp scatter visualization
  const neighborhoodSamples = [...allPoints]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 70);

  return {
    rowIndex: safeIdx,
    rowId: rowIds[safeIdx],
    isCustomInput,
    intercept: Number(intercept.toFixed(4)),
    modelPrediction: Number(modelPrediction.toFixed(4)),
    surrogatePrediction: Number(surrogatePrediction.toFixed(4)),
    localR2: Number(localR2.toFixed(4)),
    localMae: Number(localMae.toFixed(4)),
    kernelWidth,
    sampleCount,
    ridgeAlpha,
    weights,
    neighborhoodSamples,
  };
}

export function computeXaiComparison(
  shap: ShapExplanationResult,
  lime: LimeExplanationResult
): XaiComparisonResult {
  const shapRankMap = new Map<string, number>();
  shap.localContributions.forEach((c, idx) => shapRankMap.set(c.feature, idx + 1));

  const limeMap = new Map<string, LimeFeatureWeight>();
  const limeRankMap = new Map<string, number>();
  lime.weights.forEach((w, idx) => {
    limeMap.set(w.feature, w);
    limeRankMap.set(w.feature, idx + 1);
  });

  const rows: XaiComparisonRow[] = shap.localContributions.map((c) => {
    const l = limeMap.get(c.feature);
    const limeEffect = l?.localEffect ?? 0;
    const sameDirection =
      (c.contribution >= 0 && limeEffect >= 0) ||
      (c.contribution < 0 && limeEffect < 0) ||
      (Math.abs(c.contribution) < 1e-6 && Math.abs(limeEffect) < 1e-6);
    return {
      feature: c.feature,
      value: c.value,
      shapContribution: c.contribution,
      limeEffect,
      shapRank: shapRankMap.get(c.feature) ?? 0,
      limeRank: limeRankMap.get(c.feature) ?? 0,
      sameDirection,
    };
  });

  const sVals = rows.map((r) => r.shapContribution);
  const lVals = rows.map((r) => r.limeEffect);
  const sMean = sVals.reduce((a, b) => a + b, 0) / Math.max(1, sVals.length);
  const lMean = lVals.reduce((a, b) => a + b, 0) / Math.max(1, lVals.length);
  let num = 0;
  let denS = 0;
  let denL = 0;
  for (let i = 0; i < rows.length; i++) {
    const ds = sVals[i] - sMean;
    const dl = lVals[i] - lMean;
    num += ds * dl;
    denS += ds * ds;
    denL += dl * dl;
  }
  const pearsonCorrelation =
    denS > 1e-12 && denL > 1e-12 ? num / Math.sqrt(denS * denL) : 1;

  const signAgreementCount = rows.filter((r) => r.sameDirection).length;
  const totalFeatures = rows.length;
  const signAgreementPct = totalFeatures > 0 ? (signAgreementCount / totalFeatures) * 100 : 100;

  return {
    pearsonCorrelation: Number(pearsonCorrelation.toFixed(3)),
    signAgreementCount,
    totalFeatures,
    signAgreementPct: Number(signAgreementPct.toFixed(1)),
    rows,
  };
}

export function scoreTablePreviewRows(
  table: UserTable,
  predictor: XaiPredictor,
  maxRows = 120
): RowPredictionPreview[] {
  const features =
    predictor.kind === 'custom' ? predictor.net.featureNames : predictor.model.features;
  const target =
    predictor.kind === 'custom' ? predictor.net.targetName : predictor.model.target;

  const labelCol = table.columns.find((c) => c.type === 'string' || c.type === 'category')?.name;
  const { X, y, rowIds } = extractNumericDataset(table, features, target);
  const rowById = new Map<string, DataRecord>();
  for (const row of table.rows) rowById.set(row._id, row);

  const count = Math.min(maxRows, X.length);
  const out: RowPredictionPreview[] = [];
  for (let i = 0; i < count; i++) {
    const inputMap: Record<string, number> = {};
    features.forEach((f, j) => {
      inputMap[f] = X[i][j];
    });
    const predicted = evalPredictor(predictor, inputMap);
    const actual = target ? y[i] : undefined;
    const residual = actual !== undefined ? predicted - actual : undefined;
    const rawRow = rowById.get(rowIds[i]);
    const labelText =
      labelCol && rawRow?.[labelCol] !== null && rawRow?.[labelCol] !== undefined
        ? String(rawRow[labelCol]).slice(0, 32)
        : `Row #${i}`;
    out.push({
      rowIndex: i,
      rowId: rowIds[i],
      label: labelText,
      predicted: Number(predicted.toFixed(4)),
      actual: actual !== undefined ? Number(actual.toFixed(4)) : undefined,
      residual: residual !== undefined ? Number(residual.toFixed(4)) : undefined,
      absResidual: residual !== undefined ? Number(Math.abs(residual).toFixed(4)) : undefined,
    });
  }
  return out;
}

// --- 3. COUNTERFACTUAL "WHAT-IF" SOLVER ---
export function solveCounterfactual(
  table: UserTable,
  predictor: { kind: 'custom'; net: CustomDeepNetResult } | { kind: 'saved'; model: TrainedMLModel },
  originalInput: Record<string, number>,
  desiredTarget: number
): CounterfactualResult {
  const features =
    predictor.kind === 'custom' ? predictor.net.featureNames : predictor.model.features;
  const { X } = extractNumericDataset(table, features);
  if (X.length < 2) {
    throw new Error('Dataset needs at least 2 numeric rows for counterfactual bounds.');
  }

  // Compute observed min/max/std bounds per feature so suggestions stay realistic
  const mins = features.map((_, j) => Math.min(...X.map((r) => r[j])));
  const maxs = features.map((_, j) => Math.max(...X.map((r) => r[j])));
  const stds = features.map((_, j) => {
    const m = X.reduce((a, r) => a + r[j], 0) / X.length;
    const v = X.reduce((a, r) => a + (r[j] - m) ** 2, 0) / X.length;
    return Math.sqrt(v) > 1e-6 ? Math.sqrt(v) : 1;
  });

  const current: Record<string, number> = { ...originalInput };
  const originalPrediction = evalPredictor(predictor, current);
  let bestPred = originalPrediction;
  let stepsUsed = 0;

  // Coordinate-wise proximal search minimizing (pred - desiredTarget)^2 + 0.02 * ||z_delta||^2
  for (let step = 1; step <= 80; step++) {
    stepsUsed = step;
    const errNow = desiredTarget - bestPred;
    if (Math.abs(errNow) <= Math.max(1e-3, Math.abs(desiredTarget) * 0.005)) {
      break;
    }

    let improved = false;
    let bestFeat = '';
    let bestCandidateVal = 0;
    let bestObjective = Math.abs(errNow);

    for (let j = 0; j < features.length; j++) {
      const f = features[j];
      const stepSize = stds[j] * (step < 25 ? 0.12 : 0.04);
      for (const dir of [-1, 1]) {
        const cand = Math.max(mins[j], Math.min(maxs[j], current[f] + dir * stepSize));
        if (Math.abs(cand - current[f]) < 1e-9) continue;
        const trial = { ...current, [f]: cand };
        const p = evalPredictor(predictor, trial);
        const zPenalty = Math.abs(cand - originalInput[f]) / stds[j];
        const objective = Math.abs(desiredTarget - p) + 0.005 * zPenalty * Math.abs(errNow);
        if (objective < bestObjective) {
          bestObjective = objective;
          bestFeat = f;
          bestCandidateVal = cand;
          bestPred = p;
          improved = true;
        }
      }
    }

    if (!improved || !bestFeat) break;
    current[bestFeat] = bestCandidateVal;
  }

  const deltas: CounterfactualDelta[] = features.map((f) => {
    const orig = originalInput[f];
    const sugg = current[f];
    const delta = sugg - orig;
    const pctChange = Math.abs(orig) > 1e-9 ? (delta / Math.abs(orig)) * 100 : 0;
    return {
      feature: f,
      originalValue: Number(orig.toFixed(4)),
      suggestedValue: Number(sugg.toFixed(4)),
      delta: Number(delta.toFixed(4)),
      pctChange: Number(pctChange.toFixed(1)),
    };
  });

  return {
    originalPrediction: Number(originalPrediction.toFixed(4)),
    targetPrediction: Number(desiredTarget.toFixed(4)),
    achievedPrediction: Number(bestPred.toFixed(4)),
    gapRemaining: Number(Math.abs(desiredTarget - bestPred).toFixed(4)),
    stepsUsed,
    deltas,
  };
}

// --- 4. REAL PCA (POWER ITERATION + HOTELLING DEFLATION) ---
function powerIteration(matrix: number[][], iterations = 80): { eigenvalue: number; eigenvector: number[] } {
  const d = matrix.length;
  let v: number[] = Array.from({ length: d }, (_, i) => (i % 2 === 0 ? 1 : -0.7));
  const normalize = (vec: number[]) => {
    const norm = Math.sqrt(vec.reduce((a, b) => a + b * b, 0)) || 1;
    return vec.map((x) => x / norm);
  };
  v = normalize(v);

  for (let it = 0; it < iterations; it++) {
    const next = new Array<number>(d).fill(0);
    for (let i = 0; i < d; i++) {
      let s = 0;
      for (let j = 0; j < d; j++) s += matrix[i][j] * v[j];
      next[i] = s;
    }
    v = normalize(next);
  }

  let eigenvalue = 0;
  for (let i = 0; i < d; i++) {
    let mv = 0;
    for (let j = 0; j < d; j++) mv += matrix[i][j] * v[j];
    eigenvalue += v[i] * mv;
  }
  return { eigenvalue: Math.max(0, eigenvalue), eigenvector: v };
}

export function computePcaProjection(
  table: UserTable,
  features: string[],
  segmentColumn?: string
): PcaResult {
  if (features.length < 2) {
    throw new Error('Select at least 2 numeric columns to run PCA projection.');
  }
  const { X, rowIds, rawRows } = extractNumericDataset(table, features);
  if (X.length < 4) {
    throw new Error('At least 4 complete numeric rows are needed for PCA.');
  }

  const { norm } = standardize(X);
  const n = norm.length;
  const d = features.length;

  // Covariance matrix (d x d)
  const cov: number[][] = Array.from({ length: d }, () => new Array<number>(d).fill(0));
  for (let i = 0; i < d; i++) {
    for (let j = i; j < d; j++) {
      let s = 0;
      for (let r = 0; r < n; r++) s += norm[r][i] * norm[r][j];
      const val = s / Math.max(1, n - 1);
      cov[i][j] = val;
      cov[j][i] = val;
    }
  }

  const totalVar = cov.reduce((acc, row, i) => acc + row[i], 0) || 1;
  const pc1 = powerIteration(cov);

  // Hotelling deflation for PC2
  const cov2 = cov.map((row, i) =>
    row.map((val, j) => val - pc1.eigenvalue * pc1.eigenvector[i] * pc1.eigenvector[j])
  );
  const pc2 = powerIteration(cov2);

  const var1 = Math.min(1, pc1.eigenvalue / totalVar);
  const var2 = Math.min(1 - var1, pc2.eigenvalue / totalVar);

  const points: PcaPoint[] = norm.slice(0, 300).map((row, idx) => {
    let p1 = 0;
    let p2 = 0;
    for (let j = 0; j < d; j++) {
      p1 += row[j] * pc1.eigenvector[j];
      p2 += row[j] * pc2.eigenvector[j];
    }
    const segVal = segmentColumn ? String(rawRows[idx]?.[segmentColumn] ?? 'Unknown') : 'All Rows';
    return {
      rowId: rowIds[idx],
      pc1: Number(p1.toFixed(3)),
      pc2: Number(p2.toFixed(3)),
      segment: segVal,
    };
  });

  const loadings = features
    .map((feature, j) => ({
      feature,
      pc1: Number(pc1.eigenvector[j].toFixed(3)),
      pc2: Number(pc2.eigenvector[j].toFixed(3)),
      magnitude: Number(Math.hypot(pc1.eigenvector[j], pc2.eigenvector[j]).toFixed(3)),
    }))
    .sort((a, b) => b.magnitude - a.magnitude);

  return {
    features,
    points,
    explainedVarianceRatio: [Number((var1 * 100).toFixed(1)), Number((var2 * 100).toFixed(1))],
    totalVarianceCaptured: Number(((var1 + var2) * 100).toFixed(1)),
    loadings,
  };
}

// --- 5. AUTOMATED FEATURE ENGINEERING SYNTHESIZER ---
function pearsonR(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 3) return 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma;
    const xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  const denom = Math.sqrt(da * db);
  return denom > 1e-12 ? num / denom : 0;
}

export function synthesizeEngineeredFeatures(
  table: UserTable,
  numericCols: string[],
  targetCol: string
): EngineeredFeatureCandidate[] {
  const featureCols = numericCols.filter((c) => c !== targetCol).slice(0, 8);
  if (featureCols.length < 1) return [];

  const { X, y } = extractNumericDataset(table, featureCols, targetCol);
  if (X.length < 5) return [];

  const baseAbsR: Record<string, number> = {};
  featureCols.forEach((col, j) => {
    baseAbsR[col] = Math.abs(pearsonR(X.map((r) => r[j]), y));
  });

  const candidates: EngineeredFeatureCandidate[] = [];

  // Unary transforms: log1p & squared
  featureCols.forEach((col, j) => {
    const vals = X.map((r) => r[j]);
    const minVal = Math.min(...vals);
    if (minVal >= 0) {
      const logVals = vals.map((v) => Math.log1p(v));
      const r = pearsonR(logVals, y);
      candidates.push({
        id: `log_${col}`,
        name: `log1p_${col}`,
        formula: `ln(1 + ${col})`,
        kind: 'log1p',
        sourceCols: [col],
        correlationWithTarget: Number(r.toFixed(4)),
        absGainOverBestSource: Number((Math.abs(r) - baseAbsR[col]).toFixed(4)),
        previewValues: logVals.slice(0, 5).map((v) => Number(v.toFixed(3))),
      });
    }
    const sqVals = vals.map((v) => v * v);
    const rSq = pearsonR(sqVals, y);
    candidates.push({
      id: `sq_${col}`,
      name: `${col}_sq`,
      formula: `${col}²`,
      kind: 'squared',
      sourceCols: [col],
      correlationWithTarget: Number(rSq.toFixed(4)),
      absGainOverBestSource: Number((Math.abs(rSq) - baseAbsR[col]).toFixed(4)),
      previewValues: sqVals.slice(0, 5).map((v) => Number(v.toFixed(3))),
    });
  });

  // Pairwise interactions: products & safe ratios
  for (let i = 0; i < featureCols.length; i++) {
    for (let j = i + 1; j < featureCols.length; j++) {
      const cA = featureCols[i];
      const cB = featureCols[j];
      const bestBase = Math.max(baseAbsR[cA], baseAbsR[cB]);

      const prodVals = X.map((r) => r[i] * r[j]);
      const rProd = pearsonR(prodVals, y);
      candidates.push({
        id: `prod_${cA}_${cB}`,
        name: `${cA}_x_${cB}`,
        formula: `${cA} * ${cB}`,
        kind: 'product',
        sourceCols: [cA, cB],
        correlationWithTarget: Number(rProd.toFixed(4)),
        absGainOverBestSource: Number((Math.abs(rProd) - bestBase).toFixed(4)),
        previewValues: prodVals.slice(0, 5).map((v) => Number(v.toFixed(3))),
      });

      const ratioVals = X.map((r) => (Math.abs(r[j]) > 1e-6 ? r[i] / r[j] : 0));
      const rRatio = pearsonR(ratioVals, y);
      candidates.push({
        id: `ratio_${cA}_${cB}`,
        name: `${cA}_per_${cB}`,
        formula: `${cA} / ${cB}`,
        kind: 'ratio',
        sourceCols: [cA, cB],
        correlationWithTarget: Number(rRatio.toFixed(4)),
        absGainOverBestSource: Number((Math.abs(rRatio) - bestBase).toFixed(4)),
        previewValues: ratioVals.slice(0, 5).map((v) => Number(v.toFixed(3))),
      });
    }
  }

  return candidates
    .filter((c) => Number.isFinite(c.correlationWithTarget))
    .sort((a, b) => Math.abs(b.correlationWithTarget) - Math.abs(a.correlationWithTarget))
    .slice(0, 12);
}

export function materializeEngineeredTable(
  baseTable: UserTable,
  selected: EngineeredFeatureCandidate[]
): UserTable {
  const newCols = [...baseTable.columns];
  const existingNames = new Set(newCols.map((c) => c.name));
  const activeSelected = selected.filter((s) => !existingNames.has(s.name));
  activeSelected.forEach((s) => newCols.push({ name: s.name, type: 'number' }));

  const newRows: DataRecord[] = baseTable.rows.map((row) => {
    const next: DataRecord = { ...row };
    for (const feat of activeSelected) {
      const a = Number(row[feat.sourceCols[0]]);
      const b = feat.sourceCols[1] ? Number(row[feat.sourceCols[1]]) : 0;
      let val: number | null = null;
      if (Number.isFinite(a)) {
        if (feat.kind === 'log1p' && a >= 0) val = Number(Math.log1p(a).toFixed(4));
        else if (feat.kind === 'squared') val = Number((a * a).toFixed(4));
        else if (feat.kind === 'product' && Number.isFinite(b)) val = Number((a * b).toFixed(4));
        else if (feat.kind === 'ratio' && Number.isFinite(b) && Math.abs(b) > 1e-6) {
          val = Number((a / b).toFixed(4));
        }
      }
      next[feat.name] = val as CellValue;
    }
    return next;
  });

  const now = new Date().toISOString();
  return {
    id: generateId('tbl'),
    name: `${baseTable.name} (+${activeSelected.length} Engineered)`,
    description: `Materialized with ${activeSelected.map((s) => s.formula).join(', ')}`,
    source: 'manual',
    columns: newCols,
    rows: newRows,
    createdAt: now,
    updatedAt: now,
  };
}

// --- 6. DISTRIBUTION DRIFT (PSI & KS-STATISTIC) ---
function computeKsStatistic(a: number[], b: number[]): number {
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  let i = 0;
  let j = 0;
  let maxDiff = 0;
  while (i < sa.length && j < sb.length) {
    if (sa[i] <= sb[j]) i++;
    else j++;
    const cdfA = i / sa.length;
    const cdfB = j / sb.length;
    maxDiff = Math.max(maxDiff, Math.abs(cdfA - cdfB));
  }
  return maxDiff;
}

export function computeDriftAnalysis(
  baselineTable: UserTable,
  comparisonTable?: UserTable | null
): DriftAnalysisResult {
  const isTableCompare = Boolean(comparisonTable && comparisonTable.id !== baselineTable.id);
  let baseRows: DataRecord[];
  let currRows: DataRecord[];
  let baselineLabel: string;
  let currentLabel: string;

  if (isTableCompare && comparisonTable) {
    baseRows = baselineTable.rows;
    currRows = comparisonTable.rows;
    baselineLabel = baselineTable.name;
    currentLabel = comparisonTable.name;
  } else {
    const mid = Math.floor(baselineTable.rows.length / 2);
    if (mid < 3) {
      throw new Error('At least 6 rows are needed for Early-vs-Recent cohort drift detection.');
    }
    baseRows = baselineTable.rows.slice(0, mid);
    currRows = baselineTable.rows.slice(mid);
    baselineLabel = `${baselineTable.name} (First Half)`;
    currentLabel = `${baselineTable.name} (Recent Half)`;
  }

  const numericCols = baselineTable.columns
    .filter((c) => c.type === 'number')
    .map((c) => c.name)
    .filter((col) => !isTableCompare || comparisonTable!.columns.some((c) => c.name === col && c.type === 'number'));

  const metrics: FeatureDriftMetric[] = [];

  for (const col of numericCols.slice(0, 10)) {
    const a = baseRows
      .map((r) => Number(r[col]))
      .filter((v) => Number.isFinite(v));
    const b = currRows
      .map((r) => Number(r[col]))
      .filter((v) => Number.isFinite(v));
    if (a.length < 3 || b.length < 3) continue;

    const minV = Math.min(...a, ...b);
    const maxV = Math.max(...a, ...b);
    const span = maxV - minV || 1;
    const binCount = 6;
    const baseCounts = new Array<number>(binCount).fill(0);
    const currCounts = new Array<number>(binCount).fill(0);

    for (const v of a) {
      const idx = Math.min(binCount - 1, Math.floor(((v - minV) / span) * binCount));
      baseCounts[idx]++;
    }
    for (const v of b) {
      const idx = Math.min(binCount - 1, Math.floor(((v - minV) / span) * binCount));
      currCounts[idx]++;
    }

    let psi = 0;
    const bins = baseCounts.map((bc, idx) => {
      const p = Math.max(0.0001, bc / a.length);
      const q = Math.max(0.0001, currCounts[idx] / b.length);
      psi += (q - p) * Math.log(q / p);
      const lo = minV + (idx * span) / binCount;
      const hi = minV + ((idx + 1) * span) / binCount;
      return {
        label: `${lo.toFixed(1)}–${hi.toFixed(1)}`,
        baselinePct: Number(((bc / a.length) * 100).toFixed(1)),
        currentPct: Number(((currCounts[idx] / b.length) * 100).toFixed(1)),
      };
    });

    const ks = computeKsStatistic(a, b);
    const baseMean = a.reduce((x, y) => x + y, 0) / a.length;
    const currMean = b.reduce((x, y) => x + y, 0) / b.length;
    const meanShiftPct = Math.abs(baseMean) > 1e-9 ? ((currMean - baseMean) / Math.abs(baseMean)) * 100 : 0;

    const status: FeatureDriftMetric['status'] =
      psi >= 0.25 || ks >= 0.3 ? 'severe_drift' : psi >= 0.1 || ks >= 0.18 ? 'moderate_drift' : 'stable';

    metrics.push({
      column: col,
      psi: Number(psi.toFixed(4)),
      ksStatistic: Number(ks.toFixed(4)),
      baselineMean: Number(baseMean.toFixed(3)),
      currentMean: Number(currMean.toFixed(3)),
      meanShiftPct: Number(meanShiftPct.toFixed(1)),
      status,
      bins,
    });
  }

  metrics.sort((x, y) => y.psi - x.psi);
  const maxPsi = metrics[0]?.psi ?? 0;
  const overallStatus: DriftAnalysisResult['overallStatus'] =
    metrics.some((m) => m.status === 'severe_drift')
      ? 'severe_drift'
      : metrics.some((m) => m.status === 'moderate_drift')
      ? 'moderate_drift'
      : 'stable';

  return {
    comparisonMode: isTableCompare ? 'table_comparison' : 'temporal_split',
    baselineLabel,
    currentLabel,
    baselineRows: baseRows.length,
    currentRows: currRows.length,
    overallStatus,
    maxPsi,
    metrics,
  };
}

// --- 7. WELCH'S TWO-SAMPLE T-TEST (A/B EXPERIMENT ANALYZER) ---
function erfApprox(x: number): number {
  const sign = x >= 0 ? 1 : -1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

export function computeWelchABTest(
  table: UserTable,
  groupColumn: string,
  metricColumn: string,
  groupALabel: string,
  groupBLabel: string
): WelchABTestResult {
  const valsA: number[] = [];
  const valsB: number[] = [];

  for (const row of table.rows) {
    const g = String(row[groupColumn] ?? '');
    const m = Number(row[metricColumn]);
    if (!Number.isFinite(m)) continue;
    if (g === groupALabel) valsA.push(m);
    else if (g === groupBLabel) valsB.push(m);
  }

  if (valsA.length < 2 || valsB.length < 2) {
    throw new Error('Both cohorts need at least 2 numeric observations for Welch’s t-test.');
  }

  const nA = valsA.length;
  const nB = valsB.length;
  const meanA = valsA.reduce((a, b) => a + b, 0) / nA;
  const meanB = valsB.reduce((a, b) => a + b, 0) / nB;
  const varA = valsA.reduce((a, b) => a + (b - meanA) ** 2, 0) / (nA - 1);
  const varB = valsB.reduce((a, b) => a + (b - meanB) ** 2, 0) / (nB - 1);
  const stdA = Math.sqrt(varA);
  const stdB = Math.sqrt(varB);

  const se = Math.sqrt(varA / nA + varB / nB) || 1e-9;
  const diff = meanB - meanA;
  const tStat = diff / se;

  const dfNum = (varA / nA + varB / nB) ** 2;
  const dfDen =
    (varA / nA) ** 2 / Math.max(1, nA - 1) + (varB / nB) ** 2 / Math.max(1, nB - 1) || 1;
  const df = dfNum / dfDen;

  // Normal-adjusted p-value approximation (accurate for moderate-large df, conservative for small df)
  const zEff = Math.abs(tStat) * Math.sqrt(df / (df + 2));
  const pValue = Math.max(0.0001, Math.min(1, 1 - erfApprox(zEff / Math.SQRT2)));
  const pooledStd = Math.sqrt(((nA - 1) * varA + (nB - 1) * varB) / Math.max(1, nA + nB - 2)) || 1;
  const cohensD = diff / pooledStd;
  const liftPct = Math.abs(meanA) > 1e-9 ? (diff / Math.abs(meanA)) * 100 : 0;

  return {
    metricColumn,
    groupColumn,
    groupALabel,
    groupBLabel,
    nA,
    nB,
    meanA: Number(meanA.toFixed(4)),
    meanB: Number(meanB.toFixed(4)),
    stdA: Number(stdA.toFixed(4)),
    stdB: Number(stdB.toFixed(4)),
    liftPct: Number(liftPct.toFixed(2)),
    tStatistic: Number(tStat.toFixed(4)),
    degreesOfFreedom: Number(df.toFixed(1)),
    pValue: Number(pValue.toFixed(4)),
    cohensD: Number(cohensD.toFixed(3)),
    ci95Low: Number((diff - 1.96 * se).toFixed(4)),
    ci95High: Number((diff + 1.96 * se).toFixed(4)),
    significantAt05: pValue < 0.05,
  };
}
