import { parseDetails } from "@/lib/specs/cabling";
import { hostingOf, normalizeMount } from "@/lib/specs/deviceTypes";
import { inferredMountWidth } from "@/lib/specs/mountWidth";
import type { LabContent } from "./labFile";
import type {
  CableEndpoint,
  Lab,
  LabCable,
  LabDevice,
  LabRack,
  LabSettings,
  LabWorkload,
} from "./types";

/**
 * Turns a stored lab file back into the shape the renderer consumes.
 *
 * This is what lets a history era be drawn by exactly the same rack renderer as
 * the live lab — the era's payload is rehydrated here and handed to the same
 * component. No second read-only renderer to keep in sync.
 */

function toDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function labFromContent(
  content: LabContent,
  settings: LabSettings,
): Lab {
  const epoch = new Date(0);

  const portsByDevice = new Map<string, LabContent["ports"]>();
  for (const port of content.ports) {
    const list = portsByDevice.get(port.deviceId) ?? [];
    list.push(port);
    portsByDevice.set(port.deviceId, list);
  }

  const workloadNodes = new Map<string, LabWorkload>(
    content.workloads.map((w) => [
      w.id,
      {
        id: w.id,
        deviceId: w.deviceId,
        parentWorkloadId: w.parentWorkloadId ?? null,
        kind: w.kind,
        name: w.name,
        vendor: w.vendor,
        version: w.version,
        role: w.role,
        vcpu: w.vcpu ?? null,
        ramMb: w.ramMb ?? null,
        diskGb: w.diskGb ?? null,
        url: w.url,
        notesMarkdown: w.notesMarkdown,
        sortOrder: w.sortOrder,
        isPublic: w.isPublic,
        createdAt: epoch,
        updatedAt: epoch,
        children: [],
      },
    ]),
  );

  const rootWorkloads = new Map<string, LabWorkload[]>();
  for (const workload of content.workloads) {
    const node = workloadNodes.get(workload.id)!;
    const parent = workload.parentWorkloadId
      ? workloadNodes.get(workload.parentWorkloadId)
      : undefined;
    if (parent) parent.children.push(node);
    else {
      const list = rootWorkloads.get(workload.deviceId) ?? [];
      list.push(node);
      rootWorkloads.set(workload.deviceId, list);
    }
  }

  // What being carried means is decided by the host's type — a shelf holds, a
  // board carries — so the style is read off the host rather than assumed.
  const typeById = new Map(content.devices.map((d) => [d.id, d.typeSlug]));
  const hostStyleOf = (parentId: string | null | undefined) =>
    parentId
      ? hostingOf(typeById.get(parentId) ?? "")?.childMountStyle
      : undefined;

  const deviceNodes = new Map<string, LabDevice>(
    content.devices.map((d) => [
      d.id,
      {
        id: d.id,
        rackId: d.rackId ?? null,
        parentDeviceId: d.parentDeviceId ?? null,
        catalogModelId: d.catalogModelId ?? null,
        typeSlug: d.typeSlug,
        name: d.name,
        vendor: d.vendor,
        model: d.model,
        ...normalizeMount(
          {
            mountStyle: d.mountStyle,
            uStart: d.uStart ?? null,
            parentDeviceId: d.parentDeviceId ?? null,
          },
          hostStyleOf(d.parentDeviceId),
        ),
        uHeight: d.uHeight,
        face: d.face,
        widthFraction: d.widthFraction,
        mountWidth: d.mountWidth ?? inferredMountWidth(d),
        surfaceX: d.surfaceX ?? null,
        surfaceY: d.surfaceY ?? null,
        sortOrder: d.sortOrder,
        powerIdleW: d.powerIdleW ?? null,
        powerMaxW: d.powerMaxW ?? null,
        hostname: d.hostname,
        primaryIp: d.primaryIp,
        macAddress: d.macAddress,
        managementUrl: d.managementUrl,
        serialNumber: d.serialNumber,
        assetTag: d.assetTag,
        firmwareVersion: d.firmwareVersion,
        purchasedAt: toDate(d.purchasedAt),
        priceCents: d.priceCents ?? null,
        warrantyUntil: toDate(d.warrantyUntil),
        status: d.status,
        specs: d.specs,
        notesMarkdown: d.notesMarkdown,
        privateNotes: d.privateNotes,
        imageId: d.imageId ?? null,
        isPublic: d.isPublic,
        createdAt: epoch,
        updatedAt: epoch,
        ports: (portsByDevice.get(d.id) ?? []).map((p) => ({
          id: p.id,
          deviceId: p.deviceId,
          label: p.label,
          kind: p.kind,
          speedMbps: p.speedMbps ?? null,
          poe: p.poe,
          face: p.face,
          index: p.index,
          groupLabel: p.groupLabel,
          isUplink: p.isUplink,
          notes: p.notes,
          createdAt: epoch,
        })),
        workloads: rootWorkloads.get(d.id) ?? [],
        children: [],
      },
    ]),
  );

  const rootDevices: LabDevice[] = [];
  for (const device of content.devices) {
    const node = deviceNodes.get(device.id)!;
    const parent = device.parentDeviceId
      ? deviceNodes.get(device.parentDeviceId)
      : undefined;
    if (parent) parent.children.push(node);
    else rootDevices.push(node);
  }

  const racks: LabRack[] = content.racks.map((r) => ({
    id: r.id,
    zoneId: r.zoneId ?? null,
    name: r.name,
    vendor: r.vendor,
    model: r.model,
    formFactor: r.formFactor,
    sitsOnRackId: r.sitsOnRackId ?? null,
    uHeight: r.uHeight,
    uNumbering: r.uNumbering,
    holeType: r.holeType,
    mountingHardware: r.mountingHardware,
    widthMm: r.widthMm ?? null,
    depthMm: r.depthMm ?? null,
    frameStyle: r.frameStyle ?? null,
    purposeMarkdown: r.purposeMarkdown,
    purchasedAt: toDate(r.purchasedAt),
    priceCents: r.priceCents ?? null,
    imageId: r.imageId ?? null,
    sortOrder: r.sortOrder,
    isPublic: r.isPublic,
    createdAt: epoch,
    updatedAt: epoch,
    devices: rootDevices.filter((d) => d.rackId === r.id),
  }));

  const portIndex = new Map(content.ports.map((p) => [p.id, p]));
  const cables: LabCable[] = [];
  for (const cable of content.cables) {
    const a = endpoint(cable.aPortId, portIndex, deviceNodes);
    const b = endpoint(cable.bPortId, portIndex, deviceNodes);
    if (!a || !b) continue;
    cables.push({
      id: cable.id,
      aPortId: cable.aPortId,
      bPortId: cable.bPortId,
      medium: cable.medium,
      aAdapter: cable.aAdapter ?? null,
      bAdapter: cable.bAdapter ?? null,
      details: parseDetails(cable.details),
      lengthCm: cable.lengthCm ?? null,
      colorHex: cable.colorHex ?? null,
      negotiatedSpeedMbps: cable.negotiatedSpeedMbps ?? null,
      label: cable.label,
      notes: cable.notes,
      isPublic: cable.isPublic,
      createdAt: epoch,
      a,
      b,
    });
  }

  return {
    settings,
    zones: content.zones.map((z) => ({
      id: z.id,
      name: z.name,
      description: z.description,
      sortOrder: z.sortOrder,
      createdAt: epoch,
      updatedAt: epoch,
    })),
    racks,
    looseDevices: rootDevices.filter((d) => d.rackId === null),
    cables,
    wanLinks: content.wanLinks.map((w) => ({
      id: w.id,
      name: w.name,
      provider: w.provider,
      medium: w.medium,
      downMbps: w.downMbps ?? null,
      upMbps: w.upMbps ?? null,
      staticIp: w.staticIp,
      monthlyCostCents: w.monthlyCostCents ?? null,
      handoffPortId: w.handoffPortId ?? null,
      notes: w.notes,
      isPublic: w.isPublic,
      sortOrder: w.sortOrder,
      createdAt: epoch,
      updatedAt: epoch,
    })),
    pages: content.pages.map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      summary: p.summary,
      sortOrder: p.sortOrder,
      showInNav: p.showInNav,
    })),
  };
}

function endpoint(
  portId: string,
  portIndex: Map<string, LabContent["ports"][number]>,
  deviceIndex: Map<string, LabDevice>,
): CableEndpoint | null {
  const port = portIndex.get(portId);
  if (!port) return null;
  const device = deviceIndex.get(port.deviceId);
  if (!device) return null;
  return {
    portId: port.id,
    portLabel: port.label,
    portKind: port.kind,
    face: port.face,
    deviceId: device.id,
    deviceName: device.name,
    rackId: device.rackId,
  };
}
