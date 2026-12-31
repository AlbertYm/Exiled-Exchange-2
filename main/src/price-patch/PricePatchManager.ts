import { app, dialog, powerMonitor, shell } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { ServerEvents } from "../server";
import type { Logger } from "../RemoteLogger";
import {
  hasPatchContent,
  hasPriceContent,
  operationFailure,
  operationWarning,
  tabletStatusForRequest,
  wholeTabletStatusForRequest,
  type CleanupResult,
  type GameClient,
  type LeagueOption,
  type OperationResult,
  type PatchRequest,
  type PricePatchActiveTask,
  type PricePatchSettings,
  type PricePatchSnapshot,
  type ProgressEvent,
} from "../../../ipc/price-patch";
import {
  appendTail,
  argsFor,
  boolean,
  choice,
  scriptFor,
  settingsPatch,
  text,
  validateRequest,
} from "./policy";
import { query, stopTree, worker, workers } from "./engine";
import { isEngineSourceAvailable, pricePatchDataRoot } from "./runtime";
import { cleanupOldFiles } from "./maintenance";
import {
  BUSY_RETRY,
  currentAutoUpdateRequest,
  restoreAutoUpdateSchedule,
  scheduleAfterUpdate,
  type AutoUpdateSchedule,
} from "./auto-update";
import { PricePatchStore } from "./store";

export class PricePatchManager {
  private readonly store = new PricePatchStore();
  private active: PricePatchActiveTask | null = null;
  private processChild: ChildProcessWithoutNullStreams | null = null;
  private cancellationRequested = false;
  private timer: NodeJS.Timeout | undefined;
  private nextUpdate: string | null = null;
  private scheduleGeneration = 0;
  private autoUpdatePausedReason = "";
  private maintenanceRunning = false;
  private quitting = false;
  private readonly pendingQueries = new Map<string, Promise<unknown>>();
  private readonly stateListeners = new Set<() => void>();

  constructor(
    private readonly server: ServerEvents,
    private readonly logger: Logger,
  ) {
    this.schedule();
    powerMonitor.on("resume", this.handleSystemResume);
  }

  private handleSystemResume = () => {
    this.cancelSchedule();
    this.schedule();
    this.broadcastSnapshot();
  };

