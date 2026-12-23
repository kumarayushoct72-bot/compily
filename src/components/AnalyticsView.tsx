import React, { useEffect, useState, useMemo } from 'react';
import { RefreshCw, ArrowUpRight } from 'lucide-react';
import type { AnalyticsSnapshot, AppView, CompilerLanguage, TelemetryPoint } from '../types';
import { LANGUAGES } from '../data/templates';

interface AnalyticsViewProps {
  onNavigate: (view: AppView, lang?: CompilerLanguage) => void;
}

type MetricFocus = 'heapMb' | 'cpuLoad' | 'compileLatencyMs' | 'requestsPerMin';

const METRIC_META: Record<
  MetricFocus,
  { label: string; unit: string; color: string; description: string }
> = {
  heapMb: {
    label: 'Memory Heap',
    unit: 'MB',
    color: '#00e5ff',
    description: 'Live Node.js V8 heap usage sampled every 2 seconds.',
  },
  cpuLoad: {
    label: 'CPU Load',
    unit: '%',
    color: '#8b5cf6',
    description: 'Normalized system 1-minute load average across cores.',
  },
  compileLatencyMs: {
    label: 'Compile Time',
    unit: 'ms',
    color: '#10b981',
    description: 'Most recent compiler execution round-trip duration.',
  },
  requestsPerMin: {
    label: 'API Throughput',
    unit: 'req/m',
    color: '#f59e0b',
    description: 'Rolling API requests per minute handled by Express.',
  },
};

interface AreaChartProps {
  series: TelemetryPoint[];
  metricKey: MetricFocus;
  color: string;
  unit: string;
}

