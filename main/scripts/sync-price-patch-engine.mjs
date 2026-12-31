import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const mainRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.dirname(mainRoot);
const engineDir = path.join(repoRoot, "price-patch-engine");

const EXCLUDED_TOOL_ENTRIES = new Set([
  "build_poe1_price_patch.py",
  "localize_poe1.ps1",
  "poe1_patch_common.ps1",
  "restore_poe1_price_patch.ps1",
  "update_poe1_price_patch.ps1",
  "audit_price_sources.py",
  "data_source_contract_baseline.json",
  "price_patch_gui.ps1",
  "auto_update_worker.ps1",
]);

function parseArgs(argv) {
  const args = {
    source: "",
    commit: "",
    repo: "weixiao030/poe2_price",
    branch: "main",
    writeMeta: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--source") args.source = argv[++i] ?? "";
    else if (token === "--commit") args.commit = argv[++i] ?? "";
    else if (token === "--repo") args.repo = argv[++i] ?? args.repo;
    else if (token === "--branch") args.branch = argv[++i] ?? args.branch;
    else if (token === "--write-meta") args.writeMeta = true;
    else throw new Error(`Unknown argument: ${token}`);
  }
  if (!args.source) {
    throw new Error("Missing required --source <poe2_price-checkout-dir>");
  }
  return args;
}

function makeCopyFilter(baseDir) {
  return (srcPath) => {
    const rel = path.relative(baseDir, srcPath);
    if (!rel) return true;
    const first = rel.split(/[\\/]/)[0];
    if (EXCLUDED_TOOL_ENTRIES.has(first)) return false;
    if (/(?:^|[\\/])(?:__pycache__|downloads)(?:[\\/]|$)/.test(rel)) return false;
    if (/\.(?:pyc|pdb)$/i.test(rel)) return false;
    return true;
  };
}

