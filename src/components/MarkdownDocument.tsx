import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownDocumentProps {
  content: string;
  isHindi?: boolean;
}

export const MarkdownDocument: React.FC<MarkdownDocumentProps> = ({
  content,
  isHindi = false,
}) => {
  return (
    <div
      lang={isHindi ? 'hi' : 'en'}
      className={`text-[15px] text-[#0F2A2E] ${
        isHindi ? 'font-hindi leading-[1.8]' : 'leading-[1.65]'
      }`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          h1: ({ children }) => (
            <h1 className="mt-2 mb-3 text-xl font-bold tracking-tight text-[#0F2A2E]">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-6 mb-2.5 border-b border-[#DCE5E5] pb-1.5 text-[15px] font-bold tracking-tight text-[#0D7A75] first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-4 mb-1.5 text-sm font-semibold text-[#0F2A2E]">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="my-2 text-[#1D393D]">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="my-2.5 space-y-1.5 pl-5 list-disc marker:text-[#0D7A75]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2.5 space-y-1.5 pl-5 list-decimal marker:font-semibold marker:text-[#0D7A75]">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="text-[#1D393D] pl-0.5">{children}</li>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-[#0F2A2E]">{children}</strong>
          ),
          hr: () => <hr className="my-4 border-[#DCE5E5]" />,
          table: ({ children }) => (
            <div className="my-3 w-full overflow-x-auto rounded-xl border border-[#DCE5E5] print:overflow-visible print:rounded-none print:border-0">
              <table className="w-full min-w-[520px] border-collapse text-left text-[13.5px] tabular-nums print:min-w-0">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-[#EEF5F5] text-[#0F2A2E]">{children}</thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-[#E7EEEE] bg-white">{children}</tbody>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2.5 text-xs font-semibold text-[#0F2A2E] border-b border-[#DCE5E5] whitespace-nowrap">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3.5 py-2.5 align-top text-[#1D393D]">
              {children}
            </td>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-3 rounded-xl border border-[#C4E0DE] bg-[#F2F9F8] px-4 py-3 text-sm text-[#1D393D]">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => {
            const safeHref =
              href && /^https?:\/\//i.test(href) ? href : undefined;
            if (!safeHref) return <span>{children}</span>;
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0D7A75] underline underline-offset-2 hover:text-[#0A615D]"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
