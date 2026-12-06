import type { CellValue, DataRecord, UserTable } from '../types/data';
import { generateId, inferColumnSchemas } from './analytics';

export class WorkspaceApiError extends Error {
  status: number;
  service: string;

  constructor(service: string, status: number, message: string) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.service = service;
    this.status = status;
  }
}

async function googleFetch<T>(
  service: string,
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let message = `${service} request failed (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      const text = await res.text().catch(() => '');
      if (text) message = text.slice(0, 300);
    }
    throw new WorkspaceApiError(service, res.status, message);
  }

  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

// --- 1. GOOGLE DRIVE ---
export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

export async function listDriveFiles(
  accessToken: string,
  options?: { search?: string; mimeType?: string; pageSize?: number }
): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];
  if (options?.mimeType) {
    clauses.push(`mimeType = '${options.mimeType.replace(/'/g, "\\'")}'`);
  }
  if (options?.search && options.search.trim()) {
    const safe = options.search.trim().replace(/'/g, "\\'");
    clauses.push(`name contains '${safe}'`);
  }
  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(options?.pageSize ?? 20),
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc',
  });
  const data = await googleFetch<{ files?: DriveFileItem[] }>(
    'Google Drive',
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  return data.files || [];
}

export async function downloadDriveFileText(accessToken: string, fileId: string): Promise<string> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new WorkspaceApiError('Google Drive', res.status, `Failed to download file (${res.status})`);
  }
  return res.text();
}

export async function createDriveFolder(accessToken: string, name: string): Promise<DriveFileItem> {
  return googleFetch<DriveFileItem>(
    'Google Drive',
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,webViewLink',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<void> {
  await googleFetch(
    'Google Drive',
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ trashed: true }),
    }
  );
}

// --- 2. GOOGLE PICKER (Client-side JS widget, NO developer key) ---
export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  url?: string;
}

declare global {
  interface Window {
    gapi?: {
      load: (api: string, cb: () => void) => void;
    };
    google?: {
      picker?: {
        PickerBuilder: new () => {
          addView: (view: unknown) => unknown;
          setOAuthToken: (token: string) => unknown;
          setCallback: (cb: (data: Record<string, unknown>) => void) => unknown;
          setOrigin: (origin: string) => unknown;
          build: () => { setVisible: (visible: boolean) => void };
        };
        ViewId: {
          DOCS: unknown;
          SPREADSHEETS: unknown;
        };
        Action: {
          PICKED: string;
          CANCEL: string;
        };
      };
    };
  }
}

