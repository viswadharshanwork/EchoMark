import { Database, Radio, Smartphone, Sparkles } from 'lucide-react';
import type { AppMode, DataBackendMode } from '../types/attendance';
import { Logo } from './Logo';

interface NavbarProps {
  mode: AppMode;
  backendMode: DataBackendMode;
  onChangeMode: (mode: AppMode) => void;
}

export function Navbar({ mode, backendMode, onChangeMode }: NavbarProps) {
  const navItems: Array<{ id: AppMode; label: string; icon?: typeof Radio }> = [
    { id: 'home', label: 'Overview' },
    { id: 'teacher', label: 'Teacher', icon: Radio },
    { id: 'student', label: 'Student', icon: Smartphone },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-cyan-300/10 bg-[#050b18]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => onChangeMode('home')}
          className="rounded-xl text-left transition-opacity hover:opacity-90"
          aria-label="EchoMark home"
        >
          <Logo />
        </button>

        <nav
          className="flex items-center gap-1 rounded-full border border-slate-700/70 bg-slate-900/70 p-1"
          aria-label="Primary navigation"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeMode(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all sm:px-4 sm:text-sm ${
                  active
                    ? 'bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 shadow-[0_0_20px_-4px_rgba(34,211,238,0.65)]'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          {backendMode === 'appwrite' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-200">
              <Database className="h-3.5 w-3.5 text-emerald-300" />
              Appwrite Live
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-200"
              title="Appwrite environment variables are not configured. Data is stored locally in this browser."
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Local Demo Mode
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
