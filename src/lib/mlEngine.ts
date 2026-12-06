import type { CellValue, TrainedMLModel, UserTable } from '../types/data';
import { generateId } from './analytics';

function extractNumericMatrix(
  table: UserTable,
  features: string[],
  target?: string
): { X: number[][]; y: number[]; rowIds: string[] } {
  const X: number[][] = [];
  const y: number[] = [];
  const rowIds: string[] = [];

  for (const row of table.rows) {
    const featVec: number[] = [];
    let valid = true;
    for (const f of features) {
      const val = row[f];
      const num = typeof val === 'number' ? val : Number(val);
      if (val === null || val === undefined || val === '' || !Number.isFinite(num)) {
        valid = false;
        break;
      }
      featVec.push(num);
    }
    if (!valid) continue;

    if (target) {
      const tVal = row[target];
      const tNum = typeof tVal === 'number' ? tVal : Number(tVal);
      if (tVal === null || tVal === undefined || tVal === '' || !Number.isFinite(tNum)) {
        continue;
      }
      y.push(tNum);
    }
    X.push(featVec);
    rowIds.push(row._id);
  }

  return { X, y, rowIds };
}

function standardizeFeatures(X: number[][]): { normalized: number[][]; means: number[]; stds: number[] } {
  const n = X.length;
  const d = X[0].length;
  const means = new Array<number>(d).fill(0);
  const stds = new Array<number>(d).fill(1);

  for (let j = 0; j < d; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += X[i][j];
    means[j] = s / n;

    let v = 0;
    for (let i = 0; i < n; i++) v += (X[i][j] - means[j]) ** 2;
    const sd = Math.sqrt(v / n);
    stds[j] = sd > 1e-9 ? sd : 1;
  }

  const normalized = X.map((row) => row.map((val, j) => (val - means[j]) / stds[j]));
  return { normalized, means, stds };
}

function deterministicShuffleIndices(n: number): number[] {
  const idx = Array.from({ length: n }, (_, i) => i);
  let seed = 1337;
  for (let i = n - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    const j = seed % (i + 1);
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

// Solve linear system A * w = b via Gaussian elimination with partial pivoting
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[maxRow][col])) {
        maxRow = row;
      }
    }
    [M[col], M[maxRow]] = [M[maxRow], M[col]];

    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-12) continue;

    for (let j = col; j <= n; j++) M[col][j] /= pivot;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => (Number.isFinite(row[n]) ? row[n] : 0));
}

function computeRegressionMetrics(actual: number[], predicted: number[]): { r2: number; rmse: number; mae: number } {
  const n = actual.length;
  if (n === 0) return { r2: 0, rmse: 0, mae: 0 };
  const meanY = actual.reduce((a, b) => a + b, 0) / n;
  let ssRes = 0;
  let ssTot = 0;
  let absErr = 0;

  for (let i = 0; i < n; i++) {
    const err = actual[i] - predicted[i];
    ssRes += err * err;
    ssTot += (actual[i] - meanY) ** 2;
    absErr += Math.abs(err);
  }

  const rmse = Math.sqrt(ssRes / n);
  const mae = absErr / n;
  const r2 = ssTot > 1e-12 ? 1 - ssRes / ssTot : 0;
  return {
    r2: Number(r2.toFixed(4)),
    rmse: Number(rmse.toFixed(4)),
    mae: Number(mae.toFixed(4)),
  };
}