export function openGooglePicker(accessToken: string): Promise<PickedDriveFile | null> {
  return new Promise((resolve, reject) => {
    if (!window.gapi) {
      reject(new Error('Google Picker script is still loading. Please try again in a moment.'));
      return;
    }

    window.gapi.load('picker', () => {
      try {
        const pickerNs = window.google?.picker;
        if (!pickerNs) {
          reject(new Error('Google Picker library failed to initialize.'));
          return;
        }

        const pickerOrigin =
          window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
            ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
            : window.location.origin;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const builder: any = new pickerNs.PickerBuilder();
        const picker = builder
          .addView(pickerNs.ViewId.DOCS)
          .setOAuthToken(accessToken)
          .setOrigin(pickerOrigin)
          .setCallback((data: Record<string, unknown>) => {
            if (data.action === pickerNs.Action.PICKED) {
              const docs = data.docs as Array<{
                id?: string;
                name?: string;
                mimeType?: string;
                url?: string;
              }>;
              const picked = docs?.[0];
              if (picked?.id) {
                resolve({
                  id: picked.id,
                  name: picked.name || 'Picked File',
                  mimeType: picked.mimeType || '',
                  url: picked.url,
                });
              } else {
                resolve(null);
              }
            } else if (data.action === pickerNs.Action.CANCEL) {
              resolve(null);
            }
          })
          .build();
        picker.setVisible(true);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}

// --- 3. GOOGLE SHEETS ---
export interface SheetTabMeta {
  sheetId: number;
  title: string;
  rowCount?: number;
  columnCount?: number;
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<{ spreadsheetId: string; title: string; spreadsheetUrl?: string; sheets: SheetTabMeta[] }> {
  const data = await googleFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(
    'Google Sheets',
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
    accessToken
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: data.spreadsheetUrl,
    sheets: (data.sheets || []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Sheet${idx + 1}`,
      rowCount: s.properties?.gridProperties?.rowCount,
      columnCount: s.properties?.gridProperties?.columnCount,
    })),
  };
}

export async function importSheetAsUserTable(
  accessToken: string,
  spreadsheetId: string,
  spreadsheetTitle: string,
  sheetTitle: string
): Promise<UserTable> {
  const encodedRange = encodeURIComponent(`'${sheetTitle.replace(/'/g, "''")}'!A1:ZZ2000`);
  const data = await googleFetch<{ values?: string[][] }>(
    'Google Sheets',
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodedRange}`,
    accessToken
  );

  const values = data.values || [];
  if (values.length < 2) {
    throw new WorkspaceApiError(
      'Google Sheets',
      400,
      `Sheet "${sheetTitle}" needs at least a header row and 1 data row to import.`
    );
  }

  const headers = values[0].map((h, i) => (String(h || '').trim() || `column_${i + 1}`));
  const rawRows: Record<string, unknown>[] = values.slice(1).map((row) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      obj[h] = row[i] ?? '';
    });
    return obj;
  });

  const inferred = inferColumnSchemas(rawRows);
  const now = new Date().toISOString();
  return {
    id: generateId('tbl'),
    name: `${spreadsheetTitle} — ${sheetTitle}`.slice(0, 120),
    description: `Imported live from Google Sheets (${spreadsheetId})`,
    source: 'api',
    columns: inferred.columns,
    rows: inferred.rows,
    createdAt: now,
    updatedAt: now,
  };
}

export async function exportTableToGoogleSheet(
  accessToken: string,
  table: UserTable
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const created = await googleFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
  }>('Google Sheets', 'https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: `${table.name} (DataForge Export)` },
      sheets: [{ properties: { title: 'Data' } }],
    }),
  });

  const headers = table.columns.map((c) => c.name);
  const rowsMatrix = table.rows.slice(0, 2000).map((r) =>
    headers.map((col) => {
      const v = r[col];
      return v === null || v === undefined ? '' : String(v);
    })
  );

  await googleFetch(
    'Google Sheets',
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      created.spreadsheetId
    )}/values/Data!A1?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: 'Data!A1',
        majorDimension: 'ROWS',
        values: [headers, ...rowsMatrix],
      }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    title: created.properties?.title || table.name,
  };
}

// --- 4. GMAIL ---
export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export async function listGmailMessages(
  accessToken: string,
  queryText = '',
  maxResults = 12
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({ maxResults: String(maxResults) });
  if (queryText.trim()) params.set('q', queryText.trim());

  const listData = await googleFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    'Gmail',
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    accessToken
  );

  const refs = listData.messages || [];
  const details = await Promise.all(
    refs.slice(0, maxResults).map(async (ref) => {
      const msg = await googleFetch<{
        id: string;
        threadId: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      }>(
        'Gmail',
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          ref.id
        )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        accessToken
      );
      const headers = msg.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: msg.id,
        threadId: msg.threadId,
        subject: getHeader('Subject') || '(No Subject)',
        from: getHeader('From') || 'Unknown sender',
        date: getHeader('Date') || '',
        snippet: msg.snippet || '',
      };
    })
  );
  return details;
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sendGmailMessage(
  accessToken: string,
  payload: { to: string; subject: string; body: string }
): Promise<{ id: string }> {
  const rawEmail = [
    `To: ${payload.to.trim()}`,
    `Subject: ${payload.subject.trim()}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    '',
    payload.body,
  ].join('\r\n');

  return googleFetch<{ id: string }>(
    'Gmail',
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ raw: toBase64Url(rawEmail) }),
    }
  );
}

// --- 5. GOOGLE CALENDAR ---
export interface CalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  start: string;
  end: string;
  htmlLink?: string;
  location?: string;
}

export async function listCalendarEvents(
  accessToken: string,
  maxResults = 15
): Promise<CalendarEventItem[]> {
  const params = new URLSearchParams({
    timeMin: new Date().toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(maxResults),
  });
  const data = await googleFetch<{
    items?: Array<{
      id: string;
      summary?: string;
      description?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      htmlLink?: string;
      location?: string;
    }>;
  }>(
    'Google Calendar',
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    accessToken
  );

  return (data.items || []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Untitled Event)',
    description: ev.description,
    start: ev.start?.dateTime || ev.start?.date || '',
    end: ev.end?.dateTime || ev.end?.date || '',
    htmlLink: ev.htmlLink,
    location: ev.location,
  }));
}

