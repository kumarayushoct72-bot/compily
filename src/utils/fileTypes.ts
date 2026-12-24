import type { CompilerLanguage } from '../types';

export type FileExecutionKind =
  | { kind: 'compile'; language: CompilerLanguage; label: string }
  | { kind: 'html'; label: string }
  | { kind: 'json'; label: string }
  | { kind: 'markdown'; label: string }
  | { kind: 'text'; label: string };

export function getExtension(filePath: string): string {
  const base = filePath.split('/').pop() || '';
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

export function getExecutionKind(filePath: string): FileExecutionKind {
  const ext = getExtension(filePath);
  switch (ext) {
    case 'py':
      return { kind: 'compile', language: 'python', label: 'Python 3' };
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
      return { kind: 'compile', language: 'cpp', label: 'C++20 (g++)' };
    case 'c':
    case 'h':
      return { kind: 'compile', language: 'c', label: 'C11 (gcc)' };
    case 'java':
      return { kind: 'compile', language: 'java', label: 'Java Sandbox' };
    case 'js':
    case 'mjs':
    case 'cjs':
      return { kind: 'compile', language: 'javascript', label: 'Node.js' };
    case 'ts':
    case 'mts':
      return { kind: 'compile', language: 'typescript', label: 'TypeScript' };
    case 'html':
    case 'htm':
      return { kind: 'html', label: 'Live HTML Preview' };
    case 'json':
      return { kind: 'json', label: 'JSON Validator' };
    case 'md':
    case 'markdown':
      return { kind: 'markdown', label: 'Markdown Preview' };
    default:
      return { kind: 'text', label: ext ? `.${ext.toUpperCase()} File` : 'Plain Text' };
  }
}

export function getExtColor(filePath: string): string {
  const ext = getExtension(filePath);
  switch (ext) {
    case 'py': return '#00e5ff';
    case 'cpp':
    case 'cc':
    case 'cxx': return '#a855f7';
    case 'c': return '#38bdf8';
    case 'java': return '#f59e0b';
    case 'js':
    case 'mjs': return '#10b981';
    case 'ts':
    case 'mts': return '#60a5fa';
    case 'html':
    case 'htm': return '#fb7185';
    case 'css': return '#c084fc';
    case 'json': return '#fbbf24';
    case 'md': return '#94a3b8';
    default: return '#cbd5e1';
  }
}

export function getExtTag(filePath: string): string {
  const ext = getExtension(filePath);
  if (!ext) return 'TXT';
  return ext.toUpperCase().slice(0, 4);
}

export function starterForFilename(filePath: string): string {
  const base = filePath.split('/').pop() || 'file';
  const ext = getExtension(filePath);
  const className = base.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_]/g, '') || 'Main';

  switch (ext) {
    case 'py':
      return `# ${base}\nprint("Hello from ${base}!")\n`;
    case 'cpp':
    case 'cc':
    case 'cxx':
      return `#include <iostream>\n\nint main() {\n    std::cout << "Hello from ${base}!\\n";\n    return 0;\n}\n`;
    case 'c':
      return `#include <stdio.h>\n\nint main(void) {\n    printf("Hello from ${base}!\\n");\n    return 0;\n}\n`;
    case 'java':
      return `public class ${/^[A-Za-z_]/.test(className) ? className : 'Main'} {\n    public static void main(String[] args) {\n        System.out.println("Hello from ${base}!");\n    }\n}\n`;
    case 'js':
    case 'mjs':
    case 'cjs':
      return `// ${base}\nconsole.log("Hello from ${base}!");\n`;
    case 'ts':
    case 'mts':
      return `// ${base}\nconst message: string = "Hello from ${base}!";\nconsole.log(message);\n`;
    case 'html':
    case 'htm':
      return `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <style>\n    body { background: #05070e; color: #e2e8f0; font-family: system-ui, sans-serif; padding: 32px; }\n    h1 { color: #00e5ff; }\n  </style>\n</head>\n<body>\n  <h1>${base}</h1>\n  <p>Edit and see live preview right away.</p>\n</body>\n</html>\n`;
    case 'css':
      return `/* ${base} */\nbody {\n  margin: 0;\n  background: #05070e;\n  color: #e2e8f0;\n}\n`;
    case 'json':
      return `{\n  "name": "${className}",\n  "created": "${new Date().toISOString().slice(0, 10)}"\n}\n`;
    case 'md':
    case 'markdown':
      return `# ${className}\n\nWrite notes here with **bold**, *italic*, and \`inline code\`.\n`;
    default:
      return '';
  }
}

export function formatBytes(bytes = 0): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
