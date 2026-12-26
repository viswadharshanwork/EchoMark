import { AppwriteException, Channel, ID, Query, type Models } from 'appwrite';
import type {
  AttendanceRecord,
  AttendanceSession,
  DataBackendMode,
  MarkAttendanceInput,
  MarkAttendanceResult,
  SoundProtocolKey,
} from '../types/attendance';
import { generateRotatingCode, generateSessionPrefix } from '../utils/codes';
import { appwriteConfig, getAppwriteServices, isAppwriteConfigured } from './appwrite';

const DEMO_SESSIONS_KEY = 'echomark_demo_sessions_v1';
const DEMO_RECORDS_KEY = 'echomark_demo_records_v1';
const DEMO_CHANNEL_NAME = 'echomark_demo_sync_v1';

// Grace window in milliseconds allowing students who finish decoding just after a code rotation
const CODE_GRACE_MS = 20_000;

interface SessionRow extends Models.Row {
  class_name: string;
  session_prefix: string;
  current_code: string;
  previous_code?: string | null;
  code_expires_at: string;
  previous_code_expires_at?: string | null;
  rotation_interval_seconds: number;
  protocol_id: SoundProtocolKey;
  status: 'active' | 'ended';
  started_at: string;
  ended_at?: string | null;
}

interface AttendanceRow extends Models.Row {
  session_id: string;
  student_name: string;
  roll_number: string;
  session_code: string;
  decoded_payload: string;
  protocol_name?: string | null;
  marked_at?: string | null;
}

function mapSessionRow(row: SessionRow): AttendanceSession {
  return {
    id: row.$id,
    class_name: row.class_name,
    session_prefix: row.session_prefix,
    current_code: row.current_code,
    previous_code: row.previous_code ?? null,
    code_expires_at: row.code_expires_at,
    previous_code_expires_at: row.previous_code_expires_at ?? null,
    rotation_interval_seconds: Number(row.rotation_interval_seconds),
    protocol_id: row.protocol_id,
    status: row.status,
    started_at: row.started_at || row.$createdAt,
    ended_at: row.ended_at ?? null,
    created_at: row.$createdAt,
  };
}

function mapAttendanceRow(row: AttendanceRow): AttendanceRecord {
  return {
    id: row.$id,
    session_id: row.session_id,
    student_name: row.student_name,
    roll_number: row.roll_number,
    session_code: row.session_code,
    decoded_payload: row.decoded_payload,
    protocol_name: row.protocol_name ?? 'AUDIBLE_FAST',
    marked_at: row.marked_at || row.$createdAt,
  };
}

function isConflictError(error: unknown): boolean {
  return error instanceof AppwriteException && error.code === 409;
}

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof AppwriteException) return error.message || fallback;
  if (error instanceof Error) return error.message || fallback;
  return fallback;
}

export function getBackendMode(): DataBackendMode {
  return isAppwriteConfigured ? 'appwrite' : 'demo';
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readDemoJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeDemoJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

function broadcastDemoEvent(event: {
  type: 'session_updated' | 'attendance_added';
  sessionId: string;
}): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(DEMO_CHANNEL_NAME);
      ch.postMessage(event);
      ch.close();
    }
  } catch {
    // Fallback: same-window listeners still get notified via CustomEvent
  }
  window.dispatchEvent(new CustomEvent(DEMO_CHANNEL_NAME, { detail: event }));
}

function getDemoSessions(): AttendanceSession[] {
  return readDemoJson<AttendanceSession[]>(DEMO_SESSIONS_KEY, []);
}

function saveDemoSessions(sessions: AttendanceSession[]): void {
  writeDemoJson(DEMO_SESSIONS_KEY, sessions);
}

function getDemoRecords(): AttendanceRecord[] {
  return readDemoJson<AttendanceRecord[]>(DEMO_RECORDS_KEY, []);
}

function saveDemoRecords(records: AttendanceRecord[]): void {
  writeDemoJson(DEMO_RECORDS_KEY, records);
}

