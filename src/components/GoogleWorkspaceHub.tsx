import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Cloud,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Inbox,
  ListChecks,
  Loader2,
  Mail,
  MessageSquare,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  StickyNote,
  Trash2,
  Upload,
  Users,
  Video,
  ClipboardList,
  AlertCircle,
  Check,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import Papa from 'papaparse';
import type {
  ActiveSection,
  BusinessIntegration,
  SavedDashboardConfig,
  UserBusinessProfile,
  UserTable,
} from '../types/data';
import { FIREBASE_PROJECT_ID } from '../lib/firebase';
import {
  loadCloudWorkspaceSummary,
  logWorkspaceActivity,
  syncWorkspaceToFirestore,
  type CloudSyncSummary,
} from '../lib/firestoreSync';
import {
  convertContactsToUserTable,
  createCalendarEvent,
  createDriveFolder,
  createGoogleContact,
  createGoogleDocReport,
  createGoogleSlideDeck,
  createGoogleTask,
  createMeetSpace,
  deleteCalendarEvent,
  downloadDriveFileText,
  exportTableToGoogleSheet,
  getGoogleDocContent,
  getGoogleFormDetails,
  getSpreadsheetMetadata,
  importFormResponsesAsUserTable,
  importSheetAsUserTable,
  listCalendarEvents,
  listChatMessages,
  listChatSpaces,
  listDriveFiles,
  listGmailMessages,
  listGoogleContacts,
  listKeepNotes,
  listMeetConferenceRecords,
  listTaskLists,
  listTasksInList,
  openGooglePicker,
  sendChatMessage,
  sendGmailMessage,
  toggleGoogleTaskStatus,
  trashDriveFile,
  WorkspaceApiError,
  type CalendarEventItem,
  type ChatMessageItem,
  type ChatSpaceItem,
  type DriveFileItem,
  type GmailMessageSummary,
  type GoogleContactItem,
  type GoogleFormSummary,
  type GoogleTaskItem,
  type GoogleTaskListItem,
  type KeepNoteItem,
  type MeetConferenceRecord,
  type MeetSpaceResult,
  type PickedDriveFile,
  type SheetTabMeta,
} from '../lib/googleWorkspaceApi';
import { generateId, inferColumnSchemas } from '../lib/analytics';
import { GoogleSignInButton } from './GoogleSignInButton';

type WorkspaceServiceTab =
  | 'sheets'
  | 'drive'
  | 'gmail'
  | 'calendar'
  | 'docs'
  | 'slides'
  | 'tasks'
  | 'chat'
  | 'forms'
  | 'meet'
  | 'contacts'
  | 'keep'
  | 'firebase';

interface ConfirmActionState {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

interface GoogleWorkspaceHubProps {
  googleUser: User | null;
  accessToken: string | null;
  authLoading: boolean;
  authError: string | null;
  activeTable: UserTable | null;
  tables: UserTable[];
  savedDashboards: SavedDashboardConfig[];
  integrations: BusinessIntegration[];
  activeProfile: UserBusinessProfile | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onImportTable: (table: UserTable) => void;
  onNavigate: (section: ActiveSection) => void;
}

const SERVICE_TABS: Array<{
  id: WorkspaceServiceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'sheets', label: 'Sheets', icon: FileSpreadsheet },
  { id: 'drive', label: 'Drive & Picker', icon: HardDrive },
  { id: 'gmail', label: 'Gmail', icon: Mail },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'docs', label: 'Docs', icon: FileText },
  { id: 'slides', label: 'Slides', icon: Presentation },
  { id: 'tasks', label: 'Tasks', icon: ListChecks },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'forms', label: 'Forms', icon: ClipboardList },
  { id: 'meet', label: 'Meet', icon: Video },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'keep', label: 'Keep', icon: StickyNote },
  { id: 'firebase', label: 'Firebase Sync', icon: Cloud },
];

