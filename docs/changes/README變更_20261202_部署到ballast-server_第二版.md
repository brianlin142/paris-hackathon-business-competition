# README 變更：網站加部署到 ballast-server（2026-12-02）

> 給 Claude Code：本文件是增量，沒提到的地方維持原樣；跟現有內容衝突時以本文件為準。
> 1. 第 2 節併進 README 第 0 節「現況快照」和第 4 節「技術選擇」的部署那一列；第 4 節的功能加進 README 第 3 節（編號接在 F51 後面）；第 5 節的規則加進 README 第 5 節；第 9、10 節分別併進 README 第 7、8 節。第 6 節的步驟寫進 `部署說明.md`（新增一節「ballast-server」）。
> 2. 程式跟本文件不一致時，以程式為準，並記進 PROGRESS 的「整合時的判斷」。
> 3. 已經在用的編號、檔名、資料夾名、環境變數名稱、Redis 鍵都不改；本文件只新增。
> 4. 計畫寫在 `docs/plan-部署到ballast-server.md`，照計畫接著做；做完或遇到問題再停下來問我。
> 5. 在 PROGRESS 記錄「2026-12-02 網站加部署到 ballast-server（Vercel 保留）」。
> 6. 新增 Dockerfile、compose 檔、腳本和環境變數，同一個 commit 要更新 ARCHITECTURE.md（目錄地圖和第 5 節）。
> 7. 標「工程預設」的數字之後要跟我討論；標「推論」的地方先驗證再用。
> 8. **伺服器的規則以 ballast repo 的 `docs/server.md` 為準**（我另外給你的《團隊伺服器 ballast-server 使用說明》是它的摘要）。動手之前先讀那份，跟本文件衝突時以伺服器文件為準，並停下來問我。
> 9. 這份跟 11-27 的三份變更各自獨立。F33（版本）、F34（部署檢查）如果還沒做，先做完再做本文件的 F56。
> 10. **修訂（同日第二版）**：伺服器版除了 Tailscale，還會多一個不用裝軟體的網址 `https://radar.<網域>`（Cloudflare Tunnel＋Access，由 ballast repo 的《README 變更 2026-12-02 第二份：Cloudflare 對外網址》建立 tunnel）。如果你已經整合過第一版，照這一版修正，差別在第 2、3 節的表、F55、F56、R17、第 6 節第 11 步、第 7.2 節、第 8–10 節。`<網域>` 還沒買；先用 Tailscale 網址做完，網域好了再補 `radar.<網域>` 的部分。

## 1. 要做什麼（一段話）

ballast-server 是 Brian 家裡那台舊 iMac 改成的伺服器（Ubuntu、Docker、只能經 Tailscale 連）。把這個網站**多部署一份**到那台機器上，網址是 `https://ballast-server.tail28c525.ts.net:9443`。**Vercel 上的網站保留**，兩邊跑同一份程式、連同一個 Upstash Redis 和 Vercel Blob，所以帳號、聊天、任務、檔案都是同一份資料。

## 2. 決定（Brian 2026-12-02）

- **這個網站可以放上 ballast-server**（伺服器文件第 4 節、第 8 節第 1 點列為待決定，這次 Brian 決定可以）。
- **兩邊都留，角色不同：**

| | Vercel（`product-intel-radar.vercel.app`） | ballast-server（`…ts.net:9443`） |
|---|---|---|
| 誰連得到 | 任何人（評審、不用登入） | Brian 經 Tailscale（`…ts.net:9443`）；隊友經 `https://radar.<網域>`，先通過 Cloudflare Access（白名單 email＋一次性驗證碼），**不用裝軟體** |
| 角色 | **對外的正式網址**：交件、給評審、給隊友 | **團隊的開發、測試、demo 環境**；之後放 Vercel 跑不了的東西（第 10 節） |
| 上線方式 | Brian push 後自動部署（Hobby 方案只部署 Brian 本人的 commit） | 執行 `scripts/server_update.sh`：任何人的 commit 都能上線 |
| 限制 | 函式有執行時間上限 | 停電或家裡網路斷就連不到；斷電自動開機還沒測 |

- **資料不分家**：伺服器的 `.env` 用跟 Vercel 正式專案**一樣的值**（Redis、`AUTH_SECRET`、Blob）。登入帳號兩邊通用；但 cookie 綁網址，兩邊要各登入一次。
- **兩邊部署同一個 commit**：共用同一個資料庫，程式版本不同時，資料格式可能對不上（例如聊天同步改版後）。用 F34 的檢查指令確認兩邊版本一樣。
- **伺服器版沒有知識庫**（第一階段）：`/api/kb/*` 的行為跟 Vercel 一樣，回「本機版限定」。知識庫要不要搬上伺服器見第 10 節。