// 1. Multiple Linear Regression (Ridge-stabilized Ordinary Least Squares)
export function trainLinearRegression(
  table: UserTable,
  features: string[],
  target: string,
  trainRatio = 0.8
): TrainedMLModel {
  if (features.length === 0) {
    throw new Error('Select at least one numeric feature column to train Linear Regression.');
  }
  const { X, y } = extractNumericMatrix(table, features, target);
  if (X.length < 5) {
    throw new Error('At least 5 complete numeric rows are required to train Linear Regression.');
  }

  const { normalized, means, stds } = standardizeFeatures(X);
  const indices = deterministicShuffleIndices(X.length);
  const splitIdx = Math.max(3, Math.min(X.length - 1, Math.floor(X.length * trainRatio)));
  const trainIdx = indices.slice(0, splitIdx);
  const testIdx = indices.slice(splitIdx);

  const d = features.length;
  const lambda = 1e-4; // tiny ridge term for numerical stability
  // Design matrix with bias column at index d
  const size = d + 1;
  const XtX = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const Xty = new Array<number>(size).fill(0);

  for (const i of trainIdx) {
    const row = [...normalized[i], 1];
    for (let r = 0; r < size; r++) {
      Xty[r] += row[r] * y[i];
      for (let c = 0; c < size; c++) {
        XtX[r][c] += row[r] * row[c];
      }
    }
  }
  for (let r = 0; r < d; r++) XtX[r][r] += lambda;

  const params = solveLinearSystem(XtX, Xty);
  const weights = params.slice(0, d);
  const bias = params[d];

  const evalSet = testIdx.length >= 2 ? testIdx : trainIdx;
  const actuals = evalSet.map((i) => y[i]);
  const preds = evalSet.map((i) => {
    let sum = bias;
    for (let j = 0; j < d; j++) sum += normalized[i][j] * weights[j];
    return sum;
  });

  const metrics = computeRegressionMetrics(actuals, preds);

  return {
    id: generateId('ml'),
    name: `Linear Regression -> ${target}`,
    tableId: table.id,
    tableName: table.name,
    algorithm: 'linear_regression',
    features,
    target,
    trainedAt: new Date().toISOString(),
    sampleCount: X.length,
    trainCount: trainIdx.length,
    testCount: testIdx.length,
    metrics,
    featureWeights: features.map((f, idx) => ({
      feature: f,
      weight: Number(weights[idx].toFixed(4)),
    })),
    predictionsPreview: actuals.slice(0, 60).map((act, i) => ({
      index: i + 1,
      actual: Number(act.toFixed(4)),
      predicted: Number(preds[i].toFixed(4)),
    })),
    inferenceArtifact: {
      type: 'linear',
      means,
      stds,
      linearWeights: weights,
      linearBias: bias,
    },
  };
}

