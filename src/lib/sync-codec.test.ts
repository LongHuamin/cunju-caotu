import { describe, expect, it } from "vitest";
import { parseSyncDocument } from "@/lib/storage";
import { createEmptyProject } from "@/lib/project";
import {
  formatSyncCode,
  looksLikeSyncPayload,
  normalizeSyncCode,
  shareCodeFromUrl,
  urlWithoutShareCode,
} from "@/lib/sync-codec";

describe("sync codes", () => {
  it("accepts a 6-digit code with or without a space", () => {
    expect(normalizeSyncCode("482917")).toBe("482917");
    expect(normalizeSyncCode("482 917")).toBe("482917");
    expect(normalizeSyncCode(" 482-917 ")).toBe("482917");
    expect(formatSyncCode("482917")).toBe("482 917");
  });

  it("rejects codes that are not exactly 6 digits", () => {
    expect(normalizeSyncCode("48291")).toBeNull();
    expect(normalizeSyncCode("4829173")).toBeNull();
    expect(normalizeSyncCode("房间")).toBeNull();
    expect(normalizeSyncCode("")).toBeNull();
  });

  it("reads a share code from the query or the hash and strips it", () => {
    expect(shareCodeFromUrl("https://space.example/?s=482917")).toBe("482917");
    expect(shareCodeFromUrl("https://space.example/?s=482%20917")).toBe("482917");
    expect(shareCodeFromUrl("https://space.example/#s=482917")).toBe("482917");
    expect(shareCodeFromUrl("https://space.example/#482917")).toBe("482917");
    expect(shareCodeFromUrl("https://space.example/")).toBeNull();
    expect(urlWithoutShareCode("https://space.example/app/?s=482917&x=1#s=111111")).toBe("/app/?x=1");
    expect(urlWithoutShareCode("https://space.example/#482917")).toBe("/");
  });
});

describe("sync payload", () => {
  const payload = {
    updatedAt: 10,
    settings: {
      project: createEmptyProject(),
      grid: 100,
      ortho: false,
      defaultThickness: 240,
      showGhost: true,
      showDimensions3d: true,
    },
    favorites: [],
  };

  it("accepts a cunju document and rejects a random dump", () => {
    expect(looksLikeSyncPayload(payload)).toBe(true);
    expect(looksLikeSyncPayload({ hello: "world" })).toBe(false);
    expect(looksLikeSyncPayload({ settings: { project: { floors: [] } }, favorites: [] })).toBe(false);
    const parsed = parseSyncDocument(payload);
    expect(parsed?.settings.project.floors.length).toBeGreaterThan(0);
    expect(parsed?.favorites).toEqual([]);
    expect(parseSyncDocument({ settings: { project: { no: true } } })).toBeNull();
    const hidden = parseSyncDocument({
      ...payload,
      settings: { ...payload.settings, showGhost: false, showDimensions3d: false },
    });
    expect(hidden?.settings).not.toHaveProperty("showGhost");
    expect(hidden?.settings).not.toHaveProperty("showDimensions3d");
    expect(hidden?.settings.grid).toBe(100);
  });
});