## 3. 伺服器上的配置（照伺服器文件第 4 節）

| 項目 | 值 |
|---|---|
| 資料夾 | `~/product-intel-radar`（不放進 `~/ballast`） |
| 拉程式的方式 | 新的唯讀 deploy key `~/.ssh/product-intel-radar_deploy`，`~/.ssh/config` 設 Host 別名 `github-product-intel-radar`，公鑰加到 `brianlin142/paris-hackathon-business-competition` 的 Deploy keys（不勾 write）。不用 Brian 的個人 GitHub 權杖 |
| compose 專案名 | `product-intel-radar`（compose 檔寫 `name: product-intel-radar`） |
| port | 容器內照程式預設；對主機只綁 `127.0.0.1:3200`（工程預設；動手前用 `ss -tlnp` 確認沒被佔用） |
| 對外 | (1) `sudo tailscale serve --bg --https=9443 http://127.0.0.1:3200`，不動 443、8443（給 Brian）；(2) `https://radar.<網域>` → `http://127.0.0.1:3200`，走伺服器共用的 Cloudflare Tunnel，Access 白名單是隊友（tunnel、路由、白名單都由 ballast repo 和 Cloudflare 網站管理，**這個 repo 不放 tunnel 設定**） |
| 開機自動啟動 | compose 服務加 `restart: unless-stopped`。這個網站不需要 seed，所以不寫 systemd 服務 |
| 資源上限 | 容器記憶體上限 512 MB（工程預設），保留給 ballast |
| 祕密 | `~/product-intel-radar/.env`，權限 600，由 Brian 自己填（R15） |

## 4. 功能

| # | 功能 | 優先 | 做好的定義 |
|---|---|---|---|
| F52 | **正式模式的 Node 伺服器** `npm start`：用同一批 `api/*.js` 處理函式和靜態檔，**不另外複製一份 API 邏輯**。可以從 `dev-server.js` 抽出共用部分（由 Claude Code 決定），但兩者的路由清單要來自同一處。讀 `PORT`（預設 3000）、`HOST`（預設 `127.0.0.1`；容器裡設 `0.0.0.0`，靠 compose 只綁主機的 127.0.0.1）。沒有 `AI_PROXY` 時不轉發。不開 dev 專用功能（例如自動重新載入、`ACCT_MEMORY`）。新增 `GET /healthz` 回 `{ok:true}`，不碰外部服務。 | P0 | `npm start` 後 `curl 127.0.0.1:3000/healthz` 回 ok；`/api/ai`、`/api/v1/auth/status` 的回應格式跟 Vercel 相同 |
| F53 | **Docker 映像與 compose**：<br>・`Dockerfile`：官方 Node LTS 映像，**amd64 能跑**（不要只建 arm64；在 Brian 的 Apple Silicon 電腦上測試要加 `--platform linux/amd64`）。只裝執行需要的套件。用非 root 使用者跑。<br>・`.dockerignore`：至少排除 `.env`、`.env.*`（`.env.example` 除外）、`node_modules/`、`kb/data/`、`.git/`。<br>・`deploy/server/compose.yml`：`name: product-intel-radar`、`ports: ["127.0.0.1:3200:3000"]`、`env_file: .env`、`restart: unless-stopped`、記憶體上限、`healthcheck` 打 `/healthz`。**不宣告 volume**（資料都在 Upstash、Blob）。 | P0 | 在伺服器上 `docker compose -f deploy/server/compose.yml up -d --build` 後狀態是 healthy；`docker inspect` 看到 port 只綁 127.0.0.1；映像裡沒有 `.env` |
| F54 | **更新腳本** `scripts/server_update.sh`（仿 ballast 的同名腳本）：`git pull --ff-only` → 把目前 commit 傳進建置（給 F56 用）→ 重建 → 等 healthy（逾時 120 秒，工程預設）→ 印出版本。pull 失敗、建置失敗、不 healthy 時以非零結束碼結束並說明原因，舊容器在新的起來之前不刪。不印 `.env` 的任何值。支援 `--no-pull`。 | P0 | 在伺服器上執行一次，結束時印出的版本等於 GitHub `main` 最新的 commit；故意讓建置失敗時，舊版網站還在跑 |
| F55 | **在 HTTPS 代理後面也能登入**：伺服器版放在 `tailscale serve` 後面（實際連線是 http，對外是 https）。信任 `X-Forwarded-Proto`、`X-Forwarded-Host`（只在伺服器版信任，工程預設用環境變數 `TRUST_PROXY=1` 開啟）；登入 cookie 在 https 下加 `Secure`；有檢查來源（Origin／CORS）的地方，允許的來源加入 `https://ballast-server.tail28c525.ts.net:9443` 和 `https://radar.<網域>`（寫成環境變數 `ALLOWED_ORIGINS`，逗號分隔，不寫死）。ballast 實測過：Tailscale serve 會保留原本的 Host（含 port），並帶上 `X-Forwarded-Host`、`-Proto`、`-For`。推論：Cloudflare Tunnel 也會帶 `X-Forwarded-For`、`X-Forwarded-Proto: https`，並保留公開網址當 Host；驗證後再依實際情況處理。 | P0 | 從 Brian 的電腦打開伺服器網址，用示範帳號登入、重新整理後仍是登入狀態；Vercel 網站的登入不受影響 |
| F56 | **版本與部署位置**：F33 的 `version` 在伺服器版改讀 `GIT_COMMIT_SHA`（由 F54 在建置時傳入）前 7 碼；`/api/ai` 和 `/api/v1/auth/status` 多回傳 `deploy`：`"vercel"`／`"server"`／`"dev"`。F34 的 `check_deploy.mjs` 預設檢查清單加入伺服器網址；連不到時顯示「連不到（要在 tailnet 裡）」，不算失敗。`radar.<網域>` 未登入時會被轉到 Cloudflare Access 的登入頁：顯示「有 Access 保護（正常）」；**直接拿到網站內容反而要標紅**（代表沒被保護）。只新增欄位。 | P0 | 在 Brian 電腦跑 `node tools/check_deploy.mjs`，列出 Vercel 和伺服器兩個網址，各自的資料庫、AI、版本、部署位置；兩邊版本不同時標紅 |
| F57 | **檔案上傳在伺服器版也能用**（推論，先驗證）：Vercel Blob 的上傳在 Vercel 以外的地方可以用 `BLOB_READ_WRITE_TOKEN` 呼叫；但如果程式靠 Blob 的「上傳完成回呼」（`onUploadCompleted`）寫中繼資料，Blob 的伺服器連不到 tailnet 裡的網址，回呼會失敗。檢查第一份變更 F29 的實作：如果依賴回呼，改成上傳成功後由前端呼叫自己的 API 寫中繼資料（兩邊都適用）。F29 還沒做的話，把這點寫進它的計畫。 | P0 | 在伺服器網址上傳一個 PDF → Vercel 網址看得到、能下載；反過來也一樣 |

