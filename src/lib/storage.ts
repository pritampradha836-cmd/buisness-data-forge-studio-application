import type {
  UserTable,
  TrainedMLModel,
  WorkflowRule,
  WorkflowExecutionLog,
  CandidateProfile,
  ChatSession,
  UserBusinessProfile,
  BusinessIntegration,
  SavedDashboardConfig,
} from '../types/data';

const DB_NAME = 'dataforge_studio_v1';
const DB_VERSION = 1;
const STORE_NAME = 'workspace_kv';

export interface WorkspaceSnapshot {
  tables: UserTable[];
  models: TrainedMLModel[];
  workflows: WorkflowRule[];
  workflowLogs: WorkflowExecutionLog[];
  candidateProfile: CandidateProfile;
  chatSessions: ChatSession[];
  userProfiles: UserBusinessProfile[];
  activeProfileId: string;
  businessIntegrations: BusinessIntegration[];
  savedDashboards: SavedDashboardConfig[];
}

export const EMPTY_CANDIDATE_PROFILE: CandidateProfile = {
  fullName: '',
  roleTitle: '',
  email: '',
  githubUrl: '',
  linkedinUrl: '',
  summary: '',
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  try {
    const db = await openDb();
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error('IndexedDB write failed:', err);
  }
}

export async function loadWorkspace(): Promise<WorkspaceSnapshot> {
  const [
    tables,
    models,
    workflows,
    workflowLogs,
    candidateProfile,
    chatSessions,
    userProfiles,
    activeProfileId,
    businessIntegrations,
    savedDashboards,
  ] = await Promise.all([
    idbGet<UserTable[]>('tables'),
    idbGet<TrainedMLModel[]>('models'),
    idbGet<WorkflowRule[]>('workflows'),
    idbGet<WorkflowExecutionLog[]>('workflowLogs'),
    idbGet<CandidateProfile>('candidateProfile'),
    idbGet<ChatSession[]>('chatSessions'),
    idbGet<UserBusinessProfile[]>('userProfiles'),
    idbGet<string>('activeProfileId'),
    idbGet<BusinessIntegration[]>('businessIntegrations'),
    idbGet<SavedDashboardConfig[]>('savedDashboards'),
  ]);

  const safeProfiles = Array.isArray(userProfiles) ? userProfiles : [];
  const safeActiveProfileId =
    typeof activeProfileId === 'string' && safeProfiles.some((p) => p.id === activeProfileId)
      ? activeProfileId
      : safeProfiles[0]?.id ?? '';

  return {
    tables: Array.isArray(tables) ? tables : [],
    models: Array.isArray(models) ? models : [],
    workflows: Array.isArray(workflows) ? workflows : [],
    workflowLogs: Array.isArray(workflowLogs) ? workflowLogs : [],
    candidateProfile: candidateProfile ?? { ...EMPTY_CANDIDATE_PROFILE },
    chatSessions: Array.isArray(chatSessions) ? chatSessions : [],
    userProfiles: safeProfiles,
    activeProfileId: safeActiveProfileId,
    businessIntegrations: Array.isArray(businessIntegrations) ? businessIntegrations : [],
    savedDashboards: Array.isArray(savedDashboards) ? savedDashboards : [],
  };
}

export async function saveTables(tables: UserTable[]): Promise<void> {
  await idbSet('tables', tables);
}

export async function saveModels(models: TrainedMLModel[]): Promise<void> {
  await idbSet('models', models);
}

export async function saveWorkflows(workflows: WorkflowRule[]): Promise<void> {
  await idbSet('workflows', workflows);
}

export async function saveWorkflowLogs(logs: WorkflowExecutionLog[]): Promise<void> {
  await idbSet('workflowLogs', logs.slice(0, 100));
}

export async function saveCandidateProfile(profile: CandidateProfile): Promise<void> {
  await idbSet('candidateProfile', profile);
}

export async function saveChatSessions(sessions: ChatSession[]): Promise<void> {
  await idbSet('chatSessions', sessions.slice(0, 30));
}

export async function saveUserProfiles(profiles: UserBusinessProfile[]): Promise<void> {
  await idbSet('userProfiles', profiles);
}

export async function saveActiveProfileId(profileId: string): Promise<void> {
  await idbSet('activeProfileId', profileId);
}

export async function saveBusinessIntegrations(integrations: BusinessIntegration[]): Promise<void> {
  await idbSet('businessIntegrations', integrations);
}

export async function saveSavedDashboards(dashboards: SavedDashboardConfig[]): Promise<void> {
  await idbSet('savedDashboards', dashboards);
}

export async function clearAllWorkspaceData(): Promise<void> {
  await Promise.all([
    idbSet('tables', []),
    idbSet('models', []),
    idbSet('workflows', []),
    idbSet('workflowLogs', []),
    idbSet('chatSessions', []),
    idbSet('businessIntegrations', []),
    idbSet('savedDashboards', []),
  ]);
}
