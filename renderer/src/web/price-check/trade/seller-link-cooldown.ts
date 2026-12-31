// Albert 定制版：商家直達冷卻，防止連點觸發官方市集 IP 限流。
// 商家直達開啟的是帶 ?q= 的市集連結，網頁端會當作全新搜索執行，
// 不經過查價器自身的 RateLimiter 與快取，因此在這裡加全域冷卻。
const COOLDOWN_MS = 6000;

let lastOpenedAt = 0;
let lastKey = "";

/**
 * 嘗試開啟商家直達。冷卻內（或同商家同物品短時間重複）回傳需等待秒數。
 */
export function tryOpenSellerLink(key: string): { ok: boolean; waitSec: number } {
  const now = Date.now();
  const elapsed = now - lastOpenedAt;
  if (elapsed < COOLDOWN_MS) {
    return { ok: false, waitSec: Math.ceil((COOLDOWN_MS - elapsed) / 1000) };
  }
  lastOpenedAt = now;
  lastKey = key;
  return { ok: true, waitSec: 0 };
}

export function sellerLinkCooldownLeftSec(): number {
  const elapsed = Date.now() - lastOpenedAt;
  return elapsed >= COOLDOWN_MS
    ? 0
    : Math.ceil((COOLDOWN_MS - elapsed) / 1000);
}

export function lastSellerLinkKey(): string {
  return lastKey;
}