const LiveAreaChart: React.FC<AreaChartProps> = ({ series, metricKey, color, unit }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 760;
  const h = 230;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const values = useMemo(() => series.map((d) => d[metricKey]), [series, metricKey]);
  const maxVal = useMemo(() => Math.max(10, ...values) * 1.15, [values]);
  const minVal = 0;

  const points = useMemo(() => {
    if (values.length === 0) return [];
    return values.map((v, i) => {
      const x = padL + (values.length === 1 ? innerW / 2 : (i / (values.length - 1)) * innerW);
      const y = padT + innerH - ((v - minVal) / Math.max(1, maxVal - minVal)) * innerH;
      return { x, y, v, label: series[i].label };
    });
  }, [values, series, innerW, innerH, maxVal]);

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L${points[points.length - 1].x.toFixed(1)},${(padT + innerH).toFixed(1)} L${points[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} Z`
      : '';

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const gradId = `grad-${metricKey}`;
  const activePoint = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-[220px] sm:h-[250px] overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * w;
          if (points.length === 0) return;
          let nearest = 0;
          let best = Infinity;
          for (let i = 0; i < points.length; i++) {
            const d = Math.abs(points[i].x - relX);
            if (d < best) {
              best = d;
              nearest = i;
            }
          }
          setHoverIdx(nearest);
        }}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.34" />
            <stop offset="100%" stopColor={color} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {gridTicks.map((t) => {
          const y = padT + innerH * (1 - t);
          const val = Math.round(maxVal * t);
          return (
            <g key={t}>
              <line
                x1={padL}
                x2={w - padR}
                y1={y}
                y2={y}
                stroke="rgba(148,163,184,0.12)"
                strokeDasharray={t === 0 ? undefined : '3 4'}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fill="#64748b"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Area fill & stroke */}
        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {/* X axis ticks */}
        {points.length > 1 &&
          [0, Math.floor(points.length / 2), points.length - 1].map((idx) => (
            <text
              key={idx}
              x={points[idx].x}
              y={h - 6}
              textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
              fill="#64748b"
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
            >
              {points[idx].label}
            </text>
          ))}

        {/* Active crosshair */}
        {activePoint && (
          <g>
            <line
              x1={activePoint.x}
              x2={activePoint.x}
              y1={padT}
              y2={padT + innerH}
              stroke={color}
              strokeOpacity="0.35"
              strokeDasharray="3 3"
            />
            <circle cx={activePoint.x} cy={activePoint.y} r="7" fill={color} fillOpacity="0.2" />
            <circle cx={activePoint.x} cy={activePoint.y} r="3.5" fill={color} stroke="#05070e" strokeWidth="1.5" />
          </g>
        )}
      </svg>

      {activePoint && (
        <div className="mt-2 flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
          <span>Sample · {activePoint.label}</span>
          <span className="text-slate-200">
            {activePoint.v} {unit}
          </span>
        </div>
      )}
    </div>
  );
};

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ onNavigate }) => {
  const [data, setData] = useState<AnalyticsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState<MetricFocus>('heapMb');
  const [windowSize, setWindowSize] = useState<'15' | '30' | 'all'>('30');
  const [refreshing, setRefreshing] = useState(false);

  const loadAnalytics = async (showSpin = false) => {
    if (showSpin) setRefreshing(true);
    try {
      const res = await fetch('/api/analytics');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as AnalyticsSnapshot;
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics.');
    } finally {
      if (showSpin) setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadAnalytics();
    const timer = window.setInterval(() => {
      void loadAnalytics();
    }, 2000);
    return () => window.clearInterval(timer);
  }, []);

  const visibleSeries = useMemo(() => {
    if (!data) return [];
    if (windowSize === '15') return data.series.slice(-15);
    if (windowSize === '30') return data.series.slice(-30);
    return data.series;
  }, [data, windowSize]);

  const latest = data?.series[data.series.length - 1];
  const maxLangCount = useMemo(() => {
    if (!data) return 1;
    return Math.max(1, ...Object.values(data.compilesByLanguage));
  }, [data]);

  const meta = METRIC_META[focus];

  if (error && !data) {
    return (
      <div className="mx-auto max-w-[1280px] px-6 py-12">
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-6">
          <p className="font-medium text-rose-200">Analytics stream unavailable</p>
          <p className="mt-1 text-sm text-rose-300/80">{error}</p>
          <button
            type="button"
            onClick={() => void loadAnalytics(true)}
            className="mt-4 rounded-md border border-rose-400/40 px-4 py-2 text-xs font-medium text-rose-100 hover:bg-rose-500/20 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1340px] px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">
            Real-Time Server Telemetry · Updated every 2s
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold text-white">Analytics Overview</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#0b101b] p-1 border border-slate-800/80">
            {([
              { id: '15', label: '30s' },
              { id: '30', label: '60s' },
              { id: 'all', label: 'All' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setWindowSize(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  windowSize === opt.id
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadAnalytics(true)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0b101b] px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Flat single-elevation KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800/90 bg-[#0b101b] p-5">
          <p className="text-xs text-slate-400">Heap Memory</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-cyan-300">
            {latest ? `${latest.heapMb} MB` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            RSS {latest ? `${latest.rssMb} MB` : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0b101b] p-5">
          <p className="text-xs text-slate-400">Total Compiles</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-white">
            {data ? data.totalCompiles : '—'}
          </p>
          <p className="mt-1 text-xs text-emerald-400 font-mono tabular-nums">
            {data ? `${data.successRate}% success · ${data.avgCompileMs}ms avg` : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0b101b] p-5">
          <p className="text-xs text-slate-400">Workspace Users</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-white">
            {data ? data.totalUsers : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {data ? `${data.activeUsers} active · ${data.suspendedUsers} suspended` : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0b101b] p-5">
          <p className="text-xs text-slate-400">Server Uptime</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-violet-300">
            {data ? formatUptime(data.uptimeSec) : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {data ? `${data.nodeVersion} · ${data.platform}` : '—'}
          </p>
        </div>
      </div>

      {/* Main Chart + Language Distribution Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2 rounded-xl border border-slate-800/90 bg-[#0b101b] p-6 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">{meta.label}</h2>
              <p className="text-xs text-slate-400 mt-0.5">{meta.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#05070e] p-1">
              {(Object.keys(METRIC_META) as MetricFocus[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFocus(k)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    focus === k
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {METRIC_META[k].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 flex flex-col justify-end">
            <LiveAreaChart
              series={visibleSeries}
              metricKey={focus}
              color={meta.color}
              unit={meta.unit}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0b101b] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">Runtime Activity</h2>
              <button
                type="button"
                onClick={() => onNavigate('compiler')}
                className="flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer whitespace-nowrap"
              >
                <span>Open Studio</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">Executions across available compilers</p>

            <div className="mt-6 space-y-4">
              {LANGUAGES.map((lang) => {
                const count = data?.compilesByLanguage[lang.id] ?? 0;
                const rt = data?.runtimes[lang.id];
                const pct = Math.max(4, Math.round((count / maxLangCount) * 100));
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => onNavigate('compiler', lang.id)}
                    className="w-full text-left group cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-slate-200 group-hover:text-cyan-300 transition-colors">
                        {lang.label}
                        <span className="ml-2 text-slate-500 font-normal">
                          {rt ? rt.engine : lang.versionHint}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-300">{count}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800/80 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${count === 0 ? 0 : pct}%`,
                          backgroundColor: lang.accentHex,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
            <span>AI Insights Ready</span>
            <button
              type="button"
              onClick={() => onNavigate('insights')}
              className="text-cyan-300 hover:text-cyan-200 font-medium cursor-pointer"
            >
              Generate Recommendations
            </button>
          </div>
        </div>
      </div>

      {/* Recent Compiles Table */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0b101b] overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800/80">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Recent Compilations</h2>
            <p className="text-xs text-slate-400">Latest sandbox executions logged by the backend</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('users')}
            className="text-xs font-medium text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
          >
            Manage Users
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/70 text-xs text-slate-400 font-medium">
                <th className="py-3 px-6">Language</th>
                <th className="py-3 px-4">Engine</th>
                <th className="py-3 px-4">Snippet</th>
                <th className="py-3 px-4">Outcome</th>
                <th className="py-3 px-4 text-right">Duration</th>
                <th className="py-3 px-6 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-sm">
              {data && data.recentCompiles.length > 0 ? (
                data.recentCompiles.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-800/35 transition-colors">
                    <td className="py-3 px-6 font-medium text-white whitespace-nowrap uppercase font-mono text-xs">
                      {c.language}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">
                      {c.engine}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-300 max-w-xs truncate">
                      {c.codePreview}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span className={c.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                        {c.status === 'success' ? 'Exit 0' : `Exit ${c.exitCode}`}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-300 whitespace-nowrap">
                      {c.durationMs} ms
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(c.timestamp).toLocaleTimeString('en-US', { hour12: false })}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    No compilations logged yet. Run a program in the Compiler Studio to stream metrics here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
