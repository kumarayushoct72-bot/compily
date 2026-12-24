import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Copy,
  Check,
  Download,
  Sparkles,
  Loader2,
  Terminal,
  ArrowLeftRight,
  Folder,
  FolderOpen,
  FilePlus,
  FolderPlus,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  Save,
  HardDriveDownload,
  Upload,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Trash2,
  Pencil,
  Search,
  Eye,
  FileCode2,
} from 'lucide-react';
import type {
  CodeAnalysisResult,
  CompileRecord,
  CompileResult,
  CompilerLanguage,
  SaveStatus,
  WorkspaceFileData,
  WorkspaceNode,
} from '../types';
import { LANGUAGES } from '../data/templates';
import {
  formatBytes,
  getExecutionKind,
  getExtColor,
  getExtTag,
  starterForFilename,
} from '../utils/fileTypes';
import { MarkdownPreview } from './MarkdownPreview';
import { soundEngine } from '../utils/sound';

interface CompilerStudioProps {
  initialLanguage?: CompilerLanguage;
}

interface OpenTab {
  path: string;
  name: string;
  content: string;
  savedContent: string;
  updatedAt?: string;
}

type ModalMode =
  | { type: 'new-file'; parentDir: string }
  | { type: 'new-folder'; parentDir: string }
  | { type: 'rename'; node: WorkspaceNode }
  | { type: 'save-as'; currentPath: string }
  | null;

const LANG_TO_DEFAULT_PATH: Record<CompilerLanguage, string> = {
  python: 'projects/hello.py',
  cpp: 'projects/orbit.cpp',
  c: 'projects/demo.c',
  java: 'projects/Main.java',
  javascript: 'projects/app.js',
  typescript: 'projects/app.ts',
};

function flattenFiles(nodes: WorkspaceNode[]): WorkspaceNode[] {
  const out: WorkspaceNode[] = [];
  for (const n of nodes) {
    if (n.type === 'file') out.push(n);
    else if (n.children) out.push(...flattenFiles(n.children));
  }
  return out;
}

function filterTree(nodes: WorkspaceNode[], q: string): WorkspaceNode[] {
  if (!q) return nodes;
  const out: WorkspaceNode[] = [];
  for (const n of nodes) {
    if (n.type === 'file') {
      if (n.name.toLowerCase().includes(q) || n.path.toLowerCase().includes(q)) {
        out.push(n);
      }
    } else if (n.children) {
      const sub = filterTree(n.children, q);
      if (sub.length > 0 || n.name.toLowerCase().includes(q)) {
        out.push({ ...n, children: sub });
      }
    }
  }
  return out;
}

