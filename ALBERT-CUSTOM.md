# Albert 定制版（基于 Exiled Exchange 2，MIT）

基线：上游 commit a025aeb（v1.0.104 期）。自动更新默认关闭（`--enable-updates` 才开启），防止被上游原版覆盖。

## 改动（9 个文件 + 本文件）

- `renderer/src/web/Config.ts`：默认语言 `cmn-Hant`（繁体中文，设置可改）。
- `renderer/src/web/background/Leagues.ts`：首次启动/已选联盟失效时优先选 `Conquerors of Wraeclast`，找不到退回上游逻辑；用户改过的选择不覆盖。
- `renderer/src/web/price-check/CheckedItem.vue`：打开查价即自动搜索（原版稀有装需手点 Search）；仍受设置 `smartInitialSearch`/`lockedInitialSearch` 控制。
- `renderer/src/web/price-check/trade/TradeListing.vue`：结果区加价格摘要（最便宜 10 条归一化价、剔除低于中位一半的异常低价后取中位；样本 <3 不显示）；人为延迟 900→200ms。
- `TradeBulk.vue` 900→200ms；`PricePrediction.vue`、`PriceTrend.vue` 800→200ms。
- `main/src/AppUpdater.ts`：默认停用上游自动更新检查/下载。
- `renderer/src/web/settings/about.vue`：标注 Albert 定制版与 MIT。

未改：快捷键默认（Ctrl+D / Ctrl+Alt+D / Shift+Space 等，均可在设置改）；默认词缀下限 = 实际值 -10%（`searchStatRange: 10`）；伪属性合并（总抗等）原版已有；默认挂单筛选 `securable`（即时买断），bulk 通货自动切 `online`。

## Windows 本机编译打包（Codex 执行）

前置：Node 24、Git。把本仓库目录拷到本机后：

```powershell
cd renderer
npm install        # 上游 lock 与 package.json 不同步，npm ci 会报缺 esbuild，用 npm install
npm run build      # vue-tsc + vite，产物 renderer\dist
cd ..\main
npm install
npm run build      # 产物 main\dist\main.js
npm run package    # electron-builder，产物 main\dist\ 下的 Setup/portable exe
```