function patchPrepareRuntimeScript(content) {
  const match = /\$PythonName\s*=\s*'python-([0-9.]+)-embed-amd64\.zip'/.exec(
    content,
  );
  if (!match) {
    throw new Error(
      "Contract violation: build/prepare_runtime.ps1 no longer declares $PythonName",
    );
  }
  const pyVersion = match[1];
  const officialUrl = `"https://www.python.org/ftp/python/${pyVersion}/$PythonName"`;
  if (content.includes("www.python.org/ftp/python/")) {
    return content;
  }
  const lineEnding = content.includes("\r\n") ? "\r\n" : "\n";
  const replaced = content.replace(
    /(Install-Archive\s+\$PythonName\s+'[0-9a-fA-F]+'\s+@\(\r?\n)/,
    `$1    ${officialUrl},${lineEnding}`,
  );
  if (replaced === content) {
    throw new Error(
      "Contract violation: unable to inject python.org fallback mirror into build/prepare_runtime.ps1",
    );
  }
  return replaced;
}

async function verifyEngineContract() {
  const requiredFiles = [
    "worker.ps1",
    "build/prepare_runtime.ps1",
    "restore-seeds/国服还原包.zip",
    "restore-seeds/国际服还原补丁.zip",
    "tools/poe2_patch_common.ps1",
    "tools/poe_patch_profiles.ps1",
    "tools/poe_patch_leagues.ps1",
    "tools/update_price_patch.ps1",
    "tools/restore_price_patch.ps1",
    "tools/BundleExtractor/BundleExtractor.exe",
    "一键安装特殊补丁工具/PatchBundle3.exe",
  ];
  for (const rel of requiredFiles) {
    await fs.access(path.join(engineDir, rel));
  }

  const symbolChecks = [
    {
      file: "tools/poe2_patch_common.ps1",
      patterns: [
        "function ConvertTo-Poe2LongPath",
        "function Enter-Poe2GameDirectoryMutex",
        "function Test-PoePatchProcessForRoot",
        "function Test-PoePatchProcessExited",
      ],
    },
    {
      file: "tools/poe_patch_profiles.ps1",
      patterns: [
        "function Get-PoePatchGameDirectoryCandidates",
        "function Resolve-PoePatchManualSelection",
      ],
    },
    {
      file: "tools/poe_patch_leagues.ps1",
      patterns: ["function Get-PoePatchLeagueOptions"],
    },
    {
      file: "tools/update_price_patch.ps1",
      patterns: [
        "$Poe2Dir",
        "$PatchScope",
        "$League",
        "$PoeCurrencySeason",
        "$LeagueIsCurrent",
        "$PriceColors",
        "$PricePalette",
        "$LeagueMode",
        "$PoeNinjaLeague",
        "$IslandRumourHints",
        "$TabletPrices",
        "$TabletAffixPrices",
        "$TabletAffixColors",
      ],
    },
    {
      file: "tools/restore_price_patch.ps1",
      patterns: ["$Poe2Dir"],
    },
  ];

  for (const check of symbolChecks) {
    const body = await fs.readFile(path.join(engineDir, check.file), "utf8");
    for (const token of check.patterns) {
      if (!body.includes(token)) {
        throw new Error(
          `Contract violation: ${check.file} is missing expected symbol/parameter '${token}'`,
        );
      }
    }
  }
}

async function replaceDir(src, dst, filter) {
  await fs.rm(dst, { recursive: true, force: true });
  await fs.mkdir(path.dirname(dst), { recursive: true });
  await fs.cp(src, dst, { recursive: true, filter });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sourceRoot = path.resolve(args.source);

  const commit =
    args.commit ||
    execFileSync("git", ["-C", sourceRoot, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();

  let upstreamVersion = "";
  try {
    const pkg = JSON.parse(
      await fs.readFile(path.join(sourceRoot, "desktop/package.json"), "utf8"),
    );
    if (typeof pkg.version === "string") upstreamVersion = pkg.version;
  } catch {
    // optional
  }

  await fs.mkdir(path.join(engineDir, "build"), { recursive: true });
  await fs.mkdir(path.join(engineDir, "restore-seeds"), { recursive: true });

  const prepareSrc = await fs.readFile(
    path.join(sourceRoot, "build/prepare_runtime.ps1"),
    "utf8",
  );
  await fs.writeFile(
    path.join(engineDir, "build/prepare_runtime.ps1"),
    patchPrepareRuntimeScript(prepareSrc),
    "utf8",
  );

  await fs.copyFile(
    path.join(sourceRoot, "使用许可.md"),
    path.join(engineDir, "使用许可.md"),
  );
  await fs.copyFile(
    path.join(sourceRoot, "docs/第三方工具说明.md"),
    path.join(engineDir, "第三方工具说明.md"),
  );

  for (const seed of ["国服还原包.zip", "国际服还原补丁.zip"]) {
    await fs.copyFile(
      path.join(sourceRoot, "restore-seeds", seed),
      path.join(engineDir, "restore-seeds", seed),
    );
  }

  const toolsSrc = path.join(sourceRoot, "物价补丁/tools");
  await replaceDir(
    toolsSrc,
    path.join(engineDir, "tools"),
    makeCopyFilter(toolsSrc),
  );

  const installerSrc = path.join(sourceRoot, "物价补丁/一键安装特殊补丁工具");
  await replaceDir(
    installerSrc,
    path.join(engineDir, "一键安装特殊补丁工具"),
    makeCopyFilter(installerSrc),
  );

  await verifyEngineContract();

  if (args.writeMeta) {
    const meta = {
      repo: args.repo,
      branch: args.branch,
      commit,
      version: upstreamVersion || undefined,
      syncedAt: new Date().toISOString(),
    };
    await fs.writeFile(
      path.join(engineDir, ".upstream-sync.json"),
      JSON.stringify(meta, null, 2) + "\n",
      "utf8",
    );
  }

  console.log(
    JSON.stringify({
      ok: true,
      repo: args.repo,
      commit,
      shortCommit: commit.slice(0, 7),
      version: upstreamVersion,
      metaWritten: args.writeMeta,
    }),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