export const CompilerStudio: React.FC<CompilerStudioProps> = ({ initialLanguage }) => {
  const [tree, setTree] = useState<WorkspaceNode[]>([]);
  const [treeLoading, setTreeLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({
    projects: true,
    web: true,
    config: true,
  });
  const [explorerQuery, setExplorerQuery] = useState('');
  const [selectedFolder, setSelectedFolder] = useState('');
  const [pendingDeletePath, setPendingDeletePath] = useState<string | null>(null);

  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [autoSave, setAutoSave] = useState(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  // Local PC File System Access handle per tab path (when supported by browser)
  const localHandlesRef = useRef<Record<string, FileSystemFileHandle>>({});
  const autoSaveTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Modal state
  const [modal, setModal] = useState<ModalMode>(null);
  const [modalInput, setModalInput] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  // Editor & Runner state
  const [stdin, setStdin] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CompileResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [outputTab, setOutputTab] = useState<'console' | 'preview' | 'stdin' | 'ai' | 'history'>('console');
  const [history, setHistory] = useState<CompileRecord[]>([]);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  // AI Code Advisor state
  const [convertTarget, setConvertTarget] = useState<CompilerLanguage>('cpp');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<CodeAnalysisResult | null>(null);

  const gutterRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.path === activePath) || null,
    [tabs, activePath],
  );
  const code = activeTab?.content ?? '';
  const execInfo = useMemo(
    () => (activeTab ? getExecutionKind(activeTab.path) : { kind: 'text' as const, label: 'No file' }),
    [activeTab],
  );
  const lineCount = Math.max(1, code.split('\n').length);

  const fetchTree = useCallback(async () => {
    try {
      const res = await fetch('/api/workspace/tree');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { tree: WorkspaceNode[] };
      setTree(json.tree || []);
      return json.tree || [];
    } catch {
      return [];
    } finally {
      setTreeLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/analytics');
      if (!res.ok) return;
      const json = (await res.json()) as { recentCompiles?: CompileRecord[] };
      if (Array.isArray(json.recentCompiles)) setHistory(json.recentCompiles);
    } catch {
      // Non-fatal
    }
  }, []);

  const openFile = useCallback(async (filePath: string) => {
    const existing = tabs.find((t) => t.path === filePath);
    if (existing) {
      setActivePath(filePath);
      const info = getExecutionKind(filePath);
      if (info.kind === 'html' || info.kind === 'markdown' || info.kind === 'json') {
        setOutputTab('preview');
      } else {
        setOutputTab('console');
      }
      return;
    }

    try {
      const res = await fetch(`/api/workspace/file?path=${encodeURIComponent(filePath)}`);
      if (!res.ok) return;
      const data = (await res.json()) as WorkspaceFileData;
      setTabs((prev) => {
        if (prev.some((t) => t.path === data.path)) return prev;
        return [
          ...prev,
          {
            path: data.path,
            name: data.name,
            content: data.content,
            savedContent: data.content,
            updatedAt: data.updatedAt,
          },
        ];
      });
      setActivePath(data.path);
      setSaveStatus('saved');
      const info = getExecutionKind(data.path);
      if (info.kind === 'html' || info.kind === 'markdown' || info.kind === 'json') {
        setOutputTab('preview');
      } else {
        setOutputTab('console');
      }
    } catch {
      setSaveStatus('error');
    }
  }, [tabs]);

  // Initial load: fetch tree & history and open initial file
  useEffect(() => {
    void (async () => {
      const [loaded] = await Promise.all([fetchTree(), loadHistory()]);
      const allFiles = flattenFiles(loaded);
      const preferred = initialLanguage ? LANG_TO_DEFAULT_PATH[initialLanguage] : 'projects/hello.py';
      const match =
        allFiles.find((f) => f.path === preferred) ||
        allFiles.find((f) => f.path === 'projects/hello.py') ||
        allFiles[0];
      if (match) {
        await openFile(match.path);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist file to backend workspace (used by Auto-Save & manual Save)
  const persistFile = useCallback(async (targetPath: string, content: string, silent = false) => {
    setSaveStatus('saving');
    setSaveMessage(null);
    try {
      const res = await fetch('/api/workspace/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetPath, content }),
      });
      const json = (await res.json()) as { updatedAt?: string; error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);

      // Also sync to local PC file handle if user linked one via Save to PC
      const localHandle = localHandlesRef.current[targetPath];
      if (localHandle) {
        try {
          const writable = await (localHandle as unknown as {
            createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
          }).createWritable();
          await writable.write(content);
          await writable.close();
        } catch {
          // Local permission may have expired
        }
      }

      setTabs((prev) =>
        prev.map((t) =>
          t.path === targetPath ? { ...t, savedContent: content, updatedAt: json.updatedAt } : t,
        ),
      );
      setSaveStatus('saved');
      if (!silent) {
        setSaveMessage(`Saved ${targetPath}`);
        window.setTimeout(() => setSaveMessage(null), 2000);
      }
      return true;
    } catch (err) {
      setSaveStatus('error');
      setSaveMessage(err instanceof Error ? err.message : 'Save failed');
      return false;
    }
  }, []);

  // Schedule debounced Auto-Save whenever active content changes
  const updateActiveContent = (next: string) => {
    if (!activeTab) return;
    const pathToSave = activeTab.path;
    setTabs((prev) => prev.map((t) => (t.path === pathToSave ? { ...t, content: next } : t)));
    setSaveStatus('unsaved');

    if (autoSave) {
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = window.setTimeout(() => {
        void persistFile(pathToSave, next, true);
      }, 450);
    }
  };

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, []);

  const handleManualSave = useCallback(async () => {
    if (!activeTab) return;
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    const ok = await persistFile(activeTab.path, activeTab.content, false);
    if (ok) soundEngine.playClick();
  }, [activeTab, persistFile]);

  // Save directly to user's computer folder (File System Access API with download fallback)
  const handleSaveToPC = async () => {
    if (!activeTab) return;
    soundEngine.playClick();
    const suggestedName = activeTab.name || 'untitled.txt';
    const win = window as unknown as {
      showSaveFilePicker?: (opts: { suggestedName: string }) => Promise<FileSystemFileHandle>;
    };

    if (typeof win.showSaveFilePicker === 'function') {
      try {
        const handle = await win.showSaveFilePicker({ suggestedName });
        const writable = await (handle as unknown as {
          createWritable: () => Promise<{ write: (d: string) => Promise<void>; close: () => Promise<void> }>;
        }).createWritable();
        await writable.write(activeTab.content);
        await writable.close();
        localHandlesRef.current[activeTab.path] = handle;
        setSaveMessage(`Synced to PC: ${handle.name}`);
        window.setTimeout(() => setSaveMessage(null), 2600);
        soundEngine.playSuccess();
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        // Fall through to standard download
      }
    }

    const blob = new Blob([activeTab.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = suggestedName;
    a.click();
    URL.revokeObjectURL(url);
    setSaveMessage(`Downloaded ${suggestedName}`);
    window.setTimeout(() => setSaveMessage(null), 2200);
  };

  // Import any local file into workspace
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const targetPath = selectedFolder ? `${selectedFolder}/${file.name}` : file.name;
    const saved = await persistFile(targetPath, text, false);
    if (saved) {
      await fetchTree();
      setTabs((prev) => [
        ...prev.filter((t) => t.path !== targetPath),
        { path: targetPath, name: file.name, content: text, savedContent: text },
      ]);
      setActivePath(targetPath);
    }
  };

  const handleCloseTab = (pathToClose: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = tabs.findIndex((t) => t.path === pathToClose);
    const nextTabs = tabs.filter((t) => t.path !== pathToClose);
    setTabs(nextTabs);
    if (activePath === pathToClose) {
      setActivePath(nextTabs[Math.max(0, idx - 1)]?.path ?? null);
    }
  };

  // Modal actions: Create File / Create Folder / Rename / Save As
  const openModal = (m: ModalMode) => {
    soundEngine.playClick();
    setModalError(null);
    if (!m) return;
    if (m.type === 'new-file') {
      setModalInput(m.parentDir ? `${m.parentDir}/script.py` : 'script.py');
    } else if (m.type === 'new-folder') {
      setModalInput(m.parentDir ? `${m.parentDir}/new-folder` : 'new-folder');
    } else if (m.type === 'rename') {
      setModalInput(m.node.path);
    } else if (m.type === 'save-as') {
      setModalInput(m.currentPath);
    }
    setModal(m);
  };

  const submitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    const val = modalInput.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!val) {
      setModalError('Please enter a valid path.');
      return;
    }

    try {
      if (modal.type === 'new-file') {
        const starter = starterForFilename(val);
        const res = await fetch('/api/workspace/file', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: val, content: starter }),
        });
        const json = (await res.json()) as { path?: string; name?: string; updatedAt?: string; error?: string };
        if (!res.ok) throw new Error(json.error || 'Could not create file.');
        const newPath = json.path || val;
        const parts = newPath.split('/');
        parts.pop();
        if (parts.length > 0) {
          setExpandedDirs((prev) => {
            const copy = { ...prev };
            let accum = '';
            for (const p of parts) {
              accum = accum ? `${accum}/${p}` : p;
              copy[accum] = true;
            }
            return copy;
          });
        }
        await fetchTree();
        setTabs((prev) => [
          ...prev.filter((t) => t.path !== newPath),
          {
            path: newPath,
            name: json.name || newPath.split('/').pop() || newPath,
            content: starter,
            savedContent: starter,
            updatedAt: json.updatedAt,
          },
        ]);
        setActivePath(newPath);
        setSaveStatus('saved');
        soundEngine.playSuccess();
      } else if (modal.type === 'new-folder') {
        const res = await fetch('/api/workspace/mkdir', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: val }),
        });
        const json = (await res.json()) as { tree?: WorkspaceNode[]; error?: string };
        if (!res.ok) throw new Error(json.error || 'Could not create folder.');
        setTree(json.tree || []);
        setExpandedDirs((prev) => ({ ...prev, [val]: true }));
        setSelectedFolder(val);
        soundEngine.playClick();
      } else if (modal.type === 'rename') {
        const res = await fetch('/api/workspace/rename', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fromPath: modal.node.path, toPath: val }),
        });
        const json = (await res.json()) as { fromPath?: string; toPath?: string; tree?: WorkspaceNode[]; error?: string };
        if (!res.ok) throw new Error(json.error || 'Could not rename.');
        setTree(json.tree || []);
        const oldPath = json.fromPath || modal.node.path;
        const newPath = json.toPath || val;
        setTabs((prev) =>
          prev.map((t) =>
            t.path === oldPath
              ? { ...t, path: newPath, name: newPath.split('/').pop() || newPath }
              : t,
          ),
        );
        if (activePath === oldPath) setActivePath(newPath);
        soundEngine.playClick();
      } else if (modal.type === 'save-as') {
        if (!activeTab) return;
        const ok = await persistFile(val, activeTab.content, false);
        if (!ok) throw new Error('Save As failed.');
        await fetchTree();
        setTabs((prev) => [
          ...prev.filter((t) => t.path !== val),
          {
            path: val,
            name: val.split('/').pop() || val,
            content: activeTab.content,
            savedContent: activeTab.content,
          },
        ]);
        setActivePath(val);
        soundEngine.playSuccess();
      }
      setModal(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Operation failed.');
    }
  };

  const confirmDelete = async (targetPath: string) => {
    try {
      const res = await fetch(`/api/workspace/entry?path=${encodeURIComponent(targetPath)}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { tree?: WorkspaceNode[]; error?: string };
      if (!res.ok) throw new Error(json.error || 'Delete failed.');
      setTree(json.tree || []);
      setTabs((prev) => prev.filter((t) => t.path !== targetPath && !t.path.startsWith(`${targetPath}/`)));
      if (activePath && (activePath === targetPath || activePath.startsWith(`${targetPath}/`))) {
        setActivePath(null);
      }
      setPendingDeletePath(null);
      soundEngine.playClick();
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  // Run active file (supports Python, C++, C, Java, JS, TS + HTML/JSON/Markdown live preview)
  const handleRun = async () => {
    if (!activeTab || running) return;
    soundEngine.playClick();

    // Ensure latest content is saved before executing
    if (activeTab.content !== activeTab.savedContent) {
      await persistFile(activeTab.path, activeTab.content, true);
    }

    if (execInfo.kind === 'html' || execInfo.kind === 'json' || execInfo.kind === 'markdown') {
      setOutputTab('preview');
      soundEngine.playSuccess();
      return;
    }

    if (execInfo.kind !== 'compile') {
      setOutputTab('console');
      setRunError(null);
      setResult({
        stdout: `File saved cleanly at workspace/${activeTab.path}\n\nLines: ${lineCount}\nCharacters: ${activeTab.content.length}\nSize: ${formatBytes(new Blob([activeTab.content]).size)}`,
        stderr: '',
        exitCode: 0,
        durationMs: 1,
        engine: execInfo.label,
        isSimulated: false,
        note: 'Non-executable file type — use Save to PC to export or rename with .py / .cpp / .c / .java / .js / .ts / .html to run.',
      });
      return;
    }

    setRunning(true);
    setRunError(null);
    setOutputTab('console');
    try {
      const res = await fetch('/api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: execInfo.language, code: activeTab.content, stdin }),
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

  const handleAnalyze = async (mode: 'optimize' | 'explain' | 'debug' | 'convert') => {
    if (!activeTab) return;
    const lang: CompilerLanguage = execInfo.kind === 'compile' ? execInfo.language : 'python';
    setOutputTab('ai');
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/analyze-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: lang,
          code: activeTab.content,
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
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore
    }
  };

  const updateCursor = (el: HTMLTextAreaElement) => {
    const upto = el.value.slice(0, el.selectionStart);
    const lines = upto.split('\n');
    setCursorPos({ line: lines.length, col: (lines[lines.length - 1]?.length || 0) + 1 });
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void handleManualSave();
      return;
    }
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
      const indent = execInfo.kind === 'compile' && execInfo.language === 'python' ? '    ' : '  ';
      const next = code.slice(0, start) + indent + code.slice(end);
      updateActiveContent(next);
      window.requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + indent.length;
        updateCursor(el);
      });
    }
  };

  const jsonPreview = useMemo(() => {
    if (execInfo.kind !== 'json') return null;
    try {
      return { ok: true, formatted: JSON.stringify(JSON.parse(code), null, 2) };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON' };
    }
  }, [execInfo.kind, code]);

  const visibleTree = useMemo(
    () => filterTree(tree, explorerQuery.trim().toLowerCase()),
    [tree, explorerQuery],
  );

  const renderNodes = (nodes: WorkspaceNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => {
      const isFolder = node.type === 'folder';
      const isExpanded = Boolean(expandedDirs[node.path] || explorerQuery.trim());
      const isSelected = activePath === node.path || (isFolder && selectedFolder === node.path);
      const isDirty = tabs.some((t) => t.path === node.path && t.content !== t.savedContent);

      return (
        <div key={node.path}>
          <div
            onClick={() => {
              if (isFolder) {
                setSelectedFolder(node.path);
                setExpandedDirs((prev) => ({ ...prev, [node.path]: !isExpanded }));
              } else {
                const dir = node.path.includes('/') ? node.path.slice(0, node.path.lastIndexOf('/')) : '';
                setSelectedFolder(dir);
                void openFile(node.path);
              }
            }}
            style={{ paddingLeft: `${10 + depth * 12}px` }}
            className={`group flex items-center justify-between gap-1 pr-2 py-1.5 text-xs cursor-pointer transition-colors ${
              isSelected
                ? 'bg-cyan-500/15 text-white'
                : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {isFolder ? (
                <>
                  {isExpanded ? (
                    <ChevronDown className="h-3 w-3 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronRight className="h-3 w-3 text-slate-500 shrink-0" />
                  )}
                  {isExpanded ? (
                    <FolderOpen className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  ) : (
                    <Folder className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  )}
                </>
              ) : (
                <span
                  className="font-mono text-[9px] font-semibold w-7 shrink-0 text-left"
                  style={{ color: getExtColor(node.path) }}
                >
                  {getExtTag(node.path)}
                </span>
              )}
              <span className="truncate">{node.name}</span>
              {isDirty && <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />}
            </div>

            {pendingDeletePath === node.path ? (
              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => void confirmDelete(node.path)}
                  className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/40 cursor-pointer"
                >
                  Del
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeletePath(null)}
                  className="rounded px-1 py-0.5 text-[10px] text-slate-400 hover:text-white cursor-pointer"
                >
                  No
                </button>
              </div>
            ) : (
              <div
                className="hidden group-hover:flex items-center gap-0.5 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                {isFolder && (
                  <button
                    type="button"
                    onClick={() => openModal({ type: 'new-file', parentDir: node.path })}
                    className="rounded p-0.5 text-slate-400 hover:text-cyan-300 cursor-pointer"
                    title="New file inside folder"
                  >
                    <FilePlus className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openModal({ type: 'rename', node })}
                  className="rounded p-0.5 text-slate-400 hover:text-cyan-300 cursor-pointer"
                  title="Rename or move"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeletePath(node.path)}
                  className="rounded p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
          {isFolder && isExpanded && node.children && renderNodes(node.children, depth + 1)}
        </div>
      );
    });

  return (
    <div className="mx-auto max-w-[1600px] px-2 sm:px-4 py-3 flex flex-col gap-3 h-[calc(100vh-64px)] min-h-[600px]">
      {/* Hidden local file import input */}
      <input
        ref={fileInputRef}
        type="file"
        onChange={(e) => void handleImportFile(e)}
        className="hidden"
      />

      {/* Top IDE Command Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-[#0b101b] px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((s) => !s)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            title={sidebarOpen ? 'Hide Explorer' : 'Show Explorer'}
            aria-label="Toggle Explorer"
          >
            {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => openModal({ type: 'new-file', parentDir: selectedFolder })}
            className="flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#05070e] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50 hover:text-white cursor-pointer whitespace-nowrap"
          >
            <FilePlus className="h-3.5 w-3.5 text-cyan-300" />
            <span>New File</span>
          </button>

          <button
            type="button"
            onClick={() => openModal({ type: 'new-folder', parentDir: selectedFolder })}
            className="hidden sm:flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#05070e] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50 hover:text-white cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="h-3.5 w-3.5 text-slate-300" />
            <span>New Folder</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="hidden md:flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#05070e] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50 hover:text-white cursor-pointer whitespace-nowrap"
            title="Import a file from your computer"
          >
            <Upload className="h-3.5 w-3.5 text-slate-300" />
            <span>Open PC File</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Auto-Save Toggle */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setAutoSave((prev) => !prev);
            }}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              autoSave
                ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                : 'border-slate-700/80 bg-[#05070e] text-slate-400 hover:text-white'
            }`}
            title="Toggle automatic saving while typing"
          >
            <span>Auto Save: {autoSave ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleManualSave()}
            disabled={!activeTab}
            className="flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#05070e] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            title="Save file (Ctrl/Cmd + S)"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Save</span>
          </button>

          <button
            type="button"
            onClick={() => activeTab && openModal({ type: 'save-as', currentPath: activeTab.path })}
            disabled={!activeTab}
            className="hidden sm:flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#05070e] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            title="Save copy to another path or extension"
          >
            <span>Save As</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveToPC()}
            disabled={!activeTab}
            className="flex items-center gap-1.5 rounded-md border border-cyan-500/35 bg-cyan-950/25 px-2.5 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-900/35 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            title="Save directly to any folder on your computer"
          >
            <HardDriveDownload className="h-3.5 w-3.5" />
            <span>Save to PC</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={running || !activeTab}
            className="neon-btn-primary flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            title="Run or preview file (Ctrl/Cmd + Enter)"
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : execInfo.kind === 'html' || execInfo.kind === 'markdown' ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            <span>
              {running
                ? 'Running...'
                : execInfo.kind === 'html' || execInfo.kind === 'markdown'
                  ? 'Preview'
                  : 'Run'}
            </span>
          </button>
        </div>
      </div>

      {/* Main 3-Pane VS Code Layout */}
      <div className="flex flex-1 gap-3 min-h-0 overflow-hidden">
        {/* Explorer Sidebar */}
        {sidebarOpen && (
          <aside className="w-60 shrink-0 hidden sm:flex flex-col rounded-xl border border-slate-800/90 bg-[#0b101b] overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-800/80">
              <span className="text-xs font-semibold text-slate-200">Workspace</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openModal({ type: 'new-file', parentDir: selectedFolder })}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-300 cursor-pointer"
                  title="New file"
                >
                  <FilePlus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openModal({ type: 'new-folder', parentDir: selectedFolder })}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-300 cursor-pointer"
                  title="New folder"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void fetchTree()}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                  title="Refresh files"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="px-2.5 py-2 border-b border-slate-800/60">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="text"
                  value={explorerQuery}
                  onChange={(e) => setExplorerQuery(e.target.value)}
                  placeholder="Filter files..."
                  className="w-full rounded-md border border-slate-800 bg-[#05070e] pl-7 pr-2 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-1.5">
              {treeLoading ? (
                <div className="px-3 py-4 text-xs text-slate-500">Loading workspace...</div>
              ) : visibleTree.length === 0 ? (
                <div className="px-3 py-4 text-xs text-slate-500">No files found.</div>
              ) : (
                renderNodes(visibleTree)
              )}
            </div>

            <div className="border-t border-slate-800/80 px-3 py-2 text-[11px] text-slate-500 truncate">
              Folder: {selectedFolder ? `/${selectedFolder}` : '/'}
            </div>
          </aside>
        )}

        {/* Center Editor + Right Output Split */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 min-w-0 min-h-0">
          {/* Code Editor Pane */}
          <div className="lg:col-span-7 flex flex-col rounded-xl border border-slate-800/90 bg-[#0b101b] overflow-hidden min-h-0">
            {/* Open File Tabs */}
            <div className="flex items-center overflow-x-auto border-b border-slate-800/80 bg-[#080c15] min-h-[38px]">
              {tabs.length === 0 ? (
                <span className="px-4 text-xs text-slate-500">No file open</span>
              ) : (
                tabs.map((tab) => {
                  const isActive = tab.path === activePath;
                  const isDirty = tab.content !== tab.savedContent;
                  return (
                    <button
                      key={tab.path}
                      type="button"
                      onClick={() => setActivePath(tab.path)}
                      className={`group flex items-center gap-2 border-r border-slate-800/80 px-3 py-2 text-xs whitespace-nowrap cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#060912] text-white border-t-2 border-t-cyan-400'
                          : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200 border-t-2 border-t-transparent'
                      }`}
                    >
                      <span
                        className="font-mono text-[9px] font-semibold"
                        style={{ color: getExtColor(tab.path) }}
                      >
                        {getExtTag(tab.path)}
                      </span>
                      <span>{tab.name}</span>
                      {isDirty && (
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" title="Unsaved changes" />
                      )}
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => handleCloseTab(tab.path, e)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCloseTab(tab.path, e as unknown as React.MouseEvent);
                        }}
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-700 hover:text-white"
                        aria-label={`Close ${tab.name}`}
                      >
                        <X className="h-3 w-3" />
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* Editor Body */}
            {activeTab ? (
              <div className="relative flex flex-1 bg-[#060912] min-h-0 overflow-hidden">
                <div
                  ref={gutterRef}
                  aria-hidden="true"
                  className="w-12 shrink-0 select-none overflow-hidden border-r border-slate-800/70 bg-[#070b15] py-3 pr-3 text-right font-mono text-xs leading-6 text-slate-600 tabular-nums"
                >
                  {Array.from({ length: lineCount }).map((_, idx) => (
                    <div key={idx}>{idx + 1}</div>
                  ))}
                </div>
                <textarea
                  ref={textareaRef}
                  value={activeTab.content}
                  onChange={(e) => {
                    updateActiveContent(e.target.value);
                    updateCursor(e.target);
                  }}
                  onClick={(e) => updateCursor(e.currentTarget)}
                  onKeyUp={(e) => updateCursor(e.currentTarget)}
                  onKeyDown={handleEditorKeyDown}
                  onScroll={(e) => {
                    if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                  }}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                  aria-label={`Editing ${activeTab.path}`}
                  className="flex-1 resize-none bg-transparent py-3 px-4 font-mono text-xs sm:text-[13px] leading-6 text-slate-100 focus:outline-none overflow-auto whitespace-pre"
                />
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center bg-[#060912] p-6 text-center">
                <FileCode2 className="h-10 w-10 text-slate-600 mb-3" />
                <p className="font-display text-base font-semibold text-white">Create or open a file</p>
                <p className="mt-1 max-w-xs text-xs text-slate-400">
                  Save files in any folder with any extension — .py, .cpp, .c, .java, .js, .ts, .html, .json, .md, or .txt.
                </p>
                <button
                  type="button"
                  onClick={() => openModal({ type: 'new-file', parentDir: selectedFolder })}
                  className="neon-btn-primary mt-4 rounded-md px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Create First File
                </button>
              </div>
            )}

            {/* Editor AI & Status Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 bg-[#0b101b] px-3 py-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleAnalyze('optimize')}
                  disabled={aiLoading || !activeTab}
                  className="flex items-center gap-1 rounded border border-slate-700/70 bg-[#05070e] px-2 py-1 text-xs text-cyan-200 hover:border-cyan-400/50 cursor-pointer disabled:opacity-40"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Optimize</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleAnalyze('debug')}
                  disabled={aiLoading || !activeTab}
                  className="rounded border border-slate-700/70 bg-[#05070e] px-2 py-1 text-xs text-slate-200 hover:border-cyan-400/50 cursor-pointer disabled:opacity-40"
                >
                  Debug
                </button>
                <button
                  type="button"
                  onClick={() => void handleAnalyze('explain')}
                  disabled={aiLoading || !activeTab}
                  className="rounded border border-slate-700/70 bg-[#05070e] px-2 py-1 text-xs text-slate-200 hover:border-cyan-400/50 cursor-pointer disabled:opacity-40"
                >
                  Explain
                </button>
                <select
                  value={convertTarget}
                  onChange={(e) => setConvertTarget(e.target.value as CompilerLanguage)}
                  className="rounded border border-slate-700 bg-[#05070e] px-1.5 py-1 text-xs text-slate-200"
                  aria-label="Convert target language"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleAnalyze('convert')}
                  disabled={aiLoading || !activeTab}
                  className="flex items-center gap-1 rounded border border-violet-500/40 bg-violet-950/30 px-2 py-1 text-xs text-violet-200 hover:bg-violet-900/40 cursor-pointer disabled:opacity-40"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  <span>Convert</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  disabled={!activeTab}
                  className="rounded p-1 text-slate-400 hover:text-white cursor-pointer"
                  title="Copy code"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveToPC()}
                  disabled={!activeTab}
                  className="rounded p-1 text-slate-400 hover:text-white cursor-pointer"
                  title="Download file"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2 font-mono tabular-nums text-slate-400">
                <span
                  className={
                    saveStatus === 'saved'
                      ? 'text-emerald-400'
                      : saveStatus === 'saving'
                        ? 'text-cyan-300'
                        : saveStatus === 'error'
                          ? 'text-rose-400'
                          : 'text-amber-300'
                  }
                >
                  {saveMessage ||
                    (saveStatus === 'saved'
                      ? 'Saved'
                      : saveStatus === 'saving'
                        ? 'Saving...'
                        : saveStatus === 'error'
                          ? 'Save error'
                          : 'Unsaved')}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Ln {cursorPos.line}, Col {cursorPos.col}
                </span>
                <span aria-hidden="true">·</span>
                <span>{execInfo.label}</span>
              </div>
            </div>
          </div>

          {/* Output / Preview / AI Advisor / Stdin / History Pane */}
          <div className="lg:col-span-5 flex flex-col rounded-xl border border-slate-800/90 bg-[#0b101b] overflow-hidden min-h-0">
            <div className="flex items-center justify-between border-b border-slate-800/80 px-2 py-1.5">
              <div className="flex items-center gap-1 overflow-x-auto">
                {([
                  { id: 'console', label: 'Output' },
                  { id: 'preview', label: 'Preview' },
                  { id: 'stdin', label: 'Stdin' },
                  { id: 'ai', label: 'AI Advisor' },
                  { id: 'history', label: 'History' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOutputTab(tab.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      outputTab === tab.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {result && outputTab === 'console' && (
                <span className="font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap pr-2">
                  {result.durationMs}ms ·{' '}
                  <span className={result.exitCode === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    Exit {result.exitCode}
                  </span>
                </span>
              )}
            </div>

            <div className="flex-1 overflow-auto bg-[#060912] min-h-0">
              {outputTab === 'console' && (
                <div className="p-4 font-mono text-xs leading-6 h-full">
                  {runError && (
                    <div className="rounded-lg border border-rose-500/35 bg-rose-950/30 p-3 text-rose-200 font-sans text-xs">
                      {runError}
                    </div>
                  )}

                  {!result && !runError && !running && (
                    <div className="flex h-full flex-col items-center justify-center text-center text-slate-500 font-sans">
                      <Terminal className="h-8 w-8 mb-3 opacity-40" />
                      <p className="text-sm text-slate-400">
                        {activeTab ? `Ready to run ${activeTab.name}` : 'Open a file to run'}
                      </p>
                      <p className="mt-1 text-xs">Click Run or press Ctrl/Cmd + Enter</p>
                    </div>
                  )}

                  {running && (
                    <div className="flex items-center gap-2 text-cyan-300">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Running {activeTab?.name}...</span>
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
                          <pre className="whitespace-pre-wrap break-words text-emerald-200">{result.stdout}</pre>
                        </div>
                      )}
                      {result.stderr && (
                        <div>
                          <p className="text-[11px] text-rose-400 font-sans mb-1">Diagnostics</p>
                          <pre className="whitespace-pre-wrap break-words text-rose-300">{result.stderr}</pre>
                        </div>
                      )}
                      {!result.stdout && !result.stderr && (
                        <p className="text-slate-500 font-sans">Program exited with no output.</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {outputTab === 'preview' && (
                <div className="h-full">
                  {execInfo.kind === 'html' ? (
                    <iframe
                      title="HTML Live Preview"
                      sandbox="allow-scripts"
                      srcDoc={code}
                      className="h-full w-full bg-white border-0"
                    />
                  ) : execInfo.kind === 'markdown' ? (
                    <div className="p-5 overflow-auto h-full">
                      <MarkdownPreview content={code} />
                    </div>
                  ) : execInfo.kind === 'json' ? (
                    <div className="p-4 font-mono text-xs h-full overflow-auto">
                      {jsonPreview?.ok ? (
                        <>
                          <p className="font-sans text-xs text-emerald-400 mb-2">Valid JSON</p>
                          <pre className="text-slate-200 whitespace-pre-wrap">{jsonPreview.formatted}</pre>
                        </>
                      ) : (
                        <div className="rounded-lg border border-rose-500/35 bg-rose-950/30 p-3 text-rose-200 font-sans text-xs">
                          JSON Error: {jsonPreview?.error}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-400 text-xs">
                      <p>Live preview is available for .html, .md, and .json files.</p>
                      <p className="mt-1 text-slate-500">Click Output / Run to execute code files.</p>
                    </div>
                  )}
                </div>
              )}

              {outputTab === 'stdin' && (
                <div className="h-full flex flex-col p-4">
                  <p className="text-xs text-slate-400 mb-2">
                    Optional standard input passed when executing Python, C++, C, Java, JS, or TS files.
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
                <div className="p-4 space-y-2">
                  {history.length === 0 ? (
                    <p className="text-xs text-slate-500">No executions yet.</p>
                  ) : (
                    history.map((rec) => (
                      <div key={rec.id} className="rounded-lg border border-slate-800/80 bg-[#0b101b] p-3 space-y-1">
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
                <div className="p-4 space-y-4">
                  {aiLoading && (
                    <div className="flex items-center gap-2 text-cyan-300 text-xs">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Analyzing with Gemini...</span>
                    </div>
                  )}
                  {aiError && (
                    <div className="rounded-lg border border-rose-500/35 bg-rose-950/30 p-3 text-rose-200 text-xs">
                      {aiError}
                    </div>
                  )}
                  {!aiLoading && !aiError && !analysis && (
                    <p className="text-xs text-slate-400">
                      Click Optimize, Debug, Explain, or Convert below the editor for AI suggestions.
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
                          <span className="text-slate-400 font-medium">Suggested Code</span>
                          <button
                            type="button"
                            onClick={() => {
                              if (!activeTab) return;
                              updateActiveContent(analysis.improvedCode);
                              soundEngine.playClick();
                            }}
                            className="text-cyan-300 hover:text-cyan-200 font-semibold cursor-pointer"
                          >
                            Apply to Active File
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

      {/* Create File / Create Folder / Rename / Save As Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setModal(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-700/80 bg-[#0b101b] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-semibold text-white">
                {modal.type === 'new-file'
                  ? 'Create New File'
                  : modal.type === 'new-folder'
                    ? 'Create New Folder'
                    : modal.type === 'save-as'
                      ? 'Save File As'
                      : 'Rename / Move'}
              </h2>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-3">
              {modal.type === 'new-file' || modal.type === 'save-as'
                ? 'Enter any folder path and extension (e.g. dsa/sort.cpp, web/app.html, notes.txt, data.json).'
                : modal.type === 'new-folder'
                  ? 'Enter a folder path inside workspace (nested folders supported, e.g. projects/java).'
                  : 'Enter the new path or filename inside the workspace.'}
            </p>

            <form onSubmit={(e) => void submitModal(e)} className="space-y-3">
              <input
                type="text"
                autoFocus
                value={modalInput}
                onChange={(e) => setModalInput(e.target.value)}
                placeholder="folder/filename.ext"
                className="w-full rounded-lg border border-slate-700 bg-[#05070e] px-3 py-2 font-mono text-sm text-white focus:outline-none focus:border-cyan-400"
              />
              {modal.type === 'new-file' && (
                <div className="flex flex-wrap gap-1.5">
                  {['.py', '.cpp', '.c', '.java', '.js', '.ts', '.html', '.json', '.md', '.txt'].map((ext) => (
                    <button
                      key={ext}
                      type="button"
                      onClick={() => {
                        const base = modalInput.replace(/\.[^/.]+$/, '') || 'main';
                        setModalInput(`${base}${ext}`);
                      }}
                      className="rounded border border-slate-800 bg-[#05070e] px-2 py-0.5 font-mono text-[11px] text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200 cursor-pointer"
                    >
                      {ext}
                    </button>
                  ))}
                </div>
              )}
              {modalError && <p className="text-xs text-rose-400">{modalError}</p>}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-md px-3.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="neon-btn-primary rounded-md px-4 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  {modal.type === 'new-file'
                    ? 'Create File'
                    : modal.type === 'new-folder'
                      ? 'Create Folder'
                      : modal.type === 'save-as'
                        ? 'Save As'
                        : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
