import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db } from './firebase';
import type {
  BusinessIntegration,
  SavedDashboardConfig,
  UserBusinessProfile,
  UserTable,
} from '../types/data';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

export interface CloudWorkspaceActivityLog {
  id: string;
  ownerId: string;
  service: string;
  action: string;
  resourceTitle: string;
  status: 'success' | 'error';
  createdAtIso: string;
}

export interface CloudSyncSummary {
  tablesCount: number;
  dashboardsCount: number;
  integrationsCount: number;
  recentLogs: CloudWorkspaceActivityLog[];
  lastSyncedAt: string;
}

/**
 * Ensures the parent `/users/{uid}` document exists so Master Gate rules succeed on subcollections.
 */
export async function ensureUserAccountDoc(
  user: User,
  activeProfile?: UserBusinessProfile | null
): Promise<void> {
  const uid = user.uid;
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const existingSnap = await getDoc(ref);
    const displayName = clampStr(activeProfile?.fullName || user.displayName || 'Workspace Owner', 120);
    const email = clampStr(user.email || activeProfile?.email || 'user@example.com', 254);
    const organization = clampStr(activeProfile?.organization || '', 140);
    const roleTitle = clampStr(activeProfile?.roleTitle || '', 120);

    if (!existingSnap.exists()) {
      await setDoc(ref, {
        uid,
        email,
        displayName,
        organization,
        roleTitle,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email,
        displayName,
        organization,
        roleTitle,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Quota-efficient explicit cloud sync for user tables metadata, saved dashboards, and enterprise integrations.
 */
export async function syncWorkspaceToFirestore(
  user: User,
  payload: {
    activeProfile?: UserBusinessProfile | null;
    tables: UserTable[];
    dashboards: SavedDashboardConfig[];
    integrations: BusinessIntegration[];
  }
): Promise<{ syncedTables: number; syncedDashboards: number; syncedIntegrations: number }> {
  await ensureUserAccountDoc(user, payload.activeProfile);
  const uid = user.uid;

  let syncedTables = 0;
  for (const tbl of payload.tables.slice(0, 25)) {
    const tableId = sanitizeId(tbl.id, 'tbl');
    const path = `users/${uid}/tables/${tableId}`;
    const ref = doc(db, 'users', uid, 'tables', tableId);
    try {
      const snap = await getDoc(ref);
      const columnNames = tbl.columns.slice(0, 100).map((c) => clampStr(c.name, 120) || 'col');
      const common = {
        name: clampStr(tbl.name, 160) || 'Untitled Table',
        description: clampStr(tbl.description, 500),
        source: (['csv', 'json', 'manual', 'api'].includes(tbl.source) ? tbl.source : 'manual') as
          | 'csv'
          | 'json'
          | 'manual'
          | 'api',
        rowCount: Math.max(0, Math.min(10000000, tbl.rows.length)),
        columnNames,
        updatedAt: serverTimestamp(),
      };
      if (!snap.exists()) {
        await setDoc(ref, {
          id: tableId,
          ownerId: uid,
          ...common,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, common);
      }
      syncedTables += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  let syncedDashboards = 0;
  for (const dash of payload.dashboards.slice(0, 25)) {
    const dashId = sanitizeId(dash.id, 'dash');
    const path = `users/${uid}/dashboards/${dashId}`;
    const ref = doc(db, 'users', uid, 'dashboards', dashId);
    try {
      const snap = await getDoc(ref);
      const common = {
        name: clampStr(dash.name, 160) || 'Untitled Dashboard',
        templateId: clampStr(dash.templateId, 64) || 'executive-kpi',
        tableId: clampStr(dash.tableId, 128),
        chartType: dash.chartType,
        aggregation: dash.aggregation,
        paletteId: clampStr(dash.palette, 40) || 'blue',
        topN: Math.max(1, Math.min(100, Math.round(dash.topN || 10))),
        groupByColumn: clampStr(dash.groupByColumn, 120),
        metricColumn: clampStr(dash.primaryMetric, 120),
        secondaryMetricColumn: clampStr(dash.secondaryMetric, 120),
        updatedAt: serverTimestamp(),
      };
      if (!snap.exists()) {
        await setDoc(ref, {
          id: dashId,
          ownerId: uid,
          ...common,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, common);
      }
      syncedDashboards += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  let syncedIntegrations = 0;
  for (const item of payload.integrations.slice(0, 25)) {
    const intId = sanitizeId(item.id, 'int');
    const path = `users/${uid}/integrations/${intId}`;
    const ref = doc(db, 'users', uid, 'integrations', intId);
    try {
      const snap = await getDoc(ref);
      const common = {
        name: clampStr(item.name, 160) || 'Connector',
        provider: clampStr(item.provider, 64) || 'custom_webhook',
        category: clampStr(item.direction, 64) || 'outbound_webhook',
        endpointUrl: clampStr(item.endpointUrl, 500),
        status: item.enabled ? 'connected' : 'paused',
        notes: clampStr(item.notes, 500),
        updatedAt: serverTimestamp(),
      };
      if (!snap.exists()) {
        await setDoc(ref, {
          id: intId,
          ownerId: uid,
          ...common,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, common);
      }
      syncedIntegrations += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  return { syncedTables, syncedDashboards, syncedIntegrations };
}

export async function logWorkspaceActivity(
  user: User,
  entry: {
    service: string;
    action: string;
    resourceTitle: string;
    status: 'success' | 'error';
  }
): Promise<void> {
  await ensureUserAccountDoc(user);
  const uid = user.uid;
  const logId = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, 'log');
  const path = `users/${uid}/workspaceLogs/${logId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'workspaceLogs', logId), {
      id: logId,
      ownerId: uid,
      service: clampStr(entry.service, 40) || 'workspace',
      action: clampStr(entry.action, 120) || 'sync',
      resourceTitle: clampStr(entry.resourceTitle, 240) || 'Workspace resource',
      status: entry.status,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadCloudWorkspaceSummary(user: User): Promise<CloudSyncSummary> {
  const uid = user.uid;
  const tablesPath = `users/${uid}/tables`;
  const dashboardsPath = `users/${uid}/dashboards`;
  const integrationsPath = `users/${uid}/integrations`;
  const logsPath = `users/${uid}/workspaceLogs`;

  try {
    const [tablesSnap, dashboardsSnap, integrationsSnap, logsSnap] = await Promise.all([
      getDocs(query(collection(db, tablesPath), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, dashboardsPath), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, integrationsPath), where('ownerId', '==', uid), limit(50))),
      getDocs(
        query(
          collection(db, logsPath),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(20)
        )
      ),
    ]);

    const recentLogs: CloudWorkspaceActivityLog[] = logsSnap.docs.map((d) => {
      const data = d.data() as {
        id?: string;
        ownerId?: string;
        service?: string;
        action?: string;
        resourceTitle?: string;
        status?: 'success' | 'error';
        createdAt?: Timestamp;
      };
      return {
        id: data.id || d.id,
        ownerId: data.ownerId || uid,
        service: data.service || 'workspace',
        action: data.action || 'sync',
        resourceTitle: data.resourceTitle || '',
        status: data.status === 'error' ? 'error' : 'success',
        createdAtIso: data.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
      };
    });

    return {
      tablesCount: tablesSnap.size,
      dashboardsCount: dashboardsSnap.size,
      integrationsCount: integrationsSnap.size,
      recentLogs,
      lastSyncedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, tablesPath);
  }
}
