import { computed, ref, shallowRef } from "vue";
import { Host } from "@/web/background/IPC";
import {
  operationWarning,
  type CleanupResult,
  type GameClient,
  type LeagueOption,
  type LeagueScope,
  type OperationResult,
  type PatchOperation,
  type PatchRequest,
  type PricePatchSettings,
  type PricePatchSnapshot,
  type ProgressEvent,
} from "@ipc/price-patch";

async function apiGet<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `请求失败（HTTP ${res.status}）`);
  }
  return data;
}

async function apiPost<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-ee2-client": "1",
    },
    body: body === undefined ? "{}" : JSON.stringify(body),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `请求失败（HTTP ${res.status}）`);
  }
  return data;
}

export const pricePatchApi = {
  getSnapshot: () => apiGet<PricePatchSnapshot>("/api/price-patch/snapshot"),
  saveSettings: (patch: Partial<PricePatchSettings>) =>
    apiPost<PricePatchSettings>("/api/price-patch/settings", patch),
  pickGameDirectory: async () =>
    (await apiPost<{ path: string | null }>("/api/price-patch/pick-directory"))
      .path,
  pickGameFile: async () =>
    (await apiPost<{ path: string | null }>("/api/price-patch/pick-file")).path,
  discoverGames: async () =>
    (await apiPost<{ clients: GameClient[] }>("/api/price-patch/discover"))
      .clients,
  inspectGame: (directory: string) =>
    apiPost<GameClient>("/api/price-patch/inspect", { directory }),
  getLeagues: async (china: boolean, forceRefresh = true) =>
    (
      await apiPost<{ leagues: LeagueOption[] }>("/api/price-patch/leagues", {
        china,
        forceRefresh,
      })
    ).leagues,
  runOperation: (request: PatchRequest) =>
    apiPost<OperationResult>("/api/price-patch/run", request),
  cancelOperation: async (runId: string) =>
    (
      await apiPost<{ cancelled: boolean }>("/api/price-patch/cancel", {
        runId,
      })
    ).cancelled,
  openFolder: (kind: "logs" | "output") =>
    apiPost<{ ok: boolean }>("/api/price-patch/open-folder", { kind }),
  exportLog: async (content: string) =>
    (
      await apiPost<{ exported: boolean }>("/api/price-patch/export-log", {
        content,
      })
    ).exported,
  cleanupFiles: (kind: "cache" | "logs", remove: boolean) =>
    apiPost<CleanupResult>("/api/price-patch/cleanup", { kind, remove }),
};

const state = ref<PricePatchSnapshot>({
  settings: {
    gameDirectory: "",
    patchScope: "all",
    poe2PriceColors: true,
    pricePalette: {},
    islandRumourHints: true,
    tabletPrices: true,
    tabletAffixPrices: true,
    tabletAffixColors: true,
    autoUpdate: false,
  },
  history: [],
  active: null,
  nextUpdate: null,
  autoUpdateStatus: "",
  platformSupported: true,
  runtimeAvailable: true,
});

const loading = ref(true);
const busy = ref(false);
const error = ref("");
const querying = ref(false);
const leagueLoading = ref(false);
const leagueSaving = ref(false);
const leagueFetchNotice = ref("");
const client = ref<GameClient | null>(null);
const clients = ref<GameClient[]>([]);
const leagues = ref<LeagueOption[]>([]);
const selectedLeague = ref<string>("__auto__");
const pendingSaves = ref(0);
const saveError = ref(false);
const events = shallowRef<ProgressEvent[]>([]);

let saveQueue: Promise<unknown> = Promise.resolve();
let generation = 0;
let leagueGeneration = 0;
let initialized = false;
let initializing = false;
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let pendingProgress: ProgressEvent[] = [];
let bufferedProgress: ProgressEvent[] = [];
let listenersBound = false;

const saving = computed(() => pendingSaves.value > 0);
const running = computed(() => busy.value || Boolean(state.value.active));
const settings = computed(() => state.value.settings);
const directory = computed(() => settings.value.gameDirectory);
const leagueScope = computed<LeagueScope>(() =>
  client.value?.isChina ? "poe2-china" : "poe2-international",
);
const league = computed(() =>
  selectedLeague.value === "__auto__"
    ? leagues.value.find((x) => x.IsCurrent)
    : leagues.value.find((x) => x.Value === selectedLeague.value),
);
const leagueNotice = computed(() => {
  if (leagueFetchNotice.value) return leagueFetchNotice.value;
  if (league.value?.PriceDataStatus === "pending") {
    return "国服普通物价暂未提供有效报价。可选「仅岛屿传言提示」并开启碑牌选项单独更新，这会清除旧通货与传奇标价。";
  }
  if (league.value?.PriceDataStatus === "empty") {
    return "所选赛季已确认暂无行情数据，请选择其他赛季或稍后刷新。";
  }
  return "";
});
const leagueOptions = computed(() => [
  {
    label:
      league.value && selectedLeague.value === "__auto__"
        ? `自动跟随最新赛季（${league.value.Label.replace(/（最新）$/, "")}）`
        : "自动跟随最新赛季",
    value: "__auto__",
  },
  ...leagues.value
    .filter((x) => x.PriceDataStatus !== "empty")
    .map((x) => ({ label: x.Label, value: x.Value })),
]);
const logText = computed(() => events.value.map((e) => e.message).join(""));
const sourceLabel = computed(() =>
  client.value?.isChina ? "poecurrency.top" : "poe.ninja + poe2scout 补缺",
);
const latest = computed(() => {
  const dir = directory.value.toLowerCase();
  if (!dir) return undefined;
  return state.value.history.find(
    (entry) => entry.gameDirectory.toLowerCase() === dir,
  );
});
const latestWarning = computed(() => operationWarning(latest.value));