产物在 `main\dist\`：`Exiled-Exchange-2-Setup-<版本>.exe`（安装版）与 portable exe。未签名，Windows SmartScreen 需点「仍要运行」。

## 首次运行检查

1. 游戏显示模式：无边框窗口（Windowed Fullscreen），独占全屏悬浮窗不显示。
2. 设置 → 语言应为繁体中文；联盟应为 Conquerors of Wraeclast；不对就手动改（改完不会被预设覆盖）。
3. 若之前装过原版 EE2，旧配置在 `%APPDATA%\exiled-exchange-2\apt-data\config.json`，会沿用旧语言/联盟；想吃预设就先备份再删该文件。
4. 关于页应显示「Albert 定制版」且不自动下载更新。

## 游戏内验收

- 稀有装：悬停 Ctrl+D → 应自动出结果（不用点 Search），顶部有「參考價 ≈」摘要；勾/取消词缀后点 Search 结果随之变。
- 通货（如崇高石）：Ctrl+D → bulk 报价快速出现，不再等近 1 秒人为延迟。
- 传奇：Ctrl+D → 自动搜索，摘要价与列表中位大致一致；故意看一条异常低价挂单，摘要不应被它拉低。
- Ctrl+Alt+D 窗口常驻、Shift+Space 覆盖层、F5 回藏身处均正常。

## v1.1（2026-12-29）

- Ctrl + D 改為固定（常駐）查價窗，方便慢慢篩選；速查版改為 Alt + D。
- 已有舊設定會自動遷移（僅當快捷鍵仍為上游預設時對調，自訂過的不動）。
- 驗收：懸停物品按 Ctrl + D，窗口應常駐不消失，可慢慢勾詞綴；Alt + D 為速查，鼠標移開即關。

## v1.2（2026-12-29）PoE 金黑風主題

- 界面換皮，不改功能：深黑底（#14100b）、炭棕面板、米白正文（#f3ead8）、古銅暗金強調色；標題欄金字加暗金底邊、窗口暗金描邊、價格列表斑馬紋暖棕、參考價區金框金字（Fontin 數字）。
- 稀有度色（普通/魔法/稀有/傳奇）與元素色保持原樣。
- 實現方式主要是 `renderer/tailwind.config.js` 色板重映射，日後合併上游衝突小。
- 驗收：查價窗應為黑底金邊、米白字；設定頁同樣換皮；詞綴滑桿為古銅色；參考價數字為金色。
- 預覽圖：`theme-preview.png`（與補丁同目錄，按真實色板繪製的模擬查價窗）。

## v1.3（2026-12-29）價格通貨名繁體中文

- 繁中介面下，價格列、歸一化價格、參考價摘要的通貨名改繁體中文：如 `14 混沌石（283 崇高）`、`515 崇高石`、`參考價 ≈ 1.00 神聖石（359 崇高）`。其他語言保持原有英文顯示。
- 譯名取自遊戲資料 `cmn-Hant/items.ndjson`（tradeTag → 正式譯名，共 615 個標籤，含高階/完美通貨如「高階混沌石」）；映射不到的保持原樣。實現：新增 `renderer/src/web/price-check/trade/currency-name.ts`，`assets/data` 新增 `TRADE_TAG_TO_NAME` 映射。
- TRADE 按鈕接上既有 i18n 鍵 `trade_result.trade`，繁中顯示「交易」（原版預設字串查不到鍵、永遠英文）。
- 已知未改：篩選器上的 INSTANT / Online / Offline 在 app_i18n.json 無現成譯文鍵，仍顯示英文，待後續補鍵。
- 驗收：查任意物品，價格列應為中文通貨名、參考價為「神聖石/崇高/混沌」；切英文介面應恢復 chaos/exalted/div 原樣。

## 自动流水线（2026-12-29 起）

- 仓库：AlbertYm/Exiled-Exchange-2（fork 自 Kvan7/Exiled-Exchange-2，MIT，保留原作者声明）
- 定制分支：`albert-custom`（默认分支）；`master` 保持与上游一致
- `.github/workflows/albert-pipeline.yml`：每天北京时间 04:00 同步上游 master 并合并到
  albert-custom；有新内容或手动触发或推送 albert-custom 时，在 Windows 云端打包并发布到
  本仓库 Releases。合并冲突时流水线失败、不发布，等待人工处理。
- 版本号：CI 注入 `<上游版本>-albert.<流水线运行号>`，不改仓库里的 package.json，
  减少合并冲突面。
- 本地查价器自动更新指向本仓库 Releases（安装版）；便携版不自动下载，需手动下载新版。
  `--no-updates` 启动参数可停用更新检查。
- 首次使用需手动安装一次 Releases 里的安装版，之后自动更新接管。

## v1.4（2026-12-30）合併上游 v1.0.105

- 上游 v1.0.105（2026-12-30 發布）重點：Bulk Exchange API 棄用（需登入、預設關閉自動搜尋，要用需在查價設定啟用內建瀏覽器登入）、修 Mageblood 重複篩選、poe.ninja 參考價位置、高階/完美掛單歸一化價格、插槽效果、泰文詞綴解析，並更新遊戲資料。定制版全部改動保留（繁中預設、提速 200ms、參考價、Ctrl + D 固定窗、金黑主題、通貨名繁中、商家列、自動更新指向 Albert fork）。
- 合併衝突 2 處已解：`Config.ts` 上游占用 configVersion 38 做 bulkApi 遷移，本地快捷鍵遷移改為 39（舊定制版 config 已是本地 38，會在 39 遷移補 bulkApi 預設、不覆蓋使用者已改值）；`PriceTrend.vue` 上游延遲 800→250ms，定制版保留 200ms。
- 累計補丁：`ee2-albert-custom-v1.4.patch`（基於上游 v1.0.105，18 檔；含 v1.3 後的商家列與 fork 自動更新改動）。本地倉庫分支 `albert-merge-v1.0.105`（merge commit cb4db1ae），未 push。
- 驗證（Linux 雲機）：renderer `npm install` 後 `npm run build`（vue-tsc + vite）通過；補丁在乾淨 v1.0.105 worktree 上 `git apply --check` 通過。未在 Windows/遊戲內實測。
- 注意：fork 的每日自動同步流水線合併上游時，`Config.ts` 預期同樣衝突（38 版號），需按本版解法處理（本地遷移 39）後流水線才會發布新版。
- 驗收：通貨查價預設不再自動 bulk 搜尋（上游棄用 bulk API 的新行為，會顯示提示/交易連結）；裝備查價、參考價、Ctrl + D 固定窗、繁中通貨名應與之前一致。

## v1.5（2026-12-31）整合 POE2 物價補丁（源自 weixiao030/poe2_price v1.2.3）

- 將 POE2 物價補丁功能完整整合進 Exiled Exchange 2 單一安裝包與進程，界面沿用 PoE 金黑風主題，並將新增程式碼盡量隔離於獨立目錄以降低後續同步上游 Kvan7 的合併衝突：
  - `price-patch-engine/`：POE2 補丁引擎腳本、原生解包/寫入工具（`BundleExtractor` / `GGPKExtractor` / `PatchBundle3` / `PatchBundledGGPK3`）與國服/國際服還原種子。
  - `main/scripts/prepare-price-patch-runtime.mjs`：建置與 CI 階段自動下載並校驗 SHA-256 的免安裝 Python 3.13.17 與 .NET 8.0.34 執行環境，產生 `manifest.json` 並透過 `electron-builder.yml`（`win.extraResources`）打進安裝包。
  - `main/src/price-patch/` + `ipc/price-patch.ts`：完整保留 POE2 國際服/國服客戶端自動識別與手動選擇、價格賽季獲取、更新範圍（通貨/傳奇/碑牌/碑牌詞綴/島嶼傳言提示）、5 檔動態價簽自訂配色、一鍵更新與還原、每小時自動更新排程（遊戲執行中每 2 分鐘避讓重查）、最近 50 筆執行紀錄、實時串流日誌、日誌匯出與 7 天舊檔清理。
  - `renderer/src/web/price-patch/`：整合於 EE2 設定頁的「物價補丁」分頁；未開遊戲時可從系統托盤右鍵「物价补丁（在浏览器打开）」直達 `http://localhost:<port>/#price-patch`，並支援托盤即時狀態顯示與一鍵觸發自動更新。
- 軟體自動更新統一由 `AlbertYm/Exiled-Exchange-2` Releases 負責（`.github/workflows/albert-pipeline.yml` 已升級為**雙上游全自動同步流水線**，每天北京時間 04:00 自動同步 `Kvan7/Exiled-Exchange-2` 與 `weixiao030/poe2_price` 的 POE2 引擎，並做腳本參數契約自檢；遇到合併衝突或建置失敗時自動開啟 GitHub Issue 告警，恢復後自動關閉）。
- 手動同步腳本：`main/scripts/sync-price-patch-engine.mjs`（上游來源記錄在 `price-patch-engine/.upstream-sync.json`）。
- Windows 本機完整建置順序：
  ```powershell
  cd renderer
  npm install
  npm run build
  cd ..\main
  npm install
  npm run build
  npm run package    # 會先執行 prepare:price-patch-runtime，再以 electron-builder 打包
  ```
