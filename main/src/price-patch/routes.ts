import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { PricePatchManager } from "./PricePatchManager";

const MAX_BODY_BYTES = 1024 * 1024;

function isAllowedOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        req.destroy();
        reject(new Error("请求体大小超出限制"));
        return;
      }
      chunks.push(chunk);
    });
    req.once("end", () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        const text = Buffer.concat(chunks, size).toString("utf8");
        resolve(JSON.parse(text) as Record<string, unknown>);
      } catch {
        reject(new Error("无效的 JSON 请求体"));
      }
    });
    req.once("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(payload));
}

export function addPricePatchRoutes(
  server: Server,
  manager: PricePatchManager,
): void {
  server.addListener("request", async (req, res) => {
    const urlPath = req.url?.split("?")[0];
    if (!urlPath?.startsWith("/api/price-patch/")) return;

    if (!isAllowedOrigin(req)) {
      sendJson(res, 403, { error: "拒绝跨站请求" });
      return;
    }

    if (req.method === "POST" && req.headers["x-ee2-client"] !== "1") {
      sendJson(res, 403, { error: "缺少合法客户端请求头" });
      return;
    }

    const endpoint = urlPath.slice("/api/price-patch/".length);
    try {
      if (req.method === "GET" && endpoint === "snapshot") {
        sendJson(res, 200, manager.getSnapshot());
        return;
      }

      if (req.method !== "POST") {
        sendJson(res, 405, { error: "不支持的请求方法" });
        return;
      }

      const body = await readJsonBody(req);
      switch (endpoint) {
        case "settings":
          sendJson(res, 200, manager.saveSettings(body));
          return;
        case "pick-directory":
          sendJson(res, 200, { path: await manager.pickGameDirectory() });
          return;
        case "pick-file":
          sendJson(res, 200, { path: await manager.pickGameFile() });
          return;
        case "discover":
          sendJson(res, 200, { clients: await manager.discoverGames() });
          return;
        case "inspect":
          sendJson(res, 200, await manager.inspectGame(body.directory));
          return;
        case "leagues":
          sendJson(res, 200, {
            leagues: await manager.getLeagues(body.china, body.forceRefresh ?? true),
          });
          return;
        case "run":
          sendJson(res, 200, await manager.runOperation(body));
          return;
        case "cancel":
          sendJson(res, 200, {
            cancelled: await manager.cancelOperation(body.runId),
          });
          return;
        case "open-folder":
          await manager.openFolder(body.kind);
          sendJson(res, 200, { ok: true });
          return;
        case "export-log":
          sendJson(res, 200, {
            exported: await manager.exportLog(body.content),
          });
          return;
        case "cleanup":
          sendJson(
            res,
            200,
            await manager.cleanupFiles(body.kind, Boolean(body.remove)),
          );
          return;
        default:
          sendJson(res, 404, { error: "未知接口" });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      sendJson(res, 400, { error: message });
    }
  });
}
