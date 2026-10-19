# 3-1 市場數據整合系統（原「商品情報雷達」）｜後端交接 第 2 批：帳號系統（給 Claude Code）

> 這是第 1 批交接（`商品情報雷達_後端交接/`）的**追加需求**。第 1 批的執行規則（第 0 章）、回報格式（第 13 章）、不要做的事（第 15 章）全部照舊適用。
> **請在第 1 批的步驟 6 完成之後再做這一批**；第 1 批還沒做完就先不要動。

---

## 1. 背景：前端已經做好什麼

前端新增了「個人帳戶」功能，目前資料都存在**使用者自己的瀏覽器**（localStorage），換一台電腦就不見了。這一批要把帳號改成存在 Supabase，讓密碼、個人資料、登入紀錄跨裝置一致。

前端現在有的功能：

| 功能 | 誰能用 | 內容 |
|---|---|---|
| 登入 | 所有人 | 選使用者＋密碼；錯 5 次鎖 30 秒；可勾「記住我」 |
| 個人資料 | 本人 | 姓名、職稱、Email、分機、頭像底色（6 選 1）可以自己改 |
| 部門、角色、權限 | **只有管理員** | 在後台「使用者與權限」修改；本人只能看 |
| 修改密碼 | 本人 | 要輸入目前密碼；新密碼至少 8 個字、要有英文和數字、不能和目前密碼相同 |
| 忘記密碼 | 管理員 | 在後台把密碼重設為預設密碼（不寄信） |
| 登入紀錄 | 本人看自己的；管理員看每個人的「上次登入」 | 時間＋裝置（瀏覽器・作業系統），保留最近 10 筆 |
| 偏好設定 | 本人 | 登入後預設看哪個角色首頁、外觀（淺色／深色／跟隨系統）、語言（中文／English） |

前端所有帳號相關的讀寫都集中在 `auth.js` 的 `R.acct` 物件。接上後端時，**前端只要把 `R.acct` 的內部實作換成呼叫你的 API**，畫面不用改。對照表見第 5 章。

---

## 2. 帳號架構

```
Supabase Auth（auth.users）   ← 帳號、密碼雜湊、登入 session 都交給 Supabase
        │ user_id（uuid）
        ▼
profiles（擴充欄位）           ← 姓名、部門角色、權限、個人資料、偏好
login_events                  ← 登入紀錄
audit_log                     ← 帳號相關的操作紀錄（改權限、重設密碼…）
```

- **登入用 Supabase Auth 的 email＋密碼**。前端會改成用 `supabase.auth.signInWithPassword()` 登入，拿到 access token 後帶在呼叫 FastAPI 的 header（第 1 批 8.2 預留的 `REQUIRE_AUTH`，這一批要打開）。
- 前端登入畫面目前是「選使用者」，接上後會改成用 email 登入。示範帳號的 email 用第 3 章的固定清單。
- **密碼規則要在後端也檢查一次**（前端檢查可以被繞過）：至少 8 個字、要有英文和數字、不能和目前密碼相同。Supabase 後台的 Authentication › Policies 也請把最短長度設成 8。
- **不做寄信重設密碼**（初賽階段）。忘記密碼一律由管理員重設。

---

## 3. 示範帳號（請建立這 6 個）

| 姓名 | 部門角色（`role`） | 權限（`perm`） | email |
|---|---|---|---|
| 林品妍 | `pm` | `editor` | `pm@radar.demo` |
| 陳行銷 | `marketing` | `editor` | `marketing@radar.demo` |
| 黃精算 | `actuary` | `viewer` | `actuary@radar.demo` |
| 吳通路 | `channel` | `viewer` | `channel@radar.demo` |
| 李投資 | `investment` | `viewer` | `investment@radar.demo` |
| 張協理 | `exec` | `admin` | `exec@radar.demo` |

- 預設密碼都是 `cardif2026`（符合新規則），寫在 `scripts/seed_users.py`，用 Supabase Admin API（service role）建立。
- 權限三級：`admin`（管理員）、`editor`（編輯）、`viewer`（檢視）。前端顯示的中文是「管理員／編輯／檢視」，**資料庫存英文代號**。
- 規則：**至少要保留一位 admin**。把最後一位 admin 降級的請求要拒絕。

