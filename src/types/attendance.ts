export type AppMode = 'home' | 'teacher' | 'student';

export type DataBackendMode = 'appwrite' | 'demo';

export type SoundProtocolKey =
  | 'AUDIBLE_NORMAL'
  | 'AUDIBLE_FAST'
  | 'AUDIBLE_FASTEST'
  | 'ULTRASOUND_NORMAL'
  | 'ULTRASOUND_FAST';

export interface SoundProtocolOption {
  key: SoundProtocolKey;
  label: string;
  shortLabel: string;
  description: string;
  isUltrasound: boolean;
  recommendedForDemo?: boolean;
}

export const SOUND_PROTOCOLS: SoundProtocolOption[] = [
  {
    key: 'AUDIBLE_FAST',
    label: 'Audible Fast',
    shortLabel: 'Audible Fast',
    description: 'Best balance of speed (~1.4s) and reliability for hackathon demos.',
    isUltrasound: false,
    recommendedForDemo: true,
  },
  {
    key: 'AUDIBLE_NORMAL',
    label: 'Audible Normal',
    shortLabel: 'Audible Normal',
    description: 'Slightly slower tones with maximum noise resilience in loud rooms.',
    isUltrasound: false,
  },
  {
    key: 'AUDIBLE_FASTEST',
    label: 'Audible Fastest',
    shortLabel: 'Audible Fastest',
    description: 'Shortest audible chime; best for quiet rooms and close distance.',
    isUltrasound: false,
  },
  {
    key: 'ULTRASOUND_FAST',
    label: 'Ultrasound Fast',
    shortLabel: 'Ultrasound',
    description: 'Near-inaudible high frequency. Speaker & mic quality dependent.',
    isUltrasound: true,
  },
  {
    key: 'ULTRASOUND_NORMAL',
    label: 'Ultrasound Normal',
    shortLabel: 'Ultrasound (Robust)',
    description: 'Near-inaudible high frequency with extra redundancy.',
    isUltrasound: true,
  },
];

export interface AttendanceSession {
  id: string;
  class_name: string;
  session_prefix: string;
  current_code: string;
  previous_code: string | null;
  code_expires_at: string;
  previous_code_expires_at: string | null;
  rotation_interval_seconds: number;
  protocol_id: SoundProtocolKey;
  status: 'active' | 'ended';
  started_at: string;
  ended_at: string | null;
  created_at: string;
}

export interface AttendanceRecord {
  id: string;
  session_id: string;
  student_name: string;
  roll_number: string;
  session_code: string;
  decoded_payload: string;
  protocol_name: string;
  marked_at: string;
}

export interface ParsedEchoPayload {
  raw: string;
  sessionPrefix: string;
  code: string;
}

export interface MarkAttendanceInput {
  studentName: string;
  rollNumber: string;
  payload: ParsedEchoPayload;
  protocolName?: string;
}

export interface MarkAttendanceResult {
  ok: boolean;
  alreadyMarked?: boolean;
  record?: AttendanceRecord;
  session?: AttendanceSession;
  error?: string;
}
