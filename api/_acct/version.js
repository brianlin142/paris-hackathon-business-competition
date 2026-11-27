/* api/_acct/version.js — 這個部署跑的是哪一版程式（F33）
 * 從 GitHub 自動部署時，Vercel 提供 VERCEL_GIT_COMMIT_SHA → 回前 7 碼。
 * 在 Vercel 上但沒有 commit 資訊（用 npx vercel deploy 從本機部署）→ "cli"。本機開發 → "dev"。 */
export const version = () => (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 7) || (process.env.VERCEL === "1" ? "cli" : "dev");
