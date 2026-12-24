import React from 'react';

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-cyan-300"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('*')) {
      parts.push(
        <em key={key++} className="italic text-slate-200">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export const MarkdownPreview: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split('\n');
  const nodes: React.ReactNode[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  lines.forEach((line, idx) => {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        nodes.push(
          <pre
            key={`code-${idx}`}
            className="my-3 rounded-lg border border-slate-800 bg-[#0b101b] p-3 font-mono text-xs text-slate-200 overflow-x-auto"
          >
            {codeLines.join('\n')}
          </pre>,
        );
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      return;
    }

    if (inCode) {
      codeLines.push(line);
      return;
    }

    if (line.startsWith('### ')) {
      nodes.push(
        <h3 key={idx} className="font-display mt-4 mb-1.5 text-sm font-semibold text-white">
          {renderInline(line.slice(4))}
        </h3>,
      );
    } else if (line.startsWith('## ')) {
      nodes.push(
        <h2 key={idx} className="font-display mt-5 mb-2 text-base font-semibold text-cyan-200">
          {renderInline(line.slice(3))}
        </h2>,
      );
    } else if (line.startsWith('# ')) {
      nodes.push(
        <h1 key={idx} className="font-display mt-2 mb-3 text-xl font-bold text-white">
          {renderInline(line.slice(2))}
        </h1>,
      );
    } else if (/^[-*]\s+/.test(line.trim())) {
      nodes.push(
        <div key={idx} className="flex gap-2 pl-2 text-xs text-slate-300 leading-relaxed">
          <span className="text-cyan-400">•</span>
          <span>{renderInline(line.trim().slice(2))}</span>
        </div>,
      );
    } else if (line.trim() === '') {
      nodes.push(<div key={idx} className="h-2" />);
    } else {
      nodes.push(
        <p key={idx} className="text-xs text-slate-300 leading-relaxed">
          {renderInline(line)}
        </p>,
      );
    }
  });

  if (inCode && codeLines.length > 0) {
    nodes.push(
      <pre
        key="code-tail"
        className="my-3 rounded-lg border border-slate-800 bg-[#0b101b] p-3 font-mono text-xs text-slate-200 overflow-x-auto"
      >
        {codeLines.join('\n')}
      </pre>,
    );
  }

  return <div className="space-y-1 font-sans">{nodes}</div>;
};
