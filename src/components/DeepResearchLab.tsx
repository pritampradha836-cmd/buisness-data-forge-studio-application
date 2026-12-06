import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BrainCircuit,
  Calendar,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  GitBranch,
  Layers,
  Loader2,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Sliders,
  Sparkles,
  Target,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { User } from 'firebase/auth';
import type {
  ActiveSection,
  BusinessIntegration,
  TrainedMLModel,
  UserBusinessProfile,
  UserTable,
} from '../types/data';
import {
  computeDriftAnalysis,
  computePcaProjection,
  computeWelchABTest,
  materializeEngineeredTable,
  synthesizeEngineeredFeatures,
  trainCustomDeepNetwork,
  type CounterfactualResult,
  type CustomDeepNetResult,
  type DeepActivation,
  type DriftAnalysisResult,
  type EngineeredFeatureCandidate,
  type PcaResult,
  type ShapExplanationResult,
  type WelchABTestResult,
} from '../lib/deepLabEngine';
import { ExplainableAIPanel } from './ExplainableAIPanel';
import { GoogleWorkspaceActionBar, type GoogleBridgeProps } from './GoogleWorkspaceActionBar';
import {
  createCalendarEvent,
  createGoogleDocReport,
  exportTableToGoogleSheet,
} from '../lib/googleWorkspaceApi';
import { logWorkspaceActivity } from '../lib/firestoreSync';

type DeepLabSubTab = 'neural-forge' | 'xai-whatif' | 'pca-features' | 'drift-ab' | 'model-card';

interface ModelCardBrief {
  modelCardTitle: string;
  executiveSummary: string;
  architectureInsights: string[];
  featureRecommendations: string[];
  riskFlags: string[];
  integrationActions: {
    channel: string;
    triggerCondition: string;
    recommendedAction: string;
  }[];
}

interface ConfirmModalState {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

interface DeepResearchLabProps {
  tables: UserTable[];
  activeTable: UserTable | null;
  models: TrainedMLModel[];
  activeProfile: UserBusinessProfile | null;
  integrations: BusinessIntegration[];
  googleUser: User | null;
  accessToken: string | null;
  onSelectTable: (tableId: string) => void;
  onSaveModel: (model: TrainedMLModel) => void;
  onCreateTable: (table: UserTable) => void;
  onOpenImport: () => void;
  onNavigate: (section: ActiveSection) => void;
  googleBridge?: GoogleBridgeProps;
  focusXaiModelId?: string | null;
}

const SEGMENT_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#e11d48', '#7c3aed', '#0891b2'];

// --- Interactive SVG Neural Network Weight Topology Visualizer ---
const NeuralTopologySvg: React.FC<{
  net: CustomDeepNetResult;
}> = ({ net }) => {
  const [selectedNode, setSelectedNode] = useState<{ layer: number; idx: number } | null>(null);

  const width = 680;
  const height = 280;
  const padX = 88;
  const padY = 26;

  // Cap displayed nodes per layer at 12 for crisp visual legibility
  const displaySizes = net.layerSizes.map((s) => Math.min(12, s));
  const numLayers = displaySizes.length;

  const nodeCoords = displaySizes.map((count, lIdx) => {
    const x =
      numLayers === 1 ? width / 2 : padX + (lIdx * (width - padX * 2)) / (numLayers - 1);
    const usableH = height - padY * 2;
    return Array.from({ length: count }, (_, nIdx) => {
      const y = count === 1 ? height / 2 : padY + (nIdx * usableH) / (count - 1);
      return { x, y };
    });
  });

  // Compute max absolute weight for opacity scaling
  let maxAbsW = 0.01;
  for (const lay of net.layers) {
    for (const row of lay.weights) {
      for (const w of row) {
        if (Math.abs(w) > maxAbsW) maxAbsW = Math.abs(w);
      }
    }
  }

  const inspectedInfo = useMemo(() => {
    if (!selectedNode) return null;
    const { layer, idx } = selectedNode;
    if (layer === 0) {
      return {
        title: `Input Feature: ${net.featureNames[idx] || `x${idx}`}`,
        detail: `Mean: ${net.means[idx]?.toFixed(3) ?? '—'} · Std: ${net.stds[idx]?.toFixed(3) ?? '—'}`,
      };
    }
    const lay = net.layers[layer - 1];
    const bias = lay?.biases[idx] ?? 0;
    const wRow = lay?.weights[idx] || [];
    const avgAbsW =
      wRow.length > 0 ? wRow.reduce((a, b) => a + Math.abs(b), 0) / wRow.length : 0;
    const label =
      layer === numLayers - 1 ? `Output: ${net.targetName}` : `Hidden L${layer} · Neuron ${idx + 1}`;
    return {
      title: label,
      detail: `Bias: ${bias.toFixed(4)} · Mean |w|: ${avgAbsW.toFixed(4)} · Activation: ${
        layer === numLayers - 1 ? 'Linear' : net.activation.toUpperCase()
      }`,
    };
  }, [net, numLayers, selectedNode]);

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[260px] min-w-[540px] block">
          {/* Synaptic Connections */}
          {net.layers.map((lay, lIdx) =>
            nodeCoords[lIdx + 1].map((dst, i) =>
              nodeCoords[lIdx].map((src, j) => {
                const w = lay.weights[i]?.[j] ?? 0;
                const normMag = Math.min(1, Math.abs(w) / maxAbsW);
                const isHighlighted =
                  selectedNode &&
                  ((selectedNode.layer === lIdx && selectedNode.idx === j) ||
                    (selectedNode.layer === lIdx + 1 && selectedNode.idx === i));
                const opacity = selectedNode
                  ? isHighlighted
                    ? 0.92
                    : 0.08
                  : 0.14 + normMag * 0.68;
                return (
                  <line
                    key={`e_${lIdx}_${j}_${i}`}
                    x1={src.x}
                    y1={src.y}
                    x2={dst.x}
                    y2={dst.y}
                    stroke={w >= 0 ? '#10b981' : '#f43f5e'}
                    strokeWidth={0.7 + normMag * 2.2}
                    strokeOpacity={opacity}
                  />
                );
              })
            )
          )}

          {/* Nodes */}
          {nodeCoords.map((layerNodes, lIdx) =>
            layerNodes.map((pt, nIdx) => {
              const isSelected = selectedNode?.layer === lIdx && selectedNode?.idx === nIdx;
              const isInput = lIdx === 0;
              const isOutput = lIdx === numLayers - 1;
              const fill = isInput ? '#2563eb' : isOutput ? '#0f172a' : '#334155';
              return (
                <g
                  key={`n_${lIdx}_${nIdx}`}
                  onClick={() =>
                    setSelectedNode((prev) =>
                      prev?.layer === lIdx && prev?.idx === nIdx ? null : { layer: lIdx, idx: nIdx }
                    )
                  }
                  className="cursor-pointer"
                >
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 10 : 7.5}
                    fill={fill}
                    stroke={isSelected ? '#f59e0b' : '#ffffff'}
                    strokeWidth={isSelected ? 2.5 : 1.5}
                  />
                  {isInput && (
                    <text
                      x={pt.x - 13}
                      y={pt.y + 3}
                      textAnchor="end"
                      className="fill-slate-600 dark:fill-slate-400 text-[9px] font-mono"
                    >
                      {(net.featureNames[nIdx] || `x${nIdx}`).slice(0, 11)}
                    </text>
                  )}
                  {isOutput && (
                    <text
                      x={pt.x + 13}
                      y={pt.y + 3}
                      textAnchor="start"
                      className="fill-slate-800 dark:fill-slate-200 text-[10px] font-semibold font-mono"
                    >
                      {net.targetName.slice(0, 12)}
                    </text>
                  )}
                </g>
              );
            })
          )}

