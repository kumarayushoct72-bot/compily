import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import type {
  CompilerLanguage,
  CompileRecord,
  TelemetryPoint,
  WorkspaceUser,
} from './src/types';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client
const getAiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
};

// Runtime detection (never throws, runs once at boot)
interface RuntimeInfo {
  available: boolean;
  engine: string;
  isNative: boolean;
  cmd?: string;
}

const runtimes: Record<CompilerLanguage, RuntimeInfo> = {
  python: { available: false, engine: 'Unavailable', isNative: true },
  cpp: { available: false, engine: 'Unavailable', isNative: true },
  c: { available: false, engine: 'Unavailable', isNative: true },
  java: { available: false, engine: 'AI JVM Sandbox (Gemini)', isNative: false },
  javascript: { available: true, engine: `Node ${process.version}`, isNative: true, cmd: 'node' },
  typescript: { available: false, engine: 'Unavailable', isNative: true },
};

async function detectBinary(cmd: string, args: string[]): Promise<string | null> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, { timeout: 2500 });
    const first = (stdout || stderr).split('\n')[0]?.trim();
    return first || cmd;
  } catch {
    return null;
  }
}

async function initRuntimes() {
  const [pyVer, gppVer, gccVer, javacVer, tsxVer] = await Promise.all([
    detectBinary('python3', ['--version']),
    detectBinary('g++', ['--version']),
    detectBinary('gcc', ['--version']),
    detectBinary('javac', ['-version']),
    detectBinary('tsx', ['--version']),
  ]);

  if (pyVer) {
    runtimes.python = { available: true, engine: pyVer, isNative: true, cmd: 'python3' };
  }
  if (gppVer) {
    const match = gppVer.match(/\d+\.\d+\.\d+/);
    runtimes.cpp = { available: true, engine: `g++ ${match ? match[0] : 'C++20'}`, isNative: true, cmd: 'g++' };
  }
  if (gccVer) {
    const match = gccVer.match(/\d+\.\d+\.\d+/);
    runtimes.c = { available: true, engine: `gcc ${match ? match[0] : 'C11'}`, isNative: true, cmd: 'gcc' };
  }
  if (javacVer) {
    runtimes.java = { available: true, engine: javacVer, isNative: true, cmd: 'javac' };
  } else {
    runtimes.java = { available: true, engine: 'AI JVM Sandbox', isNative: false };
  }
  if (tsxVer) {
    runtimes.typescript = { available: true, engine: `tsx ${tsxVer}`, isNative: true, cmd: 'tsx' };
  }
}

// Persistent JSON data store (confined strictly under ./data)
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

interface StoreData {
  users: WorkspaceUser[];
  compiles: CompileRecord[];
}

const DEFAULT_USERS: WorkspaceUser[] = [
  {
    id: 'usr-101',
    name: 'Ananya Rao',
    email: 'ananya.rao@kinetix.dev',
    role: 'Admin',
    department: 'Platform Architecture',
    status: 'Active',
    avatarUrl: '/src/assets/images/avatar_lead_architect_1798043343796.jpg',
    compilesCount: 48,
    lastActiveAt: new Date(Date.now() - 4 * 60_000).toISOString(),
    createdAt: '2026-08-14T10:20:00.000Z',
  },
  {
    id: 'usr-102',
    name: 'Lukas Lindner',
    email: 'lukas.lindner@kinetix.dev',
    role: 'Architect',
    department: 'Systems & Compilers',
    status: 'Active',
    avatarUrl: '/src/assets/images/avatar_systems_eng_1798043345462.jpg',
    compilesCount: 92,
    lastActiveAt: new Date(Date.now() - 12 * 60_000).toISOString(),
    createdAt: '2026-09-02T14:05:00.000Z',
  },
  {
    id: 'usr-103',
    name: 'Ren Takahashi',
    email: 'ren.takahashi@kinetix.dev',
    role: 'Engineer',
    department: 'Applied AI',
    status: 'Active',
    avatarUrl: '/src/assets/images/avatar_ai_researcher_1798043345332.jpg',
    compilesCount: 64,
    lastActiveAt: new Date(Date.now() - 28 * 60_000).toISOString(),
    createdAt: '2026-09-19T08:40:00.000Z',
  },
  {
    id: 'usr-104',
    name: 'Maya Patel',
    email: 'maya.patel@kinetix.dev',
    role: 'Analyst',
    department: 'Runtime Telemetry',
    status: 'Active',
    compilesCount: 31,
    lastActiveAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
    createdAt: '2026-10-03T16:15:00.000Z',
  },
  {
    id: 'usr-105',
    name: 'Tomasz Kowalski',
    email: 'tomasz.k@kinetix.dev',
    role: 'Engineer',
    department: 'Graphics & Physics',
    status: 'Active',
    compilesCount: 77,
    lastActiveAt: new Date(Date.now() - 5 * 3600_000).toISOString(),
    createdAt: '2026-10-21T11:30:00.000Z',
  },
  {
    id: 'usr-106',
    name: 'Claire Dubois',
    email: 'claire.dubois@kinetix.dev',
    role: 'Viewer',
    department: 'Product Operations',
    status: 'Suspended',
    compilesCount: 9,
    lastActiveAt: new Date(Date.now() - 4 * 86400_000).toISOString(),
    createdAt: '2026-11-08T09:50:00.000Z',
  },
];

