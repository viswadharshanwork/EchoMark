import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { EchoListener } from '../lib/ggwaveEngine';
import { verifyAndMarkAttendance } from '../lib/storage';
import type {
  AttendanceRecord,
  AttendanceSession,
  DataBackendMode,
} from '../types/attendance';
import { formatCodeDisplay, parseAttendancePayload } from '../utils/codes';
import { WaveformVisualizer } from './WaveformVisualizer';

interface StudentViewProps {
  backendMode: DataBackendMode;
}

type ListenPhase =
  | 'idle'
  | 'requesting'
  | 'listening'
  | 'decoding'
  | 'verifying'
  | 'confirmed'
  | 'error';

const STUDENT_PROFILE_KEY = 'echomark_student_profile_v1';

export function StudentView({ backendMode }: StudentViewProps) {
  const listenerRef = useRef<EchoListener | null>(null);
  const nameRef = useRef('');
  const rollRef = useRef('');
  const verifyingRef = useRef(false);

  const [studentName, setStudentName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [phase, setPhase] = useState<ListenPhase>('idle');
  const [statusText, setStatusText] = useState('Ready to listen for your classroom chime.');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [lastRawDecoded, setLastRawDecoded] = useState<string | null>(null);
  const [confirmedSession, setConfirmedSession] = useState<AttendanceSession | null>(null);
  const [confirmedRecord, setConfirmedRecord] = useState<AttendanceRecord | null>(null);
  const [alreadyMarked, setAlreadyMarked] = useState(false);

  const isInsecureOrigin =
    typeof window !== 'undefined' && !window.isSecureContext;

  // Restore saved student details for quicker repeat check-ins
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STUDENT_PROFILE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { studentName?: string; rollNumber?: string };
        if (parsed.studentName) setStudentName(parsed.studentName);
        if (parsed.rollNumber) setRollNumber(parsed.rollNumber);
      }
    } catch {
      // Ignore storage read issues
    }
  }, []);

  useEffect(() => {
    nameRef.current = studentName;
    rollRef.current = rollNumber;
  }, [studentName, rollNumber]);

  useEffect(() => {
    listenerRef.current = new EchoListener();
    return () => {
      listenerRef.current?.stop();
      listenerRef.current = null;
    };
  }, []);

  const stopListening = () => {
    listenerRef.current?.stop();
    setMicLevel(0);
  };

  const handleStartListening = async () => {
    const cleanName = studentName.trim();
    const cleanRoll = rollNumber.trim().toUpperCase();

    if (!cleanName || !cleanRoll) {
      setPhase('error');
      setErrorText('Enter both your full name and roll number before tapping Start Listening.');
      return;
    }

    // Persist profile locally
    try {
      localStorage.setItem(
        STUDENT_PROFILE_KEY,
        JSON.stringify({ studentName: cleanName, rollNumber: cleanRoll }),
      );
    } catch {
      // Ignore
    }

    setErrorText(null);
    setLastRawDecoded(null);
    setAlreadyMarked(false);
    setPhase('requesting');
    setStatusText('Requesting microphone permission and loading ggwave decoder…');
    verifyingRef.current = false;

    try {
      const listener = listenerRef.current ?? new EchoListener();
      listenerRef.current = listener;

      await listener.start({
        onLevel: (level) => {
          setMicLevel(level);
        },
        onError: (message) => {
          setErrorText(message);
          setPhase('error');
          stopListening();
        },
        onDecoded: (rawText) => {
          if (verifyingRef.current) return;
          setLastRawDecoded(rawText);
          setPhase('decoding');
          setStatusText(`Decoded audio frame "${rawText}" — validating format…`);

          const parsed = parseAttendancePayload(rawText);
          if (!parsed) {
            setErrorText(
              `Heard a sound signal ("${rawText}"), but it is not a valid EchoMark attendance code. Keep listening for the next chime.`,
            );
            setPhase('listening');
            setStatusText('Listening closely for the next EchoMark chime…');
            return;
          }

          verifyingRef.current = true;
          setPhase('verifying');
          setStatusText(`Verified frame ${parsed.raw}. Recording attendance…`);

          void verifyAndMarkAttendance({
            studentName: nameRef.current,
            rollNumber: rollRef.current,
            payload: parsed,
            protocolName: 'GGWAVE',
          })
            .then((result) => {
              if (result.ok) {
                stopListening();
                setConfirmedSession(result.session ?? null);
                setConfirmedRecord(result.record ?? null);
                setAlreadyMarked(Boolean(result.alreadyMarked));
                setErrorText(null);
                setPhase('confirmed');
                setStatusText(
                  result.alreadyMarked
                    ? 'You are already marked present for this session.'
                    : 'Attendance confirmed!',
                );
              } else {
                verifyingRef.current = false;
                setErrorText(result.error ?? 'Could not verify the decoded attendance code.');
                setPhase('listening');
                setStatusText('Waiting for the next valid rotating chime…');
              }
            })
            .catch((err) => {
              verifyingRef.current = false;
              setErrorText(err instanceof Error ? err.message : 'Verification failed.');
              setPhase('error');
              stopListening();
            });
        },
      });

      const rate = listener.getSampleRate();
      setPhase('listening');
      setStatusText(
        `Listening for EchoMark chime${rate ? ` (${Math.round(rate / 1000)} kHz)` : ''}… Hold your phone toward the speaker.`,
      );
    } catch (err) {
      stopListening();
      setPhase('error');
      setErrorText(
        err instanceof Error
          ? err.message
          : 'Could not start listening. Please verify microphone permissions.',
      );
    }
  };

  const handleStopClick = () => {
    stopListening();
    setPhase('idle');
    setStatusText('Listening stopped. Tap Start Listening when ready.');
  };

  const handleReset = () => {
    stopListening();
    verifyingRef.current = false;
    setConfirmedSession(null);
    setConfirmedRecord(null);
    setAlreadyMarked(false);
    setErrorText(null);
    setLastRawDecoded(null);
    setPhase('idle');
    setStatusText('Ready to listen for your classroom chime.');
  };

  const isListeningActive =
    phase === 'listening' || phase === 'decoding' || phase === 'verifying';

  return (
    <div className="mx-auto max-w-lg px-4 pb-10 pt-6 sm:pt-10">
      <div className="mb-5 text-center">
        <div className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-200">
          <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
          <span>Student Sound Check-In</span>
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          Mark Your Attendance
        </h1>
        <p className="mt-1.5 text-sm text-slate-400">
          Enter your details and listen for your teacher&apos;s EchoMark chime.
        </p>
      </div>

      {/* Mode / Security Banners */}
      {backendMode === 'demo' && (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-100">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <p>
            <strong className="text-amber-200">Local Demo Mode:</strong> Real microphone decoding is
            active. To sync across separate devices (laptop &rarr; phone), connect Appwrite in{' '}
            <code className="rounded bg-amber-950/70 px-1 py-0.5 font-mono">.env</code>.
          </p>
        </div>
      )}

      {isInsecureOrigin && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-100"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <p>
            <strong className="text-rose-200">HTTPS required for microphone access.</strong> Mobile
            browsers block microphones over plain HTTP. Open this app via HTTPS (e.g., Vercel,
            Netlify, or Cloudflare Tunnel).
          </p>
        </div>
      )}

      {/* Confirmation State */}
      {phase === 'confirmed' ? (
        <div className="glass-card-strong animate-float-in rounded-3xl p-6 text-center sm:p-7">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/40 shadow-[0_0_32px_-4px_rgba(16,185,129,0.5)]">
            <CheckCircle2 className="h-9 w-9" />
          </div>

          <h2 className="mt-4 text-2xl font-extrabold text-white">
            {alreadyMarked ? 'Already Marked Present' : 'Attendance Confirmed!'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-300">
            {confirmedSession
              ? confirmedSession.class_name
              : 'Your acoustic code has been verified.'}
          </p>

          <div className="mt-6 space-y-2.5 rounded-2xl border border-slate-700/70 bg-slate-950/60 p-4 text-left text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Student</span>
              <span className="font-semibold text-white">
                {confirmedRecord?.student_name ?? studentName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Roll Number</span>
              <span className="font-mono font-semibold text-cyan-200">
                {confirmedRecord?.roll_number ?? rollNumber.toUpperCase()}
              </span>
            </div>
            {confirmedRecord && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Verified Code</span>
                  <span className="font-mono font-semibold text-emerald-300">
                    {formatCodeDisplay(confirmedRecord.session_code)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Marked At</span>
                  <span className="font-mono text-xs text-slate-200">
                    {new Date(confirmedRecord.marked_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/80 px-5 py-3 text-sm font-semibold text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-cyan-100"
          >
            <RotateCcw className="h-4 w-4" />
            Check In for Another Class
          </button>
        </div>
      ) : (
        <div className="glass-card-strong rounded-3xl p-5 sm:p-6">
          {/* Student Details */}
          <div className="space-y-3.5">
            <div>
              <label htmlFor="student-name" className="mb-1.5 block text-xs font-semibold text-slate-300">
                Full Name
              </label>
              <input
                id="student-name"
                type="text"
                autoComplete="name"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                disabled={isListeningActive || phase === 'requesting'}
                placeholder="e.g., Priya Nair"
                maxLength={120}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-3 text-base text-white placeholder-slate-500 transition-colors focus:border-cyan-400/60 disabled:opacity-60"
              />
            </div>

            <div>
              <label htmlFor="roll-number" className="mb-1.5 block text-xs font-semibold text-slate-300">
                Roll Number / Student ID
              </label>
              <input
                id="roll-number"
                type="text"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
                disabled={isListeningActive || phase === 'requesting'}
                placeholder="e.g., 22CS041"
                maxLength={40}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-3 font-mono text-base uppercase text-white placeholder-slate-500 transition-colors focus:border-cyan-400/60 disabled:opacity-60"
              />
            </div>
          </div>

          {/* Animated Listening Core */}
          <div className="mt-6 flex flex-col items-center rounded-2xl border border-slate-800 bg-slate-950/65 px-4 py-6">
            <div className="relative flex h-28 w-28 items-center justify-center">
              {isListeningActive && (
                <>
                  <span className="animate-sonar absolute inset-0 rounded-full border border-cyan-400/50" />
                  <span className="animate-sonar-delay absolute inset-0 rounded-full border border-sky-400/40" />
                </>
              )}
              <div
                className={`relative z-10 flex h-20 w-20 items-center justify-center rounded-full transition-all duration-300 ${
                  isListeningActive
                    ? 'bg-gradient-to-br from-cyan-400 to-sky-500 text-slate-950 shadow-[0_0_36px_rgba(34,211,238,0.65)]'
                    : phase === 'error'
                      ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/50'
                      : 'bg-slate-900 text-cyan-300 ring-1 ring-cyan-400/35'
                }`}
              >
                {phase === 'requesting' || phase === 'verifying' ? (
                  <Loader2 className="h-9 w-9 animate-spin" />
                ) : isListeningActive ? (
                  <Mic className="h-9 w-9" />
                ) : phase === 'error' ? (
                  <MicOff className="h-8 w-8" />
                ) : (
                  <Mic className="h-8 w-8" />
                )}
              </div>
            </div>

            <div className="mt-4 w-full">
              <WaveformVisualizer
                analyser={listenerRef.current?.getAnalyser() ?? null}
                active={isListeningActive}
                mode="listen"
                height={68}
              />
            </div>

            {/* Mic Level Indicator */}
            {isListeningActive && (
              <div className="mt-2 w-full">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Microphone Level</span>
                  <span className="font-mono text-cyan-300">{Math.round(micLevel * 100)}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-100"
                    style={{ width: `${Math.max(4, Math.round(micLevel * 100))}%` }}
                  />
                </div>
              </div>
            )}

            {/* Decoding Status */}
            <p
              aria-live="polite"
              className={`mt-4 text-center text-sm font-medium ${
                phase === 'verifying' || phase === 'decoding'
                  ? 'text-cyan-200'
                  : phase === 'listening'
                    ? 'text-sky-200'
                    : 'text-slate-300'
              }`}
            >
              {statusText}
            </p>

            {lastRawDecoded && (
              <p className="mt-1.5 rounded-full border border-cyan-400/25 bg-cyan-950/60 px-3 py-0.5 font-mono text-[11px] text-cyan-200">
                Last decoded: {lastRawDecoded}
              </p>
            )}
          </div>

          {/* Error Feedback */}
          {errorText && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <span>{errorText}</span>
            </div>
          )}

          {/* Primary Action Button */}
          <div className="mt-5">
            {isListeningActive || phase === 'requesting' ? (
              <button
                type="button"
                onClick={handleStopClick}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-500/15 px-5 py-3.5 text-base font-bold text-rose-100 transition-all hover:bg-rose-500/25 active:scale-[0.98]"
              >
                <MicOff className="h-5 w-5" />
                Stop Listening
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStartListening()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-3.5 text-base font-bold text-slate-950 shadow-[0_12px_32px_-8px_rgba(34,211,238,0.65)] transition-all hover:brightness-110 active:scale-[0.98]"
              >
                <Mic className="h-5 w-5" />
                Start Listening
              </button>
            )}
          </div>

          {/* Microphone Permission Explanation */}
          <div className="mt-5 rounded-2xl border border-slate-800/90 bg-slate-950/45 p-4 text-xs leading-relaxed text-slate-400">
            <div className="flex items-center gap-2 font-semibold text-slate-200">
              <ShieldCheck className="h-4 w-4 text-cyan-300" />
              <span>Why EchoMark asks for your microphone</span>
            </div>
            <p className="mt-1.5">
              Your phone listens solely for short ggwave attendance tones emitted by your teacher&apos;s
              speaker. Audio is decoded <strong className="text-slate-200">locally in your browser</strong>{' '}
              and is never recorded, stored, or uploaded. Voice noise cancellation is automatically
              disabled so the sound signal remains clear.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
