// Albert 定制版 v1.3：價格列通貨名繁體中文顯示。
// 交易站回傳的是英文 id（如 chaos / exalted / divine），原版直接渲染。
// 繁中介面時改用遊戲內正式譯名：優先查已載入的 cmn-Hant 物品資料
// （tradeTag -> name，見 assets/data 的 TRADE_TAG_TO_NAME），
// 查不到的保持原樣，不自行編譯名。其他語言一律保持原有顯示。
import { TRADE_TAG_TO_NAME } from "@/assets/data";
import { AppConfig } from "@/web/Config";

// pathofexile-trade.ts 的 CONVERT_CURRENCY 會把高階/完美通貨 id
// 改寫成 "G. chaos" / "P. exalted" 這類顯示字串，這裡還原回 tradeTag 再查名。
const CONVERTED_TO_TAG: Record<string, string> = {
  "G. transmute": "greater-orb-of-transmutation",
  "P. transmute": "perfect-orb-of-transmutation",
  "G. aug": "greater-orb-of-augmentation",
  "P. aug": "perfect-orb-of-augmentation",
  "G. chaos": "greater-chaos-orb",
  "P. chaos": "perfect-chaos-orb",
  "G. regal": "greater-regal-orb",
  "P. regal": "perfect-regal-orb",
  "G. exalted": "greater-exalted-orb",
  "P. exalted": "perfect-exalted-orb",
};

// 歸一化價格/參考價用的短名（對應原版 abbrev：ex / c / div）
const SHORT_NAME_HANT: Record<string, string> = {
  ex: "崇高",
  exalted: "崇高",
  c: "混沌",
  chaos: "混沌",
  div: "神聖",
  divine: "神聖",
};

function isHant(): boolean {
  return AppConfig().language === "cmn-Hant";
}

/**
 * 通貨全名：chaos -> 混沌石、divine -> 神聖石、exalted -> 崇高石、
 * regal -> 富豪石、vaal -> 瓦爾寶珠、mirror -> 卡蘭德的魔鏡 等
 * （皆取自 cmn-Hant/items.ndjson 的正式譯名）。
 * 非繁中介面或查不到映射時回傳 fallback（預設為 id 本身）。
 */
export function currencyDisplayName(id: string, fallback = id): string {
  if (!isHant()) return fallback;
  const tag = CONVERTED_TO_TAG[id] ?? id;
  return TRADE_TAG_TO_NAME.get(tag) ?? fallback;
}

/**
 * 通貨短名：ex -> 崇高、c -> 混沌、div -> 神聖。
 * 非繁中介面或不在表內時回傳原 abbrev。
 */
export function currencyAbbrevDisplayName(abbrev: string): string {
  if (!isHant()) return abbrev;
  return SHORT_NAME_HANT[abbrev] ?? abbrev;
}