---

## 4. 資料表（`02_schema_帳號.sql`）

| 表 | 用途 | 重點 |
|---|---|---|
| `profiles`（改寫） | 每個帳號一列 | `user_id uuid` 對應 `auth.users.id`；部門角色 `role`、權限 `perm`、個人資料、偏好都在這裡 |
| `login_events` | 登入紀錄 | 每次登入一列：時間、裝置；每人只保留最近 10 筆（多的刪掉） |
| `audit_log` | 帳號相關操作紀錄 | 誰、做了什麼、對象、前後值 |

`profiles` 欄位（**名稱不能改**，前端會用）：

| 欄位 | 型別 | 誰能改 | 說明 |
|---|---|---|---|
| `user_id` | uuid | — | 主鍵，等於 `auth.users.id` |
| `name` | text | 本人、管理員 | 1–20 字，必填 |
| `email` | text | 系統 | 登入用 email，跟 auth.users 同步（初賽不開放自己改登入 email） |
| `contact_email` | text | 本人 | 個人資料裡的聯絡 Email，可空白；格式要合法 |
| `ext` | text | 本人 | 分機，1–6 位數字，可空白 |
| `title` | text | 本人 | 職稱，最多 30 字，可空白 |
| `avatar_color` | text | 本人 | 只能是這 6 個之一：`#14594a`、`#2a78d6`、`#4a3aa7`、`#c2541f`、`#b42323`、`#48514c` |
| `role` | text | **只有管理員** | `pm`／`actuary`／`marketing`／`channel`／`investment`／`exec`／`admin` |
| `perm` | text | **只有管理員** | `admin`／`editor`／`viewer` |
| `default_role` | text | 本人 | 登入後預設看哪個角色首頁；空字串＝跟著自己的 `role` |
| `theme` | text | 本人 | `light`／`dark`／`system` |
| `lang` | text | 本人 | `zh`／`en`；空字串＝還沒設定 |
| `pw_changed_at` | timestamptz | 系統 | 上次改密碼時間；null＝還在用預設密碼 |
| `updated_at` | timestamptz | 系統 | |

> ⚠️ 第 1 批的 `03_schema.sql` 已經建過一個很簡單的 `profiles(user_id text, name, role)`，裡面應該沒有資料。`02_schema_帳號.sql` 會先確認它是空的，再改成上面的結構；**如果裡面有資料，SQL 會停下來報錯，請先問使用者**。

**權限（RLS）：**
- 登入的人都可以**讀**所有人的 `profiles`（交辦對話框、團隊成員清單要用）。
- **前端不能直接寫 `profiles`**。所有修改都走 FastAPI（第 6 章），由後端檢查「本人只能改自己的個人欄位、`role` 和 `perm` 只有管理員能改」。
- `login_events`：本人只能讀自己的；管理員可以讀全部。寫入只由後端執行。
- `audit_log`：只有管理員能讀。寫入只由後端執行。
- 第 1 批的資料表目前開放未登入也能讀（demo 用）。**等前端改成 Supabase 登入之後**，再執行 `03_收緊權限_等前端改好再執行.sql`：全部改成登入後才能讀，`handoffs` 只能新增 `from_role = 自己的 role`、只能修改 `to_role = 自己的 role` 的交辦。太早執行會讓網站整個讀不到資料。

---

## 5. 前端函式與後端的對照

前端 `auth.js` 的 `R.acct` 每個函式，接上後端後改呼叫這些：