const DEFAULT_COMPILES: CompileRecord[] = [
  {
    id: 'cmp-1',
    language: 'cpp',
    engine: 'g++ 12.2.0',
    durationMs: 284,
    exitCode: 0,
    status: 'success',
    codePreview: 'std::cout << "Kinetic orbit trajectory (C++20)";',
    timestamp: new Date(Date.now() - 18 * 60_000).toISOString(),
  },
  {
    id: 'cmp-2',
    language: 'python',
    engine: 'Python 3.11.2',
    durationMs: 42,
    exitCode: 0,
    status: 'success',
    codePreview: 'def step_orbit(angle, radius=1.0, angular_vel=0.45):',
    timestamp: new Date(Date.now() - 11 * 60_000).toISOString(),
  },
  {
    id: 'cmp-3',
    language: 'c',
    engine: 'gcc 12.2.0',
    durationMs: 196,
    exitCode: 0,
    status: 'success',
    codePreview: 'printf("Kinetic orbit trajectory (C11):\\n");',
    timestamp: new Date(Date.now() - 5 * 60_000).toISOString(),
  },
];

let store: StoreData = { users: [...DEFAULT_USERS], compiles: [...DEFAULT_COMPILES] };

function ensureStoreLoaded() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      if (Array.isArray(parsed.users) && Array.isArray(parsed.compiles)) {
        store = { users: parsed.users, compiles: parsed.compiles };
        return;
      }
    }
    persistStore();
  } catch {
    store = { users: [...DEFAULT_USERS], compiles: [...DEFAULT_COMPILES] };
  }
}

function persistStore() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf-8');
    fs.renameSync(tmp, STORE_PATH);
  } catch {
    // Non-fatal persistence fallback
  }
}

ensureStoreLoaded();

// Live rolling telemetry ring buffer (real Node.js metrics)
const TELEMETRY_LIMIT = 45;
const telemetrySeries: TelemetryPoint[] = [];
let requestCounterWindow = 0;
let lastCompileLatencyMs = 42;
let lastTick = performance.now();

function sampleTelemetry() {
  const now = performance.now();
  const expectedDelta = 2000;
  const lag = Math.max(0, Number((now - lastTick - expectedDelta).toFixed(1)));
  lastTick = now;

  const mem = process.memoryUsage();
  const load = os.loadavg()[0] || 0;
  const date = new Date();
  const label = date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const point: TelemetryPoint = {
    timestamp: date.toISOString(),
    label,
    heapMb: Number((mem.heapUsed / 1024 / 1024).toFixed(1)),
    rssMb: Number((mem.rss / 1024 / 1024).toFixed(1)),
    cpuLoad: Number(Math.min(100, Math.max(1, (load / Math.max(1, os.cpus().length)) * 100)).toFixed(1)),
    eventLoopLagMs: Math.min(250, lag),
    requestsPerMin: Math.max(1, requestCounterWindow * 30),
    compileLatencyMs: lastCompileLatencyMs,
  };

  requestCounterWindow = 0;
  telemetrySeries.push(point);
  if (telemetrySeries.length > TELEMETRY_LIMIT) {
    telemetrySeries.shift();
  }
}

// Seed initial points immediately so charts are populated on first paint
for (let i = 10; i >= 0; i--) {
  const mem = process.memoryUsage();
  const t = new Date(Date.now() - i * 2000);
  const load = os.loadavg()[0] || 0.25;
  telemetrySeries.push({
    timestamp: t.toISOString(),
    label: t.toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    heapMb: Number((mem.heapUsed / 1024 / 1024).toFixed(1)),
    rssMb: Number((mem.rss / 1024 / 1024).toFixed(1)),
    cpuLoad: Number(Math.min(100, Math.max(1, (load / Math.max(1, os.cpus().length)) * 100)).toFixed(1)),
    eventLoopLagMs: 0.4,
    requestsPerMin: 24,
    compileLatencyMs: lastCompileLatencyMs,
  });
}

setInterval(sampleTelemetry, 2000).unref();

// Safe child process execution (shell: false, hard timeout, output byte cap)
interface ProcessRunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
}