export async function createCalendarEvent(
  accessToken: string,
  payload: { summary: string; description?: string; startIso: string; endIso: string }
): Promise<CalendarEventItem> {
  const created = await googleFetch<{
    id: string;
    summary?: string;
    description?: string;
    start?: { dateTime?: string };
    end?: { dateTime?: string };
    htmlLink?: string;
  }>(
    'Google Calendar',
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: payload.summary.trim(),
        description: payload.description?.trim() || '',
        start: { dateTime: payload.startIso },
        end: { dateTime: payload.endIso },
      }),
    }
  );

  return {
    id: created.id,
    summary: created.summary || payload.summary,
    description: created.description,
    start: created.start?.dateTime || payload.startIso,
    end: created.end?.dateTime || payload.endIso,
    htmlLink: created.htmlLink,
  };
}

export async function deleteCalendarEvent(accessToken: string, eventId: string): Promise<void> {
  await googleFetch(
    'Google Calendar',
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

// --- 6. GOOGLE DOCS ---
export async function getGoogleDocContent(
  accessToken: string,
  documentId: string
): Promise<{ documentId: string; title: string; text: string }> {
  const doc = await googleFetch<{
    documentId: string;
    title?: string;
    body?: {
      content?: Array<{
        paragraph?: { elements?: Array<{ textRun?: { content?: string } }> };
      }>;
    };
  }>(
    'Google Docs',
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`,
    accessToken
  );

  const chunks: string[] = [];
  for (const el of doc.body?.content || []) {
    for (const run of el.paragraph?.elements || []) {
      if (run.textRun?.content) chunks.push(run.textRun.content);
    }
  }

  return {
    documentId: doc.documentId,
    title: doc.title || 'Untitled Document',
    text: chunks.join(''),
  };
}

export async function createGoogleDocReport(
  accessToken: string,
  payload: { title: string; bodyText: string }
): Promise<{ documentId: string; title: string; url: string }> {
  const created = await googleFetch<{ documentId: string; title?: string }>(
    'Google Docs',
    'https://docs.googleapis.com/v1/documents',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ title: payload.title.trim() }),
    }
  );

  if (payload.bodyText.trim()) {
    await googleFetch(
      'Google Docs',
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(created.documentId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: payload.bodyText,
              },
            },
          ],
        }),
      }
    );
  }

  return {
    documentId: created.documentId,
    title: created.title || payload.title,
    url: `https://docs.google.com/document/d/${created.documentId}/edit`,
  };
}

// --- 7. GOOGLE SLIDES ---
export async function createGoogleSlideDeck(
  accessToken: string,
  payload: { title: string; subtitle: string }
): Promise<{ presentationId: string; title: string; url: string; slideCount: number }> {
  const created = await googleFetch<{
    presentationId: string;
    title?: string;
    slides?: Array<{ objectId: string; pageElements?: Array<{ objectId: string; shape?: { placeholder?: { type?: string } } }> }>;
  }>('Google Slides', 'https://slides.googleapis.com/v1/presentations', accessToken, {
    method: 'POST',
    body: JSON.stringify({ title: payload.title.trim() }),
  });

  const firstSlide = created.slides?.[0];
  const requests: Array<Record<string, unknown>> = [];
  for (const el of firstSlide?.pageElements || []) {
    const phType = el.shape?.placeholder?.type;
    if (phType === 'CENTERED_TITLE' || phType === 'TITLE') {
      requests.push({
        insertText: { objectId: el.objectId, insertionIndex: 0, text: payload.title.trim() },
      });
    } else if (phType === 'SUBTITLE' && payload.subtitle.trim()) {
      requests.push({
        insertText: { objectId: el.objectId, insertionIndex: 0, text: payload.subtitle.trim() },
      });
    }
  }

  if (requests.length > 0) {
    await googleFetch(
      'Google Slides',
      `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(
        created.presentationId
      )}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests }),
      }
    );
  }

  return {
    presentationId: created.presentationId,
    title: created.title || payload.title,
    url: `https://docs.google.com/presentation/d/${created.presentationId}/edit`,
    slideCount: created.slides?.length || 1,
  };
}

// --- 8. GOOGLE TASKS ---
export interface GoogleTaskListItem {
  id: string;
  title: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
}

export async function listTaskLists(accessToken: string): Promise<GoogleTaskListItem[]> {
  const data = await googleFetch<{ items?: GoogleTaskListItem[] }>(
    'Google Tasks',
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists',
    accessToken
  );
  return data.items || [];
}

export async function listTasksInList(
  accessToken: string,
  taskListId: string
): Promise<GoogleTaskItem[]> {
  const data = await googleFetch<{ items?: GoogleTaskItem[] }>(
    'Google Tasks',
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks?showCompleted=true&maxResults=30`,
    accessToken
  );
  return data.items || [];
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  payload: { title: string; notes?: string }
): Promise<GoogleTaskItem> {
  return googleFetch<GoogleTaskItem>(
    'Google Tasks',
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        title: payload.title.trim(),
        notes: payload.notes?.trim() || undefined,
      }),
    }
  );
}

export async function toggleGoogleTaskStatus(
  accessToken: string,
  taskListId: string,
  task: GoogleTaskItem
): Promise<GoogleTaskItem> {
  const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
  return googleFetch<GoogleTaskItem>(
    'Google Tasks',
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks/${encodeURIComponent(task.id)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: nextStatus,
        completed: nextStatus === 'completed' ? new Date().toISOString() : null,
      }),
    }
  );
}

// --- 9. GOOGLE CHAT ---
export interface ChatSpaceItem {
  name: string;
  displayName?: string;
  spaceType?: string;
}

export interface ChatMessageItem {
  name: string;
  text?: string;
  createTime?: string;
  sender?: { displayName?: string; type?: string };
}

export async function listChatSpaces(accessToken: string): Promise<ChatSpaceItem[]> {
  const data = await googleFetch<{ spaces?: ChatSpaceItem[] }>(
    'Google Chat',
    'https://chat.googleapis.com/v1/spaces?pageSize=20',
    accessToken
  );
  return data.spaces || [];
}

export async function listChatMessages(
  accessToken: string,
  spaceName: string
): Promise<ChatMessageItem[]> {
  const data = await googleFetch<{ messages?: ChatMessageItem[] }>(
    'Google Chat',
    `https://chat.googleapis.com/v1/${spaceName}/messages?pageSize=15`,
    accessToken
  );
  return data.messages || [];
}

export async function sendChatMessage(
  accessToken: string,
  spaceName: string,
  text: string
): Promise<ChatMessageItem> {
  return googleFetch<ChatMessageItem>(
    'Google Chat',
    `https://chat.googleapis.com/v1/${spaceName}/messages`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ text: text.trim() }),
    }
  );
}

