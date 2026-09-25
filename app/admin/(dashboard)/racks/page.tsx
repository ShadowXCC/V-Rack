import type { Metadata } from "next";
import Link from "next/link";
import { floorBlocks } from "@/lib/lab/floor";
import { loadLab } from "@/lib/lab/query";
import type { Lab } from "@/lib/lab/types";
import { usedUnits } from "@/lib/editor/occupancy";
import {
  RACK_KINDS,
  RACK_KIND_LABELS,
  rackFormFactor,
} from "@/lib/specs/rackTypes";
import { ButtonLink } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import {
  Badge,
  EmptyState,
  Panel,
  SectionHeading,
} from "@/components/ui/Primitives";
import {
  FloorArranger,
  type ArrangeRow,
} from "@/components/editor/FloorArranger";
import { ZoneEditor } from "./ZoneEditor";

export const metadata: Metadata = { title: "Racks" };

export default async function RacksPage() {
  const lab = await loadLab();

  // Read from `floorBlocks` rather than from `lab.racks` directly, so the
  // sequence offered here is the one the public floor actually draws — lids
  // left out, the loose bucket in its place. Arranging something the viewer
  // does not render, or failing to offer something it does, is the one way
  // this screen could lie.
  const rows: ArrangeRow[] = floorBlocks(lab).map((block) =>
    block.kind === "loose"
      ? {
          id: block.id,
          name: "Freestanding",
          detail: "Not in a rack",
          deviceCount: block.devices.length,
          icon: "chip",
        }
      : {
          id: block.id,
          name: block.rack.name,
          detail: rackFormFactor(block.rack.formFactor).label,
          deviceCount: block.rack.devices.length,
          icon: iconForRack(block.rack.formFactor),
        },
  );

  return (
    <>
      <SectionHeading
        title="Racks"
        description="A rack has rails and rack units. A location is anywhere else things live — a desk, a wall, the top of a rack, the cloud."
        actions={
          <ButtonLink href="/admin/racks/new" variant="primary">
            <Icon name="plus" size={13} />
            New rack
          </ButtonLink>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<Icon name="rack" size={28} />}
          title="No racks yet"
          description="A rack does not have to be a rack — a shelf, a table, a cupboard or a cloud provider all work."
          action={
            <ButtonLink href="/admin/racks/new" variant="primary">
              Create the first one
            </ButtonLink>
          }
        />
      ) : (
        <FloorArranger rows={rows} browse={<RackCards lab={lab} />} />
      )}

      <div className="mt-8">
        <SectionHeading
          title="Zones"
          description="Which part of the building a rack stands in. Each rack picks one in its own settings."
        />
        <ZoneEditor
          zones={lab.zones.map((zone) => ({
            id: zone.id,
            name: zone.name,
            description: zone.description,
            rackCount: lab.racks.filter((r) => r.zoneId === zone.id).length,
          }))}
        />
      </div>
    </>
  );
}

/** What each container is drawn as in the sequence. */
function iconForRack(formFactor: string): IconName {
  const form = rackFormFactor(formFactor);
  if (form.layout === "list") return "cloud";
  return form.kind === "rack" ? "rack" : "shelf";
}

/**
 * The index's ordinary view: a card per container, grouped by kind.
 *
 * Split by kind because a rack has rails and a capacity while a location is
 * just somewhere things are — mixing them put "0/0U" on the cloud. That
 * grouping is for reading, not for ordering: the floor draws one sequence, so
 * the order itself is set on the other tab.
 */
function RackCards({ lab }: { lab: Lab }) {
  return (
    <>
      {RACK_KINDS.filter((kind) =>
        lab.racks.some((r) => rackFormFactor(r.formFactor).kind === kind),
      ).map((kind) => (
        <section key={kind} className="mb-6 last:mb-0">
          <h2 className="text-xs uppercase tracking-wide text-ink-muted mb-2">
            {RACK_KIND_LABELS[kind]}
          </h2>
          <ul className="grid sm:grid-cols-2 gap-3">
            {lab.racks
              .filter((r) => rackFormFactor(r.formFactor).kind === kind)
              .map((rack) => {
                const form = rackFormFactor(rack.formFactor);
                const used = usedUnits(rack, rack.devices);
                // A rack's lid belongs to the rack it sits on, so it is named
                // for it rather than standing alone in the list.
                const host = rack.sitsOnRackId
                  ? lab.racks.find((r) => r.id === rack.sitsOnRackId)
                  : null;
                const zone = rack.zoneId
                  ? lab.zones.find((z) => z.id === rack.zoneId)
                  : null;

                return (
                  <li key={rack.id}>
                    <Link
                      href={`/admin/racks/${rack.id}`}
                      className="block h-full rounded-lg border border-hairline bg-surface-1 p-4 hover:border-accent/50 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h2 className="text-sm font-medium text-ink truncate">
                            {rack.name}
                          </h2>
                          <p className="text-[11px] text-ink-muted mt-0.5">
                            {form.label}
                            {host ? ` · on ${host.name}` : ""}
                            {zone ? ` · ${zone.name}` : ""}
                          </p>
                        </div>
                        {!rack.isPublic && (
                          <Icon
                            name="eyeOff"
                            size={14}
                            className="text-ink-muted shrink-0"
                            title="Hidden from the public site"
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5 mt-3">
                        <Badge>
                          {rack.devices.length}{" "}
                          {rack.devices.length === 1 ? "device" : "devices"}
                        </Badge>
                        {form.kind === "rack" && rack.uHeight > 0 && (
                          <Badge
                            tone={
                              used / rack.uHeight > 0.85 ? "warning" : "neutral"
                            }
                          >
                            {used}/{rack.uHeight}U
                          </Badge>
                        )}
                      </div>

                      {rack.purposeMarkdown && (
                        <p className="text-[11px] text-ink-muted mt-2.5 line-clamp-2 leading-relaxed">
                          {rack.purposeMarkdown
                            .replace(/[#*_`]/g, "")
                            .slice(0, 140)}
                        </p>
                      )}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}

      {lab.looseDevices.length > 0 && (
        <Panel className="p-4 mt-5">
          <h2 className="text-sm font-medium text-ink mb-1">
            Not in anything ({lab.looseDevices.length})
          </h2>
          <p className="text-xs text-ink-muted mb-3">
            Part of the lab, but in no rack and no location.{" "}
            <Link
              href="/admin/racks/loose"
              className="underline hover:text-accent"
            >
              Edit them
            </Link>
            .
          </p>
          <ul className="flex flex-wrap gap-2">
            {lab.looseDevices.map((device) => (
              <li key={device.id}>
                <Link
                  href={`/admin/racks/loose?device=${device.id}`}
                  className="inline-flex items-center gap-1.5 rounded border border-hairline bg-surface-2/50 px-2 py-1 text-xs text-ink-secondary hover:border-accent/50 transition-colors"
                >
                  <Icon name="chip" size={12} />
                  {device.name}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
