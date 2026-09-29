import { describe, expect, it } from "vitest";
import {
  DEVICE_TYPES,
  belongsIn,
  isCloudType,
} from "@/lib/specs/deviceTypes";

describe("where a device belongs", () => {
  it("keeps cloud services in the cloud", () => {
    expect(belongsIn("cloud-instance", "cloud")).toBe(true);
    expect(belongsIn("cloud-service", "cloud")).toBe(true);
    expect(belongsIn("cloud-instance", "19in")).toBe(false);
    expect(belongsIn("cloud-storage", "table")).toBe(false);
  });

  it("keeps hardware out of the cloud and nowhere else", () => {
    expect(belongsIn("server", "19in")).toBe(true);
    expect(belongsIn("mini-pc", "desk")).toBe(true);
    expect(belongsIn("server", "cloud")).toBe(false);
  });

  it("treats the loose bucket as somewhere for hardware", () => {
    expect(belongsIn("switch", null)).toBe(true);
    expect(belongsIn("cloud-instance", null)).toBe(false);
  });

  it("reads an unknown form factor as a rack, which the cloud is not", () => {
    expect(belongsIn("server", "some-old-slug")).toBe(true);
    expect(belongsIn("cloud-instance", "some-old-slug")).toBe(false);
  });
});

describe("the cloud types", () => {
  const cloud = Object.values(DEVICE_TYPES).filter((t) => isCloudType(t.slug));

  it("has one for each kind of service", () => {
    expect(cloud.map((t) => t.slug).sort()).toEqual([
      "cloud-container",
      "cloud-database",
      "cloud-function",
      "cloud-instance",
      "cloud-network",
      "cloud-service",
      "cloud-storage",
    ]);
  });

  it("is never hardware: no power, no units, but a tunnel to plug into", () => {
    for (const type of cloud) {
      expect(type.drawsPower, type.slug).toBe(false);
      expect(type.consumesU, type.slug).toBe(false);
      expect(type.hasPorts, type.slug).toBe(true);
      expect(type.specKind, type.slug).toBe("cloud");
    }
  });
});