## 5. 規則（加進 README 第 5 節）

- **R17 伺服器版只經 Tailscale 和有 Access 保護的 Cloudflare Tunnel 對外。** 主機 port 只綁 `127.0.0.1`；對外只用 `tailscale serve`（9443）和 `radar.<網域>`（Access 白名單）。不用 `tailscale funnel`、不開路由器 port。由 F53 的 compose 檔、SV05 和 F56 的檢查強制。
- **R18 不碰 ballast。** 不改 `~/ballast` 裡的任何東西、不動 443／8443 的 serve 設定、不用 `ballast` 開頭的 compose 專案名或 volume、不對任何專案跑 `docker compose down -v`。系統層設定（ufw、SSH、sudoers、自動更新、睡眠）不改，要改先問 Brian。
- **R19 Vercel 和伺服器部署同一個 commit。** 兩邊共用同一個資料庫；版本不同時以 F56 的檢查指令發現，並在 PROGRESS 記錄。

## 6. 第一次部署步驟（Claude Code 照做；寫進 `部署說明.md`）

**前提**：這些步驟要在 **Brian 裝了 Tailscale 的電腦上**的 Claude Code 執行，經 `ssh brianlin142@ballast-server` 操作。雲端環境（claude.ai、Codespaces）連不到伺服器。伺服器的 `brianlin142` 有**免密碼 sudo**，`sudo` 只用在第 7 步的 `tailscale serve`。

1. 在本機做完 F52–F57、測試全過，push 到 `main`。
2. `ssh brianlin142@ballast-server` 連得進去；先看現況並記下來：`ss -tlnp`、`docker ps`、`tailscale serve status`、`free -h`、`df -h /`、`sensors`（如果有）。確認 3200、9443 沒被用。
3. 在伺服器產生 deploy key：`ssh-keygen -t ed25519 -f ~/.ssh/product-intel-radar_deploy -N "" -C "ballast-server product-intel-radar"`，在 `~/.ssh/config` 加：
   ```
   Host github-product-intel-radar
     HostName github.com
     User git
     IdentityFile ~/.ssh/product-intel-radar_deploy
     IdentitiesOnly yes
   ```
