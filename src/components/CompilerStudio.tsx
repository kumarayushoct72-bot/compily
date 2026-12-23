import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Copy,
  Check,
  Download,
  Trash2,
  Sparkles,
  Loader2,
  Terminal,
  ArrowLeftRight,
} from 'lucide-react';
import type {
  CodeAnalysisResult,
  CompileRecord,
  CompileResult,
  CompilerLanguage,
} from '../types';
import {
  CODE_TEMPLATES,
  LANGUAGES,
  PRESET_LABELS,
  type PresetKey,
} from '../data/templates';
import { soundEngine } from '../utils/sound';

interface CompilerStudioProps {
  initialLanguage?: CompilerLanguage;
}

export const CompilerStudio: React.FC<CompilerStudioProps> = ({ initialLanguage = 'python' }) => {
  const [language, setLanguage] = useState<CompilerLanguage>(initialLanguage);
  const [buffers, setBuffers] = useState<Record<CompilerLanguage, string>>(() => ({
    python: CODE_TEMPLATES.python.hello,
    cpp: CODE_TEMPLATES.cpp.hello,
    c: CODE_TEMPLATES.c.hello,
    java: CODE_TEMPLATES.java.hello,
    javascript: CODE_TEMPLATES.javascript.hello,
    typescript: CODE_TEMPLATES.typescript.hello,
  }));
  const [stdin, setStdin] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CompileResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [outputTab, setOutputTab] = useState<'console' | 'stdin' | 'history' | 'ai'>('console');
  const [history, setHistory] = useState<CompileRecord[]>([]);

  // AI Code Advisor state
  const [aiMode, setAiMode] = useState<'optimize' | 'explain' | 'debug' | 'convert'>('optimize');
  const [convertTarget, setConvertTarget] = useState<CompilerLanguage>('cpp');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<CodeAnalysisResult | null>(null);

  const gutterRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setLanguage(initialLanguage);
  }, [initialLanguage]);

  const loadHistory = async () => {
    try {
      const res = await fetch('/api/analytics');
      if (!res.ok) return;
      const json = (await res.json()) as { recentCompiles?: CompileRecord[] };
      if (Array.isArray(json.recentCompiles)) setHistory(json.recentCompiles);
    } catch {
      // Non-fatal
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const code = buffers[language];
  const langMeta = LANGUAGES.find((l) => l.id === language) || LANGUAGES[0];
  const lineCount = code.split('\n').length;

  const setCode = (next: string) => {
    setBuffers((prev) => ({ ...prev, [language]: next }));
  };

  const applyPreset = (preset: PresetKey) => {
    soundEngine.playClick();
    setCode(CODE_TEMPLATES[language][preset]);
  };

  const handleRun = async () => {
    if (running || !code.trim()) return;
    soundEngine.playClick();
    setRunning(true);
    setRunError(null);
    setOutputTab('console');
    try {
      const res = await fetch('/api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, code, stdin }),
      });
      const json = (await res.json()) as CompileResult & { error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setResult(json);
      if (json.exitCode === 0) soundEngine.playSuccess();
      if (json.record) {
        setHistory((prev) => [json.record!, ...prev].slice(0, 12));
      }
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleAnalyze = async (modeOverride?: 'optimize' | 'explain' | 'debug' | 'convert') => {
    const mode = modeOverride || aiMode;
    setAiMode(mode);
    setOutputTab('ai');
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/analyze-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          code,
          mode,
          targetLanguage: mode === 'convert' ? convertTarget : undefined,
        }),
      });
      const json = (await res.json()) as CodeAnalysisResult & { error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setAnalysis(json);
      soundEngine.playSuccess();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      soundEngine.playClick();
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownload = () => {
    soundEngine.playClick();
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `main.${langMeta.extension}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleRun();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const indent = language === 'python' ? '    ' : '  ';
      const next = code.slice(0, start) + indent + code.slice(end);
      setCode(next);
      window.requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + indent.length;
      });
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6 flex flex-col gap-5 min-h-[calc(100vh-64px)]">
      {/* Header & Language Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            Multi-Language Compiler Studio · {langMeta.versionHint} · Cmd/Ctrl + Enter to run
          </p>
          <h1 className="font-display mt-1 text-2xl sm:text-3xl font-bold text-white">
            Compile &amp; Execute
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#0b101b] p-1 border border-slate-800">
            {LANGUAGES.map((l) => {
              const active = l.id === language;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setLanguage(l.id);
                    setRunError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-800 text-white ring-1 ring-cyan-400/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {l.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 items-stretch">
        {/* Left: Code Editor */}
        <div className="lg:col-span-7 flex flex-col rounded-xl border border-slate-800/90 bg-[#0b101b] overflow-hidden min-h-[480px]">
          {/* Editor Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-xs text-slate-300 mr-2">main.{langMeta.extension}</span>
              {PRESET_LABELS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key)}
                  className="rounded px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-cyan-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                title="Copy code"
                aria-label="Copy code"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                title="Download source"
                aria-label="Download source"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCode('')}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
                title="Clear editor"
                aria-label="Clear editor"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleRun()}
                disabled={running || !code.trim()}
                className="neon-btn-primary ml-1 flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                <span>{running ? 'Running...' : 'Run Code'}</span>
              </button>
            </div>
          </div>

          {/* Code area with line numbers */}
          <div className="relative flex flex-1 bg-[#060912] overflow-hidden">
            <div
              ref={gutterRef}
              aria-hidden="true"
              className="w-12 shrink-0 select-none overflow-hidden border-r border-slate-800/70 bg-[#070b15] py-4 pr-3 text-right font-mono text-xs leading-6 text-slate-600 tabular-nums"
            >
              {Array.from({ length: lineCount }).map((_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={handleKeyDown}
              onScroll={(e) => {
                if (gutterRef.current) {
                  gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                }
              }}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-label={`${langMeta.label} source code editor`}
              className="flex-1 resize-none bg-transparent py-4 px-4 font-mono text-xs sm:text-[13px] leading-6 text-slate-100 focus:outline-none overflow-auto whitespace-pre"
            />
          </div>

          {/* AI quick action bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 bg-[#0b101b] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleAnalyze('optimize')}
                disabled={aiLoading}
                className="flex items-center gap-1.5 rounded-md border border-slate-700/70 bg-[#05070e] px-2.5 py-1.5 text-xs text-cyan-200 hover:border-cyan-400/50 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Optimize</span>
              </button>
              <button
                type="button"
                onClick={() => void handleAnalyze('debug')}
                disabled={aiLoading}
                className="rounded-md border border-slate-700/70 bg-[#05070e] px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-400/50 cursor-pointer whitespace-nowrap"
              >
                Debug
              </button>
              <button
                type="button"
                onClick={() => void handleAnalyze('explain')}
                disabled={aiLoading}
                className="rounded-md border border-slate-700/70 bg-[#05070e] px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-400/50 cursor-pointer whitespace-nowrap"
              >
                Explain
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={convertTarget}
                onChange={(e) => setConvertTarget(e.target.value as CompilerLanguage)}
                className="rounded-md border border-slate-700 bg-[#05070e] px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
                aria-label="Target conversion language"
              >
                {LANGUAGES.filter((l) => l.id !== language).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleAnalyze('convert')}
                disabled={aiLoading}
                className="flex items-center gap-1 rounded-md border border-violet-500/40 bg-violet-950/30 px-2.5 py-1 text-xs text-violet-200 hover:bg-violet-900/40 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Convert</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Output Console / Stdin / History / AI Advisor */}
        <div className="lg:col-span-5 flex flex-col rounded-xl border border-slate-800/90 bg-[#0b101b] overflow-hidden min-h-[480px]">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-2">
            <div className="flex items-center gap-1">
              {([
                { id: 'console', label: 'Console' },
                { id: 'stdin', label: 'Stdin' },
                { id: 'ai', label: 'AI Advisor' },
                { id: 'history', label: 'History' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOutputTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    outputTab === tab.id
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {result && outputTab === 'console' && (
              <span className="font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap">
                {result.durationMs} ms ·{' '}
                <span className={result.exitCode === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  Exit {result.exitCode}
                </span>
              </span>
            )}
          </div>

          <div className="flex-1 overflow-auto bg-[#060912] p-4 font-mono text-xs leading-6">
            {outputTab === 'console' && (
              <>
                {runError && (
                  <div className="rounded-lg border border-rose-500/35 bg-rose-950/30 p-3 text-rose-200 font-sans text-xs">
                    {runError}
                  </div>
                )}

                {!result && !runError && !running && (
                  <div className="flex h-full flex-col items-center justify-center text-center text-slate-500 font-sans">
                    <Terminal className="h-8 w-8 mb-3 opacity-40" />
                    <p className="text-sm text-slate-400">Ready to compile {langMeta.label}</p>
                    <p className="mt-1 text-xs">Click Run Code or press Cmd/Ctrl + Enter</p>
                  </div>
                )}

                {running && (
                  <div className="flex items-center gap-2 text-cyan-300">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Executing {langMeta.label} in isolated sandbox...</span>
                  </div>
                )}

                {result && !running && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-sans pb-2 border-b border-slate-800/80">
                      <span>Engine: {result.engine}</span>
                      {result.note && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300">{result.note}</span>
                        </>
                      )}
                    </div>

                    {result.stdout && (
                      <div>
                        <p className="text-[11px] text-slate-500 font-sans mb-1">Standard Output</p>
                        <pre className="whitespace-pre-wrap break-words text-emerald-200">
                          {result.stdout}
                        </pre>
                      </div>
                    )}

                    {result.stderr && (
                      <div>
                        <p className="text-[11px] text-rose-400 font-sans mb-1">Diagnostics / Error</p>
                        <pre className="whitespace-pre-wrap break-words text-rose-300">
                          {result.stderr}
                        </pre>
                      </div>
                    )}

                    {!result.stdout && !result.stderr && (
                      <p className="text-slate-500 font-sans">Program exited with no output.</p>
                    )}
                  </div>
                )}
              </>
            )}

            {outputTab === 'stdin' && (
              <div className="h-full flex flex-col font-sans">
                <p className="text-xs text-slate-400 mb-2">
                  Provide optional standard input passed to the program on execution.
                </p>
                <textarea
                  value={stdin}
                  onChange={(e) => setStdin(e.target.value)}
                  placeholder="Enter stdin lines here..."
                  className="flex-1 w-full rounded-lg border border-slate-800 bg-[#0b101b] p-3 font-mono text-xs text-slate-100 focus:outline-none focus:border-cyan-400 resize-none"
                />
              </div>
            )}

            {outputTab === 'history' && (
              <div className="space-y-2 font-sans">
                {history.length === 0 ? (
                  <p className="text-xs text-slate-500">No executions yet.</p>
                ) : (
                  history.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-lg border border-slate-800/80 bg-[#0b101b] p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-medium uppercase text-white">
                          {rec.language}
                          <span className="ml-2 text-slate-500 font-normal normal-case">{rec.engine}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {rec.durationMs}ms ·{' '}
                          <span className={rec.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                            Exit {rec.exitCode}
                          </span>
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-400 truncate">{rec.codePreview}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {outputTab === 'ai' && (
              <div className="space-y-4 font-sans">
                {aiLoading && (
                  <div className="flex items-center gap-2 text-cyan-300 text-xs">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Analyzing {langMeta.label} code with Gemini...</span>
                  </div>
                )}

                {aiError && (
                  <div className="rounded-lg border border-rose-500/35 bg-rose-950/30 p-3 text-rose-200 text-xs">
                    {aiError}
                  </div>
                )}

                {!aiLoading && !aiError && !analysis && (
                  <p className="text-xs text-slate-400">
                    Use Optimize, Debug, Explain, or Convert below the editor for AI-powered feedback.
                  </p>
                )}

                {analysis && !aiLoading && (
                  <div className="space-y-4 text-xs">
                    <div>
                      <p className="text-slate-400 mb-1">Summary · {analysis.complexity}</p>
                      <p className="text-slate-200 leading-relaxed">{analysis.summary}</p>
                    </div>

                    {analysis.issues.length > 0 && (
                      <div>
                        <p className="text-amber-300 font-medium mb-1">Key Findings</p>
                        <ul className="list-disc pl-4 space-y-1 text-slate-300">
                          {analysis.issues.map((issue, idx) => (
                            <li key={idx}>{issue}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {analysis.improvements.length > 0 && (
                      <div>
                        <p className="text-cyan-300 font-medium mb-1">Suggested Improvements</p>
                        <ul className="list-disc pl-4 space-y-1 text-slate-300">
                          {analysis.improvements.map((imp, idx) => (
                            <li key={idx}>{imp}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-slate-400 font-medium">
                          {analysis.targetLanguage && analysis.targetLanguage !== language
                            ? `Converted (${analysis.targetLanguage.toUpperCase()})`
                            : 'Updated Source'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            const dest = analysis.targetLanguage || language;
                            setBuffers((prev) => ({ ...prev, [dest]: analysis.improvedCode }));
                            setLanguage(dest);
                          }}
                          className="text-cyan-300 hover:text-cyan-200 font-semibold cursor-pointer"
                        >
                          Apply to Editor
                        </button>
                      </div>
                      <pre className="rounded-lg border border-slate-800 bg-[#0b101b] p-3 font-mono text-[11px] leading-5 text-slate-200 overflow-x-auto whitespace-pre">
                        {analysis.improvedCode}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