const MAX_OUTPUT_BYTES = 64 * 1024;

function runProcess(
  command: string,
  args: string[],
  cwd: string,
  stdinData: string,
  timeoutMs: number,
): Promise<ProcessRunResult> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const child = spawn(command, args, {
      cwd,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
        HOME: cwd,
        TMPDIR: cwd,
      },
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    const append = (current: string, chunk: Buffer) => {
      if (current.length >= MAX_OUTPUT_BYTES) return current;
      const slice = chunk.toString('utf-8');
      return (current + slice).slice(0, MAX_OUTPUT_BYTES);
    };

    child.stdout.on('data', (chunk: Buffer) => {
      stdout = append(stdout, chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = append(stderr, chunk);
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout,
        stderr: stderr || err.message,
        exitCode: 127,
        timedOut: false,
      });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout,
        stderr: timedOut ? `${stderr}\nProcess terminated: exceeded ${timeoutMs / 1000}s execution timeout.`.trim() : stderr,
        exitCode: timedOut ? 124 : (code ?? 1),
        timedOut,
      });
    });

    if (stdinData) {
      try {
        child.stdin.write(stdinData);
      } catch {
        // Ignore broken pipe
      }
    }
    child.stdin.end();
  });
}

// Validation schemas
const createUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  role: z.enum(['Admin', 'Architect', 'Engineer', 'Analyst', 'Viewer']),
  department: z.string().trim().min(2).max(80),
  status: z.enum(['Active', 'Suspended']).optional().default('Active'),
});

const updateUserSchema = createUserSchema.partial();

const compileSchema = z.object({
  language: z.enum(['python', 'cpp', 'c', 'java', 'javascript', 'typescript']),
  code: z.string().min(1).max(50_000),
  stdin: z.string().max(10_000).optional().default(''),
});

const recommendationsSchema = z.object({
  focus: z.string().max(400).optional().default(''),
});

const analyzeCodeSchema = z.object({
  language: z.enum(['python', 'cpp', 'c', 'java', 'javascript', 'typescript']),
  code: z.string().min(1).max(50_000),
  mode: z.enum(['optimize', 'explain', 'debug', 'convert']).optional().default('optimize'),
  targetLanguage: z.enum(['python', 'cpp', 'c', 'java', 'javascript', 'typescript']).optional(),
});

// Express app setup
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

// Track API request rate
app.use('/api', (_req, _res, next) => {
  requestCounterWindow++;
  next();
});

// Analytics endpoint
app.get('/api/analytics', (_req: Request, res: Response) => {
  const counts: Record<CompilerLanguage, number> = {
    python: 0,
    cpp: 0,
    c: 0,
    java: 0,
    javascript: 0,
    typescript: 0,
  };
  let successCount = 0;
  let totalDuration = 0;

  for (const c of store.compiles) {
    counts[c.language] = (counts[c.language] || 0) + 1;
    if (c.status === 'success') successCount++;
    totalDuration += c.durationMs;
  }

  const totalCompiles = store.compiles.length;
  const activeUsers = store.users.filter((u) => u.status === 'Active').length;

  res.json({
    uptimeSec: Math.round(process.uptime()),
    nodeVersion: process.version,
    platform: `${os.platform()} ${os.arch()}`,
    totalCompiles,
    successRate: totalCompiles > 0 ? Number(((successCount / totalCompiles) * 100).toFixed(1)) : 100,
    avgCompileMs: totalCompiles > 0 ? Math.round(totalDuration / totalCompiles) : 0,
    totalUsers: store.users.length,
    activeUsers,
    suspendedUsers: store.users.length - activeUsers,
    compilesByLanguage: counts,
    recentCompiles: store.compiles.slice(0, 12),
    series: telemetrySeries,
    runtimes: Object.fromEntries(
      Object.entries(runtimes).map(([k, v]) => [k, { available: v.available, engine: v.engine, isNative: v.isNative }]),
    ),
  });
});

// Users CRUD
app.get('/api/users', (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const role = typeof req.query.role === 'string' ? req.query.role : 'all';

  const filtered = store.users.filter((u) => {
    const matchQuery =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.department.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q);
    const matchStatus = status === 'all' || u.status === status;
    const matchRole = role === 'all' || u.role === role;
    return matchQuery && matchStatus && matchRole;
  });

  res.json({ users: filtered });
});

app.post('/api/users', (req: Request, res: Response) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user payload.' });
    return;
  }

  const emailTaken = store.users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
  if (emailTaken) {
    res.status(409).json({ error: 'A user with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const newUser: WorkspaceUser = {
    id: `usr-${randomUUID().slice(0, 8)}`,
    name: parsed.data.name,
    email: parsed.data.email,
    role: parsed.data.role,
    department: parsed.data.department,
    status: parsed.data.status,
    compilesCount: 0,
    lastActiveAt: now,
    createdAt: now,
  };

  store.users.unshift(newUser);
  persistStore();
  res.status(201).json({ user: newUser });
});