| 前端（`R.acct.xxx`） | 現在（原型） | 接上後端後 |
|---|---|---|
| 登入（`renderLogin` 裡的 `checkPw`） | 比對瀏覽器裡的雜湊 | `supabase.auth.signInWithPassword({ email, password })`，成功後呼叫 `POST /api/v1/me/login-events` |
| `profile(uid)` | 讀 localStorage | `GET /api/v1/me`（自己）；別人用 Supabase 直接讀 `profiles` |
| `updateProfile(uid, patch)` | 寫 localStorage | `PATCH /api/v1/me` |
| `changePassword(uid, old, new, confirm)` | 比對雜湊後寫入 | `POST /api/v1/me/password` |
| `prefs(uid)`／`updatePrefs(uid, patch)` | 寫 localStorage | `GET /api/v1/me`／`PATCH /api/v1/me`（偏好跟個人資料同一支） |
| `logins(uid)` | 讀 localStorage | `GET /api/v1/me/logins` |
| `setRole(uid, role)`（管理員） | 寫 localStorage | `PATCH /api/v1/admin/users/{user_id}` |
| 改權限（後台） | 寫 localStorage | `PATCH /api/v1/admin/users/{user_id}` |
| `resetPw(uid)`（管理員） | 刪掉自訂密碼 | `POST /api/v1/admin/users/{user_id}/reset-password` |
| 後台使用者清單 | 讀 localStorage | `GET /api/v1/admin/users` |
| 登出 | 清 localStorage | `supabase.auth.signOut()` |

> 「記住我」和「不要在這台裝置自動登入」改用 Supabase client 的 session 儲存設定處理，**前端自己做，不需要後端**。

> 欄位名稱對照：前端個人資料裡的 `email` 是聯絡用 Email，對應後端的 `contact_email`（後端的 `email` 是登入帳號）；前端的 `color` 對應 `avatar_color`；前端權限顯示「管理員／編輯／檢視」，對應 `admin`／`editor`／`viewer`。這些轉換由前端處理，**後端照第 4 章的名稱就好**。

---

## 6. API（FastAPI，全部都要驗證 `Authorization: Bearer <Supabase access token>`）

回應格式和第 1 批一樣：成功回傳 `{ "data": ..., "meta": {...} }`，失敗回傳 `{ "error": { "code", "message" } }`。`message` 用中文，前端會直接顯示。每支的範例輸出在 `api-examples/`。

| 方法與路徑 | 用途 | 範例檔 |
|---|---|---|
| `GET /api/v1/me` | 自己的完整資料（個人資料＋部門角色＋權限＋偏好） | `me.json` |
| `PATCH /api/v1/me` | 改自己的個人資料或偏好。body 只接受：`name`、`contact_email`、`ext`、`title`、`avatar_color`、`default_role`、`theme`、`lang`；**帶了 `role`、`perm` 要回 403** | `me.json`（回傳更新後的資料） |
| `POST /api/v1/me/password` | 改密碼。body：`{ "current_password", "new_password" }` | `me_password.json` |
| `POST /api/v1/me/login-events` | 登入成功後由前端呼叫，記錄一筆。body：`{ "device": "Chrome・macOS" }` | `me_login_event.json` |
| `GET /api/v1/me/logins` | 自己最近 10 筆登入紀錄（新的在前） | `me_logins.json` |
| `GET /api/v1/admin/users` | 管理員：所有人＋上次登入時間＋是否還在用預設密碼 | `admin_users.json` |
| `PATCH /api/v1/admin/users/{user_id}` | 管理員：改 `role`、`perm`（也可以改 `name`） | `admin_user.json` |
| `POST /api/v1/admin/users/{user_id}/reset-password` | 管理員：把密碼重設為預設密碼 `cardif2026`，`pw_changed_at` 設回 null | `admin_reset_password.json` |

**錯誤碼：**

| 狀況 | HTTP | `error.code` | `message` 範例 |
|---|---|---|---|
| 欄位格式不對（姓名空白、Email 格式錯、分機不是數字、顏色不在清單…） | 400 | `bad_request` | `Email 格式不正確。` |
| 新密碼不符規則 | 400 | `weak_password` | `新密碼需要包含英文和數字。` |
| 新密碼跟目前密碼相同 | 400 | `same_password` | `新密碼不能和目前密碼相同。` |
| 目前密碼錯誤 | 400 | `wrong_password` | `目前密碼不正確。` |
| 沒登入或 token 過期 | 401 | `unauthorized` | `請重新登入。` |
| 非管理員呼叫 admin API，或一般人想改 `role`／`perm` | 403 | `forbidden` | `這個操作需要「管理員」權限。` |
| 要把最後一位管理員降級 | 409 | `last_admin` | `至少要保留一位管理員。` |
| 找不到使用者 | 404 | `not_found` | `找不到這個使用者。` |

