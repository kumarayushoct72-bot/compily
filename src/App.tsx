import React, { useEffect, useState } from 'react';
import { Menu, Search, X } from 'lucide-react';
import type { AccentTheme, AppView, CompilerLanguage, PhysicsMode } from './types';
import { PhysicsArena } from './components/PhysicsArena';
import { AnalyticsView } from './components/AnalyticsView';
import { UsersView } from './components/UsersView';
import { CompilerStudio } from './components/CompilerStudio';
import { InsightsView } from './components/InsightsView';
import { CommandPalette } from './components/CommandPalette';
import { PWAInstallControl } from './components/PWAInstallControl';
import { OfflineIndicator } from './components/OfflineIndicator';
import { soundEngine } from './utils/sound';

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'arena', label: 'Arena' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'users', label: 'Users' },
  { id: 'compiler', label: 'Compiler' },
  { id: 'insights', label: 'Insights' },
];

export default function App() {
  const [view, setView] = useState<AppView>('arena');
  const [compilerLang, setCompilerLang] = useState<CompilerLanguage>('python');
  const [physicsMode, setPhysicsMode] = useState<PhysicsMode>('orbit');
  const [accentTheme, setAccentTheme] = useState<AccentTheme>('cyan');
  const [shockwaveNonce, setShockwaveNonce] = useState(0);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [aiFocusPrompt, setAiFocusPrompt] = useState('');

  useEffect(() => {
    soundEngine.enabled = audioEnabled;
  }, [audioEnabled]);

  // Global Cmd/Ctrl + K shortcut for Search & Voice Command Palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleNavigate = (nextView: AppView, lang?: CompilerLanguage) => {
    soundEngine.playClick();
    if (lang) setCompilerLang(lang);
    setView(nextView);
    setMobileMenuOpen(false);
  };

  const handleTriggerShockwave = () => {
    setShockwaveNonce((n) => n + 1);
  };

  const handleAskAi = (prompt: string) => {
    setAiFocusPrompt(prompt);
    setView('insights');
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#05070e] text-slate-100">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 border-b border-slate-800/80 bg-[#05070e]/95 px-4 sm:px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single wordmark */}
        <button
          type="button"
          onClick={() => handleNavigate('arena')}
          className="font-display text-xl font-bold tracking-wider text-white neon-text-cyan whitespace-nowrap shrink-0 cursor-pointer"
        >
          Kinetix
        </button>

        {/* Zone 2: 5 clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-cyan-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-cyan-400 shadow-[0_0_10px_#00e5ff]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary action (Search & Voice) + compact Install trigger + mobile menu */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallControl compact />
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setPaletteOpen(true);
            }}
            className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#0b101b] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/50 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="h-3.5 w-3.5 text-cyan-300" />
            <span className="hidden sm:inline">Search &amp; Voice</span>
            <kbd className="hidden lg:inline font-mono text-[10px] text-slate-500">⌘K</kbd>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden rounded-lg border border-slate-800 bg-[#0b101b] p-2 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          className="md:hidden border-b border-slate-800 bg-[#0b101b] px-4 py-3 flex flex-col gap-1 z-30"
          aria-label="Mobile"
        >
          {NAV_ITEMS.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors cursor-pointer ${
                  active ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-300 hover:bg-slate-800/60'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <div className="pt-2 mt-1 border-t border-slate-800">
            <PWAInstallControl />
          </div>
        </nav>
      )}

      {/* Active Workspace Viewport */}
      <main className="flex-1">
        {view === 'arena' && (
          <PhysicsArena
            physicsMode={physicsMode}
            onModeChange={setPhysicsMode}
            accentTheme={accentTheme}
            onThemeChange={setAccentTheme}
            shockwaveNonce={shockwaveNonce}
            onTriggerShockwave={handleTriggerShockwave}
            audioEnabled={audioEnabled}
            onToggleAudio={() => setAudioEnabled((a) => !a)}
            onNavigate={(next) => handleNavigate(next)}
          />
        )}

        {view === 'analytics' && <AnalyticsView onNavigate={handleNavigate} />}

        {view === 'users' && <UsersView />}

        {view === 'compiler' && <CompilerStudio initialLanguage={compilerLang} />}

        {view === 'insights' && (
          <InsightsView
            initialFocus={aiFocusPrompt}
            onNavigate={handleNavigate}
            onPhysicsMode={setPhysicsMode}
          />
        )}
      </main>

      {/* Global Search & Voice Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={handleNavigate}
        onPhysicsMode={setPhysicsMode}
        onShockwave={handleTriggerShockwave}
        onAskAi={handleAskAi}
      />

      {/* Offline Connectivity Banner */}
      <OfflineIndicator />
    </div>
  );
}
