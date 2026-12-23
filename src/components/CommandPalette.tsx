import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Mic,
  MicOff,
  X,
  ArrowRight,
  Cpu,
  BarChart3,
  Users,
  Code2,
  Lightbulb,
  Zap,
} from 'lucide-react';
import type { AppView, CompilerLanguage, PhysicsMode, SearchResultItem } from '../types';
import { LANGUAGES } from '../data/templates';
import { soundEngine } from '../utils/sound';

interface SpeechRecognitionAlternative {
  transcript: string;
}
interface SpeechRecognitionResult {
  isFinal: boolean;
  0: SpeechRecognitionAlternative;
}
interface SpeechRecognitionEvent extends Event {
  results: ArrayLike<SpeechRecognitionResult>;
}
interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEvent) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (view: AppView, lang?: CompilerLanguage) => void;
  onPhysicsMode: (mode: PhysicsMode) => void;
  onShockwave: () => void;
  onAskAi: (prompt: string) => void;
}

const STATIC_ACTIONS: SearchResultItem[] = [
  { id: 'nav-arena', type: 'view', title: '3D Physics Arena', subtitle: 'Interactive reactor, gravity, and neon glow', targetView: 'arena' },
  { id: 'nav-analytics', type: 'view', title: 'Live Analytics', subtitle: 'Real-time CPU, memory, and compile telemetry', targetView: 'analytics' },
  { id: 'nav-users', type: 'view', title: 'User Management', subtitle: 'Manage roles, active status, and CSV exports', targetView: 'users' },
  { id: 'nav-compiler', type: 'view', title: 'Compiler Studio', subtitle: 'Run Python, C++, C, Java, JS, and TypeScript', targetView: 'compiler' },
  { id: 'nav-insights', type: 'view', title: 'AI Recommendations', subtitle: 'Generate insights from live system telemetry', targetView: 'insights' },
  { id: 'cmd-shock', type: 'command', title: 'Trigger Shockwave', subtitle: 'Fire radial impulse across 3D physics arena', targetView: 'arena' },
  { id: 'cmd-vortex', type: 'command', title: 'Vortex Mode', subtitle: 'Switch physics arena to helical swirl', targetView: 'arena', physicsMode: 'vortex' },
  { id: 'cmd-gravity', type: 'command', title: 'Gravity Mode', subtitle: 'Enable downward bounce physics in arena', targetView: 'arena', physicsMode: 'gravity' },
  { id: 'cmd-orbit', type: 'command', title: 'Orbit Mode', subtitle: 'Restore Keplerian orbital equilibrium', targetView: 'arena', physicsMode: 'orbit' },
  ...LANGUAGES.map((l) => ({
    id: `lang-${l.id}`,
    type: 'language' as const,
    title: `${l.label} Compiler`,
    subtitle: `Open ${l.versionHint} workspace`,
    targetView: 'compiler' as AppView,
    language: l.id,
  })),
];

