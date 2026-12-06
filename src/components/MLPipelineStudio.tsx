import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
} from 'recharts';
import { Play, Sparkles, Upload, AlertCircle, Trash2, Calculator, Compass } from 'lucide-react';
import type { MLAlgorithm, TrainedMLModel, UserTable } from '../types/data';
import { computeTableAnalytics } from '../lib/analytics';
import {
  runModelInference,
  trainAnomalyIsolation,
  trainGradientBoostedTrees,
  trainKMeansClustering,
  trainLinearRegression,
  trainNeuralNetworkMLP,
} from '../lib/mlEngine';
import { ResilientImage } from './ResilientImage';
import { INDUSTRY_IMAGES } from './IndustrySolutionsHub';
import { GoogleWorkspaceActionBar, type GoogleBridgeProps } from './GoogleWorkspaceActionBar';

interface MLPipelineStudioProps {
  tables: UserTable[];
  activeTable: UserTable | null;
  models: TrainedMLModel[];
  onSaveModel: (model: TrainedMLModel) => void;
  onUpdateModel: (model: TrainedMLModel) => void;
  onDeleteModel: (id: string) => void;
  onOpenImport: () => void;
  googleBridge?: GoogleBridgeProps;
}

const CLUSTER_COLORS = ['#2563eb', '#0f766e', '#d97706', '#dc2626', '#7c3aed', '#0891b2', '#65a30d', '#be185d'];

