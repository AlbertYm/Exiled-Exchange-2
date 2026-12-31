import { app } from "electron";
import fsSync from "node:fs";
import path from "node:path";
import { stageRuntime } from "./runtime-files";

let preparing: Promise<string> | undefined;

export function pricePatchDataRoot(): string {
  return path.join(app.getPath("userData"), "price-patch-engine");
}

export function resolveEngineSource(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "price-patch-engine");
  }
  return path.resolve(__dirname, "../.price-patch-runtime");
}

export function isEngineSourceAvailable(): boolean {
  if (process.platform !== "win32") return false;
  return fsSync.existsSync(path.join(resolveEngineSource(), "manifest.json"));
}

export function prepareRuntime(): Promise<string> {
  if (process.platform !== "win32") {
    return Promise.reject(new Error("物价补丁引擎仅支持 Windows 平台"));
  }
  preparing ??= stageRuntime(resolveEngineSource(), pricePatchDataRoot()).catch(
    (error) => {
      preparing = undefined;
      throw error;
    },
  );
  return preparing;
}
