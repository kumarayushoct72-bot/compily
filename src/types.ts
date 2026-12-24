export type AppView = 'arena' | 'analytics' | 'users' | 'compiler' | 'insights';

export type PhysicsMode = 'orbit' | 'gravity' | 'vortex' | 'explode';

export type AccentTheme = 'cyan' | 'violet' | 'amber';

export type CompilerLanguage = 'python' | 'cpp' | 'c' | 'java' | 'javascript' | 'typescript';

export type UserRole = 'Admin' | 'Architect' | 'Engineer' | 'Analyst' | 'Viewer';

export type UserStatus = 'Active' | 'Suspended';

export interface WorkspaceUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  status: UserStatus;
  avatarUrl?: string;
  compilesCount: number;
  lastActiveAt: string;
  createdAt: string;
}

export interface CompileRecord {
  id: string;
  language: CompilerLanguage;
  engine: string;
  durationMs: number;
  exitCode: number;
  status: 'success' | 'error';
  codePreview: string;
  timestamp: string;
}

export interface CompileResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  engine: string;
  isSimulated: boolean;
  note?: string;
  record?: CompileRecord;
}

export interface TelemetryPoint {
  timestamp: string;
  label: string;
  heapMb: number;
  rssMb: number;
  cpuLoad: number;
  eventLoopLagMs: number;
  requestsPerMin: number;
  compileLatencyMs: number;
}

export interface AnalyticsSnapshot {
  uptimeSec: number;
  nodeVersion: string;
  platform: string;
  totalCompiles: number;
  successRate: number;
  avgCompileMs: number;
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  compilesByLanguage: Record<CompilerLanguage, number>;
  recentCompiles: CompileRecord[];
  series: TelemetryPoint[];
  runtimes: Record<CompilerLanguage, { available: boolean; engine: string; isNative: boolean }>;
}

export interface AiRecommendation {
  id: string;
  category: 'Performance' | 'Compiler' | 'Team' | 'Security';
  priority: 'High' | 'Medium' | 'Low';
  title: string;
  summary: string;
  actionLabel: string;
  targetView: AppView;
  targetLanguage?: CompilerLanguage;
  targetPhysicsMode?: PhysicsMode;
  impactMetric: string;
}

export interface CodeAnalysisResult {
  summary: string;
  complexity: string;
  issues: string[];
  improvements: string[];
  improvedCode: string;
  targetLanguage?: CompilerLanguage;
}

export interface SearchResultItem {
  id: string;
  type: 'view' | 'user' | 'language' | 'compile' | 'command';
  title: string;
  subtitle: string;
  targetView: AppView;
  language?: CompilerLanguage;
  physicsMode?: PhysicsMode;
}

export interface WorkspaceNode {
  name: string;
  path: string;
  type: 'file' | 'folder';
  size?: number;
  updatedAt?: string;
  children?: WorkspaceNode[];
}

export interface WorkspaceFileData {
  path: string;
  name: string;
  content: string;
  size: number;
  updatedAt: string;
}

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

