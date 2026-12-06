import type {
  AutoMLBenchmarkEntry,
  BigDataPartitionMetric,
  BigDataTableProfile,
  CellValue,
  ColumnSchema,
  DataRecord,
  TrainedMLModel,
  UserTable,
} from '../types/data';
import { computeTableAnalytics, generateId, inferColumnSchemas } from './analytics';
import {
  scoreNumericPrediction,
  trainAnomalyIsolation,
  trainGradientBoostedTrees,
  trainKMeansClustering,
  trainLinearRegression,
  trainNeuralNetworkMLP,
} from './mlEngine';

function fnv1aHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Computes real hash-partitioned Big Data lakehouse profiling metrics on a UserTable:
 * partition skew, estimated memory footprint, null density, and columnar encoding recommendation.
 */
export function computeBigDataProfile(
  table: UserTable,
  partitionCount = 6,
  partitionKey?: string
): BigDataTableProfile {
  const safePartitions = Math.max(2, Math.min(16, Math.round(partitionCount)));
  const resolvedKey =
    partitionKey && table.columns.some((c) => c.name === partitionKey)
      ? partitionKey
      : table.columns[0]?.name ?? '_id';

  const buckets: { rows: number; bytes: number; nulls: number }[] = Array.from(
    { length: safePartitions },
    () => ({ rows: 0, bytes: 0, nulls: 0 })
  );

  let totalBytes = 0;
  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i];
    const keyVal = resolvedKey === '_id' ? row._id : String(row[resolvedKey] ?? i);
    const shard = fnv1aHash(keyVal) % safePartitions;
    let rowBytes = 24;
    let rowNulls = 0;
    for (const col of table.columns) {
      const v = row[col.name];
      if (v === null || v === undefined || v === '') {
        rowNulls += 1;
        rowBytes += 2;
      } else if (typeof v === 'number') {
        rowBytes += 8;
      } else if (typeof v === 'boolean') {
        rowBytes += 1;
      } else {
        rowBytes += v.length * 2 + 8;
      }
    }
    buckets[shard].rows += 1;
    buckets[shard].bytes += rowBytes;
    buckets[shard].nulls += rowNulls;
    totalBytes += rowBytes;
  }

  const totalRows = table.rows.length;
  const avgRows = totalRows / safePartitions;
  const maxRows = buckets.reduce((m, b) => Math.max(m, b.rows), 0);
  const skewRatio = avgRows > 0 ? Number((maxRows / avgRows).toFixed(2)) : 1;

  const partitions: BigDataPartitionMetric[] = buckets.map((b, idx) => ({
    partitionId: idx,
    label: `Shard ${String(idx + 1).padStart(2, '0')}`,
    rowCount: b.rows,
    estimatedBytes: b.bytes,
    nullCells: b.nulls,
    sharePct: totalRows > 0 ? Number(((b.rows / totalRows) * 100).toFixed(1)) : 0,
  }));

  const summary = computeTableAnalytics(table);
  const columnCompressionEstimate = summary.profiles.map((p) => {
    const ratio = totalRows > 0 ? p.uniqueCount / totalRows : 0;
    let recommendedEncoding: BigDataTableProfile['columnCompressionEstimate'][number]['recommendedEncoding'] =
      'Plain UTF-8';
    if (p.type === 'boolean' || (p.uniqueCount <= 4 && totalRows >= 20)) {
      recommendedEncoding = 'Run-Length';
    } else if (p.type === 'number' || p.type === 'date') {
      recommendedEncoding = 'Delta / Bit-Pack';
    } else if (ratio < 0.35) {
      recommendedEncoding = 'Dictionary';
    }
    return {
      column: p.name,
      type: p.type,
      cardinality: p.uniqueCount,
      cardinalityRatio: Number((ratio * 100).toFixed(1)),
      recommendedEncoding,
    };
  });

  return {
    tableId: table.id,
    tableName: table.name,
    totalRows,
    totalColumns: table.columns.length,
    totalCells: totalRows * table.columns.length,
    estimatedBytes: totalBytes,
    avgRowBytes: totalRows > 0 ? Math.round(totalBytes / totalRows) : 0,
    partitionKey: resolvedKey,
    partitionCount: safePartitions,
    skewRatio,
    partitions,
    columnCompressionEstimate,
  };
}

export type MapReduceOp = 'count' | 'sum' | 'avg' | 'min' | 'max';

