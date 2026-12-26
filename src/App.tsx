import { useEffect, useState } from 'react';
import { Footer } from './components/Footer';
import { HomeView } from './components/HomeView';
import { Navbar } from './components/Navbar';
import { StudentView } from './components/StudentView';
import { TeacherDashboard } from './components/TeacherDashboard';
import { getBackendMode } from './lib/storage';
import type { AppMode } from './types/attendance';

function getInitialMode(): AppMode {
  if (typeof window === 'undefined') return 'home';
  const param = new URLSearchParams(window.location.search).get('mode');
  if (param === 'teacher' || param === 'student') return param;
  return 'home';
}

export default function App() {
  const [mode, setMode] = useState<AppMode>(getInitialMode);
  const backendMode = getBackendMode();

  // Keep URL query parameter synchronized so links like ?mode=student work seamlessly
  useEffect(() => {
    const url = new URL(window.location.href);
    if (mode === 'home') {
      url.searchParams.delete('mode');
    } else {
      url.searchParams.set('mode', mode);
    }
    window.history.replaceState({}, '', url.toString());
  }, [mode]);

  useEffect(() => {
    const onPopState = () => {
      setMode(getInitialMode());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleOpenStudentTab = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'student');
    window.open(url.toString(), '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="bg-grid-pattern flex min-h-screen flex-col">
      <Navbar mode={mode} backendMode={backendMode} onChangeMode={setMode} />

      <main className="flex-1">
        {mode === 'home' && <HomeView backendMode={backendMode} onSelectMode={setMode} />}
        {mode === 'teacher' && (
          <TeacherDashboard
            backendMode={backendMode}
            onOpenStudentTab={handleOpenStudentTab}
          />
        )}
        {mode === 'student' && <StudentView backendMode={backendMode} />}
      </main>

      <Footer />
    </div>
  );
}