export async function createSession(params: {
  className: string;
  rotationIntervalSeconds: number;
  protocolId: SoundProtocolKey;
}): Promise<AttendanceSession> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + params.rotationIntervalSeconds * 1000);
  const currentCode = generateRotatingCode();
  const sessionPrefix = generateSessionPrefix();

  const appwrite = getAppwriteServices();
  if (appwrite) {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const prefix = attempt === 0 ? sessionPrefix : generateSessionPrefix();
      try {
        // Avoid colliding with an existing session prefix even if no unique index is set yet
        const existing = await appwrite.tablesDB.listRows<SessionRow>({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.sessionsTableId,
          queries: [Query.equal('session_prefix', prefix), Query.limit(1)],
        });
        if (existing.rows.length > 0) {
          continue;
        }

        const created = await appwrite.tablesDB.createRow<SessionRow>({
          databaseId: appwriteConfig.databaseId,
          tableId: appwriteConfig.sessionsTableId,
          rowId: ID.unique(),
          data: {
            class_name: params.className.trim(),
            session_prefix: prefix,
            current_code: currentCode,
            previous_code: null,
            code_expires_at: expiresAt.toISOString(),
            previous_code_expires_at: null,
            rotation_interval_seconds: params.rotationIntervalSeconds,
            protocol_id: params.protocolId,
            status: 'active',
            started_at: now.toISOString(),
            ended_at: null,
          },
        });

        return mapSessionRow(created);
      } catch (err) {
        lastError = new Error(extractErrorMessage(err, 'Failed to create Appwrite session'));
        if (!isConflictError(err)) break;
      }
    }
    throw lastError ?? new Error('Failed to create session');
  }

  // Local demonstration mode
  const session: AttendanceSession = {
    id: makeUuid(),
    class_name: params.className.trim(),
    session_prefix: sessionPrefix,
    current_code: currentCode,
    previous_code: null,
    code_expires_at: expiresAt.toISOString(),
    previous_code_expires_at: null,
    rotation_interval_seconds: params.rotationIntervalSeconds,
    protocol_id: params.protocolId,
    status: 'active',
    started_at: now.toISOString(),
    ended_at: null,
    created_at: now.toISOString(),
  };

  const sessions = getDemoSessions();
  sessions.unshift(session);
  saveDemoSessions(sessions);
  broadcastDemoEvent({ type: 'session_updated', sessionId: session.id });
  return session;
}

export async function rotateSessionCode(session: AttendanceSession): Promise<AttendanceSession> {
  const now = new Date();
  const nextCode = generateRotatingCode(session.current_code);
  const nextExpiry = new Date(now.getTime() + session.rotation_interval_seconds * 1000);
  const prevExpiry = new Date(now.getTime() + CODE_GRACE_MS);

  const patch = {
    previous_code: session.current_code,
    previous_code_expires_at: prevExpiry.toISOString(),
    current_code: nextCode,
    code_expires_at: nextExpiry.toISOString(),
  };

  const appwrite = getAppwriteServices();
  if (appwrite) {
    try {
      const updated = await appwrite.tablesDB.updateRow<SessionRow>({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.sessionsTableId,
        rowId: session.id,
        data: patch,
      });
      return mapSessionRow(updated);
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Failed to rotate session code'));
    }
  }

  const sessions = getDemoSessions();
  const idx = sessions.findIndex((s) => s.id === session.id);
  const updated: AttendanceSession = {
    ...(idx >= 0 ? sessions[idx] : session),
    ...patch,
  };
  if (idx >= 0) {
    sessions[idx] = updated;
  } else {
    sessions.unshift(updated);
  }
  saveDemoSessions(sessions);
  broadcastDemoEvent({ type: 'session_updated', sessionId: updated.id });
  return updated;
}

export async function updateSessionProtocol(
  sessionId: string,
  protocolId: SoundProtocolKey,
): Promise<AttendanceSession | null> {
  const appwrite = getAppwriteServices();
  if (appwrite) {
    try {
      const updated = await appwrite.tablesDB.updateRow<SessionRow>({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.sessionsTableId,
        rowId: sessionId,
        data: { protocol_id: protocolId },
      });
      return mapSessionRow(updated);
    } catch {
      return null;
    }
  }

  const sessions = getDemoSessions();
  const idx = sessions.findIndex((s) => s.id === sessionId);
  if (idx < 0) return null;
  sessions[idx] = { ...sessions[idx], protocol_id: protocolId };
  saveDemoSessions(sessions);
  broadcastDemoEvent({ type: 'session_updated', sessionId });
  return sessions[idx];
}

export async function endSession(sessionId: string): Promise<AttendanceSession | null> {
  const endedAt = new Date().toISOString();
  const appwrite = getAppwriteServices();
  if (appwrite) {
    try {
      const updated = await appwrite.tablesDB.updateRow<SessionRow>({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.sessionsTableId,
        rowId: sessionId,
        data: { status: 'ended', ended_at: endedAt },
      });
      return mapSessionRow(updated);
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Failed to end session'));
    }
  }

  const sessions = getDemoSessions();
  const idx = sessions.findIndex((s) => s.id === sessionId);
  if (idx < 0) return null;
  sessions[idx] = { ...sessions[idx], status: 'ended', ended_at: endedAt };
  saveDemoSessions(sessions);
  broadcastDemoEvent({ type: 'session_updated', sessionId });
  return sessions[idx];
}

