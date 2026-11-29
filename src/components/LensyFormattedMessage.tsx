import React, { useMemo } from 'react';

interface LensyFormattedMessageProps {
  content: string;
  dir?: 'ltr' | 'rtl';
  lang?: string;
  animate?: boolean;
}

/**
 * Render inline **bold**, *italic*, and `code` spans cleanly without raw markdown symbols.
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*)/g;
  const parts = text.split(pattern);

  return parts.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-${idx}`;
    if (
      (part.startsWith('**') && part.endsWith('**') && part.length > 4) ||
      (part.startsWith('__') && part.endsWith('__') && part.length > 4)
    ) {
      return (
        <strong key={key} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded-md border border-emerald-400/20 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[11px] text-emerald-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={key} className="italic text-zinc-200">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

type Block =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'bullet'; items: string[] }
  | { type: 'numbered'; items: { num: string; text: string }[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'paragraph'; text: string };

function parseMarkdownBlocks(raw: string): Block[] {
  const lines = (raw || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }

    // Markdown Headings (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: Math.min(3, headingMatch[1].length) as 1 | 2 | 3,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Standalone **Heading Title** line treated as clean bold section heading
    const boldHeadingMatch = trimmed.match(/^\*\*([^*]{2,64})\*\*:?$/);
    if (boldHeadingMatch) {
      blocks.push({
        type: 'heading',
        level: 3,
        text: boldHeadingMatch[1].trim(),
      });
      i++;
      continue;
    }

    // Markdown Table (| col | col |)
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const splitRow = (line: string) =>
        line
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = splitRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Bullet List (-, *, •)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = cur.match(/^[-*•]\s+(.+)$/);
        if (!m) break;
        items.push(m[1].trim());
        i++;
      }
      if (items.length > 0) {
        blocks.push({ type: 'bullet', items });
        continue;
      }
    }

    // Numbered List (1., 2., ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: { num: string; text: string }[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = cur.match(/^(\d+)[.)]\s+(.+)$/);
        if (!m) break;
        items.push({ num: m[1], text: m[2].trim() });
        i++;
      }
      if (items.length > 0) {
        blocks.push({ type: 'numbered', items });
        continue;
      }
    }

    // Paragraph (accumulate adjacent non-special lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        /^(#{1,3})\s+/.test(cur) ||
        /^\*\*([^*]{2,64})\*\*:?$/.test(cur) ||
        /^[-*•]\s+/.test(cur) ||
        /^\d+[.)]\s+/.test(cur) ||
        cur.startsWith('|')
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    }
  }

  return blocks;
}

/**
 * Strip raw markdown syntax markers when copying Lensy responses to clipboard so pasted text reads cleanly.
 */
export function toPlainCopyText(raw: string): string {
  return (raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*\*\s+/gm, '• ')
    .replace(/^\s*-\s+/gm, '• ')
    .trim();
}

/**
 * Clean, lightweight, RTL-safe rich Markdown renderer for Lensy AI answers.
 */
export const LensyFormattedMessage: React.FC<LensyFormattedMessageProps> = React.memo(
  ({ content, dir = 'ltr', lang, animate = false }) => {
    const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);
    const langClass = lang === 'ur' ? 'lang-ur' : lang === 'ar' ? 'lang-ar' : '';

    return (
      <div
        dir={dir}
        className={`space-y-2 text-[13px] leading-relaxed text-zinc-100 ${langClass} ${
          animate ? 'vl-word-reveal block' : ''
        }`}
      >
        {blocks.map((block, bIdx) => {
          if (block.type === 'heading') {
            return (
              <h4
                key={`b-${bIdx}`}
                className={`${
                  bIdx > 0 ? 'pt-1' : ''
                } flex items-center gap-1.5 text-[13.5px] font-bold tracking-tight text-emerald-300`}
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                <span>{renderInline(block.text, `h-${bIdx}`)}</span>
              </h4>
            );
          }

          if (block.type === 'bullet') {
            return (
              <ul key={`b-${bIdx}`} className="space-y-1.5">
                {block.items.map((item, idx) => (
                  <li key={`li-${bIdx}-${idx}`} className="flex items-start gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/85" />
                    <span className="min-w-0 flex-1 text-zinc-200">
                      {renderInline(item, `b-${bIdx}-${idx}`)}
                    </span>
                  </li>
                ))}
              </ul>
            );
          }

          if (block.type === 'numbered') {
            return (
              <ol key={`b-${bIdx}`} className="space-y-1.5">
                {block.items.map((item, idx) => (
                  <li key={`ol-${bIdx}-${idx}`} className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-emerald-400/35 bg-emerald-500/15 text-[10px] font-bold text-emerald-300">
                      {item.num}
                    </span>
                    <span className="min-w-0 flex-1 text-zinc-200">
                      {renderInline(item.text, `ol-${bIdx}-${idx}`)}
                    </span>
                  </li>
                ))}
              </ol>
            );
          }

          if (block.type === 'table') {
            return (
              <div
                key={`b-${bIdx}`}
                className="overflow-x-auto rounded-xl border border-white/10 bg-zinc-950/60"
              >
                <table className="w-full border-collapse text-left text-[11.5px]">
                  <thead>
                    <tr className="border-b border-white/10 bg-emerald-500/10 text-emerald-300">
                      {block.headers.map((h, hIdx) => (
                        <th key={`th-${hIdx}`} className="px-2.5 py-1.5 font-semibold">
                          {renderInline(h, `th-${bIdx}-${hIdx}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {block.rows.map((row, rIdx) => (
                      <tr key={`tr-${rIdx}`}>
                        {row.map((cell, cIdx) => (
                          <td key={`td-${cIdx}`} className="px-2.5 py-1.5 text-zinc-200">
                            {renderInline(cell, `td-${bIdx}-${rIdx}-${cIdx}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }

          return (
            <p key={`b-${bIdx}`} className="text-zinc-100">
              {renderInline(block.text, `p-${bIdx}`)}
            </p>
          );
        })}
      </div>
    );
  }
);

LensyFormattedMessage.displayName = 'LensyFormattedMessage';

export default LensyFormattedMessage;