**實作重點：**
- **改密碼時要驗證目前密碼**：用一般（anon）client 拿 email＋目前密碼呼叫 `sign_in_with_password`，成功才用 service role 的 `auth.admin.update_user_by_id` 改成新密碼。
- **重設密碼和改權限都要寫一筆 `audit_log`**，記錄操作者、對象、前後值。
- **`GET /me` 要在使用者第一次登入、`profiles` 還沒有資料時自動建立一列**；建立時用 email 對照第 3 章的清單帶入 `role` 和 `perm`。
- `login_events` 每次寫入後，把同一人超過 10 筆的舊紀錄刪掉。

---

## 7. 開發步驟

| 步驟 | 內容 | 完成條件 |
|---|---|---|
| A1 | 在 Supabase 執行 `02_schema_帳號.sql`；Authentication 設定密碼最短 8 字；寫 `scripts/seed_users.py` 建立 6 個示範帳號 | 6 個帳號都能用 `cardif2026` 登入；`profiles` 有 6 列 |
| A2 | FastAPI 打開驗證（`REQUIRE_AUTH=true`），實作第 6 章 8 支 API | `check_api.py` 對 `api-examples/` 全部 ✓（見第 8 章） |
| A3 | 錯誤情況測試：第 6 章錯誤碼表每一列都實際打一次 | 每一列的 HTTP 狀態和 `error.code` 都正確 |
| A4 | **等使用者確認前端已改成 Supabase 登入後**，才執行 `03_收緊權限_等前端改好再執行.sql`：所有資料表改成登入後才能讀、`handoffs` 依角色限制 | 未登入讀不到資料；用 channel 帳號改不了 `to_role = actuary` 的交辦 |

每一步做完照第 1 批第 13 章的格式回報。

---

## 8. 驗收

這一批的 API 需要登入，所以檢查工具要帶 token：

```bash
# 先用示範帳號拿 token（scripts/get_token.py 請自己寫：signInWithPassword 後印出 access_token）
TOKEN=$(python scripts/get_token.py exec@radar.demo cardif2026)
python handoff2/tools/check_api.py --base http://localhost:8000/api/v1 --token $TOKEN \
  --examples handoff2/api-examples --var investment_user_id=<李投資的 user_id>
```

> `tools/check_api.py` 是第 1 批工具的新版：
> - `--examples` 指定範例資料夾，`--var` 填入路徑裡的變數（例如 `{investment_user_id}`）。
> - **會改密碼的兩支（改密碼、重設密碼）預設不跑**；要測的話加 `--all`，並給 `--var current_password=... --var new_password=...`。建議用測試帳號測完再還原。
> - 第 1 批的檢查也可以用這個新版：`--examples` 指向第 1 批的 `api-examples` 就好。

**驗收清單：**
1. 6 個示範帳號都能用 email＋`cardif2026` 登入，登入後 `GET /me` 的 `role`、`perm` 正確。
2. 一般使用者改自己的姓名、職稱、聯絡 Email、分機、頭像顏色、偏好都成功；想改 `role` 或 `perm` 會得到 403。
3. 改密碼：目前密碼錯、新密碼太短、沒有數字、跟舊的一樣，都回對應的錯誤碼；正確時成功，之後舊密碼登不進去、新密碼可以。
4. 管理員改別人的部門角色後，那個人重新登入，`GET /me` 的 `role` 是新的。
5. 管理員重設密碼後，那個人可以用 `cardif2026` 登入，`pw_changed_at` 是 null。
6. 把唯一的管理員降級會得到 409。
7. 登入紀錄每人最多 10 筆，新的在前。
8. 所有改權限、改角色、重設密碼都有 `audit_log` 紀錄。
9. git 裡沒有任何金鑰或密碼明碼（`cardif2026` 只能出現在 seed 腳本和文件裡）。