// 2. Deep Learning: Multi-Layer Perceptron (MLP) Neural Network with Backpropagation
export function trainNeuralNetworkMLP(
  table: UserTable,
  features: string[],
  target: string,
  options: { hiddenUnits: number; epochs: number; learningRate: number }
): TrainedMLModel {
  if (features.length === 0) {
    throw new Error('Select at least one numeric feature column to train the MLP Neural Network.');
  }
  const { X, y } = extractNumericMatrix(table, features, target);
  if (X.length < 6) {
    throw new Error('At least 6 complete numeric rows are required to train the MLP Neural Network.');
  }

  const uniqueY = new Set(y);
  const isBinary = uniqueY.size === 2 && uniqueY.has(0) && uniqueY.has(1);

  const { normalized, means, stds } = standardizeFeatures(X);
  let targetMean = 0;
  let targetStd = 1;
  let yNorm = y;
  if (!isBinary) {
    targetMean = y.reduce((a, b) => a + b, 0) / y.length;
    const tVar = y.reduce((a, b) => a + (b - targetMean) ** 2, 0) / y.length;
    targetStd = Math.sqrt(tVar) > 1e-9 ? Math.sqrt(tVar) : 1;
    yNorm = y.map((v) => (v - targetMean) / targetStd);
  }

  const indices = deterministicShuffleIndices(X.length);
  const splitIdx = Math.max(4, Math.min(X.length - 2, Math.floor(X.length * 0.8)));
  const trainIdx = indices.slice(0, splitIdx);
  const testIdx = indices.slice(splitIdx);

  const inputDim = features.length;
  const h1 = Math.max(4, Math.min(32, options.hiddenUnits));
  const h2 = Math.max(3, Math.floor(h1 / 2));
  const layerDims = [inputDim, h1, h2, 1];

  // Deterministic He/Xavier initialization
  let seed = 4242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296 - 0.5;
  };

  const layers: { weights: number[][]; biases: number[] }[] = [];
  for (let l = 0; l < layerDims.length - 1; l++) {
    const inSize = layerDims[l];
    const outSize = layerDims[l + 1];
    const scale = Math.sqrt(2 / inSize);
    const weights = Array.from({ length: outSize }, () =>
      Array.from({ length: inSize }, () => rand() * scale)
    );
    const biases = new Array<number>(outSize).fill(0);
    layers.push({ weights, biases });
  }

  const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
  const relu = (z: number) => (z > 0 ? z : 0.01 * z); // LeakyReLU prevents dead neurons
  const reluDeriv = (z: number) => (z > 0 ? 1 : 0.01);

  const forward = (input: number[]) => {
    const activations: number[][] = [input];
    const preActs: number[][] = [];

    let curr = input;
    for (let l = 0; l < layers.length; l++) {
      const { weights, biases } = layers[l];
      const z = weights.map((wRow, i) => {
        let sum = biases[i];
        for (let j = 0; j < curr.length; j++) sum += wRow[j] * curr[j];
        return sum;
      });
      preActs.push(z);
      const isLast = l === layers.length - 1;
      const a = z.map((val) => {
        if (!isLast) return relu(val);
        return isBinary ? sigmoid(val) : val;
      });
      activations.push(a);
      curr = a;
    }
    return { activations, preActs, out: curr[0] };
  };

  const epochs = Math.max(20, Math.min(250, options.epochs));
  const lr = Math.max(0.0005, Math.min(0.1, options.learningRate));
  const lossHistory: { epoch: number; trainLoss: number; valLoss: number }[] = [];

  for (let epoch = 1; epoch <= epochs; epoch++) {
    // Mini-batch / full-batch gradient accumulation
    const dW = layers.map((l) => l.weights.map((row) => row.map(() => 0)));
    const dB = layers.map((l) => l.biases.map(() => 0));
    let trainLossSum = 0;

    for (const idx of trainIdx) {
      const { activations, preActs, out } = forward(normalized[idx]);
      const targetVal = yNorm[idx];
      const diff = out - targetVal;

      if (isBinary) {
        const clipped = Math.max(1e-7, Math.min(1 - 1e-7, out));
        trainLossSum += -(targetVal * Math.log(clipped) + (1 - targetVal) * Math.log(1 - clipped));
      } else {
        trainLossSum += diff * diff;
      }

      // Output delta
      let delta = [isBinary ? diff : 2 * diff];

      for (let l = layers.length - 1; l >= 0; l--) {
        const prevAct = activations[l];
        for (let i = 0; i < layers[l].weights.length; i++) {
          dB[l][i] += delta[i];
          for (let j = 0; j < prevAct.length; j++) {
            dW[l][i][j] += delta[i] * prevAct[j];
          }
        }
        if (l > 0) {
          const nextDelta = new Array<number>(prevAct.length).fill(0);
          for (let j = 0; j < prevAct.length; j++) {
            let s = 0;
            for (let i = 0; i < layers[l].weights.length; i++) {
              s += layers[l].weights[i][j] * delta[i];
            }
            nextDelta[j] = s * reluDeriv(preActs[l - 1][j]);
          }
          delta = nextDelta;
        }
      }
    }

    const invN = 1 / trainIdx.length;
    for (let l = 0; l < layers.length; l++) {
      for (let i = 0; i < layers[l].weights.length; i++) {
        const biasGrad = Math.max(-5, Math.min(5, dB[l][i] * invN));
        layers[l].biases[i] -= lr * biasGrad;
        for (let j = 0; j < layers[l].weights[i].length; j++) {
          const grad = Math.max(-5, Math.min(5, dW[l][i][j] * invN));
          layers[l].weights[i][j] -= lr * grad;
        }
      }
    }

    if (epoch === 1 || epoch % Math.max(1, Math.floor(epochs / 25)) === 0 || epoch === epochs) {
      let valLossSum = 0;
      for (const idx of testIdx) {
        const { out } = forward(normalized[idx]);
        const tv = yNorm[idx];
        if (isBinary) {
          const clipped = Math.max(1e-7, Math.min(1 - 1e-7, out));
          valLossSum += -(tv * Math.log(clipped) + (1 - tv) * Math.log(1 - clipped));
        } else {
          valLossSum += (out - tv) ** 2;
        }
      }
      const tLoss = trainLossSum / trainIdx.length;
      const vLoss = valLossSum / Math.max(1, testIdx.length);
      lossHistory.push({
        epoch,
        trainLoss: Number.isFinite(tLoss) ? Number(tLoss.toFixed(4)) : 0,
        valLoss: Number.isFinite(vLoss) ? Number(vLoss.toFixed(4)) : 0,
      });
    }
  }

  const evalSet = testIdx.length >= 2 ? testIdx : trainIdx;
  const actuals = evalSet.map((i) => y[i]);
  const preds = evalSet.map((i) => {
    const rawOut = forward(normalized[i]).out;
    return isBinary ? rawOut : rawOut * targetStd + targetMean;
  });

  const regMetrics = computeRegressionMetrics(actuals, preds);
  let accuracy: number | undefined;
  if (isBinary) {
    const correct = actuals.filter((a, i) => (preds[i] >= 0.5 ? 1 : 0) === a).length;
    accuracy = Number(((correct / actuals.length) * 100).toFixed(1));
  }

  // Approximate first-layer input importance
  const featureWeights = features.map((f, j) => {
    const importance =
      layers[0].weights.reduce((acc, wRow) => acc + Math.abs(wRow[j]), 0) / layers[0].weights.length;
    return { feature: f, weight: Number(importance.toFixed(4)) };
  });

  return {
    id: generateId('dl'),
    name: `Deep MLP (${h1}-${h2}-1) -> ${target}`,
    tableId: table.id,
    tableName: table.name,
    algorithm: 'neural_network_mlp',
    features,
    target,
    trainedAt: new Date().toISOString(),
    sampleCount: X.length,
    trainCount: trainIdx.length,
    testCount: testIdx.length,
    metrics: {
      ...(isBinary ? { accuracy } : regMetrics),
      finalLoss: lossHistory[lossHistory.length - 1]?.valLoss,
    },
    lossHistory,
    featureWeights,
    predictionsPreview: actuals.slice(0, 60).map((act, i) => ({
      index: i + 1,
      actual: Number(act.toFixed(4)),
      predicted: Number(preds[i].toFixed(4)),
    })),
    inferenceArtifact: {
      type: 'mlp',
      means,
      stds,
      targetMean,
      targetStd,
      isBinaryClassification: isBinary,
      mlpLayers: layers,
    },
  };
}

