import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const digest = (data: Buffer) =>
  crypto.createHash("sha256").update(data).digest("hex");

async function readOptional(file: string): Promise<Buffer | undefined> {
  try {
    return await fs.readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function readPackagedFile(
  source: string,
  relative: string,
): Promise<Buffer> {
  try {
    return await fs.readFile(path.join(source, relative));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new Error(
        `缺少内置物价补丁引擎文件（${relative}）。如为开发运行，请先在 main 目录执行 npm run prepare:price-patch-runtime；如为安装版，请检查是否被杀毒软件拦截并重新安装完整包。`,
      );
    }
    if (code === "EACCES" || code === "EPERM") {
      throw new Error(
        `无法读取内置物价补丁引擎文件（${relative}），可能被安全软件拦截或权限不足。请将安装目录加入白名单后重试。`,
      );
    }
    throw error;
  }
}

export async function stageRuntime(
  source: string,
  destination: string,
): Promise<string> {
  const destRoot = path.resolve(destination);
  const destPrefix =
    process.platform === "win32"
      ? (destRoot + path.sep).toLowerCase()
      : destRoot + path.sep;
  const manifest = JSON.parse(
    (await readPackagedFile(source, "manifest.json")).toString("utf8"),
  ) as {
    id: string;
    files: Record<string, string>;
  };

  await fs.mkdir(destRoot, { recursive: true });
  const marker = path.join(destRoot, ".ready");
  const sameVersion = (await readOptional(marker))?.toString() === manifest.id;

  for (const [relative, hash] of Object.entries(manifest.files)) {
    const to = path.resolve(destRoot, relative);
    const comparableTo = process.platform === "win32" ? to.toLowerCase() : to;
    if (!comparableTo.startsWith(destPrefix)) {
      throw new Error("内置物价补丁引擎清单路径无效");
    }
    const installed = await readOptional(to);
    if (installed && digest(installed) === hash) continue;

    const data = await readPackagedFile(source, relative);
    if (digest(data) !== hash) {
      throw new Error(
        `内置物价补丁引擎校验失败，请重新安装软件（${relative}）`,
      );
    }
    await fs.mkdir(path.dirname(to), { recursive: true });
    const temp = to + "." + crypto.randomUUID() + ".new";
    try {
      await fs.writeFile(temp, data, { flag: "wx" });
      if (digest(await fs.readFile(temp)) !== hash) {
        throw new Error(`引擎文件写入校验失败（${relative}）`);
      }
      await fs.rename(temp, to);
    } finally {
      await fs.rm(temp, { force: true }).catch(() => {});
    }
  }

  if (!sameVersion) {
    await fs.writeFile(marker, manifest.id);
  }
  return destRoot;
}
