import "server-only";

import rehypeSanitize, { defaultSchema, type Options } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

/**
 * Markdown rendering for write-ups, rack purposes and device notes.
 *
 * Sanitisation is not optional even though the only author is the hoster: the
 * config tool is the one place a stored-XSS bug would become a persistent one,
 * and an imported lab file is untrusted input that can carry Markdown straight
 * into a public page. The remark/rehype pipeline runs entirely server-side and
 * needs no DOM, so there is no jsdom in the dependency tree.
 */

const schema: Options = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    a: [
      ...(defaultSchema.attributes?.a ?? []),
      ["target", "_blank"],
      ["rel", "noopener noreferrer"],
    ],
    code: [...(defaultSchema.attributes?.code ?? []), ["className"]],
    span: [...(defaultSchema.attributes?.span ?? []), ["className"]],
  },
  // An empty protocol list rejects any absolute URL while still allowing
  // relative ones, so images can only come from this instance's own upload
  // route. A pasted remote image would otherwise beacon every visitor's IP to
  // a third party and quietly undo the "no external requests" promise.
  protocols: {
    ...defaultSchema.protocols,
    src: [],
  },
};

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSanitize, schema)
  .use(rehypeStringify);

export async function renderMarkdown(source: string): Promise<string> {
  if (!source.trim()) return "";
  const file = await processor.process(source);
  return String(file);
}

/** First paragraph, flattened — used for meta descriptions and summaries. */
export function excerpt(source: string, maxLength = 180): string {
  const text = source
    .replace(/^#{1,6}\s+.*$/gm, "")
    .replace(/[*_`>#-]/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).replace(/\s+\S*$/, "")}…`;
}