// 3. K-Means++ Unsupervised Clustering
export function trainKMeansClustering(table: UserTable, features: string[], kInput: number): TrainedMLModel {
  if (features.length === 0) {
    throw new Error('Select at least one numeric feature column for K-Means++ clustering.');
  }
  const { X } = extractNumericMatrix(table, features);
  const k = Math.max(2, Math.min(8, Math.floor(kInput)));
  if (X.length < k + 2) {
    throw new Error(`At least ${k + 2} complete numeric rows are required for K=${k} clustering.`);
  }

  const { normalized, means, stds } = standardizeFeatures(X);
  const n = normalized.length;
  const d = features.length;

  const distSq = (a: number[], b: number[]) => {
    let s = 0;
    for (let j = 0; j < a.length; j++) s += (a[j] - b[j]) ** 2;
    return s;
  };

  // K-Means++ deterministic centroid initialization
  const centroids: number[][] = [[...normalized[0]]];
  for (let c = 1; c < k; c++) {
    let bestIdx = 0;
    let bestDist = -1;
    for (let i = 0; i < n; i++) {
      let minD = Infinity;
      for (const cent of centroids) {
        const d2 = distSq(normalized[i], cent);
        if (d2 < minD) minD = d2;
      }
      if (minD > bestDist) {
        bestDist = minD;
        bestIdx = i;
      }
    }
    centroids.push([...normalized[bestIdx]]);
  }

  const assignments = new Array<number>(n).fill(0);
  for (let iter = 0; iter < 40; iter++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d2 = distSq(normalized[i], centroids[c]);
        if (d2 < bestD) {
          bestD = d2;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
    }
    if (!changed) break;

    for (let c = 0; c < k; c++) {
      const sum = new Array<number>(d).fill(0);
      let count = 0;
      for (let i = 0; i < n; i++) {
        if (assignments[i] === c) {
          for (let j = 0; j < d; j++) sum[j] += normalized[i][j];
          count++;
        }
      }
      if (count > 0) {
        centroids[c] = sum.map((s) => s / count);
      }
    }
  }

  let inertia = 0;
  for (let i = 0; i < n; i++) {
    inertia += distSq(normalized[i], centroids[assignments[i]]);
  }

  // Approximate Silhouette score on up to 150 points
  const sampleLimit = Math.min(n, 150);
  let silSum = 0;
  for (let i = 0; i < sampleLimit; i++) {
    const ci = assignments[i];
    let aSum = 0;
    let aCnt = 0;
    const bSums = new Map<number, { sum: number; cnt: number }>();

    for (let j = 0; j < sampleLimit; j++) {
      if (i === j) continue;
      const dist = Math.sqrt(distSq(normalized[i], normalized[j]));
      if (assignments[j] === ci) {
        aSum += dist;
        aCnt++;
      } else {
        const entry = bSums.get(assignments[j]) || { sum: 0, cnt: 0 };
        entry.sum += dist;
        entry.cnt++;
        bSums.set(assignments[j], entry);
      }
    }
    const a = aCnt > 0 ? aSum / aCnt : 0;
    let b = Infinity;
    for (const entry of bSums.values()) {
      const avg = entry.sum / entry.cnt;
      if (avg < b) b = avg;
    }
    if (Number.isFinite(b) && Math.max(a, b) > 0) {
      silSum += (b - a) / Math.max(a, b);
    }
  }
  const silhouette = Number((silSum / sampleLimit).toFixed(4));

  const clusterSummary = centroids.map((cent, c) => {
    const count = assignments.filter((a) => a === c).length;
    const origCentroid: Record<string, number> = {};
    features.forEach((f, j) => {
      origCentroid[f] = Number((cent[j] * stds[j] + means[j]).toFixed(3));
    });
    return { cluster: c + 1, count, centroid: origCentroid };
  });

  const clusterPoints = X.slice(0, 250).map((row, idx) => ({
    x: Number(row[0].toFixed(3)),
    y: Number((row[1] ?? row[0]).toFixed(3)),
    cluster: assignments[idx] + 1,
  }));

  return {
    id: generateId('km'),
    name: `K-Means++ (K=${k})`,
    tableId: table.id,
    tableName: table.name,
    algorithm: 'kmeans_clustering',
    features,
    trainedAt: new Date().toISOString(),
    sampleCount: n,
    trainCount: n,
    testCount: 0,
    metrics: {
      inertia: Number(inertia.toFixed(2)),
      silhouette,
    },
    clusterSummary,
    clusterPoints,
    inferenceArtifact: {
      type: 'kmeans',
      means,
      stds,
      centroids,
    },
  };
}

