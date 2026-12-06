import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  GitCompare,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Sliders,
  Target,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ActiveSection, TrainedMLModel, UserTable } from '../types/data';
import {
  computeLimeExplanation,
  computeShapExplanation,
  computeXaiComparison,
  predictCustomDeepNet,
  scoreTablePreviewRows,
  solveCounterfactual,
  type CounterfactualResult,
  type CustomDeepNetResult,
  type LimeExplanationResult,
  type ShapExplanationResult,
  type XaiPredictor,
} from '../lib/deepLabEngine';
import { scoreNumericPrediction } from '../lib/mlEngine';

type XaiMethodView = 'shap' | 'lime' | 'compare' | 'whatif';
type RowSortMode = 'index' | 'highest_pred' | 'lowest_pred' | 'largest_error';

interface ExplainableAIPanelProps {
  activeTable: UserTable;
  forgedNet: CustomDeepNetResult | null;
  compatibleModels: TrainedMLModel[];
  selectedModelSource: string;
  onChangeModelSource: (source: string) => void;
  activePredictor: XaiPredictor | null;
  rowIndex: number;
  onChangeRowIndex: (idx: number) => void;
  shapResult: ShapExplanationResult | null;
  onShapResultChange: (res: ShapExplanationResult | null) => void;
  onCounterfactualChange?: (cf: CounterfactualResult | null) => void;
  onQuickTrainModel: () => void;
  onNavigateTab: (tab: 'neural-forge') => void;
  onNavigateSection: (section: ActiveSection) => void;
  onError: (msg: string | null) => void;
}

function formatSigned(n: number, digits = 3): string {
  const fixed = Math.abs(n).toFixed(digits);
  if (n > 1e-6) return `+${fixed}`;
  if (n < -1e-6) return `−${fixed}`;
  return `0.${'0'.repeat(digits)}`;
}