4. 把**公鑰**加到 repo 的 Deploy keys（唯讀）：Brian 電腦有登入的 `gh` 就用 `gh repo deploy-key add <公鑰檔> --repo brianlin142/paris-hackathon-business-competition --title ballast-server`（不加 `--allow-write`）；沒有就停下來，把公鑰內容給 Brian 貼到 GitHub → Settings → Deploy keys。
5. `git clone git@github-product-intel-radar:brianlin142/paris-hackathon-business-competition.git ~/product-intel-radar`
6. **`.env` 由 Brian 自己處理（Claude Code 不讀、不印、不複製值）**：Claude Code 依 `.env.example` 在伺服器建立只有名稱的 `~/product-intel-radar/.env`、`chmod 600`，然後停下來請 Brian 填值。給 Brian 的說明：
   - 值跟 Vercel 正式專案一樣：`KV_REST_API_URL`、`KV_REST_API_TOKEN`、`AUTH_SECRET`、`BLOB_READ_WRITE_TOKEN`、AI 的金鑰（`GEMINI_API_KEY`／`GROQ_API_KEY`／`OLLAMA_API_KEY`，有哪個填哪個）、`AI_PROVIDERS`、各模型名稱、`ACCESS_CODE`。
   - 伺服器專用：`TRUST_PROXY=1`、`ALLOWED_ORIGINS=https://ballast-server.tail28c525.ts.net:9443`、`HOST=0.0.0.0`。
   - **`AI_PROXY` 留空**（不然 AI 請求會被轉去 Vercel）。`CRAWLER_DB_PATH`、`KB_DB_PATH`、`OLLAMA_HOST`、`EMBED_MODEL` 留空（伺服器版沒有知識庫）。
   - 填法：`ssh brianlin142@ballast-server` 後 `nano ~/product-intel-radar/.env`。
   - Brian 填完後，用 `tools/check_env.mjs`（F36）在伺服器上確認「已填／未填」。
7. `~/product-intel-radar/scripts/server_update.sh --no-pull`，等 healthy。
8. `sudo tailscale serve --bg --https=9443 http://127.0.0.1:3200`，再跑 `tailscale serve status`：**確認 443、8443 還在**。
9. 驗收（第 7 節的手動部分）。
10. 回報 Brian：網址、版本、伺服器記憶體和溫度、ballast 是否仍全部 healthy。
11. **等 ballast 那邊的 tunnel 和網域好了**（Brian 會告訴你）：伺服器 `.env` 的 `ALLOWED_ORIGINS` 加上 `https://radar.<網域>`，重跑 `server_update.sh --no-pull`，再做第 7.2 節第 10–11 點。tunnel 和路由不在這個 repo 設定。

## 7. 驗收

### 7.1 自動化測試（新編號；不需要網路、不需要 Docker，加進 CLAUDE.md 第 6 條）

| 測試 ID | 測試名稱 | 通過條件 |
|---|---|---|
| SV01 | 路由一致 | `api/` 底下每個處理函式，`npm start` 的伺服器都有對應路由；跟 `dev-server.js` 的路由清單相同 |
| SV02 | 預設只聽本機 | 沒設 `HOST` 時伺服器綁 `127.0.0.1` |
| SV03 | 健康檢查 | `/healthz` 回 `{ok:true}`，而且沒設任何外部服務的環境變數時也回 ok |
| SV04 | 代理後面的 cookie | 設 `TRUST_PROXY=1`、請求帶 `X-Forwarded-Proto: https` 時，登入回應的 `Set-Cookie` 有 `Secure`；沒設 `TRUST_PROXY` 時不信任這個標頭 |
| SV05 | compose 檔檢查 | 解析 `deploy/server/compose.yml`：`name` 是 `product-intel-radar`；每個 `ports` 都以 `127.0.0.1:` 開頭；沒有任何名稱含 `ballast` 的東西；沒有 volume；有 `restart: unless-stopped` 和記憶體上限 |
| SV06 | 映像不含祕密 | `.dockerignore` 含 `.env`、`kb/data/`、`node_modules/`，而且沒有把 `.env.example` 排除 |
| SV07 | 版本與部署位置 | 設 `GIT_COMMIT_SHA=abcdef123456` 且為伺服器版時，`/api/ai` 回傳 `version: "abcdef1"`、`deploy: "server"`；設 `VERCEL_GIT_COMMIT_SHA` 時是 `deploy: "vercel"`；都沒設是 `"dev"` |