function iconFor(item: SearchResultItem) {
  if (item.type === 'command') return <Zap className="h-4 w-4 text-cyan-300" />;
  if (item.type === 'language' || item.type === 'compile') return <Code2 className="h-4 w-4 text-violet-300" />;
  if (item.type === 'user') return <Users className="h-4 w-4 text-emerald-300" />;
  if (item.targetView === 'analytics') return <BarChart3 className="h-4 w-4 text-cyan-300" />;
  if (item.targetView === 'insights') return <Lightbulb className="h-4 w-4 text-amber-300" />;
  if (item.targetView === 'users') return <Users className="h-4 w-4 text-emerald-300" />;
  if (item.targetView === 'compiler') return <Code2 className="h-4 w-4 text-violet-300" />;
  return <Cpu className="h-4 w-4 text-cyan-300" />;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  onPhysicsMode,
  onShockwave,
  onAskAi,
}) => {
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState<SearchResultItem[]>([]);
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    if (open) {
      setVoiceStatus(null);
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      recognitionRef.current?.stop();
      setListening(false);
    }
  }, [open]);

  // Query backend search endpoint
  useEffect(() => {
    if (!open) return;
    let active = true;
    const id = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        if (!res.ok) return;
        const json = (await res.json()) as { results?: SearchResultItem[] };
        if (active) setRemoteResults(json.results || []);
      } catch {
        // Keep local results functional
      }
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(id);
    };
  }, [query, open]);

  const executeVoiceCommand = (transcript: string): boolean => {
    const t = transcript.toLowerCase().trim();
    if (!t) return false;

    if (t.includes('shockwave') || t.includes('pulse') || t.includes('blast')) {
      onNavigate('arena');
      onShockwave();
      onClose();
      return true;
    }
    if (t.includes('vortex')) {
      onNavigate('arena');
      onPhysicsMode('vortex');
      onClose();
      return true;
    }
    if (t.includes('gravity')) {
      onNavigate('arena');
      onPhysicsMode('gravity');
      onClose();
      return true;
    }
    if (t.includes('explode') || t.includes('burst')) {
      onNavigate('arena');
      onPhysicsMode('explode');
      onClose();
      return true;
    }
    if (t.includes('orbit')) {
      onNavigate('arena');
      onPhysicsMode('orbit');
      onClose();
      return true;
    }
    if (t.includes('python')) {
      onNavigate('compiler', 'python');
      onClose();
      return true;
    }
    if (t.includes('c++') || t.includes('cpp') || t.includes('c plus plus')) {
      onNavigate('compiler', 'cpp');
      onClose();
      return true;
    }
    if (t.includes('java') && !t.includes('javascript')) {
      onNavigate('compiler', 'java');
      onClose();
      return true;
    }
    if (t.includes('javascript') || t.includes('node')) {
      onNavigate('compiler', 'javascript');
      onClose();
      return true;
    }
    if (t.includes('typescript')) {
      onNavigate('compiler', 'typescript');
      onClose();
      return true;
    }
    if (/\bc compiler\b|\bopen c\b|\bswitch to c\b/.test(t)) {
      onNavigate('compiler', 'c');
      onClose();
      return true;
    }
    if (t.includes('compiler') || t.includes('code')) {
      onNavigate('compiler');
      onClose();
      return true;
    }
    if (t.includes('analytics') || t.includes('dashboard') || t.includes('metrics')) {
      onNavigate('analytics');
      onClose();
      return true;
    }
    if (t.includes('user') || t.includes('team')) {
      onNavigate('users');
      onClose();
      return true;
    }
    if (t.includes('arena') || t.includes('3d') || t.includes('physics')) {
      onNavigate('arena');
      onClose();
      return true;
    }
    if (t.startsWith('ask ai') || t.includes('recommend')) {
      const prompt = t.replace(/^ask ai\s*/i, '').trim() || transcript;
      onAskAi(prompt);
      onClose();
      return true;
    }
    return false;
  };

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceStatus('Voice recognition is not supported in this browser. Try typing a command instead.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.onresult = (e: SpeechRecognitionEvent) => {
        const res = e.results[e.results.length - 1];
        const transcript = res?.[0]?.transcript || '';
        setQuery(transcript);
        if (res?.isFinal) {
          const matched = executeVoiceCommand(transcript);
          if (matched) {
            setVoiceStatus(`Executed: "${transcript}"`);
          } else {
            setVoiceStatus(`Heard: "${transcript}" — select a match or ask AI.`);
          }
        }
      };
      rec.onerror = (e) => {
        setVoiceStatus(
          e.error === 'not-allowed'
            ? 'Microphone access denied. Enable microphone permission in your browser.'
            : `Voice error: ${e.error || 'unknown'}.`,
        );
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      soundEngine.playVoiceStart();
      setVoiceStatus('Listening... say "open Python compiler", "vortex mode", "analytics", or "ask AI..."');
      setListening(true);
      rec.start();
    } catch {
      setVoiceStatus('Could not start voice recognition.');
      setListening(false);
    }
  };

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filteredStatic = STATIC_ACTIONS.filter(
    (item) => !q || item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q),
  );
  const combined: SearchResultItem[] = [
    ...filteredStatic,
    ...remoteResults.filter((r) => !filteredStatic.some((s) => s.id === r.id)),
  ].slice(0, 12);

  const handleSelect = (item: SearchResultItem) => {
    soundEngine.playClick();
    if (item.id === 'cmd-shock') {
      onNavigate('arena');
      onShockwave();
    } else if (item.physicsMode) {
      onNavigate('arena');
      onPhysicsMode(item.physicsMode);
    } else {
      onNavigate(item.targetView, item.language);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 pt-[10vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-700/80 bg-[#0b101b] shadow-2xl shadow-cyan-950/30"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search + Voice input bar */}
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3.5">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((i) => Math.min(combined.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                if (combined[selectedIndex]) {
                  handleSelect(combined[selectedIndex]);
                } else if (query.trim()) {
                  onAskAi(query.trim());
                  onClose();
                }
              }
            }}
            placeholder="Search views, users, compilers, or speak a command..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />

          <button
            type="button"
            onClick={toggleVoice}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              listening
                ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/50'
                : 'bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25'
            }`}
            aria-label={listening ? 'Stop voice command' : 'Start voice command'}
          >
            {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            <span>{listening ? 'Stop' : 'Voice'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Voice status banner */}
        {voiceStatus && (
          <div className="flex items-center justify-between border-b border-slate-800/80 bg-[#070b14] px-4 py-2 text-xs text-cyan-200">
            <span>{voiceStatus}</span>
            {listening && (
              <div className="flex items-center gap-0.5 h-3" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    className="w-0.5 rounded-full bg-cyan-400"
                    style={{ height: `${6 + ((bar * 5) % 9)}px` }}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Search results list */}
        <div className="max-h-[380px] overflow-y-auto p-2">
          {combined.length > 0 ? (
            combined.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => handleSelect(item)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors cursor-pointer ${
                  idx === selectedIndex ? 'bg-slate-800/80 text-white' : 'text-slate-300 hover:bg-slate-800/45'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-700/70 bg-[#05070e]">
                    {iconFor(item)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{item.title}</p>
                    <p className="text-xs text-slate-400 truncate">{item.subtitle}</p>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              </button>
            ))
          ) : (
            <div className="p-6 text-center">
              <p className="text-sm text-slate-400">No direct matches for &ldquo;{query}&rdquo;.</p>
              <button
                type="button"
                onClick={() => {
                  onAskAi(query.trim());
                  onClose();
                }}
                className="neon-btn-primary mt-3 rounded-md px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Ask AI Advisor
              </button>
            </div>
          )}

          {query.trim() && (
            <button
              type="button"
              onClick={() => {
                onAskAi(query.trim());
                onClose();
              }}
              className="mt-1 flex w-full items-center justify-between rounded-lg border border-cyan-500/25 bg-cyan-950/20 px-3 py-2.5 text-left text-xs text-cyan-200 hover:bg-cyan-950/40 cursor-pointer"
            >
              <span>Ask AI recommendations about &ldquo;{query.trim()}&rdquo;</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          )}
        </div>

        {/* Quiet keyboard footer */}
        <div className="flex items-center justify-between border-t border-slate-800/80 px-4 py-2 text-xs text-slate-500">
          <span>Try voice: &ldquo;Vortex mode&rdquo; · &ldquo;Open C++&rdquo; · &ldquo;Analytics&rdquo;</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
};