app.patch('/api/users/:id', (req: Request, res: Response) => {
  const userId = String(req.params.id);
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
    return;
  }

  if (parsed.data.email) {
    const emailConflict = store.users.some(
      (u) => u.id !== userId && u.email.toLowerCase() === parsed.data.email!.toLowerCase(),
    );
    if (emailConflict) {
      res.status(409).json({ error: 'Another user already uses that email.' });
      return;
    }
  }

  const updated: WorkspaceUser = {
    ...store.users[idx],
    ...parsed.data,
    lastActiveAt: new Date().toISOString(),
  };
  store.users[idx] = updated;
  persistStore();
  res.json({ user: updated });
});

app.delete('/api/users/:id', (req: Request, res: Response) => {
  const userId = String(req.params.id);
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  store.users.splice(idx, 1);
  persistStore();
  res.json({ ok: true });
});

// Multi-language compiler endpoint
app.post('/api/compile', async (req: Request, res: Response) => {
  const parsed = compileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid compiler request.' });
    return;
  }

  const { language, code, stdin } = parsed.data;
  const start = performance.now();
  const runtime = runtimes[language];

  let stdout = '';
  let stderr = '';
  let exitCode = 0;
  let isSimulated = false;
  let note: string | undefined;

  if (language === 'java' && !runtime.isNative) {
    // No local javac/java installed in container — execute honestly via Gemini AI JVM Sandbox
    try {
      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are a strict, accurate Java compiler and JVM runtime simulator (JDK 21). Evaluate the provided Java source code carefully line-by-line, including exact math, loops, printf formatting, and any syntax or runtime errors. Never invent extra prose outside the JSON fields.',
        input: `Compile and run this Java program.\n\nSOURCE:\n${code}\n\nSTDIN:\n${stdin || '(empty)'}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              stdout: { type: 'string', description: 'Exact standard output produced by the Java program.' },
              stderr: { type: 'string', description: 'Compiler or runtime errors if any, otherwise empty string.' },
              exitCode: { type: 'integer', description: '0 on success, non-zero on compile or runtime error.' },
            },
            required: ['stdout', 'stderr', 'exitCode'],
          },
        },
        generation_config: { thinking_level: 'low' },
      });

      const raw = interaction.output_text?.trim() || '{}';
      const result = JSON.parse(raw) as { stdout?: string; stderr?: string; exitCode?: number };
      stdout = String(result.stdout ?? '');
      stderr = String(result.stderr ?? '');
      exitCode = Number.isInteger(result.exitCode) ? Number(result.exitCode) : (stderr ? 1 : 0);
      isSimulated = true;
      note = 'Local JDK is not installed in this container; executed via AI JVM Sandbox.';
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI JVM Sandbox execution failed.';
      res.status(502).json({ error: msg });
      return;
    }
  } else {
    // Native isolated temp directory execution (shell: false)
    let tmpDir = '';
    try {
      tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'kinetix-run-'));
      if (language === 'python') {
        const file = path.join(tmpDir, 'main.py');
        await fs.promises.writeFile(file, code, 'utf-8');
        const out = await runProcess('python3', ['-I', file], tmpDir, stdin, 4500);
        stdout = out.stdout;
        stderr = out.stderr;
        exitCode = out.exitCode;
      } else if (language === 'javascript') {
        const file = path.join(tmpDir, 'main.mjs');
        await fs.promises.writeFile(file, code, 'utf-8');
        const out = await runProcess('node', [file], tmpDir, stdin, 4500);
        stdout = out.stdout;
        stderr = out.stderr;
        exitCode = out.exitCode;
      } else if (language === 'typescript') {
        const file = path.join(tmpDir, 'main.ts');
        await fs.promises.writeFile(file, code, 'utf-8');
        const out = await runProcess('tsx', [file], tmpDir, stdin, 5500);
        stdout = out.stdout;
        stderr = out.stderr;
        exitCode = out.exitCode;
      } else if (language === 'cpp') {
        const src = path.join(tmpDir, 'main.cpp');
        const bin = path.join(tmpDir, 'main_bin');
        await fs.promises.writeFile(src, code, 'utf-8');
        const compileOut = await runProcess(
          'g++',
          ['-std=c++20', '-O2', '-Wall', src, '-o', bin, '-lm'],
          tmpDir,
          '',
          6000,
        );
        if (compileOut.exitCode !== 0) {
          stdout = compileOut.stdout;
          stderr = compileOut.stderr || 'Compilation failed.';
          exitCode = compileOut.exitCode;
        } else {
          const runOut = await runProcess(bin, [], tmpDir, stdin, 4000);
          stdout = runOut.stdout;
          stderr = compileOut.stderr ? `${compileOut.stderr}\n${runOut.stderr}`.trim() : runOut.stderr;
          exitCode = runOut.exitCode;
        }
      } else if (language === 'c') {
        const src = path.join(tmpDir, 'main.c');
        const bin = path.join(tmpDir, 'main_bin');
        await fs.promises.writeFile(src, code, 'utf-8');
        const compileOut = await runProcess(
          'gcc',
          ['-std=c11', '-O2', '-Wall', src, '-o', bin, '-lm'],
          tmpDir,
          '',
          6000,
        );
        if (compileOut.exitCode !== 0) {
          stdout = compileOut.stdout;
          stderr = compileOut.stderr || 'Compilation failed.';
          exitCode = compileOut.exitCode;
        } else {
          const runOut = await runProcess(bin, [], tmpDir, stdin, 4000);
          stdout = runOut.stdout;
          stderr = compileOut.stderr ? `${compileOut.stderr}\n${runOut.stderr}`.trim() : runOut.stderr;
          exitCode = runOut.exitCode;
        }
      } else if (language === 'java') {
        const classMatch = code.match(/public\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/);
        const className = classMatch ? classMatch[1] : 'Main';
        const src = path.join(tmpDir, `${className}.java`);
        await fs.promises.writeFile(src, code, 'utf-8');
        const compileOut = await runProcess('javac', [src], tmpDir, '', 7000);
        if (compileOut.exitCode !== 0) {
          stdout = compileOut.stdout;
          stderr = compileOut.stderr || 'Compilation failed.';
          exitCode = compileOut.exitCode;
        } else {
          const runOut = await runProcess('java', ['-cp', tmpDir, className], tmpDir, stdin, 4500);
          stdout = runOut.stdout;
          stderr = runOut.stderr;
          exitCode = runOut.exitCode;
        }
      }
    } catch (err) {
      stderr = err instanceof Error ? err.message : 'Execution failed.';
      exitCode = 1;
    } finally {
      if (tmpDir) {
        await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }

  const durationMs = Math.max(1, Math.round(performance.now() - start));
  lastCompileLatencyMs = durationMs;

  const firstMeaningfulLine =
    code
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.length > 0 && !l.startsWith('//') && !l.startsWith('#')) || code.slice(0, 60);

  const record: CompileRecord = {
    id: `cmp-${randomUUID().slice(0, 8)}`,
    language,
    engine: runtime.engine,
    durationMs,
    exitCode,
    status: exitCode === 0 ? 'success' : 'error',
    codePreview: firstMeaningfulLine.slice(0, 72),
    timestamp: new Date().toISOString(),
  };

  store.compiles.unshift(record);
  if (store.compiles.length > 50) store.compiles.length = 50;
  persistStore();

  res.json({
    stdout,
    stderr,
    exitCode,
    durationMs,
    engine: runtime.engine,
    isSimulated,
    note,
    record,
  });
});

// Global search endpoint
app.get('/api/search', (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const results: Array<{
    id: string;
    type: string;
    title: string;
    subtitle: string;
    targetView: string;
    language?: CompilerLanguage;
    physicsMode?: string;
  }> = [];

  for (const u of store.users) {
    if (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.department.toLowerCase().includes(q)) {
      results.push({
        id: `search-u-${u.id}`,
        type: 'user',
        title: u.name,
        subtitle: `${u.role} · ${u.department} · ${u.status}`,
        targetView: 'users',
      });
    }
  }

  for (const c of store.compiles.slice(0, 8)) {
    if (!q || c.language.toLowerCase().includes(q) || c.codePreview.toLowerCase().includes(q)) {
      results.push({
        id: `search-c-${c.id}`,
        type: 'compile',
        title: `${c.language.toUpperCase()} run · ${c.durationMs}ms`,
        subtitle: c.codePreview,
        targetView: 'compiler',
        language: c.language,
      });
    }
  }

  res.json({ results: results.slice(0, 12) });
});

// AI Recommendations endpoint (real Gemini API)
app.post('/api/ai/recommendations', async (req: Request, res: Response) => {
  const parsed = recommendationsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid recommendation query.' });
    return;
  }

  try {
    const ai = getAiClient();
    const latest = telemetrySeries[telemetrySeries.length - 1];
    const activeCount = store.users.filter((u) => u.status === 'Active').length;
    const suspendedCount = store.users.length - activeCount;
    const langCounts = store.compiles.reduce<Record<string, number>>((acc, c) => {
      acc[c.language] = (acc[c.language] || 0) + 1;
      return acc;
    }, {});

    const contextSummary = {
      focus: parsed.data.focus || 'general platform performance, compilers, team efficiency, and 3D physics',
      memoryHeapMb: latest?.heapMb ?? 0,
      cpuLoadPercent: latest?.cpuLoad ?? 0,
      eventLoopLagMs: latest?.eventLoopLagMs ?? 0,
      totalUsers: store.users.length,
      activeUsers: activeCount,
      suspendedUsers: suspendedCount,
      totalCompiles: store.compiles.length,
      compilesByLanguage: langCounts,
      recentErrors: store.compiles.filter((c) => c.status === 'error').length,
      availableRuntimes: Object.entries(runtimes).map(([lang, r]) => `${lang}:${r.engine}`),
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are Kinetix Systems Advisor. Generate 4 crisp, practical, high-impact recommendations grounded in the provided live platform telemetry, user counts, and compiler usage. Avoid buzzwords or fluff.',
      input: `Live workspace snapshot:\n${JSON.stringify(contextSummary, null, 2)}\n\nGenerate 4 actionable recommendations.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            recommendations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  category: { type: 'string', enum: ['Performance', 'Compiler', 'Team', 'Security'] },
                  priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
                  title: { type: 'string' },
                  summary: { type: 'string' },
                  actionLabel: { type: 'string' },
                  targetView: { type: 'string', enum: ['arena', 'analytics', 'users', 'compiler', 'insights'] },
                  targetLanguage: { type: 'string', enum: ['python', 'cpp', 'c', 'java', 'javascript', 'typescript'] },
                  impactMetric: { type: 'string' },
                },
                required: ['id', 'category', 'priority', 'title', 'summary', 'actionLabel', 'targetView', 'impactMetric'],
              },
            },
          },
          required: ['recommendations'],
        },
      },
      generation_config: { thinking_level: 'low' },
    });

    const raw = interaction.output_text?.trim() || '{}';
    const data = JSON.parse(raw) as { recommendations?: unknown[] };
    res.json({ recommendations: data.recommendations ?? [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate AI recommendations.';
    res.status(502).json({ error: message });
  }
});

