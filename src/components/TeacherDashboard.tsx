import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  Play,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  AlertCircle,
  History,
  ExternalLink,
} from 'lucide-react';
import { EchoTransmitter } from '../lib/ggwaveEngine';
import {
  createSession,
  endSession,
  fetchAttendanceRecords,
  fetchRecentSessions,
  rotateSessionCode,
  subscribeToAttendance,
  updateSessionProtocol,
} from '../lib/storage';
import {
  SOUND_PROTOCOLS,
  type AttendanceRecord,
  type AttendanceSession,
  type DataBackendMode,
  type SoundProtocolKey,
} from '../types/attendance';
import {
  encodeAttendancePayload,
  exportAttendanceCsv,
  formatCodeDisplay,
  formatDuration,
} from '../utils/codes';
import { WaveformVisualizer } from './WaveformVisualizer';

interface TeacherDashboardProps {
  backendMode: DataBackendMode;
  onOpenStudentTab: () => void;
}

const ROTATION_OPTIONS = [15, 30, 45, 60];
const REPEAT_INTERVAL_OPTIONS = [4, 6, 10, 15];

export function TeacherDashboard({ backendMode, onOpenStudentTab }: TeacherDashboardProps) {
  const transmitterRef = useRef<EchoTransmitter | null>(null);
  const autoBroadcastTimerRef = useRef<number | null>(null);
  const sessionRef = useRef<AttendanceSession | null>(null);
  const volumeRef = useRef<number>(55);
  const protocolRef = useRef<SoundProtocolKey>('AUDIBLE_FAST');

  // Setup form state
  const [className, setClassName] = useState('CS 301 — Distributed Systems');
  const [rotationSeconds, setRotationSeconds] = useState<number>(30);
  const [protocol, setProtocol] = useState<SoundProtocolKey>('AUDIBLE_FAST');
  const [volume, setVolume] = useState<number>(55);
  const [autoRepeat, setAutoRepeat] = useState<boolean>(true);
  const [repeatEverySeconds, setRepeatEverySeconds] = useState<number>(6);

  // Active session & live data state
  const [session, setSession] = useState<AttendanceSession | null>(null);
  const [recentSessions, setRecentSessions] = useState<AttendanceSession[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [isTransmitting, setIsTransmitting] = useState(false);
  const [broadcastCount, setBroadcastCount] = useState(0);
  const [lastBroadcastAt, setLastBroadcastAt] = useState<Date | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [secondsToRotation, setSecondsToRotation] = useState(0);

  // Keep refs in sync for interval callbacks
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    protocolRef.current = protocol;
  }, [protocol]);

  // Lazy-create transmitter instance & dispose on unmount
  useEffect(() => {
    transmitterRef.current = new EchoTransmitter();
    return () => {
      if (autoBroadcastTimerRef.current !== null) {
        window.clearInterval(autoBroadcastTimerRef.current);
      }
      transmitterRef.current?.dispose();
      transmitterRef.current = null;
    };
  }, []);

  // Load recent sessions on mount
  useEffect(() => {
    let active = true;
    void fetchRecentSessions(5).then((list) => {
      if (active) setRecentSessions(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const payloadPreview = useMemo(() => {
    if (!session) return null;
    return encodeAttendancePayload(session.session_prefix, session.current_code);
  }, [session]);

  const studentUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'student');
    url.hash = '';
    return url.toString();
  }, []);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.student_name.toLowerCase().includes(q) ||
        r.roll_number.toLowerCase().includes(q) ||
        r.session_code.includes(q),
    );
  }, [records, searchQuery]);

  // Broadcast sound chime using real ggwave encoding + Web Audio API
  const triggerBroadcast = useCallback(async (targetSession?: AttendanceSession | null) => {
    const activeSession = targetSession ?? sessionRef.current;
    const tx = transmitterRef.current;
    if (!activeSession || activeSession.status !== 'active' || !tx) return;

    const payload = encodeAttendancePayload(activeSession.session_prefix, activeSession.current_code);
    try {
      setErrorMessage(null);
      setIsTransmitting(true);
      const duration = await tx.transmit(payload, protocolRef.current, volumeRef.current, () => {
        setIsTransmitting(false);
      });
      setBroadcastCount((c) => c + 1);
      setLastBroadcastAt(new Date());
      setStatusMessage(
        `Broadcasted "${payload}" (${duration.toFixed(2)}s · ${protocolRef.current})`,
      );
    } catch (err) {
      setIsTransmitting(false);
      const message = err instanceof Error ? err.message : 'Audio broadcast failed.';
      setErrorMessage(message);
    }
  }, []);

  const handleStopAudio = useCallback(() => {
    transmitterRef.current?.stopCurrent();
    setIsTransmitting(false);
    setAutoRepeat(false);
    setStatusMessage('Audio broadcast paused.');
  }, []);

  // Rotate session code (manual or automatic)
  const handleRotateCode = useCallback(
    async (announce = true) => {
      const current = sessionRef.current;
      if (!current || current.status !== 'active') return;
      setIsRotating(true);
      try {
        const updated = await rotateSessionCode(current);
        setSession(updated);
        sessionRef.current = updated;
        setErrorMessage(null);
        if (announce && autoRepeat) {
          void triggerBroadcast(updated);
        } else {
          setStatusMessage(`Rotated code to ${formatCodeDisplay(updated.current_code)}.`);
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to rotate session code.');
      } finally {
        setIsRotating(false);
      }
    },
    [autoRepeat, triggerBroadcast],
  );

  // Subscribe to live attendance records for current session
  useEffect(() => {
    if (!session) {
      setRecords([]);
      return;
    }

    let cancelled = false;
    const load = async () => {
      try {
        const list = await fetchAttendanceRecords(session.id);
        if (!cancelled) setRecords(list);
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : 'Could not fetch attendance list.');
        }
      }
    };

    void load();

    const unsubscribe = subscribeToAttendance(
      session.id,
      (newRecord) => {
        setRecords((prev) => {
          if (prev.some((r) => r.id === newRecord.id)) return prev;
          return [newRecord, ...prev];
        });
      },
      () => {
        void load();
      },
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [session?.id]);

  // Timer: session duration & code rotation countdown
  useEffect(() => {
    if (!session) {
      setElapsedSeconds(0);
      setSecondsToRotation(0);
      return;
    }

    const updateClock = () => {
      const startMs = new Date(session.started_at).getTime();
      const endMs = session.ended_at ? new Date(session.ended_at).getTime() : Date.now();
      setElapsedSeconds(Math.max(0, Math.floor((endMs - startMs) / 1000)));

      if (session.status === 'active') {
        const expMs = new Date(session.code_expires_at).getTime();
        const remaining = Math.max(0, Math.ceil((expMs - Date.now()) / 1000));
        setSecondsToRotation(remaining);
      } else {
        setSecondsToRotation(0);
      }
    };

    updateClock();
    const timer = window.setInterval(updateClock, 500);
    return () => window.clearInterval(timer);
  }, [session]);

  // Automatically rotate code when countdown hits 0
  useEffect(() => {
    if (!session || session.status !== 'active' || isRotating) return;
    if (secondsToRotation === 0) {
      const expMs = new Date(session.code_expires_at).getTime();
      if (Date.now() >= expMs) {
        void handleRotateCode(true);
      }
    }
  }, [secondsToRotation, session, isRotating, handleRotateCode]);

  // Automatic repeat broadcast interval
  useEffect(() => {
    if (autoBroadcastTimerRef.current !== null) {
      window.clearInterval(autoBroadcastTimerRef.current);
      autoBroadcastTimerRef.current = null;
    }

    if (!session || session.status !== 'active' || !autoRepeat) return;

    autoBroadcastTimerRef.current = window.setInterval(() => {
      if (!transmitterRef.current?.isPlaying()) {
        void triggerBroadcast();
      }
    }, repeatEverySeconds * 1000);

    return () => {
      if (autoBroadcastTimerRef.current !== null) {
        window.clearInterval(autoBroadcastTimerRef.current);
        autoBroadcastTimerRef.current = null;
      }
    };
  }, [session?.id, session?.status, autoRepeat, repeatEverySeconds, triggerBroadcast]);

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = className.trim();
    if (!trimmed) {
      setErrorMessage('Please enter a class name before starting a session.');
      return;
    }

    setIsCreating(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      // Unlock Web Audio API directly inside the user click gesture
      await transmitterRef.current?.ensureReady();

      const created = await createSession({
        className: trimmed,
        rotationIntervalSeconds: rotationSeconds,
        protocolId: protocol,
      });

      setSession(created);
      sessionRef.current = created;
      setRecords([]);
      setBroadcastCount(0);
      setLastBroadcastAt(null);
      setRecentSessions((prev) => [created, ...prev.filter((s) => s.id !== created.id)].slice(0, 5));

      // Fire first real ggwave broadcast right away so demos start instantly
      void triggerBroadcast(created);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to start session.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleEndSession = async () => {
    if (!session) return;
    setIsEnding(true);
    setErrorMessage(null);

    try {
      transmitterRef.current?.stopCurrent();
      setIsTransmitting(false);
      const updated = await endSession(session.id);
      if (updated) {
        setSession(updated);
        sessionRef.current = updated;
        setRecentSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      }
      setStatusMessage('Session ended. You can still review and export the attendance CSV.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to end session.');
    } finally {
      setIsEnding(false);
    }
  };

  const handleProtocolChange = async (next: SoundProtocolKey) => {
    setProtocol(next);
    protocolRef.current = next;
    if (session && session.status === 'active') {
      const updated = await updateSessionProtocol(session.id, next);
      if (updated) setSession(updated);
    }
  };

  const handleCopyStudentLink = async () => {
    if (!studentUrl) return;
    try {
      await navigator.clipboard.writeText(studentUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setErrorMessage(`Could not copy automatically. Share this link: ${studentUrl}`);
    }
  };

  const handleExportCsv = () => {
    if (!session) return;
    exportAttendanceCsv(session, records);
  };

  const handleSelectRecent = (item: AttendanceSession) => {
    transmitterRef.current?.stopCurrent();
    setIsTransmitting(false);
    setSession(item);
    sessionRef.current = item;
    setProtocol(item.protocol_id);
    setBroadcastCount(0);
    setStatusMessage(
      item.status === 'active'
        ? `Resumed active session "${item.class_name}".`
        : `Viewing ended session "${item.class_name}".`,
    );
  };

  const rotationProgress = session && session.status === 'active'
    ? Math.max(0, Math.min(100, (secondsToRotation / session.rotation_interval_seconds) * 100))
    : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
      {/* Header Row */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-200">
            <Radio className="h-3.5 w-3.5 text-cyan-300" />
            <span>Teacher Broadcast Console</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {session ? session.class_name : 'Start an Acoustic Attendance Session'}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {session
              ? session.status === 'active'
                ? 'Broadcasting rotating ggwave attendance chimes live to nearby student devices.'
                : 'This session has ended. Export the CSV or create a new session below.'
              : 'Configure your class session and transmit real ggwave audio codes over speakers.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {backendMode === 'demo' && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Local Demo Mode
            </span>
          )}
          {session && session.status === 'active' && (
            <button
              type="button"
              onClick={handleEndSession}
              disabled={isEnding}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-2 text-sm font-semibold text-rose-200 transition-colors hover:bg-rose-500/25 disabled:opacity-50"
            >
              <Square className="h-4 w-4 fill-current" />
              {isEnding ? 'Ending…' : 'End Session'}
            </button>
          )}
          {session && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-4 py-2 text-sm font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/25"
            >
              <Download className="h-4 w-4 text-cyan-300" />
              Export CSV
            </button>
          )}
        </div>
      </div>

      {/* Feedback alerts */}
      {errorMessage && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* KPI Strip when session exists */}
      {session && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="glass-card rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-400">
              <span>Present Students</span>
              <Users className="h-4 w-4 text-cyan-300" />
            </div>
            <p className="mt-2 font-mono text-3xl font-bold text-white">{records.length}</p>
            <p className="mt-0.5 text-xs text-cyan-300/80">
              {session.status === 'active' ? 'Updating live' : 'Final count'}
            </p>
          </div>

          <div className="glass-card rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-400">
              <span>Session Duration</span>
              <Clock className="h-4 w-4 text-sky-300" />
            </div>
            <p className="mt-2 font-mono text-3xl font-bold text-white">
              {formatDuration(elapsedSeconds)}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              Started {new Date(session.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>

          <div className="glass-card rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-400">
              <span>Next Code Rotation</span>
              <RefreshCw className={`h-4 w-4 text-cyan-300 ${isRotating ? 'animate-spin' : ''}`} />
            </div>
            <p className="mt-2 font-mono text-3xl font-bold text-white">
              {session.status === 'active' ? `${secondsToRotation}s` : '—'}
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-400 transition-all duration-500"
                style={{ width: `${rotationProgress}%` }}
              />
            </div>
          </div>

          <div className="glass-card rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-400">
              <span>Chimes Broadcast</span>
              <Volume2 className="h-4 w-4 text-emerald-300" />
            </div>
            <p className="mt-2 font-mono text-3xl font-bold text-white">{broadcastCount}</p>
            <p className="mt-0.5 text-xs text-slate-400">
              {lastBroadcastAt
                ? `Last ${lastBroadcastAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                : 'Ready to transmit'}
            </p>
          </div>
        </div>
      )}

      {/* Main Layout */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Session Controls & Broadcast Studio */}
        <div className="space-y-6 lg:col-span-7">
          {/* Active Session Broadcast Card */}
          {session && (
            <div className="glass-card-strong overflow-hidden rounded-3xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                      session.status === 'active'
                        ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-200'
                        : 'border border-slate-600/60 bg-slate-800/80 text-slate-300'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        session.status === 'active' ? 'animate-pulse bg-emerald-400' : 'bg-slate-400'
                      }`}
                    />
                    {session.status === 'active' ? 'Session Live' : 'Session Ended'}
                  </span>
                  <span className="rounded-full border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-cyan-200">
                    ID: {session.session_prefix}
                  </span>
                </div>

                {session.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => void handleRotateCode(false)}
                    disabled={isRotating}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/70 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-cyan-200 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isRotating ? 'animate-spin' : ''}`} />
                    Rotate Code
                  </button>
                )}
              </div>

              {/* Rotating code display */}
              <div className="mt-5 flex flex-col items-center justify-between gap-4 rounded-2xl border border-cyan-400/20 bg-slate-950/60 p-5 sm:flex-row">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-300/80">
                    Current Rotating Code
                  </p>
                  <p className="mt-1 font-mono text-4xl font-extrabold tracking-[0.18em] text-white sm:text-5xl">
                    {formatCodeDisplay(session.current_code)}
                  </p>
                </div>
                <div className="flex flex-col items-start gap-1 text-left sm:items-end sm:text-right">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Encoded ggwave Frame
                  </span>
                  <code className="rounded-lg border border-cyan-400/25 bg-cyan-950/50 px-3 py-1 font-mono text-sm font-semibold text-cyan-200">
                    {payloadPreview}
                  </code>
                  <span className="text-[11px] text-slate-400">
                    Grace window keeps previous code valid for 20s
                  </span>
                </div>
              </div>

              {/* Waveform Visualizer */}
              <div className="mt-5 rounded-2xl border border-slate-700/70 bg-slate-950/80 p-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-200">
                    <Wifi className={`h-3.5 w-3.5 ${isTransmitting ? 'animate-pulse text-cyan-300' : 'text-slate-500'}`} />
                    {isTransmitting ? 'Transmitting acoustic waveform…' : 'Transmitter standing by'}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {protocol} &middot; {volume}% vol
                  </span>
                </div>
                <WaveformVisualizer
                  analyser={transmitterRef.current?.getAnalyser() ?? null}
                  active={isTransmitting}
                  mode="transmit"
                  height={110}
                />
                {statusMessage && (
                  <p className="mt-2 truncate font-mono text-[11px] text-slate-400">{statusMessage}</p>
                )}
              </div>

              {/* Sound Broadcast Controls */}
              {session.status === 'active' && (
                <div className="mt-5 space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void triggerBroadcast()}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_10px_28px_-8px_rgba(34,211,238,0.6)] transition-all hover:brightness-110 active:scale-[0.98]"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      {isTransmitting ? 'Re-broadcast Chime' : 'Broadcast Sound Now'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setAutoRepeat((v) => !v)}
                      className={`inline-flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold transition-all ${
                        autoRepeat
                          ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100'
                          : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <RefreshCw className={`h-4 w-4 ${autoRepeat ? 'text-cyan-300' : 'text-slate-400'}`} />
                      Auto-Repeat: {autoRepeat ? 'On' : 'Off'}
                    </button>

                    {isTransmitting && (
                      <button
                        type="button"
                        onClick={handleStopAudio}
                        className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/70 px-4 py-3 text-sm font-semibold text-slate-200 hover:border-rose-400/40 hover:text-rose-200"
                      >
                        <VolumeX className="h-4 w-4" />
                        Mute
                      </button>
                    )}
                  </div>

                  {/* Audio Tuning Grid */}
                  <div className="grid gap-4 rounded-2xl border border-slate-800/90 bg-slate-950/50 p-4 sm:grid-cols-3">
                    <div>
                      <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                        <label htmlFor="broadcast-volume">Volume</label>
                        <span className="font-mono text-cyan-300">{volume}%</span>
                      </div>
                      <input
                        id="broadcast-volume"
                        type="range"
                        min={10}
                        max={90}
                        step={5}
                        value={volume}
                        onChange={(e) => setVolume(Number(e.target.value))}
                        className="mt-2.5 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-cyan-400"
                      />
                    </div>

                    <div>
                      <label htmlFor="broadcast-protocol" className="block text-xs font-medium text-slate-300">
                        ggwave Protocol
                      </label>
                      <select
                        id="broadcast-protocol"
                        value={protocol}
                        onChange={(e) => void handleProtocolChange(e.target.value as SoundProtocolKey)}
                        className="mt-1.5 w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                      >
                        {SOUND_PROTOCOLS.map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.label} {p.recommendedForDemo ? '(Demo)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="repeat-interval" className="block text-xs font-medium text-slate-300">
                        Repeat Interval
                      </label>
                      <select
                        id="repeat-interval"
                        value={repeatEverySeconds}
                        onChange={(e) => setRepeatEverySeconds(Number(e.target.value))}
                        className="mt-1.5 w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                      >
                        {REPEAT_INTERVAL_OPTIONS.map((sec) => (
                          <option key={sec} value={sec}>
                            Every {sec}s
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Create / New Session Card */}
          <div className="glass-card rounded-3xl p-5 sm:p-6">
            <h2 className="text-base font-bold text-white">
              {session ? 'Start a New Class Session' : 'Create Attendance Session'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Audible Fast is recommended for hackathon demos so laptop speakers and phone microphones
              decode reliably in noisy rooms.
            </p>

            <form onSubmit={handleStartSession} className="mt-4 space-y-4">
              <div>
                <label htmlFor="class-name" className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Class / Course Name
                </label>
                <input
                  id="class-name"
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="e.g., CS 301 — Distributed Systems"
                  maxLength={120}
                  required
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 transition-colors focus:border-cyan-400/60"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="rotation-interval" className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Code Rotation Interval
                  </label>
                  <select
                    id="rotation-interval"
                    value={rotationSeconds}
                    onChange={(e) => setRotationSeconds(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                  >
                    {ROTATION_OPTIONS.map((sec) => (
                      <option key={sec} value={sec}>
                        Every {sec} seconds
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="setup-protocol" className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Sound Mode
                  </label>
                  <select
                    id="setup-protocol"
                    value={protocol}
                    onChange={(e) => setProtocol(e.target.value as SoundProtocolKey)}
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                  >
                    {SOUND_PROTOCOLS.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label} {p.recommendedForDemo ? '— Recommended' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={isCreating}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_10px_28px_-8px_rgba(34,211,238,0.55)] transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
              >
                <Radio className="h-4 w-4" />
                {isCreating ? 'Initializing Audio & Session…' : 'Start Session & Broadcast'}
              </button>
            </form>

            {/* Share Student Link helper */}
            <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950/50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Student Check-In Link
                </p>
                <p className="mt-0.5 truncate font-mono text-xs text-cyan-200">{studentUrl}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyStudentLink()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400/40 hover:text-cyan-200"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={onOpenStudentTab}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Preview
                </button>
              </div>
            </div>
          </div>

          {/* Recent Sessions */}
          {recentSessions.length > 0 && (
            <div className="glass-card rounded-3xl p-5">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <History className="h-3.5 w-3.5 text-cyan-300" />
                <span>Recent Sessions</span>
              </div>
              <div className="space-y-2">
                {recentSessions.map((item) => {
                  const selected = session?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectRecent(item)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        selected
                          ? 'border-cyan-400/40 bg-cyan-500/10'
                          : 'border-slate-800 bg-slate-950/40 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{item.class_name}</p>
                        <p className="text-xs text-slate-400">
                          ID {item.session_prefix} &middot;{' '}
                          {new Date(item.started_at).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          item.status === 'active'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {item.status === 'active' ? 'Live' : 'Ended'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Live Attendance Feed */}
        <div className="lg:col-span-5">
          <div className="glass-card flex h-full min-h-[460px] flex-col rounded-3xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Live Attendance</h2>
                <p className="text-xs text-slate-400">
                  {session
                    ? `${records.length} student${records.length === 1 ? '' : 's'} verified`
                    : 'Students appear here as they decode chimes'}
                </p>
              </div>
              <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-500/15 px-2.5 font-mono text-sm font-bold text-cyan-200">
                {records.length}
              </span>
            </div>

            <div className="relative mt-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, roll number, or code…"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/60 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-cyan-400/50"
              />
            </div>

            <div className="custom-scrollbar mt-4 flex-1 space-y-2.5 overflow-y-auto pr-1" style={{ maxHeight: '540px' }}>
              {filteredRecords.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700/70 bg-slate-950/30 px-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-800/80 text-cyan-300/70">
                    <Users className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-slate-200">
                    {session ? 'Waiting for first check-in' : 'No active session yet'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    {session
                      ? 'Have students open the Student Check-In page, tap Start Listening, and keep the phone near your speaker.'
                      : 'Create a session to begin broadcasting rotating ggwave attendance codes.'}
                  </p>
                </div>
              ) : (
                filteredRecords.map((record) => (
                  <div
                    key={record.id}
                    className="animate-float-in flex items-center justify-between gap-3 rounded-2xl border border-slate-700/60 bg-slate-950/55 px-4 py-3 transition-colors hover:border-cyan-400/30"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-sky-500/20 text-xs font-bold text-cyan-200 ring-1 ring-cyan-400/30">
                        {record.student_name
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((part) => part[0]?.toUpperCase() ?? '')
                          .join('')}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">
                          {record.student_name}
                        </p>
                        <p className="truncate font-mono text-xs text-cyan-200/80">
                          {record.roll_number}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                        <Check className="h-3 w-3" />
                        {record.session_code}
                      </span>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {new Date(record.marked_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
