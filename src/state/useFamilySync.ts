import { useCallback, useEffect, useRef, useState } from "react";
import type { Favorite, PersistedSettings } from "@/lib/storage";
import { parseSyncDocument } from "@/lib/storage";
import { looksLikeSyncPayload, normalizeSyncCode, shareCodeFromUrl, urlWithoutShareCode } from "@/lib/sync-codec";
import type { Project } from "@/lib/types";
import type { ConfirmState } from "@/state/editor-context";

const PAIR_KEY = "cunju-caotu-sync-v1";
const PUSH_MS = 1500;
const PULL_MS = 20000;

type Pairing = { code: string; revision: number; updatedAt: number; dirty: boolean };

type Snapshot = {
  project: Project;
  grid: number;
  ortho: boolean;
  defaultThickness: number;
  showGhost: boolean;
  showDimensions3d: boolean;
  favorites: Favorite[];
};

type RemoteRoom = { code: string; revision: number; updatedAt: number; payload: unknown };

export type FamilySync = {
  syncCode: string | null;
  syncError: string | null;
  syncBusy: boolean;
  ensureShare: () => void;
  joinSync: (raw: string) => void;
  stopSync: () => void;
  noteSettings: () => void;
  noteFavorites: () => void;
  beforeFavorite: () => void;
};

function loadPairing(): Pairing | null {
  try {
    const raw = localStorage.getItem(PAIR_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<Pairing>;
    const code = typeof data.code === "string" ? normalizeSyncCode(data.code) : null;
    if (!code) return null;
    return {
      code,
      revision: typeof data.revision === "number" ? data.revision : 0,
      updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : 0,
      dirty: data.dirty === true,
    };
  } catch {
    return null;
  }
}

function savePairing(pairing: Pairing | null) {
  if (!pairing) localStorage.removeItem(PAIR_KEY);
  else localStorage.setItem(PAIR_KEY, JSON.stringify(pairing));
}

function hasWork(project: Project): boolean {
  return project.floors.some((floor) => floor.walls.length > 0 || floor.fixtures.length > 0 || (floor.balconies?.length ?? 0) > 0);
}

async function readError(response: Response): Promise<string> {
  try {
    const data = await response.json() as { error?: unknown };
    if (typeof data.error === "string" && data.error.trim()) return data.error;
  } catch {
    // The server didn't return JSON.
  }
  return "暂时连不上，图纸仍留在这台手机。";
}

async function postRoom(payload: unknown): Promise<RemoteRoom> {
  const response = await fetch("/api/sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ payload }),
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json() as Promise<RemoteRoom>;
}

async function getRoom(code: string): Promise<RemoteRoom | null> {
  const response = await fetch(`/api/sync/${code}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(await readError(response));
  return response.json() as Promise<RemoteRoom>;
}

async function putRoom(code: string, payload: unknown): Promise<RemoteRoom> {
  const response = await fetch(`/api/sync/${code}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ payload }),
  });
  if (!response.ok) throw new Error(await readError(response));
  return response.json() as Promise<RemoteRoom>;
}