export async function fetchAttendanceRecords(sessionId: string): Promise<AttendanceRecord[]> {
  const appwrite = getAppwriteServices();
  if (appwrite) {
    try {
      const response = await appwrite.tablesDB.listRows<AttendanceRow>({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.attendanceTableId,
        queries: [
          Query.equal('session_id', sessionId),
          Query.orderDesc('$createdAt'),
          Query.limit(500),
        ],
      });
      return response.rows.map(mapAttendanceRow);
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Could not fetch attendance records'));
    }
  }

  return getDemoRecords()
    .filter((r) => r.session_id === sessionId)
    .sort((a, b) => new Date(b.marked_at).getTime() - new Date(a.marked_at).getTime());
}

export async function fetchRecentSessions(limit = 5): Promise<AttendanceSession[]> {
  const appwrite = getAppwriteServices();
  if (appwrite) {
    try {
      const response = await appwrite.tablesDB.listRows<SessionRow>({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.sessionsTableId,
        queries: [Query.orderDesc('$createdAt'), Query.limit(limit)],
      });
      return response.rows.map(mapSessionRow);
    } catch {
      return [];
    }
  }

  return getDemoSessions()
    .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime())
    .slice(0, limit);
}

/**
 * Verifies a decoded EchoMark payload against an active session and records attendance.
 */
export async function verifyAndMarkAttendance(
  input: MarkAttendanceInput,
): Promise<MarkAttendanceResult> {
  const studentName = input.studentName.trim();
  const rollNumber = input.rollNumber.trim().toUpperCase();
  const { sessionPrefix, code, raw } = input.payload;
  const protocolName = input.protocolName ?? 'AUDIBLE_FAST';

  if (!studentName || !rollNumber) {
    return { ok: false, error: 'Please enter both your name and roll number before listening.' };
  }

  const appwrite = getAppwriteServices();
  if (appwrite) {
    let session: AttendanceSession;
    try {
      const sessionRes = await appwrite.tablesDB.listRows<SessionRow>({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.sessionsTableId,
        queries: [
          Query.equal('session_prefix', sessionPrefix),
          Query.orderDesc('$createdAt'),
          Query.limit(1),
        ],
      });

      if (sessionRes.rows.length === 0) {
        return {
          ok: false,
          error: `Decoded signal "${raw}", but no matching session was found. Make sure you and your teacher are connected to the same Appwrite project.`,
        };
      }

      session = mapSessionRow(sessionRes.rows[0]);
    } catch (err) {
      return {
        ok: false,
        error: `Could not reach Appwrite: ${extractErrorMessage(err, 'Unknown error')}`,
      };
    }

    if (session.status !== 'active') {
      return {
        ok: false,
        session,
        error: `The session "${session.class_name}" has already ended.`,
      };
    }

    const nowMs = Date.now();
    const isCurrentValid =
      session.current_code === code &&
      new Date(session.code_expires_at).getTime() + CODE_GRACE_MS >= nowMs;
    const isPreviousValid =
      session.previous_code === code &&
      session.previous_code_expires_at !== null &&
      new Date(session.previous_code_expires_at).getTime() >= nowMs;

    if (!isCurrentValid && !isPreviousValid) {
      return {
        ok: false,
        session,
        error: `Code ${code} has expired for "${session.class_name}". Stay closer to the speaker and listen for the next rotated chime.`,
      };
    }

    // Duplicate check before insert (works with or without a DB-level unique index)
    try {
      const existingRes = await appwrite.tablesDB.listRows<AttendanceRow>({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.attendanceTableId,
        queries: [
          Query.equal('session_id', session.id),
          Query.equal('roll_number', rollNumber),
          Query.limit(1),
        ],
      });
      if (existingRes.rows.length > 0) {
        return {
          ok: true,
          alreadyMarked: true,
          session,
          record: mapAttendanceRow(existingRes.rows[0]),
        };
      }
    } catch {
      // Proceed to insert; a DB unique index conflict (409) is also handled below
    }

    try {
      const inserted = await appwrite.tablesDB.createRow<AttendanceRow>({
        databaseId: appwriteConfig.databaseId,
        tableId: appwriteConfig.attendanceTableId,
        rowId: ID.unique(),
        data: {
          session_id: session.id,
          student_name: studentName,
          roll_number: rollNumber,
          session_code: code,
          decoded_payload: raw,
          protocol_name: protocolName,
          marked_at: new Date().toISOString(),
        },
      });

      return {
        ok: true,
        session,
        record: mapAttendanceRow(inserted),
      };
    } catch (err) {
      if (isConflictError(err)) {
        try {
          const existingRes = await appwrite.tablesDB.listRows<AttendanceRow>({
            databaseId: appwriteConfig.databaseId,
            tableId: appwriteConfig.attendanceTableId,
            queries: [
              Query.equal('session_id', session.id),
              Query.equal('roll_number', rollNumber),
              Query.limit(1),
            ],
          });
          return {
            ok: true,
            alreadyMarked: true,
            session,
            record: existingRes.rows[0] ? mapAttendanceRow(existingRes.rows[0]) : undefined,
          };
        } catch {
          return { ok: true, alreadyMarked: true, session };
        }
      }
      return {
        ok: false,
        session,
        error: `Could not save attendance: ${extractErrorMessage(err, 'Unknown error')}`,
      };
    }
  }

  // Local demonstration mode
  const sessions = getDemoSessions();
  const session = sessions.find((s) => s.session_prefix === sessionPrefix);

  if (!session) {
    return {
      ok: false,
      error: `Decoded real acoustic signal "${raw}", but no matching local demo session exists in this browser. Open Teacher mode in another tab on this same browser, or configure Appwrite to sync across devices.`,
    };
  }

  if (session.status !== 'active') {
    return {
      ok: false,
      session,
      error: `The demo session "${session.class_name}" has already ended.`,
    };
  }

  const nowMs = Date.now();
  const isCurrentValid =
    session.current_code === code &&
    new Date(session.code_expires_at).getTime() + CODE_GRACE_MS >= nowMs;
  const isPreviousValid =
    session.previous_code === code &&
    session.previous_code_expires_at !== null &&
    new Date(session.previous_code_expires_at).getTime() >= nowMs;

  if (!isCurrentValid && !isPreviousValid) {
    return {
      ok: false,
      session,
      error: `Code ${code} has expired for "${session.class_name}". Please keep listening for the next broadcast chime.`,
    };
  }

  const records = getDemoRecords();
  const existing = records.find(
    (r) => r.session_id === session.id && r.roll_number.toUpperCase() === rollNumber,
  );
  if (existing) {
    return {
      ok: true,
      alreadyMarked: true,
      session,
      record: existing,
    };
  }

  const record: AttendanceRecord = {
    id: makeUuid(),
    session_id: session.id,
    student_name: studentName,
    roll_number: rollNumber,
    session_code: code,
    decoded_payload: raw,
    protocol_name: protocolName,
    marked_at: new Date().toISOString(),
  };

  records.unshift(record);
  saveDemoRecords(records);
  broadcastDemoEvent({ type: 'attendance_added', sessionId: session.id });

  return {
    ok: true,
    session,
    record,
  };
}