export interface MapReducePipelineConfig {
  filterColumn?: string;
  filterOperator?: 'contains' | 'eq' | 'gt' | 'lt';
  filterValue?: string;
  groupByColumn: string;
  metricColumn?: string;
  operation: MapReduceOp;
  sortDesc?: boolean;
  limit?: number;
}

export interface MapReducePipelineResult {
  columns: ColumnSchema[];
  rows: DataRecord[];
  inputRows: number;
  filteredRows: number;
  groupsProduced: number;
  durationMs: number;
}

/**
 * Executes a deterministic Spark/MapReduce-style ETL aggregation pipeline on a UserTable.
 */
export function runMapReducePipeline(
  table: UserTable,
  config: MapReducePipelineConfig
): MapReducePipelineResult {
  const start = performance.now();
  const inputRows = table.rows.length;

  // Stage 1: Filter (Map phase)
  const filtered = table.rows.filter((row) => {
    if (!config.filterColumn || !config.filterValue?.trim()) return true;
    const raw = row[config.filterColumn];
    const targetVal = config.filterValue.trim();
    const op = config.filterOperator ?? 'contains';
    if (op === 'contains') {
      return String(raw ?? '').toLowerCase().includes(targetVal.toLowerCase());
    }
    if (op === 'eq') {
      return String(raw ?? '').toLowerCase() === targetVal.toLowerCase();
    }
    const numA = typeof raw === 'number' ? raw : Number(raw);
    const numB = Number(targetVal);
    if (!Number.isFinite(numA) || !Number.isFinite(numB)) return false;
    return op === 'gt' ? numA > numB : numA < numB;
  });

  // Stage 2: Shuffle & Reduce by groupByColumn
  const groups = new Map<
    string,
    { count: number; sum: number; min: number; max: number; numericCount: number }
  >();

  for (const row of filtered) {
    const rawKey = row[config.groupByColumn];
    const key =
      rawKey === null || rawKey === undefined || rawKey === '' ? '(Empty)' : String(rawKey);
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { count: 0, sum: 0, min: Infinity, max: -Infinity, numericCount: 0 };
      groups.set(key, bucket);
    }
    bucket.count += 1;
    if (config.metricColumn) {
      const v = row[config.metricColumn];
      const num = typeof v === 'number' ? v : Number(v);
      if (v !== null && v !== undefined && v !== '' && Number.isFinite(num)) {
        bucket.sum += num;
        bucket.numericCount += 1;
        if (num < bucket.min) bucket.min = num;
        if (num > bucket.max) bucket.max = num;
      }
    }
  }

  const aggColName =
    config.operation === 'count'
      ? 'record_count'
      : `${config.operation}_${config.metricColumn || 'value'}`;

  const outputEntries = Array.from(groups.entries()).map(([groupVal, stats]) => {
    let metricVal = stats.count;
    if (config.operation === 'sum') metricVal = Number(stats.sum.toFixed(4));
    else if (config.operation === 'avg') {
      metricVal =
        stats.numericCount > 0 ? Number((stats.sum / stats.numericCount).toFixed(4)) : 0;
    } else if (config.operation === 'min') {
      metricVal = Number.isFinite(stats.min) ? Number(stats.min.toFixed(4)) : 0;
    } else if (config.operation === 'max') {
      metricVal = Number.isFinite(stats.max) ? Number(stats.max.toFixed(4)) : 0;
    }

    const sharePct =
      filtered.length > 0 ? Number(((stats.count / filtered.length) * 100).toFixed(2)) : 0;

    return {
      _id: generateId('mr'),
      [config.groupByColumn]: groupVal,
      record_count: stats.count,
      ...(config.operation !== 'count' ? { [aggColName]: metricVal } : {}),
      share_pct: sharePct,
      _sortKey: metricVal,
    };
  });

  outputEntries.sort((a, b) =>
    config.sortDesc === false ? a._sortKey - b._sortKey : b._sortKey - a._sortKey
  );

  const maxLimit = Math.max(1, Math.min(500, config.limit ?? 50));
  const finalRows: DataRecord[] = outputEntries.slice(0, maxLimit).map((item) => {
    const copy: Record<string, CellValue> = {};
    for (const [k, v] of Object.entries(item)) {
      if (k !== '_sortKey') copy[k] = v as CellValue;
    }
    return copy as DataRecord;
  });

  const columns: ColumnSchema[] = [
    { name: config.groupByColumn, type: 'category' },
    { name: 'record_count', type: 'number' },
    ...(config.operation !== 'count' ? [{ name: aggColName, type: 'number' as const }] : []),
    { name: 'share_pct', type: 'number' },
  ];

  return {
    columns,
    rows: finalRows,
    inputRows,
    filteredRows: filtered.length,
    groupsProduced: groups.size,
    durationMs: Math.max(1, Math.round(performance.now() - start)),
  };
}

