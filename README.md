# LifeCycle｜生活週期管理

V0.1.0：行動優先 PWA、單機週期任務、歷史紀錄與 Web Push 驗證。尚未串接 Google 帳戶、Sheets 或定時排程；不會自動每日推播。

## 啟動
Node.js 20 以上：`npm install`、`npm test`、`npm start`。預設 port 8080，Render 會使用 PORT。PWA 需要 HTTPS（localhost 開發例外）。

## Render 免費測試
以 repo 根目錄建立 Node Web Service，build: `npm install && npm test`，start: `npm start`，health: `/healthz`。V0.1 先同網域運行 UI 與 API，不須先啟用 GitHub Pages。後續可分離前端。
使用 `npx web-push generate-vapid-keys --json` 產生 VAPID 金鑰；在 Render Environment 設定 .env.example 中的變數，不要提交私鑰或通行碼。通行碼至少 24 字元，只有遠端測試需要。切勿頻繁更換 VAPID key，否則需要重新訂閱。

## iPhone 驗證
1. 用 iOS 16.4 或更新版的 Safari 開啟 HTTPS 網址，分享 → 加入主畫面。
2. 從桌面圖示進入，設定 → 允許通知／訂閱推播。
3. 本機通知測試，確認通知權限。
4. 填入測試通行碼，發送遠端測試通知，查看鎖定畫面／通知中心。伺服器接受並不保證使用者已收到。
5. 如需背景驗證，點擊遠端測試後立刻離開 App；重新點通知應回到 LifeCycle。

遠端測試只對當前裝置提供的訂閱送出固定內容，不在伺服器儲存訂閱。它受通行碼、速率限制與推播主機限制保護。此版本不是正式的個人帳戶或多使用者部署。

## 後續
V0.2：任務功能完善（延後、個別提醒、匯出）；V0.3：Google 登入及 Sheets 同步；V0.4：每日自動排程、重送及去重；V1.0：實機長期驗證。

## V0.2 — 雲端同步與免費自動提醒

原有 Render 網址、PWA manifest ID 及 VAPID 金鑰均保留，避免重新安裝及遺失本機資料。此階段前端和 API 繼續同網域；PWA 支援離線快取，不先搬至 GitHub Pages，因為不同網域無法共用原本的 LocalStorage 和 PushSubscription。

### 一次性資料庫設定（必要）
1. 在 Google Cloud Console 新建或使用專案，啟用 Google Sheets API。建立專用 Service Account，下載 JSON 金鑰（請勿傳入對話或提交 GitHub）。
2. 在 Google Drive 建立空白私人 Google Sheets，命名 LifeCycle_DB；用「共用」將服務帳戶的 client_email 新增為編輯者。不需要公開分享。
3. 從試算表網址複製 /d/ 與 /edit 間的 ID。
4. Render 的 lifecycle-pwa → Environment 新增 GOOGLE_SHEET_ID（試算表 ID）和 GOOGLE_SERVICE_ACCOUNT_JSON（完整 JSON）。保留 V0.1 的所有其他環境變數；重新部署後 /healthz 應顯示 cloudConfigured: true。這只代表設定存在，實際授權在連接雲端時驗證。
5. 從 iPhone 的既有 App 開啟一次、重新整理或關閉重開以更新 V0.2。設定 → 雲端同步 → 輸入原 TEST_ACCESS_TOKEN → 連接雲端；若本機有資料但雲端尚空白，確認後選擇「使用本機資料更新雲端」。同步成功後點「啟用每日 07:00 提醒（本裝置）」。
6. 後續本機編輯會自動同步；發生版本衝突時不覆寫，請自行選擇上傳/下載。登出不等於停用推播，請先停用每日通知。如需移除整個推播訂閱可點取消推播訂閱。

系統會在你的私人試算表自動建立 LifeCycleState 工作表，資料按 type/id/label/data_json 分列儲存。既有其他工作表不會被修改。不要手動改動 LifeCycleState 的程式資料；App 資料版本會防止不同裝置互相覆寫。此版是單人模式，沿用高強度個人通行碼，非 Google OAuth 多使用者登入。