// --- 10. GOOGLE FORMS ---
export interface GoogleFormSummary {
  formId: string;
  title: string;
  description?: string;
  responderUri?: string;
  questions: Array<{ questionId: string; title: string }>;
}

export async function getGoogleFormDetails(
  accessToken: string,
  formId: string
): Promise<GoogleFormSummary> {
  const data = await googleFetch<{
    formId: string;
    responderUri?: string;
    info?: { title?: string; description?: string };
    items?: Array<{
      title?: string;
      questionItem?: { question?: { questionId?: string } };
    }>;
  }>('Google Forms', `https://forms.googleapis.com/v1/forms/${encodeURIComponent(formId)}`, accessToken);

  const questions: Array<{ questionId: string; title: string }> = [];
  for (const item of data.items || []) {
    const qId = item.questionItem?.question?.questionId;
    if (qId) {
      questions.push({ questionId: qId, title: item.title || qId });
    }
  }

  return {
    formId: data.formId,
    title: data.info?.title || 'Untitled Form',
    description: data.info?.description,
    responderUri: data.responderUri,
    questions,
  };
}

export async function importFormResponsesAsUserTable(
  accessToken: string,
  formSummary: GoogleFormSummary
): Promise<UserTable> {
  const data = await googleFetch<{
    responses?: Array<{
      responseId: string;
      createTime?: string;
      respondentEmail?: string;
      answers?: Record<
        string,
        { textAnswers?: { answers?: Array<{ value?: string }> } }
      >;
    }>;
  }>(
    'Google Forms',
    `https://forms.googleapis.com/v1/forms/${encodeURIComponent(formSummary.formId)}/responses`,
    accessToken
  );

  const responses = data.responses || [];
  if (responses.length === 0) {
    throw new WorkspaceApiError(
      'Google Forms',
      400,
      `Form "${formSummary.title}" has 0 submitted responses yet.`
    );
  }

  const rawRows: Record<string, unknown>[] = responses.map((resp) => {
    const row: Record<string, unknown> = {
      response_id: resp.responseId,
      submitted_at: resp.createTime || '',
      respondent_email: resp.respondentEmail || '',
    };
    for (const q of formSummary.questions) {
      const vals =
        resp.answers?.[q.questionId]?.textAnswers?.answers
          ?.map((a) => a.value || '')
          .filter(Boolean) || [];
      row[q.title] = vals.join('; ');
    }
    return row;
  });

  const inferred = inferColumnSchemas(rawRows);
  const now = new Date().toISOString();
  return {
    id: generateId('tbl'),
    name: `${formSummary.title} — Responses`.slice(0, 120),
    description: `Imported live from Google Forms (${formSummary.formId})`,
    source: 'api',
    columns: inferred.columns,
    rows: inferred.rows,
    createdAt: now,
    updatedAt: now,
  };
}