// AI Code Advisor endpoint (explain / optimize / debug / convert)
app.post('/api/ai/analyze-code', async (req: Request, res: Response) => {
  const parsed = analyzeCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid code analysis payload.' });
    return;
  }

  try {
    const ai = getAiClient();
    const { language, code, mode, targetLanguage } = parsed.data;
    const goal =
      mode === 'convert'
        ? `Convert the ${language} code faithfully into idiomatic ${targetLanguage || 'python'}.`
        : mode === 'debug'
          ? `Find bugs, edge cases, or performance flaws in this ${language} code and provide a fixed version.`
          : mode === 'explain'
            ? `Clearly explain how this ${language} code works, its time/space complexity, and return the code cleanly commented.`
            : `Optimize this ${language} code for clarity and speed while preserving exact output.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a senior systems & compiler engineer. Return concise, technically accurate analysis and working source code with no markdown fences inside improvedCode.',
      input: `${goal}\n\nSOURCE (${language}):\n${code}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            complexity: { type: 'string' },
            issues: { type: 'array', items: { type: 'string' } },
            improvements: { type: 'array', items: { type: 'string' } },
            improvedCode: { type: 'string' },
          },
          required: ['summary', 'complexity', 'issues', 'improvements', 'improvedCode'],
        },
      },
      generation_config: { thinking_level: 'low' },
    });

    const raw = interaction.output_text?.trim() || '{}';
    const data = JSON.parse(raw);
    res.json({ ...data, targetLanguage: mode === 'convert' ? targetLanguage || 'python' : language });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Code analysis failed.';
    res.status(502).json({ error: message });
  }
});

