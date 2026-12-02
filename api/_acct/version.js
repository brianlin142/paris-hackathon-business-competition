/* api/_acct/version.js — 這個部署跑的是哪一版程式（F33）、部署在哪裡（F56）
 * version：Vercel 從 GitHub 部署時有 VERCEL_GIT_COMMIT_SHA；ballast-server 的容器由 scripts/server_update.sh 在建置時傳入 GIT_COMMIT_SHA → 前 7 碼。
 *          在 Vercel 上但沒有 commit 資訊（用 npx vercel deploy 從本機部署）→ "cli"；都沒有 → "dev"。
 * deploy：在 Vercel 上（VERCEL=1）→ "vercel"；伺服器版的容器（compose 設 DEPLOY_TARGET=server）→ "server"；其他 → "dev"。 */
export const version = () => (process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT_SHA || "").slice(0, 7) || (process.env.VERCEL === "1" ? "cli" : "dev");
export const deploy = () => (process.env.VERCEL === "1" ? "vercel" : process.env.DEPLOY_TARGET === "server" ? "server" : "dev");
