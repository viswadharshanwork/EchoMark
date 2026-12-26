import { ExternalLink, ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="mt-16 border-t border-cyan-300/10 bg-[#050b18]/60">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:px-6">
        <div className="flex flex-col gap-1">
          <p className="font-medium text-slate-300">
            EchoMark — Real-time acoustic classroom attendance built with Web Audio API &amp;{' '}
            <a
              href="https://github.com/ggerganov/ggwave"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-cyan-300 underline decoration-cyan-400/40 underline-offset-2 hover:text-cyan-200"
            >
              ggwave
              <ExternalLink className="h-3 w-3" />
            </a>
          </p>
          <p>
            Audio encoding/decoding powered by ggwave (Copyright &copy; 2020 Georgi Gerganov, MIT License).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/60 px-3 py-1 text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
            Mic audio stays on-device
          </span>
          <a
            href="/vendor/LICENSE-ggwave.txt"
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-slate-700/80 bg-slate-900/60 px-3 py-1 text-slate-300 transition-colors hover:border-cyan-400/40 hover:text-cyan-200"
          >
            MIT License
          </a>
        </div>
      </div>
    </footer>
  );
}