// ============================================================
// VS Code-Style Persistent Workspace Filesystem API
// Strictly confined inside ./workspace to block path traversal
// ============================================================
const WORKSPACE_ROOT = path.resolve(process.cwd(), 'workspace');
const MAX_FILE_BYTES = 256 * 1024;

function normalizeRelPath(input: string): string {
  const cleaned = input.replace(/\\/g, '/').trim().replace(/^\/+/, '');
  return cleaned;
}

function resolveWorkspacePath(rawInput: string, allowRoot = false): { rel: string; abs: string } {
  if (typeof rawInput !== 'string' || rawInput.includes('\0')) {
    throw new Error('Invalid file path.');
  }
  const rel = normalizeRelPath(rawInput);
  if (!rel) {
    if (allowRoot) return { rel: '', abs: WORKSPACE_ROOT };
    throw new Error('File path cannot be empty.');
  }
  if (/^[a-zA-Z]:/.test(rel) || rel.split('/').some((seg) => seg === '..' || seg === '.')) {
    throw new Error('Path traversal is not allowed.');
  }
  if (rel.length > 260) {
    throw new Error('Path is too long.');
  }
  const abs = path.resolve(WORKSPACE_ROOT, rel);
  if (abs !== WORKSPACE_ROOT && !abs.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Path escapes workspace boundary.');
  }
  return { rel: path.relative(WORKSPACE_ROOT, abs).replace(/\\/g, '/'), abs };
}

