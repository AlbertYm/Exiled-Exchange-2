import { app } from "electron";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type {
  OperationResult,
  PricePatchSettings,
} from "../../../ipc/price-patch";
import {
  DEFAULT_PRICE_PATCH_SETTINGS,
  migrateSettings,
} from "./policy";
import {
  restoreAutoUpdateSchedule,
  restoreConfirmedUpdate,
  type AutoUpdateSchedule,
  type ConfirmedUpdate,
} from "./auto-update";

export interface PersistedPricePatchState {
  settings: PricePatchSettings;
  history: OperationResult[];
  confirmed: ConfirmedUpdate | null;
  autoUpdateSchedule: AutoUpdateSchedule | null;
}

const MAX_LOG_BYTES = 2 * 1024 * 1024;

export class PricePatchStore {
  private readonly filePath: string;
  readonly logsDir: string;
  readonly activeLogPath: string;
  private state: PersistedPricePatchState;

  constructor() {
    const aptData = path.join(app.getPath("userData"), "apt-data");
    this.filePath = path.join(aptData, "price-patch.json");
    this.logsDir = path.join(aptData, "price-patch-logs");
    this.activeLogPath = path.join(this.logsDir, "price-patch.log");
    this.state = this.loadSync();
  }

  private loadSync(): PersistedPricePatchState {
    try {
      const raw = fsSync.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedPricePatchState>;
      const confirmed = restoreConfirmedUpdate(parsed.confirmed);
      const history = Array.isArray(parsed.history)
        ? parsed.history
            .filter(
              (item) =>
                item &&
                typeof item.runId === "string" &&
                typeof item.gameDirectory === "string",
            )
            .slice(0, 50)
        : [];
      return {
        settings: migrateSettings(parsed.settings),
        history,
        confirmed,
        autoUpdateSchedule: restoreAutoUpdateSchedule(
          parsed.autoUpdateSchedule,
          confirmed,
          history,
          Date.now(),
        ),
      };
    } catch {
      return {
        settings: { ...DEFAULT_PRICE_PATCH_SETTINGS, pricePalette: {} },
        history: [],
        confirmed: null,
        autoUpdateSchedule: null,
      };
    }
  }

  getState(): PersistedPricePatchState {
    return this.state;
  }

  save(next: PersistedPricePatchState): void {
    const dir = path.dirname(this.filePath);
    fsSync.mkdirSync(dir, { recursive: true });
    const temp = `${this.filePath}.${crypto.randomUUID()}.tmp`;
    fsSync.writeFileSync(temp, JSON.stringify(next, null, 2), "utf8");
    try {
      fsSync.renameSync(temp, this.filePath);
    } catch (error) {
      fsSync.rmSync(temp, { force: true });
      throw error;
    }
    this.state = next;
  }

  appendLog(line: string): void {
    void this.appendLogAsync(line);
  }

  private async appendLogAsync(line: string): Promise<void> {
    try {
      await fs.mkdir(this.logsDir, { recursive: true });
      const stat = await fs.stat(this.activeLogPath).catch(() => null);
      if (stat && stat.size >= MAX_LOG_BYTES) {
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        const rotated = path.join(this.logsDir, `price-patch-${stamp}.old.log`);
        await fs.rename(this.activeLogPath, rotated).catch(() => {});
      }
      await fs.appendFile(
        this.activeLogPath,
        `[${new Date().toISOString()}] ${line}\n`,
        "utf8",
      );
    } catch {
      // Never crash app due to log write failures.
    }
  }
}
