import "server-only";

import { renderMarkdown } from "@/lib/markdown";
import { flattenDevices } from "./types";
import type { Lab } from "./types";

/**
 * The Markdown fields on the floor, rendered.
 *
 * A rack's purpose and a device's note are Markdown — the forms say so, and
 * `lib/markdown.ts` names them both — but the panel that shows them is a client
 * component, and rendering Markdown is a server job: the remark pipeline is
 * `server-only` and the `Markdown` component is async. So the page renders them
 * up front and hands the panel a map to look up.
 *
 * Keyed by id, because the panel picks which one to show from the URL at
 * runtime and cannot ask for one on demand.
 */
export type ProseMap = Record<string, string>;

export async function floorProse(lab: Lab): Promise<ProseMap> {
  const jobs: Promise<[string, string]>[] = [];

  const add = (id: string, source: string) => {
    if (!source.trim()) return;
    jobs.push(renderMarkdown(source).then((html) => [id, html]));
  };

  for (const rack of lab.racks) add(rack.id, rack.purposeMarkdown);
  for (const device of flattenDevices(lab)) add(device.id, device.notesMarkdown);

  // One pass, in parallel: a lab with a hundred documented devices should not
  // cost a hundred sequential awaits.
  return Object.fromEntries(await Promise.all(jobs));
}