function seedWorkspaceIfEmpty() {
  try {
    if (!fs.existsSync(WORKSPACE_ROOT)) {
      fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });
    }
    const entries = fs.readdirSync(WORKSPACE_ROOT);
    if (entries.length > 0) return;

    const starters: Record<string, string> = {
      'projects/hello.py': `import math\n\ndef orbit_point(step: int, radius: float = 3.0):\n    angle = step * 0.55\n    return round(radius * math.cos(angle), 3), round(radius * math.sin(angle), 3)\n\nprint("Kinetix Python auto-save workspace ready!")\nfor i in range(1, 6):\n    print(f"  step={i}  coords={orbit_point(i)}")\n`,
      'projects/orbit.cpp': `#include <iostream>\n#include <vector>\n\nint main() {\n    std::vector<int> values = {10, 20, 30, 40, 50};\n    int sum = 0;\n    for (int v : values) sum += v;\n    std::cout << "C++20 sum = " << sum << "\\n";\n    return 0;\n}\n`,
      'projects/demo.c': `#include <stdio.h>\n\nint main(void) {\n    for (int i = 1; i <= 5; ++i) {\n        printf("C11 tick %d -> squared %d\\n", i, i * i);\n    }\n    return 0;\n}\n`,
      'projects/Main.java': `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from Java workspace!");\n        int total = 0;\n        for (int i = 1; i <= 5; i++) total += i;\n        System.out.println("Sum 1..5 = " + total);\n    }\n}\n`,
      'web/index.html': `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <style>\n    body {\n      margin: 0; min-height: 100vh; display: grid; place-items: center;\n      background: radial-gradient(circle at top, #0f2942, #05070e);\n      color: #e2e8f0; font-family: system-ui, sans-serif;\n    }\n    .card {\n      padding: 28px 36px; border-radius: 14px; text-align: center;\n      background: rgba(11, 16, 27, 0.9); border: 1px solid rgba(0, 229, 255, 0.35);\n      box-shadow: 0 0 36px -8px rgba(0, 229, 255, 0.45);\n    }\n    button {\n      margin-top: 14px; padding: 8px 18px; border: 0; border-radius: 8px;\n      background: #00e5ff; color: #05070e; font-weight: 700; cursor: pointer;\n    }\n  </style>\n</head>\n<body>\n  <div class="card">\n    <h2>Live HTML Preview</h2>\n    <p id="msg">Edit this file — auto-save updates automatically!</p>\n    <button onclick="bump()">Click Pulse</button>\n  </div>\n  <script>\n    let count = 0;\n    function bump() {\n      count++;\n      document.getElementById('msg').textContent = 'Clicked ' + count + ' times!';\n    }\n  </script>\n</body>\n</html>\n`,
      'config/sample.json': `{\n  "workspace": "Kinetix IDE",\n  "autoSave": true,\n  "debounceMs": 450,\n  "supportedExtensions": [".py", ".cpp", ".c", ".java", ".js", ".ts", ".html", ".json", ".md", ".txt"]\n}\n`,
      'README.md': `# Kinetix Workspace\n\nCreate files in any folder with **any extension** (.py, .cpp, .c, .java, .js, .ts, .html, .json, .md, .txt, and more).\n\n- **Auto-Save**: Every edit saves automatically after 450ms (or press Ctrl+S / Cmd+S).\n- **Save Anywhere**: Create nested folders inside this workspace or click **Save to PC** to save directly to your computer.\n- **Run & Preview**: Click **Run** (Ctrl/Cmd+Enter) to execute code or preview HTML, JSON, and Markdown.\n`,
    };

    for (const [rel, content] of Object.entries(starters)) {
      const { abs } = resolveWorkspacePath(rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content, 'utf-8');
    }
  } catch {
    // Non-fatal seed error
  }
}

seedWorkspaceIfEmpty();

