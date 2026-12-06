import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Cloud,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  Mail,
  MessageSquare,
  Presentation,
  Video,
  X,
} from 'lucide-react';
import type { UserTable } from '../types/data';
import {
  downloadDriveFileText,
  exportTableToGoogleSheet,
  getSpreadsheetMetadata,
  importSheetAsUserTable,
  listChatSpaces,
  listGoogleContacts,
  listTaskLists,
  openGooglePicker,
  sendChatMessage,
  sendGmailMessage,
  createCalendarEvent,
  createGoogleDocReport,
  createGoogleSlideDeck,
  createGoogleTask,
  createMeetSpace,
  type ChatSpaceItem,
  type GoogleContactItem,
} from '../lib/googleWorkspaceApi';
import { logWorkspaceActivity } from '../lib/firestoreSync';
import { generateId, parseCsvFile, parseJsonFile } from '../lib/analytics';
import { GoogleSignInButton } from './GoogleSignInButton';

export interface GoogleBridgeProps {
  googleUser: User | null;
  accessToken: string | null;
  authLoading?: boolean;
  onGoogleSignIn: () => Promise<void>;
  onSyncToCloud: () => Promise<{
    syncedTables: number;
    syncedDashboards: number;
    syncedIntegrations: number;
  } | null>;
  onImportTable: (table: UserTable) => void;
  onOpenWorkspaceHub: () => void;
  onOpenDeepXai?: (modelId?: string) => void;
}

export type GoogleActionKey =
  | 'driveImport'
  | 'sheetsExport'
  | 'docsReport'
  | 'slidesDeck'
  | 'gmailSend'
  | 'calendarEvent'
  | 'tasksCreate'
  | 'meetSpace'
  | 'chatPost'
  | 'firestoreSync';

interface GoogleWorkspaceActionBarProps {
  bridge: GoogleBridgeProps;
  title?: string;
  subtitle?: string;
  actions: GoogleActionKey[];
  tableToExport?: UserTable | null;
  getReportContent?: () => { title: string; body: string; subtitle?: string };
  defaultTaskTitle?: string;
  defaultEventTitle?: string;
  compact?: boolean;
}

interface PendingConfirm {
  kind: GoogleActionKey;
  title: string;
  description: string;
  confirmLabel: string;
  requiresRecipient?: boolean;
  requiresChatSpace?: boolean;
  initialSubject?: string;
  initialBody?: string;
}