export function useFamilySync(input: {
  getSnapshot: () => Snapshot;
  applyRemote: (settings: Omit<PersistedSettings, "coachSeen">, favorites: Favorite[]) => void;
  showToast: (text: string) => void;
  askConfirm: (confirm: ConfirmState) => void;
}): FamilySync {
  const inputRef = useRef(input);
  inputRef.current = input;
  const pairingRef = useRef<Pairing | null>(loadPairing());
  const epoch = useRef(1);
  const seenSettings = useRef(0);
  const seenFavorites = useRef(0);
  const editGen = useRef(0);
  const favoriteNow = useRef(false);
  const timer = useRef(0);
  const errorShown = useRef(false);
  const [syncCode, setSyncCode] = useState<string | null>(pairingRef.current?.code ?? null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  const remember = useCallback((pairing: Pairing | null) => {
    pairingRef.current = pairing;
    savePairing(pairing);
    setSyncCode(pairing?.code ?? null);
  }, []);

  const fail = useCallback((error: unknown) => {
    const message = error instanceof Error && error.message ? error.message : "暂时连不上，图纸仍留在这台手机。";
    setSyncError(message);
    if (!errorShown.current) {
      errorShown.current = true;
      inputRef.current.showToast(message);
    }
  }, []);

  const succeed = useCallback(() => {
    errorShown.current = false;
    setSyncError(null);
  }, []);

  const payloadFrom = useCallback((snapshot: Snapshot) => {
    const payload = {
      updatedAt: Date.now(),
      settings: {
        project: snapshot.project,
        grid: snapshot.grid,
        ortho: snapshot.ortho,
        defaultThickness: snapshot.defaultThickness,
        showGhost: snapshot.showGhost,
        showDimensions3d: snapshot.showDimensions3d,
      },
      favorites: snapshot.favorites,
    };
    if (!looksLikeSyncPayload(payload)) throw new Error("这份图纸读不出来。");
    return payload;
  }, []);

  const applyRoom = useCallback((room: RemoteRoom, announce: "join" | "update" | "none") => {
    const parsed = parseSyncDocument(room.payload);
    if (!parsed) throw new Error("这份图纸读不出来。");
    epoch.current += 1;
    inputRef.current.applyRemote(parsed.settings, parsed.favorites);
    remember({ code: room.code, revision: room.revision, updatedAt: room.updatedAt, dirty: false });
    succeed();
    if (announce === "join") inputRef.current.showToast("已连上，家人打开链接就能一起看。");
    if (announce === "update") inputRef.current.showToast("已从其他设备同步");
  }, [remember, succeed]);

  const push = useCallback(async () => {
    const pairing = pairingRef.current;
    if (!pairing?.code || !pairing.dirty) return;
    const gen = editGen.current;
    const payload = payloadFrom(inputRef.current.getSnapshot());
    const room = await putRoom(pairing.code, payload);
    const current = pairingRef.current;
    if (!current || current.code !== pairing.code) return;
    const dirty = editGen.current !== gen;
    remember({ code: room.code, revision: room.revision, updatedAt: room.updatedAt, dirty });
    succeed();
    if (dirty) window.setTimeout(() => { void push().catch(fail); }, 300);
  }, [fail, payloadFrom, remember, succeed]);

  const schedule = useCallback((delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void push().catch(fail); }, delay);
  }, [fail, push]);

  const pull = useCallback(async (announceJoin: boolean) => {
    const pairing = pairingRef.current;
    if (!pairing?.code) return;
    if (pairing.dirty) {
      await push();
      return;
    }
    const gen = editGen.current;
    const room = await getRoom(pairing.code);
    if (!room) throw new Error("没有这间图纸。");
    if (editGen.current !== gen || pairingRef.current?.dirty) return;
    if (room.revision > pairing.revision) applyRoom(room, announceJoin ? "none" : "update");
    else succeed();
  }, [applyRoom, push, succeed]);

  const connect = useCallback(async (code: string, announce: boolean) => {
    setSyncBusy(true);
    try {
      const room = await getRoom(code);
      if (!room) throw new Error("没有这间图纸。");
      applyRoom(room, announce ? "join" : "none");
    } catch (error) {
      fail(error);
    } finally {
      setSyncBusy(false);
    }
  }, [applyRoom, fail]);

  const ensureShare = useCallback(() => {
    if (pairingRef.current?.code) return;
    setSyncBusy(true);
    void (async () => {
      try {
        const gen = editGen.current;
        const payload = payloadFrom(inputRef.current.getSnapshot());
        const room = await postRoom(payload);
        const dirty = editGen.current !== gen;
        remember({ code: room.code, revision: room.revision, updatedAt: room.updatedAt, dirty });
        succeed();
        if (dirty) schedule(300);
      } catch (error) {
        fail(error);
      } finally {
        setSyncBusy(false);
      }
    })();
  }, [fail, payloadFrom, remember, schedule, succeed]);

  const joinSync = useCallback((raw: string) => {
    const code = normalizeSyncCode(raw);
    if (!code) {
      inputRef.current.showToast("同步码是 6 位数字。");
      return;
    }
    const current = pairingRef.current;
    const snapshot = inputRef.current.getSnapshot();
    const different = current?.code && current.code !== code;
    const work = hasWork(snapshot.project) && current?.code !== code;
    const run = () => { void connect(code, true); };
    if (different || work) {
      inputRef.current.askConfirm({
        title: "连上这间图纸？",
        body: "这台手机上正在画的图会被换掉。点撤销可以找回来。",
        confirmLabel: "连上",
        action: run,
      });
      return;
    }
    run();
  }, [connect]);

  const stopSync = useCallback(() => {
    inputRef.current.askConfirm({
      title: "这台手机停止同步？",
      body: "只解开这台手机。家人的链接还在，图纸也不会删。",
      confirmLabel: "停止同步",
      action: () => {
        window.clearTimeout(timer.current);
        remember(null);
        succeed();
        inputRef.current.showToast("这台手机已停止同步。");
      },
    });
  }, [remember, succeed]);

  const noteSettings = useCallback(() => {
    if (seenSettings.current !== epoch.current) {
      seenSettings.current = epoch.current;
      return;
    }
    if (!pairingRef.current?.code) return;
    editGen.current += 1;
    pairingRef.current = { ...pairingRef.current, dirty: true, updatedAt: Date.now() };
    savePairing(pairingRef.current);
    schedule(PUSH_MS);
  }, [schedule]);

  const noteFavorites = useCallback(() => {
    if (seenFavorites.current !== epoch.current) {
      seenFavorites.current = epoch.current;
      return;
    }
    if (!pairingRef.current?.code) return;
    editGen.current += 1;
    const immediate = favoriteNow.current;
    favoriteNow.current = false;
    pairingRef.current = { ...pairingRef.current, dirty: true, updatedAt: Date.now() };
    savePairing(pairingRef.current);
    schedule(immediate ? 0 : PUSH_MS);
  }, [schedule]);

  const beforeFavorite = useCallback(() => {
    favoriteNow.current = true;
  }, []);

  useEffect(() => {
    const boot = () => {
      const href = window.location.href;
      const fromUrl = shareCodeFromUrl(href);
      if (fromUrl) {
        const next = urlWithoutShareCode(href);
        window.history.replaceState(null, "", next);
        const current = pairingRef.current;
        const snapshot = inputRef.current.getSnapshot();
        const different = Boolean(current?.code && current.code !== fromUrl);
        const work = hasWork(snapshot.project) && current?.code !== fromUrl;
        if (different || work) {
          inputRef.current.askConfirm({
            title: "连上家人的图纸？",
            body: "这台手机上正在画的图会被换掉。点撤销可以找回来。",
            confirmLabel: "连上",
            action: () => { void connect(fromUrl, true); },
          });
          return;
        }
        if (current?.code === fromUrl) void pull(false).catch(fail);
        else void connect(fromUrl, true);
        return;
      }
      if (pairingRef.current?.dirty) void push().catch(fail);
      else if (pairingRef.current?.code) void pull(false).catch(fail);
    };
    boot();
    const onWake = () => {
      if (document.visibilityState === "hidden") return;
      void pull(false).catch(fail);
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    const poll = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void pull(false).catch(fail);
    }, PULL_MS);
    return () => {
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.clearInterval(poll);
      window.clearTimeout(timer.current);
    };
  }, [connect, fail, pull, push]);

  return { syncCode, syncError, syncBusy, ensureShare, joinSync, stopSync, noteSettings, noteFavorites, beforeFavorite };
}