### GitHub Actions
reminders.yml 的時間為 UTC 22:50、23:15，即台灣翌日 06:50、07:15。主排程喚醒 Render、如果尚未 07:00 則等待；備援排程補發。伺服器自行檢查 07:00–11:59 的發送時段、是否到期、逐裝置同日已接受的通知，無到期事項不發送。推播接受不等於手機必然收到。推播明確拒絕可在備援重試，逾時或程序中斷等未知結果不自動重試以免重複；到期事項隔日仍會提醒。

使用 GitHub OIDC 驗證特定 repo、main、workflow 及 event，無需把 VAPID 或服務帳戶私鑰放進 GitHub。可在 Actions 內手動 Run workflow（dry_run=true），僅檢查不發送；若 Google Sheets 尚未配置，排程會安全略過。GitHub 公開 repo 60 天沒有活動可能停用排程，須定期查看 Actions；免費排程會延遲或略過，無法保證準時。

此版本尚未含原生鬧鐘、個別提醒時間、延後任務及 Google OAuth 登入。

## V0.3 Google 帳號登入

目前的部署預設維持 V0.2 個人通行碼模式，直到管理者明確設定
`GOOGLE_LOGIN_ENABLED=true`。先建立 Google Auth Platform 的 Web application
OAuth client，授權重新導向 URI 必須是
`https://lifecycle-pwa.onrender.com/auth/google/callback`。
若 Google 同意畫面仍在測試模式，請加入實際使用者為測試使用者。
在 Render Environment 一次設定以下變數並部署：

- `GOOGLE_OAUTH_CLIENT_ID`：OAuth Client ID
- `GOOGLE_OAUTH_CLIENT_SECRET`：OAuth Client Secret（秘密，不可提交 GitHub）
- `GOOGLE_ALLOWED_EMAILS`：允許帳號，以逗號分隔
- `GOOGLE_LOGIN_ENABLED=true`：完成以上設定才啟用

登入只請求 openid/email；服務帳戶仍單獨存取既有 Sheets。啟用後舊通行碼不再能登入、
讀寫雲端或測試遠端通知，舊雲端 cookie 亦失效。登入使用 OAuth authorization code、
state、PKCE、Google UserInfo 的 verified email、簽章 HttpOnly Secure cookie；Google
access token 不儲存。登出會清除本機登入 cookie，不刪除任務或停止已登記的每日提醒。
保留原本的 TEST_ACCESS_TOKEN 及 VAPID / Sheets 設定，避免影響既有排程。
目前需連線驗證登入才能開啟介面。Google 登入在 iPhone 主畫面 PWA 的實際跳轉流程需要真機驗收。

## V0.4 多使用者與邀請制

設定 Render `GOOGLE_ADMIN_EMAIL` 為唯一管理者 Google 帳號，並設定
`MULTI_USER_ENABLED=true`（原本 `GOOGLE_LOGIN_ENABLED=true` 及 OAuth、VAPID、Sheets 設定保留）。
啟用後 V0.3 session 失效，請重新使用 Google 登入。原本的 `LifeCycleState`
直接成為管理者專屬資料表，不搬移、不清空；首次登入或排程自動建立 `LifeCycleUsers`
帳號清單。管理者透過 App 管理頁新增 Email，其他人只能使用受邀帳號；
第一次登入綁定 Google 固定 sub，首次雲端讀取建立獨立 LC_ 帳號頁籤。
禁止管理者在 App 內讀寫別人的任務或停用自己。停用帳號即拒絕後端 API 並跳過推播，
資料保留，重新啟用可恢復使用。每個帳號的本機資料、版本及備份分隔；
同瀏覽器切換時後端要求帳號 ID 配合已驗證 session，避免舊頁面覆寫另一帳號。
首次管理者登入時只在新命名空間不存在時複製原先本機資料及同步資訊。
登出會停止本裝置每日推播（其他裝置及任務不受影響）；切換帳號後請重新登記。
若同一 push endpoint 已綁定 另一帳號，須先解除舊綁定或重新訂閱，拒絕重複登記。
目前限小型家庭版 20 個帳號（包含管理者及停用帳號）；排程逐帳號計算、去重及傳送，不在
GitHub Actions 日誌輸出任務內容或 Email。試算表仍由擁有者持有，不能分享給一般使用者；
擁有者可看到資料，帳號隔離由後端實作。不要直接編輯程式頁籤。
OAuth consent screen 若為測試模式，可能仍需要在 Google Cloud 新增測試使用者。
此版應用程式層級隔離不等於共用手機上的加密儲存；請勿將已解鎖的裝置交給他人。