function clearLog() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = undefined;
  pendingProgress = [];
  events.value = [];
}

function pushProgress(event: ProgressEvent) {
  if (initializing) {
    bufferedProgress.push(event);
    return;
  }
  const last = pendingProgress[pendingProgress.length - 1] ??
    events.value[events.value.length - 1];
  if (last && last.runId !== event.runId) {
    clearLog();
  }
  pendingProgress.push(event);
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      const merged = [...events.value, ...pendingProgress];
      const kept: ProgressEvent[] = [];
      let size = 0;
      for (let i = merged.length - 1; i >= 0 && kept.length < 600; i--) {
        const item = merged[i];
        const remaining = 160_000 - size;
        if (remaining <= 0) break;
        if (item.message.length <= remaining) {
          kept.push(item);
          size += item.message.length;
        } else {
          kept.push({ ...item, message: item.message.slice(-remaining) });
          size = 160_000;
          break;
        }
      }
      events.value = kept.reverse();
      pendingProgress = [];
      flushTimer = undefined;
    }, 100);
  }
}

function restoreLeagueSelection() {
  const preference = settings.value.leagueSelections?.[leagueScope.value];
  selectedLeague.value =
    preference?.mode === "fixed" && preference.option
      ? preference.option.Value
      : "__auto__";
  leagues.value =
    preference?.mode === "fixed" && preference.option
      ? [preference.option]
      : [];
  leagueFetchNotice.value = "";
}