// 4. Multivariate Statistical Anomaly Isolation
export function trainAnomalyIsolation(table: UserTable, features: string[], thresholdZ = 2.4): TrainedMLModel {
  if (features.length === 0) {
    throw new Error('Select at least one numeric feature column for Anomaly Detection.');
  }
  const { X, rowIds } = extractNumericMatrix(table, features);
  if (X.length < 5) {
    throw new Error('At least 5 complete numeric rows are required for Anomaly Detection.');
  }
  const { normalized } = standardizeFeatures(X);
  const rowMap = new Map(table.rows.map((r) => [r._id, r]));

  const anomalyRecords: { rowId: string; score: number; record: Record<string, CellValue> }[] = [];
  for (let i = 0; i < normalized.length; i++) {
    // RMS Euclidean distance in standardized feature space
    const rmsZ = Math.sqrt(normalized[i].reduce((s, v) => s + v * v, 0) / features.length);
    if (rmsZ >= thresholdZ) {
      const fullRec = rowMap.get(rowIds[i]);
      if (fullRec) {
        const { _id, ...clean } = fullRec;
        anomalyRecords.push({
          rowId: _id,
          score: Number(rmsZ.toFixed(3)),
          record: clean,
        });
      }
    }
  }
  anomalyRecords.sort((a, b) => b.score - a.score);

  return {
    id: generateId('anom'),
    name: `Multivariate Anomaly Scan (Z >= ${thresholdZ})`,
    tableId: table.id,
    tableName: table.name,
    algorithm: 'anomaly_isolation',
    features,
    trainedAt: new Date().toISOString(),
    sampleCount: X.length,
    trainCount: X.length,
    testCount: 0,
    metrics: {
      anomalyCount: anomalyRecords.length,
      anomalyRate: Number(((anomalyRecords.length / X.length) * 100).toFixed(2)),
    },
    anomalyRecords: anomalyRecords.slice(0, 50),
  };
}