### 7.2 手動驗收（在伺服器上和 Brian 電腦上）

1. `https://ballast-server.tail28c525.ts.net:9443` 打得開；`/api/v1/auth/status` 是 `enabled: true`、`/api/ai` 是 `ok: true`、`deploy: "server"`。
2. 用示範帳號登入；在伺服器網址傳一則聊天訊息，Vercel 網址 10 秒內看得到（反過來也一樣）。
3. F57 的檔案上傳兩邊互通。
4. 研究助理問一題，回答正常；Agent 模式的 `kb_search` 回「本機版限定」，agent 沒壞。
5. `node tools/check_deploy.mjs`：兩個網址版本相同。
6. `tailscale serve status` 有 443、8443、9443 三個；ballast 的 `docker compose … ps` 全部 healthy。
7. 從同一個區網的另一台裝置打 `http://<伺服器區網IP>:3200` 打**不開**（R17）。
8. 重開機測試（Brian 同意時才做）：`sudo reboot` 後，不用人登入，網站自己回來。
9. 記錄網站容器閒置時的記憶體（`docker stats --no-stream`）。
10. （網域好了之後）用**沒裝 Tailscale 的手機（行動網路）**打開 `https://radar.<網域>`：先看到 Cloudflare 的登入頁；隊友的 email 收得到驗證碼，進去後用示範帳號登入、傳一則聊天訊息，Vercel 網址看得到。
11. 不在白名單的 email 收不到驗證碼、進不去。

## 8. 給另一個 repo 的待辦（不在這個 repo，Claude Code 只寫進 PROGRESS 的待辦並提醒 Brian）

- **ballast repo**：port 表登記 3200、9443，「其他專案能不能放這台」改成已決定，以及 Cloudflare Tunnel（含 `radar.<網域>` 的路由與 Access 名單 `radar-team`），都寫在 ballast 的《README 變更 2026-12-02 第二份：Cloudflare 對外網址》。**不要從這個 repo 去改 ballast**。
- **隊友名單**：`radar-team` 的 email 由 Brian 在 Cloudflare 網站加。隊友不用加入 Tailscale。

## 9. 明確不做

- 關掉或刪除 Vercel 上的網站。
- 在伺服器上開本機的 Redis 或資料庫來取代 Upstash（程式是用 Upstash 的 REST API，換掉要改很多；兩邊也就不同步了）。
- `tailscale funnel`、路由器 port forwarding、沒有 Access 保護的公開網址（評審照舊用 Vercel，不放進白名單）。
- 在這個 repo 放 Cloudflare Tunnel 的設定或 token（tunnel 是伺服器共用的，由 ballast repo 管理）。
- 這次不把知識庫、本機 Ollama、爬蟲搬上伺服器（見第 10 節）。
- 自動定時更新（見第 10 節）。
- 改 ballast 的任何東西（R18）。

## 10. 待決定

- **知識庫和 agent 要不要搬上伺服器**（第二階段）：好處是 24 小時都在、隊友連得到、沒有 Vercel 的執行時間上限。要確認的事：
  - 伺服器沒有 GPU，伺服器文件寫「不跑本地大模型」。embedding 模型（`bge-m3`，推論約 1–2 GB 記憶體）算不算在內，要 Brian 決定；不跑的話伺服器版只用關鍵字檢索。
  - 爬蟲的 `intel.db` 和 `kb.db` 怎麼到伺服器上（在伺服器上跑爬蟲，或從 Brian 電腦定期複製）。
  - 大量抓新聞、建索引時注意溫度（超過 90°C 要停）。
- **爬蟲每日更新要不要改到伺服器跑**：可以取代 Aaron 那台 Mac 上的排程（第二份變更第 8 節）。
- **自動定時更新**：伺服器定時執行 `server_update.sh`，隊友的 commit 就會自動上線；風險是 demo 進行中剛好換版。工程預設：先不開，手動執行。
- **評審要不要也用伺服器版**：可以把評審的 email 加進 `radar-team`，但評審要多一步收驗證碼；工程預設是評審照舊用 Vercel。
- **複賽 demo 用哪個網址錄**：伺服器版（沒有執行時間上限，Brian 電腦不用一直開 `npm run dev`）或 Brian 電腦本機版（有知識庫）。
- port 3200、9443、記憶體上限 512 MB、健康檢查逾時 120 秒都是工程預設。
