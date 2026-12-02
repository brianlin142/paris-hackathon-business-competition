# 計畫：網站加部署到 ballast-server（F52–F57、R17–R19）

> 依據 `docs/changes/README變更_20261202_部署到ballast-server.md`（已整合進 README 第 0、3、4、5、7、8 節）與同日的修訂 `docs/changes/README變更_20261202_部署到ballast-server_第二版.md`（加隊友網址 `radar.<網域>`：Cloudflare Tunnel＋Access）。2026-12-02 起草。
> 伺服器的規則以 ballast repo 的 `docs/server.md` 為準（2026-12-02 讀過，commit `5840b76`；跟變更文件沒有衝突）。標「工程預設」的要跟 Brian 討論。

## 0. 進度

| 步驟 | 內容 | 狀態 |
|---|---|---|
| 1 | 本機：F52–F57 程式、SV01–SV07 測試、文件 | **已完成**（2026-12-02） |
| 2 | push 到 `main`（Vercel 也會部署同一個 commit） | 照變更文件第 6 節第 1 步 |
| 3 | 伺服器：看現況、建 deploy key、clone | **已完成**（deploy key 用 `gh` 加，唯讀） |
| 4 | Brian 在伺服器填 `.env` | **已完成**（11 項） |
| 5 | `scripts/server_update.sh --no-pull` → `tailscale serve --https=9443` → 驗收 | **已上線**（15 秒 healthy、`4c9731c`）；不用登入的驗收全過；要登入的部分等 Brian |
| 6 | （第二版）網域與 tunnel 好了之後：`RADAR_PUBLIC_URL`、Access 檢查、手機實測 | **網址上線**（`https://radar.brianbrooks.dev`，2026-12-02）；`RADAR_PUBLIC_URL` 已填、Access 檢查通過；手機實測等 Brian |

## 1. 已確認的前提

| 項目 | 結果 |
|---|---|
| ballast 伺服器文件 | `~/Desktop/ballast/docs/server.md`（跟 GitHub 同步）：ballast 佔 127.0.0.1 的 3000、3100、8000、5432，Tailscale serve 佔 443、8443；閒置約 4.2 GB／15 GB；溫度超過 90°C 要處理；不要改伺服器上的程式；deploy key 唯讀。跟變更文件**沒有衝突** |
| 登入方式（F55） | **不用 cookie**：`auth.js` 把 token 存在 localStorage／sessionStorage、用 `Authorization: Bearer` 帶；程式裡沒有 `Set-Cookie`，也沒有 Origin／CORS 檢查。所以「cookie 加 Secure」「`ALLOWED_ORIGINS`」沒有對象（以程式為準，記在 PROGRESS） |
| 檔案上傳（F57） | 沒有 `onUploadCompleted` 回呼：瀏覽器用 `api/files.js` 發的權杖直接傳到 Blob，中繼資料經同步 API 寫回。伺服器版照樣能用，不用改 |
| 本機 Docker | Docker 29.10.1（Apple Silicon）：`--platform linux/amd64` 建置 13 秒、映像 86 MB、`node` 使用者、沒有 `.env`／`kb/data`／`.git`；啟動後 `/healthz` ok、`version` 等於本機 commit、`deploy: server`、閒置記憶體約 80 MB |

## 2. 做法