/**
 * Subscribes to live attendance updates for a given session.
 * Returns an unsubscribe cleanup function.
 */
export function subscribeToAttendance(
  sessionId: string,
  onNewRecord: (record: AttendanceRecord) => void,
  onRefreshNeeded: () => void,
): () => void {
  const appwrite = getAppwriteServices();
  if (appwrite) {
    let disposed = false;
    let activeSub: { unsubscribe: () => Promise<void> } | null = null;
    const channel = Channel.tablesdb(appwriteConfig.databaseId)
      .table(appwriteConfig.attendanceTableId)
      .row();

    void appwrite.realtime
      .subscribe<AttendanceRow>(channel, (response) => {
        if (disposed) return;
        const row = response.payload;
        if (!row || row.session_id !== sessionId) return;

        const isCreate = response.events.some((evt) => evt.endsWith('.create'));
        if (isCreate && row.$id) {
          onNewRecord(mapAttendanceRow(row));
        } else {
          onRefreshNeeded();
        }
      })
      .then((sub) => {
        if (disposed) {
          void sub.unsubscribe();
        } else {
          activeSub = sub;
        }
      })
      .catch(() => {
        // Realtime WebSocket errors leave existing fetch results intact
      });

    return () => {
      disposed = true;
      if (activeSub) {
        void activeSub.unsubscribe();
        activeSub = null;
      }
    };
  }

  // Local demonstration mode: BroadcastChannel + storage event + same-tab CustomEvent
  const handleEvent = (sessionIdEvent?: string) => {
    if (!sessionIdEvent || sessionIdEvent === sessionId) {
      onRefreshNeeded();
    }
  };

  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(DEMO_CHANNEL_NAME);
      bc.onmessage = (e) => {
        const data = e.data as { type?: string; sessionId?: string } | null;
        if (data?.type === 'attendance_added') handleEvent(data.sessionId);
      };
    }
  } catch {
    bc = null;
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key === DEMO_RECORDS_KEY) handleEvent();
  };
  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<{ type?: string; sessionId?: string }>).detail;
    if (detail?.type === 'attendance_added') handleEvent(detail.sessionId);
  };

  window.addEventListener('storage', onStorage);
  window.addEventListener(DEMO_CHANNEL_NAME, onCustom);

  return () => {
    bc?.close();
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(DEMO_CHANNEL_NAME, onCustom);
  };
}
