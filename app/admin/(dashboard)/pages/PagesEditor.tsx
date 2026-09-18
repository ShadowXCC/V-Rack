"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { deletePage, savePage } from "@/lib/actions/content";
import type { Page } from "@/db/schema";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea, Toggle } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Badge, EmptyState, Notice } from "@/components/ui/Primitives";

/**
 * The Markdown editor for write-ups.
 *
 * A split pane with a live preview rather than a rich-text editor: the audience
 * is people who are comfortable with Markdown, and storing Markdown rather than
 * HTML keeps the stored content readable and safe to re-render.
 */

interface Draft {
  id?: string;
  slug: string;
  title: string;
  summary: string;
  bodyMarkdown: string;
  isPublic: boolean;
  showInNav: boolean;
}

const BLANK: Draft = {
  slug: "",
  title: "",
  summary: "",
  bodyMarkdown: "",
  isPublic: true,
  showInNav: true,
};

export function PagesEditor({ pages }: { pages: Page[] }) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [editing, setEditing] = React.useState<Draft | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState(true);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  function edit(page: Page) {
    setEditing({
      id: page.id,
      slug: page.slug,
      title: page.title,
      summary: page.summary,
      bodyMarkdown: page.bodyMarkdown,
      isPublic: page.isPublic,
      showInNav: page.showInNav,
    });
    setConfirmDelete(false);
    setError(null);
  }

  function save() {
    if (!editing) return;
    setError(null);
    startTransition(async () => {
      const result = await savePage(editing);
      if (result.ok) {
        setEditing(null);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function remove() {
    if (!editing?.id) return;
    startTransition(async () => {
      const result = await deletePage({ id: editing.id! });
      if (result.ok) {
        setEditing(null);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  if (editing) {
    return (
      <div className="flex flex-col gap-4">
        {error && <Notice tone="danger">{error}</Notice>}

        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Title" htmlFor="p-title" required>
            <Input
              id="p-title"
              value={editing.title}
              onChange={(e) =>
                setEditing({ ...editing, title: e.target.value })
              }
            />
          </Field>
          <Field
            label="Address"
            htmlFor="p-slug"
            hint={`/notes/${editing.slug || "…"}`}
          >
            <Input
              id="p-slug"
              mono
              value={editing.slug}
              placeholder="auto from the title"
              onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
            />
          </Field>
        </div>

        <Field label="Summary" htmlFor="p-summary" hint="One line, shown in listings and link previews.">
          <Input
            id="p-summary"
            value={editing.summary}
            onChange={(e) => setEditing({ ...editing, summary: e.target.value })}
          />
        </Field>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-ink-secondary">Body</span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setPreview((v) => !v)}
            className="text-[11px] text-ink-muted hover:text-accent transition-colors inline-flex items-center gap-1"
          >
            <Icon name={preview ? "eyeOff" : "eye"} size={12} />
            {preview ? "Hide preview" : "Show preview"}
          </button>
        </div>

        <div className={cn("grid gap-3", preview && "lg:grid-cols-2")}>
          <Textarea
            aria-label="Markdown body"
            mono
            rows={22}
            value={editing.bodyMarkdown}
            onChange={(e) =>
              setEditing({ ...editing, bodyMarkdown: e.target.value })
            }
            className="font-mono text-xs"
          />
          {preview && (
            <div className="rounded-md border border-hairline bg-surface-1 p-4 overflow-auto max-h-[34rem]">
              <MarkdownPreview source={editing.bodyMarkdown} />
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-4">
          <Toggle
            checked={editing.isPublic}
            onChange={(value) => setEditing({ ...editing, isPublic: value })}
            label="Published"
            hint="Unpublished pages return a not-found to visitors."
          />
          <Toggle
            checked={editing.showInNav}
            onChange={(value) => setEditing({ ...editing, showInNav: value })}
            label="Show in the navigation"
          />
        </div>

        <div className="flex items-center gap-2 border-t border-hairline pt-4">
          {editing.id &&
            (confirmDelete ? (
              <>
                <span className="text-xs text-danger flex-1">Delete this page?</span>
                <Button size="sm" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
                <Button size="sm" variant="danger" onClick={remove}>
                  Delete
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </Button>
            ))}
          {!confirmDelete && (
            <>
              <span className="flex-1" />
              <Button onClick={() => setEditing(null)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={save}
                disabled={pending || !editing.title.trim()}
              >
                {pending ? "Saving…" : "Save page"}
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flex justify-end mb-4">
        <Button variant="primary" onClick={() => setEditing({ ...BLANK })}>
          <Icon name="plus" size={13} />
          New write-up
        </Button>
      </div>

      {pages.length === 0 ? (
        <EmptyState
          icon={<Icon name="document" size={26} />}
          title="No write-ups yet"
          description="This is where a homelab stops being a list of parts and starts being a story — why you picked what you picked, what broke, what you would do differently."
          action={
            <Button variant="primary" onClick={() => setEditing({ ...BLANK })}>
              Write the first one
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {pages.map((page) => (
            <li key={page.id}>
              <button
                type="button"
                onClick={() => edit(page)}
                className="w-full text-left rounded-lg border border-hairline bg-surface-1 p-3 hover:border-accent/50 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <span className="text-sm text-ink truncate flex-1">
                    {page.title}
                  </span>
                  {!page.isPublic && <Badge tone="warning">Draft</Badge>}
                  <span className="text-[10px] font-mono text-ink-muted">
                    /notes/{page.slug}
                  </span>
                </div>
                {page.summary && (
                  <p className="text-xs text-ink-muted mt-1 truncate">
                    {page.summary}
                  </p>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * A deliberately small Markdown preview.
 *
 * The real render happens on the server through the sanitising pipeline; this
 * is a rough approximation for writing against, so it handles the common marks
 * and escapes everything else rather than executing it.
 */
function MarkdownPreview({ source }: { source: string }) {
  const blocks = source.split(/\n{2,}/);

  return (
    <div className="vr-prose">
      {blocks.map((block, i) => {
        const heading = /^(#{1,4})\s+(.*)$/.exec(block.trim());
        if (heading) {
          const level = heading[1]!.length;
          const text = heading[2]!;
          const Tag = (["h1", "h2", "h3", "h4"] as const)[level - 1] ?? "h4";
          return <Tag key={i}>{text}</Tag>;
        }

        if (/^[-*]\s+/m.test(block)) {
          return (
            <ul key={i}>
              {block
                .split("\n")
                .filter((line) => /^[-*]\s+/.test(line))
                .map((line, n) => (
                  <li key={n}>{inline(line.replace(/^[-*]\s+/, ""))}</li>
                ))}
            </ul>
          );
        }

        if (block.startsWith("```")) {
          return (
            <pre key={i}>
              <code>{block.replace(/^```\w*\n?/, "").replace(/```$/, "")}</code>
            </pre>
          );
        }

        if (!block.trim()) return null;
        return <p key={i}>{inline(block)}</p>;
      })}
    </div>
  );
}

/** Bold, italic and inline code, rendered as elements rather than raw HTML. */
function inline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={i}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}
