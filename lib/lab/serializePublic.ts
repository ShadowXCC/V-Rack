import { labFromContent } from "./hydrate";
import { serializeLab, type LabContent } from "./labFile";
import type { PublicPolicy } from "./policy";
import type { Lab, LabDevice, LabRack, LabSettings, LabWorkload } from "./types";

/**
 * The one place that decides what an anonymous visitor may see.
 *
 * This runs on the server and the masked object is what gets serialised into
 * the page, so hidden values never reach the browser at all — there is no
 * client-side filter to bypass, nothing hiding in the RSC payload, and no
 * "hidden" CSS class covering real data. Every public route must load the lab
 * through `publicLab`; the private config tool is the only caller allowed to
 * use the raw one.
 */

const REDACTED = "";

export function publicLab(lab: Lab): Lab {
  const policy = lab.settings.publicPolicy;

  const racks = lab.racks
    .filter((rack) => rack.isPublic)
    .map((rack) => maskRack(rack, policy));

  const looseDevices = lab.looseDevices
    .filter((device) => device.isPublic)
    .map((device) => maskDevice(device, policy));

  // A cable is only public if the cable itself is public and both ends are on
  // devices that survived masking. Otherwise a private machine would still be
  // visible as a line terminating in mid-air.
  const visibleDeviceIds = new Set<string>();
  const collect = (devices: LabDevice[]) => {
    for (const device of devices) {
      visibleDeviceIds.add(device.id);
      collect(device.children);
    }
  };
  racks.forEach((rack) => collect(rack.devices));
  collect(looseDevices);

  // A cable carries no value the policy hides, so being visible is the whole
  // test: it is public, and both ends are still on show.
  const cables = lab.cables.filter(
    (cable) =>
      cable.isPublic &&
      visibleDeviceIds.has(cable.a.deviceId) &&
      visibleDeviceIds.has(cable.b.deviceId),
  );

  const wanLinks = lab.wanLinks
    .filter((link) => link.isPublic)
    .map((link) => ({
      ...link,
      provider: policy.hideWanProvider ? REDACTED : link.provider,
      monthlyCostCents: policy.hideCosts ? null : link.monthlyCostCents,
      notes: link.notes,
    }));

  return {
    ...lab,
    settings: lab.settings,
    racks,
    looseDevices,
    cables,
    wanLinks,
  };
}

/**
 * A stored snapshot, masked — for the timeline, which compares two of them.
 *
 * A snapshot is `LabContent`, not a `Lab`, so it cannot go through `publicLab`
 * as it stands. Hydrating it and serialising it back is a round trip rather
 * than a second masking rule, which keeps `publicLab` the only thing that
 * decides what a visitor sees. `settings` comes from the live lab on purpose:
 * today's policy governs the whole archive, so tightening it hides the past too.
 */
export function publicContent(
  content: LabContent,
  settings: LabSettings,
): LabContent {
  return serializeLab(publicLab(labFromContent(content, settings))).lab;
}

function maskRack(rack: LabRack, policy: PublicPolicy): LabRack {
  return {
    ...rack,
    priceCents: policy.hideCosts ? null : rack.priceCents,
    purchasedAt: policy.hidePurchaseDates ? null : rack.purchasedAt,
    devices: rack.devices
      .filter((device) => device.isPublic)
      .map((device) => maskDevice(device, policy)),
  };
}

function maskDevice(device: LabDevice, policy: PublicPolicy): LabDevice {
  return {
    ...device,
    serialNumber: policy.hideSerials ? REDACTED : device.serialNumber,
    assetTag: policy.hideAssetTags ? REDACTED : device.assetTag,
    primaryIp: policy.hideIpAddresses ? REDACTED : device.primaryIp,
    macAddress: policy.hideMacAddresses ? REDACTED : device.macAddress,
    hostname: policy.hideHostnames ? REDACTED : device.hostname,
    managementUrl: policy.hideManagementUrls ? REDACTED : device.managementUrl,
    firmwareVersion: policy.hideFirmwareVersions
      ? REDACTED
      : device.firmwareVersion,
    priceCents: policy.hideCosts ? null : device.priceCents,
    purchasedAt: policy.hidePurchaseDates ? null : device.purchasedAt,
    warrantyUntil: policy.hidePurchaseDates ? null : device.warrantyUntil,
    // Private notes are never public regardless of the toggle; the toggle only
    // exists so a hoster can opt into showing them.
    privateNotes: policy.hidePrivateNotes ? REDACTED : device.privateNotes,
    specs: maskSpecs(device.specs, policy),
    workloads: device.workloads
      .filter((w) => w.isPublic)
      .map((w) => maskWorkload(w, policy)),
    children: device.children
      .filter((child) => child.isPublic)
      .map((child) => maskDevice(child, policy)),
  };
}

function maskWorkload(
  workload: LabWorkload,
  policy: PublicPolicy,
): LabWorkload {
  return {
    ...workload,
    version: policy.hideFirmwareVersions ? REDACTED : workload.version,
    url: policy.hideManagementUrls ? REDACTED : workload.url,
    children: workload.children
      .filter((child) => child.isPublic)
      .map((child) => maskWorkload(child, policy)),
  };
}

/**
 * Specs are mostly harmless; a cloud service's monthly bill is not.
 *
 * Nothing else here needs scrubbing, and that is deliberate rather than
 * unfinished. `hidePrivateNotes` covers "any note you flagged private", which
 * is `device.privateNotes` alone — an ordinary `notesMarkdown`, a cable's note
 * and a generic spec's rows were never flagged, so hiding them would withhold
 * what the hoster meant to publish. `storageSchema` records no per-drive
 * serial, so there is none to strip either.
 */
function maskSpecs(
  specs: LabDevice["specs"],
  policy: PublicPolicy,
): LabDevice["specs"] {
  if (specs.kind === "cloud" && policy.hideCosts) {
    return { ...specs, monthlyCostCents: undefined };
  }
  return specs;
}

/**
 * Convenience used by tests and the public JSON API: collects every string that
 * should never appear in public output, so a test can assert none of them are
 * present anywhere in the serialised payload.
 */
export function sensitiveValues(lab: Lab): string[] {
  const policy = lab.settings.publicPolicy;
  const values: string[] = [];
  const walk = (devices: LabDevice[]) => {
    for (const device of devices) {
      if (!device.isPublic) {
        values.push(device.name);
      }
      if (policy.hideSerials && device.serialNumber) {
        values.push(device.serialNumber);
      }
      if (policy.hideIpAddresses && device.primaryIp) {
        values.push(device.primaryIp);
      }
      if (policy.hideMacAddresses && device.macAddress) {
        values.push(device.macAddress);
      }
      if (policy.hideAssetTags && device.assetTag) {
        values.push(device.assetTag);
      }
      if (policy.hideManagementUrls && device.managementUrl) {
        values.push(device.managementUrl);
      }
      if (policy.hidePrivateNotes && device.privateNotes) {
        values.push(device.privateNotes);
      }
      walk(device.children);
    }
  };
  lab.racks.forEach((rack) => walk(rack.devices));
  walk(lab.looseDevices);
  return values.filter(Boolean);
}