export const MLPipelineStudio: React.FC<MLPipelineStudioProps> = ({
  tables,
  activeTable,
  models,
  onSaveModel,
  onUpdateModel,
  onDeleteModel,
  onOpenImport,
  googleBridge,
}) => {
  const analytics = useMemo(() => (activeTable ? computeTableAnalytics(activeTable) : null), [activeTable]);
  const numericCols = analytics?.numericColumns ?? [];

  const [algorithm, setAlgorithm] = useState<MLAlgorithm>('neural_network_mlp');
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [targetCol, setTargetCol] = useState<string>('');
  const [hiddenUnits, setHiddenUnits] = useState(12);
  const [epochs, setEpochs] = useState(80);
  const [learningRate, setLearningRate] = useState(0.02);
  const [clusterK, setClusterK] = useState(3);
  const [anomalyZ, setAnomalyZ] = useState(2.4);

  const [trainError, setTrainError] = useState<string | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorError, setAdvisorError] = useState<string | null>(null);

  // Live Inference Sandbox state
  const [inferenceInputs, setInferenceInputs] = useState<Record<string, string>>({});
  const [inferenceOutput, setInferenceOutput] = useState<string | null>(null);

  const effectiveTarget = useMemo(() => {
    if (numericCols.length === 0) return '';
    if (targetCol && numericCols.includes(targetCol)) return targetCol;
    return numericCols[numericCols.length - 1];
  }, [numericCols, targetCol]);

  const effectiveFeatures = useMemo(() => {
    const valid = selectedFeatures.filter((f) => numericCols.includes(f));
    const isSupervised =
      algorithm === 'linear_regression' ||
      algorithm === 'gradient_boosted_trees' ||
      algorithm === 'neural_network_mlp';
    const cleaned = isSupervised ? valid.filter((f) => f !== effectiveTarget) : valid;
    if (cleaned.length > 0) return cleaned;
    if (isSupervised) return numericCols.filter((c) => c !== effectiveTarget).slice(0, 5);
    return numericCols.slice(0, 5);
  }, [selectedFeatures, numericCols, algorithm, effectiveTarget]);

  const activeModel = useMemo(() => {
    if (models.length === 0) return null;
    return models.find((m) => m.id === selectedModelId) ?? models[0];
  }, [models, selectedModelId]);

  if (tables.length === 0 || !activeTable) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-center">
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-2">
            AI Engineering & Deep Learning Studio
          </p>
          <h2 className="text-xl lg:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Machine Learning & Deep Learning Pipelines
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-2.5 max-w-xl leading-relaxed">
            Upload or create a user dataset with numeric columns to train real Ridge OLS Regression, Multi-Layer Perceptron (MLP) Neural Networks with backpropagation, K-Means++ Clustering, and Multivariate Anomaly Isolation models directly on your data.
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Dataset to Train Models
            </button>
          </div>
        </div>
        <div className="lg:col-span-5 relative min-h-[240px] bg-slate-900">
          <ResilientImage
            src={INDUSTRY_IMAGES.aiEngineering}
            alt="Precision semiconductor silicon wafer and optical fiber interconnects representing deep learning and AI engineering"
            className="w-full h-full object-cover"
            fallbackLabel="AI Engineering Pipelines"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent flex flex-col justify-end p-6">
            <p className="text-xs font-medium text-white">
              In-Browser Tensor & Statistical Training
            </p>
            <p className="text-[11px] text-slate-300 mt-1">
              MLP Backpropagation · Ridge OLS · K-Means++ · Live Inference
            </p>
          </div>
        </div>
      </div>
    );
  }

  const isSupervised =
    algorithm === 'linear_regression' ||
    algorithm === 'gradient_boosted_trees' ||
    algorithm === 'neural_network_mlp';

  const toggleFeature = (col: string) => {
    setSelectedFeatures((prev) => {
      const base = prev.length > 0 ? prev : effectiveFeatures;
      return base.includes(col) ? base.filter((c) => c !== col) : [...base, col];
    });
  };

  const handleTrainPipeline = () => {
    setTrainError(null);
    setInferenceOutput(null);
    try {
      if (effectiveFeatures.length === 0) {
        throw new Error('Select at least one numeric feature column.');
      }
      let trained: TrainedMLModel;
      if (algorithm === 'linear_regression') {
        if (!effectiveTarget) throw new Error('Select a numeric target column.');
        trained = trainLinearRegression(activeTable, effectiveFeatures, effectiveTarget);
      } else if (algorithm === 'gradient_boosted_trees') {
        if (!effectiveTarget) throw new Error('Select a numeric target column.');
        trained = trainGradientBoostedTrees(activeTable, effectiveFeatures, effectiveTarget, {
          estimators: 45,
          learningRate: 0.12,
        });
      } else if (algorithm === 'neural_network_mlp') {
        if (!effectiveTarget) throw new Error('Select a numeric target column.');
        trained = trainNeuralNetworkMLP(activeTable, effectiveFeatures, effectiveTarget, {
          hiddenUnits,
          epochs,
          learningRate,
        });
      } else if (algorithm === 'kmeans_clustering') {
        trained = trainKMeansClustering(activeTable, effectiveFeatures, clusterK);
      } else {
        trained = trainAnomalyIsolation(activeTable, effectiveFeatures, anomalyZ);
      }
      onSaveModel(trained);
      setSelectedModelId(trained.id);
      const defaults: Record<string, string> = {};
      trained.features.forEach((f, idx) => {
        const mean = trained.inferenceArtifact?.means[idx];
        defaults[f] = mean !== undefined ? mean.toFixed(2) : '0';
      });
      setInferenceInputs(defaults);
    } catch (err) {
      setTrainError(err instanceof Error ? err.message : 'Model training failed.');
    }
  };

  const handleAskAdvisor = async () => {
    if (!activeModel) return;
    setAdvisorLoading(true);
    setAdvisorError(null);
    try {
      const res = await fetch('/api/ai/ml-advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runSummary: {
            name: activeModel.name,
            algorithm: activeModel.algorithm,
            tableName: activeModel.tableName,
            features: activeModel.features,
            target: activeModel.target,
            sampleCount: activeModel.sampleCount,
            trainCount: activeModel.trainCount,
            testCount: activeModel.testCount,
            metrics: activeModel.metrics,
            featureWeights: activeModel.featureWeights,
            clusterSummary: activeModel.clusterSummary,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Advisor request failed.');
      onUpdateModel({ ...activeModel, aiAdvice: data.advice });
    } catch (err) {
      setAdvisorError(err instanceof Error ? err.message : 'Unable to fetch AI model review.');
    } finally {
      setAdvisorLoading(false);
    }
  };

  const handleRunInference = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeModel) return;
    const parsed: Record<string, number> = {};
    for (const f of activeModel.features) {
      const v = Number(inferenceInputs[f]);
      parsed[f] = Number.isFinite(v) ? v : 0;
    }
    setInferenceOutput(runModelInference(activeModel, parsed));
  };

  return (
    <div className="space-y-6">
      {googleBridge && (
        <GoogleWorkspaceActionBar
          bridge={googleBridge}
          title="Publish ML Pipelines & Models to Google Workspace"
          subtitle="Export training datasets to Sheets, publish model specs to Docs or Slides, schedule ML reviews on Calendar, or create deployment Tasks."
          actions={['sheetsExport', 'docsReport', 'slidesDeck', 'gmailSend', 'tasksCreate', 'calendarEvent', 'firestoreSync']}
          tableToExport={activeTable}
          defaultTaskTitle={activeModel ? `Deploy & validate ${activeModel.name}` : `Train ML model on ${activeTable.name}`}
          defaultEventTitle={activeModel ? `ML Model Review: ${activeModel.name}` : `ML Architecture Review — ${activeTable.name}`}
          getReportContent={() => ({
            title: activeModel ? `ML Model Specification — ${activeModel.name}` : `ML Pipeline Report — ${activeTable.name}`,
            subtitle: activeModel
              ? `${activeModel.algorithm} · Target: ${activeModel.target || 'unsupervised'} · Train ${activeModel.trainCount} / Test ${activeModel.testCount}`
              : `${activeTable.rows.length.toLocaleString()} rows · ${numericCols.length} numeric features`,
            body: [
              `ML & DEEP LEARNING PIPELINE REPORT`,
              `Dataset: ${activeTable.name} (${activeTable.rows.length} rows)`,
              activeModel ? `Model: ${activeModel.name} (${activeModel.algorithm})` : 'Model: None trained yet',
              activeModel ? `Features (${activeModel.features.length}): ${activeModel.features.join(', ')}` : '',
              activeModel?.metrics.r2 !== undefined ? `Test R²: ${activeModel.metrics.r2}` : '',
              activeModel?.metrics.rmse !== undefined ? `Test RMSE: ${activeModel.metrics.rmse}` : '',
              activeModel?.metrics.accuracy !== undefined ? `Accuracy: ${activeModel.metrics.accuracy}%` : '',
              activeModel?.aiAdvice ? `\nAI Pipeline Diagnosis:\n${activeModel.aiAdvice}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
          })}
          compact
        />
      )}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Configuration Panel */}
      <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Configure Pipeline
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Dataset: {activeTable.name} · {activeTable.rows.length.toLocaleString()} rows
          </p>
        </div>

        {numericCols.length === 0 ? (
          <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-300">
            The active table has no numeric columns. Import a dataset with numeric fields or add numeric columns in Database Manager to run ML pipelines.
          </div>
        ) : (
          <>
            {/* Algorithm Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Algorithm Architecture
              </label>
              <select
                value={algorithm}
                onChange={(e) => {
                  setAlgorithm(e.target.value as MLAlgorithm);
                  setTrainError(null);
                }}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="neural_network_mlp">Deep Learning: Multi-Layer Perceptron (MLP)</option>
                <option value="gradient_boosted_trees">Ensemble ML: Gradient Boosted Trees (GBDT)</option>
                <option value="linear_regression">Supervised: Multiple Linear Regression (OLS)</option>
                <option value="kmeans_clustering">Unsupervised: K-Means++ Clustering</option>
                <option value="anomaly_isolation">Statistical: Multivariate Anomaly Detection</option>
              </select>
            </div>

            {/* Target Selector for Supervised Models */}
            {isSupervised && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target Column (Y)
                </label>
                <select
                  value={effectiveTarget}
                  onChange={(e) => setTargetCol(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {numericCols.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Feature Checkboxes */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Input Features (X)
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {effectiveFeatures.length} selected
                </span>
              </div>
              <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {numericCols
                  .filter((c) => !isSupervised || c !== effectiveTarget)
                  .map((col) => {
                    const checked = effectiveFeatures.includes(col);
                    return (
                      <label
                        key={col}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleFeature(col)}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                        />
                        <span className="truncate">{col}</span>
                      </label>
                    );
                  })}
              </div>
            </div>

            {/* Hyperparameters */}
            {algorithm === 'neural_network_mlp' && (
              <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Hidden Units</label>
                  <input
                    type="number"
                    min={4}
                    max={32}
                    value={hiddenUnits}
                    onChange={(e) => setHiddenUnits(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Epochs</label>
                  <input
                    type="number"
                    min={20}
                    max={250}
                    value={epochs}
                    onChange={(e) => setEpochs(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Learn Rate</label>
                  <input
                    type="number"
                    step={0.005}
                    min={0.001}
                    max={0.1}
                    value={learningRate}
                    onChange={(e) => setLearningRate(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {algorithm === 'kmeans_clustering' && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Cluster Count (K): <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{clusterK}</span>
                </label>
                <input
                  type="range"
                  min={2}
                  max={8}
                  value={clusterK}
                  onChange={(e) => setClusterK(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>
            )}

            {algorithm === 'anomaly_isolation' && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  RMS Z-Score Threshold: <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{anomalyZ}</span>
                </label>
                <input
                  type="range"
                  min={1.5}
                  max={4.0}
                  step={0.1}
                  value={anomalyZ}
                  onChange={(e) => setAnomalyZ(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>
            )}

            {trainError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{trainError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleTrainPipeline}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Train Pipeline on User Data
            </button>
          </>
        )}

        {/* Saved Model Registry */}
        {models.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Trained Model Registry ({models.length})
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
              {models.map((m) => (
                <div
                  key={m.id}
                  className={`py-2 px-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    activeModel?.id === m.id
                      ? 'bg-blue-50 dark:bg-blue-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                  onClick={() => {
                    setSelectedModelId(m.id);
                    setInferenceOutput(null);
                  }}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {m.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                      {m.tableName} · {m.sampleCount} samples
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteModel(m.id);
                    }}
                    className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                    aria-label="Delete model"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right Evaluation, Visualizations & Inference Panel */}
      <div className="xl:col-span-8 space-y-6">
        {!activeModel ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="h-44 relative bg-slate-900">
              <ResilientImage
                src={INDUSTRY_IMAGES.dataScience}
                alt="Optical glass prisms and dark slate geometric blocks representing quantitative data science modeling"
                className="w-full h-full object-cover"
                fallbackLabel="Model Evaluation Workspace"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent flex flex-col justify-end p-6">
                <h3 className="text-base font-semibold text-white">
                  No Trained Pipeline Selected
                </h3>
                <p className="text-xs text-slate-300 mt-1 max-w-lg">
                  Select numeric features on the left and run training to compute real train/test evaluation metrics, neural network convergence curves, learned weights, and interactive live inference.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Model Header & Real Metrics Strip */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {activeModel.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                    Table: {activeModel.tableName} · Train {activeModel.trainCount} / Test {activeModel.testCount} ·{' '}
                    {new Date(activeModel.trainedAt).toLocaleTimeString()}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {googleBridge?.onOpenDeepXai &&
                    activeModel.inferenceArtifact &&
                    activeModel.inferenceArtifact.type !== 'kmeans' && (
                      <button
                        type="button"
                        onClick={() => googleBridge.onOpenDeepXai?.(activeModel.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/40 hover:bg-blue-100/70 dark:hover:bg-blue-900/50 rounded-lg whitespace-nowrap shrink-0"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        Inspect in XAI (SHAP & LIME)
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={handleAskAdvisor}
                    disabled={advisorLoading}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {advisorLoading ? 'Analyzing Model...' : 'AI Pipeline Diagnosis'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
                {activeModel.metrics.r2 !== undefined && (
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Test R² Score</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {activeModel.metrics.r2}
                    </p>
                  </div>
                )}
                {activeModel.metrics.rmse !== undefined && (
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Test RMSE</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {activeModel.metrics.rmse}
                    </p>
                  </div>
                )}
                {activeModel.metrics.mae !== undefined && (
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Test MAE</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {activeModel.metrics.mae}
                    </p>
                  </div>
                )}
                {activeModel.metrics.accuracy !== undefined && (
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Binary Accuracy</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                      {activeModel.metrics.accuracy}%
                    </p>
                  </div>
                )}
                {activeModel.metrics.finalLoss !== undefined && (
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Final Val Loss</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {activeModel.metrics.finalLoss}
                    </p>
                  </div>
                )}
                {activeModel.metrics.silhouette !== undefined && (
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Silhouette Score</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {activeModel.metrics.silhouette}
                    </p>
                  </div>
                )}
                {activeModel.metrics.inertia !== undefined && (
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Cluster Inertia</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {activeModel.metrics.inertia}
                    </p>
                  </div>
                )}
                {activeModel.metrics.anomalyCount !== undefined && (
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Flagged Anomalies</p>
                    <p className="text-xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                      {activeModel.metrics.anomalyCount} ({activeModel.metrics.anomalyRate}%)
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Deep Learning Loss Curve */}
            {activeModel.lossHistory && activeModel.lossHistory.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                  Neural Network Convergence (Train vs Validation Loss)
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Backpropagation loss computed per epoch on your standardized dataset.
                </p>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={activeModel.lossHistory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                      <XAxis dataKey="epoch" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid #1e293b',
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: '#f8fafc',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line type="monotone" dataKey="trainLoss" name="Train Loss" stroke="#2563eb" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="valLoss" name="Validation Loss" stroke="#d97706" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Actual vs Predicted + Feature Weights */}
            {activeModel.predictionsPreview && activeModel.predictionsPreview.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
                    Actual vs Predicted ({activeModel.target})
                  </h4>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={activeModel.predictionsPreview}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                        <XAxis dataKey="index" tick={{ fontSize: 11, fill: '#64748b' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            border: '1px solid #1e293b',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Line type="monotone" dataKey="actual" name="Actual" stroke="#0f766e" strokeWidth={2} dot={{ r: 2 }} />
                        <Line type="monotone" dataKey="predicted" name="Predicted" stroke="#2563eb" strokeWidth={2} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {activeModel.featureWeights && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
                      Learned Feature Weights / Influence
                    </h4>
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={activeModel.featureWeights} layout="vertical" margin={{ left: 8, right: 16 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                          <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                          <YAxis dataKey="feature" type="category" width={90} tick={{ fontSize: 11, fill: '#64748b' }} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#0f172a',
                              border: '1px solid #1e293b',
                              borderRadius: '8px',
                              fontSize: '12px',
                              color: '#f8fafc',
                            }}
                          />
                          <Bar dataKey="weight" name="Standardized Weight" fill="#2563eb" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* K-Means Cluster Visualization & Centroids */}
            {activeModel.clusterPoints && activeModel.clusterSummary && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    K-Means++ Cluster Segmentation
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Projected across {activeModel.features[0]} and {activeModel.features[1] ?? activeModel.features[0]}
                  </p>
                </div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                      <XAxis type="number" dataKey="x" name={activeModel.features[0]} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis type="number" dataKey="y" name={activeModel.features[1] ?? activeModel.features[0]} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid #1e293b',
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: '#f8fafc',
                        }}
                      />
                      <Scatter data={activeModel.clusterPoints} name="Records">
                        {activeModel.clusterPoints.map((pt, i) => (
                          <Cell key={i} fill={CLUSTER_COLORS[(pt.cluster - 1) % CLUSTER_COLORS.length]} />
                        ))}
                      </Scatter>
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
                <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-4">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2 pr-4 font-medium">Cluster</th>
                        <th className="py-2 pr-4 font-medium text-right">Records</th>
                        {activeModel.features.map((f) => (
                          <th key={f} className="py-2 pr-4 font-medium text-right">
                            Centroid {f}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {activeModel.clusterSummary.map((cs) => (
                        <tr key={cs.cluster}>
                          <td className="py-2 pr-4 font-medium text-slate-900 dark:text-slate-100">
                            Cluster {cs.cluster}
                          </td>
                          <td className="py-2 pr-4 text-right font-mono tabular-nums">{cs.count}</td>
                          {activeModel.features.map((f) => (
                            <td key={f} className="py-2 pr-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {cs.centroid[f]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Anomaly Isolation Results */}
            {activeModel.anomalyRecords && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Flagged Multivariate Outliers ({activeModel.anomalyRecords.length})
                </h4>
                {activeModel.anomalyRecords.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No records exceeded the configured RMS Z-score threshold. Lower the threshold to inspect milder deviations.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2 pr-4 font-medium">Anomaly Score (RMS Z)</th>
                          {activeModel.features.map((f) => (
                            <th key={f} className="py-2 pr-4 font-medium text-right">
                              {f}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activeModel.anomalyRecords.slice(0, 20).map((rec) => (
                          <tr key={rec.rowId}>
                            <td className="py-2 pr-4 font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
                              {rec.score}
                            </td>
                            {activeModel.features.map((f) => (
                              <td key={f} className="py-2 pr-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {String(rec.record[f] ?? '—')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Interactive Real-Time Prediction Sandbox */}
            {activeModel.inferenceArtifact && (
              <form
                onSubmit={handleRunInference}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      Live Inference Sandbox
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Run real-time predictions using the serialized weights of this trained model.
                    </p>
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap shrink-0"
                  >
                    Predict Output
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {activeModel.features.map((f, idx) => (
                    <div key={f}>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1 truncate">
                        {f}
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={
                          inferenceInputs[f] ??
                          (activeModel.inferenceArtifact?.means[idx]?.toFixed(2) ?? '0')
                        }
                        onChange={(e) =>
                          setInferenceInputs((prev) => ({ ...prev, [f]: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  ))}
                </div>

                {inferenceOutput && (
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Predicted Inference Result</span>
                    <span className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400 text-sm">
                      {inferenceOutput}
                    </span>
                  </div>
                )}
              </form>
            )}

            {/* Gemini AI Pipeline Diagnosis */}
            {(advisorError || activeModel.aiAdvice) && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  AI Engineering Review
                </h4>
                {advisorError ? (
                  <p className="text-xs text-red-600 dark:text-red-400">{advisorError}</p>
                ) : (
                  <div className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {activeModel.aiAdvice}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
      </div>
    </div>
  );
};