/**
 * Runs a competitive AutoML Leaderboard across OLS Linear Regression, Gradient Boosted Trees (GBDT),
 * and Deep Learning MLP (or K-Means + Anomaly Isolation for unsupervised datasets).
 */
export function runAutoMLBenchmark(
  table: UserTable,
  options: { targetColumn?: string; featureColumns?: string[] } = {}
): AutoMLBenchmarkEntry[] {
  const summary = computeTableAnalytics(table);
  const numericCols = summary.numericColumns;
  if (numericCols.length === 0) {
    throw new Error(`Table "${table.name}" has no numeric columns for AutoML benchmarking.`);
  }

  const entries: AutoMLBenchmarkEntry[] = [];

  if (numericCols.length >= 2 && table.rows.length >= 6) {
    const target =
      options.targetColumn && numericCols.includes(options.targetColumn)
        ? options.targetColumn
        : summary.correlations[0]?.colB && numericCols.includes(summary.correlations[0].colB)
          ? summary.correlations[0].colB
          : numericCols[numericCols.length - 1];

    const features =
      options.featureColumns && options.featureColumns.length > 0
        ? options.featureColumns.filter((f) => numericCols.includes(f) && f !== target)
        : numericCols.filter((c) => c !== target).slice(0, 8);

    if (features.length > 0) {
      // 1. Multiple Linear Regression (OLS)
      try {
        const t0 = performance.now();
        const model = trainLinearRegression(table, features, target);
        entries.push({
          model,
          trainMs: Math.max(1, Math.round(performance.now() - t0)),
          primaryScoreLabel: 'Test R²',
          primaryScoreValue: model.metrics.r2 ?? 0,
        });
      } catch {
        // skip if insufficient clean rows
      }

      // 2. Gradient Boosted Decision Trees (GBDT)
      try {
        const t0 = performance.now();
        const model = trainGradientBoostedTrees(table, features, target, {
          estimators: 40,
          learningRate: 0.12,
        });
        entries.push({
          model,
          trainMs: Math.max(1, Math.round(performance.now() - t0)),
          primaryScoreLabel: 'Test R²',
          primaryScoreValue: model.metrics.r2 ?? 0,
        });
      } catch {
        // skip
      }

      // 3. Deep Learning MLP
      if (table.rows.length >= 8) {
        try {
          const t0 = performance.now();
          const model = trainNeuralNetworkMLP(table, features, target, {
            hiddenUnits: 12,
            epochs: 70,
            learningRate: 0.02,
          });
          entries.push({
            model,
            trainMs: Math.max(1, Math.round(performance.now() - t0)),
            primaryScoreLabel:
              model.metrics.accuracy !== undefined ? 'Accuracy' : 'Test R²',
            primaryScoreValue: model.metrics.r2 ?? model.metrics.accuracy ?? 0,
          });
        } catch {
          // skip
        }
      }
    }
  }

  // Fallback or supplement: Unsupervised K-Means & Anomaly Isolation if supervised couldn't run
  if (entries.length === 0) {
    const feats = numericCols.slice(0, 6);
    if (table.rows.length >= 6) {
      const t0 = performance.now();
      const km = trainKMeansClustering(table, feats, Math.min(3, Math.max(2, Math.floor(table.rows.length / 3))));
      entries.push({
        model: km,
        trainMs: Math.max(1, Math.round(performance.now() - t0)),
        primaryScoreLabel: 'Silhouette',
        primaryScoreValue: km.metrics.silhouette ?? 0,
      });
    }
    if (table.rows.length >= 5) {
      const t0 = performance.now();
      const anom = trainAnomalyIsolation(table, feats, 2.3);
      entries.push({
        model: anom,
        trainMs: Math.max(1, Math.round(performance.now() - t0)),
        primaryScoreLabel: 'Anomalies',
        primaryScoreValue: anom.metrics.anomalyCount ?? 0,
      });
    }
  }

  entries.sort((a, b) => b.primaryScoreValue - a.primaryScoreValue);
  return entries;
}

/**
 * Evaluates a real-time incoming batch against baseline table statistics and an optional Champion ML model:
 * returns mean feature drift (average |z-shift|), anomaly count, and live prediction summary.
 */