// --- 11. GOOGLE MEET ---
export interface MeetSpaceResult {
  name: string;
  meetingUri: string;
  meetingCode: string;
}

export interface MeetConferenceRecord {
  name: string;
  startTime?: string;
  endTime?: string;
  space?: string;
}

export async function createMeetSpace(accessToken: string): Promise<MeetSpaceResult> {
  return googleFetch<MeetSpaceResult>(
    'Google Meet',
    'https://meet.googleapis.com/v2/spaces',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
}

export async function listMeetConferenceRecords(
  accessToken: string
): Promise<MeetConferenceRecord[]> {
  const data = await googleFetch<{ conferenceRecords?: MeetConferenceRecord[] }>(
    'Google Meet',
    'https://meet.googleapis.com/v2/conferenceRecords?pageSize=15',
    accessToken
  );
  return data.conferenceRecords || [];
}

// --- 12. GOOGLE CONTACTS (PEOPLE API) ---
export interface GoogleContactItem {
  resourceName: string;
  name: string;
  email: string;
  phone: string;
  organization: string;
}

export async function listGoogleContacts(
  accessToken: string,
  pageSize = 30
): Promise<GoogleContactItem[]> {
  const data = await googleFetch<{
    connections?: Array<{
      resourceName: string;
      names?: Array<{ displayName?: string }>;
      emailAddresses?: Array<{ value?: string }>;
      phoneNumbers?: Array<{ value?: string }>;
      organizations?: Array<{ name?: string; title?: string }>;
    }>;
  }>(
    'Google Contacts',
    `https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,organizations&pageSize=${pageSize}`,
    accessToken
  );

  return (data.connections || []).map((c) => ({
    resourceName: c.resourceName,
    name: c.names?.[0]?.displayName || 'Unnamed Contact',
    email: c.emailAddresses?.[0]?.value || '',
    phone: c.phoneNumbers?.[0]?.value || '',
    organization: c.organizations?.[0]?.name || '',
  }));
}

export async function createGoogleContact(
  accessToken: string,
  payload: { givenName: string; familyName?: string; email?: string; phone?: string; organization?: string }
): Promise<GoogleContactItem> {
  const body: Record<string, unknown> = {
    names: [{ givenName: payload.givenName.trim(), familyName: payload.familyName?.trim() || '' }],
  };
  if (payload.email?.trim()) body.emailAddresses = [{ value: payload.email.trim() }];
  if (payload.phone?.trim()) body.phoneNumbers = [{ value: payload.phone.trim() }];
  if (payload.organization?.trim()) body.organizations = [{ name: payload.organization.trim() }];

  const created = await googleFetch<{
    resourceName: string;
    names?: Array<{ displayName?: string }>;
    emailAddresses?: Array<{ value?: string }>;
    phoneNumbers?: Array<{ value?: string }>;
    organizations?: Array<{ name?: string }>;
  }>('Google Contacts', 'https://people.googleapis.com/v1/people:createContact', accessToken, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  return {
    resourceName: created.resourceName,
    name: created.names?.[0]?.displayName || payload.givenName,
    email: created.emailAddresses?.[0]?.value || payload.email || '',
    phone: created.phoneNumbers?.[0]?.value || payload.phone || '',
    organization: created.organizations?.[0]?.name || payload.organization || '',
  };
}

export function convertContactsToUserTable(contacts: GoogleContactItem[]): UserTable {
  const now = new Date().toISOString();
  const rows: DataRecord[] = contacts.map((c) => ({
    _id: generateId('row'),
    name: c.name as CellValue,
    email: c.email as CellValue,
    phone: c.phone as CellValue,
    organization: c.organization as CellValue,
  }));
  return {
    id: generateId('tbl'),
    name: `Google Contacts CRM (${contacts.length})`,
    description: 'Imported live from Google Contacts (People API)',
    source: 'api',
    columns: [
      { name: 'name', type: 'string' },
      { name: 'email', type: 'string' },
      { name: 'phone', type: 'string' },
      { name: 'organization', type: 'string' },
    ],
    rows,
    createdAt: now,
    updatedAt: now,
  };
}

// --- 13. GOOGLE KEEP (Enterprise Domain-Wide Delegation API) ---
export interface KeepNoteItem {
  name: string;
  title?: string;
  updateTime?: string;
  body?: { text?: { text?: string } };
}

export async function listKeepNotes(accessToken: string): Promise<KeepNoteItem[]> {
  const data = await googleFetch<{ notes?: KeepNoteItem[] }>(
    'Google Keep',
    'https://keep.googleapis.com/v1/notes?pageSize=20',
    accessToken
  );
  return data.notes || [];
}
