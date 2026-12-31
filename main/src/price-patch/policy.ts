import path from "node:path";
import {
  PRICE_TIERS,
  type LeagueOption,
  type LeagueScope,
  type PatchRequest,
  type PricePalette,
  type PricePatchSettings,
  type PriceTier,
} from "../../../ipc/price-patch";

export const DEFAULT_PRICE_PATCH_SETTINGS: PricePatchSettings = {
  gameDirectory: "",
  patchScope: "all",
  poe2PriceColors: true,
  pricePalette: {},
  islandRumourHints: true,
  tabletPrices: true,
  tabletAffixPrices: true,
  tabletAffixColors: true,
  autoUpdate: false,
};

export function text(value: unknown, max = 2048): string {
  if (
    typeof value !== "string" ||
    value.length > max ||
    // eslint-disable-next-line no-control-regex
    /[\x00-\x1f]/.test(value)
  ) {
    throw new Error("参数包含无效字符或长度超限");
  }
  return value.trim();
}

export function choice<const T extends string>(
  value: unknown,
  allowed: readonly T[],
): T {
  if (!allowed.includes(value as T)) {
    throw new Error("不支持的参数值");
  }
  return value as T;
}

export function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw new Error("参数必须为布尔值");
  }
  return value;
}

function validateLeagueOption(value: unknown): LeagueOption {
  if (!value || typeof value !== "object") {
    throw new Error("无效赛季选择");
  }
  const option = value as LeagueOption;
  const id = text(option.Value, 160);
  if (!id) throw new Error("赛季标识不能为空");
  return {
    Value: id,
    Label: text(option.Label, 180),
    ScoutLeague: text(option.ScoutLeague, 160),
    PoeNinjaLeague: text(option.PoeNinjaLeague, 160),
    PoeCurrencySeason: text(option.PoeCurrencySeason ?? "", 160),
    IsCurrent: boolean(option.IsCurrent),
  };
}

export function validatePalette(value: unknown): PricePalette {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("无效价签配色");
  }
  const result: PricePalette = {};
  for (const [key, color] of Object.entries(value)) {
    if (
      !PRICE_TIERS.includes(key as PriceTier) ||
      typeof color !== "string" ||
      !/^#[0-9a-fA-F]{6}$/.test(color)
    ) {
      throw new Error("价签颜色应为 # 加六位十六进制数字");
    }
    result[key as PriceTier] = color.toUpperCase();
  }
  return result;
}

export function settingsPatch(input: unknown): Partial<PricePatchSettings> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("无效设置");
  }
  const out: Partial<PricePatchSettings> = {};
  for (const [key, value] of Object.entries(input)) {
    switch (key) {
      case "gameDirectory":
        out.gameDirectory = text(value);
        break;
      case "patchScope":
        out.patchScope = choice(value, ["all", "currency", "uniques", "none"]);
        break;
      case "pricePalette":
        out.pricePalette = validatePalette(value);
        break;
      case "autoUpdate":
      case "poe2PriceColors":
      case "islandRumourHints":
      case "tabletPrices":
      case "tabletAffixPrices":
      case "tabletAffixColors":
        out[key] = boolean(value);
        break;
      case "leagueSelections": {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
          throw new Error("无效赛季配置");
        }
        out.leagueSelections = {};
        for (const [scope, preference] of Object.entries(value)) {
          const validScope: LeagueScope = choice(scope, [
            "poe2-china",
            "poe2-international",
          ]);
          if (!preference || typeof preference !== "object") {
            throw new Error("无效赛季配置");
          }
          const saved = preference as Record<string, unknown>;
          const mode = choice(saved.mode, ["auto", "fixed"]);
          out.leagueSelections[validScope] =
            mode === "auto"
              ? { mode }
              : { mode, option: validateLeagueOption(saved.option) };
        }
        break;
      }
      default:
        throw new Error(`未知设置：${key}`);
    }
  }
  return out;
}

