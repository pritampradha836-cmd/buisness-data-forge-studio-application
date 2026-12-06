import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  UserPlus,
  Save,
  Check,
  Plus,
  Trash2,
  Link2,
  Unlink,
  Database,
  Cpu,
  Workflow,
  Plug,
  Send,
  Play,
  Download,
  Upload,
  Bot,
  Copy,
  AlertCircle,
  Search,
  Power,
  Target,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  ActiveSection,
  BusinessIntegration,
  BusinessIntegrationDirection,
  BusinessIntegrationProvider,
  TrainedMLModel,
  UserBusinessObjective,
  UserBusinessProfile,
  UserCustomInput,
  UserTable,
  WorkflowRule,
} from '../types/data';
import { computeTableAnalytics, downloadTextFile, generateId } from '../lib/analytics';
import { convertContactsToUserTable, listGoogleContacts } from '../lib/googleWorkspaceApi';
import { logWorkspaceActivity } from '../lib/firestoreSync';
import { GoogleWorkspaceActionBar, type GoogleBridgeProps } from './GoogleWorkspaceActionBar';

interface UserProfileHubProps {
  profiles: UserBusinessProfile[];
  activeProfile: UserBusinessProfile | null;
  tables: UserTable[];
  models: TrainedMLModel[];
  workflows: WorkflowRule[];
  integrations: BusinessIntegration[];
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: (profile: UserBusinessProfile) => void;
  onUpdateProfile: (profile: UserBusinessProfile) => void;
  onDeleteProfile: (profileId: string) => void;
  onAddIntegration: (integration: BusinessIntegration) => void;
  onUpdateIntegration: (integration: BusinessIntegration) => void;
  onDeleteIntegration: (integrationId: string) => void;
  onImportProfileBundle: (profile: UserBusinessProfile, importedIntegrations: BusinessIntegration[]) => void;
  onSelectTable: (tableId: string) => void;
  onCreateWorkflow: (rule: WorkflowRule) => void;
  onRunWorkflow: (rule: WorkflowRule, triggeredBy: string) => Promise<void>;
  onRunFullAutopilotOnTable: (tableId: string) => void;
  onOpenImportTable: () => void;
  onNavigate: (section: ActiveSection) => void;
  onAskAgentWithProfile: (prompt: string) => void;
  googleBridge?: GoogleBridgeProps;
}

const INDUSTRY_OPTIONS = [
  'Data Science & Analytics',
  'E-Commerce & Retail',
  'AI Engineering & MLOps',
  'Finance & Operations',
  'SaaS & Enterprise Software',
  'Healthcare & Life Sciences',
  'Supply Chain & Manufacturing',
  'Media & Digital Marketing',
  'Independent Consulting / Other',
];

const COMPANY_SIZES = [
  'Solo / Independent',
  '2–10 employees',
  '11–50 employees',
  '51–250 employees',
  '251–1,000 employees',
  '1,000+ Enterprise',
];

const PROVIDER_LABELS: Record<BusinessIntegrationProvider, string> = {
  google_cloud: 'Google Cloud (BigQuery / Looker)',
  microsoft_azure: 'Microsoft Azure (Fabric / Power BI)',
  oracle_cloud: 'Oracle Cloud (ERP / NetSuite)',
  jpmorgan: 'JPMorgan Chase (Payments / Treasury)',
  blackrock: 'BlackRock (Aladdin / Risk)',
  accenture: 'Accenture (SynOps / Cloud AI)',
  cognizant: 'Cognizant (Neuro AI / Ops)',
  infosys: 'Infosys (Topaz / Cobalt)',
  capgemini: 'Capgemini (Perform AI / Data)',
  aws: 'Amazon Web Services (Redshift / S3)',
  sap: 'SAP (S/4HANA / Datasphere)',
  snowflake: 'Snowflake Data Cloud',
  slack: 'Slack',
  shopify: 'Shopify Commerce',
  stripe: 'Stripe Billing',
  salesforce: 'Salesforce CRM',
  hubspot: 'HubSpot CRM',
  zapier: 'Zapier / Make',
  notion: 'Notion Workspace',
  jira: 'Jira Operations',
  custom_webhook: 'Custom HTTPS Webhook',
  rest_ingest: 'Live REST Ingest API',
};

const DIRECTION_LABELS: Record<BusinessIntegrationDirection, string> = {
  outbound_webhook: 'Outbound HTTPS Webhook',
  inbound_api: 'Inbound REST API',
  bidirectional: 'Bidirectional (In + Out)',
};

const TRIGGER_LABELS: Record<BusinessIntegration['eventTrigger'], string> = {
  manual: 'Manual Trigger',
  on_ingest: 'On Data Ingest',
  anomaly_detected: 'On Anomaly Detected',
  workflow_complete: 'On Workflow Complete',
};