## V0.5 iPhone 鎖定畫面整合（試用）

維持原本 PWA、Google 登入、試算表同步及 07:00 推播。新增「設定 → iPhone 鎖定畫面（試用）」。
已登入且啟用的多使用者帳號可發行/撤銷自己的捷徑專用 Bearer 金鑰。金鑰有效 180 天，一個帳號只保留一把（重新產生即撤銷舊金鑰），可在 App 撤銷。登出不會撤銷此獨立授權。請勿分享金鑰或含金鑰的捷徑；不要把金鑰放在 URL 中。
金鑰經 HMAC 驗證，試算表只記錄雜湊與有效期，在既有個人頁籤增加一筆 shortcut 資料，不新增頁籤。停用帳號立即禁止讀取；重新啟用帳號時原授權若未撤銷且未過期可恢復。金鑰不具備修改能力、Google API 權限、管理權限或完整歷史紀錄讀取權限。

捷徑使用 GET `https://lifecycle-pwa.onrender.com/api/shortcut/today`，標頭 Authorization: Bearer [個人金鑰]。回傳 JSON 的 ok、date（台灣日期）、title（第一筆最早到期的任務摘要）、notes（所有待辦的文字清單）、dueCount、overdueCount；未授權時拒絕。只有成功時才更新專用 LifeCycle 提醒事項列表內的一筆摘要（標題、備註、今天截止），不得刪除其他列表事項或將原生的完成狀態回寫雲端。沒有待辦時顯示「LifeCycle｜今日無待辦」。詳細的手動捷徑設定流程在 App 設定頁。
建議每日 07:05 自動化，或另加關閉鬧鐘時執行。原生提醒事項小工具可能依 iOS 版本只能顯示 Today 或少量文字，刷新時間未保證；需實際 iPhone 測試。此版不會自動在 iPhone 安裝捷徑，也不提供原生 WidgetKit 擴充。

## V0.5.1 共用捷徑安裝流程（試用）
共用捷徑模板位於 `shortcuts/LifeCycle.unsigned.plist`（不含個人資料或金鑰）。Cherri 原始碼及補齊 Reminders 參數的 Python 腳本附於同一資料夾。標準 macOS GitHub Actions 嘗試使用 Apple 官方 Shortcuts CLI 簽署，成功才發布通用安裝檔；若簽署失敗，須由具備 Apple 簽署能力的 Mac 執行，或用現有 iPhone 建立並分享捷徑。安裝按鈕僅在確認正式 release asset 可用時顯示。此模板尚未實機測試。
首次用戶先建立專用空白「LifeCycle」提醒事項列表，匯入時貼上自己 App 的金鑰；捷徑只尋找該列表中標題以 LifeCycle｜ 開頭且尚未完成的項目，沒有則新增摘要，找到一筆則更新，找到多筆安全停止。只有 API 回傳 status=ready 才更新；不刪除項目，也不將完成狀態寫回 LifeCycle。之後在手機上手動設定每日自動化及鎖屏小工具。分享前請勿填入個人金鑰。

## V0.5.2 亮色介面
預設使用清爽亮色，不隨裝置深色模式切換；保留個人資料、提醒及安裝識別。首頁待辦狀態採獨立色彩標籤，底部選單改善小螢幕排列。設定將雲端同步及鎖屏整合優先排列。