// 5. Gradient Boosted Decision Stumps (GBDT Ensemble Regressor for Big Data Tabular Systems)
export function trainGradientBoostedTrees(
  table: UserTable,
  features: string[],
  target: string,
  options: { estimators?: number; learningRate?: number; trainRatio?: number } = {}
): TrainedMLModel {
  if (features.length === 0) {
    throw new Error('Select at least one numeric feature column to train Gradient Boosted Trees.');
  }
  const { X, y } = extractNumericMatrix(table, features, target);
  if (X.length < 6) {
    throw new Error('At least 6 complete numeric rows are required to train Gradient Boosted Trees.');
  }

  const estimators = Math.max(10, Math.min(120, options.estimators ?? 45));
  const learningRate = Math.max(0.02, Math.min(0.4, options.learningRate ?? 0.12));
  const trainRatio = options.trainRatio ?? 0.8;

  const { normalized, means, stds } = standardizeFeatures(X);
  const indices = deterministicShuffleIndices(X.length);
  const splitIdx = Math.max(4, Math.min(X.length - 1, Math.floor(X.length * trainRatio)));
  const trainIdx = indices.slice(0, splitIdx);
  const testIdx = indices.slice(splitIdx);
  const evalSet = testIdx.length >= 2 ? testIdx : trainIdx;

  const basePred = trainIdx.reduce((sum, i) => sum + y[i], 0) / trainIdx.length;
  const trainPreds = new Map<number, number>();
  const evalPreds = new Map<number, number>();
  for (const i of trainIdx) trainPreds.set(i, basePred);
  for (const i of evalSet) evalPreds.set(i, basePred);

  const d = features.length;
  const featureGain = new Array<number>(d).fill(0);
  const stumps: {
    featureIndex: number;
    threshold: number;
    leftValue: number;
    rightValue: number;
  }[] = [];
  const lossHistory: { epoch: number; trainLoss: number; valLoss: number }[] = [];

  for (let m = 0; m < estimators; m++) {
    let bestLoss = Infinity;
    let bestFeature = 0;
    let bestThreshold = 0;
    let bestLeft = 0;
    let bestRight = 0;

    // Precompute residuals for training indices
    const residuals = trainIdx.map((i) => y[i] - (trainPreds.get(i) ?? basePred));
    const totalResidVar = residuals.reduce((s, r) => s + r * r, 0);

    for (let f = 0; f < d; f++) {
      // Sample up to 16 quantile candidate split thresholds per feature for fast Big Data scaling
      const colVals = trainIdx.map((i) => normalized[i][f]).sort((a, b) => a - b);
      const step = Math.max(1, Math.floor(colVals.length / 16));
      for (let k = step; k < colVals.length; k += step) {
        const thresh = (colVals[k - 1] + colVals[k]) / 2;
        let lSum = 0;
        let lCnt = 0;
        let rSum = 0;
        let rCnt = 0;
        for (let idxPos = 0; idxPos < trainIdx.length; idxPos++) {
          const i = trainIdx[idxPos];
          const r = residuals[idxPos];
          if (normalized[i][f] <= thresh) {
            lSum += r;
            lCnt += 1;
          } else {
            rSum += r;
            rCnt += 1;
          }
        }
        if (lCnt === 0 || rCnt === 0) continue;
        const lMean = lSum / lCnt;
        const rMean = rSum / rCnt;

        let sse = 0;
        for (let idxPos = 0; idxPos < trainIdx.length; idxPos++) {
          const i = trainIdx[idxPos];
          const r = residuals[idxPos];
          const diff = normalized[i][f] <= thresh ? r - lMean : r - rMean;
          sse += diff * diff;
        }
        if (sse < bestLoss) {
          bestLoss = sse;
          bestFeature = f;
          bestThreshold = thresh;
          bestLeft = lMean;
          bestRight = rMean;
        }
      }
    }

    const gain = Math.max(0, totalResidVar - bestLoss);
    featureGain[bestFeature] += gain;
    stumps.push({
      featureIndex: bestFeature,
      threshold: bestThreshold,
      leftValue: bestLeft,
      rightValue: bestRight,
    });

    for (const i of trainIdx) {
      const delta = normalized[i][bestFeature] <= bestThreshold ? bestLeft : bestRight;
      trainPreds.set(i, (trainPreds.get(i) ?? basePred) + learningRate * delta);
    }
    for (const i of evalSet) {
      const delta = normalized[i][bestFeature] <= bestThreshold ? bestLeft : bestRight;
      evalPreds.set(i, (evalPreds.get(i) ?? basePred) + learningRate * delta);
    }

    if ((m + 1) % 3 === 0 || m === 0 || m === estimators - 1) {
      let trMse = 0;
      for (const i of trainIdx) trMse += (y[i] - (trainPreds.get(i) ?? basePred)) ** 2;
      let vaMse = 0;
      for (const i of evalSet) vaMse += (y[i] - (evalPreds.get(i) ?? basePred)) ** 2;
      lossHistory.push({
        epoch: m + 1,
        trainLoss: Number(Math.sqrt(trMse / trainIdx.length).toFixed(4)),
        valLoss: Number(Math.sqrt(vaMse / evalSet.length).toFixed(4)),
      });
    }
  }

  const actuals = evalSet.map((i) => y[i]);
  const preds = evalSet.map((i) => evalPreds.get(i) ?? basePred);
  const metrics = computeRegressionMetrics(actuals, preds);
  const totalGain = featureGain.reduce((a, b) => a + b, 0) || 1;

  return {
    id: generateId('gbdt'),
    name: `Gradient Boosted Trees (${estimators}) -> ${target}`,
    tableId: table.id,
    tableName: table.name,
    algorithm: 'gradient_boosted_trees',
    features,
    target,
    trainedAt: new Date().toISOString(),
    sampleCount: X.length,
    trainCount: trainIdx.length,
    testCount: testIdx.length,
    metrics: {
      ...metrics,
      finalLoss: lossHistory[lossHistory.length - 1]?.valLoss,
    },
    lossHistory,
    featureWeights: features.map((f, idx) => ({
      feature: f,
      weight: Number(((featureGain[idx] / totalGain) * 100).toFixed(2)),
    })),
    predictionsPreview: actuals.slice(0, 60).map((act, i) => ({
      index: i + 1,
      actual: Number(act.toFixed(4)),
      predicted: Number(preds[i].toFixed(4)),
    })),
    inferenceArtifact: {
      type: 'gbdt',
      means,
      stds,
      gbdtBase: basePred,
      gbdtLearningRate: learningRate,
      gbdtStumps: stumps,
    },
  };
}

