import { renderMarkdown } from "@/lib/markdown";
import { cn } from "@/lib/cn";

/**
 * Rendered Markdown.
 *
 * The HTML is sanitised on the server before it ever reaches this component, so
 * `dangerouslySetInnerHTML` here is handling output that has already been
 * through an allow-list — see lib/markdown.ts.
 */
export async function Markdown({
  source,
  className,
}: {
  source: string;
  className?: string;
}) {
  const html = await renderMarkdown(source);
  if (!html) return null;

  return (
    <div
      className={cn("vr-prose", className)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