function buildWorkspaceTree(dirAbs: string): Array<{
  name: string;
  path: string;
  type: 'file' | 'folder';
  size?: number;
  updatedAt?: string;
  children?: unknown[];
}> {
  if (!fs.existsSync(dirAbs)) return [];
  const dirents = fs.readdirSync(dirAbs, { withFileTypes: true });
  const folders: Array<{
    name: string;
    path: string;
    type: 'folder';
    children: unknown[];
  }> = [];
  const files: Array<{
    name: string;
    path: string;
    type: 'file';
    size: number;
    updatedAt: string;
  }> = [];

  for (const d of dirents) {
    if (d.name.endsWith('.kinetix-tmp')) continue;
    const childAbs = path.join(dirAbs, d.name);
    const rel = path.relative(WORKSPACE_ROOT, childAbs).replace(/\\/g, '/');
    if (d.isDirectory()) {
      folders.push({
        name: d.name,
        path: rel,
        type: 'folder',
        children: buildWorkspaceTree(childAbs),
      });
    } else if (d.isFile()) {
      const stat = fs.statSync(childAbs);
      files.push({
        name: d.name,
        path: rel,
        type: 'file',
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => a.name.localeCompare(b.name));
  return [...folders, ...files];
}

const saveFileSchema = z.object({
  path: z.string().min(1).max(260),
  content: z.string().max(MAX_FILE_BYTES),
});

const mkdirSchema = z.object({
  path: z.string().min(1).max(260),
});

const renameSchema = z.object({
  fromPath: z.string().min(1).max(260),
  toPath: z.string().min(1).max(260),
});

app.get('/api/workspace/tree', (_req: Request, res: Response) => {
  try {
    if (!fs.existsSync(WORKSPACE_ROOT)) {
      fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });
    }
    res.json({ tree: buildWorkspaceTree(WORKSPACE_ROOT) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to read workspace.' });
  }
});

app.get('/api/workspace/file', (req: Request, res: Response) => {
  try {
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const { rel, abs } = resolveWorkspacePath(rawPath);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const stat = fs.statSync(abs);
    if (stat.size > MAX_FILE_BYTES) {
      res.status(413).json({ error: 'File exceeds maximum editable size (256 KB).' });
      return;
    }
    const content = fs.readFileSync(abs, 'utf-8');
    res.json({
      path: rel,
      name: path.basename(abs),
      content,
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid file request.' });
  }
});

app.put('/api/workspace/file', (req: Request, res: Response) => {
  const parsed = saveFileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid save payload.' });
    return;
  }
  try {
    const { rel, abs } = resolveWorkspacePath(parsed.data.path);
    const parentDir = path.dirname(abs);
    fs.mkdirSync(parentDir, { recursive: true });

    const tmp = `${abs}.${process.pid}.kinetix-tmp`;
    fs.writeFileSync(tmp, parsed.data.content, 'utf-8');
    fs.renameSync(tmp, abs);

    const stat = fs.statSync(abs);
    res.json({
      path: rel,
      name: path.basename(abs),
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save file.' });
  }
});

app.post('/api/workspace/mkdir', (req: Request, res: Response) => {
  const parsed = mkdirSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid folder path.' });
    return;
  }
  try {
    const { rel, abs } = resolveWorkspacePath(parsed.data.path);
    fs.mkdirSync(abs, { recursive: true });
    res.status(201).json({ path: rel, tree: buildWorkspaceTree(WORKSPACE_ROOT) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create folder.' });
  }
});

app.post('/api/workspace/rename', (req: Request, res: Response) => {
  const parsed = renameSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid rename payload.' });
    return;
  }
  try {
    const src = resolveWorkspacePath(parsed.data.fromPath);
    const dst = resolveWorkspacePath(parsed.data.toPath);
    if (!fs.existsSync(src.abs)) {
      res.status(404).json({ error: 'Source file or folder not found.' });
      return;
    }
    if (fs.existsSync(dst.abs) && src.abs !== dst.abs) {
      res.status(409).json({ error: 'Destination path already exists.' });
      return;
    }
    fs.mkdirSync(path.dirname(dst.abs), { recursive: true });
    fs.renameSync(src.abs, dst.abs);
    res.json({ fromPath: src.rel, toPath: dst.rel, tree: buildWorkspaceTree(WORKSPACE_ROOT) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to move or rename.' });
  }
});

app.delete('/api/workspace/entry', (req: Request, res: Response) => {
  try {
    const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
    const { abs } = resolveWorkspacePath(rawPath, false);
    if (!fs.existsSync(abs)) {
      res.status(404).json({ error: 'Entry not found.' });
      return;
    }
    fs.rmSync(abs, { recursive: true, force: true });
    res.json({ ok: true, tree: buildWorkspaceTree(WORKSPACE_ROOT) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to delete entry.' });
  }
});

// JSON error guard for malformed bodies
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  res.status(400).json({ error: err.message || 'Bad request.' });
});

async function startServer() {
  await initRuntimes();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const distDir = fs.existsSync(path.join(currentDir, 'index.html'))
      ? currentDir
      : path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kinetix server listening on http://localhost:${PORT}`);
  });
}

void startServer();