// Numeric helper for real-time batch scoring
export function scoreNumericPrediction(
  model: TrainedMLModel,
  inputValues: Record<string, number>
): number | null {
  const art = model.inferenceArtifact;
  if (!art) return null;

  const xNorm = model.features.map((f, j) => {
    const raw = inputValues[f];
    const val = typeof raw === 'number' && Number.isFinite(raw) ? raw : art.means[j];
    return (val - art.means[j]) / (art.stds[j] || 1);
  });

  if (art.type === 'linear' && art.linearWeights && art.linearBias !== undefined) {
    let pred = art.linearBias;
    for (let j = 0; j < xNorm.length; j++) pred += xNorm[j] * art.linearWeights[j];
    return pred;
  }

  if (art.type === 'gbdt' && art.gbdtBase !== undefined && art.gbdtStumps) {
    let pred = art.gbdtBase;
    const lr = art.gbdtLearningRate ?? 0.12;
    for (const s of art.gbdtStumps) {
      pred += lr * (xNorm[s.featureIndex] <= s.threshold ? s.leftValue : s.rightValue);
    }
    return pred;
  }

  if (art.type === 'mlp' && art.mlpLayers) {
    const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
    const relu = (z: number) => (z > 0 ? z : 0.01 * z);
    let curr = xNorm;
    for (let l = 0; l < art.mlpLayers.length; l++) {
      const { weights, biases } = art.mlpLayers[l];
      const isLast = l === art.mlpLayers.length - 1;
      curr = weights.map((wRow, i) => {
        let sum = biases[i];
        for (let j = 0; j < curr.length; j++) sum += wRow[j] * curr[j];
        if (!isLast) return relu(sum);
        return art.isBinaryClassification ? sigmoid(sum) : sum;
      });
    }
    const rawOut = curr[0];
    if (art.isBinaryClassification) return rawOut;
    return rawOut * (art.targetStd ?? 1) + (art.targetMean ?? 0);
  }

  return null;
}

