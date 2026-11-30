"use client";

import { useState } from "react";
import { Report } from "@/app/dashboard/jobs/[id]/report/Report";
import { clampMaxPosts, normalizeUsername } from "@/lib/jobs";
import type { AnalysisResult } from "@/lib/report";

type DirectResponse = {
  status: "completed" | "partial";
  job: { target_username: string; scraped_count: number; account_meta?: { display_name?: string } | null };
  result: AnalysisResult;
  posts: Array<{ post_id: string; text?: string | null; [key: string]: unknown }>;
};

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function csvCell(value: unknown) {
  const text = value == null ? "" : Array.isArray(value) ? value.join("|") : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function postsCsv(posts: DirectResponse["posts"]) {
  if (!posts.length) return "";
  const columns = ["post_id", "post_url", "published_at", "text", "likes", "replies", "reposts", "quotes", "engagement"];
  return "\ufeff" + [
    columns.join(","),
    ...posts.map((post) => columns.map((column) => csvCell(post[column])).join(",")),
  ].join("\n");
}

export function AnalyzeClient() {
  const [target, setTarget] = useState("");
  const [maxPosts, setMaxPosts] = useState("30");
  const [result, setResult] = useState<DirectResponse | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const username = normalizeUsername(target);
    const count = clampMaxPosts(maxPosts);
    if (!username) {
      setError("請輸入有效的 username 或 Threads 網址");
      return;
    }
    if (count === null) {
      setError("目標篇數需為 30–100 的整數");
      return;
    }

    setError("");
    setResult(null);
    setPending(true);
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, max_posts: count }),
      });
      const payload = (await response.json()) as DirectResponse & { error?: string };
      if (!response.ok) throw new Error(payload.error || "分析失敗，請稍後再試");
      setResult(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "分析失敗，請稍後再試");
    } finally {
      setPending(false);
    }
  }

  const texts = result ? Object.fromEntries(result.posts.map((post) => [post.post_id, String(post.text ?? "")])) : {};

  return (
    <div className="flex flex-col gap-8">
      <form onSubmit={submit} className="flex flex-col gap-4 rounded-2xl border border-[var(--border-soft)] bg-surface p-5 shadow-sm sm:p-6" aria-busy={pending}>
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
          <div className="flex flex-col gap-1.5 text-sm">
            <label htmlFor="direct-target">Threads 帳號或網址</label>
            <input
              id="direct-target"
              className="field"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              placeholder="例如：@zuck 或 threads.com/@zuck"
              autoComplete="off"
              required
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? "direct-error" : "direct-help"}
            />
          </div>
          <div className="flex flex-col gap-1.5 text-sm">
            <label htmlFor="direct-max-posts">分析篇數</label>
            <input
              id="direct-max-posts"
              className="field"
              type="number"
              min={30}
              max={100}
              step={1}
              value={maxPosts}
              onChange={(event) => setMaxPosts(event.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={pending}>
            {pending && <span className="spinner" aria-hidden />}
            {pending ? "分析中…" : "開始分析"}
          </button>
        </div>
        <p id="direct-help" className="text-xs text-muted">
          只讀取公開貼文；分析可能需要 1–3 分鐘，請不要關閉此頁面。
        </p>
        {error && <p id="direct-error" role="alert" className="text-sm text-danger">{error}</p>}
      </form>

      {pending && (
        <div className="rounded-xl border border-[var(--border-soft)] p-5 text-sm text-muted" role="status" aria-live="polite">
          正在啟動瀏覽器、取得貼文並產生報告；此模式沒有資料庫進度紀錄，因此完成前會維持在這個狀態。
        </div>
      )}

      {result && (
        <section className="flex flex-col gap-5" aria-labelledby="direct-result-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-muted">{result.status === "partial" ? "部分完成" : "分析完成"}・取得 {result.job.scraped_count} 篇</p>
              <h2 id="direct-result-heading" className="text-2xl font-semibold">@{result.job.target_username} 分析報告</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary btn-sm" onClick={() => download(`${result.job.target_username}-analysis.json`, JSON.stringify(result, null, 2), "application/json;charset=utf-8")}>下載 JSON</button>
              <button type="button" className="btn-secondary btn-sm" onClick={() => download(`${result.job.target_username}-posts.csv`, postsCsv(result.posts), "text/csv;charset=utf-8")}>下載 CSV</button>
            </div>
          </div>
          <Report result={result.result} texts={texts} />
        </section>
      )}
    </div>
  );
}
