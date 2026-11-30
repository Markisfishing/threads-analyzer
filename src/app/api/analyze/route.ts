import { clampMaxPosts, normalizeUsername } from "@/lib/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type UpstreamPayload = Record<string, unknown>;

/**
 * Vercel 前端的伺服器端代理：驗證輸入並把單次查詢轉給自架 Python API。
 * Supabase 不參與這條路徑，API token 也不會送到瀏覽器。
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "請求必須是 JSON" }, { status: 400 });
  }

  const input = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const username = normalizeUsername(String(input.username ?? ""));
  const maxPosts = clampMaxPosts(input.max_posts ?? 30);
  if (!username) return Response.json({ error: "請輸入有效的 username 或 Threads 網址" }, { status: 400 });
  if (maxPosts === null) return Response.json({ error: "目標篇數需為 30–100 的整數" }, { status: 400 });

  const apiUrl = process.env.ANALYZER_API_URL?.replace(/\/+$/, "");
  if (!apiUrl) {
    return Response.json({ error: "尚未設定分析服務，請聯絡管理者" }, { status: 503 });
  }

  const headers: HeadersInit = { "Content-Type": "application/json" };
  if (process.env.ANALYZER_API_TOKEN) {
    headers.Authorization = `Bearer ${process.env.ANALYZER_API_TOKEN}`;
  }

  try {
    const upstream = await fetch(`${apiUrl}/analyze`, {
      method: "POST",
      headers,
      body: JSON.stringify({ username, max_posts: maxPosts }),
      cache: "no-store",
    });
    const text = await upstream.text();
    let payload: UpstreamPayload;
    try {
      payload = JSON.parse(text) as UpstreamPayload;
    } catch {
      payload = { error: "分析服務回傳格式錯誤" };
    }
    return Response.json(payload, { status: upstream.status });
  } catch {
    return Response.json({ error: "目前無法連線到分析服務，請稍後再試" }, { status: 502 });
  }
}
