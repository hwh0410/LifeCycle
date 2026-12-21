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
