import { z } from "zod";

/**
 * What anonymous visitors are allowed to see.
 *
 * The moment a homelab is published as a portfolio piece, the same page that
 * shows off the hardware is also an inventory of it. These toggles let the
 * hoster keep the interesting parts public while holding back the details that
 * only help someone casing the place — serials for warranty fraud, addresses
 * for scanning, prices for burglary.
 *
 * Defaults lean private: a field starts hidden if leaking it has a real cost
 * and showing it adds little to the story.
 */
export const publicPolicySchema = z.object({
  hideSerials: z.boolean().default(true),
  hideAssetTags: z.boolean().default(true),
  hideIpAddresses: z.boolean().default(true),
  hideMacAddresses: z.boolean().default(true),
  hideHostnames: z.boolean().default(false),
  hideManagementUrls: z.boolean().default(true),
  hideCosts: z.boolean().default(true),
  hidePurchaseDates: z.boolean().default(false),
  hideFirmwareVersions: z.boolean().default(false),
  /** ISP name and account-identifying details on WAN links. */
  hideWanProvider: z.boolean().default(false),
  /** Free-text notes flagged private on individual devices and racks. */
  hidePrivateNotes: z.boolean().default(true),
});

export type PublicPolicy = z.infer<typeof publicPolicySchema>;

export const DEFAULT_PUBLIC_POLICY: PublicPolicy = publicPolicySchema.parse({});

export const PUBLIC_POLICY_LABELS: Record<
  keyof PublicPolicy,
  { label: string; help: string }
> = {
  hideSerials: {
    label: "Serial numbers",
    help: "Serials identify your exact units and are enough for warranty or support impersonation.",
  },
  hideAssetTags: {
    label: "Asset tags",
    help: "Internal inventory labels, rarely interesting to a visitor.",
  },
  hideIpAddresses: {
    label: "IP addresses",
    help: "Even RFC1918 addresses map your internal network for anyone who later gets a foothold.",
  },
  hideMacAddresses: {
    label: "MAC addresses",
    help: "MACs identify hardware and can be spoofed onto your network.",
  },
  hideHostnames: {
    label: "Hostnames",
    help: "Usually harmless and part of the fun, so shown by default.",
  },
  hideManagementUrls: {
    label: "Management URLs",
    help: "Links to iDRAC, iLO, Proxmox and other admin interfaces.",
  },
  hideCosts: {
    label: "Prices and running costs",
    help: "What the lab cost is a burglary shopping list; the power figures stay visible either way.",
  },
  hidePurchaseDates: {
    label: "Purchase dates",
    help: "Useful context for an evolution story, so shown by default.",
  },
  hideFirmwareVersions: {
    label: "Firmware versions",
    help: "Exact versions tell a visitor which CVEs you have not patched yet.",
  },
  hideWanProvider: {
    label: "ISP name",
    help: "Narrows down roughly where you live.",
  },
  hidePrivateNotes: {
    label: "Notes marked private",
    help: "Any note you flagged private in the config tool.",
  },
};
