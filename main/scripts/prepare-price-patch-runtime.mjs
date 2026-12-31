import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

if (process.platform !== "win32") {
  console.log("Skipping Windows POE2 price-patch runtime staging on non-Windows platform.");
  process.exit(0);
}

const mainRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.dirname(mainRoot);
const engineSource = path.join(repoRoot, "price-patch-engine");
const runtimeDir = path.resolve(mainRoot, ".price-patch-runtime");

const target = await fs.mkdtemp(path.join(mainRoot, ".price-patch-runtime-stage-"));
let moved = false;

try {
  await fs.mkdir(target, { recursive: true });
  await fs.copyFile(
    path.join(engineSource, "使用许可.md"),
    path.join(target, "使用许可.md"),
  );
  await fs.copyFile(
    path.join(engineSource, "第三方工具说明.md"),
    path.join(target, "第三方工具说明.md"),
  );

  const makeFilter = (baseDir) => (p) => {
    const rel = path.relative(baseDir, p);
    return (
      !/(?:^|[\\/])(?:__pycache__|downloads)(?:[\\/]|$)/.test(rel) &&
      !/\.(?:pyc|pdb)$/i.test(rel)
    );
  };

  const toolsSource = path.join(engineSource, "tools");
  await fs.cp(toolsSource, path.join(target, "tools"), {
    recursive: true,
    filter: makeFilter(toolsSource),
  });

  const installerSource = path.join(engineSource, "一键安装特殊补丁工具");
  await fs.cp(installerSource, path.join(target, "一键安装特殊补丁工具"), {
    recursive: true,
    filter: makeFilter(installerSource),
  });

  const runtimeBuild = spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      path.join(engineSource, "build/prepare_runtime.ps1"),
      "-Destination",
      path.join(target, "tools"),
    ],
    { windowsHide: true, stdio: "inherit" },
  );
  if (runtimeBuild.status !== 0) {
    throw new Error("Failed to prepare verified standalone runtimes (Python/.NET)");
  }

  for (const seed of ["国服还原包.zip", "国际服还原补丁.zip"]) {
    await fs.copyFile(
      path.join(engineSource, "restore-seeds", seed),
      path.join(target, seed),
    );
  }

  // Windows PowerShell 5.1 needs UTF-8 BOM for Chinese source literals.
  const workerContent = await fs.readFile(
    path.join(engineSource, "worker.ps1"),
    "utf8",
  );
  await fs.writeFile(
    path.join(target, "worker.ps1"),
    "\ufeff" + workerContent.replace(/^\ufeff/, ""),
    "utf8",
  );

  for (const required of [
    "tools/python/poe_python.exe",
    "tools/python/python313.zip",
    "tools/dotnet-runtime/dotnet.exe",
    "tools/BundleExtractor/BundleExtractor.exe",
    "一键安装特殊补丁工具/PatchBundle3.exe",
  ]) {
    await fs.access(path.join(target, required));
  }

  const files = {};
  async function walk(dir) {
    const entries = (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.name !== "manifest.json") {
        const rel = path.relative(target, full).split(path.sep).join("/");
        files[rel] = crypto
          .createHash("sha256")
          .update(await fs.readFile(full))
          .digest("hex");
      }
    }
  }
  await walk(target);

  const id = crypto.createHash("sha256").update(JSON.stringify(files)).digest("hex");
  await fs.writeFile(
    path.join(target, "manifest.json"),
    JSON.stringify({ id, files }, null, 2),
  );

  if (
    path.dirname(runtimeDir) !== mainRoot ||
    path.basename(runtimeDir) !== ".price-patch-runtime"
  ) {
    throw new Error("Unexpected generated runtime path");
  }
  const previous = await fs.lstat(runtimeDir).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (previous?.isSymbolicLink()) {
    throw new Error("Runtime output cannot be a symlink");
  }

  await fs.rm(runtimeDir, { recursive: true, force: true });
  await fs.rename(target, runtimeDir);
  moved = true;
  console.log(
    JSON.stringify({
      runtime: runtimeDir,
      fileCount: Object.keys(files).length,
      sha256: id,
    }),
  );
} finally {
  if (!moved) {
    await fs.rm(target, { recursive: true, force: true }).catch(() => {});
  }
}