// --- True Cumulative SHAP Waterfall SVG Visualization ---
const ShapWaterfallChart: React.FC<{
  shap: ShapExplanationResult;
  highlightedFeature: string | null;
  onHoverFeature: (feature: string | null) => void;
}> = ({ shap, highlightedFeature, onHoverFeature }) => {
  const rows = shap.localContributions.slice(0, 10);
  const allValues = [
    shap.baseValue,
    shap.predictedValue,
    ...rows.flatMap((r) => [r.waterfallStart, r.waterfallEnd]),
  ];
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);
  const span = Math.max(1e-6, maxVal - minVal);
  const padVal = span * 0.14;
  const domainMin = minVal - padVal;
  const domainMax = maxVal + padVal;
  const domainSpan = domainMax - domainMin;

  const width = 660;
  const leftMargin = 164;
  const rightMargin = 86;
  const plotW = width - leftMargin - rightMargin;
  const rowH = 34;
  const topPad = 32;
  const bottomPad = 40;
  const totalRows = rows.length + 2; // Base + features + Final f(x)
  const height = topPad + totalRows * rowH + bottomPad;

  const toX = (val: number) => leftMargin + ((val - domainMin) / domainSpan) * plotW;
  const baseX = toX(shap.baseValue);
  const finalX = toX(shap.predictedValue);

  // Axis ticks (5 clean divisions)
  const ticks = Array.from({ length: 5 }, (_, i) => domainMin + (domainSpan * i) / 4);

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[540px] h-auto select-none"
        role="img"
        aria-label={`SHAP waterfall chart for row ${shap.rowIndex}`}
      >
        {/* Vertical grid lines */}
        {ticks.map((t, i) => {
          const tx = toX(t);
          return (
            <g key={i}>
              <line
                x1={tx}
                y1={topPad - 8}
                x2={tx}
                y2={height - bottomPad + 4}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={tx}
                y={height - 14}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
              >
                {t.toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* Base Value E[f(x)] reference line */}
        <line
          x1={baseX}
          y1={topPad - 10}
          x2={baseX}
          y2={height - bottomPad + 4}
          stroke="#64748b"
          strokeWidth={1.25}
          strokeDasharray="4 3"
        />

        {/* Row 0: Base Value */}
        {(() => {
          const y = topPad;
          return (
            <g>
              <text
                x={leftMargin - 10}
                y={y + rowH / 2 + 4}
                textAnchor="end"
                className="fill-slate-600 dark:fill-slate-300 text-[11px] font-medium"
              >
                Base E[f(x)]
              </text>
              <circle cx={baseX} cy={y + rowH / 2} r={4.5} fill="#64748b" />
              <text
                x={baseX + 10}
                y={y + rowH / 2 + 4}
                className="fill-slate-600 dark:fill-slate-300 text-[11px] font-mono"
              >
                {shap.baseValue.toFixed(3)}
              </text>
            </g>
          );
        })()}

        {/* Feature Waterfall Steps */}
        {rows.map((item, idx) => {
          const y = topPad + (idx + 1) * rowH;
          const xStart = toX(item.waterfallStart);
          const xEnd = toX(item.waterfallEnd);
          const barX = Math.min(xStart, xEnd);
          const barW = Math.max(3, Math.abs(xEnd - xStart));
          const isPos = item.contribution >= 0;
          const isHi = highlightedFeature === item.feature;

          // Connector from previous step
          const prevY = topPad + idx * rowH + rowH / 2;

          return (
            <g
              key={item.feature}
              onMouseEnter={() => onHoverFeature(item.feature)}
              onMouseLeave={() => onHoverFeature(null)}
              className="cursor-pointer"
            >
              {/* Subtle hover row highlight */}
              {isHi && (
                <rect
                  x={4}
                  y={y + 2}
                  width={width - 8}
                  height={rowH - 4}
                  rx={4}
                  className="fill-slate-100 dark:fill-slate-800/70"
                />
              )}
              {/* Vertical step connector */}
              <line
                x1={xStart}
                y1={prevY + 6}
                x2={xStart}
                y2={y + rowH / 2}
                stroke="currentColor"
                className="text-slate-300 dark:text-slate-700"
                strokeDasharray="2 2"
              />
              {/* Feature name & raw value */}
              <text
                x={leftMargin - 10}
                y={y + rowH / 2 - 1}
                textAnchor="end"
                className="fill-slate-800 dark:fill-slate-200 text-[11px] font-medium"
              >
                {item.feature.length > 18 ? `${item.feature.slice(0, 17)}…` : item.feature}
              </text>
              <text
                x={leftMargin - 10}
                y={y + rowH / 2 + 11}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[9.5px] font-mono"
              >
                = {item.value}
              </text>

              {/* Step bar */}
              <rect
                x={barX}
                y={y + 6}
                width={barW}
                height={rowH - 12}
                rx={3}
                fill={isPos ? '#10b981' : '#e11d48'}
                opacity={highlightedFeature && !isHi ? 0.45 : 0.92}
              />

              {/* Signed contribution value label */}
              <text
                x={isPos ? barX + barW + 6 : barX - 6}
                y={y + rowH / 2 + 4}
                textAnchor={isPos ? 'start' : 'end'}
                className={`text-[10.5px] font-mono font-semibold ${
                  isPos
                    ? 'fill-emerald-700 dark:fill-emerald-400'
                    : 'fill-rose-700 dark:fill-rose-400'
                }`}
              >
                {formatSigned(item.contribution, 3)}
              </text>
            </g>
          );
        })}

        {/* Final Row: Model Prediction f(x) */}
        {(() => {
          const y = topPad + (rows.length + 1) * rowH;
          const prevY = topPad + rows.length * rowH + rowH / 2;
          return (
            <g>
              <line
                x1={finalX}
                y1={prevY + 6}
                x2={finalX}
                y2={y + rowH / 2}
                stroke="#2563eb"
                strokeDasharray="2 2"
              />
              <text
                x={leftMargin - 10}
                y={y + rowH / 2 + 4}
                textAnchor="end"
                className="fill-blue-700 dark:fill-blue-400 text-[11px] font-semibold"
              >
                Prediction f(x)
              </text>
              <rect
                x={Math.min(baseX, finalX)}
                y={y + 11}
                width={Math.max(3, Math.abs(finalX - baseX))}
                height={12}
                rx={3}
                fill="#2563eb"
                opacity={0.22}
              />
              <circle cx={finalX} cy={y + rowH / 2} r={5.5} fill="#2563eb" />
              <text
                x={finalX + 10}
                y={y + rowH / 2 + 4}
                className="fill-blue-700 dark:fill-blue-400 text-[11px] font-mono font-semibold"
              >
                {shap.predictedValue.toFixed(3)}
              </text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
};

// --- Horizontal Force Breakdown Bar (Positive vs Negative Push) ---
const AdditiveForceBar: React.FC<{
  baseValue: number;
  predictedValue: number;
  items: { feature: string; effect: number; value: number }[];
  methodLabel: string;
  highlightedFeature: string | null;
  onHoverFeature: (feature: string | null) => void;
}> = ({ baseValue, predictedValue, items, methodLabel, highlightedFeature, onHoverFeature }) => {
  const positives = items.filter((i) => i.effect > 1e-6);
  const negatives = items.filter((i) => i.effect < -1e-6);
  const posSum = positives.reduce((a, b) => a + b.effect, 0);
  const negSum = negatives.reduce((a, b) => a + Math.abs(b.effect), 0);
  const totalForce = posSum + negSum || 1;
  const posPct = (posSum / totalForce) * 100;
  const negPct = (negSum / totalForce) * 100;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
          <span className="font-medium text-slate-900 dark:text-slate-100">
            {methodLabel} Force Decomposition
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">Base {baseValue.toFixed(3)}</span>
          <span aria-hidden="true">→</span>
          <span className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
            f(x) = {predictedValue.toFixed(3)}
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
          <span className="text-emerald-700 dark:text-emerald-400">
            Higher +{posSum.toFixed(3)}
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span className="text-rose-700 dark:text-rose-400">
            Lower −{negSum.toFixed(3)}
          </span>
        </div>
      </div>

      {/* Stacked proportional force bar */}
      <div className="w-full h-7 rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 flex bg-slate-100 dark:bg-slate-800/60">
        {/* Positive segments */}
        {positives.length > 0 && (
          <div className="flex h-full" style={{ width: `${posPct}%` }}>
            {positives.map((item, idx) => {
              const segPct = (item.effect / (posSum || 1)) * 100;
              const isHi = highlightedFeature === item.feature;
              return (
                <button
                  key={item.feature}
                  type="button"
                  onMouseEnter={() => onHoverFeature(item.feature)}
                  onMouseLeave={() => onHoverFeature(null)}
                  title={`${item.feature} = ${item.value} (${formatSigned(item.effect)})`}
                  style={{ width: `${segPct}%` }}
                  className={`h-full border-r border-white/40 dark:border-slate-950/40 transition-opacity flex items-center justify-center overflow-hidden px-1 text-[10px] font-mono text-white ${
                    idx % 2 === 0 ? 'bg-emerald-600' : 'bg-emerald-500'
                  } ${highlightedFeature && !isHi ? 'opacity-40' : 'opacity-100'}`}
                >
                  {segPct > 14 ? (
                    <span className="truncate">
                      {item.feature} +{item.effect.toFixed(2)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        {/* Negative segments */}
        {negatives.length > 0 && (
          <div className="flex h-full" style={{ width: `${negPct}%` }}>
            {negatives.map((item, idx) => {
              const segPct = (Math.abs(item.effect) / (negSum || 1)) * 100;
              const isHi = highlightedFeature === item.feature;
              return (
                <button
                  key={item.feature}
                  type="button"
                  onMouseEnter={() => onHoverFeature(item.feature)}
                  onMouseLeave={() => onHoverFeature(null)}
                  title={`${item.feature} = ${item.value} (${formatSigned(item.effect)})`}
                  style={{ width: `${segPct}%` }}
                  className={`h-full border-r border-white/40 dark:border-slate-950/40 transition-opacity flex items-center justify-center overflow-hidden px-1 text-[10px] font-mono text-white ${
                    idx % 2 === 0 ? 'bg-rose-600' : 'bg-rose-500'
                  } ${highlightedFeature && !isHi ? 'opacity-40' : 'opacity-100'}`}
                >
                  {segPct > 14 ? (
                    <span className="truncate">
                      {item.feature} −{Math.abs(item.effect).toFixed(2)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const ExplainableAIPanel: React.FC<ExplainableAIPanelProps> = ({
  activeTable,
  forgedNet,
  compatibleModels,
  selectedModelSource,
  onChangeModelSource,
  activePredictor,
  rowIndex,
  onChangeRowIndex,
  shapResult,
  onShapResultChange,
  onCounterfactualChange,
  onQuickTrainModel,
  onNavigateTab,
  onNavigateSection,
  onError,
}) => {
  const [methodView, setMethodView] = useState<XaiMethodView>('shap');
  const [limeResult, setLimeResult] = useState<LimeExplanationResult | null>(null);
  const [highlightedFeature, setHighlightedFeature] = useState<string | null>(null);

  // LIME hyperparameters
  const [limeKernelWidth, setLimeKernelWidth] = useState<number>(0.75);
  const [limeSamples, setLimeSamples] = useState<number>(240);
  const [limeRidgeAlpha, setLimeRidgeAlpha] = useState<number>(0.05);

  // Individual record browser state
  const [rowSearch, setRowSearch] = useState('');
  const [rowSort, setRowSort] = useState<RowSortMode>('index');

  // What-If & Counterfactual state
  const [whatIfValues, setWhatIfValues] = useState<Record<string, number>>({});
  const [usingCustomWhatIf, setUsingCustomWhatIf] = useState(false);
  const [desiredOutcome, setDesiredOutcome] = useState('');
  const [counterfactual, setCounterfactual] = useState<CounterfactualResult | null>(null);

  // Scored preview rows for clicking any individual prediction
  const scoredRows = useMemo(() => {
    if (!activePredictor) return [];
    try {
      return scoreTablePreviewRows(activeTable, activePredictor, 120);
    } catch {
      return [];
    }
  }, [activeTable, activePredictor]);

  const filteredScoredRows = useMemo(() => {
    const q = rowSearch.trim().toLowerCase();
    const list = q
      ? scoredRows.filter(
          (r) =>
            r.label.toLowerCase().includes(q) ||
            String(r.rowIndex).includes(q) ||
            String(r.predicted).includes(q)
        )
      : [...scoredRows];

    if (rowSort === 'highest_pred') {
      list.sort((a, b) => b.predicted - a.predicted);
    } else if (rowSort === 'lowest_pred') {
      list.sort((a, b) => a.predicted - b.predicted);
    } else if (rowSort === 'largest_error') {
      list.sort((a, b) => (b.absResidual ?? -1) - (a.absResidual ?? -1));
    } else {
      list.sort((a, b) => a.rowIndex - b.rowIndex);
    }
    return list;
  }, [scoredRows, rowSearch, rowSort]);

  // Auto-compute both SHAP & LIME whenever predictor, rowIndex, or LIME params change
  const runExplanations = (overrideInput?: Record<string, number>) => {
    if (!activePredictor) return;
    onError(null);
    try {
      const shap = computeShapExplanation(activeTable, activePredictor, rowIndex, overrideInput);
      const lime = computeLimeExplanation(activeTable, activePredictor, rowIndex, {
        kernelWidth: limeKernelWidth,
        numSamples: limeSamples,
        ridgeAlpha: limeRidgeAlpha,
        overrideInput,
      });
      onShapResultChange(shap);
      setLimeResult(lime);
      if (!overrideInput) {
        const nextInputs: Record<string, number> = {};
        shap.localContributions.forEach((c) => {
          nextInputs[c.feature] = c.value;
        });
        setWhatIfValues(nextInputs);
        setUsingCustomWhatIf(false);
        setDesiredOutcome(String(Number((shap.predictedValue * 1.15).toFixed(2))));
        setCounterfactual(null);
        onCounterfactualChange?.(null);
      } else {
        setUsingCustomWhatIf(true);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Explainable AI computation failed.');
    }
  };

  useEffect(() => {
    if (!activePredictor) {
      onShapResultChange(null);
      setLimeResult(null);
      return;
    }
    runExplanations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTable.id, activePredictor, rowIndex, limeKernelWidth, limeSamples, limeRidgeAlpha]);

  const comparison = useMemo(() => {
    if (!shapResult || !limeResult) return null;
    return computeXaiComparison(shapResult, limeResult);
  }, [shapResult, limeResult]);

  const liveWhatIfPrediction = useMemo(() => {
    if (!activePredictor || Object.keys(whatIfValues).length === 0) return null;
    try {
      if (activePredictor.kind === 'custom') {
        return Number(predictCustomDeepNet(activePredictor.net, whatIfValues).toFixed(4));
      }
      const scored = scoreNumericPrediction(activePredictor.model, whatIfValues);
      return scored !== null ? Number(scored.toFixed(4)) : null;
    } catch {
      return null;
    }
  }, [activePredictor, whatIfValues]);

  const handleSolveCounterfactual = () => {
    if (!activePredictor) return;
    const goal = Number(desiredOutcome);
    if (!Number.isFinite(goal)) {
      onError('Enter a valid numeric desired outcome target.');
      return;
    }
    onError(null);
    try {
      const cf = solveCounterfactual(activeTable, activePredictor, whatIfValues, goal);
      setCounterfactual(cf);
      onCounterfactualChange?.(cf);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Counterfactual search failed.');
    }
  };

  const handleApplyCounterfactual = () => {
    if (!counterfactual) return;
    const next: Record<string, number> = { ...whatIfValues };
    counterfactual.deltas.forEach((d) => {
      next[d.feature] = d.suggestedValue;
    });
    setWhatIfValues(next);
    runExplanations(next);
  };

  const activeModelMeta = useMemo(() => {
    if (!activePredictor) return null;
    if (activePredictor.kind === 'custom') {
      return {
        name: `Forged DeepNet [${activePredictor.net.layerSizes.join(' → ')}]`,
        algo: activePredictor.net.activation.toUpperCase(),
        target: activePredictor.net.targetName,
        featureCount: activePredictor.net.featureNames.length,
        r2: activePredictor.net.metrics.r2,
      };
    }
    return {
      name: activePredictor.model.name,
      algo: activePredictor.model.algorithm,
      target: activePredictor.model.target || 'target',
      featureCount: activePredictor.model.features.length,
      r2: activePredictor.model.metrics.r2,
    };
  }, [activePredictor]);

  const maxRowIdx = Math.max(0, scoredRows.length - 1);

  // Empty State when no active model exists for this table
  if (!activePredictor) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center space-y-4">
        <div className="w-11 h-11 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-center mx-auto">
          <Compass className="w-5 h-5 text-blue-600 dark:text-blue-400" />
        </div>
        <div className="space-y-1.5 max-w-lg mx-auto">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Train or Select an Active Model to Inspect Individual Predictions
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Explainable AI (SHAP Waterfall & LIME Local Surrogate) inspects how each feature drives
            an individual record&apos;s prediction. Train a Deep Net instantly on{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">{activeTable.name}</span>{' '}
            or build a model in ML Pipelines.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onQuickTrainModel}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Quick-Train Active DeepNet
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('neural-forge')}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            Configure in Neural Forge
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('ml-pipelines')}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            Open ML Pipelines
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Control Bar: Model Picker + Record Navigation + Method Switcher */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1 min-w-[240px] flex-1 max-w-md">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Active Model Explained
            </label>
            <select
              value={selectedModelSource}
              onChange={(e) => onChangeModelSource(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            >
              {forgedNet && (
                <option value="forged">
                  Forged DeepNet [{forgedNet.layerSizes.join('→')}] · Target: {forgedNet.targetName} (R² {forgedNet.metrics.r2})
                </option>
              )}
              {compatibleModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.algorithm}) · Target: {m.target || 'y'}
                </option>
              ))}
            </select>
          </div>

          {/* Stepper & Row # Selector */}
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Inspect Prediction Row
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onChangeRowIndex(Math.max(0, rowIndex - 1))}
                  disabled={rowIndex <= 0}
                  aria-label="Previous record"
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={0}
                  max={maxRowIdx}
                  value={rowIndex}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n)) {
                      onChangeRowIndex(Math.max(0, Math.min(maxRowIdx, Math.floor(n))));
                    }
                  }}
                  className="w-20 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums text-center text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => onChangeRowIndex(Math.min(maxRowIdx, rowIndex + 1))}
                  disabled={rowIndex >= maxRowIdx}
                  aria-label="Next record"
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => runExplanations()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Recompute XAI
            </button>
          </div>
        </div>

        {/* Clean Unboxed Metadata Strip + Interactive Method Switcher */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {activeModelMeta && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {activeModelMeta.name}
              </span>
              <span aria-hidden="true">·</span>
              <span>Target: {activeModelMeta.target}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{activeModelMeta.featureCount} features</span>
              {usingCustomWhatIf && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-blue-600 dark:text-blue-400">
                    Explaining custom What-If scenario
                  </span>
                </>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
            {(
              [
                { id: 'shap', label: 'SHAP Waterfall' },
                { id: 'lime', label: 'LIME Local Surrogate' },
                { id: 'compare', label: 'SHAP vs LIME' },
                { id: 'whatif', label: 'What-If & Counterfactual' },
              ] as { id: XaiMethodView; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMethodView(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  methodView === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Split: Left Individual Prediction Browser (3 cols) + Right XAI Inspector (9 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Individual Prediction Record Browser */}
        <div className="xl:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Individual Predictions
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {filteredScoredRows.length} rows
            </span>
          </div>

          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rowSearch}
                onChange={(e) => setRowSearch(e.target.value)}
                placeholder="Filter by row # or label..."
                className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <select
              value={rowSort}
              onChange={(e) => setRowSort(e.target.value as RowSortMode)}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-300"
            >
              <option value="index">Sort: Dataset Order</option>
              <option value="largest_error">Sort: Largest Prediction Error</option>
              <option value="highest_pred">Sort: Highest Prediction</option>
              <option value="lowest_pred">Sort: Lowest Prediction</option>
            </select>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[460px] overflow-y-auto -mx-1 px-1">
            {filteredScoredRows.map((row) => {
              const isSelected = row.rowIndex === rowIndex;
              return (
                <button
                  key={row.rowId}
                  type="button"
                  onClick={() => onChangeRowIndex(row.rowIndex)}
                  className={`w-full text-left py-2.5 px-2.5 rounded-lg transition-colors flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">
                      #{row.rowIndex}{' '}
                      {row.label !== `Row #${row.rowIndex}` ? `· ${row.label}` : ''}
                    </p>
                    {row.actual !== undefined && (
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Actual {row.actual.toFixed(2)} · Err{' '}
                        {formatSigned(row.residual ?? 0, 2)}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-xs font-mono tabular-nums font-semibold ${
                        isSelected
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {row.predicted.toFixed(2)}
                    </p>
                  </div>
                </button>
              );
            })}
            {filteredScoredRows.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">
                No matching prediction rows.
              </p>
            )}
          </div>
        </div>

        {/* Right Primary XAI Workspace */}
        <div className="xl:col-span-9 space-y-5">
          {shapResult && limeResult && (
            <>
              {/* 4-Metric Flat Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Baseline E[f(x)]
                  </p>
                  <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                    {shapResult.baseValue.toFixed(3)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Expected mean prediction
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Predicted f(x) · Row #{shapResult.rowIndex}
                  </p>
                  <p className="text-lg font-semibold font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-1">
                    {shapResult.predictedValue.toFixed(3)}
                  </p>
                  <p
                    className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                      shapResult.predictedValue >= shapResult.baseValue
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {formatSigned(shapResult.predictedValue - shapResult.baseValue, 3)} vs baseline
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {shapResult.actualValue !== undefined ? 'Actual vs Residual' : 'Scenario Mode'}
                  </p>
                  <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                    {shapResult.actualValue !== undefined
                      ? shapResult.actualValue.toFixed(3)
                      : 'What-If'}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                    {shapResult.actualValue !== undefined
                      ? `Residual ${formatSigned(shapResult.predictedValue - shapResult.actualValue, 3)}`
                      : 'Hypothetical input edit'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    LIME Local R² · SHAP Agreement
                  </p>
                  <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                    {(limeResult.localR2 * 100).toFixed(1)}%
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                    {comparison
                      ? `r = ${comparison.pearsonCorrelation} · ${comparison.signAgreementCount}/${comparison.totalFeatures} signs match`
                      : `MAE ${limeResult.localMae.toFixed(3)}`}
                  </p>
                </div>
              </div>

              {/* Force Decomposition Bar */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <AdditiveForceBar
                  baseValue={
                    methodView === 'lime' ? limeResult.intercept : shapResult.baseValue
                  }
                  predictedValue={
                    methodView === 'lime'
                      ? limeResult.surrogatePrediction
                      : shapResult.predictedValue
                  }
                  methodLabel={methodView === 'lime' ? 'LIME Surrogate' : 'SHAP Additive'}
                  items={
                    methodView === 'lime'
                      ? limeResult.weights.map((w) => ({
                          feature: w.feature,
                          effect: w.localEffect,
                          value: w.value,
                        }))
                      : shapResult.localContributions.map((c) => ({
                          feature: c.feature,
                          effect: c.contribution,
                          value: c.value,
                        }))
                  }
                  highlightedFeature={highlightedFeature}
                  onHoverFeature={setHighlightedFeature}
                />
              </div>

              {/* VIEW 1: SHAP WATERFALL & LOCAL/GLOBAL BREAKDOWN */}
              {methodView === 'shap' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          SHAP Cumulative Waterfall (Row #{shapResult.rowIndex})
                        </h3>
                        <p className="text-xs text-slate-500">
                          Exact coalition attribution stepping from dataset baseline E[f(x)] to the individual prediction.
                        </p>
                      </div>
                    </div>
                    <ShapWaterfallChart
                      shap={shapResult}
                      highlightedFeature={highlightedFeature}
                      onHoverFeature={setHighlightedFeature}
                    />
                  </div>

                  <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Local SHAP vs Global Mean |SHAP|
                      </h3>
                      <p className="text-xs text-slate-500">
                        Compare this record&apos;s feature push against overall model sensitivity.
                      </p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                            <th className="py-2 pr-2 font-medium">Feature</th>
                            <th className="py-2 px-2 font-medium text-right">Value</th>
                            <th className="py-2 px-2 font-medium text-right">SHAP φ</th>
                            <th className="py-2 pl-2 font-medium text-right">Global |φ|</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {shapResult.localContributions.map((c) => {
                            const globalItem = shapResult.globalImportance.find(
                              (g) => g.feature === c.feature
                            );
                            const isHi = highlightedFeature === c.feature;
                            return (
                              <tr
                                key={c.feature}
                                onMouseEnter={() => setHighlightedFeature(c.feature)}
                                onMouseLeave={() => setHighlightedFeature(null)}
                                className={
                                  isHi ? 'bg-slate-50 dark:bg-slate-800/60' : undefined
                                }
                              >
                                <td className="py-2 pr-2 font-medium text-slate-800 dark:text-slate-200 truncate max-w-[120px]">
                                  {c.feature}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                  {c.value}
                                </td>
                                <td
                                  className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                                    c.contribution >= 0
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-rose-700 dark:text-rose-400'
                                  }`}
                                >
                                  {formatSigned(c.contribution, 3)}
                                </td>
                                <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {(globalItem?.meanAbsShap ?? 0).toFixed(3)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* VIEW 2: LIME LOCAL SURROGATE MODEL */}
              {methodView === 'lime' && (
                <div className="space-y-5">
                  {/* LIME Hyperparameter Controls */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-6">
                    <div className="flex items-center gap-3 min-w-[210px] flex-1">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        Kernel Width (σ)
                      </label>
                      <input
                        type="range"
                        min={0.25}
                        max={2.0}
                        step={0.05}
                        value={limeKernelWidth}
                        onChange={(e) => setLimeKernelWidth(Number(e.target.value))}
                        className="flex-1 accent-blue-600"
                      />
                      <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 w-10 text-right">
                        {limeKernelWidth.toFixed(2)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        Perturbations
                      </label>
                      <select
                        value={limeSamples}
                        onChange={(e) => setLimeSamples(Number(e.target.value))}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                      >
                        <option value={100}>100 neighbors</option>
                        <option value={240}>240 neighbors</option>
                        <option value={450}>450 neighbors</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        Ridge λ
                      </label>
                      <select
                        value={limeRidgeAlpha}
                        onChange={(e) => setLimeRidgeAlpha(Number(e.target.value))}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                      >
                        <option value={0.01}>0.01</option>
                        <option value={0.05}>0.05</option>
                        <option value={0.25}>0.25</option>
                        <option value={1.0}>1.00</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    {/* LIME Signed Local Effects Bar Chart */}
                    <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          LIME Local Surrogate Feature Importance
                        </h3>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          g(x) = {limeResult.intercept.toFixed(3)} + Σ βⱼ·zⱼ ={' '}
                          {limeResult.surrogatePrediction.toFixed(3)} · Black-box f(x) ={' '}
                          {limeResult.modelPrediction.toFixed(3)}
                        </p>
                      </div>
                      <div className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={limeResult.weights}
                            layout="vertical"
                            margin={{ left: 16, right: 24, top: 8, bottom: 8 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis type="number" tick={{ fontSize: 11 }} />
                            <YAxis
                              type="category"
                              dataKey="feature"
                              width={118}
                              tick={{ fontSize: 11 }}
                            />
                            <Tooltip
                              formatter={(val: unknown) => [
                                formatSigned(Number(val), 4),
                                'LIME Local Effect',
                              ]}
                            />
                            <ReferenceLine x={0} stroke="#64748b" />
                            <Bar dataKey="localEffect" name="LIME Local Effect" radius={[3, 3, 3, 3]}>
                              {limeResult.weights.map((entry, idx) => (
                                <Cell
                                  key={idx}
                                  fill={entry.localEffect >= 0 ? '#10b981' : '#e11d48'}
                                />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Local Fidelity Scatter Plot */}
                    <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Local Surrogate Fidelity (Neighborhood)
                        </h3>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          Weighted Local R² = {(limeResult.localR2 * 100).toFixed(1)}% · Weighted MAE ={' '}
                          {limeResult.localMae.toFixed(4)}
                        </p>
                      </div>
                      <div className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                          <ScatterChart margin={{ top: 10, right: 16, bottom: 20, left: 6 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis
                              type="number"
                              dataKey="modelPred"
                              name="Model f(z)"
                              tick={{ fontSize: 10 }}
                              label={{
                                value: 'Active Model f(z)',
                                position: 'insideBottom',
                                offset: -10,
                                fontSize: 10,
                              }}
                            />
                            <YAxis
                              type="number"
                              dataKey="surrogatePred"
                              name="LIME g(z)"
                              tick={{ fontSize: 10 }}
                              label={{
                                value: 'LIME g(z)',
                                angle: -90,
                                position: 'insideLeft',
                                fontSize: 10,
                              }}
                            />
                            <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                            <Scatter
                              name="Perturbed Neighbors"
                              data={limeResult.neighborhoodSamples}
                              fill="#2563eb"
                              fillOpacity={0.7}
                            />
                          </ScatterChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  {/* Detailed LIME Local Rule Table */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Local Linear Surrogate Weights & Feature Conditions
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                            <th className="py-2 pr-3 font-medium">Feature</th>
                            <th className="py-2 px-3 font-medium">Instance Condition</th>
                            <th className="py-2 px-3 font-medium text-right">Slope β (per +1σ)</th>
                            <th className="py-2 px-3 font-medium text-right">Local Effect (β·z)</th>
                            <th className="py-2 pl-3 font-medium text-right">Direction</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {limeResult.weights.map((w) => (
                            <tr key={w.feature}>
                              <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                                {w.feature}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                {w.conditionLabel}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {formatSigned(w.linearWeight, 3)}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                                  w.localEffect >= 0
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-rose-700 dark:text-rose-400'
                                }`}
                              >
                                {formatSigned(w.localEffect, 3)}
                              </td>
                              <td className="py-2.5 pl-3 text-right text-slate-600 dark:text-slate-400">
                                {w.direction === 'positive' ? 'Increases prediction' : 'Decreases prediction'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* VIEW 3: SHAP VS LIME SIDE-BY-SIDE COMPARISON */}
              {methodView === 'compare' && comparison && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <GitCompare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          SHAP Coalition vs LIME Surrogate Comparison
                        </h3>
                        <p className="text-xs text-slate-500">
                          Divergences indicate local non-linear curvature or feature interaction effects in the active model.
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        Pearson r = {comparison.pearsonCorrelation} · {comparison.signAgreementPct}% sign match
                      </span>
                    </div>

                    <div className="h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={comparison.rows}
                          layout="vertical"
                          margin={{ left: 16, right: 24, top: 8, bottom: 8 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis type="number" tick={{ fontSize: 11 }} />
                          <YAxis
                            type="category"
                            dataKey="feature"
                            width={116}
                            tick={{ fontSize: 11 }}
                          />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <ReferenceLine x={0} stroke="#64748b" />
                          <Bar dataKey="shapContribution" name="SHAP φᵢ" fill="#2563eb" radius={[2, 2, 2, 2]} />
                          <Bar dataKey="limeEffect" name="LIME Local Effect" fill="#f59e0b" radius={[2, 2, 2, 2]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Rank & Direction Consensus Table
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                            <th className="py-2 pr-2 font-medium">Feature</th>
                            <th className="py-2 px-2 font-medium text-right">SHAP (#)</th>
                            <th className="py-2 px-2 font-medium text-right">LIME (#)</th>
                            <th className="py-2 pl-2 font-medium text-right">Agreement</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {comparison.rows.map((r) => (
                            <tr key={r.feature}>
                              <td className="py-2 pr-2 font-medium text-slate-800 dark:text-slate-200 truncate max-w-[110px]">
                                {r.feature}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {formatSigned(r.shapContribution, 2)} (#{r.shapRank})
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {formatSigned(r.limeEffect, 2)} (#{r.limeRank})
                              </td>
                              <td
                                className={`py-2 pl-2 text-right font-medium ${
                                  r.sameDirection
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {r.sameDirection ? 'Aligned' : 'Divergent'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* VIEW 4: INTERACTIVE WHAT-IF SLIDERS & COUNTERFACTUAL SOLVER */}
              {methodView === 'whatif' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          Interactive Feature Perturbation (What-If)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Slide features within observed dataset bounds to inspect prediction sensitivity, then re-explain.
                        </p>
                      </div>
                      {liveWhatIfPrediction !== null && (
                        <div className="text-right font-mono tabular-nums">
                          <p className="text-sm font-semibold text-blue-600 dark:text-blue-400">
                            Live f(x&apos;) = {liveWhatIfPrediction.toFixed(3)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatSigned(liveWhatIfPrediction - shapResult.predictedValue, 3)} vs current
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                      {shapResult.featureBounds.map((bound) => {
                        const val = whatIfValues[bound.feature] ?? bound.mean;
                        const span = Math.max(1e-4, bound.max - bound.min);
                        const step = Number((span / 100).toPrecision(2)) || 0.01;
                        return (
                          <div key={bound.feature} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                                {bound.feature}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                  [{bound.min.toFixed(1)} .. {bound.max.toFixed(1)}]
                                </span>
                                <input
                                  type="number"
                                  step="any"
                                  value={val}
                                  onChange={(e) =>
                                    setWhatIfValues((prev) => ({
                                      ...prev,
                                      [bound.feature]: Number(e.target.value),
                                    }))
                                  }
                                  className="w-24 h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-right font-mono tabular-nums text-xs"
                                />
                              </div>
                            </div>
                            <input
                              type="range"
                              min={bound.min}
                              max={bound.max}
                              step={step}
                              value={Math.max(bound.min, Math.min(bound.max, val))}
                              onChange={(e) =>
                                setWhatIfValues((prev) => ({
                                  ...prev,
                                  [bound.feature]: Number(e.target.value),
                                }))
                              }
                              className="w-full accent-blue-600"
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => runExplanations(whatIfValues)}
                        className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        Explain What-If with SHAP & LIME
                      </button>
                      <button
                        type="button"
                        onClick={() => runExplanations()}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset to Row #{rowIndex}
                      </button>
                    </div>
                  </div>

                  {/* Counterfactual Path Solver */}
                  <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        Inverse Counterfactual Path Solver
                      </h3>
                      <p className="text-xs text-slate-500">
                        Find the smallest realistic feature adjustments needed to reach a desired target outcome.
                      </p>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="any"
                        value={desiredOutcome}
                        onChange={(e) => setDesiredOutcome(e.target.value)}
                        placeholder="Desired target prediction"
                        className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={handleSolveCounterfactual}
                        className="px-3.5 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                      >
                        Solve Path
                      </button>
                    </div>

                    {counterfactual ? (
                      <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                          <span className="text-slate-500">
                            {counterfactual.originalPrediction.toFixed(2)} →{' '}
                            <strong className="text-emerald-700 dark:text-emerald-400">
                              {counterfactual.achievedPrediction.toFixed(2)}
                            </strong>
                          </span>
                          <span className="text-slate-500">
                            Goal {counterfactual.targetPrediction.toFixed(2)} · {counterfactual.stepsUsed} steps
                          </span>
                        </div>

                        <div className="space-y-1.5 max-h-56 overflow-y-auto">
                          {counterfactual.deltas
                            .filter((d) => Math.abs(d.delta) > 1e-4)
                            .map((d) => (
                              <div
                                key={d.feature}
                                className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800/80 last:border-0"
                              >
                                <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[120px]">
                                  {d.feature}
                                </span>
                                <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                  {d.originalValue.toFixed(2)} →{' '}
                                  <strong className="text-slate-900 dark:text-slate-100">
                                    {d.suggestedValue.toFixed(2)}
                                  </strong>{' '}
                                  <span
                                    className={
                                      d.delta >= 0
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-rose-700 dark:text-rose-400'
                                    }
                                  >
                                    ({formatSigned(d.pctChange, 1)}%)
                                  </span>
                                </span>
                              </div>
                            ))}
                          {counterfactual.deltas.every((d) => Math.abs(d.delta) <= 1e-4) && (
                            <p className="text-xs text-slate-500">
                              Current instance already matches the target goal.
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={handleApplyCounterfactual}
                          className="w-full h-9 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-medium transition-colors"
                        >
                          Apply Path & Re-Explain with SHAP & LIME
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 pt-2">
                        Enter a target value above and click &ldquo;Solve Path&rdquo; to compute minimal feature changes.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