export function evaluateRealTimeBatch(
  baselineTable: UserTable,
  incomingRecords: Record<string, CellValue>[],
  championModel?: TrainedMLModel | null
): {
  driftScore: number;
  anomalyCount: number;
  predictionSummary?: string;
  predictions: number[];
} {
  const baseline = computeTableAnalytics(baselineTable);
  const numericProfiles = baseline.profiles.filter(
    (p) => p.type === 'number' && p.mean !== undefined && p.stdDev !== undefined && p.stdDev > 1e-9
  );

  let zSum = 0;
  let zCount = 0;
  let anomalyCount = 0;

  for (const rec of incomingRecords) {
    let rowAnomalous = false;
    for (const prof of numericProfiles) {
      const raw = rec[prof.name];
      const num = typeof raw === 'number' ? raw : Number(raw);
      if (raw !== null && raw !== undefined && raw !== '' && Number.isFinite(num)) {
        const z = Math.abs((num - (prof.mean ?? 0)) / (prof.stdDev || 1));
        zSum += z;
        zCount += 1;
        if (z >= 2.5) rowAnomalous = true;
      }
    }
    if (rowAnomalous) anomalyCount += 1;
  }

  const driftScore = zCount > 0 ? Number((zSum / zCount).toFixed(2)) : 0;

  const predictions: number[] = [];
  let predictionSummary: string | undefined;
  if (championModel && championModel.inferenceArtifact && championModel.inferenceArtifact.type !== 'kmeans') {
    for (const rec of incomingRecords) {
      const numericInput: Record<string, number> = {};
      for (const f of championModel.features) {
        const v = rec[f];
        const num = typeof v === 'number' ? v : Number(v);
        if (v !== null && v !== undefined && v !== '' && Number.isFinite(num)) {
          numericInput[f] = num;
        }
      }
      const pred = scoreNumericPrediction(championModel, numericInput);
      if (pred !== null && Number.isFinite(pred)) {
        predictions.push(pred);
      }
    }
    if (predictions.length > 0) {
      const avgPred = predictions.reduce((a, b) => a + b, 0) / predictions.length;
      const minPred = Math.min(...predictions);
      const maxPred = Math.max(...predictions);
      predictionSummary =
        predictions.length === 1
          ? `${championModel.target ?? 'Score'}: ${avgPred.toFixed(3)}`
          : `Avg ${championModel.target ?? 'Score'}: ${avgPred.toFixed(2)} (range ${minPred.toFixed(2)}–${maxPred.toFixed(2)})`;
    }
  }

  return {
    driftScore,
    anomalyCount,
    predictionSummary,
    predictions,
  };
}

/**
 * Parses multi-line NDJSON or a JSON array into sanitized records for high-throughput Big Data stream ingestion.
 */
export function parseBatchStreamInput(rawText: string): Record<string, CellValue>[] {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Paste a JSON object, JSON array, or newline-delimited NDJSON records to stream.');
  }

  // Try standard JSON first (array or single object)
  if (trimmed.startsWith('[') || (trimmed.startsWith('{') && !trimmed.includes('\n{'))) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      const valid = arr.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
      if (valid.length === 0) throw new Error('JSON must contain at least one object record.');
      return valid;
    } catch {
      // fall through to NDJSON parser
    }
  }

  // Parse NDJSON (one JSON object per line)
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const records: Record<string, CellValue>[] = [];
  for (let i = 0; i < lines.length; i++) {
    try {
      const obj = JSON.parse(lines[i]);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        records.push(obj);
      }
    } catch {
      throw new Error(`Invalid JSON on line ${i + 1}. Ensure each line is a valid JSON object.`);
    }
  }

  if (records.length === 0) {
    throw new Error('No valid JSON records found in stream input.');
  }
  return records;
}

/**
 * Materializes a MapReduce pipeline output into a new UserTable linked to the workspace.
 */
export function createMaterializedTableFromPipeline(
  sourceTableName: string,
  groupByColumn: string,
  result: MapReducePipelineResult
): UserTable {
  const now = new Date().toISOString();
  const cols =
    result.columns.length > 0 ? result.columns : inferColumnSchemas(result.rows).columns;
  return {
    id: generateId('tbl'),
    name: `${sourceTableName} · Agg(${groupByColumn})`,
    description: `Materialized Big Data MapReduce view from "${sourceTableName}" (${result.inputRows.toLocaleString()} input rows -> ${result.groupsProduced} groups in ${result.durationMs}ms).`,
    source: 'manual',
    columns: cols,
    rows: result.rows,
    createdAt: now,
    updatedAt: now,
  };
}
