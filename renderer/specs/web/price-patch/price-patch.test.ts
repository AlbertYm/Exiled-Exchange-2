import { describe, expect, it } from "vitest";
import {
  hasPatchContent,
  hasPriceContent,
  operationFailure,
  operationWarning,
  tabletStatusForRequest,
  wholeTabletStatusForRequest,
  type OperationResult,
  type PatchRequest,
} from "@ipc/price-patch";

function makeRequest(overrides: Partial<PatchRequest> = {}): PatchRequest {
  return {
    operation: "update",
    gameVersion: "poe2",
    gameDirectory: "D:\\Path of Exile 2",
    patchScope: "all",
    poe2PriceColors: true,
    pricePalette: {},
    league: "Conquerors of Wraeclast",
    poeNinjaLeague: "Conquerors of Wraeclast",
    poeCurrencySeason: "",
    leagueIsCurrent: true,
    leagueMode: "auto",
    islandRumourHints: true,
    tabletPrices: true,
    tabletAffixPrices: true,
    tabletAffixColors: true,
    ...overrides,
  };
}

function makeResult(overrides: Partial<OperationResult> = {}): OperationResult {
  return {
    runId: "run-1",
    operation: "update",
    gameVersion: "poe2",
    gameDirectory: "D:\\Path of Exile 2",
    exitCode: 0,
    cancelled: false,
    stdout: "",
    stderr: "",
    startedAt: "2026-12-31T08:00:00.000Z",
    durationMs: 1200,
    automatic: false,
    ...overrides,
  };
}

describe("price-patch shared helpers", () => {
  it("detects price and patch content combinations", () => {
    expect(
      hasPriceContent({
        patchScope: "none",
        islandRumourHints: true,
        tabletPrices: false,
        tabletAffixPrices: false,
      }),
    ).toBe(false);

    expect(
      hasPatchContent({
        patchScope: "none",
        islandRumourHints: true,
        tabletPrices: false,
        tabletAffixPrices: false,
      }),
    ).toBe(true);

    expect(
      hasPatchContent({
        patchScope: "none",
        islandRumourHints: false,
        tabletPrices: false,
        tabletAffixPrices: false,
      }),
    ).toBe(false);

    expect(
      hasPriceContent({
        patchScope: "none",
        islandRumourHints: false,
        tabletPrices: true,
        tabletAffixPrices: false,
      }),
    ).toBe(true);
  });

  it("maps tablet layer statuses accurately", () => {
    expect(tabletStatusForRequest(makeRequest(), "applied")).toBe("applied");
    expect(tabletStatusForRequest(makeRequest(), "disabled")).toBe("unknown");
    expect(
      tabletStatusForRequest(
        makeRequest({ tabletAffixPrices: false }),
        "applied",
      ),
    ).toBeUndefined();
    expect(
      wholeTabletStatusForRequest(makeRequest({ operation: "restore" }), "applied"),
    ).toBeUndefined();
    expect(wholeTabletStatusForRequest(makeRequest(), "disabled")).toBeUndefined();
  });

  it("reports warnings and runtime failures", () => {
    expect(operationWarning(makeResult())).toBeUndefined();
    expect(
      operationWarning(makeResult({ poe2PriceNotice: "cached" })),
    ).toContain("缓存");
    expect(
      operationWarning(makeResult({ tabletAffixes: "unavailable" })),
    ).toContain("碑牌词缀未生效");
    expect(
      operationFailure(
        makeResult({ exitCode: 1, poe2PriceNotice: "runtime-failed" }),
      ),
    ).toContain("异常退出");
  });
});
