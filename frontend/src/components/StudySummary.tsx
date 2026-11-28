import Markdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';
import 'katex/dist/katex.min.css';

export default function StudySummary({ text }: { text: string }) {
  return (
    <div className="study-summary mt-4 break-words text-slate-800">
      <Markdown
        skipHtml
        disallowedElements={['img']}
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
      >
        {text}
      </Markdown>
    </div>
  );
}