          {/* Layer Captions */}
          {nodeCoords.map((layerNodes, lIdx) => {
            const x = layerNodes[0]?.x ?? 0;
            const caption =
              lIdx === 0
                ? `Input (${net.layerSizes[lIdx]})`
                : lIdx === numLayers - 1
                ? 'Output (1)'
                : `Hidden ${lIdx} (${net.layerSizes[lIdx]})`;
            return (
              <text
                key={`cap_${lIdx}`}
                x={x}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-medium"
              >
                {caption}
              </text>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-emerald-500 inline-block" /> Positive Weight
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-rose-500 inline-block" /> Negative Weight
          </span>
          <span>Click any neuron to inspect weights & bias</span>
        </div>
        {inspectedInfo && (
          <div className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
            <span className="font-semibold">{inspectedInfo.title}</span> — {inspectedInfo.detail}
          </div>
        )}
      </div>
    </div>
  );
};

export const DeepResearchLab: React.FC<DeepResearchLabProps> = ({
  tables,
  activeTable,
  models,
  activeProfile,
  integrations,
  googleUser,
  accessToken,
  onSelectTable,
  onSaveModel,
  onCreateTable,
  onOpenImport,
  onNavigate,
  googleBridge,
  focusXaiModelId,
}) => {
  const [subTab, setSubTab] = useState<DeepLabSubTab>(focusXaiModelId ? 'xai-whatif' : 'neural-forge');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmModalState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const numericColumns = useMemo(
    () => (activeTable ? activeTable.columns.filter((c) => c.type === 'number').map((c) => c.name) : []),
    [activeTable]
  );
  const categoricalColumns = useMemo(
    () =>
      activeTable
        ? activeTable.columns
            .filter((c) => c.type === 'category' || c.type === 'string' || c.type === 'boolean')
            .map((c) => c.name)
        : [],
    [activeTable]
  );

  // 1. Neural Forge state
  const [targetCol, setTargetCol] = useState('');
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [hiddenLayers, setHiddenLayers] = useState<number[]>([12, 8]);
  const [activation, setActivation] = useState<DeepActivation>('gelu');
  const [learningRate, setLearningRate] = useState(0.015);
  const [l2Lambda, setL2Lambda] = useState(0.002);
  const [epochs, setEpochs] = useState(90);
  const [forgedNet, setForgedNet] = useState<CustomDeepNetResult | null>(null);
  const [savedNetId, setSavedNetId] = useState<string | null>(null);

  // 2. XAI & Counterfactual state
  const [xaiModelSource, setXaiModelSource] = useState<string>(focusXaiModelId || 'forged');
  const [xaiRowIndex, setXaiRowIndex] = useState(0);
  const [shapResult, setShapResult] = useState<ShapExplanationResult | null>(null);
  const [counterfactual, setCounterfactual] = useState<CounterfactualResult | null>(null);

  useEffect(() => {
    if (focusXaiModelId) {
      setSubTab('xai-whatif');
      setXaiModelSource(focusXaiModelId);
    }
  }, [focusXaiModelId]);

  // 3. PCA & Feature Engineering state
  const [pcaSegmentCol, setPcaSegmentCol] = useState('');
  const [pcaResult, setPcaResult] = useState<PcaResult | null>(null);
  const [engineeredCandidates, setEngineeredCandidates] = useState<EngineeredFeatureCandidate[]>([]);
  const [selectedEngineeredIds, setSelectedEngineeredIds] = useState<string[]>([]);

  // 4. Drift & Welch A/B state
  const [driftCompareTableId, setDriftCompareTableId] = useState('');
  const [driftResult, setDriftResult] = useState<DriftAnalysisResult | null>(null);
  const [abGroupCol, setAbGroupCol] = useState('');
  const [abMetricCol, setAbMetricCol] = useState('');
  const [abGroupA, setAbGroupA] = useState('');
  const [abGroupB, setAbGroupB] = useState('');
  const [abResult, setAbResult] = useState<WelchABTestResult | null>(null);

  // 5. Gemini AI Model Card & Integration Dispatch state
  const [briefLoading, setBriefLoading] = useState(false);
  const [modelCardBrief, setModelCardBrief] = useState<ModelCardBrief | null>(null);
  const [publishedDocUrl, setPublishedDocUrl] = useState<string | null>(null);
  const [publishedSheetUrl, setPublishedSheetUrl] = useState<string | null>(null);
  const [selectedWebhookId, setSelectedWebhookId] = useState('');
  const [dispatchingWebhook, setDispatchingWebhook] = useState(false);

  // Sync defaults when activeTable changes
  useEffect(() => {
    if (!activeTable || numericColumns.length === 0) return;
    const defaultTarget = numericColumns[numericColumns.length - 1];
    const defaultFeats = numericColumns.filter((c) => c !== defaultTarget).slice(0, 8);
    setTargetCol(defaultTarget);
    setSelectedFeatures(defaultFeats);
    setForgedNet(null);
    setShapResult(null);
    setCounterfactual(null);
    setPcaResult(null);
    setEngineeredCandidates([]);
    setDriftResult(null);
    setAbResult(null);
    setAbMetricCol(defaultTarget);
    if (categoricalColumns.length > 0) {
      setPcaSegmentCol(categoricalColumns[0]);
      setAbGroupCol(categoricalColumns[0]);
    } else {
      setPcaSegmentCol('');
      setAbGroupCol('');
    }
  }, [activeTable?.id]);

  // Extract distinct groups for A/B selector
  const abGroupValues = useMemo(() => {
    if (!activeTable || !abGroupCol) return [];
    const counts = new Map<string, number>();
    for (const row of activeTable.rows) {
      const v = String(row[abGroupCol] ?? '').trim();
      if (v) counts.set(v, (counts.get(v) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([v]) => v);
  }, [activeTable, abGroupCol]);

  useEffect(() => {
    if (abGroupValues.length >= 2) {
      setAbGroupA(abGroupValues[0]);
      setAbGroupB(abGroupValues[1]);
    } else {
      setAbGroupA('');
      setAbGroupB('');
    }
  }, [abGroupValues]);

  // Compatible saved models for XAI
  const xaiCompatibleModels = useMemo(() => {
    if (!activeTable) return [];
    return models.filter(
      (m) =>
        m.tableId === activeTable.id &&
        m.inferenceArtifact &&
        m.inferenceArtifact.type !== 'kmeans'
    );
  }, [models, activeTable]);

  const activePredictor = useMemo<
    { kind: 'custom'; net: CustomDeepNetResult } | { kind: 'saved'; model: TrainedMLModel } | null
  >(() => {
    if (xaiModelSource === 'forged' && forgedNet) {
      return { kind: 'custom', net: forgedNet };
    }
    const found = xaiCompatibleModels.find((m) => m.id === xaiModelSource);
    if (found) return { kind: 'saved', model: found };
    if (forgedNet) return { kind: 'custom', net: forgedNet };
    if (xaiCompatibleModels[0]) return { kind: 'saved', model: xaiCompatibleModels[0] };
    return null;
  }, [forgedNet, xaiCompatibleModels, xaiModelSource]);

  const enabledIntegrations = useMemo(
    () => integrations.filter((i) => i.enabled && i.endpointUrl.trim().length > 0),
    [integrations]
  );

  useEffect(() => {
    if (!selectedWebhookId && enabledIntegrations[0]) {
      setSelectedWebhookId(enabledIntegrations[0].id);
    }
  }, [enabledIntegrations, selectedWebhookId]);

  // --- Handlers ---
  const handleTrainCustomNet = () => {
    if (!activeTable) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const feats = selectedFeatures.filter((f) => f !== targetCol);
      if (feats.length === 0) {
        throw new Error('Select at least 1 input feature column.');
      }
      const res = trainCustomDeepNetwork(activeTable, {
        features: feats,
        target: targetCol,
        hiddenLayers,
        activation,
        learningRate,
        l2Lambda,
        epochs,
      });
      setForgedNet(res);
      setSavedNetId(null);
      setXaiModelSource('forged');
      setNoticeMsg(
        `Trained [${res.layerSizes.join('→')}] ${res.activation.toUpperCase()} Deep Net (${res.parameterCount} params) in ${res.trainMs}ms · Holdout R² = ${res.metrics.r2}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Training failed.');
    }
  };

  const handleSaveForgedNet = () => {
    if (!forgedNet) return;
    onSaveModel(forgedNet.model);
    setSavedNetId(forgedNet.model.id);
    setNoticeMsg(`Saved "${forgedNet.model.name}" to the Model Registry.`);
  };

  const handleRunPcaAndFeatures = () => {
    if (!activeTable) return;
    setErrorMsg(null);
    try {
      const pca = computePcaProjection(
        activeTable,
        numericColumns.slice(0, 10),
        pcaSegmentCol || undefined
      );
      setPcaResult(pca);
      if (targetCol) {
        const synthesized = synthesizeEngineeredFeatures(activeTable, numericColumns, targetCol);
        setEngineeredCandidates(synthesized);
        setSelectedEngineeredIds(synthesized.slice(0, 3).map((s) => s.id));
      }
      setNoticeMsg(
        `PCA captured ${pca.totalVarianceCaptured}% variance in 2D (PC1 ${pca.explainedVarianceRatio[0]}% + PC2 ${pca.explainedVarianceRatio[1]}%).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PCA & Feature Synthesis failed.');
    }
  };

  const handleMaterializeFeatures = () => {
    if (!activeTable) return;
    const chosen = engineeredCandidates.filter((c) => selectedEngineeredIds.includes(c.id));
    if (chosen.length === 0) return;
    const newTable = materializeEngineeredTable(activeTable, chosen);
    onCreateTable(newTable);
    setNoticeMsg(`Created engineered dataset "${newTable.name}" (${newTable.columns.length} columns).`);
  };

  const handleRunDrift = () => {
    if (!activeTable) return;
    setErrorMsg(null);
    try {
      const compTable = tables.find((t) => t.id === driftCompareTableId) || null;
      const res = computeDriftAnalysis(activeTable, compTable);
      setDriftResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Drift analysis failed.');
    }
  };

  const handleRunABTest = () => {
    if (!activeTable || !abGroupCol || !abMetricCol || !abGroupA || !abGroupB) return;
    setErrorMsg(null);
    try {
      const res = computeWelchABTest(activeTable, abGroupCol, abMetricCol, abGroupA, abGroupB);
      setAbResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Welch t-test failed.');
    }
  };

  const handleSynthesizeModelCard = async () => {
    if (!activeTable) return;
    setBriefLoading(true);
    setErrorMsg(null);
    try {
      const labContext = {
        dataset: {
          name: activeTable.name,
          rows: activeTable.rows.length,
          columns: activeTable.columns.map((c) => `${c.name} (${c.type})`),
        },
        customDeepNet: forgedNet
          ? {
              architecture: forgedNet.layerSizes,
              activation: forgedNet.activation,
              parameters: forgedNet.parameterCount,
              metrics: forgedNet.metrics,
              target: forgedNet.targetName,
              features: forgedNet.featureNames,
            }
          : null,
        shapSummary: shapResult
          ? {
              baseValue: shapResult.baseValue,
              predictedValue: shapResult.predictedValue,
              topGlobalFeatures: shapResult.globalImportance.slice(0, 6),
            }
          : null,
        counterfactual: counterfactual || null,
        pcaSummary: pcaResult
          ? {
              explainedVarianceRatio: pcaResult.explainedVarianceRatio,
              totalVarianceCaptured: pcaResult.totalVarianceCaptured,
              topLoadings: pcaResult.loadings.slice(0, 5),
            }
          : null,
        topEngineeredFeatures: engineeredCandidates.slice(0, 5).map((f) => ({
          name: f.name,
          formula: f.formula,
          r: f.correlationWithTarget,
          gain: f.absGainOverBestSource,
        })),
        driftSummary: driftResult
          ? {
              overallStatus: driftResult.overallStatus,
              maxPsi: driftResult.maxPsi,
              topDriftedColumns: driftResult.metrics.slice(0, 4).map((m) => ({
                column: m.column,
                psi: m.psi,
                ks: m.ksStatistic,
                meanShiftPct: m.meanShiftPct,
                status: m.status,
              })),
            }
          : null,
        abTest: abResult || null,
      };

      const res = await fetch('/api/ai/deep-lab-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          labContext,
          profileSummary: activeProfile
            ? {
                owner: activeProfile.fullName,
                role: activeProfile.roleTitle,
                organization: activeProfile.organization,
                industry: activeProfile.industry,
                connectedIntegrations: enabledIntegrations.map((i) => `${i.name} (${i.provider})`),
              }
            : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to synthesize AI Model Card.');
      }
      setModelCardBrief(data as ModelCardBrief);
      setNoticeMsg('Generated Executive AI Model Card with Gemini.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Model card synthesis failed.');
    } finally {
      setBriefLoading(false);
    }
  };

  // --- Workspace & User Integration Actions (with Mandatory Confirmation) ---
  const buildModelCardPlainText = () => {
    const lines: string[] = [
      modelCardBrief?.modelCardTitle || `${activeTable?.name || 'Dataset'} — Deep AI & XAI Model Card`,
      `Generated: ${new Date().toLocaleString()}`,
      '',
      'EXECUTIVE SUMMARY',
      modelCardBrief?.executiveSummary ||
        `Deep Research & XAI evaluation for ${activeTable?.name || 'active dataset'}.`,
      '',
    ];
    if (forgedNet) {
      lines.push(
        `DEEP NEURAL ARCHITECTURE: [${forgedNet.layerSizes.join(' -> ')}] (${forgedNet.activation.toUpperCase()})`,
        `Parameters: ${forgedNet.parameterCount} | R²: ${forgedNet.metrics.r2} | RMSE: ${forgedNet.metrics.rmse} | MAE: ${forgedNet.metrics.mae}`,
        ''
      );
    }
    if (modelCardBrief?.architectureInsights?.length) {
      lines.push('ARCHITECTURE INSIGHTS', ...modelCardBrief.architectureInsights.map((s) => `- ${s}`), '');
    }
    if (modelCardBrief?.featureRecommendations?.length) {
      lines.push('FEATURE ENGINEERING RECOMMENDATIONS', ...modelCardBrief.featureRecommendations.map((s) => `- ${s}`), '');
    }
    if (modelCardBrief?.riskFlags?.length) {
      lines.push('RISK & DRIFT FLAGS', ...modelCardBrief.riskFlags.map((s) => `- ${s}`), '');
    }
    if (driftResult) {
      lines.push(
        `DRIFT MONITOR: ${driftResult.overallStatus.toUpperCase()} (Max PSI: ${driftResult.maxPsi})`
      );
    }
    if (abResult) {
      lines.push(
        `A/B TEST (${abResult.groupALabel} vs ${abResult.groupBLabel}): Lift ${abResult.liftPct}%, p=${abResult.pValue}, Cohen's d=${abResult.cohensD}`
      );
    }
    return lines.join('\n');
  };

  const requestPublishModelCardToGoogleDocs = () => {
    if (!accessToken) {
      onNavigate('workspace');
      return;
    }
    const title =
      modelCardBrief?.modelCardTitle || `${activeTable?.name || 'DataForge'} — AI Model Card`;
    setConfirmState({
      title: 'Publish AI Model Card to Google Docs?',
      description: `Create a new Google Doc titled "${title}" in your Google Drive containing your Deep Learning architecture metrics, XAI findings, drift audit, and recommendations.`,
      confirmLabel: 'Publish to Google Docs',
      onConfirm: async () => {
        const docRes = await createGoogleDocReport(accessToken, {
          title,
          bodyText: buildModelCardPlainText(),
        });
        setPublishedDocUrl(docRes.url);
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'docs',
            action: 'Publish AI Model Card',
            resourceTitle: docRes.title,
            status: 'success',
          }).catch(() => undefined);
        }
        setNoticeMsg(`Published AI Model Card to Google Docs: "${docRes.title}".`);
      },
    });
  };

  const requestExportActiveTableToSheets = () => {
    if (!accessToken || !activeTable) {
      onNavigate('workspace');
      return;
    }
    setConfirmState({
      title: 'Export Dataset to Google Sheets?',
      description: `Create a new Google Spreadsheet from "${activeTable.name}" (${activeTable.rows.length} rows, ${activeTable.columns.length} columns) in your Google Drive.`,
      confirmLabel: 'Export to Google Sheets',
      onConfirm: async () => {
        const res = await exportTableToGoogleSheet(accessToken, activeTable);
        setPublishedSheetUrl(res.spreadsheetUrl);
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'sheets',
            action: 'Export Deep Lab Dataset',
            resourceTitle: res.title,
            status: 'success',
          }).catch(() => undefined);
        }
        setNoticeMsg(`Exported "${activeTable.name}" to Google Sheets.`);
      },
    });
  };

  const requestScheduleRetrainReview = () => {
    if (!accessToken) {
      onNavigate('workspace');
      return;
    }
    const start = new Date(Date.now() + 24 * 3600 * 1000);
    const end = new Date(start.getTime() + 45 * 60 * 1000);
    const summary = `ML Model & Drift Review — ${activeTable?.name || 'DataForge'}`;
    setConfirmState({
      title: 'Schedule ML Review in Google Calendar?',
      description: `Create a 45-minute calendar event "${summary}" tomorrow at ${start.toLocaleString()} on your primary Google Calendar.`,
      confirmLabel: 'Schedule Event',
      onConfirm: async () => {
        await createCalendarEvent(accessToken, {
          summary,
          description: buildModelCardPlainText().slice(0, 1500),
          startIso: start.toISOString(),
          endIso: end.toISOString(),
        });
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'calendar',
            action: 'Schedule ML Review',
            resourceTitle: summary,
            status: 'success',
          }).catch(() => undefined);
        }
        setNoticeMsg(`Scheduled "${summary}" in Google Calendar.`);
      },
    });
  };

  const handleDispatchWebhook = async () => {
    const targetIntegration = enabledIntegrations.find((i) => i.id === selectedWebhookId);
    if (!targetIntegration || !activeTable) return;
    setDispatchingWebhook(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/integrations/webhook-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: targetIntegration.endpointUrl,
          payload: {
            source: 'DataForge Deep Research & XAI Lab',
            integration: targetIntegration.name,
            provider: targetIntegration.provider,
            table: activeTable.name,
            deepNet: forgedNet
              ? {
                  architecture: forgedNet.layerSizes,
                  activation: forgedNet.activation,
                  r2: forgedNet.metrics.r2,
                  rmse: forgedNet.metrics.rmse,
                }
              : null,
            drift: driftResult
              ? { overallStatus: driftResult.overallStatus, maxPsi: driftResult.maxPsi }
              : null,
            abTest: abResult
              ? { liftPct: abResult.liftPct, pValue: abResult.pValue, significant: abResult.significantAt05 }
              : null,
            modelCardTitle: modelCardBrief?.modelCardTitle,
            timestamp: new Date().toISOString(),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Webhook returned HTTP ${res.status}`);
      if (data.delivered === false) {
        throw new Error(`Endpoint "${targetIntegration.name}" responded with HTTP ${data.statusCode}.`);
      }
      setNoticeMsg(`Dispatched Deep Lab payload to "${targetIntegration.name}" (HTTP ${data.statusCode}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Webhook dispatch failed.');
    } finally {
      setDispatchingWebhook(false);
    }
  };

  const executeConfirmed = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    setErrorMsg(null);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  // Group PCA points by segment for multi-series scatter
  const pcaSeriesBySegment = useMemo(() => {
    if (!pcaResult) return [];
    const grouped = new Map<string, { pc1: number; pc2: number; rowId: string }[]>();
    for (const pt of pcaResult.points) {
      const list = grouped.get(pt.segment) || [];
      list.push({ pc1: pt.pc1, pc2: pt.pc2, rowId: pt.rowId });
      grouped.set(pt.segment, list);
    }
    return Array.from(grouped.entries()).slice(0, 6);
  }, [pcaResult]);

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <BrainCircuit className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Deep Research, XAI & Feature Lab
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Visual multi-layer Neural Architecture Forge, Permutation SHAP & Counterfactual Solver, 2D PCA & Feature Synthesizer, PSI/KS Drift & Welch A/B Lab, and direct Google Workspace & Webhook publishing.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          {tables.length > 0 && (
            <select
              value={activeTable?.id || ''}
              onChange={(e) => onSelectTable(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.rows.length} rows)
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Import CSV/JSON
          </button>
        </div>
      </div>

      {/* Status Messages */}
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span className="break-words">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {noticeMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-200">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span className="truncate">{noticeMsg}</span>
          </div>
          <button type="button" onClick={() => setNoticeMsg(null)} className="shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {googleBridge && (
        <GoogleWorkspaceActionBar
          bridge={googleBridge}
          title="Deep AI, XAI & Research — Google Workspace Publishing"
          subtitle="Publish SHAP/LIME & Model Card briefs to Docs or Slides, export engineered datasets to Sheets, email teams via Gmail, schedule Calendar reviews, or launch Google Meet."
          actions={[
            'driveImport',
            'sheetsExport',
            'docsReport',
            'slidesDeck',
            'gmailSend',
            'calendarEvent',
            'tasksCreate',
            'meetSpace',
            'firestoreSync',
          ]}
          tableToExport={activeTable}
          defaultTaskTitle={
            activeTable ? `Review XAI & Deep Learning findings for ${activeTable.name}` : 'Review Deep Lab findings'
          }
          defaultEventTitle={
            activeTable ? `Deep AI & XAI Review — ${activeTable.name}` : 'Deep AI & XAI Model Review'
          }
          getReportContent={() => ({
            title: modelCardBrief?.modelCardTitle || `Deep AI & XAI Report — ${activeTable?.name || 'Workspace'}`,
            subtitle: forgedNet
              ? `DeepNet [${forgedNet.layerSizes.join('→')}] · R² ${forgedNet.metrics.r2} · RMSE ${forgedNet.metrics.rmse}`
              : activeTable
              ? `${activeTable.rows.length.toLocaleString()} rows · ${activeTable.columns.length} columns`
              : 'Deep AI & XAI Lab',
            body: [
              modelCardBrief?.modelCardTitle || `DEEP AI & EXPLAINABLE AI REPORT`,
              `Dataset: ${activeTable?.name || 'None'}`,
              forgedNet
                ? `Neural Architecture: [${forgedNet.layerSizes.join(' -> ')}] (${forgedNet.activation.toUpperCase()}), Holdout R² = ${forgedNet.metrics.r2}, RMSE = ${forgedNet.metrics.rmse}`
                : '',
              shapResult
                ? `Explainable AI (Row #${shapResult.rowIndex}): Base ${shapResult.baseValue} -> Predicted ${shapResult.predictedValue}. Top Drivers: ${shapResult.localContributions
                    .slice(0, 4)
                    .map((c) => `${c.feature} (${c.contribution >= 0 ? '+' : ''}${c.contribution})`)
                    .join(', ')}`
                : '',
              driftResult
                ? `Drift Monitor: ${driftResult.overallStatus.toUpperCase()} (Max PSI ${driftResult.maxPsi})`
                : '',
              abResult
                ? `Welch A/B Test: Lift ${abResult.liftPct}%, p = ${abResult.pValue}`
                : '',
              modelCardBrief?.executiveSummary ? `\nExecutive Summary:\n${modelCardBrief.executiveSummary}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
          })}
          compact
        />
      )}

      {/* Sub-Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800">
        {(
          [
            { id: 'neural-forge', label: 'Neural Architecture Forge', icon: Layers },
            { id: 'xai-whatif', label: 'Explainable AI (XAI)', icon: Compass },
            { id: 'pca-features', label: 'PCA & Feature Synthesizer', icon: Wand2 },
            { id: 'drift-ab', label: 'Drift PSI/KS & A/B Lab', icon: FlaskConical },
            { id: 'model-card', label: 'AI Model Card & Publish', icon: Sparkles },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Empty Dataset Gate */}
      {!activeTable || activeTable.rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-4">
          <BrainCircuit className="w-10 h-10 text-blue-600 dark:text-blue-400 mx-auto" />
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Load a Dataset to Launch Deep Research & XAI
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Import a CSV/JSON dataset or pull a live Google Sheet to design multi-layer neural networks, compute SHAP attributions, solve counterfactuals, run PCA, and detect statistical drift.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Local CSV / JSON
            </button>
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              Import from Google Sheets
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* TAB 1: NEURAL ARCHITECTURE FORGE */}
          {subTab === 'neural-forge' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Architecture Designer */}
              <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Deep Network Designer
                </h2>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Target Column (Numeric)
                  </label>
                  <select
                    value={targetCol}
                    onChange={(e) => {
                      const next = e.target.value;
                      setTargetCol(next);
                      setSelectedFeatures((prev) => prev.filter((f) => f !== next));
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {numericColumns.map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Input Features ({selectedFeatures.length})
                  </label>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                    {numericColumns
                      .filter((c) => c !== targetCol)
                      .map((col) => {
                        const checked = selectedFeatures.includes(col);
                        return (
                          <button
                            key={col}
                            type="button"
                            onClick={() =>
                              setSelectedFeatures((prev) =>
                                prev.includes(col) ? prev.filter((x) => x !== col) : [...prev, col]
                              )
                            }
                            className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                              checked
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {col}
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Hidden Layer Stack */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Hidden Layers ({hiddenLayers.length}/3)
                    </label>
                    {hiddenLayers.length < 3 && (
                      <button
                        type="button"
                        onClick={() => setHiddenLayers((prev) => [...prev, 6])}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <Plus className="w-3 h-3" /> Add Layer
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {hiddenLayers.map((units, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-slate-500 w-16 shrink-0">
                          Layer {idx + 1}
                        </span>
                        <input
                          type="range"
                          min={2}
                          max={20}
                          value={units}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setHiddenLayers((prev) => prev.map((u, i) => (i === idx ? val : u)));
                          }}
                          className="flex-1"
                        />
                        <span className="text-xs font-mono tabular-nums w-7 text-right text-slate-800 dark:text-slate-200">
                          {units}
                        </span>
                        {hiddenLayers.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setHiddenLayers((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-rose-500"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Activation
                    </label>
                    <select
                      value={activation}
                      onChange={(e) => setActivation(e.target.value as DeepActivation)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    >
                      <option value="gelu">GELU</option>
                      <option value="relu">ReLU</option>
                      <option value="leaky_relu">LeakyReLU</option>
                      <option value="tanh">Tanh</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Epochs
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={250}
                      value={epochs}
                      onChange={(e) => setEpochs(Number(e.target.value))}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Learning Rate
                    </label>
                    <input
                      type="number"
                      step={0.005}
                      min={0.001}
                      max={0.1}
                      value={learningRate}
                      onChange={(e) => setLearningRate(Number(e.target.value))}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      L2 Decay (λ)
                    </label>
                    <input
                      type="number"
                      step={0.001}
                      min={0}
                      max={0.05}
                      value={l2Lambda}
                      onChange={(e) => setL2Lambda(Number(e.target.value))}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleTrainCustomNet}
                  disabled={selectedFeatures.length === 0 || !targetCol}
                  className="w-full inline-flex items-center justify-center gap-2 h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  Train Multi-Layer Deep Net
                </button>
              </div>

              {/* Live Topology & Metrics */}
              <div className="lg:col-span-8 space-y-5">
                {forgedNet ? (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-[11px] text-slate-500">Holdout R²</p>
                        <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                          {forgedNet.metrics.r2}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-[11px] text-slate-500">Holdout RMSE</p>
                        <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                          {forgedNet.metrics.rmse}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-[11px] text-slate-500">Trainable Params</p>
                        <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                          {forgedNet.parameterCount}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-[11px] text-slate-500">Train Latency</p>
                        <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                          {forgedNet.trainMs}ms
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Learned Synaptic Weight Topology [{forgedNet.layerSizes.join(' → ')}]
                          </h3>
                          <p className="text-xs text-slate-500">
                            Edge color & thickness encode real trained neural weights ({forgedNet.activation.toUpperCase()}).
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSubTab('xai-whatif')}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                          >
                            Inspect in Explainable AI (XAI)
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveForgedNet}
                            disabled={savedNetId === forgedNet.model.id}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-60"
                          >
                            {savedNetId === forgedNet.model.id ? 'Saved to Registry' : 'Save to Model Registry'}
                          </button>
                        </div>
                      </div>
                      <NeuralTopologySvg net={forgedNet} />
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Training vs Validation Loss Convergence
                      </h3>
                      <div className="h-56">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={forgedNet.lossHistory}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="epoch" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                            <Line type="monotone" dataKey="trainLoss" name="Train MSE" stroke="#2563eb" strokeWidth={2} dot={false} />
                            <Line type="monotone" dataKey="valLoss" name="Val MSE" stroke="#f59e0b" strokeWidth={2} dot={false} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
                    <Layers className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      Configure your hidden layer stack and click &ldquo;Train Multi-Layer Deep Net&rdquo;
                    </p>
                    <p className="text-xs text-slate-500">
                      Live synaptic weights, loss convergence, and holdout metrics will render here from your real table rows.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: EXPLAINABLE AI (SHAP WATERFALL, LIME LOCAL SURROGATE & COUNTERFACTUALS) */}
          {subTab === 'xai-whatif' && (
            <ExplainableAIPanel
              activeTable={activeTable}
              forgedNet={forgedNet}
              compatibleModels={xaiCompatibleModels}
              selectedModelSource={xaiModelSource}
              onChangeModelSource={setXaiModelSource}
              activePredictor={activePredictor}
              rowIndex={xaiRowIndex}
              onChangeRowIndex={setXaiRowIndex}
              shapResult={shapResult}
              onShapResultChange={setShapResult}
              onCounterfactualChange={setCounterfactual}
              onQuickTrainModel={handleTrainCustomNet}
              onNavigateTab={(t) => setSubTab(t)}
              onNavigateSection={onNavigate}
              onError={setErrorMsg}
            />
          )}

          {/* TAB 3: PCA & AUTO-FEATURE SYNTHESIZER */}
          {subTab === 'pca-features' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-end gap-4">
                <div className="space-y-1 min-w-[180px]">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Target Column (for Feature Gain)
                  </label>
                  <select
                    value={targetCol}
                    onChange={(e) => setTargetCol(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {numericColumns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 min-w-[180px]">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Color PCA by Segment
                  </label>
                  <select
                    value={pcaSegmentCol}
                    onChange={(e) => setPcaSegmentCol(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="">None (All Rows)</option>
                    {categoricalColumns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleRunPcaAndFeatures}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Run PCA & Synthesize Features
                </button>
              </div>

              {pcaResult && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        2D Principal Component Latent Projection
                      </h3>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        PC1: {pcaResult.explainedVarianceRatio[0]}% · PC2: {pcaResult.explainedVarianceRatio[1]}% · Total Captured: {pcaResult.totalVarianceCaptured}%
                      </p>
                    </div>
                    <div className="h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <ScatterChart>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis type="number" dataKey="pc1" name="PC1" tick={{ fontSize: 11 }} />
                          <YAxis type="number" dataKey="pc2" name="PC2" tick={{ fontSize: 11 }} />
                          <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          {pcaSeriesBySegment.map(([seg, pts], idx) => (
                            <Scatter
                              key={seg}
                              name={seg}
                              data={pts}
                              fill={SEGMENT_COLORS[idx % SEGMENT_COLORS.length]}
                            />
                          ))}
                        </ScatterChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Auto-Engineered Feature Candidates
                      </h3>
                      <button
                        type="button"
                        onClick={handleMaterializeFeatures}
                        disabled={selectedEngineeredIds.length === 0}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-50"
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                        Materialize ({selectedEngineeredIds.length})
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-72 overflow-y-auto">
                      {engineeredCandidates.map((cand) => {
                        const checked = selectedEngineeredIds.includes(cand.id);
                        return (
                          <label
                            key={cand.id}
                            className="px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedEngineeredIds((prev) =>
                                    prev.includes(cand.id)
                                      ? prev.filter((x) => x !== cand.id)
                                      : [...prev, cand.id]
                                  )
                                }
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                                  {cand.name}
                                </p>
                                <p className="text-[11px] text-slate-500">{cand.formula}</p>
                              </div>
                            </div>
                            <div className="text-right font-mono text-[11px] shrink-0">
                              <p className="font-semibold text-blue-600 dark:text-blue-400">
                                r = {cand.correlationWithTarget}
                              </p>
                              <p
                                className={
                                  cand.absGainOverBestSource >= 0
                                    ? 'text-emerald-600'
                                    : 'text-slate-400'
                                }
                              >
                                {cand.absGainOverBestSource >= 0 ? '+' : ''}
                                {cand.absGainOverBestSource} gain
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: DRIFT PSI/KS & WELCH A/B HYPOTHESIS LAB */}
          {subTab === 'drift-ab' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* PSI / KS Distribution Drift */}
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Population Stability Index (PSI) & KS Drift Monitor
                    </h2>
                    <p className="text-xs text-slate-500">
                      Detect feature distribution shift between early/recent records or across two tables.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={driftCompareTableId}
                      onChange={(e) => setDriftCompareTableId(e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    >
                      <option value="">Early vs Recent Split</option>
                      {tables
                        .filter((t) => t.id !== activeTable.id)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            Compare vs: {t.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleRunDrift}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      Scan Drift
                    </button>
                  </div>
                </div>

                {driftResult && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2">
                      <span className="text-slate-600 dark:text-slate-400">
                        {driftResult.baselineLabel} ({driftResult.baselineRows}) vs {driftResult.currentLabel} ({driftResult.currentRows})
                      </span>
                      <span
                        className={`font-semibold uppercase font-mono ${
                          driftResult.overallStatus === 'severe_drift'
                            ? 'text-rose-600'
                            : driftResult.overallStatus === 'moderate_drift'
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                        }`}
                      >
                        {driftResult.overallStatus.replace('_', ' ')} (Max PSI {driftResult.maxPsi})
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                            <th className="py-2 pr-3 font-medium">Column</th>
                            <th className="py-2 px-2 font-medium text-right">PSI</th>
                            <th className="py-2 px-2 font-medium text-right">KS Stat</th>
                            <th className="py-2 px-2 font-medium text-right">Mean Shift</th>
                            <th className="py-2 pl-2 font-medium text-right">Verdict</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                          {driftResult.metrics.map((m) => (
                            <tr key={m.column}>
                              <td className="py-2 pr-3 font-sans font-medium text-slate-900 dark:text-slate-100">
                                {m.column}
                              </td>
                              <td className="py-2 px-2 text-right">{m.psi}</td>
                              <td className="py-2 px-2 text-right">{m.ksStatistic}</td>
                              <td className="py-2 px-2 text-right">
                                {m.meanShiftPct >= 0 ? '+' : ''}
                                {m.meanShiftPct}%
                              </td>
                              <td
                                className={`py-2 pl-2 text-right font-semibold ${
                                  m.status === 'severe_drift'
                                    ? 'text-rose-600'
                                    : m.status === 'moderate_drift'
                                    ? 'text-amber-600'
                                    : 'text-emerald-600'
                                }`}
                              >
                                {m.status.replace('_', ' ')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Welch Two-Sample t-Test A/B Analyzer */}
              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Welch&rsquo;s Two-Sample t-Test (A/B Analyzer)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Test statistical significance & Cohen&rsquo;s d effect size across any two cohorts.
                  </p>
                </div>

                {categoricalColumns.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Your active table needs at least one categorical/text column to split A/B cohorts.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={abGroupCol}
                        onChange={(e) => setAbGroupCol(e.target.value)}
                        className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      >
                        {categoricalColumns.map((c) => (
                          <option key={c} value={c}>
                            Group: {c}
                          </option>
                        ))}
                      </select>
                      <select
                        value={abMetricCol}
                        onChange={(e) => setAbMetricCol(e.target.value)}
                        className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      >
                        {numericColumns.map((c) => (
                          <option key={c} value={c}>
                            Metric: {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={abGroupA}
                        onChange={(e) => setAbGroupA(e.target.value)}
                        className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      >
                        {abGroupValues.map((v) => (
                          <option key={v} value={v}>
                            Control A: {v}
                          </option>
                        ))}
                      </select>
                      <select
                        value={abGroupB}
                        onChange={(e) => setAbGroupB(e.target.value)}
                        className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      >
                        {abGroupValues.map((v) => (
                          <option key={v} value={v}>
                            Variant B: {v}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={handleRunABTest}
                      disabled={!abGroupA || !abGroupB || abGroupA === abGroupB}
                      className="w-full h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
                    >
                      Run Welch&rsquo;s t-Test
                    </button>

                    {abResult && (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {abResult.significantAt05 ? 'Statistically Significant (p < 0.05)' : 'Not Significant (p ≥ 0.05)'}
                          </span>
                          <span
                            className={`font-mono font-semibold ${
                              abResult.liftPct >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {abResult.liftPct >= 0 ? '+' : ''}
                            {abResult.liftPct}% lift
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          <div>Mean A (n={abResult.nA}): {abResult.meanA}</div>
                          <div>Mean B (n={abResult.nB}): {abResult.meanB}</div>
                          <div>t-stat: {abResult.tStatistic}</div>
                          <div>p-value: {abResult.pValue}</div>
                          <div>Cohen&rsquo;s d: {abResult.cohensD}</div>
                          <div>df: {abResult.degreesOfFreedom}</div>
                        </div>
                        <p className="text-[11px] font-mono text-slate-500">
                          95% CI (B − A): [{abResult.ci95Low}, {abResult.ci95High}]
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: GEMINI AI MODEL CARD & LIVE USER INTEGRATIONS */}
          {subTab === 'model-card' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Gemini Research Model Card Synthesizer
                    </h2>
                    <p className="text-xs text-slate-500">
                      Generates a grounded executive Model Card from your real Deep Net, SHAP, PCA, Drift, and A/B experiments.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSynthesizeModelCard()}
                    disabled={briefLoading}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {briefLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    Generate Model Card
                  </button>
                </div>

                {modelCardBrief ? (
                  <div className="space-y-4 text-xs">
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {modelCardBrief.modelCardTitle}
                      </h3>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {modelCardBrief.executiveSummary}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">Architecture Insights</p>
                        <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                          {modelCardBrief.architectureInsights.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">Feature Recommendations</p>
                        <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                          {modelCardBrief.featureRecommendations.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {modelCardBrief.riskFlags.length > 0 && (
                      <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 space-y-1.5">
                        <p className="font-semibold text-amber-900 dark:text-amber-200">Risk & Governance Flags</p>
                        <ul className="space-y-1 text-amber-800 dark:text-amber-300 list-disc pl-4">
                          {modelCardBrief.riskFlags.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    Run any Deep Forge, SHAP, PCA, or Drift experiment and click &ldquo;Generate Model Card&rdquo; to synthesize a board-ready AI Model Card.
                  </p>
                )}
              </div>

              {/* Direct User Integrations & Google Workspace Publishing */}
              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Publish to Google Workspace
                  </h2>
                  <p className="text-xs text-slate-500">
                    {accessToken
                      ? 'Directly publish Model Cards, datasets, and ML review meetings to your connected Google account.'
                      : 'Sign in with Google in Google Workspace & Cloud to unlock 1-click Docs, Sheets, and Calendar publishing.'}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={requestPublishModelCardToGoogleDocs}
                    className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileText className="w-4 h-4 text-blue-600" />
                      Publish AI Model Card to Google Docs
                    </span>
                    <span className="text-[11px] text-slate-400">{accessToken ? 'Ready' : 'Sign In'}</span>
                  </button>

                  {publishedDocUrl && (
                    <a
                      href={publishedDocUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline pl-1"
                    >
                      Open published Google Doc <ExternalLink className="w-3 h-3" />
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={requestExportActiveTableToSheets}
                    className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      Export Dataset to Google Sheets
                    </span>
                    <span className="text-[11px] text-slate-400">{accessToken ? 'Ready' : 'Sign In'}</span>
                  </button>

                  {publishedSheetUrl && (
                    <a
                      href={publishedSheetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 hover:underline pl-1"
                    >
                      Open exported Google Sheet <ExternalLink className="w-3 h-3" />
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={requestScheduleRetrainReview}
                    className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-amber-600" />
                      Schedule ML Retrain Review in Calendar
                    </span>
                    <span className="text-[11px] text-slate-400">{accessToken ? 'Ready' : 'Sign In'}</span>
                  </button>
                </div>

                {/* Linked User Business Integration Webhook Dispatch */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Dispatch to User Business Integrations
                    </h3>
                    <p className="text-xs text-slate-500">
                      Send Deep Net metrics, drift alerts, or A/B test results directly to any enabled webhook connector in your Profile Hub.
                    </p>
                  </div>

                  {enabledIntegrations.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('profile')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Configure a Business Integration in User Profile & Hub →
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <select
                        value={selectedWebhookId}
                        onChange={(e) => setSelectedWebhookId(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      >
                        {enabledIntegrations.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.provider})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleDispatchWebhook()}
                        disabled={dispatchingWebhook}
                        className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 text-white text-xs font-medium disabled:opacity-50"
                      >
                        {dispatchingWebhook ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        Dispatch Experiment Payload
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Explicit Confirmation Modal for Workspace Mutations */}
      {confirmState && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {confirmState.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {confirmState.description}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                disabled={confirmBusy}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmed()}
                disabled={confirmBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-60"
              >
                {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