### 待完成：共用 iPhone 捷徑 Apple 簽署
V0.5.1 的 macOS GitHub Actions 因未登入 iCloud 而無法簽署，尚未發布安裝檔。下一步是在已登入 iCloud 的 Mac 使用終端機執行：
```sh
cd ~/Downloads && \
curl -fL "https://raw.githubusercontent.com/hwh0410/LifeCycle/dca338c117b3243f78b4f3b83613365a824b05c1/shortcuts/LifeCycle.unsigned.plist" -o LifeCycle.unsigned.plist && \
plutil -convert binary1 -o LifeCycle.unsigned.shortcut LifeCycle.unsigned.plist && \
shortcuts sign --mode anyone --input LifeCycle.unsigned.shortcut --output LifeCycle.shortcut
```
提供簽署後的 LifeCycle.shortcut（不得包含個人金鑰），後續整合安裝檔並完成 iPhone 實機測試。既有每日推播不受此待辦影響。

## V0.5.3 清新自然 UI

依 D＋F 概念稿調整亮色首頁：森林綠循環葉片品牌、淡薄荷背景、彩色類別線條圖示、緊湊卡片與清楚的紅黃綠狀態。更新 PWA、Apple touch 及推播圖示；保留 manifest ID、原有任務資料、同步與通知授權，不改變週期及帳號邏輯。iPhone 已安裝的主畫面圖示由 iOS 快取控制，可能需重新加入主畫面才會更新。

## V0.5.4 Safari / PWA 介面一致性
版本化 CSS 及 JS 模組網址、登入前以 HTML hidden/inert 隔離主介面、重新取得 Service Worker 靜態資源，防止 Safari 舊快取混用深色樣式及新版 HTML；未登入僅顯示登入頁，登入後使用同一亮色介面。不改變資料、帳號與 PWA 安裝識別。


## V0.5.5 共用 iPhone 捷徑正式下載
使用 Mac 的 Apple Shortcuts CLI `--mode anyone` 簽署通用模板（31 個動作，無個人金鑰）。使用者提供的 AEA1 封裝以原始位元組儲存於 `shortcuts/LifeCycle.shortcut`；SHA-256 在 server.mjs 固定，缺檔或不符時下載失敗並隱藏按鈕。正式站 `/api/shortcut/installer` 回傳下載狀態，`/api/shortcut/download` 同源提供原始檔；不再依賴 GitHub Release API，也不經 PWA 離線快取。
首次安裝仍須建立專用提醒事項列表、產生並複製自己的金鑰、使用 iPhone Safari 下載後匯入捷徑，手動執行並允許存取，再設定每日自動化及鎖屏小工具。此版已檢查檔案格式、原始模板與下載完整性，Apple 信任驗證與提醒事項動作仍需 iPhone 實機測試。未修改金鑰授權、雲端資料或推播流程。

## V0.7.0 啟動體驗與連線穩定性
- 沿用原 Render 免費 Web Service、同源 OAuth Cookie／推播及所有 API，無須搬移資料或更換 iPhone 捷徑。
- 已安裝或成功載入過新版 PWA 後，Service Worker 以版本化快取立即提供 HTML、CSS 與模組；導航不再等待冷啟動或接受 502 頁面。首次開啟、快取遭系統清除或舊版尚未更新時仍須等待 Render 回應。
- 使用原有 `/healthz`（Render 已配置健康檢查），顯示不定進度條，再驗證登入。健康檢查與唯讀 API 最多 3 次嘗試，各次逾時 30 秒，退避 1.5/3 秒；401/403 不重試。寫入不盲目重送，沿用 revision 衝突檢查。
- 本機帳號快取不更名、不清除。登入確認後立即顯示本機資料，並提示正在同步、離線或版本衝突，恢復網路或回到前景後再同步；冷啟動離線時維持登入鎖定，避免顯示非當前使用者的資料。
- 捷徑成功回應（status=ready）完全相容，暫時性上游失敗回傳 503、Retry-After、ok=false/status=unavailable，不回傳空白摘要。已安裝 V0.6.1 客戶端的 ready 判斷在修改提醒事項之前，保留舊提醒；Render 本身休眠期間仍可能由平台直接回傳 502 或逾時，需另一次自動化重試。簽署安裝檔維持原版位元組，未在伺服器重新簽署。
- 更新方式：保持網路連線開啟原 PWA，待新版載入完成後關閉並再開啟；確認設定版號 V0.7.0。請勿清除網站資料或移除主畫面 App。