export function migrateSettings(input: unknown): PricePatchSettings {
  const result: PricePatchSettings = {
    ...DEFAULT_PRICE_PATCH_SETTINGS,
    pricePalette: {},
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return result;
  }
  for (const [key, value] of Object.entries(input)) {
    try {
      Object.assign(result, settingsPatch({ [key]: value }));
    } catch {
      // Ignore unknown or legacy keys during migration.
    }
  }
  return result;
}

export function isLocalDrivePath(value: string): boolean {
  return (
    /^[A-Za-z]:[\\/]/.test(value) &&
    path.win32.isAbsolute(value) &&
    !value.startsWith("\\\\")
  );
}

export function validateRequest(input: unknown): PatchRequest {
  if (!input || typeof input !== "object") {
    throw new Error("无效任务");
  }
  const r = input as Partial<PatchRequest>;
  const operation = choice(r.operation, ["update", "restore"]);
  const gameDirectory = text(r.gameDirectory);
  if (!isLocalDrivePath(gameDirectory)) {
    throw new Error("请选择本机游戏根目录");
  }
  return {
    operation,
    gameVersion: "poe2",
    gameDirectory,
    patchScope: choice(r.patchScope ?? "all", [
      "all",
      "currency",
      "uniques",
      "none",
    ]),
    pricePalette:
      r.pricePalette === undefined ? {} : validatePalette(r.pricePalette),
    poe2PriceColors:
      r.poe2PriceColors === undefined ? true : boolean(r.poe2PriceColors),
    league: text(r.league ?? "", 160),
    poeNinjaLeague: text(r.poeNinjaLeague ?? "", 160),
    poeCurrencySeason: text(r.poeCurrencySeason ?? "", 160),
    leagueIsCurrent:
      r.leagueIsCurrent === undefined ? true : boolean(r.leagueIsCurrent),
    leagueMode:
      r.leagueMode === undefined ? "auto" : choice(r.leagueMode, ["auto", "fixed"]),
    islandRumourHints:
      r.islandRumourHints === undefined ? true : boolean(r.islandRumourHints),
    tabletPrices: r.tabletPrices === undefined ? true : boolean(r.tabletPrices),
    tabletAffixPrices:
      r.tabletAffixPrices === undefined ? true : boolean(r.tabletAffixPrices),
    tabletAffixColors:
      r.tabletAffixColors === undefined ? true : boolean(r.tabletAffixColors),
  };
}

export function scriptFor(r: PatchRequest): string {
  return r.operation === "restore"
    ? "restore_price_patch.ps1"
    : "update_price_patch.ps1";
}

export function argsFor(r: PatchRequest): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {
    Poe2Dir: r.gameDirectory,
  };
  if (r.operation === "update") {
    args.PatchScope = r.patchScope;
    args.League = r.league;
    args.PoeCurrencySeason = r.poeCurrencySeason;
    args.LeagueIsCurrent = r.leagueIsCurrent;
    args.PriceColors = r.poe2PriceColors;
    if (
      r.pricePalette &&
      Object.keys(r.pricePalette).length > 0 &&
      args.PriceColors !== false
    ) {
      const palette = validatePalette(r.pricePalette);
      args.PricePalette = PRICE_TIERS.map(
        (tier) => palette[tier]?.slice(1) ?? "auto",
      ).join(",");
    }
    args.LeagueMode = r.leagueMode;
    args.PoeNinjaLeague = r.poeNinjaLeague;
    args.IslandRumourHints = r.islandRumourHints;
    args.TabletPrices = r.tabletPrices;
    args.TabletAffixPrices = r.tabletAffixPrices;
    args.TabletAffixColors = r.tabletAffixColors;
  }
  return args;
}

export function appendTail(
  previous: string,
  next: string,
  limit = 160_000,
): string {
  return (previous + next).slice(-limit);
}