- **F52**：`dev-server.js` 的路由抽成 `server/app.js`（`ROUTES`、`createApp()`、`listen()`）；`dev-server.js` 只決定開發設定（AI 轉發）；新的 `server/start.js` 是正式模式（`npm start`）：不轉發、刪掉 `ACCT_MEMORY`、`TRUST_PROXY=1` 時信任代理標頭、收到 SIGTERM 正常關閉。兩邊都預設只聽 `127.0.0.1`（`npm run dev` 原本聽所有介面，一起改成只聽本機）。靜態檔不送出點開頭、`node_modules`、`api/`、`server/`、`kb/data/`。
- **F53**：`Dockerfile`（`node:24-bookworm-slim`、`npm ci --omit=dev`、`USER node`、`ARG GIT_COMMIT_SHA`）、`.dockerignore`、`deploy/server/compose.yml`（服務 `web`、`env_file: ../../.env`、`environment` 固定 `HOST=0.0.0.0`、`DEPLOY_TARGET=server`）。`.vercelignore` 加 `server/`、`deploy/`、`Dockerfile`、`.dockerignore`。
- **F54**：`scripts/server_update.sh`：先 `build` 再 `up -d`（建置失敗時舊容器照常跑）；等 healthy 120 秒；最後打 `/api/ai` 確認版本等於這次的 commit。限制：單一容器的 compose 沒辦法「新的 healthy 才關舊的」：建置成功但新容器起不來時，網站會停到修好為止（腳本會失敗並說明）。
- **F55**：`server/app.js` 的 `publicUrl()`：`TRUST_PROXY=1` 時用 `X-Forwarded-Proto`／`-Host`（取第一個值）。
- **F56**：`api/_acct/version.js` 加 `GIT_COMMIT_SHA` 與 `deploy()`；`tools/check_deploy.mjs` 的 `SITES` 加伺服器（`tailnet`、`compare`）、8 秒逾時、`crossCheck()` 比對正式與伺服器的版本。
- **F57**：不用改程式；部署後實測兩邊互傳檔案。
- 新的環境變數：`HOST`、`TRUST_PROXY`（`.env.example`）；`DEPLOY_TARGET`（compose 設）、`GIT_COMMIT_SHA`（建置時傳入）不用填。

## 3. 測試

| 測試 | 檔案 |
|---|---|
| SV01–SV07＋靜態檔、代理標頭、登入沒有 cookie、更新腳本的靜態檢查 | `tools/test_server.mjs`（31 項） |
| DP（部署檢查的判讀，含伺服器連不到、版本不同） | `tools/test_deploy.mjs` |

## 4. 第一次部署（照變更文件第 6 節；寫在 `部署說明.md`「ballast-server」）

在 Brian 的電腦（有 Tailscale）經 `ssh brianlin142@ballast-server`：看現況 → 建唯讀 deploy key（`~/.ssh/product-intel-radar_deploy`、Host 別名 `github-product-intel-radar`）→ 公鑰加到 repo 的 Deploy keys（不加 write）→ clone 到 `~/product-intel-radar` → 依 `.env.example` 建只有名稱的 `.env`（600）→ **停下來請 Brian 填值** → `scripts/server_update.sh --no-pull` → `sudo tailscale serve --bg --https=9443 http://127.0.0.1:3200` → 確認 443、8443 還在 → 驗收。

## 5. 工程預設（要跟 Brian 討論）

| 項目 | 值 |
|---|---|
| 主機 port | `127.0.0.1:3200` |
| tailnet HTTPS port | 9443 |
| 容器記憶體上限 | 512 MB（實測閒置約 80 MB） |
| 等 healthy 的逾時 | 120 秒 |
| Node 映像 | `node:24-bookworm-slim`（LTS） |

## 5a. 第二版：隊友網址 `radar.<網域>`（Cloudflare Tunnel＋Access）

- tunnel、路由、Access 名單都由 ballast repo 管理（ballast 的《README 變更 2026-12-02 第二份：Cloudflare 對外網址》），這個 repo 不放 tunnel 設定或 token。
- 程式：`tools/check_deploy.mjs` 加 `RADAR_PUBLIC_URL`（網域買好後填，空的時候不列）與 `inspectAccess()`：不帶登入、`redirect: "manual"` 打首頁，被轉到 `*.cloudflareaccess.com` → 「有 Access 保護（正常）」；2xx 拿到內容 → 標紅（R17）；其他狀態 → 看不出來、標紅；這個網址不參加版本比對（拿不到版本）。測試 DP05。
- 推論（2026-12-02 ballast 那邊確認 Cloudflare 會帶這些標頭；Access 302 已實測）：Cloudflare Access 對未登入的 GET 回 302 轉到 `<團隊>.cloudflareaccess.com`；Cloudflare Tunnel 帶 `X-Forwarded-Proto: https`、保留公開網址當 Host（`TRUST_PROXY=1` 已涵蓋）。
- `ALLOWED_ORIGINS`：程式沒有檢查來源網址，不加（同第一版的判斷）。

## 6. 給別的 repo 的待辦（記在 PROGRESS，不從這裡改）

- ballast repo 的 `docs/server.md`：已佔用 port 加 `127.0.0.1:3200`（product-intel-radar）與 tailnet HTTPS `9443`；README 第 11 節「其他專案要不要放這台」改成「已決定：可以」。
- 隊友名單：`radar-team` 的 email 由 Brian 在 Cloudflare 網站加。隊友不用加入 Tailscale（第二版）。
