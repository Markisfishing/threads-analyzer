import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/app/Logo";
import { AnalyzeClient } from "./AnalyzeClient";

export const metadata: Metadata = {
  title: "單次分析｜Threads Analyzer",
  description: "不需登入與資料庫，直接分析 Threads 公開帳號近期貼文。",
};

export default function AnalyzePage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8 sm:py-12">
      <header className="flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2 font-semibold" aria-label="回到首頁">
          <Logo className="size-8" />
          Threads Analyzer
        </Link>
        <Link href="/" className="link text-sm">
          回首頁
        </Link>
      </header>
      <section className="flex flex-col gap-3">
        <p className="text-sm font-medium text-accent">不需登入・不保存資料</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">單次分析 Threads 帳號</h1>
        <p className="max-w-2xl leading-7 text-[var(--ink-2)]">
          分析完成後直接在本頁查看報告。資料只在這次請求中處理，不會寫入 Supabase，也不會建立歷史任務。
        </p>
      </section>
      <AnalyzeClient />
    </main>
  );
}