export const GoogleWorkspaceHub: React.FC<GoogleWorkspaceHubProps> = ({
  googleUser,
  accessToken,
  authLoading,
  authError,
  activeTable,
  tables,
  savedDashboards,
  integrations,
  activeProfile,
  onGoogleSignIn,
  onGoogleSignOut,
  onImportTable,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<WorkspaceServiceTab>('sheets');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmActionState | null>(null);
  const [confirmExecuting, setConfirmExecuting] = useState(false);

  // Sheets state
  const [sheetFiles, setSheetFiles] = useState<DriveFileItem[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState('');
  const [selectedSheetTitle, setSelectedSheetTitle] = useState('');
  const [sheetTabs, setSheetTabs] = useState<SheetTabMeta[]>([]);
  const [lastExportedSheetUrl, setLastExportedSheetUrl] = useState<string | null>(null);

  // Drive & Picker state
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveQuery, setDriveQuery] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [lastPickedFile, setLastPickedFile] = useState<PickedDriveFile | null>(null);

  // Gmail state
  const [gmailQuery, setGmailQuery] = useState('');
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');

  // Calendar state
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [eventTitle, setEventTitle] = useState('');
  const [eventStart, setEventStart] = useState(() => {
    const d = new Date(Date.now() + 3600 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [eventDurationMin, setEventDurationMin] = useState(30);
  const [eventDescription, setEventDescription] = useState('');

  // Docs state
  const [docFiles, setDocFiles] = useState<DriveFileItem[]>([]);
  const [activeDocContent, setActiveDocContent] = useState<{ title: string; text: string } | null>(null);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocBody, setNewDocBody] = useState('');

  // Slides state
  const [slideFiles, setSlideFiles] = useState<DriveFileItem[]>([]);
  const [newSlideTitle, setNewSlideTitle] = useState('');
  const [newSlideSubtitle, setNewSlideSubtitle] = useState('');

  // Tasks state
  const [taskLists, setTaskLists] = useState<GoogleTaskListItem[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState('');
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskNotes, setNewTaskNotes] = useState('');

  // Chat state
  const [chatSpaces, setChatSpaces] = useState<ChatSpaceItem[]>([]);
  const [selectedSpaceName, setSelectedSpaceName] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [newChatText, setNewChatText] = useState('');
  const [chatSetupRequired, setChatSetupRequired] = useState(false);

  // Forms state
  const [formFiles, setFormFiles] = useState<DriveFileItem[]>([]);
  const [selectedForm, setSelectedForm] = useState<GoogleFormSummary | null>(null);

  // Meet state
  const [meetRecords, setMeetRecords] = useState<MeetConferenceRecord[]>([]);
  const [createdMeetSpace, setCreatedMeetSpace] = useState<MeetSpaceResult | null>(null);

  // Contacts state
  const [contacts, setContacts] = useState<GoogleContactItem[]>([]);
  const [contactGivenName, setContactGivenName] = useState('');
  const [contactFamilyName, setContactFamilyName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactOrg, setContactOrg] = useState('');

  // Keep state
  const [keepNotes, setKeepNotes] = useState<KeepNoteItem[]>([]);

  // Firebase Cloud Sync state
  const [cloudSummary, setCloudSummary] = useState<CloudSyncSummary | null>(null);

  const chatConsoleUrl = `https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=${FIREBASE_PROJECT_ID}`;

  const recordLog = useCallback(
    async (service: string, action: string, resourceTitle: string, status: 'success' | 'error') => {
      if (!googleUser) return;
      try {
        await logWorkspaceActivity(googleUser, { service, action, resourceTitle, status });
      } catch {
        // Non-blocking audit log write
      }
    },
    [googleUser]
  );

  const runAction = useCallback(
    async (fn: () => Promise<void>) => {
      setBusy(true);
      setErrorMsg(null);
      setNoticeMsg(null);
      try {
        await fn();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (err instanceof WorkspaceApiError && err.service === 'Google Chat' && (err.status === 404 || err.status === 403)) {
          setChatSetupRequired(true);
        }
        setErrorMsg(msg);
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const executeConfirmedAction = async () => {
    if (!confirmState) return;
    setConfirmExecuting(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (err instanceof WorkspaceApiError && err.service === 'Google Chat' && (err.status === 404 || err.status === 403)) {
        setChatSetupRequired(true);
      }
      setErrorMsg(msg);
      setConfirmState(null);
    } finally {
      setConfirmExecuting(false);
    }
  };

  // Load cloud summary once user signs in
  useEffect(() => {
    if (!googleUser) {
      setCloudSummary(null);
      return;
    }
    let mounted = true;
    loadCloudWorkspaceSummary(googleUser)
      .then((summary) => {
        if (mounted) setCloudSummary(summary);
      })
      .catch(() => {
        // User account doc may not be created yet until first sync
      });
    return () => {
      mounted = false;
    };
  }, [googleUser]);

  // Pre-fill report drafts when active table changes
  useEffect(() => {
    if (!activeTable) return;
    if (!newDocTitle) setNewDocTitle(`${activeTable.name} — Executive Data Report`);
    if (!newDocBody) {
      setNewDocBody(
        `Dataset: ${activeTable.name}\nRows: ${activeTable.rows.length}\nColumns: ${activeTable.columns
          .map((c) => `${c.name} (${c.type})`)
          .join(', ')}\n\nPrepared in DataForge Studio.`
      );
    }
    if (!newSlideTitle) setNewSlideTitle(`${activeTable.name} — Analytics Deck`);
    if (!newSlideSubtitle) {
      setNewSlideSubtitle(
        `${activeTable.rows.length} rows · ${activeTable.columns.length} columns · Generated from DataForge Studio`
      );
    }
    if (!emailSubject) setEmailSubject(`DataForge Report: ${activeTable.name}`);
    if (!emailBody) {
      setEmailBody(
        `Summary for ${activeTable.name}:\n- Rows: ${activeTable.rows.length}\n- Columns: ${activeTable.columns
          .map((c) => c.name)
          .join(', ')}`
      );
    }
  }, [activeTable, emailBody, emailSubject, newDocBody, newDocTitle, newSlideSubtitle, newSlideTitle]);

  // --- Service Loaders ---
  const handleLoadSheets = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const files = await listDriveFiles(accessToken, {
        mimeType: 'application/vnd.google-apps.spreadsheet',
        pageSize: 20,
      });
      setSheetFiles(files);
      setNoticeMsg(`Loaded ${files.length} Google Spreadsheet(s).`);
    });
  };

  const handleInspectSheet = (file: DriveFileItem) => {
    if (!accessToken) return;
    void runAction(async () => {
      const meta = await getSpreadsheetMetadata(accessToken, file.id);
      setSelectedSheetId(meta.spreadsheetId);
      setSelectedSheetTitle(meta.title);
      setSheetTabs(meta.sheets);
    });
  };

  const handleImportSheetTab = (tabTitle: string) => {
    if (!accessToken || !selectedSheetId) return;
    void runAction(async () => {
      const table = await importSheetAsUserTable(
        accessToken,
        selectedSheetId,
        selectedSheetTitle,
        tabTitle
      );
      onImportTable(table);
      await recordLog('sheets', 'Import Sheet to DataForge', `${selectedSheetTitle} / ${tabTitle}`, 'success');
      setNoticeMsg(`Imported "${table.name}" (${table.rows.length} rows, ${table.columns.length} columns) into DataForge.`);
    });
  };

  const requestExportActiveTableToSheet = () => {
    if (!accessToken || !activeTable) return;
    setConfirmState({
      title: 'Export Dataset to New Google Sheet?',
      description: `This will create a new Google Spreadsheet in your Google Drive named "${activeTable.name} (DataForge Export)" and write ${activeTable.rows.length} row(s) across ${activeTable.columns.length} column(s).`,
      confirmLabel: 'Create Google Sheet',
      onConfirm: async () => {
        const res = await exportTableToGoogleSheet(accessToken, activeTable);
        setLastExportedSheetUrl(res.spreadsheetUrl);
        await recordLog('sheets', 'Export Table to Google Sheet', res.title, 'success');
        setNoticeMsg(`Exported "${activeTable.name}" to Google Sheets.`);
      },
    });
  };

  const handleLoadDrive = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const files = await listDriveFiles(accessToken, { search: driveQuery, pageSize: 25 });
      setDriveFiles(files);
      setNoticeMsg(`Found ${files.length} file(s) in Google Drive.`);
    });
  };

  const handleOpenPicker = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const picked = await openGooglePicker(accessToken);
      if (!picked) return;
      setLastPickedFile(picked);
      await recordLog('picker', 'Picked File from Google Drive', picked.name, 'success');
      setNoticeMsg(`Picked "${picked.name}" (${picked.mimeType}) via Google Picker.`);
      if (picked.mimeType === 'application/vnd.google-apps.spreadsheet') {
        const meta = await getSpreadsheetMetadata(accessToken, picked.id);
        setSelectedSheetId(meta.spreadsheetId);
        setSelectedSheetTitle(meta.title);
        setSheetTabs(meta.sheets);
        setActiveTab('sheets');
      }
    });
  };

  const handleImportDriveCsvOrJson = (file: DriveFileItem | PickedDriveFile) => {
    if (!accessToken) return;
    void runAction(async () => {
      const rawText = await downloadDriveFileText(accessToken, file.id);
      let rawRows: Record<string, unknown>[] = [];
      let source: 'csv' | 'json' = 'csv';
      if (file.name.toLowerCase().endsWith('.json') || file.mimeType.includes('json')) {
        source = 'json';
        const parsed = JSON.parse(rawText);
        rawRows = Array.isArray(parsed) ? parsed : [parsed];
      } else {
        const parsed = Papa.parse<Record<string, unknown>>(rawText, {
          header: true,
          skipEmptyLines: true,
        });
        rawRows = parsed.data;
      }
      if (rawRows.length === 0) {
        throw new Error(`No structured rows found in "${file.name}".`);
      }
      const inferred = inferColumnSchemas(rawRows);
      const now = new Date().toISOString();
      const table: UserTable = {
        id: generateId('tbl'),
        name: file.name.replace(/\.(csv|json)$/i, ''),
        description: `Imported live from Google Drive (${file.id})`,
        source,
        columns: inferred.columns,
        rows: inferred.rows,
        createdAt: now,
        updatedAt: now,
      };
      onImportTable(table);
      await recordLog('drive', 'Import Drive File', file.name, 'success');
      setNoticeMsg(`Imported "${table.name}" (${table.rows.length} rows) from Google Drive.`);
    });
  };

  const requestCreateDriveFolder = () => {
    if (!accessToken || !newFolderName.trim()) return;
    const folderTitle = newFolderName.trim();
    setConfirmState({
      title: 'Create Google Drive Folder?',
      description: `Create a new folder named "${folderTitle}" in the root of your Google Drive.`,
      confirmLabel: 'Create Folder',
      onConfirm: async () => {
        const created = await createDriveFolder(accessToken, folderTitle);
        setDriveFiles((prev) => [created, ...prev]);
        setNewFolderName('');
        await recordLog('drive', 'Create Drive Folder', created.name, 'success');
        setNoticeMsg(`Created Google Drive folder "${created.name}".`);
      },
    });
  };

  const requestTrashDriveFile = (file: DriveFileItem) => {
    if (!accessToken) return;
    setConfirmState({
      title: 'Move File to Google Drive Trash?',
      description: `Are you sure you want to move "${file.name}" to your Google Drive trash?`,
      confirmLabel: 'Move to Trash',
      destructive: true,
      onConfirm: async () => {
        await trashDriveFile(accessToken, file.id);
        setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
        await recordLog('drive', 'Trash Drive File', file.name, 'success');
        setNoticeMsg(`Moved "${file.name}" to Google Drive trash.`);
      },
    });
  };

  const handleLoadGmail = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const msgs = await listGmailMessages(accessToken, gmailQuery, 12);
      setGmailMessages(msgs);
      setNoticeMsg(`Loaded ${msgs.length} Gmail message(s).`);
    });
  };

  const requestSendGmail = () => {
    if (!accessToken || !emailTo.trim() || !emailSubject.trim()) return;
    setConfirmState({
      title: 'Send Email via Gmail?',
      description: `Send an email from your connected Gmail account to "${emailTo.trim()}" with subject "${emailSubject.trim()}".`,
      confirmLabel: 'Send Email',
      onConfirm: async () => {
        await sendGmailMessage(accessToken, {
          to: emailTo,
          subject: emailSubject,
          body: emailBody,
        });
        await recordLog('gmail', 'Send Email', `${emailTo.trim()} — ${emailSubject.trim()}`, 'success');
        setNoticeMsg(`Email sent to ${emailTo.trim()} via Gmail.`);
      },
    });
  };

  const handleLoadCalendar = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const evs = await listCalendarEvents(accessToken, 15);
      setCalendarEvents(evs);
      setNoticeMsg(`Loaded ${evs.length} upcoming Google Calendar event(s).`);
    });
  };

  const requestCreateCalendarEvent = () => {
    if (!accessToken || !eventTitle.trim() || !eventStart) return;
    const startDate = new Date(eventStart);
    const endDate = new Date(startDate.getTime() + Math.max(15, eventDurationMin) * 60000);
    setConfirmState({
      title: 'Create Google Calendar Event?',
      description: `Schedule "${eventTitle.trim()}" on your primary Google Calendar starting ${startDate.toLocaleString()} (${eventDurationMin} min).`,
      confirmLabel: 'Create Event',
      onConfirm: async () => {
        const created = await createCalendarEvent(accessToken, {
          summary: eventTitle,
          description: eventDescription,
          startIso: startDate.toISOString(),
          endIso: endDate.toISOString(),
        });
        setCalendarEvents((prev) => [created, ...prev]);
        setEventTitle('');
        await recordLog('calendar', 'Create Event', created.summary, 'success');
        setNoticeMsg(`Scheduled "${created.summary}" on Google Calendar.`);
      },
    });
  };

  const requestDeleteCalendarEvent = (ev: CalendarEventItem) => {
    if (!accessToken) return;
    setConfirmState({
      title: 'Delete Google Calendar Event?',
      description: `Permanently delete "${ev.summary}" (${ev.start}) from your primary Google Calendar?`,
      confirmLabel: 'Delete Event',
      destructive: true,
      onConfirm: async () => {
        await deleteCalendarEvent(accessToken, ev.id);
        setCalendarEvents((prev) => prev.filter((x) => x.id !== ev.id));
        await recordLog('calendar', 'Delete Event', ev.summary, 'success');
        setNoticeMsg(`Deleted calendar event "${ev.summary}".`);
      },
    });
  };

  const handleLoadDocs = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const files = await listDriveFiles(accessToken, {
        mimeType: 'application/vnd.google-apps.document',
        pageSize: 15,
      });
      setDocFiles(files);
      setNoticeMsg(`Loaded ${files.length} Google Doc(s).`);
    });
  };

  const handleReadDoc = (file: DriveFileItem) => {
    if (!accessToken) return;
    void runAction(async () => {
      const docData = await getGoogleDocContent(accessToken, file.id);
      setActiveDocContent({ title: docData.title, text: docData.text });
    });
  };

  const requestCreateGoogleDoc = () => {
    if (!accessToken || !newDocTitle.trim()) return;
    setConfirmState({
      title: 'Create Google Doc Report?',
      description: `Create a new Google Doc titled "${newDocTitle.trim()}" in your Google Drive with the prepared report body.`,
      confirmLabel: 'Create Google Doc',
      onConfirm: async () => {
        const created = await createGoogleDocReport(accessToken, {
          title: newDocTitle,
          bodyText: newDocBody,
        });
        await recordLog('docs', 'Create Google Doc', created.title, 'success');
        setNoticeMsg(`Created Google Doc "${created.title}".`);
        handleLoadDocs();
      },
    });
  };

  const handleLoadSlides = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const files = await listDriveFiles(accessToken, {
        mimeType: 'application/vnd.google-apps.presentation',
        pageSize: 15,
      });
      setSlideFiles(files);
      setNoticeMsg(`Loaded ${files.length} Google Slides deck(s).`);
    });
  };

  const requestCreateSlideDeck = () => {
    if (!accessToken || !newSlideTitle.trim()) return;
    setConfirmState({
      title: 'Create Google Slides Presentation?',
      description: `Create a new Google Slides deck titled "${newSlideTitle.trim()}" in your Google Drive.`,
      confirmLabel: 'Create Presentation',
      onConfirm: async () => {
        const created = await createGoogleSlideDeck(accessToken, {
          title: newSlideTitle,
          subtitle: newSlideSubtitle,
        });
        await recordLog('slides', 'Create Presentation', created.title, 'success');
        setNoticeMsg(`Created Google Slides deck "${created.title}".`);
        handleLoadSlides();
      },
    });
  };

  const handleLoadTasks = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const lists = await listTaskLists(accessToken);
      setTaskLists(lists);
      const targetId = selectedTaskListId || lists[0]?.id || '';
      if (targetId) {
        setSelectedTaskListId(targetId);
        const items = await listTasksInList(accessToken, targetId);
        setTasks(items);
        setNoticeMsg(`Loaded ${items.length} task(s).`);
      }
    });
  };

  const requestCreateTask = () => {
    if (!accessToken || !selectedTaskListId || !newTaskTitle.trim()) return;
    setConfirmState({
      title: 'Add Task to Google Tasks?',
      description: `Create a new task "${newTaskTitle.trim()}" in your selected Google Tasks list.`,
      confirmLabel: 'Create Task',
      onConfirm: async () => {
        const created = await createGoogleTask(accessToken, selectedTaskListId, {
          title: newTaskTitle,
          notes: newTaskNotes,
        });
        setTasks((prev) => [created, ...prev]);
        setNewTaskTitle('');
        setNewTaskNotes('');
        await recordLog('tasks', 'Create Task', created.title, 'success');
        setNoticeMsg(`Created Google Task "${created.title}".`);
      },
    });
  };

  const requestToggleTask = (task: GoogleTaskItem) => {
    if (!accessToken || !selectedTaskListId) return;
    const targetAction = task.status === 'completed' ? 'reopen' : 'mark complete';
    setConfirmState({
      title: 'Update Google Task Status?',
      description: `Are you sure you want to ${targetAction} the task "${task.title}"?`,
      confirmLabel: 'Update Task',
      onConfirm: async () => {
        const updated = await toggleGoogleTaskStatus(accessToken, selectedTaskListId, task);
        setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        await recordLog('tasks', 'Update Task', updated.title, 'success');
        setNoticeMsg(`Updated task "${updated.title}".`);
      },
    });
  };

  const handleLoadChatSpaces = () => {
    if (!accessToken) return;
    setChatSetupRequired(false);
    void runAction(async () => {
      const spaces = await listChatSpaces(accessToken);
      setChatSpaces(spaces);
      if (spaces[0]?.name) {
        setSelectedSpaceName(spaces[0].name);
        const msgs = await listChatMessages(accessToken, spaces[0].name);
        setChatMessages(msgs);
      }
      setNoticeMsg(`Loaded ${spaces.length} Google Chat space(s).`);
    });
  };

  const requestSendChatMessage = () => {
    if (!accessToken || !selectedSpaceName || !newChatText.trim()) return;
    setConfirmState({
      title: 'Post Message to Google Chat?',
      description: `Send "${newChatText.trim().slice(0, 120)}" to Google Chat space ${selectedSpaceName}.`,
      confirmLabel: 'Post Message',
      onConfirm: async () => {
        const sent = await sendChatMessage(accessToken, selectedSpaceName, newChatText);
        setChatMessages((prev) => [sent, ...prev]);
        setNewChatText('');
        await recordLog('chat', 'Send Chat Message', selectedSpaceName, 'success');
        setNoticeMsg('Posted message to Google Chat.');
      },
    });
  };

  const handleLoadForms = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const files = await listDriveFiles(accessToken, {
        mimeType: 'application/vnd.google-apps.form',
        pageSize: 15,
      });
      setFormFiles(files);
      setNoticeMsg(`Loaded ${files.length} Google Form(s).`);
    });
  };

  const handleInspectForm = (file: DriveFileItem) => {
    if (!accessToken) return;
    void runAction(async () => {
      const details = await getGoogleFormDetails(accessToken, file.id);
      setSelectedForm(details);
    });
  };

  const handleImportFormResponses = () => {
    if (!accessToken || !selectedForm) return;
    void runAction(async () => {
      const table = await importFormResponsesAsUserTable(accessToken, selectedForm);
      onImportTable(table);
      await recordLog('forms', 'Import Form Responses', selectedForm.title, 'success');
      setNoticeMsg(`Imported ${table.rows.length} form response(s) from "${selectedForm.title}" into DataForge.`);
    });
  };

  const handleLoadMeetRecords = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const recs = await listMeetConferenceRecords(accessToken);
      setMeetRecords(recs);
      setNoticeMsg(`Loaded ${recs.length} Google Meet conference record(s).`);
    });
  };

  const requestCreateMeetSpace = () => {
    if (!accessToken) return;
    setConfirmState({
      title: 'Create Instant Google Meet Space?',
      description: 'Create a new Google Meet conference space under your connected Google account.',
      confirmLabel: 'Create Meet Link',
      onConfirm: async () => {
        const space = await createMeetSpace(accessToken);
        setCreatedMeetSpace(space);
        await recordLog('meet', 'Create Meet Space', space.meetingCode || space.meetingUri, 'success');
        setNoticeMsg(`Created Google Meet space: ${space.meetingUri}`);
      },
    });
  };

  const handleLoadContacts = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const list = await listGoogleContacts(accessToken, 40);
      setContacts(list);
      setNoticeMsg(`Loaded ${list.length} Google Contact(s).`);
    });
  };

  const handleImportContactsAsTable = () => {
    if (contacts.length === 0) return;
    const table = convertContactsToUserTable(contacts);
    onImportTable(table);
    void recordLog('contacts', 'Import Contacts as CRM Table', table.name, 'success');
    setNoticeMsg(`Imported ${contacts.length} contact(s) as "${table.name}".`);
  };

  const requestCreateContact = () => {
    if (!accessToken || !contactGivenName.trim()) return;
    setConfirmState({
      title: 'Create Google Contact?',
      description: `Add "${contactGivenName.trim()} ${contactFamilyName.trim()}" (${contactEmail.trim() || 'no email'}) to your Google Contacts.`,
      confirmLabel: 'Create Contact',
      onConfirm: async () => {
        const created = await createGoogleContact(accessToken, {
          givenName: contactGivenName,
          familyName: contactFamilyName,
          email: contactEmail,
          phone: contactPhone,
          organization: contactOrg,
        });
        setContacts((prev) => [created, ...prev]);
        setContactGivenName('');
        setContactFamilyName('');
        setContactEmail('');
        setContactPhone('');
        setContactOrg('');
        await recordLog('contacts', 'Create Contact', created.name, 'success');
        setNoticeMsg(`Added "${created.name}" to Google Contacts.`);
      },
    });
  };

  const handleLoadKeepNotes = () => {
    if (!accessToken) return;
    void runAction(async () => {
      const notes = await listKeepNotes(accessToken);
      setKeepNotes(notes);
      setNoticeMsg(`Loaded ${notes.length} Google Keep note(s).`);
    });
  };

  const handleSyncToFirestore = () => {
    if (!googleUser) return;
    void runAction(async () => {
      const res = await syncWorkspaceToFirestore(googleUser, {
        activeProfile,
        tables,
        dashboards: savedDashboards,
        integrations,
      });
      const summary = await loadCloudWorkspaceSummary(googleUser);
      setCloudSummary(summary);
      setNoticeMsg(
        `Synced ${res.syncedTables} table schema(s), ${res.syncedDashboards} dashboard(s), and ${res.syncedIntegrations} integration(s) to Firebase Firestore.`
      );
    });
  };

  const isAuthenticatedWithWorkspace = Boolean(googleUser && accessToken);

  return (
    <div className="space-y-6">
      {/* Header & Auth Control */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Google Workspace & Firebase Cloud Hub
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Connect Google Sheets, Drive, Picker, Gmail, Calendar, Docs, Slides, Tasks, Chat, Forms, Meet, Contacts, Keep, and Firebase Firestore cloud sync.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          {isAuthenticatedWithWorkspace && (
            <button
              type="button"
              onClick={handleOpenPicker}
              disabled={busy}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Google Picker
            </button>
          )}
          {googleUser && (
            <button
              type="button"
              onClick={handleSyncToFirestore}
              disabled={busy}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Cloud className="w-3.5 h-3.5" />
              Sync to Firestore
            </button>
          )}
          <GoogleSignInButton
            user={googleUser}
            hasWorkspaceToken={Boolean(accessToken)}
            loading={authLoading}
            onSignIn={() => void onGoogleSignIn()}
            onSignOut={() => void onGoogleSignOut()}
          />
        </div>
      </div>

      {/* Feedback Banners */}
      {(authError || errorMsg) && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            <span className="break-words">{authError || errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-500 hover:text-rose-700 shrink-0"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {noticeMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-200 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate">{noticeMsg}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeTable && (
              <button
                type="button"
                onClick={() => onNavigate('analysis')}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-300 underline whitespace-nowrap"
              >
                Open in Dashboards
              </button>
            )}
            <button
              type="button"
              onClick={() => setNoticeMsg(null)}
              className="text-emerald-600 hover:text-emerald-800"
              aria-label="Dismiss notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Service Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800">
        {SERVICE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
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

      {/* Sign-in Gate when Workspace token is missing */}
      {!isAuthenticatedWithWorkspace && activeTab !== 'firebase' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 flex items-center justify-center mx-auto">
            <Cloud className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Sign in with Google to Connect Workspace APIs
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Authenticate with your Google account to import Sheets, browse Drive via Picker, send Gmail reports, manage Calendar, Docs, Slides, Tasks, Chat, Forms, Meet, and Contacts, and sync your workspace to Firebase Firestore. Tokens are kept strictly in memory.
            </p>
          </div>
          <div className="flex justify-center pt-1">
            <GoogleSignInButton
              user={googleUser}
              hasWorkspaceToken={Boolean(accessToken)}
              loading={authLoading}
              onSignIn={() => void onGoogleSignIn()}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. GOOGLE SHEETS */}
          {activeTab === 'sheets' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Google Sheets Explorer
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Browse your spreadsheets and import any sheet tab directly into DataForge tables.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleLoadSheets}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Load Sheets
                  </button>
                </div>

                {sheetFiles.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    Click &ldquo;Load Sheets&rdquo; or use &ldquo;Google Picker&rdquo; to select a Google Spreadsheet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {sheetFiles.map((file) => (
                      <div key={file.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {file.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {file.modifiedTime ? new Date(file.modifiedTime).toLocaleDateString() : file.id}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleInspectSheet(file)}
                          className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                        >
                          Inspect Tabs
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {sheetTabs.length > 0 && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Tabs in &ldquo;{selectedSheetTitle}&rdquo;
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {sheetTabs.map((tab) => (
                        <button
                          key={tab.sheetId}
                          type="button"
                          onClick={() => handleImportSheetTab(tab.title)}
                          disabled={busy}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          Import &ldquo;{tab.title}&rdquo;
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Export Active Dataset to Google Sheets
                </h2>
                {activeTable ? (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {activeTable.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {activeTable.rows.length} rows · {activeTable.columns.length} columns
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={requestExportActiveTableToSheet}
                      disabled={busy}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      Export to New Google Sheet
                    </button>
                    {lastExportedSheetUrl && (
                      <a
                        href={lastExportedSheetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Open exported Google Sheet <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Import or create a dataset table first to export it to Google Sheets.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* 2. GOOGLE DRIVE & PICKER */}
          {activeTab === 'drive' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Google Drive & Google Picker
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Search files, launch the native Google Picker widget, import CSV/JSON datasets, or organize folders.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenPicker}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-blue-600" />
                    Launch Google Picker
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadDrive}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Search Drive
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={driveQuery}
                  onChange={(e) => setDriveQuery(e.target.value)}
                  placeholder="Search Drive file name..."
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="New folder name..."
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={requestCreateDriveFolder}
                    disabled={busy || !newFolderName.trim()}
                    className="inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    Create Folder
                  </button>
                </div>
              </div>

              {lastPickedFile && (
                <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-3 flex items-center justify-between gap-3">
                  <div className="text-xs min-w-0">
                    <span className="font-semibold text-blue-900 dark:text-blue-200">
                      Picked via Google Picker:
                    </span>{' '}
                    <span className="text-blue-800 dark:text-blue-300">{lastPickedFile.name}</span>
                  </div>
                  {(lastPickedFile.name.toLowerCase().endsWith('.csv') ||
                    lastPickedFile.name.toLowerCase().endsWith('.json')) && (
                    <button
                      type="button"
                      onClick={() => handleImportDriveCsvOrJson(lastPickedFile)}
                      className="px-2.5 py-1 rounded bg-blue-600 text-white text-xs font-medium whitespace-nowrap"
                    >
                      Import as Table
                    </button>
                  )}
                </div>
              )}

              {driveFiles.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {driveFiles.map((file) => {
                    const isCsvOrJson =
                      file.name.toLowerCase().endsWith('.csv') ||
                      file.name.toLowerCase().endsWith('.json') ||
                      file.mimeType === 'text/csv' ||
                      file.mimeType === 'application/json';
                    return (
                      <div key={file.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {file.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {file.mimeType}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {isCsvOrJson && (
                            <button
                              type="button"
                              onClick={() => handleImportDriveCsvOrJson(file)}
                              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                            >
                              Import
                            </button>
                          )}
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                              title="Open in Drive"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => requestTrashDriveFile(file)}
                            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600"
                            title="Move to trash"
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
          )}

          {/* 3. GMAIL */}
          {activeTab === 'gmail' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Inbox className="w-4 h-4 text-blue-600" />
                    Gmail Inbox
                  </h2>
                  <button
                    type="button"
                    onClick={handleLoadGmail}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Load Messages
                  </button>
                </div>
                <input
                  type="text"
                  value={gmailQuery}
                  onChange={(e) => setGmailQuery(e.target.value)}
                  placeholder="Gmail search query (e.g. from:team is:unread)..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-[420px] overflow-y-auto">
                  {gmailMessages.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 p-6 text-center">
                      Click &ldquo;Load Messages&rdquo; to fetch your recent Gmail threads.
                    </p>
                  ) : (
                    gmailMessages.map((msg) => (
                      <div key={msg.id} className="p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {msg.subject}
                          </p>
                          <span className="text-[11px] text-slate-400 shrink-0">{msg.date.slice(0, 16)}</span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{msg.from}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{msg.snippet}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Send Analytics Report via Gmail
                </h2>
                <input
                  type="email"
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  placeholder="Recipient email address"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  placeholder="Subject"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <textarea
                  rows={6}
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                  placeholder="Email message body..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={requestSendGmail}
                  disabled={busy || !emailTo.trim() || !emailSubject.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send Email (Requires Confirmation)
                </button>
              </div>
            </div>
          )}

          {/* 4. GOOGLE CALENDAR */}
          {activeTab === 'calendar' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Upcoming Google Calendar Events
                  </h2>
                  <button
                    type="button"
                    onClick={handleLoadCalendar}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Load Events
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {calendarEvents.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 p-6 text-center">
                      Click &ldquo;Load Events&rdquo; to view upcoming events on your primary calendar.
                    </p>
                  ) : (
                    calendarEvents.map((ev) => (
                      <div key={ev.id} className="p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {ev.summary}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {ev.start ? new Date(ev.start).toLocaleString() : 'All day'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => requestDeleteCalendarEvent(ev)}
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 shrink-0"
                          title="Delete event"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Schedule Review Event
                </h2>
                <input
                  type="text"
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="Event title (e.g. Q3 Dashboard Review)"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="datetime-local"
                    value={eventStart}
                    onChange={(e) => setEventStart(e.target.value)}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="number"
                    min={15}
                    max={240}
                    value={eventDurationMin}
                    onChange={(e) => setEventDurationMin(Number(e.target.value))}
                    className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <textarea
                  rows={3}
                  value={eventDescription}
                  onChange={(e) => setEventDescription(e.target.value)}
                  placeholder="Agenda or notes..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={requestCreateCalendarEvent}
                  disabled={busy || !eventTitle.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Calendar Event
                </button>
              </div>
            </div>
          )}

          {/* 5. GOOGLE DOCS */}
          {activeTab === 'docs' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Google Docs Library
                  </h2>
                  <button
                    type="button"
                    onClick={handleLoadDocs}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Load Docs
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {docFiles.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 p-6 text-center">
                      Click &ldquo;Load Docs&rdquo; to browse your Google Docs.
                    </p>
                  ) : (
                    docFiles.map((f) => (
                      <div key={f.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {f.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleReadDoc(f)}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Read Text
                        </button>
                      </div>
                    ))
                  )}
                </div>
                {activeDocContent && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {activeDocContent.title}
                    </p>
                    <pre className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap max-h-56 overflow-y-auto font-sans">
                      {activeDocContent.text || '(Empty document)'}
                    </pre>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Generate New Google Doc Report
                </h2>
                <input
                  type="text"
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="Document title"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <textarea
                  rows={7}
                  value={newDocBody}
                  onChange={(e) => setNewDocBody(e.target.value)}
                  placeholder="Document body text..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={requestCreateGoogleDoc}
                  disabled={busy || !newDocTitle.trim()}
                  className="w-full h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
                >
                  Create Google Doc
                </button>
              </div>
            </div>
          )}

          {/* 6. GOOGLE SLIDES */}
          {activeTab === 'slides' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Google Slides Decks
                  </h2>
                  <button
                    type="button"
                    onClick={handleLoadSlides}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Load Presentations
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {slideFiles.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 p-6 text-center">
                      Click &ldquo;Load Presentations&rdquo; to list your Google Slides decks.
                    </p>
                  ) : (
                    slideFiles.map((f) => (
                      <div key={f.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {f.name}
                        </span>
                        {f.webViewLink && (
                          <a
                            href={f.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                          >
                            Open <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Create Analytics Slide Deck
                </h2>
                <input
                  type="text"
                  value={newSlideTitle}
                  onChange={(e) => setNewSlideTitle(e.target.value)}
                  placeholder="Presentation title"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <textarea
                  rows={4}
                  value={newSlideSubtitle}
                  onChange={(e) => setNewSlideSubtitle(e.target.value)}
                  placeholder="Title slide subtitle..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={requestCreateSlideDeck}
                  disabled={busy || !newSlideTitle.trim()}
                  className="w-full h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
                >
                  Create Google Slides Deck
                </button>
              </div>
            </div>
          )}

          {/* 7. GOOGLE TASKS */}
          {activeTab === 'tasks' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Google Tasks
                  </h2>
                  <button
                    type="button"
                    onClick={handleLoadTasks}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Load Tasks
                  </button>
                </div>
                {taskLists.length > 0 && (
                  <select
                    value={selectedTaskListId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedTaskListId(nextId);
                      if (accessToken && nextId) {
                        void runAction(async () => {
                          setTasks(await listTasksInList(accessToken, nextId));
                        });
                      }
                    }}
                    className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {taskLists.map((tl) => (
                      <option key={tl.id} value={tl.id}>
                        {tl.title}
                      </option>
                    ))}
                  </select>
                )}
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {tasks.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 p-6 text-center">
                      Click &ldquo;Load Tasks&rdquo; to view your Google Tasks lists.
                    </p>
                  ) : (
                    tasks.map((t) => (
                      <div key={t.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-medium truncate ${
                              t.status === 'completed'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {t.title}
                          </p>
                          {t.notes && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{t.notes}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => requestToggleTask(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 shrink-0"
                        >
                          <Check className="w-3 h-3" />
                          {t.status === 'completed' ? 'Reopen' : 'Complete'}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Add New Google Task
                </h2>
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Task title"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <textarea
                  rows={4}
                  value={newTaskNotes}
                  onChange={(e) => setNewTaskNotes(e.target.value)}
                  placeholder="Notes (optional)..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={requestCreateTask}
                  disabled={busy || !selectedTaskListId || !newTaskTitle.trim()}
                  className="w-full h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
                >
                  Create Task
                </button>
              </div>
            </div>
          )}

          {/* 8. GOOGLE CHAT */}
          {activeTab === 'chat' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Google Chat Spaces & Messaging
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Requires a Google Workspace Business/Enterprise account and a configured Chat app in Google Cloud Console.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLoadChatSpaces}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Load Spaces
                </button>
              </div>

              {chatSetupRequired && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-2 text-xs text-amber-900 dark:text-amber-200">
                  <p className="font-semibold">Google Chat App Configuration Required</p>
                  <p>
                    Google Chat API requires a Business or Enterprise Google Workspace account and one-time Chat app setup (App name, Avatar URL, Description) in Google Cloud Console.
                  </p>
                  <a
                    href={chatConsoleUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium underline"
                  >
                    Open Google Chat API Configuration in Cloud Console <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {chatSpaces.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-4 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                    {chatSpaces.map((sp) => (
                      <button
                        key={sp.name}
                        type="button"
                        onClick={() => {
                          setSelectedSpaceName(sp.name);
                          if (accessToken) {
                            void runAction(async () => {
                              setChatMessages(await listChatMessages(accessToken, sp.name));
                            });
                          }
                        }}
                        className={`w-full text-left px-3 py-2.5 text-xs ${
                          selectedSpaceName === sp.name
                            ? 'bg-blue-50 dark:bg-blue-950/40 font-semibold text-blue-700 dark:text-blue-300'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {sp.displayName || sp.name}
                      </button>
                    ))}
                  </div>
                  <div className="md:col-span-8 space-y-3">
                    <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 max-h-60 overflow-y-auto space-y-2">
                      {chatMessages.length === 0 ? (
                        <p className="text-xs text-slate-500">No recent messages in this space.</p>
                      ) : (
                        chatMessages.map((m) => (
                          <div key={m.name} className="text-xs border-b border-slate-100 dark:border-slate-800 pb-2">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {m.sender?.displayName || 'Member'}:{' '}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">{m.text}</span>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newChatText}
                        onChange={(e) => setNewChatText(e.target.value)}
                        placeholder="Write message to post..."
                        className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                      <button
                        type="button"
                        onClick={requestSendChatMessage}
                        disabled={busy || !newChatText.trim()}
                        className="px-3.5 h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
                      >
                        Post
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 9. GOOGLE FORMS */}
          {activeTab === 'forms' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Google Forms Explorer
                  </h2>
                  <button
                    type="button"
                    onClick={handleLoadForms}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Load Forms
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {formFiles.length === 0 ? (
                    <p className="text-xs text-slate-500 p-6 text-center">
                      Click &ldquo;Load Forms&rdquo; to browse Google Forms and import responses for analytics.
                    </p>
                  ) : (
                    formFiles.map((f) => (
                      <div key={f.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {f.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleInspectForm(f)}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                        >
                          Inspect
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Form Schema & Response Import
                </h2>
                {selectedForm ? (
                  <div className="space-y-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {selectedForm.title}
                      </p>
                      <p className="text-xs text-slate-500">{selectedForm.questions.length} question(s)</p>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-5">
                      {selectedForm.questions.slice(0, 8).map((q) => (
                        <li key={q.questionId}>{q.title}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={handleImportFormResponses}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Import Responses as DataForge Table
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Select a Google Form on the left to inspect its questions and import responses into DataForge.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* 10. GOOGLE MEET */}
          {activeTab === 'meet' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Instant Google Meet Space
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Generate a live Google Meet conference link for stakeholder dashboard reviews.
                </p>
                <button
                  type="button"
                  onClick={requestCreateMeetSpace}
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                >
                  <Video className="w-4 h-4" />
                  Create New Meet Space
                </button>
                {createdMeetSpace && (
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 space-y-1.5">
                    <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                      Meeting Code: <span className="font-mono">{createdMeetSpace.meetingCode}</span>
                    </p>
                    <a
                      href={createdMeetSpace.meetingUri}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 underline break-all"
                    >
                      {createdMeetSpace.meetingUri} <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Recent Conference Records
                  </h2>
                  <button
                    type="button"
                    onClick={handleLoadMeetRecords}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Load Records
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {meetRecords.length === 0 ? (
                    <p className="text-xs text-slate-500 p-6 text-center">
                      Click &ldquo;Load Records&rdquo; to retrieve past Google Meet conference records.
                    </p>
                  ) : (
                    meetRecords.map((rec) => (
                      <div key={rec.name} className="px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
                        <span className="font-mono text-slate-800 dark:text-slate-200 truncate">{rec.name}</span>
                        <span className="text-slate-500 shrink-0">
                          {rec.startTime ? new Date(rec.startTime).toLocaleString() : '—'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 11. GOOGLE CONTACTS (PEOPLE API) */}
          {activeTab === 'contacts' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Google Contacts (People API)
                  </h2>
                  <div className="flex items-center gap-2">
                    {contacts.length > 0 && (
                      <button
                        type="button"
                        onClick={handleImportContactsAsTable}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Import as CRM Table
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleLoadContacts}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Load Contacts
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-96 overflow-y-auto">
                  {contacts.length === 0 ? (
                    <p className="text-xs text-slate-500 p-6 text-center">
                      Click &ldquo;Load Contacts&rdquo; to browse your Google Contacts and import them as a CRM dataset.
                    </p>
                  ) : (
                    contacts.map((c) => (
                      <div key={c.resourceName} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {c.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {[c.email, c.phone, c.organization].filter(Boolean).join(' · ') || 'No contact details'}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Add New Contact
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={contactGivenName}
                    onChange={(e) => setContactGivenName(e.target.value)}
                    placeholder="First name"
                    className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <input
                    type="text"
                    value={contactFamilyName}
                    onChange={(e) => setContactFamilyName(e.target.value)}
                    placeholder="Last name"
                    className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Phone number"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="text"
                  value={contactOrg}
                  onChange={(e) => setContactOrg(e.target.value)}
                  placeholder="Organization"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <button
                  type="button"
                  onClick={requestCreateContact}
                  disabled={busy || !contactGivenName.trim()}
                  className="w-full h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50"
                >
                  Create Google Contact
                </button>
              </div>
            </div>
          )}

          {/* 12. GOOGLE KEEP */}
          {activeTab === 'keep' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Google Keep (Enterprise API)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Google Keep API is restricted by Google to enterprise Workspace accounts using service accounts with domain-wide delegation.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLoadKeepNotes}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Query Enterprise Keep
                </button>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Enterprise Domain-Wide Delegation Notice
                </p>
                <p>
                  Consumer @gmail.com OAuth consent brands do not permit Google Keep scopes. If you are operating inside an enterprise Google Workspace domain with Keep API enabled for your organization, clicking &ldquo;Query Enterprise Keep&rdquo; will attempt to fetch notes from <code className="font-mono">keep.googleapis.com/v1/notes</code>.
                </p>
              </div>
              {keepNotes.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {keepNotes.map((n) => (
                    <div key={n.name} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {n.title || 'Untitled Note'}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {n.body?.text?.text || ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 13. FIREBASE FIRESTORE CLOUD SYNC */}
          {activeTab === 'firebase' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Cloud-Synced Tables</p>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {cloudSummary?.tablesCount ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Cloud-Synced Dashboards</p>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {cloudSummary?.dashboardsCount ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Cloud-Synced Connectors</p>
                  <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {cloudSummary?.integrationsCount ?? 0}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Firebase Firestore Cloud Backup & Activity Trail
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Your account data is isolated per verified Google UID in Firestore with owner-only security rules.
                    </p>
                  </div>
                  {googleUser ? (
                    <button
                      type="button"
                      onClick={handleSyncToFirestore}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cloud className="w-3.5 h-3.5" />}
                      Sync Local Workspace Now
                    </button>
                  ) : (
                    <GoogleSignInButton
                      user={googleUser}
                      hasWorkspaceToken={Boolean(accessToken)}
                      loading={authLoading}
                      onSignIn={() => void onGoogleSignIn()}
                    />
                  )}
                </div>

                {cloudSummary?.recentLogs && cloudSummary.recentLogs.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {cloudSummary.recentLogs.map((log) => (
                      <div key={log.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900 dark:text-slate-100 uppercase mr-2">
                            {log.service}
                          </span>
                          <span className="text-slate-700 dark:text-slate-300">{log.action}</span>
                          <span className="text-slate-500 dark:text-slate-400"> — {log.resourceTitle}</span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">
                          {new Date(log.createdAtIso).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sign in and sync or run a Google Workspace action to populate your Firestore cloud trail.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mandatory Explicit User Confirmation Modal for All Mutating/Destructive Workspace Operations */}
      {confirmState && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <ShieldAlert
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  confirmState.destructive ? 'text-rose-600' : 'text-blue-600'
                }`}
              />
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
                disabled={confirmExecuting}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                disabled={confirmExecuting}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-white disabled:opacity-60 ${
                  confirmState.destructive
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {confirmExecuting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