async function init(forceReload = false) {
  if (initialized && !forceReload) return;
  if (!listenersBound) {
    listenersBound = true;
    Host.onEvent("MAIN->CLIENT::price-patch-snapshot", (snap) => {
      state.value = snap;
    });
    Host.onEvent("MAIN->CLIENT::price-patch-progress", (ev) => {
      pushProgress(ev);
    });
  }
  initializing = true;
  loading.value = !initialized;
  bufferedProgress = [];
  error.value = "";
  try {
    const initial = await pricePatchApi.getSnapshot();
    state.value = initial;
    initializing = false;
    initialized = true;
    if (initial.active?.logTail && events.value.length === 0) {
      pushProgress({
        runId: initial.active.runId,
        stream: "system",
        message: initial.active.logTail,
        at: new Date().toISOString(),
      });
    }
    const buffered = bufferedProgress;
    bufferedProgress = [];
    for (const item of buffered) pushProgress(item);
    if (
      initial.platformSupported &&
      initial.runtimeAvailable &&
      initial.settings.gameDirectory &&
      !client.value
    ) {
      void inspect().catch((e) => {
        error.value = e instanceof Error ? e.message : String(e);
      });
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    initializing = false;
    loading.value = false;
  }
}

async function save(
  patch:
    | Partial<PricePatchSettings>
    | ((current: PricePatchSettings) => Partial<PricePatchSettings>),
) {
  pendingSaves.value++;
  const task = saveQueue.then(async () => {
    const resolved =
      typeof patch === "function" ? patch(state.value.settings) : patch;
    const input = JSON.parse(JSON.stringify(resolved)) as Partial<PricePatchSettings>;
    state.value.settings = await pricePatchApi.saveSettings(input);
    saveError.value = false;
  });
  saveQueue = task.catch(() => {});
  try {
    await task;
  } catch (e) {
    saveError.value = true;
    throw e;
  } finally {
    pendingSaves.value--;
  }
}

async function inspect() {
  const token = ++generation;
  ++leagueGeneration;
  leagueLoading.value = false;
  client.value = null;
  leagues.value = [];
  selectedLeague.value = "__auto__";
  leagueFetchNotice.value = "";
  error.value = "";
  if (!directory.value) {
    querying.value = false;
    return;
  }
  querying.value = true;
  try {
    const result = await pricePatchApi.inspectGame(directory.value);
    if (token !== generation) return;
    client.value = result;
    restoreLeagueSelection();
    void refreshLeagues(false);
  } finally {
    if (token === generation) querying.value = false;
  }
}

async function discover() {
  if (running.value) throw new Error("已有任务正在执行");
  if (querying.value || saving.value) throw new Error("正在处理当前配置，请稍候");
  const token = ++generation;
  querying.value = true;
  error.value = "";
  try {
    const found = await pricePatchApi.discoverGames();
    if (token !== generation) return [];
    clients.value = found;
    return found;
  } finally {
    if (token === generation) querying.value = false;
  }
}

async function selectDirectory(value: string) {
  if (running.value) throw new Error("已有任务正在执行");
  if (querying.value) throw new Error("正在查询游戏目录，请稍候");
  if (saving.value) throw new Error("正在保存配置，请稍候");
  const token = ++generation;
  querying.value = true;
  error.value = "";
  try {
    const result = await pricePatchApi.inspectGame(value);
    if (token !== generation) return;
    await save({ gameDirectory: result.path });
    if (token !== generation) return;
    ++leagueGeneration;
    client.value = result;
    leagues.value = [];
    restoreLeagueSelection();
    void refreshLeagues(false);
  } finally {
    if (token === generation) querying.value = false;
  }
}

async function refreshLeagues(forceRefresh = true) {
  if (!client.value) return;
  const token = ++leagueGeneration;
  const china = client.value.isChina;
  leagueLoading.value = true;
  leagueFetchNotice.value = "";
  try {
    const result = await pricePatchApi.getLeagues(china, forceRefresh);
    if (token !== leagueGeneration) return;
    const previous = league.value;
    leagues.value = result;
    if (
      selectedLeague.value !== "__auto__" &&
      previous &&
      !result.some((x) => x.Value === selectedLeague.value)
    ) {
      leagues.value = [...result, previous];
    }
    if (result.some((x) => x.DiscoveryFallback)) {
      leagueFetchNotice.value = "赛季列表刷新失败，已保留上次获取的赛季。";
    }
  } catch {
    if (token === leagueGeneration) {
      leagueFetchNotice.value = leagues.value.length
        ? "赛季列表刷新失败，已保留当前选择。"
        : "赛季列表暂不可用，执行更新时将自动重试。";
    }
  } finally {
    if (token === leagueGeneration) leagueLoading.value = false;
  }
}

async function selectLeague(value: string) {
  const scope = leagueScope.value;
  const option = leagues.value.find((item) => item.Value === value);
  if (value !== "__auto__" && !option) return;
  leagueSaving.value = true;
  try {
    await save((current) => ({
      leagueSelections: {
        ...current.leagueSelections,
        [scope]:
          value === "__auto__" ? { mode: "auto" } : { mode: "fixed", option },
      },
    }));
    if (scope === leagueScope.value) selectedLeague.value = value;
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    leagueSaving.value = false;
  }
}

function prepareRequest(operation: PatchOperation): PatchRequest {
  if (running.value) throw new Error("已有任务正在执行");
  if (querying.value) throw new Error("正在查询游戏目录，请稍候");
  if (!client.value) throw new Error("请先选择有效的 POE2 游戏目录");
  if (leagueSaving.value) throw new Error("正在保存赛季选择，请稍候");
  if (saving.value) throw new Error("正在保存配置，请稍候");
  return {
    operation,
    gameVersion: "poe2",
    gameDirectory: client.value.path,
    patchScope: settings.value.patchScope,
    poe2PriceColors: settings.value.poe2PriceColors,
    pricePalette: { ...settings.value.pricePalette },
    tabletPrices: settings.value.tabletPrices,
    tabletAffixPrices: settings.value.tabletAffixPrices,
    tabletAffixColors: settings.value.tabletAffixColors,
    islandRumourHints: settings.value.islandRumourHints,
    league: league.value?.ScoutLeague || "",
    poeNinjaLeague: league.value?.PoeNinjaLeague || "",
    poeCurrencySeason: league.value?.PoeCurrencySeason || "",
    leagueIsCurrent: league.value?.IsCurrent ?? true,
    leagueMode: selectedLeague.value === "__auto__" ? "auto" : "fixed",
  };
}

async function run(confirmedRequest: PatchRequest): Promise<OperationResult> {
  if (running.value) throw new Error("已有任务正在执行");
  clearLog();
  busy.value = true;
  error.value = "";
  try {
    return await pricePatchApi.runOperation({ ...confirmedRequest });
  } finally {
    busy.value = false;
  }
}

export function usePricePatch() {
  return {
    state,
    settings,
    loading,
    error,
    querying,
    leagueLoading,
    leagueSaving,
    saving,
    saveError,
    leagueNotice,
    leagueOptions,
    sourceLabel,
    latest,
    latestWarning,
    client,
    clients,
    leagues,
    selectedLeague,
    league,
    running,
    directory,
    logText,
    init,
    save,
    inspect,
    discover,
    selectDirectory,
    refreshLeagues,
    selectLeague,
    prepareRequest,
    run,
    clearLog,
  };
}