  onStateChange(listener: () => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  isRunning(): boolean {
    return this.active !== null;
  }

  canTriggerAutoUpdate(): boolean {
    const s = this.store.getState();
    return (
      process.platform === "win32" &&
      !this.active &&
      !this.maintenanceRunning &&
      Boolean(currentAutoUpdateRequest(s.confirmed, s.settings))
    );
  }

  getTrayStatusLabel(): string {
    if (this.active) return "物价补丁：任务进行中";
    const last = this.store.getState().history[0];
    if (!last) return "物价补丁：暂无运行记录";
    if (last.skipped) return "物价补丁：最近一轮已跳过";
    if (last.exitCode === 0 && !last.cancelled) {
      return operationWarning(last)
        ? "物价补丁：最近部分完成"
        : "物价补丁：最近更新成功";
    }
    return "物价补丁：最近任务未成功";
  }

  triggerAutoUpdateNow(): void {
    const confirmed = this.store.getState().confirmed;
    if (!confirmed) return;
    void this.runOperation(confirmed.request, true).catch((error) => {
      this.logger.write(
        `error [price-patch] auto-update trigger failed: ${String(error)}`,
      );
    });
  }

  dispose(): void {
    this.quitting = true;
    this.cancelSchedule();
    powerMonitor.off("resume", this.handleSystemResume);
  }

  getSnapshot(): PricePatchSnapshot {
    const state = this.store.getState();
    return {
      settings: state.settings,
      history: state.history,
      active: this.active,
      nextUpdate: this.nextUpdate,
      autoUpdateStatus: this.getAutoUpdateStatus(),
      platformSupported: process.platform === "win32",
      runtimeAvailable: isEngineSourceAvailable(),
    };
  }

  private broadcastSnapshot(): void {
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::price-patch-snapshot",
      payload: this.getSnapshot(),
    });
    for (const listener of this.stateListeners) {
      try {
        listener();
      } catch {
        // ignore tray listener errors
      }
    }
  }

  private getAutoUpdateStatus(): string {
    const state = this.store.getState();
    if (!state.settings.autoUpdate) return "自动更新已关闭。";
    if (this.autoUpdatePausedReason) return this.autoUpdatePausedReason;
    if (!state.confirmed) {
      return "等待首次手动更新成功，以确认游戏目录和更新配置。";
    }
    if (!currentAutoUpdateRequest(state.confirmed, state.settings)) {
      return "客户端目录已变更，请先手动更新一次；确认后将按当前保存的配置自动更新。";
    }
    if (this.active) return "任务正在执行，完成后继续安排自动更新。";
    const reason = state.autoUpdateSchedule?.reason;
    if (reason === "game") {
      return "游戏运行或目录占用，每 2 分钟重查；本轮未下载或写入补丁。";
    }
    if (reason === "busy") return "后台任务占用，1 分钟后重查。";
    if (reason === "retry") {
      return "上次更新失败，按 1、5、15 分钟间隔重试；详情见运行记录。";
    }
    if (reason === "cancelled") {
      return "本次任务已取消，5 分钟后重试；关闭开关可停止后续自动更新。";
    }
    return "按当前已保存配置每小时更新；启动和休眠恢复后会补做已到期的更新。";
  }

  private queryOnce<T>(payload: Record<string, unknown>): Promise<T> {
    if (this.quitting) throw new Error("应用正在退出");
    if (this.maintenanceRunning) throw new Error("正在清理旧文件，请稍后重试");
    const key = JSON.stringify(payload);
    if (!this.pendingQueries.has(key)) {
      if (this.pendingQueries.size >= 4) {
        throw new Error("后台正在处理其他查询，请稍后重试");
      }
      this.pendingQueries.set(
        key,
        query<T>(payload).finally(() => this.pendingQueries.delete(key)),
      );
    }
    return this.pendingQueries.get(key) as Promise<T>;
  }

  saveSettings(input: unknown): PricePatchSettings {
    const patch = settingsPatch(input);
    if (
      this.active &&
      Object.keys(patch).some((key) => key !== "autoUpdate")
    ) {
      throw new Error("任务执行中不能修改配置");
    }
    const prev = this.store.getState();
    const nextSettings: PricePatchSettings = { ...prev.settings, ...patch };
    this.store.save({ ...prev, settings: nextSettings });
    if (patch.autoUpdate === true) this.autoUpdatePausedReason = "";
    if (patch.autoUpdate !== undefined) {
      this.store.appendLog(
        `用户设置每小时自动更新：${patch.autoUpdate ? "开启" : "关闭"}`,
      );
    }
    this.schedule();
    this.broadcastSnapshot();
    return nextSettings;
  }

  async pickGameDirectory(): Promise<string | null> {
    const currentDir = this.store.getState().settings.gameDirectory;
    const defaultPath =
      currentDir &&
      (await fs.stat(currentDir).then(
        (s) => s.isDirectory(),
        () => false,
      ))
        ? currentDir
        : undefined;
    const result = await dialog.showOpenDialog({
      title: "选择 POE2 游戏根目录（装在盘符下时直接选中该盘符）",
      ...(defaultPath ? { defaultPath } : {}),
      properties: ["openDirectory"],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  }

  async pickGameFile(): Promise<string | null> {
    const currentDir = this.store.getState().settings.gameDirectory;
    const defaultPath =
      currentDir &&
      (await fs.stat(currentDir).then(
        (s) => s.isDirectory(),
        () => false,
      ))
        ? currentDir
        : undefined;
    const result = await dialog.showOpenDialog({
      title:
        "选择 POE2 游戏程序或数据文件（Content.ggpk / PathOfExile*.exe / _.index.bin）",
      ...(defaultPath ? { defaultPath } : {}),
      properties: ["openFile"],
      filters: [
        { name: "POE2 游戏核心文件", extensions: ["ggpk", "exe", "bin"] },
        { name: "所有文件", extensions: ["*"] },
      ],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  }

  discoverGames(): Promise<GameClient[]> {
    return this.queryOnce<GameClient[]>({
      action: "discover",
      gameVersion: "poe2",
      preferredRoot: path.dirname(app.getPath("exe")),
    });
  }

  inspectGame(directory: unknown): Promise<GameClient> {
    return this.queryOnce<GameClient>({
      action: "inspect",
      gameVersion: "poe2",
      directory: text(directory),
    });
  }

  getLeagues(
    china: unknown,
    forceRefresh: unknown = true,
  ): Promise<LeagueOption[]> {
    return this.queryOnce<LeagueOption[]>({
      action: "leagues",
      gameVersion: "poe2",
      china: boolean(china),
      forceRefresh: boolean(forceRefresh),
    });
  }

  async runOperation(
    input: unknown,
    automatic = false,
  ): Promise<OperationResult> {
    if (this.quitting) throw new Error("应用正在退出");
    if (this.active) throw new Error("已有物价补丁任务正在执行，请等待完成");
    if (this.maintenanceRunning) throw new Error("请等待旧文件清理完成");

    const validated = validateRequest(input);
    if (automatic && validated.operation !== "update") {
      throw new Error("自动任务只允许更新物价");
    }

    const state = this.store.getState();
    const request = automatic
      ? currentAutoUpdateRequest(state.confirmed, state.settings)
      : validated;
    if (!request) {
      throw new Error("当前客户端尚未完成手动更新，自动更新已暂停");
    }

    const runId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    const start = Date.now();
    this.active = { runId, request, startedAt };
    this.cancellationRequested = false;
    this.schedule();
    this.broadcastSnapshot();

    const report = (stream: ProgressEvent["stream"], message: string) => {
      if (!message) return;
      if (this.active) {
        this.active.logTail = appendTail(this.active.logTail || "", message);
      }
      this.store.appendLog(`[${runId}][${stream}] ${message.trimEnd()}`);
      this.server.sendEventTo("broadcast", {
        name: "MAIN->CLIENT::price-patch-progress",
        payload: {
          runId,
          stream,
          message,
          at: new Date().toISOString(),
        } satisfies ProgressEvent,
      });
    };

    report("system", "正在校验客户端和运行环境…\n");

    let stdout = "";
    let stderr = "";
    let exitCode = 1;
    let kind = "";
    let poe2PriceNotice: OperationResult["poe2PriceNotice"];
    let tabletAffixes: OperationResult["tabletAffixes"];
    let wholeTablets: OperationResult["wholeTablets"];

    try {
      const confirmed = this.store.getState().confirmed;
      const client = automatic
        ? null
        : await this.queryOnce<GameClient>({
            action: "inspect",
            gameVersion: "poe2",
            directory: request.gameDirectory,
          });
      kind = automatic ? confirmed?.installKind || "" : client!.installKind;
      if (automatic && !confirmed) throw new Error("请先完成一次手动更新");
      if (request.operation === "update") {
        if (!hasPatchContent(request)) {
          throw new Error("没有选中任何补丁内容");
        }
        if (
          !automatic &&
          hasPriceContent(request) &&
          request.leagueMode !== "auto" &&
          !(client!.isChina
            ? request.poeCurrencySeason
            : request.league || request.poeNinjaLeague)
        ) {
          throw new Error("请选择价格赛季后再执行");
        }
      }
      if (this.cancellationRequested) {
        throw new Error("任务已取消，尚未执行补丁");
      }

      report(
        "system",
        automatic
          ? `自动更新检查\n目标目录：${request.gameDirectory}\n`
          : `${client!.displayName}\n目标目录：${client!.path}\n`,
      );

      const workerResult = await worker(
        {
          action: "run",
          request,
          automatic,
          arguments: argsFor(request),
          script: scriptFor(request),
          expectedKind: kind,
        },
        report,
        (child) => {
          this.processChild = child;
          if (this.cancellationRequested) void stopTree(child);
        },
        45 * 60_000,
      );

      stdout = workerResult.stdout;
      stderr = workerResult.stderr;
      exitCode = workerResult.exitCode;
      if (request.operation === "update") {
        poe2PriceNotice = workerResult.poe2PriceNotice;
      }
      tabletAffixes = tabletStatusForRequest(
        request,
        workerResult.tabletAffixes,
      );
      wholeTablets = wholeTabletStatusForRequest(
        request,
        workerResult.wholeTablets,
      );
    } catch (error) {
      stderr = error instanceof Error ? error.message : String(error);
      report("stderr", stderr + "\n");
    } finally {
      this.processChild = null;
    }

    const result: OperationResult = {
      runId,
      operation: request.operation,
      gameVersion: "poe2",
      gameDirectory: request.gameDirectory,
      exitCode,
      cancelled: this.cancellationRequested,
      skipped: automatic && exitCode === 2,
      poe2PriceNotice,
      tabletAffixes,
      wholeTablets,
      stdout,
      stderr,
      startedAt,
      durationMs: Date.now() - start,
      automatic,
    };

    try {
      const prev = this.store.getState();
      const nextHistory = [
        {
          ...result,
          stdout: stdout.slice(-16_000),
          stderr: stderr.slice(-16_000),
        },
        ...prev.history,
      ].slice(0, 50);
      const nextConfirmed =
        exitCode === 0 &&
        !this.cancellationRequested &&
        request.operation === "update"
          ? {
              request,
              installKind: kind,
              successAt: new Date().toISOString(),
            }
          : prev.confirmed;
      const nextSchedule =
        scheduleAfterUpdate(prev.autoUpdateSchedule, result, Date.now()) ??
        null;
      this.store.save({
        ...prev,
        history: nextHistory,
        confirmed: nextConfirmed,
        autoUpdateSchedule: nextSchedule,
      });
    } catch (error) {
      this.logger.write(`error [price-patch] save history failed: ${error}`);
      this.autoUpdatePausedReason =
        "保存运行记录失败，自动更新已暂停；请检查磁盘空间后重新开启自动更新。";
      report("stderr", "无法保存运行记录，请检查磁盘空间。\n");
    }

    this.active = null;
    this.schedule();
    this.broadcastSnapshot();
    report(
      "system",
      `${
        result.cancelled
          ? "已取消，请确认游戏文件完整性"
          : result.skipped
            ? "本轮已跳过"
            : exitCode === 0
              ? operationWarning(result) || "操作完成"
              : operationFailure(result) || `操作失败，退出码 ${exitCode}`
      }\n`,
    );
    return result;
  }

  async cancelOperation(runId: unknown): Promise<boolean> {
    if (!this.active || this.active.runId !== text(runId)) return false;
    this.cancellationRequested = true;
    return this.processChild ? stopTree(this.processChild) : true;
  }

  async openFolder(kind: unknown): Promise<void> {
    const target = choice(kind, ["logs", "output"]);
    const dir =
      target === "logs"
        ? this.store.logsDir
        : path.join(pricePatchDataRoot(), "output");
    await fs.mkdir(dir, { recursive: true });
    const err = await shell.openPath(dir);
    if (err) throw new Error(err);
  }

  async exportLog(content: unknown): Promise<boolean> {
    if (typeof content !== "string" || content.length > 500_000) {
      throw new Error("日志大小超限");
    }
    const result = await dialog.showSaveDialog({
      title: "导出物价补丁日志",
      defaultPath: `poe2-price-patch-${new Date().toISOString().slice(0, 10)}.txt`,
      filters: [{ name: "文本文件", extensions: ["txt"] }],
    });
    if (result.canceled || !result.filePath) return false;
    await fs.writeFile(result.filePath, content, "utf8");
    return true;
  }

  async cleanupFiles(kindInput: unknown, removeInput: unknown): Promise<CleanupResult> {
    const kind = choice(kindInput, ["cache", "logs"]);
    const remove = boolean(removeInput);
    if (
      this.active ||
      this.pendingQueries.size > 0 ||
      workers.size > 0 ||
      this.maintenanceRunning
    ) {
      throw new Error("后台任务进行中，请等待查询或补丁任务完成");
    }
    this.maintenanceRunning = true;
    try {
      return await cleanupOldFiles(
        app.getPath("userData"),
        this.store.logsDir,
        kind,
        this.store.activeLogPath,
        remove,
      );
    } finally {
      this.maintenanceRunning = false;
      this.schedule();
      this.broadcastSnapshot();
    }
  }

  private cancelSchedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.nextUpdate = null;
    this.scheduleGeneration++;
  }

  private saveAutoUpdateSchedule(plan: AutoUpdateSchedule): boolean {
    try {
      const prev = this.store.getState();
      this.store.save({ ...prev, autoUpdateSchedule: plan });
      return true;
    } catch (error) {
      this.logger.write(`error [price-patch] save schedule failed: ${error}`);
      this.autoUpdatePausedReason =
        "保存自动更新计划失败，自动更新已暂停；请检查磁盘空间后重新开启自动更新。";
      this.cancelSchedule();
      return false;
    }
  }

  private schedule(): void {
    const state = this.store.getState();
    if (
      this.quitting ||
      this.autoUpdatePausedReason ||
      !state.settings.autoUpdate ||
      state.confirmed?.request.operation !== "update" ||
      !currentAutoUpdateRequest(state.confirmed, state.settings) ||
      this.active
    ) {
      this.cancelSchedule();
      return;
    }

    const saved = state.autoUpdateSchedule;
    const plan = restoreAutoUpdateSchedule(
      saved,
      state.confirmed,
      state.history,
      Date.now(),
    )!;
    if (
      JSON.stringify(saved) !== JSON.stringify(plan) &&
      !this.saveAutoUpdateSchedule(plan)
    ) {
      return;
    }
    if (this.timer && this.nextUpdate === plan.nextAttemptAt) return;

    this.cancelSchedule();
    this.nextUpdate = plan.nextAttemptAt;
    const generation = this.scheduleGeneration;
    const delay = Math.min(
      60_000,
      Math.max(1000, Date.parse(this.nextUpdate) - Date.now()),
    );

    this.timer = setTimeout(async () => {
      if (generation !== this.scheduleGeneration || this.quitting) return;
      this.timer = undefined;
      this.nextUpdate = null;
      const current = this.store.getState();
      if (
        current.confirmed?.request.operation !== "update" ||
        !current.settings.autoUpdate
      ) {
        this.schedule();
        this.broadcastSnapshot();
        return;
      }
      if (Date.now() < Date.parse(plan.nextAttemptAt)) {
        this.schedule();
        return;
      }
      if (this.active || this.maintenanceRunning) {
        this.saveAutoUpdateSchedule({
          ...plan,
          nextAttemptAt: new Date(Date.now() + BUSY_RETRY).toISOString(),
          reason: "busy",
        });
        this.schedule();
        this.broadcastSnapshot();
        return;
      }
      try {
        await this.runOperation(current.confirmed.request, true);
      } catch (error) {
        this.logger.write(
          `error [price-patch] scheduled auto-update failed: ${String(error)}`,
        );
        this.saveAutoUpdateSchedule({
          ...plan,
          nextAttemptAt: new Date(Date.now() + 5 * 60_000).toISOString(),
          reason: "retry",
        });
        this.schedule();
        this.broadcastSnapshot();
      }
    }, delay);
    this.timer.unref();
  }
}
