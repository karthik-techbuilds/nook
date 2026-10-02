import ReactMarkdown, { type Components } from "react-markdown";

// Notes, recipe steps and guide pages are Markdown written by people or Claude.
// react-markdown never renders raw HTML, so pasted content can't inject markup.
const components: Components = {
  p: (props) => <p className="leading-relaxed" {...props} />,
  ul: (props) => <ul className="list-disc space-y-1 pl-5" {...props} />,
  ol: (props) => <ol className="list-decimal space-y-1 pl-5" {...props} />,
  h1: (props) => <h3 className="font-semibold" {...props} />,
  h2: (props) => <h3 className="font-semibold" {...props} />,
  h3: (props) => <h3 className="font-semibold" {...props} />,
  strong: (props) => <strong className="font-semibold" {...props} />,
  a: ({ href, ...props }) => <a href={href} target="_blank" rel="noreferrer" className="text-accent underline" {...props} />,
  code: (props) => <code className="rounded bg-background px-1 font-mono text-[0.9em]" {...props} />,
  hr: () => <hr className="border-border" />,
};

export function Markdown({ children, className = "" }: { children: string; className?: string }) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <ReactMarkdown components={components}>{children}</ReactMarkdown>
    </div>
  );
}
