import type { ClipboardEvent } from 'react';
import Markdown, { type Components } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';
import 'katex/dist/katex.min.css';

function repairLatex(formula: string) {
  return formula
    .replace(/\t(imes|ext|heta|au|an|ilde)\b/g, (_, suffix) => `\\t${suffix}`)
    .replace(/\f(rac)\b/g, '\\frac')
    .replace(/\x08(egin|eta)\b/g, (_, suffix) => `\\b${suffix}`)
    .replace(/\\_(?=\{)/g, '_');
}

function displayMath(formula: string) {
  return `\n\n$$\n${formula.trim()}\n$$\n\n`;
}

function normalizeMathProse(text: string) {
  const delimited = text
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, formula) => displayMath(formula))
    .replace(/\\\(([^\n]*?)\\\)/g, (_, formula) => `$${formula}$`)
    .replace(/(?<!\$)\$\$([^$\n]+?)\$\$(?!\$)/g, (_, formula) => displayMath(formula))
    .replace(/^ {0,3}\$\$([^$\r\n]+?)\$(?!\$)/gm, (_, formula) => displayMath(formula));

  return delimited
    .split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/)
    .map((part, index) => index % 2 ? repairLatex(part) : part.replace(
      /\\(?:tilde|hat|bar|overline|sqrt)\{[^{}\n]+\}|\\frac\{[^{}\n]+\}\{[^{}\n]+\}|[a-zA-Z]+(?:[_^]\{[^{}\n]+\})+|\\(?:alpha|beta|gamma|theta|times|cdot|leq|geq|neq|infty|to)\b/g,
      (formula) => `$${formula}$`,
    ))
    .join('');
}

function normalizeMath(text: string) {
  return text
    .split(/(\x60\x60\x60[\s\S]*?\x60\x60\x60|\x60[^\x60\n]*\x60)/)
    .map((part, index) => index % 2 ? part : normalizeMathProse(part))
    .join('');
}

function copyMathAsLatex(event: ClipboardEvent<HTMLElement>) {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (!event.currentTarget.contains(range.commonAncestorContainer)) return;
  const fragment = range.cloneContents();
  let replaced = false;
  for (const formula of fragment.querySelectorAll('.katex')) {
    const latex = formula.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
    if (!latex) continue;
    const display = formula.closest('.katex-display');
    (display ?? formula).replaceWith(display ? `\n\n$$\n${latex}\n$$\n\n` : `$${latex}$`);
    replaced = true;
  }
  if (!replaced) return;
  for (const block of fragment.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) {
    block.append('\n');
  }
  const text = fragment.textContent?.trim();
  if (!text) return;
  event.preventDefault();
  event.clipboardData.setData('text/plain', text);
}

const inlineComponents: Components = {
  p: ({ children }) => <span className="block">{children}</span>,
  a: ({ children }) => <span>{children}</span>,
  pre: ({ children }) => <span className="block">{children}</span>,
  blockquote: ({ children }) => <span className="block">{children}</span>,
  ul: ({ children }) => <span className="block">{children}</span>,
  ol: ({ children }) => <span className="block">{children}</span>,
  li: ({ children }) => <span className="block">{children}</span>,
  h1: ({ children }) => <span className="block">{children}</span>,
  h2: ({ children }) => <span className="block">{children}</span>,
  h3: ({ children }) => <span className="block">{children}</span>,
  h4: ({ children }) => <span className="block">{children}</span>,
  h5: ({ children }) => <span className="block">{children}</span>,
  h6: ({ children }) => <span className="block">{children}</span>,
  hr: () => <br />,
};

export default function StudySummary({ text, inline = false }: { text: string; inline?: boolean }) {
  const content = (
    <Markdown
      skipHtml
      disallowedElements={['img']}
      components={inline ? inlineComponents : undefined}
      remarkPlugins={[remarkMath]}
      rehypePlugins={[rehypeKatex]}
    >
      {normalizeMath(text)}
    </Markdown>
  );

  return inline ? (
    <span className="quiz-math min-w-0 break-words" onCopy={copyMathAsLatex}>{content}</span>
  ) : (
    <div className="study-summary mt-4 break-words text-module-ink" onCopy={copyMathAsLatex}>{content}</div>
  );
}