// Real-time inference using trained model weights
export function runModelInference(model: TrainedMLModel, inputValues: Record<string, number>): string {
  const art = model.inferenceArtifact;
  if (!art) {
    return 'This pipeline type does not expose point inference.';
  }

  if (art.type === 'linear' || art.type === 'gbdt' || art.type === 'mlp') {
    const val = scoreNumericPrediction(model, inputValues);
    if (val === null) return 'Inference unavailable.';
    if (art.type === 'mlp' && art.isBinaryClassification) {
      return `Class ${val >= 0.5 ? '1' : '0'} (Probability ${(val * 100).toFixed(1)}%)`;
    }
    return `${val.toFixed(4)} (${model.target})`;
  }

  const xNorm = model.features.map((f, j) => {
    const raw = inputValues[f];
    const val = typeof raw === 'number' && Number.isFinite(raw) ? raw : art.means[j];
    return (val - art.means[j]) / (art.stds[j] || 1);
  });

  if (art.type === 'kmeans' && art.centroids) {
    let bestC = 0;
    let bestD = Infinity;
    art.centroids.forEach((cent, c) => {
      let d2 = 0;
      for (let j = 0; j < xNorm.length; j++) d2 += (xNorm[j] - cent[j]) ** 2;
      if (d2 < bestD) {
        bestD = d2;
        bestC = c;
      }
    });
    return `Cluster ${bestC + 1} (Euclidean distance ${Math.sqrt(bestD).toFixed(3)})`;
  }

  return 'Inference unavailable.';
}