## V0.7.1 定稿準備：完整使用教學
- 設定頁新增可展開的初次安裝、循環任務、雲端同步、每日推播及常見問題；iPhone 捷徑區提供六步驟教學，涵蓋金鑰、匯入、手動驗證、每日自動化、主／鎖定畫面小工具及故障排除。
- 已驗證 V0.6.1 通用原始模板（35 個動作、未填個人金鑰、ready 判斷在更新前）另存 shortcuts/LifeCycle-V0.6.1.unsigned.plist。Apple 簽署需在已登入 iCloud 的 Mac 執行，沒有以未簽署檔冒充可安裝檔。
- 安裝狀態 API 新增 version 欄位，介面清楚顯示真正的下載檔版本；在 V0.6.1 通用簽署檔取得前保留原簽署 V0.5.5 備援檔。已安裝 V0.6.1 的使用者不必變更個人金鑰或自動化。

## V0.7.2 定稿版：V0.6.1 正式捷徑
- 將使用者提供的原始 Apple AEA1 簽署安裝檔（25,472 bytes）以原始位元組替換 `shortcuts/LifeCycle.shortcut`，未解包、修改或重新簽署。SHA-256：`5c0ea374e70a71570912f5bf9186b94cc8c56d85d6bc80628bd26e47f8a84718`。
- 正式下載狀態與附件檔名均標示 V0.6.1；下載前須符合固定雜湊與封裝標頭檢查。原始模板另存 `shortcuts/LifeCycle-V0.6.1.unsigned.plist`，已檢查空白金鑰與匯入問題。簽署封裝內部與 Apple 實機信任驗證仍依 iOS 判定。
- 保留完整設定教學、帳號及資料同步、既有金鑰、自動化、健康檢查與快取策略；已正常使用 V0.6.1 者不必重新安裝，也不必重新產生金鑰。

## V0.7.3：正式版對外命名
- 移除首頁、設定頁、教學與動態安裝狀態中的數字版本；下載附件統一為 `LifeCycle.shortcut`。保留示範任務功能。
- 內部版本及離線快取同步更新；安裝 API 仍保留實際簽署檔版本、SHA-256 及原始位元組。已安裝的捷徑不需重新簽署、安裝或更換金鑰。

## V0.7.4 鎖定畫面精簡摘要（待 Apple 簽署）
- 新捷徑使用 `/api/shortcut/today-compact`：同一授權金鑰與唯讀資料，`compactTitle` 為最早到期任務名稱及其餘數量（如「換濾網 +2」），`managedNotes` 保留完整備註及專屬標記。舊 `/api/shortcut/today` 與既有欄位不移除、不更改。
- 新通用模板 `shortcuts/LifeCycle-compact.unsigned.plist`：未填個人金鑰。尋找舊標題前綴或新備註標記（任一符合）；多筆停止、零筆沿用既有建立流程、一筆更新。先更新備註與到期日，最後移除舊標題前綴。請勿同時執行新舊捷徑；已存在多筆摘要須手動確認整理。iOS 系統動作尚需實機確認。
- 目前線上下載仍是原始 Apple 已簽署檔；不以未簽署模板取代。Mac 以 `plutil -convert binary1 -o LifeCycle.unsigned.shortcut LifeCycle-compact.unsigned.plist`，再 `shortcuts sign --mode anyone --input LifeCycle.unsigned.shortcut --output LifeCycle.shortcut`。上傳新簽署檔後才更新安裝包固定雜湊及教學。
