import React, { useEffect, useState, useCallback } from 'react';
import { Sparkles, ArrowRight, Mic, MicOff, RefreshCw, AlertTriangle } from 'lucide-react';
import type { AiRecommendation, AppView, CompilerLanguage, PhysicsMode } from '../types';
import { soundEngine } from '../utils/sound';

interface InsightsViewProps {
  initialFocus?: string;
  onNavigate: (view: AppView, lang?: CompilerLanguage) => void;
  onPhysicsMode: (mode: PhysicsMode) => void;
}

const PRIORITY_STYLE: Record<AiRecommendation['priority'], string> = {
  High: 'text-rose-300',
  Medium: 'text-amber-300',
  Low: 'text-emerald-300',
};

const QUICK_FOCUSES = [
  'Compiler speed & errors',
  'Memory & CPU efficiency',
  'Team roles & governance',
  'C++ and Python workflows',
];

export const InsightsView: React.FC<InsightsViewProps> = ({
  initialFocus = '',
  onNavigate,
  onPhysicsMode,
}) => {
  const [focus, setFocus] = useState(initialFocus);
  const [items, setItems] = useState<AiRecommendation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  const generate = useCallback(async (customFocus?: string) => {
    const query = (customFocus ?? focus).trim();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ focus: query }),
      });
      const json = (await res.json()) as { recommendations?: AiRecommendation[]; error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setItems(json.recommendations ?? []);
      soundEngine.playSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI advisor.');
    } finally {
      setLoading(false);
    }
  }, [focus]);

  useEffect(() => {
    if (initialFocus) {
      setFocus(initialFocus);
      void generate(initialFocus);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFocus]);

  const handleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        start: () => void;
        onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        start: () => void;
        onresult: ((e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setError('Voice dictation is not supported in this browser.');
      return;
    }
    const rec = new Rec();
    rec.lang = 'en-US';
    soundEngine.playVoiceStart();
    setListening(true);
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setFocus(transcript);
        void generate(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  return (
    <div className="mx-auto max-w-[1260px] px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            Live Telemetry Advisor · Powered by Gemini
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold text-white">AI Recommendations</h1>
        </div>
      </div>

      {/* Prompt bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void generate();
        }}
        className="rounded-xl border border-slate-800/90 bg-[#0b101b] p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <input
              type="text"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              placeholder="Ask for optimization ideas, compiler tips, or team governance insights..."
              className="w-full rounded-lg border border-slate-700/80 bg-[#05070e] pl-4 pr-11 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={handleVoiceInput}
              className={`absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1.5 cursor-pointer ${
                listening ? 'text-rose-400' : 'text-slate-400 hover:text-cyan-300'
              }`}
              title="Dictate focus prompt"
              aria-label="Dictate focus prompt"
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="neon-btn-primary flex items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            <span>{loading ? 'Analyzing...' : 'Generate Recommendations'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">Focus topics:</span>
          {QUICK_FOCUSES.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => {
                setFocus(topic);
                void generate(topic);
              }}
              className="rounded-md border border-slate-800 bg-[#05070e] px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-400/50 hover:text-white transition-colors cursor-pointer"
            >
              {topic}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/35 bg-rose-950/25 p-5 text-sm text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Could not generate recommendations</p>
            <p className="mt-1 text-xs text-rose-300/90">{error}</p>
          </div>
        </div>
      )}

      {/* Results grid */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-44 rounded-xl border border-slate-800 bg-[#0b101b] p-6 animate-pulse" />
          ))}
        </div>
      ) : items.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {items.map((rec) => (
            <article
              key={rec.id}
              className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0b101b] p-6 hover:border-cyan-500/35 transition-colors"
            >
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span>{rec.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className={PRIORITY_STYLE[rec.priority]}>{rec.priority} Priority</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-300">{rec.impactMetric}</span>
                </div>
                <h2 className="font-display mt-2.5 text-lg font-semibold text-white">
                  {rec.title}
                </h2>
                <p className="mt-2 text-sm text-slate-400 leading-relaxed">{rec.summary}</p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-800/70 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    if (rec.targetPhysicsMode) {
                      onPhysicsMode(rec.targetPhysicsMode);
                    }
                    onNavigate(rec.targetView, rec.targetLanguage);
                  }}
                  className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  <span>{rec.actionLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800/80 bg-[#0b101b] p-12 text-center">
          <p className="font-display text-lg font-semibold text-white">
            Ready to Analyze Your Live Workspace
          </p>
          <p className="mt-2 mx-auto max-w-md text-sm text-slate-400">
            Generate prioritized recommendations grounded in current memory load, user status, and compiler runtimes.
          </p>
          <button
            type="button"
            onClick={() => void generate()}
            className="neon-btn-primary mt-5 inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-xs font-semibold cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Run First Analysis</span>
          </button>
        </div>
      )}
    </div>
  );
};