export const GoogleWorkspaceActionBar: React.FC<GoogleWorkspaceActionBarProps> = ({
  bridge,
  title = 'Google Workspace & Cloud Sync',
  subtitle,
  actions,
  tableToExport,
  getReportContent,
  defaultTaskTitle,
  defaultEventTitle,
  compact = false,
}) => {
  const { googleUser, accessToken, authLoading, onGoogleSignIn, onSyncToCloud, onImportTable, onOpenWorkspaceHub } =
    bridge;

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ message: string; url?: string } | null>(null);

  // Mandatory confirmation dialog state
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Interactive modal fields for Gmail & Chat
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [contacts, setContacts] = useState<GoogleContactItem[]>([]);
  const [chatSpaces, setChatSpaces] = useState<ChatSpaceItem[]>([]);
  const [selectedChatSpace, setSelectedChatSpace] = useState('');

  const isConnected = Boolean(googleUser && accessToken);

  const buildReport = () => {
    if (getReportContent) return getReportContent();
    const tblName = tableToExport?.name || 'DataForge Workspace';
    return {
      title: `DataForge Report — ${tblName}`,
      subtitle: `${tableToExport ? `${tableToExport.rows.length} rows · ${tableToExport.columns.length} columns` : 'Workspace Summary'} · ${new Date().toLocaleDateString()}`,
      body: [
        `DataForge Studio Report`,
        `Dataset: ${tblName}`,
        tableToExport
          ? `Records: ${tableToExport.rows.length} | Columns: ${tableToExport.columns.map((c) => c.name).join(', ')}`
          : 'Workspace analytics & ML report.',
        `Generated: ${new Date().toLocaleString()}`,
      ].join('\n'),
    };
  };

  // Read-only Google Picker import (non-mutating on Google side; imports into local DataForge)
  const handleDriveImport = async () => {
    if (!accessToken) return;
    setBusyAction('driveImport');
    setErrorMsg(null);
    setSuccessInfo(null);
    try {
      const picked = await openGooglePicker(accessToken);
      if (!picked) return;

      let importedTable: UserTable;
      if (picked.mimeType === 'application/vnd.google-apps.spreadsheet') {
        const meta = await getSpreadsheetMetadata(accessToken, picked.id);
        const firstTab = meta.sheets[0]?.title || 'Sheet1';
        importedTable = await importSheetAsUserTable(
          accessToken,
          picked.id,
          meta.title || picked.name,
          firstTab
        );
      } else {
        const rawText = await downloadDriveFileText(accessToken, picked.id);
        const isJson =
          picked.mimeType.includes('json') || picked.name.toLowerCase().endsWith('.json');
        const tempFile = new File([rawText], picked.name, {
          type: isJson ? 'application/json' : 'text/csv',
        });
        const parsed = isJson ? await parseJsonFile(tempFile) : await parseCsvFile(tempFile);
        if (parsed.rows.length === 0) {
          throw new Error(`No tabular rows found in "${picked.name}".`);
        }
        importedTable = {
          id: generateId('tbl'),
          name: picked.name.replace(/\.(csv|json|tsv)$/i, ''),
          description: `Imported from Google Drive (${picked.name})`,
          source: isJson ? 'json' : 'csv',
          columns: parsed.columns,
          rows: parsed.rows,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      onImportTable(importedTable);
      if (googleUser) {
        await logWorkspaceActivity(googleUser, {
          service: 'picker',
          action: 'Import from Google Drive Picker',
          resourceTitle: importedTable.name,
          status: 'success',
        }).catch(() => undefined);
      }
      setSuccessInfo({
        message: `Imported "${importedTable.name}" (${importedTable.rows.length.toLocaleString()} rows) from Google Drive.`,
        url: picked.url,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Drive import failed.');
    } finally {
      setBusyAction(null);
    }
  };

  // Explicit Cloud Firestore Sync
  const handleFirestoreSync = async () => {
    if (!googleUser) return;
    setBusyAction('firestoreSync');
    setErrorMsg(null);
    setSuccessInfo(null);
    try {
      const res = await onSyncToCloud();
      if (res) {
        setSuccessInfo({
          message: `Synced ${res.syncedTables} table(s), ${res.syncedDashboards} dashboard(s), and ${res.syncedIntegrations} integration(s) to Firebase Cloud Firestore.`,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Firebase Cloud sync failed.');
    } finally {
      setBusyAction(null);
    }
  };

  // Open mandatory confirmation dialog for every mutating Google Workspace action
  const requestMutatingAction = async (kind: GoogleActionKey) => {
    if (!accessToken) return;
    setErrorMsg(null);
    setSuccessInfo(null);
    const report = buildReport();

    if (kind === 'sheetsExport') {
      if (!tableToExport) {
        setErrorMsg('Load or select a dataset table before exporting to Google Sheets.');
        return;
      }
      setPending({
        kind,
        title: 'Export Table to Google Sheets?',
        description: `This will create a new Google Spreadsheet in your Google Drive containing "${tableToExport.name}" (${Math.min(
          500,
          tableToExport.rows.length
        )} rows × ${tableToExport.columns.length} columns).`,
        confirmLabel: 'Create Google Sheet',
      });
      return;
    }

    if (kind === 'docsReport') {
      setPending({
        kind,
        title: 'Create Google Doc Report?',
        description: `This will create a new Google Doc titled "${report.title}" in your Google Drive with the current report summary.`,
        confirmLabel: 'Publish Google Doc',
      });
      return;
    }

    if (kind === 'slidesDeck') {
      setPending({
        kind,
        title: 'Create Google Slides Presentation?',
        description: `This will create a new Google Slides deck titled "${report.title}" in your Google Drive.`,
        confirmLabel: 'Create Slide Deck',
      });
      return;
    }

    if (kind === 'gmailSend') {
      setEmailTo(googleUser?.email || '');
      setEmailSubject(report.title);
      setEmailBody(report.body);
      // Best-effort preload contacts for recipient suggestions
      listGoogleContacts(accessToken, 15)
        .then((list) => setContacts(list.filter((c) => c.email)))
        .catch(() => setContacts([]));
      setPending({
        kind,
        title: 'Send Summary via Gmail?',
        description:
          'Review the recipient, subject, and message body below before sending an email from your Gmail account.',
        confirmLabel: 'Send Email',
        requiresRecipient: true,
      });
      return;
    }

    if (kind === 'calendarEvent') {
      const evTitle = defaultEventTitle || `Review: ${report.title}`;
      setPending({
        kind,
        title: 'Schedule Google Calendar Event?',
        description: `This will add "${evTitle}" (30 minutes, starting tomorrow at 10:00 AM local time) to your primary Google Calendar.`,
        confirmLabel: 'Schedule Event',
      });
      return;
    }

    if (kind === 'tasksCreate') {
      const taskTitle = defaultTaskTitle || `Follow up on ${report.title}`;
      setPending({
        kind,
        title: 'Create Google Task?',
        description: `This will add the task "${taskTitle}" to your default Google Tasks list.`,
        confirmLabel: 'Create Task',
      });
      return;
    }

    if (kind === 'meetSpace') {
      setPending({
        kind,
        title: 'Create Instant Google Meet Space?',
        description:
          'This will provision a new Google Meet conference space under your Google account and return the shareable meeting link.',
        confirmLabel: 'Create Meet Link',
      });
      return;
    }

    if (kind === 'chatPost') {
      setEmailBody(`${report.title}\n\n${report.body.slice(0, 1200)}`);
      setBusyAction('chatPost');
      try {
        const spaces = await listChatSpaces(accessToken);
        setChatSpaces(spaces);
        setSelectedChatSpace(spaces[0]?.name || '');
        if (spaces.length === 0) {
          setErrorMsg(
            'No Google Chat spaces were found on this account. Create or join a Google Chat space first.'
          );
          return;
        }
        setPending({
          kind,
          title: 'Post Summary to Google Chat?',
          description:
            'Choose the destination Google Chat space and confirm the message text before posting.',
          confirmLabel: 'Post Message',
          requiresChatSpace: true,
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to list Google Chat spaces (requires a Google Workspace account with Chat enabled).'
        );
      } finally {
        setBusyAction(null);
      }
    }
  };

  const executeConfirmedAction = async () => {
    if (!pending || !accessToken) return;
    setConfirmBusy(true);
    setErrorMsg(null);
    const report = buildReport();

    try {
      if (pending.kind === 'sheetsExport' && tableToExport) {
        const created = await exportTableToGoogleSheet(accessToken, tableToExport);
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'sheets',
            action: 'Export Table to Google Sheets',
            resourceTitle: created.title,
            status: 'success',
          }).catch(() => undefined);
        }
        setSuccessInfo({
          message: `Exported "${created.title}" (${Math.min(500, tableToExport.rows.length)} rows) to Google Sheets.`,
          url: created.spreadsheetUrl,
        });
      } else if (pending.kind === 'docsReport') {
        const created = await createGoogleDocReport(accessToken, {
          title: report.title,
          bodyText: report.body,
        });
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'docs',
            action: 'Publish Report to Google Docs',
            resourceTitle: created.title,
            status: 'success',
          }).catch(() => undefined);
        }
        setSuccessInfo({
          message: `Published "${created.title}" to Google Docs.`,
          url: created.url,
        });
      } else if (pending.kind === 'slidesDeck') {
        const created = await createGoogleSlideDeck(accessToken, {
          title: report.title,
          subtitle: report.subtitle || report.body.slice(0, 260),
        });
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'slides',
            action: 'Create Google Slides Deck',
            resourceTitle: created.title,
            status: 'success',
          }).catch(() => undefined);
        }
        setSuccessInfo({
          message: `Created Google Slides deck "${created.title}".`,
          url: created.url,
        });
      } else if (pending.kind === 'gmailSend') {
        if (!emailTo.trim()) {
          throw new Error('Enter a valid recipient email address.');
        }
        await sendGmailMessage(accessToken, {
          to: emailTo.trim(),
          subject: emailSubject.trim() || report.title,
          body: emailBody.trim() || report.body,
        });
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'gmail',
            action: 'Send Report via Gmail',
            resourceTitle: `${emailSubject.trim() || report.title} → ${emailTo.trim()}`,
            status: 'success',
          }).catch(() => undefined);
        }
        setSuccessInfo({
          message: `Sent email "${emailSubject.trim() || report.title}" to ${emailTo.trim()}.`,
        });
      } else if (pending.kind === 'calendarEvent') {
        const start = new Date();
        start.setDate(start.getDate() + 1);
        start.setHours(10, 0, 0, 0);
        const end = new Date(start.getTime() + 30 * 60 * 1000);
        const summary = defaultEventTitle || `Review: ${report.title}`;
        const ev = await createCalendarEvent(accessToken, {
          summary,
          description: report.body.slice(0, 1000),
          startIso: start.toISOString(),
          endIso: end.toISOString(),
        });
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'calendar',
            action: 'Schedule Google Calendar Review',
            resourceTitle: ev.summary,
            status: 'success',
          }).catch(() => undefined);
        }
        setSuccessInfo({
          message: `Scheduled "${ev.summary}" on your Google Calendar.`,
          url: ev.htmlLink,
        });
      } else if (pending.kind === 'tasksCreate') {
        const lists = await listTaskLists(accessToken);
        const defaultListId = lists[0]?.id || '@default';
        const taskTitle = defaultTaskTitle || `Follow up: ${report.title}`;
        const created = await createGoogleTask(accessToken, defaultListId, {
          title: taskTitle,
          notes: report.body.slice(0, 800),
        });
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'tasks',
            action: 'Create Google Task',
            resourceTitle: created.title,
            status: 'success',
          }).catch(() => undefined);
        }
        setSuccessInfo({
          message: `Added task "${created.title}" to Google Tasks.`,
        });
      } else if (pending.kind === 'meetSpace') {
        const space = await createMeetSpace(accessToken);
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'meet',
            action: 'Create Google Meet Space',
            resourceTitle: space.meetingCode || space.meetingUri,
            status: 'success',
          }).catch(() => undefined);
        }
        setSuccessInfo({
          message: `Created Google Meet room${space.meetingCode ? ` (${space.meetingCode})` : ''}.`,
          url: space.meetingUri,
        });
      } else if (pending.kind === 'chatPost') {
        if (!selectedChatSpace) {
          throw new Error('Select a Google Chat space.');
        }
        await sendChatMessage(accessToken, selectedChatSpace, emailBody.trim() || report.body);
        if (googleUser) {
          await logWorkspaceActivity(googleUser, {
            service: 'chat',
            action: 'Post Summary to Google Chat',
            resourceTitle: selectedChatSpace,
            status: 'success',
          }).catch(() => undefined);
        }
        setSuccessInfo({
          message: `Posted summary message to Google Chat.`,
        });
      }
      setPending(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Workspace action failed.');
      setPending(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const actionMeta: Record<
    GoogleActionKey,
    { label: string; icon: React.ComponentType<{ className?: string }>; onClick: () => void; disabled?: boolean }
  > = {
    driveImport: {
      label: 'Import Drive / Sheet',
      icon: FolderOpen,
      onClick: handleDriveImport,
    },
    sheetsExport: {
      label: 'Export Sheets',
      icon: FileSpreadsheet,
      onClick: () => requestMutatingAction('sheetsExport'),
      disabled: !tableToExport,
    },
    docsReport: {
      label: 'Publish Doc',
      icon: FileText,
      onClick: () => requestMutatingAction('docsReport'),
    },
    slidesDeck: {
      label: 'Create Slides',
      icon: Presentation,
      onClick: () => requestMutatingAction('slidesDeck'),
    },
    gmailSend: {
      label: 'Email via Gmail',
      icon: Mail,
      onClick: () => requestMutatingAction('gmailSend'),
    },
    calendarEvent: {
      label: 'Schedule Review',
      icon: Calendar,
      onClick: () => requestMutatingAction('calendarEvent'),
    },
    tasksCreate: {
      label: 'Create Task',
      icon: CheckSquare,
      onClick: () => requestMutatingAction('tasksCreate'),
    },
    meetSpace: {
      label: 'Start Meet',
      icon: Video,
      onClick: () => requestMutatingAction('meetSpace'),
    },
    chatPost: {
      label: 'Post to Chat',
      icon: MessageSquare,
      onClick: () => requestMutatingAction('chatPost'),
    },
    firestoreSync: {
      label: 'Cloud Sync',
      icon: Cloud,
      onClick: handleFirestoreSync,
    },
  };

  return (
    <>
      <div
        className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${
          compact ? 'px-4 py-3' : 'p-4'
        } space-y-2.5`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">{title}</span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              {isConnected ? (
                <span className="text-emerald-700 dark:text-emerald-400 font-medium truncate">
                  Connected as {googleUser?.email || googleUser?.displayName}
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  Sign in with Google to enable live Workspace & Cloud actions
                </span>
              )}
            </div>
            {subtitle && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!isConnected ? (
              <>
                <GoogleSignInButton
                  user={googleUser}
                  hasWorkspaceToken={Boolean(accessToken)}
                  onSignIn={onGoogleSignIn}
                  loading={Boolean(authLoading)}
                  compact
                />
                <button
                  type="button"
                  onClick={onOpenWorkspaceHub}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Open Google Hub
                </button>
              </>
            ) : (
              <>
                {actions.map((key) => {
                  const meta = actionMeta[key];
                  const Icon = meta.icon;
                  const isLoading = busyAction === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={meta.onClick}
                      disabled={meta.disabled || Boolean(busyAction)}
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                    >
                      {isLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                      ) : (
                        <Icon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      )}
                      {meta.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={onOpenWorkspaceHub}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                >
                  All 13 APIs
                </button>
              </>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-400">
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="break-words">{errorMsg}</span>
            </div>
            <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {successInfo && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-400">
            <div className="flex items-center gap-1.5 min-w-0">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="break-words">{successInfo.message}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {successInfo.url && (
                <a
                  href={successInfo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Open in Google
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <button type="button" onClick={() => setSuccessInfo(null)}>
                <X className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mandatory User Confirmation Dialog for all Mutating Google Workspace API calls */}
      {pending && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={pending.title}
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {pending.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {pending.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !confirmBusy && setPending(null)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label="Close confirmation dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pending.requiresRecipient && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Recipient Email
                  </label>
                  <input
                    type="email"
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    placeholder="colleague@company.com"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                  {contacts.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-500">
                      <span>Contacts:</span>
                      {contacts.slice(0, 4).map((c) => (
                        <button
                          key={c.resourceName}
                          type="button"
                          onClick={() => c.email && setEmailTo(c.email)}
                          className="text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          {c.name || c.email}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Message Body
                  </label>
                  <textarea
                    rows={4}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {pending.requiresChatSpace && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Google Chat Space
                  </label>
                  <select
                    value={selectedChatSpace}
                    onChange={(e) => setSelectedChatSpace(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {chatSpaces.map((sp) => (
                      <option key={sp.name} value={sp.name}>
                        {sp.displayName || sp.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Message
                  </label>
                  <textarea
                    rows={4}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPending(null)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={executeConfirmedAction}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
              >
                {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {pending.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