function createBlankProfileDraft(): Omit<UserBusinessProfile, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    fullName: '',
    roleTitle: '',
    email: '',
    phone: '',
    location: '',
    organization: '',
    industry: INDUSTRY_OPTIONS[0],
    companySize: COMPANY_SIZES[0],
    websiteUrl: '',
    githubUrl: '',
    linkedinUrl: '',
    bio: '',
    linkedTableIds: [],
    customInputs: [],
    objectives: [],
  };
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const UserProfileHub: React.FC<UserProfileHubProps> = ({
  profiles,
  activeProfile,
  tables,
  models,
  workflows,
  integrations,
  onSelectProfile,
  onCreateProfile,
  onUpdateProfile,
  onDeleteProfile,
  onAddIntegration,
  onUpdateIntegration,
  onDeleteIntegration,
  onImportProfileBundle,
  onSelectTable,
  onCreateWorkflow,
  onRunWorkflow,
  onRunFullAutopilotOnTable,
  onOpenImportTable,
  onNavigate,
  onAskAgentWithProfile,
  googleBridge,
}) => {
  const [subTab, setSubTab] = useState<'profile' | 'data' | 'integrations' | 'portable'>('profile');
  const [googleSyncBusy, setGoogleSyncBusy] = useState(false);
  const [googleSyncMsg, setGoogleSyncMsg] = useState<string | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [confirmDeleteProfile, setConfirmDeleteProfile] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Profile form draft (used for editing active profile or creating a new one)
  const [draft, setDraft] = useState(() =>
    activeProfile ? { ...activeProfile } : createBlankProfileDraft()
  );

  // Sync draft when switching active profile
  useEffect(() => {
    if (!creatingNew) {
      if (activeProfile) {
        setDraft({ ...activeProfile });
      } else {
        setDraft(createBlankProfileDraft());
      }
      setConfirmDeleteProfile(false);
      setFormError(null);
    }
  }, [activeProfile, creatingNew]);

  // Custom Business Input composer
  const [inputLabel, setInputLabel] = useState('');
  const [inputValue, setInputValue] = useState('');
  const [inputUnit, setInputUnit] = useState('');
  const [inputCategory, setInputCategory] = useState<UserCustomInput['category']>('operational');

  // Business Objective composer
  const [objTitle, setObjTitle] = useState('');
  const [objMetric, setObjMetric] = useState('');
  const [objTarget, setObjTarget] = useState('');
  const [objTableId, setObjTableId] = useState('');

  // Business Integration composer
  const [intName, setIntName] = useState('');
  const [intProvider, setIntProvider] = useState<BusinessIntegrationProvider>('slack');
  const [intDirection, setIntDirection] = useState<BusinessIntegrationDirection>('outbound_webhook');
  const [intEndpoint, setIntEndpoint] = useState('');
  const [intTableId, setIntTableId] = useState('');
  const [intTrigger, setIntTrigger] = useState<BusinessIntegration['eventTrigger']>('manual');
  const [intHeaderKey, setIntHeaderKey] = useState('');
  const [intHeaderVal, setIntHeaderVal] = useState('');
  const [intNotes, setIntNotes] = useState('');
  const [intError, setIntError] = useState<string | null>(null);
  const [intSearch, setIntSearch] = useState('');

  // Integration live test feedback
  const [testingIntId, setTestingIntId] = useState<string | null>(null);
  const [intFeedback, setIntFeedback] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [inboundPayloadByInt, setInboundPayloadByInt] = useState<Record<string, string>>({});
  const [expandedInboundIntId, setExpandedInboundIntId] = useState<string | null>(null);

  // Portable bundle import state
  const bundleInputRef = useRef<HTMLInputElement | null>(null);
  const [bundleStatus, setBundleStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const profileIntegrations = useMemo(() => {
    if (!activeProfile) return [];
    return integrations.filter((item) => item.profileId === activeProfile.id);
  }, [activeProfile, integrations]);

  const filteredIntegrations = useMemo(() => {
    const q = intSearch.trim().toLowerCase();
    if (!q) return profileIntegrations;
    return profileIntegrations.filter((item) => {
      const linkedName = tables.find((t) => t.id === item.linkedTableId)?.name ?? '';
      return (
        item.name.toLowerCase().includes(q) ||
        PROVIDER_LABELS[item.provider].toLowerCase().includes(q) ||
        DIRECTION_LABELS[item.direction].toLowerCase().includes(q) ||
        linkedName.toLowerCase().includes(q)
      );
    });
  }, [intSearch, profileIntegrations, tables]);

  const linkedTables = useMemo(() => {
    if (!activeProfile) return [];
    const idSet = new Set(activeProfile.linkedTableIds);
    return tables.filter((t) => idSet.has(t.id));
  }, [activeProfile, tables]);

  const unlinkedTables = useMemo(() => {
    if (!activeProfile) return tables;
    const idSet = new Set(activeProfile.linkedTableIds);
    return tables.filter((t) => !idSet.has(t.id));
  }, [activeProfile, tables]);

  const linkedTableIdsSet = useMemo(
    () => new Set(activeProfile?.linkedTableIds ?? []),
    [activeProfile]
  );

  const linkedModels = useMemo(
    () => models.filter((m) => linkedTableIdsSet.has(m.tableId)),
    [models, linkedTableIdsSet]
  );

  const linkedWorkflows = useMemo(
    () => workflows.filter((w) => linkedTableIdsSet.has(w.tableId)),
    [workflows, linkedTableIdsSet]
  );

  const linkedTotalRows = useMemo(
    () => linkedTables.reduce((acc, t) => acc + t.rows.length, 0),
    [linkedTables]
  );

  const handleSaveProfileForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = draft.fullName.trim();
    if (!trimmedName) {
      setFormError('Enter your full name or profile label to save this user profile.');
      return;
    }

    const now = new Date().toISOString();
    if (creatingNew || !activeProfile) {
      const created: UserBusinessProfile = {
        id: generateId('usr'),
        fullName: trimmedName,
        roleTitle: draft.roleTitle.trim(),
        email: draft.email.trim(),
        phone: draft.phone.trim(),
        location: draft.location.trim(),
        organization: draft.organization.trim(),
        industry: draft.industry,
        companySize: draft.companySize,
        websiteUrl: draft.websiteUrl.trim(),
        githubUrl: draft.githubUrl.trim(),
        linkedinUrl: draft.linkedinUrl.trim(),
        bio: draft.bio.trim(),
        linkedTableIds: tables.map((t) => t.id),
        customInputs: [],
        objectives: [],
        createdAt: now,
        updatedAt: now,
      };
      onCreateProfile(created);
      setCreatingNew(false);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
      return;
    }

    const updated: UserBusinessProfile = {
      ...activeProfile,
      fullName: trimmedName,
      roleTitle: draft.roleTitle.trim(),
      email: draft.email.trim(),
      phone: draft.phone.trim(),
      location: draft.location.trim(),
      organization: draft.organization.trim(),
      industry: draft.industry,
      companySize: draft.companySize,
      websiteUrl: draft.websiteUrl.trim(),
      githubUrl: draft.githubUrl.trim(),
      linkedinUrl: draft.linkedinUrl.trim(),
      bio: draft.bio.trim(),
      updatedAt: now,
    };
    onUpdateProfile(updated);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleAddCustomInput = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile) return;
    const label = inputLabel.trim();
    const value = inputValue.trim();
    if (!label || !value) return;
    const nextItem: UserCustomInput = {
      id: generateId('inp'),
      label,
      value,
      unit: inputUnit.trim() || undefined,
      category: inputCategory,
    };
    onUpdateProfile({
      ...activeProfile,
      customInputs: [nextItem, ...activeProfile.customInputs],
      updatedAt: new Date().toISOString(),
    });
    setInputLabel('');
    setInputValue('');
    setInputUnit('');
  };

  const handleDeleteCustomInput = (id: string) => {
    if (!activeProfile) return;
    onUpdateProfile({
      ...activeProfile,
      customInputs: activeProfile.customInputs.filter((i) => i.id !== id),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddObjective = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile) return;
    const title = objTitle.trim();
    const targetMetric = objMetric.trim();
    const targetValue = objTarget.trim();
    if (!title || !targetMetric || !targetValue) return;
    const nextObj: UserBusinessObjective = {
      id: generateId('obj'),
      title,
      targetMetric,
      targetValue,
      linkedTableId: objTableId || undefined,
      status: 'active',
    };
    onUpdateProfile({
      ...activeProfile,
      objectives: [nextObj, ...activeProfile.objectives],
      updatedAt: new Date().toISOString(),
    });
    setObjTitle('');
    setObjMetric('');
    setObjTarget('');
    setObjTableId('');
  };

  const handleCycleObjectiveStatus = (objId: string) => {
    if (!activeProfile) return;
    const order: UserBusinessObjective['status'][] = ['active', 'achieved', 'paused'];
    onUpdateProfile({
      ...activeProfile,
      objectives: activeProfile.objectives.map((o) => {
        if (o.id !== objId) return o;
        const nextIdx = (order.indexOf(o.status) + 1) % order.length;
        return { ...o, status: order[nextIdx] };
      }),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteObjective = (objId: string) => {
    if (!activeProfile) return;
    onUpdateProfile({
      ...activeProfile,
      objectives: activeProfile.objectives.filter((o) => o.id !== objId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleTableLink = (tableId: string) => {
    if (!activeProfile) return;
    const exists = activeProfile.linkedTableIds.includes(tableId);
    const nextIds = exists
      ? activeProfile.linkedTableIds.filter((id) => id !== tableId)
      : [tableId, ...activeProfile.linkedTableIds];
    onUpdateProfile({
      ...activeProfile,
      linkedTableIds: nextIds,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCreateIntegration = (e: React.FormEvent) => {
    e.preventDefault();
    setIntError(null);
    if (!activeProfile) return;
    const name = intName.trim();
    if (!name) {
      setIntError('Enter a name for this business integration.');
      return;
    }

    const needsOutboundUrl =
      intDirection === 'outbound_webhook' || intDirection === 'bidirectional';
    const trimmedUrl = intEndpoint.trim();

    if (needsOutboundUrl) {
      if (!trimmedUrl.startsWith('https://')) {
        setIntError('Outbound integrations must use a valid https:// destination URL.');
        return;
      }
    }

    const targetTableId = intTableId || linkedTables[0]?.id || tables[0]?.id || undefined;
    const resolvedEndpoint = needsOutboundUrl
      ? trimmedUrl
      : `${origin}/api/ingest/${targetTableId || activeProfile.id}`;

    const customHeaders: { key: string; value: string }[] = [];
    if (intHeaderKey.trim() && intHeaderVal.trim()) {
      customHeaders.push({ key: intHeaderKey.trim(), value: intHeaderVal.trim() });
    }

    const created: BusinessIntegration = {
      id: generateId('bizint'),
      profileId: activeProfile.id,
      name,
      provider: intProvider,
      direction: intDirection,
      endpointUrl: resolvedEndpoint,
      linkedTableId: targetTableId,
      eventTrigger: intTrigger,
      enabled: true,
      customHeaders,
      notes: intNotes.trim(),
      deliveryCount: 0,
      createdAt: new Date().toISOString(),
    };

    onAddIntegration(created);
    setIntName('');
    setIntEndpoint('');
    setIntHeaderKey('');
    setIntHeaderVal('');
    setIntNotes('');
  };

  const handleTestOutboundIntegration = async (item: BusinessIntegration) => {
    if (!activeProfile) return;
    setTestingIntId(item.id);
    try {
      const linkedTable = tables.find((t) => t.id === item.linkedTableId) ?? null;
      const tableSummary = linkedTable ? computeTableAnalytics(linkedTable) : null;
      const headersObj: Record<string, string> = {};
      for (const h of item.customHeaders) {
        if (h.key.trim() && h.value.trim()) {
          headersObj[h.key.trim()] = h.value.trim();
        }
      }

      const res = await fetch('/api/integrations/webhook-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: item.endpointUrl,
          headers: headersObj,
          payload: {
            source: 'DataForge Studio Business Integration',
            integration: {
              id: item.id,
              name: item.name,
              provider: PROVIDER_LABELS[item.provider],
              trigger: item.eventTrigger,
            },
            userProfile: {
              fullName: activeProfile.fullName,
              roleTitle: activeProfile.roleTitle,
              organization: activeProfile.organization,
              industry: activeProfile.industry,
              customInputs: activeProfile.customInputs,
            },
            linkedDataset: tableSummary
              ? {
                  tableName: tableSummary.tableName,
                  rowCount: tableSummary.rowCount,
                  completeness: tableSummary.completeness,
                  anomalyCount: tableSummary.anomalies.length,
                }
              : null,
            sentAt: new Date().toISOString(),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Webhook push failed.');

      const now = new Date().toISOString();
      onUpdateIntegration({
        ...item,
        lastTestedAt: now,
        lastStatusCode: data.statusCode,
        lastDeliveryOk: Boolean(data.delivered),
        deliveryCount: item.deliveryCount + 1,
      });
      setIntFeedback((prev) => ({
        ...prev,
        [item.id]: {
          ok: Boolean(data.delivered),
          text: `HTTP ${data.statusCode} · Delivered at ${new Date(now).toLocaleTimeString()}`,
        },
      }));
    } catch (err) {
      const now = new Date().toISOString();
      onUpdateIntegration({
        ...item,
        lastTestedAt: now,
        lastDeliveryOk: false,
      });
      setIntFeedback((prev) => ({
        ...prev,
        [item.id]: {
          ok: false,
          text: err instanceof Error ? err.message : 'Outbound test failed.',
        },
      }));
    } finally {
      setTestingIntId(null);
    }
  };

  const handleSendInboundRecord = async (item: BusinessIntegration) => {
    if (!activeProfile) return;
    const tableSlug = item.linkedTableId || activeProfile.id;
    const rawJson =
      inboundPayloadByInt[item.id] ??
      JSON.stringify(
        {
          event_source: PROVIDER_LABELS[item.provider],
          owner: activeProfile.fullName,
          amount: 0,
          status: 'active',
        },
        null,
        2
      );

    setTestingIntId(item.id);
    try {
      const parsed = JSON.parse(rawJson);
      const res = await fetch(`/api/ingest/${encodeURIComponent(tableSlug)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Data-Source': `${item.name} (${PROVIDER_LABELS[item.provider]})`,
        },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Live API ingest failed.');

      const now = new Date().toISOString();
      onUpdateIntegration({
        ...item,
        lastTestedAt: now,
        lastStatusCode: 201,
        lastDeliveryOk: true,
        deliveryCount: item.deliveryCount + 1,
      });
      setIntFeedback((prev) => ({
        ...prev,
        [item.id]: {
          ok: true,
          text: `Ingested ${data.recordCount} record(s) into "${tableSlug}" (Batch ${data.batchId}).`,
        },
      }));
    } catch (err) {
      setIntFeedback((prev) => ({
        ...prev,
        [item.id]: {
          ok: false,
          text: err instanceof Error ? err.message : 'Invalid JSON or ingest error.',
        },
      }));
    } finally {
      setTestingIntId(null);
    }
  };

  const handleDeployWorkflowFromIntegration = (item: BusinessIntegration) => {
    const targetTableId = item.linkedTableId || linkedTables[0]?.id || tables[0]?.id;
    if (!targetTableId) {
      setIntFeedback((prev) => ({
        ...prev,
        [item.id]: {
          ok: false,
          text: 'Link or import a table first so the workflow has a target dataset.',
        },
      }));
      return;
    }

    const actions: WorkflowRule['actions'] =
      item.direction === 'inbound_api'
        ? ['clean_deduplicate', 'impute_missing_means', 'run_anomaly_scan']
        : ['run_anomaly_scan', 'generate_ai_brief', 'outbound_webhook'];

    const trigger: WorkflowRule['trigger'] =
      item.eventTrigger === 'on_ingest'
        ? 'on_ingest'
        : item.eventTrigger === 'anomaly_detected'
          ? 'anomaly_detected'
          : 'manual';

    const rule: WorkflowRule = {
      id: generateId('wf'),
      name: `${item.name} · Automation`,
      description: `Automated workflow linked to ${PROVIDER_LABELS[item.provider]} integration for ${activeProfile?.fullName || 'User'}.`,
      tableId: targetTableId,
      enabled: true,
      trigger,
      actions,
      webhookUrl: item.direction !== 'inbound_api' ? item.endpointUrl : undefined,
      createdAt: new Date().toISOString(),
      runCount: 0,
    };
    onCreateWorkflow(rule);
    onNavigate('workflows');
  };

  const handleExportProfileBundle = () => {
    if (!activeProfile) return;
    const bundle = {
      schemaVersion: '1.0',
      exportedAt: new Date().toISOString(),
      profile: activeProfile,
      businessIntegrations: profileIntegrations,
      linkedTablesSummary: linkedTables.map((t) => ({
        id: t.id,
        name: t.name,
        rowCount: t.rows.length,
        columns: t.columns,
      })),
    };
    const slug = (activeProfile.fullName || 'user_profile')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    downloadTextFile(
      JSON.stringify(bundle, null, 2),
      `${slug || 'user_profile'}_business_bundle.json`,
      'application/json'
    );
  };

  const handleImportBundleFile = async (file: File | undefined) => {
    if (!file) return;
    setBundleStatus(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        profile?: Partial<UserBusinessProfile>;
        businessIntegrations?: Partial<BusinessIntegration>[];
      };
      if (!parsed.profile || typeof parsed.profile.fullName !== 'string' || !parsed.profile.fullName.trim()) {
        throw new Error('Bundle JSON must contain a valid "profile" object with a "fullName".');
      }
      const now = new Date().toISOString();
      const newProfileId = generateId('usr');
      const importedProfile: UserBusinessProfile = {
        id: newProfileId,
        fullName: parsed.profile.fullName.trim(),
        roleTitle: String(parsed.profile.roleTitle || ''),
        email: String(parsed.profile.email || ''),
        phone: String(parsed.profile.phone || ''),
        location: String(parsed.profile.location || ''),
        organization: String(parsed.profile.organization || ''),
        industry: String(parsed.profile.industry || INDUSTRY_OPTIONS[0]),
        companySize: String(parsed.profile.companySize || COMPANY_SIZES[0]),
        websiteUrl: String(parsed.profile.websiteUrl || ''),
        githubUrl: String(parsed.profile.githubUrl || ''),
        linkedinUrl: String(parsed.profile.linkedinUrl || ''),
        bio: String(parsed.profile.bio || ''),
        linkedTableIds: Array.isArray(parsed.profile.linkedTableIds)
          ? parsed.profile.linkedTableIds.filter((id) => tables.some((t) => t.id === id))
          : [],
        customInputs: Array.isArray(parsed.profile.customInputs)
          ? parsed.profile.customInputs.map((c) => ({
              id: generateId('inp'),
              label: String(c.label || ''),
              value: String(c.value || ''),
              unit: c.unit ? String(c.unit) : undefined,
              category: c.category || 'general',
            }))
          : [],
        objectives: Array.isArray(parsed.profile.objectives)
          ? parsed.profile.objectives.map((o) => ({
              id: generateId('obj'),
              title: String(o.title || ''),
              targetMetric: String(o.targetMetric || ''),
              targetValue: String(o.targetValue || ''),
              linkedTableId:
                o.linkedTableId && tables.some((t) => t.id === o.linkedTableId)
                  ? o.linkedTableId
                  : undefined,
              status: o.status || 'active',
            }))
          : [],
        createdAt: now,
        updatedAt: now,
      };

      const importedInts: BusinessIntegration[] = Array.isArray(parsed.businessIntegrations)
        ? parsed.businessIntegrations
            .filter((b) => typeof b.name === 'string' && b.name.trim())
            .map((b) => ({
              id: generateId('bizint'),
              profileId: newProfileId,
              name: String(b.name),
              provider: (b.provider as BusinessIntegrationProvider) || 'custom_webhook',
              direction: (b.direction as BusinessIntegrationDirection) || 'outbound_webhook',
              endpointUrl: String(b.endpointUrl || ''),
              linkedTableId:
                b.linkedTableId && tables.some((t) => t.id === b.linkedTableId)
                  ? b.linkedTableId
                  : undefined,
              eventTrigger: b.eventTrigger || 'manual',
              enabled: b.enabled !== false,
              customHeaders: Array.isArray(b.customHeaders) ? b.customHeaders : [],
              notes: String(b.notes || ''),
              deliveryCount: 0,
              createdAt: now,
            }))
        : [];

      onImportProfileBundle(importedProfile, importedInts);
      setCreatingNew(false);
      setBundleStatus({
        ok: true,
        text: `Imported profile "${importedProfile.fullName}" with ${importedInts.length} business integration(s).`,
      });
    } catch (err) {
      setBundleStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to import profile bundle.',
      });
    }
  };

  const aiContextPreview = useMemo(() => {
    if (!activeProfile) return null;
    return {
      userProfile: {
        fullName: activeProfile.fullName,
        roleTitle: activeProfile.roleTitle,
        organization: activeProfile.organization,
        industry: activeProfile.industry,
        companySize: activeProfile.companySize,
        location: activeProfile.location,
        customBusinessInputs: activeProfile.customInputs.map((i) => ({
          label: i.label,
          value: i.unit ? `${i.value} ${i.unit}` : i.value,
          category: i.category,
        })),
        objectives: activeProfile.objectives.map((o) => ({
          title: o.title,
          target: `${o.targetMetric}: ${o.targetValue}`,
          status: o.status,
        })),
      },
      linkedTables: linkedTables.map((t) => ({
        id: t.id,
        name: t.name,
        rowCount: t.rows.length,
        columns: t.columns.length,
      })),
      activeBusinessIntegrations: profileIntegrations
        .filter((i) => i.enabled)
        .map((i) => ({
          name: i.name,
          provider: PROVIDER_LABELS[i.provider],
          direction: DIRECTION_LABELS[i.direction],
          trigger: i.eventTrigger,
          linkedTable: tables.find((t) => t.id === i.linkedTableId)?.name ?? null,
        })),
    };
  }, [activeProfile, linkedTables, profileIntegrations, tables]);

  // Empty State / New Profile Creation Mode
  if (!activeProfile || creatingNew) {
    return (
      <div className="space-y-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 max-w-4xl">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                {profiles.length === 0 ? 'Create Your User & Business Profile' : 'Create Additional User Profile'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
                Enter your real profile details and business context. Your linked datasets, ML pipelines, automated workflows, business integrations, and Agentic AI sessions will automatically connect to this profile.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {profiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCreatingNew(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={() => bundleInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Profile Bundle
              </button>
              <input
                ref={bundleInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleImportBundleFile(file);
                }}
              />
            </div>
          </div>

          {bundleStatus && (
            <p
              className={`mt-4 text-xs ${
                bundleStatus.ok
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {bundleStatus.text}
            </p>
          )}

          {formError && (
            <div className="mt-4 flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfileForm} className="mt-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={draft.fullName}
                  onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                  placeholder="Enter your full name"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Role / Title
                </label>
                <input
                  type="text"
                  value={draft.roleTitle}
                  onChange={(e) => setDraft({ ...draft, roleTitle: e.target.value })}
                  placeholder="e.g. Data Scientist, Operations Lead, Founder"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Organization / Business Name
                </label>
                <input
                  type="text"
                  value={draft.organization}
                  onChange={(e) => setDraft({ ...draft, organization: e.target.value })}
                  placeholder="Your company, team, or venture"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Industry Domain
                </label>
                <select
                  value={draft.industry}
                  onChange={(e) => setDraft({ ...draft, industry: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {INDUSTRY_OPTIONS.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Work Email
                </label>
                <input
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  placeholder="you@organization.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Team / Company Size
                </label>
                <select
                  value={draft.companySize}
                  onChange={(e) => setDraft({ ...draft, companySize: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {COMPANY_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Business Context & Focus
              </label>
              <textarea
                rows={3}
                value={draft.bio}
                onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
                placeholder="Describe your business operations, core KPIs, or data pipelines so Agentic AI tailors insights to you..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tables.length > 0
                  ? `${tables.length} existing workspace table(s) will be linked automatically.`
                  : 'Stored locally in your browser IndexedDB with zero sample data.'}
              </p>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Create User Profile
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const handleSyncFromGoogleAccount = () => {
    if (!googleBridge?.googleUser || !activeProfile) return;
    const gUser = googleBridge.googleUser;
    onUpdateProfile({
      ...activeProfile,
      fullName: gUser.displayName || activeProfile.fullName,
      email: gUser.email || activeProfile.email,
      updatedAt: new Date().toISOString(),
    });
    setGoogleSyncMsg(`Synced profile identity from Google Account (${gUser.email || gUser.displayName}).`);
  };

  const handleImportGoogleContactsTable = async () => {
    if (!googleBridge?.accessToken) return;
    setGoogleSyncBusy(true);
    setGoogleSyncMsg(null);
    try {
      const contacts = await listGoogleContacts(googleBridge.accessToken, 50);
      if (contacts.length === 0) {
        setGoogleSyncMsg('No Google Contacts were returned for this account.');
        return;
      }
      const tbl = convertContactsToUserTable(contacts);
      googleBridge.onImportTable(tbl);
      if (googleBridge.googleUser) {
        await logWorkspaceActivity(googleBridge.googleUser, {
          service: 'contacts',
          action: 'Import Google Contacts to Profile Hub',
          resourceTitle: `${tbl.name} (${tbl.rows.length} contacts)`,
          status: 'success',
        }).catch(() => undefined);
      }
      setGoogleSyncMsg(`Imported ${tbl.rows.length} Google Contacts into table "${tbl.name}".`);
    } catch (err) {
      setGoogleSyncMsg(err instanceof Error ? err.message : 'Google Contacts import failed.');
    } finally {
      setGoogleSyncBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {googleBridge && (
        <div className="space-y-2">
          <GoogleWorkspaceActionBar
            bridge={googleBridge}
            title="Profile, Google Contacts & Firebase Cloud Sync"
            subtitle="Sync your user profile and integrations to Firebase Cloud, publish executive briefs to Docs or Slides, or import Drive data."
            actions={['driveImport', 'docsReport', 'slidesDeck', 'gmailSend', 'firestoreSync']}
            tableToExport={tables[0] || null}
            getReportContent={() => ({
              title: `Business Profile & Integration Brief — ${activeProfile.fullName}`,
              subtitle: `${activeProfile.roleTitle || 'Lead'} · ${activeProfile.organization || activeProfile.industry}`,
              body: [
                `USER PROFILE & INTEGRATIONS BRIEF`,
                `Name: ${activeProfile.fullName}`,
                `Email: ${activeProfile.email || googleBridge.googleUser?.email || 'Not set'}`,
                `Organization: ${activeProfile.organization || 'Independent'} (${activeProfile.industry})`,
                `Linked Datasets: ${tables.length} | Trained Models: ${models.length} | Automated Workflows: ${workflows.length}`,
                `Connected Enterprise Integrations: ${integrations.filter((i) => i.enabled).length} active / ${integrations.length} total`,
                activeProfile.bio ? `\nSummary:\n${activeProfile.bio}` : '',
              ]
                .filter(Boolean)
                .join('\n'),
            })}
            compact
          />
          {googleBridge.googleUser && googleBridge.accessToken && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncFromGoogleAccount}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap"
                >
                  Sync Name & Email from Google Account
                </button>
                <button
                  type="button"
                  onClick={handleImportGoogleContactsTable}
                  disabled={googleSyncBusy}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium disabled:opacity-50 whitespace-nowrap"
                >
                  {googleSyncBusy ? 'Importing Contacts...' : 'Import Google Contacts Directory'}
                </button>
              </div>
              {googleSyncMsg && (
                <span className="text-emerald-700 dark:text-emerald-400">{googleSyncMsg}</span>
              )}
            </div>
          )}
        </div>
      )}
      {/* Top User Profile Identity & Switcher Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-slate-900 dark:bg-blue-600 text-white font-semibold text-sm flex items-center justify-center shrink-0">
              {getInitials(activeProfile.fullName)}
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeProfile.fullName}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeProfile.roleTitle && <span>{activeProfile.roleTitle}</span>}
                {activeProfile.roleTitle && activeProfile.organization && <span aria-hidden="true">·</span>}
                {activeProfile.organization && (
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    {activeProfile.organization}
                  </span>
                )}
                {(activeProfile.roleTitle || activeProfile.organization) && <span aria-hidden="true">·</span>}
                <span>{activeProfile.industry}</span>
                {activeProfile.location && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{activeProfile.location}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {profiles.length > 1 && (
              <select
                value={activeProfile.id}
                onChange={(e) => onSelectProfile(e.target.value)}
                aria-label="Switch active user profile"
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} {p.organization ? `(${p.organization})` : ''}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                setDraft(createBlankProfileDraft());
                setCreatingNew(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              New Profile
            </button>
            <button
              type="button"
              onClick={() =>
                onAskAgentWithProfile(
                  `Review my user profile (${activeProfile.fullName}${activeProfile.organization ? ` at ${activeProfile.organization}` : ''}), my custom business inputs, my ${linkedTables.length} linked table(s), and my ${profileIntegrations.length} business integration(s). Recommend the highest-impact analytics, regression, and automation actions to run next.`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Bot className="w-3.5 h-3.5" />
              Ask AI Copilot
            </button>
          </div>
        </div>

        {/* Linked KPI Summary Strip (Tabular Numerals, Hairline Dividers) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Linked Tables</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {linkedTables.length}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {linkedTotalRows.toLocaleString()} records total
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Business Integrations</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {profileIntegrations.length}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {profileIntegrations.filter((i) => i.enabled).length} enabled
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Custom Inputs & Goals</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {activeProfile.customInputs.length + activeProfile.objectives.length}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {activeProfile.customInputs.length} inputs · {activeProfile.objectives.length} goals
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Linked ML & Workflows</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {linkedModels.length + linkedWorkflows.length}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {linkedModels.length} models · {linkedWorkflows.length} rules
            </p>
          </div>
        </div>

        {/* Segmented Sub-View Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg gap-1">
            {(
              [
                { id: 'profile', label: 'Profile & User Inputs' },
                { id: 'data', label: `Linked Data (${linkedTables.length})` },
                { id: 'integrations', label: `Business Integrations (${profileIntegrations.length})` },
                { id: 'portable', label: 'Backup & AI Context' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  subTab === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {confirmDeleteProfile ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onDeleteProfile(activeProfile.id);
                  setConfirmDeleteProfile(false);
                }}
                className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
              >
                Confirm Delete Profile
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteProfile(false)}
                className="px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteProfile(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Profile
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: PROFILE DETAILS, CUSTOM USER INPUTS & BUSINESS OBJECTIVES */}
      {subTab === 'profile' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: User & Organization Profile Editor */}
          <form
            onSubmit={handleSaveProfileForm}
            className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  User Identity & Business Profile
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Updates sync automatically with Recruiter Brief, webhook payloads, and Agentic AI context.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                    <Check className="w-3.5 h-3.5" />
                    Saved
                  </span>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Profile
                </button>
              </div>
            </div>

            {formError && (
              <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={draft.fullName}
                  onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Role / Title
                </label>
                <input
                  type="text"
                  value={draft.roleTitle}
                  onChange={(e) => setDraft({ ...draft, roleTitle: e.target.value })}
                  placeholder="e.g. Head of Data / ML Engineer"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Organization / Company
                </label>
                <input
                  type="text"
                  value={draft.organization}
                  onChange={(e) => setDraft({ ...draft, organization: e.target.value })}
                  placeholder="Company or business unit"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Industry Domain
                </label>
                <select
                  value={draft.industry}
                  onChange={(e) => setDraft({ ...draft, industry: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {INDUSTRY_OPTIONS.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Phone (Optional)
                </label>
                <input
                  type="tel"
                  value={draft.phone}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  placeholder="+1 (555) 000-0000"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Location / Timezone
                </label>
                <input
                  type="text"
                  value={draft.location}
                  onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                  placeholder="e.g. Bengaluru, IN / New York, US"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Company Size
                </label>
                <select
                  value={draft.companySize}
                  onChange={(e) => setDraft({ ...draft, companySize: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {COMPANY_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Business Website
                </label>
                <input
                  type="url"
                  value={draft.websiteUrl}
                  onChange={(e) => setDraft({ ...draft, websiteUrl: e.target.value })}
                  placeholder="https://yourcompany.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  GitHub / Portfolio URL
                </label>
                <input
                  type="url"
                  value={draft.githubUrl}
                  onChange={(e) => setDraft({ ...draft, githubUrl: e.target.value })}
                  placeholder="https://github.com/username"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  LinkedIn Profile URL
                </label>
                <input
                  type="url"
                  value={draft.linkedinUrl}
                  onChange={(e) => setDraft({ ...draft, linkedinUrl: e.target.value })}
                  placeholder="https://linkedin.com/in/username"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Executive Summary & Business Operating Context
              </label>
              <textarea
                rows={3}
                value={draft.bio}
                onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
                placeholder="Summarize your core business priorities, analytical objectives, and domain expertise..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </form>

          {/* Right: Custom Business Inputs & KPI Objectives */}
          <div className="xl:col-span-5 space-y-6">
            {/* Custom User Business Inputs */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Custom User Business Inputs
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Define your own thresholds, budgets, or operational constants (used directly by Agentic AI & webhooks).
                </p>
              </div>

              <form onSubmit={handleAddCustomInput} className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={inputLabel}
                    onChange={(e) => setInputLabel(e.target.value)}
                    placeholder="Parameter (e.g. Target Margin)"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder="Value (e.g. 32)"
                    className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={inputUnit}
                    onChange={(e) => setInputUnit(e.target.value)}
                    placeholder="Unit (%, USD, ms)"
                    className="w-28 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={inputCategory}
                    onChange={(e) => setInputCategory(e.target.value as UserCustomInput['category'])}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="financial">Financial</option>
                    <option value="operational">Operational</option>
                    <option value="technical">Technical / AI</option>
                    <option value="marketing">Commerce / Growth</option>
                    <option value="general">General</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!inputLabel.trim() || !inputValue.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              </form>

              {activeProfile.customInputs.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                  No custom parameters added yet. Enter your own business inputs above.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                  {activeProfile.customInputs.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.label}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                          {item.category}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                          {item.value}
                          {item.unit ? ` ${item.unit}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomInput(item.id)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded"
                          aria-label={`Remove ${item.label}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Business Objectives & KPI Targets */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Target className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Business Objectives & KPI Targets
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tie measurable business outcomes directly to your linked datasets.
                </p>
              </div>

              <form onSubmit={handleAddObjective} className="space-y-2.5">
                <input
                  type="text"
                  value={objTitle}
                  onChange={(e) => setObjTitle(e.target.value)}
                  placeholder="Objective (e.g. Reduce Q4 refund rate)"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={objMetric}
                    onChange={(e) => setObjMetric(e.target.value)}
                    placeholder="Metric (e.g. Return Rate)"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={objTarget}
                    onChange={(e) => setObjTarget(e.target.value)}
                    placeholder="Target (e.g. < 4.5%)"
                    className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={objTableId}
                    onChange={(e) => setObjTableId(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Link to table (optional)...</option>
                    {tables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={!objTitle.trim() || !objMetric.trim() || !objTarget.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Goal
                  </button>
                </div>
              </form>

              {activeProfile.objectives.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                  No business KPI objectives tracked yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
                  {activeProfile.objectives.map((obj) => {
                    const tbl = tables.find((t) => t.id === obj.linkedTableId);
                    return (
                      <div key={obj.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                            {obj.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                            {obj.targetMetric}: {obj.targetValue}
                            {tbl ? ` · ${tbl.name}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCycleObjectiveStatus(obj.id)}
                            className={`text-[11px] font-medium capitalize hover:underline ${
                              obj.status === 'achieved'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : obj.status === 'paused'
                                  ? 'text-slate-400'
                                  : 'text-blue-600 dark:text-blue-400'
                            }`}
                            title="Click to cycle status"
                          >
                            {obj.status}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteObjective(obj.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                            aria-label={`Delete ${obj.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LINKED USER DATA, ML MODELS & WORKFLOWS */}
      {subTab === 'data' && (
        <div className="space-y-6">
          {/* Linked Tables */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Tables Linked to {activeProfile.fullName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Datasets owned or monitored by this user profile. Newly uploaded tables auto-link here.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenImportTable}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload / Create Table
              </button>
            </div>

            {linkedTables.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No tables are linked to this profile yet. Upload a CSV/JSON dataset or link an existing workspace table below.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {linkedTables.map((tbl) => {
                  const summary = computeTableAnalytics(tbl);
                  return (
                    <div
                      key={tbl.id}
                      className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {tbl.name}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                          <span>{summary.rowCount.toLocaleString()} rows</span>
                          <span aria-hidden="true">·</span>
                          <span>{summary.columnCount} columns</span>
                          <span aria-hidden="true">·</span>
                          <span>{summary.completeness}% complete</span>
                          <span aria-hidden="true">·</span>
                          <span>{summary.anomalies.length} anomalies</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTable(tbl.id);
                            onNavigate('database');
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                        >
                          Open Grid
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTable(tbl.id);
                            onNavigate('ml-pipelines');
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                        >
                          Train ML
                        </button>
                        {tbl.rows.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onRunFullAutopilotOnTable(tbl.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" />
                            Autopilot
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleTableLink(tbl.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded-lg whitespace-nowrap"
                          title="Unlink table from this profile"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                          Unlink
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Available Unlinked Workspace Tables */}
          {unlinkedTables.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Other Workspace Tables Available to Link ({unlinkedTables.length})
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {unlinkedTables.map((tbl) => (
                  <div
                    key={tbl.id}
                    className="px-5 py-3 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {tbl.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {tbl.rows.length.toLocaleString()} rows · {tbl.columns.length} columns · {tbl.source}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleTableLink(tbl.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900/60 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg whitespace-nowrap shrink-0"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Link to Profile
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Linked ML Models & Workflows */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Linked ML & Deep Learning Models ({linkedModels.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('ml-pipelines')}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Open ML Studio
                </button>
              </div>
              {linkedModels.length === 0 ? (
                <p className="p-5 text-xs text-slate-500 dark:text-slate-400">
                  No models trained on your linked tables yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {linkedModels.slice(0, 8).map((m) => (
                    <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {m.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {m.tableName} · {m.sampleCount.toLocaleString()} samples
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                        {m.metrics.r2 !== undefined
                          ? `R² ${m.metrics.r2}`
                          : m.metrics.accuracy !== undefined
                            ? `Acc ${m.metrics.accuracy}%`
                            : m.metrics.silhouette !== undefined
                              ? `Sil ${m.metrics.silhouette}`
                              : `${m.metrics.anomalyCount ?? 0} outliers`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Workflow className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Linked Automated Workflows ({linkedWorkflows.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('workflows')}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Open Workflows
                </button>
              </div>
              {linkedWorkflows.length === 0 ? (
                <p className="p-5 text-xs text-slate-500 dark:text-slate-400">
                  No automated workflows attached to your linked tables yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {linkedWorkflows.slice(0, 8).map((wf) => (
                    <div key={wf.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {wf.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {wf.trigger} · {wf.runCount} run(s) · {wf.enabled ? 'Active' : 'Paused'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onRunWorkflow(wf, `User Profile (${activeProfile.fullName})`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3 h-3" />
                        Run
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: LINKED BUSINESS INTEGRATIONS */}
      {subTab === 'integrations' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Add Business Integration Form */}
          <form
            onSubmit={handleCreateIntegration}
            className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Plug className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Link a Business Integration
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Connect Slack, Shopify, Stripe, CRM, ERP, or custom REST/Webhook channels directly to this user profile and dataset.
              </p>
            </div>

            {intError && (
              <div className="flex items-start gap-2 text-xs text-red-600 dark:text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{intError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Integration Name *
              </label>
              <input
                type="text"
                value={intName}
                onChange={(e) => setIntName(e.target.value)}
                placeholder="e.g. Executive Slack Alerts or Shopify Order Stream"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Business Platform
                </label>
                <select
                  value={intProvider}
                  onChange={(e) => setIntProvider(e.target.value as BusinessIntegrationProvider)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(PROVIDER_LABELS) as BusinessIntegrationProvider[]).map((prov) => (
                    <option key={prov} value={prov}>
                      {PROVIDER_LABELS[prov]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Data Direction
                </label>
                <select
                  value={intDirection}
                  onChange={(e) => setIntDirection(e.target.value as BusinessIntegrationDirection)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(DIRECTION_LABELS) as BusinessIntegrationDirection[]).map((dir) => (
                    <option key={dir} value={dir}>
                      {DIRECTION_LABELS[dir]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Linked Dataset
                </label>
                <select
                  value={intTableId}
                  onChange={(e) => setIntTableId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Workspace default / auto</option>
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Automation Event
                </label>
                <select
                  value={intTrigger}
                  onChange={(e) =>
                    setIntTrigger(e.target.value as BusinessIntegration['eventTrigger'])
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(TRIGGER_LABELS) as BusinessIntegration['eventTrigger'][]).map((tr) => (
                    <option key={tr} value={tr}>
                      {TRIGGER_LABELS[tr]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(intDirection === 'outbound_webhook' || intDirection === 'bidirectional') && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  HTTPS Destination Webhook URL *
                </label>
                <input
                  type="url"
                  value={intEndpoint}
                  onChange={(e) => setIntEndpoint(e.target.value)}
                  placeholder="https://hooks.slack.com/services/..."
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            {intDirection === 'inbound_api' && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Generated Live Inbound Endpoint
                </p>
                <p className="text-xs font-mono text-slate-800 dark:text-slate-200 break-all">
                  POST {origin}/api/ingest/{intTableId || linkedTables[0]?.id || tables[0]?.id || activeProfile.id}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Custom Header Name (Optional)
                </label>
                <input
                  type="text"
                  value={intHeaderKey}
                  onChange={(e) => setIntHeaderKey(e.target.value)}
                  placeholder="X-Business-Unit"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Header Value (Non-Secret)
                </label>
                <input
                  type="text"
                  value={intHeaderVal}
                  onChange={(e) => setIntHeaderVal(e.target.value)}
                  placeholder="commerce-ops"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Integration Purpose / Notes
              </label>
              <input
                type="text"
                value={intNotes}
                onChange={(e) => setIntNotes(e.target.value)}
                placeholder="What data or alerts flow through this connection"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Save Linked Business Integration
            </button>
          </form>

          {/* Right: Connected Integrations Directory */}
          <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Connected Business Integrations ({filteredIntegrations.length})
              </h2>
              {profileIntegrations.length > 0 && (
                <div className="relative w-full sm:w-60">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={intSearch}
                    onChange={(e) => setIntSearch(e.target.value)}
                    placeholder="Filter by platform or table..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>

            {profileIntegrations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No business integrations connected to {activeProfile.fullName} yet. Add your first Slack, Shopify, Stripe, CRM, or REST connector on the left.
              </div>
            ) : filteredIntegrations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No integrations match "{intSearch}".
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredIntegrations.map((item) => {
                  const linkedTbl = tables.find((t) => t.id === item.linkedTableId);
                  const feedback = intFeedback[item.id];
                  const inboundUrl = `${origin}/api/ingest/${item.linkedTableId || activeProfile.id}`;
                  const isInbound =
                    item.direction === 'inbound_api' || item.direction === 'bidirectional';
                  const isOutbound =
                    item.direction === 'outbound_webhook' || item.direction === 'bidirectional';

                  return (
                    <div key={item.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {item.name}
                            </p>
                            <span
                              className={`text-[11px] font-medium ${
                                item.enabled
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {item.enabled ? 'Active' : 'Paused'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            <span>{PROVIDER_LABELS[item.provider]}</span>
                            <span aria-hidden="true">·</span>
                            <span>{DIRECTION_LABELS[item.direction]}</span>
                            <span aria-hidden="true">·</span>
                            <span>{TRIGGER_LABELS[item.eventTrigger]}</span>
                            {linkedTbl && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-slate-700 dark:text-slate-300">
                                  Table: {linkedTbl.name}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onUpdateIntegration({ ...item, enabled: !item.enabled })}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                            title={item.enabled ? 'Pause integration' : 'Enable integration'}
                            aria-label={item.enabled ? 'Pause integration' : 'Enable integration'}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteIntegration(item.id)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600"
                            title="Delete integration"
                            aria-label={`Delete ${item.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="text-xs font-mono text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                        <span className="truncate">
                          {isOutbound ? item.endpointUrl : `POST ${inboundUrl}`}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(isOutbound ? item.endpointUrl : inboundUrl);
                              setCopiedId(item.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            } catch {
                              // ignore clipboard restrictions
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 shrink-0"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedId === item.id ? 'Copied' : 'Copy'}
                        </button>
                      </div>

                      {item.notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-400">{item.notes}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {isOutbound && (
                          <button
                            type="button"
                            disabled={testingIntId === item.id || !item.enabled}
                            onClick={() => void handleTestOutboundIntegration(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-40 rounded-lg whitespace-nowrap"
                          >
                            <Send className="w-3 h-3" />
                            {testingIntId === item.id ? 'Sending...' : 'Test Live Push'}
                          </button>
                        )}
                        {isInbound && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedInboundIntId((curr) => (curr === item.id ? null : item.id))
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" />
                            Send Test Record
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeployWorkflowFromIntegration(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900/60 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg whitespace-nowrap"
                        >
                          <Workflow className="w-3 h-3" />
                          Deploy Workflow
                        </button>
                        {item.deliveryCount > 0 && (
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 ml-auto">
                            {item.deliveryCount} delivery(ies)
                            {item.lastStatusCode ? ` · Last HTTP ${item.lastStatusCode}` : ''}
                          </span>
                        )}
                      </div>

                      {expandedInboundIntId === item.id && isInbound && (
                        <div className="pt-2 space-y-2 border-t border-slate-100 dark:border-slate-800">
                          <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                            Live JSON Record Payload to Stream into "{linkedTbl?.name || activeProfile.id}"
                          </label>
                          <textarea
                            rows={4}
                            value={
                              inboundPayloadByInt[item.id] ??
                              JSON.stringify(
                                {
                                  event_source: PROVIDER_LABELS[item.provider],
                                  owner: activeProfile.fullName,
                                  amount: 0,
                                  status: 'active',
                                },
                                null,
                                2
                              )
                            }
                            onChange={(e) =>
                              setInboundPayloadByInt((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="w-full p-2.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            disabled={testingIntId === item.id}
                            onClick={() => void handleSendInboundRecord(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                          >
                            <Send className="w-3 h-3" />
                            {testingIntId === item.id ? 'Streaming...' : 'Stream Live Record via API'}
                          </button>
                        </div>
                      )}

                      {feedback && (
                        <p
                          className={`text-xs font-mono ${
                            feedback.ok
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {feedback.text}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: PORTABLE BACKUP & LIVE AI CONTEXT */}
      {subTab === 'portable' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Portable User Profile Bundle
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Export your profile, custom business inputs, KPI goals, and connected integrations as JSON, or import a saved bundle into any browser session.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportProfileBundle}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export Profile JSON
              </button>
              <button
                type="button"
                onClick={() => bundleInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Profile JSON
              </button>
              <input
                ref={bundleInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleImportBundleFile(file);
                }}
              />
            </div>

            {bundleStatus && (
              <p
                className={`text-xs ${
                  bundleStatus.ok
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {bundleStatus.text}
              </p>
            )}
          </div>

          <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Live Business Context Shared with Agentic AI
              </h2>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Auto-synced
              </span>
            </div>
            <pre className="p-4 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-96 leading-relaxed">
              {JSON.stringify(aiContextPreview, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
