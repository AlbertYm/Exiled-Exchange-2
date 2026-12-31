import path from "node:path";
import { text, validateRequest } from "./policy";
import type {
  LeagueScope,
  OperationResult,
  PatchRequest,
  PricePatchSettings,
} from "../../../ipc/price-patch";

export interface ConfirmedUpdate {
  request: PatchRequest;
  installKind: string;
  successAt?: string;
}

export interface AutoUpdateSchedule {
  nextAttemptAt: string;
  failures: number;
  reason: "interval" | "startup" | "busy" | "game" | "retry" | "cancelled";
}

export const UPDATE_INTERVAL = 60 * 60_000;
export const BUSY_RETRY = 60_000;
export const GAME_RETRY = 2 * 60_000;

export function currentAutoUpdateRequest(
  confirmed: ConfirmedUpdate | null,
  settings: PricePatchSettings,
): PatchRequest | null {
  if (!confirmed || confirmed.request.operation !== "update") return null;
  const previous = confirmed.request;
  const directory = settings.gameDirectory;
  if (
    !directory ||
    path.win32.resolve(directory).toLowerCase() !==
      path.win32.resolve(previous.gameDirectory).toLowerCase()
  ) {
    return null;
  }
  const scope: LeagueScope = confirmed.installKind.includes("CN-")
    ? "poe2-china"
    : "poe2-international";
  const preference = settings.leagueSelections?.[scope];
  const option = preference?.mode === "fixed" ? preference.option : undefined;
  return validateRequest({
    ...previous,
    patchScope: settings.patchScope ?? previous.patchScope,
    poe2PriceColors: settings.poe2PriceColors ?? true,
    pricePalette: settings.pricePalette ?? {},
    islandRumourHints: settings.islandRumourHints ?? previous.islandRumourHints,
    tabletPrices: settings.tabletPrices ?? true,
    tabletAffixPrices: settings.tabletAffixPrices ?? true,
    tabletAffixColors: settings.tabletAffixColors ?? true,
    ...(preference
      ? {
          leagueMode: preference.mode,
          league: option?.ScoutLeague || "",
          poeNinjaLeague: option?.PoeNinjaLeague || "",
          poeCurrencySeason: option?.PoeCurrencySeason || "",
          leagueIsCurrent: option?.IsCurrent ?? true,
        }
      : {}),
  });
}

export function restoreConfirmedUpdate(value: unknown): ConfirmedUpdate | null {
  try {
    const candidate = value as ConfirmedUpdate;
    const request = validateRequest(candidate.request);
    const installKind = text(candidate.installKind, 160);
    if (request.operation !== "update" || !installKind) return null;
    return {
      request,
      installKind,
      ...(typeof candidate.successAt === "string" &&
      Number.isFinite(Date.parse(candidate.successAt))
        ? { successAt: candidate.successAt }
        : {}),
    };
  } catch {
    return null;
  }
}

export function restoreAutoUpdateSchedule(
  saved: AutoUpdateSchedule | null | undefined,
  confirmed: ConfirmedUpdate | null,
  history: OperationResult[],
  now: number,
): AutoUpdateSchedule | null {
  if (!confirmed) return null;
  const due = Date.parse(saved?.nextAttemptAt ?? "");
  if (Number.isFinite(due)) {
    return {
      nextAttemptAt: new Date(
        Math.min(due, now + UPDATE_INTERVAL),
      ).toISOString(),
      failures: Math.min(3, Math.max(0, Math.trunc(Number(saved?.failures) || 0))),
      reason: [
        "interval",
        "startup",
        "busy",
        "game",
        "retry",
        "cancelled",
      ].includes(saved?.reason ?? "")
        ? saved!.reason
        : "startup",
    };
  }
  const last = (Array.isArray(history) ? history : []).find(
    (result) =>
      result &&
      result.operation === "update" &&
      result.exitCode === 0 &&
      !result.cancelled &&
      !result.skipped &&
      typeof result.gameDirectory === "string" &&
      path.win32.resolve(result.gameDirectory).toLowerCase() ===
        path.win32.resolve(confirmed.request.gameDirectory).toLowerCase(),
  );
  const success = Date.parse(confirmed.successAt ?? "");
  const completed = Number.isFinite(success)
    ? success
    : last
      ? Date.parse(last.startedAt) +
        (Number.isFinite(last.durationMs) ? Math.max(0, last.durationMs) : 0)
      : NaN;
  return {
    nextAttemptAt: new Date(
      Number.isFinite(completed)
        ? Math.min(completed + UPDATE_INTERVAL, now + UPDATE_INTERVAL)
        : now,
    ).toISOString(),
    failures: 0,
    reason: Number.isFinite(completed) ? "interval" : "startup",
  };
}

export function scheduleAfterUpdate(
  previous: AutoUpdateSchedule | null | undefined,
  result: OperationResult,
  now: number,
): AutoUpdateSchedule | null | undefined {
  if (result.operation !== "update") return previous;
  if (result.exitCode === 0 && !result.cancelled) {
    return {
      nextAttemptAt: new Date(now + UPDATE_INTERVAL).toISOString(),
      failures: 0,
      reason: "interval",
    };
  }
  if (!result.automatic) return previous;
  const failures = Math.min(3, (previous?.failures || 0) + 1);
  const reason = result.cancelled
    ? "cancelled"
    : result.skipped
      ? "game"
      : "retry";
  const delay = result.cancelled
    ? 5 * 60_000
    : result.skipped
      ? GAME_RETRY
      : [60_000, 5 * 60_000, 15 * 60_000][failures - 1];
  return {
    nextAttemptAt: new Date(now + delay).toISOString(),
    failures: reason === "retry" ? failures : previous?.failures || 0,
    reason,
  };
}
