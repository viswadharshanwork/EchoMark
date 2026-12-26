interface LogoProps {
  compact?: boolean;
}

export function Logo({ compact = false }: LogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 via-sky-500/15 to-blue-900/40 ring-1 ring-cyan-400/35 shadow-[0_0_24px_-6px_rgba(34,211,238,0.65)]">
        <svg viewBox="0 0 32 32" fill="none" className="h-5 w-5" aria-hidden="true">
          <rect x="4" y="12" width="3.5" height="8" rx="1.75" fill="#22d3ee" fillOpacity="0.65" />
          <rect x="9.5" y="7" width="3.5" height="18" rx="1.75" fill="#22d3ee" />
          <rect x="15" y="3.5" width="3.5" height="25" rx="1.75" fill="#a5f3fc" />
          <rect x="20.5" y="8.5" width="3.5" height="15" rx="1.75" fill="#38bdf8" />
          <rect x="26" y="12.5" width="3.5" height="7" rx="1.75" fill="#38bdf8" fillOpacity="0.65" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-lg font-extrabold tracking-tight text-white">
            Echo<span className="bg-gradient-to-r from-cyan-300 to-sky-400 bg-clip-text text-transparent">Mark</span>
          </span>
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-cyan-200/60">
            Acoustic Attendance
          </span>
        </div>
      )}
    </div>
  );
}
