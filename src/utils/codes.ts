import type { AttendanceRecord, AttendanceSession, ParsedEchoPayload } from '../types/attendance';

const PREFIX_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PAYLOAD_MAGIC = 'EM';

/** Generates a 4-character alphanumeric session prefix avoiding lookalike chars. */
export function generateSessionPrefix(): string {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => PREFIX_ALPHABET[b % PREFIX_ALPHABET.length]).join('');
}

/** Generates a cryptographically random 6-digit numeric attendance code. */
export function generateRotatingCode(exclude?: string): string {
  let code = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const arr = new Uint32Array(1);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
      code = String(arr[0] % 1_000_000).padStart(6, '0');
    } else {
      code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
    }
    if (code !== exclude) return code;
  }
  return code;
}

/**
 * Formats compact 14-byte acoustic payload for ggwave transmission.
 * Example: "EM|K7P2|482913"
 */
export function encodeAttendancePayload(sessionPrefix: string, code: string): string {
  const cleanPrefix = sessionPrefix.trim().toUpperCase().slice(0, 4);
  const cleanCode = code.trim().slice(0, 6);
  return `${PAYLOAD_MAGIC}|${cleanPrefix}|${cleanCode}`;
}

/**
 * Parses and validates a decoded ggwave string payload.
 * Returns null if the string does not match the EchoMark frame format.
 */
export function parseAttendancePayload(raw: string): ParsedEchoPayload | null {
  const cleaned = raw.trim().replace(/\0/g, '').toUpperCase();
  const match = /^EM\|([A-Z0-9]{4})\|(\d{6})$/.exec(cleaned);
  if (!match) return null;
  return {
    raw: cleaned,
    sessionPrefix: match[1],
    code: match[2],
  };
}

/** Formats code with a space for readability, e.g. "482 913". */
export function formatCodeDisplay(code: string): string {
  if (code.length !== 6) return code;
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** Formats elapsed seconds as HH:MM:SS or MM:SS. */
export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/** Escapes a single CSV field according to RFC 4180. */
function escapeCsvCell(value: string): string {
  const stringVal = String(value ?? '');
  // Guard against spreadsheet formula injection
  const neutralized = /^[=+\-@\t\r]/.test(stringVal) ? `'${stringVal}` : stringVal;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/** Exports session attendance records as a downloadable CSV file. */
export function exportAttendanceCsv(session: AttendanceSession, records: AttendanceRecord[]): void {
  const headers = [
    'Class Name',
    'Session ID',
    'Session Prefix',
    'Student Name',
    'Roll Number',
    'Verified Code',
    'Decoded Payload',
    'Protocol',
    'Marked At (ISO)',
    'Marked At (Local)',
  ];

  const rows = [...records]
    .sort((a, b) => new Date(a.marked_at).getTime() - new Date(b.marked_at).getTime())
    .map((r) => [
      session.class_name,
      session.id,
      session.session_prefix,
      r.student_name,
      r.roll_number,
      r.session_code,
      r.decoded_payload,
      r.protocol_name,
      r.marked_at,
      new Date(r.marked_at).toLocaleString(),
    ]);

  const csvContent = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safeClass = session.class_name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'session';
  const dateStamp = new Date(session.started_at).toISOString().slice(0, 10);

  const link = document.createElement('a');
  link.href = url;
  link.download = `echomark-${safeClass}-${dateStamp}-${session.session_prefix.toLowerCase()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
