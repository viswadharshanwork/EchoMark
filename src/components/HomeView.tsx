import {
  ArrowRight,
  AudioWaveform,
  CheckCircle2,
  Database,
  Lock,
  Radio,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { AppMode, DataBackendMode } from '../types/attendance';
import { WaveformVisualizer } from './WaveformVisualizer';

interface HomeViewProps {
  backendMode: DataBackendMode;
  onSelectMode: (mode: AppMode) => void;
}

export function HomeView({ backendMode, onSelectMode }: HomeViewProps) {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-8 pt-10 sm:px-6 sm:pt-16">
      {backendMode === 'demo' && (
        <div className="mb-8 flex flex-col gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 sm:items-center">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-300 sm:mt-0" />
            <p>
              <span className="font-semibold text-amber-200">Local Demonstration Mode active.</span>{' '}
              Real ggwave audio works immediately. Add Appwrite credentials in{' '}
              <code className="rounded bg-amber-950/70 px-1.5 py-0.5 font-mono text-xs text-amber-200">
                .env
              </code>{' '}
              to sync attendance between a laptop and phones.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-1 text-xs font-semibold text-amber-200">
            Browser Sync
          </span>
        </div>
      )}

      {/* Hero Section */}
      <section className="grid items-center gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-cyan-200">
            <AudioWaveform className="h-3.5 w-3.5 text-cyan-300" />
            <span>Powered by ggwave WebAssembly &amp; Web Audio API</span>
          </div>

          <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
            Classroom attendance,{' '}
            <span className="bg-gradient-to-r from-cyan-300 via-sky-300 to-blue-400 bg-clip-text text-transparent">
              verified by sound.
            </span>
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
            EchoMark broadcasts rotating attendance codes directly through your classroom speakers as
            compact acoustic chimes. Students tap once to listen, decode locally on-device, and mark
            themselves present in seconds—no QR projectors or shared Wi-Fi tricks required.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => onSelectMode('teacher')}
              className="group inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-400 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-[0_12px_32px_-8px_rgba(34,211,238,0.65)] transition-all hover:brightness-110 active:scale-[0.98]"
            >
              <Radio className="h-4 w-4" />
              <span>Open Teacher Dashboard</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>

            <button
              type="button"
              onClick={() => onSelectMode('student')}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-cyan-300/25 bg-slate-900/70 px-6 py-3.5 text-sm font-semibold text-cyan-100 transition-all hover:border-cyan-300/50 hover:bg-slate-800/80 active:scale-[0.98]"
            >
              <Smartphone className="h-4 w-4 text-cyan-300" />
              <span>Student Check-In</span>
            </button>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs font-medium text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-cyan-400" />
              Rotating anti-proxy codes
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-4 w-4 text-cyan-400" />
              Audio never leaves the device
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Database className="h-4 w-4 text-cyan-400" />
              {backendMode === 'appwrite' ? 'Appwrite Realtime synced' : 'Demo mode + Appwrite ready'}
            </span>
          </div>
        </div>

        {/* Hero Visual Card */}
        <div className="lg:col-span-5">
          <div className="glass-card-strong relative overflow-hidden rounded-3xl p-6 sm:p-7">
            <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-cyan-400/15 blur-3xl" />
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-300" />
                </span>
                Acoustic Frame Preview
              </span>
              <span className="rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-cyan-200">
                AUDIBLE_FAST
              </span>
            </div>

            <div className="mt-5 rounded-2xl border border-slate-700/70 bg-slate-950/70 px-4 py-3">
              <WaveformVisualizer analyser={null} active mode="transmit" height={116} />
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Frame Payload
                </p>
                <p className="mt-1 font-mono text-sm font-bold text-cyan-200">EM|K7P2|482913</p>
              </div>
              <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Chime Duration
                </p>
                <p className="mt-1 font-mono text-sm font-bold text-white">~1.58s &middot; 14B</p>
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-slate-400">
              Reed-Solomon error correction via ggwave keeps 14-byte attendance frames resilient even
              across noisy lecture halls and laptop speakers.
            </p>
          </div>
        </div>
      </section>

      {/* Role Cards */}
      <section className="mt-14 grid gap-6 md:grid-cols-2">
        <button
          type="button"
          onClick={() => onSelectMode('teacher')}
          className="glass-card group flex flex-col items-start rounded-3xl p-6 text-left transition-all hover:border-cyan-400/40 hover:bg-slate-900/90 sm:p-7"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-400/15 text-cyan-300 ring-1 ring-cyan-400/30">
            <Radio className="h-6 w-6" />
          </div>
          <h2 className="mt-5 text-xl font-bold text-white">Teacher Broadcast Console</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Create a class session, control audible or ultrasound ggwave chimes, watch rotating
            session codes, monitor live arrivals, and export attendance as CSV.
          </p>
          <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-300 transition-transform group-hover:translate-x-1">
            Launch Dashboard
            <ArrowRight className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectMode('student')}
          className="glass-card group flex flex-col items-start rounded-3xl p-6 text-left transition-all hover:border-sky-400/40 hover:bg-slate-900/90 sm:p-7"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-400/15 text-sky-300 ring-1 ring-sky-400/30">
            <Smartphone className="h-6 w-6" />
          </div>
          <h2 className="mt-5 text-xl font-bold text-white">Student Mobile Check-In</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Designed for phones. Enter your name and roll number, grant microphone access once, and
            let EchoMark verify the live acoustic code automatically.
          </p>
          <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-sky-300 transition-transform group-hover:translate-x-1">
            Open Check-In Page
            <ArrowRight className="h-4 w-4" />
          </span>
        </button>
      </section>

      {/* How It Works */}
      <section className="mt-14">
        <h2 className="text-lg font-bold text-white">How EchoMark Works</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {[
            {
              step: '01',
              title: 'Broadcast Acoustic Code',
              desc: 'Teacher creates a session and emits a rotating 6-digit code encoded as a 14-byte ggwave FSK sound frame.',
              icon: Volume2,
            },
            {
              step: '02',
              title: 'Decode Locally on Phone',
              desc: 'Student devices capture raw mic audio (processing disabled) and decode the chime entirely inside WebAssembly.',
              icon: AudioWaveform,
            },
            {
              step: '03',
              title: 'Instant Verified Roster',
              desc: 'Codes are validated against the active session window and synced live to the teacher dashboard via Appwrite.',
              icon: ShieldCheck,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="glass-card rounded-2xl p-5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-cyan-300">{item.step}</span>
                  <Icon className="h-4 w-4 text-cyan-300/80" />
                </div>
                <h3 className="mt-3 text-base font-semibold text-white">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
