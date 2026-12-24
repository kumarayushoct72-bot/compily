import React, { useState } from 'react';
import { Download, Smartphone, Monitor, X, Copy, Check } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { soundEngine } from '../utils/sound';

interface PWAInstallControlProps {
  compact?: boolean;
}

const BUILD_EXE_CMD = 'npm install && npm run electron:build';

export const PWAInstallControl: React.FC<PWAInstallControlProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'mobile' | 'exe'>('mobile');
  const [copied, setCopied] = useState(false);

  const handleTrigger = async () => {
    soundEngine.playClick();
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setOpen(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(BUILD_EXE_CMD);
      setCopied(true);
      soundEngine.playClick();
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore
    }
  };

  if (isInstalled && compact) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => void handleTrigger()}
        className={
          compact
            ? 'flex items-center justify-center rounded-lg border border-slate-700/80 bg-[#0b101b] p-2 text-cyan-300 hover:border-cyan-400/50 hover:text-white transition-colors cursor-pointer shrink-0'
            : 'flex w-full items-center justify-center gap-2 rounded-md border border-cyan-500/35 bg-cyan-950/25 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-900/35 transition-colors cursor-pointer'
        }
        title="Install mobile app or Windows .exe"
        aria-label="Install mobile app or Windows exe"
      >
        <Download className="h-3.5 w-3.5" />
        {!compact && <span>{isInstallable ? 'Install App' : 'Get Mobile / EXE'}</span>}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-slate-700/80 bg-[#0b101b] p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Install Kinetix on Phone &amp; Laptop
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Run as a standalone mobile app or build a native Windows .exe installer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close install dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-[#05070e] p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => setTab('mobile')}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors cursor-pointer ${
                  tab === 'mobile' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Mobile App (Android / iOS)</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('exe')}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors cursor-pointer ${
                  tab === 'exe' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Laptop (.EXE)</span>
              </button>
            </div>

            {tab === 'mobile' ? (
              <div className="space-y-4 text-xs text-slate-300 leading-relaxed">
                {isInstallable && (
                  <button
                    type="button"
                    onClick={() => void install()}
                    className="neon-btn-primary w-full flex items-center justify-center gap-2 rounded-md py-2.5 text-xs font-semibold cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    <span>Install Kinetix Now</span>
                  </button>
                )}

                <div className="rounded-lg border border-slate-800 bg-[#05070e] p-4 space-y-2">
                  <p className="font-semibold text-white">Android (Chrome / Edge)</p>
                  <p className="text-slate-400">
                    1. Open the published app link in Chrome.<br />
                    2. Tap the menu (⋮) and choose <strong className="text-slate-200">Install app</strong> or <strong className="text-slate-200">Add to Home screen</strong>.<br />
                    3. Kinetix opens full-screen with its own icon and offline caching.
                  </p>
                </div>

                <div className="rounded-lg border border-slate-800 bg-[#05070e] p-4 space-y-2">
                  <p className="font-semibold text-white">
                    iPhone / iPad (Safari){isIOS ? ' — detected' : ''}
                  </p>
                  <p className="text-slate-400">
                    1. Open the published app link in <strong className="text-slate-200">Safari</strong>.<br />
                    2. Tap the <strong className="text-slate-200">Share</strong> button in the toolbar.<br />
                    3. Scroll down and tap <strong className="text-slate-200">Add to Home Screen</strong>.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-xs text-slate-300 leading-relaxed">
                <div className="rounded-lg border border-slate-800 bg-[#05070e] p-4 space-y-2">
                  <p className="font-semibold text-white">Option 1: One-Click Install on Laptop (Instant)</p>
                  <p className="text-slate-400">
                    Open the published link in Chrome or Edge on Windows/Mac, click the <strong className="text-slate-200">Install</strong> icon in the address bar, and Kinetix runs in its own desktop window with taskbar shortcut.
                  </p>
                </div>

                <div className="rounded-lg border border-slate-800 bg-[#05070e] p-4 space-y-2.5">
                  <p className="font-semibold text-white">Option 2: Real Windows Installer (.exe) via GitHub Actions</p>
                  <p className="text-slate-400">
                    This project includes <code className="font-mono text-cyan-300">electron/main.cjs</code>, <code className="font-mono text-cyan-300">electron-builder.json</code>, and <code className="font-mono text-cyan-300">.github/workflows/build-exe.yml</code>. Push to GitHub and download <strong className="text-slate-200">Kinetix-Setup.exe</strong> from the <strong className="text-slate-200">Actions</strong> tab automatically.
                  </p>
                </div>

                <div className="rounded-lg border border-slate-800 bg-[#05070e] p-4 space-y-2">
                  <p className="font-semibold text-white">Option 3: Build .exe Locally on Windows</p>
                  <div className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#0b101b] px-3 py-2 font-mono text-[11px] text-cyan-300">
                    <span className="truncate">{BUILD_EXE_CMD}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      className="rounded p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
                      aria-label="Copy build command"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Outputs installer &amp; portable executable inside the <code className="font-mono">release/</code> folder.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
