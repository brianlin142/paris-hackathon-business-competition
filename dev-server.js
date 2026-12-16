/* dev-server.js — 本機開發用：`npm run dev`。提供網頁檔案，並把 /api/ai、/api/agent、/api/kb、/api/v1 轉給 api/ 底下對應的程式（部署到 Vercel 時不會用到這支）。
 * 路由清單與處理在 server/app.js（跟伺服器版 server/start.js 共用，F52）。這裡只決定開發用的設定：
 * 沒有自己的 AI 金鑰時，AI 請求轉給已部署的網站（AI_PROXY 改網址，AI_PROXY=off 關閉）；可用 ACCT_MEMORY=1 測伺服器帳號模式。 */
import { createApp, listen } from "./server/app.js";
import { order as aiOrder } from "./api/_ai/providers.js";

const HAS_KEY = aiOrder().length > 0; // GEMINI_API_KEY、NVIDIA_API_KEY、GROQ_API_KEY、OLLAMA_API_KEY、ANTHROPIC_API_KEY 任一個（F42）
const PROXY = HAS_KEY || process.env.AI_PROXY === "off" ? "" : (process.env.AI_PROXY || "https://product-intel-radar.vercel.app").replace(/\/$/, "");

const server = await listen(createApp({ mode: "dev", aiProxy: PROXY }));
const { port, address } = server.address();
console.log(`市場數據整合系統：http://localhost:${port}${address === "127.0.0.1" ? "" : `（聽 ${address}）`}${PROXY ? `\nAI：沒有本機金鑰，轉用 ${PROXY}（要輸入團隊密碼）` : `\nAI：本機金鑰，供應商順序 ${aiOrder().join(" → ")}`}`);
