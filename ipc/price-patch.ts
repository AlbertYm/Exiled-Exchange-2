export const PRICE_TIERS = [
  "low",
  "chaos",
  "highChaos",
  "divine",
  "topDivine",
] as const;

export type PriceTier = (typeof PRICE_TIERS)[number];
export type PricePalette = Partial<Record<PriceTier, string>>;
export type PatchOperation = "update" | "restore";
export type PatchScope = "all" | "currency" | "uniques" | "none";
export type LeagueMode = "auto" | "fixed";
export type LeagueScope = "poe2-china" | "poe2-international";
export type TabletLayerStatus =
  | "applied"
  | "unavailable"
  | "unknown"
  | "disabled";
export type Poe2PriceNotice = "core" | "cached" | "runtime-failed";

export interface LeagueOption {
  PriceDataStatus?: "available" | "pending" | "empty" | "unknown";
  Label: string;
  Value: string;
  ScoutLeague: string;
  PoeNinjaLeague: string;
  PoeCurrencySeason?: string;
  IsCurrent: boolean;
  DiscoveryFallback?: boolean;
  DiscoveryMessage?: string;
}

export interface LeaguePreference {
  mode: LeagueMode;
  option?: LeagueOption;
}

export interface GameClient {
  gameVersion: "poe2";
  path: string;
  displayName: string;
  installKind: string;
  isChina: boolean;
  language: string;
}

export interface PatchRequest {
  operation: PatchOperation;
  gameVersion: "poe2";
  gameDirectory: string;
  patchScope: PatchScope;
  poe2PriceColors: boolean;
  pricePalette: PricePalette;
  league: string;
  poeNinjaLeague: string;
  poeCurrencySeason: string;
  leagueIsCurrent: boolean;
  leagueMode: LeagueMode;
  islandRumourHints: boolean;
  tabletPrices: boolean;
  tabletAffixPrices: boolean;
  tabletAffixColors: boolean;
}

export interface ProgressEvent {
  runId: string;
  stream: "stdout" | "stderr" | "system";
  message: string;
  at: string;
}

export interface OperationResult {
  runId: string;
  operation: PatchOperation;
  gameVersion: "poe2";
  gameDirectory: string;
  exitCode: number;
  cancelled: boolean;
  skipped?: boolean;
  poe2PriceNotice?: Poe2PriceNotice;
  tabletAffixes?: TabletLayerStatus;
  wholeTablets?: TabletLayerStatus;
  stdout: string;
  stderr: string;
  startedAt: string;
  durationMs: number;
  automatic: boolean;
}

export interface PricePatchSettings {
  gameDirectory: string;
  patchScope: PatchScope;
  poe2PriceColors: boolean;
  pricePalette: PricePalette;
  islandRumourHints: boolean;
  tabletPrices: boolean;
  tabletAffixPrices: boolean;
  tabletAffixColors: boolean;
  autoUpdate: boolean;
  leagueSelections?: Partial<Record<LeagueScope, LeaguePreference>>;
}

export interface PricePatchActiveTask {
  runId: string;
  request: PatchRequest;
  startedAt: string;
  logTail?: string;
}

export interface PricePatchSnapshot {
  settings: PricePatchSettings;
  history: OperationResult[];
  active: PricePatchActiveTask | null;
  nextUpdate: string | null;
  autoUpdateStatus: string;
  platformSupported: boolean;
  runtimeAvailable: boolean;
}

export interface CleanupResult {
  files: number;
  bytes: number;
  skipped: number;
  olderThanDays: number;
  cancelled?: boolean;
}

type ContentOptions = Pick<
  PricePatchSettings,
  "patchScope" | "islandRumourHints" | "tabletPrices" | "tabletAffixPrices"
>;

export function hasPriceContent(options: ContentOptions): boolean {
  return (
    options.patchScope !== "none" ||
    options.tabletPrices ||
    options.tabletAffixPrices
  );
}

export function hasPatchContent(options: ContentOptions): boolean {
  return hasPriceContent(options) || options.islandRumourHints;
}

export function tabletStatusForRequest(
  request: PatchRequest,
  status: TabletLayerStatus | undefined,
): TabletLayerStatus | undefined {
  if (request.operation !== "update" || !request.tabletAffixPrices) {
    return undefined;
  }
  return status === "disabled" ? "unknown" : (status ?? "unknown");
}

export function wholeTabletStatusForRequest(
  request: PatchRequest,
  status: TabletLayerStatus | undefined,
): TabletLayerStatus | undefined {
  if (request.operation !== "update" || !request.tabletPrices) {
    return undefined;
  }
  return status === "disabled" ? undefined : status;
}

export function operationFailure(
  result: OperationResult | undefined,
): string | undefined {
  if (
    result?.operation === "update" &&
    !result.cancelled &&
    !result.skipped &&
    result.exitCode !== 0 &&
    result.poe2PriceNotice === "runtime-failed"
  ) {
    return "物价引擎重试后仍异常退出。请重启电脑后再试，若仍失败请导出日志排查。";
  }
  return undefined;
}

export function operationWarning(
  result: OperationResult | undefined,
): string | undefined {
  if (!result || result.cancelled || result.skipped || result.exitCode !== 0) {
    return undefined;
  }
  if (result.operation === "update") {
    if (result.poe2PriceNotice === "cached") {
      return "实时构建失败，已写入同赛季的核心价格缓存。传奇和碑牌未更新。";
    }
    if (result.poe2PriceNotice === "core") {
      return "完整构建失败，已按精简范围写入补丁。传奇和碑牌未更新。";
    }
  }
  if (result.tabletAffixes === "unavailable") {
    return "补丁已写入，但碑牌词缀未生效，请重试；详情见日志。";
  }
  if (result.tabletAffixes === "unknown") {
    return "补丁已写入，但未能确认碑牌词缀结果，请查看日志后重试。";
  }
  if (
    result.wholeTablets === "unavailable" ||
    result.wholeTablets === "unknown"
  ) {
    return "补丁已写入，但碑牌价格未完整生效，请查看日志后重试。";
  }
  return undefined;
}
