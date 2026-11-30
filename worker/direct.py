"""單次分析模式：在記憶體中執行，不使用 Supabase 或其他資料庫。"""
from __future__ import annotations

import copy
import uuid
from typing import Any

from worker.config import Settings
from worker.db import now_iso
from worker.pipeline import run_job
from worker.stages import default_stages


class MemoryStore:
    """僅供單次請求使用的 JobStore；請求結束後資料即釋放。"""

    def __init__(self, job: dict[str, Any]):
        self.jobs = {job["id"]: job}
        self.posts: dict[tuple[str, str], dict[str, Any]] = {}
        self.results: dict[str, dict[str, Any]] = {}
        self.logs: list[dict[str, str]] = []

    def get_job(self, job_id: str) -> dict | None:
        job = self.jobs.get(job_id)
        return copy.deepcopy(job) if job else None

    def claim_job(self, job_id: str) -> dict | None:
        job = self.jobs.get(job_id)
        if not job or job["status"] != "queued":
            return None
        job.update(status="scraping", attempt=job.get("attempt", 0) + 1)
        return copy.deepcopy(job)

    def claim_next(self) -> dict | None:
        for job in self.jobs.values():
            if job["status"] == "queued":
                return self.claim_job(job["id"])
        return None

    def update_job(self, job_id: str, **fields: Any) -> None:
        self.jobs[job_id].update(fields)

    def set_status(self, job_id: str, status: str, **fields: Any) -> bool:
        job = self.jobs.get(job_id)
        if not job or job["status"] == "cancelled":
            return False
        job.update(status=status, **fields)
        return True

    def log(self, job: dict, level: str, step: str, message: str) -> None:
        self.logs.append({"job_id": job["id"], "level": level, "step": step, "message": message})

    def upsert_posts(self, rows: list[dict]) -> None:
        for row in rows:
            self.posts[(row["job_id"], row["post_id"])] = copy.deepcopy(row)

    def list_posts(self, job_id: str) -> list[dict]:
        return [copy.deepcopy(row) for (jid, _), row in self.posts.items() if jid == job_id]

    def save_results(self, row: dict) -> None:
        self.results[row["job_id"]] = copy.deepcopy(row)

    def reset_zombies(self) -> int:
        return 0

    def mark_crashed(self, job_id: str, run_url: str = "") -> bool:
        return self.set_status(job_id, "failed", error_code="WORKER_CRASHED", error_message="分析服務執行失敗")


def analyze_username(username: str, max_posts: int, settings: Settings) -> dict[str, Any]:
    """爬取並分析一個帳號，回傳可直接送給 Web API 的 JSON 形狀。"""
    job = {
        "id": str(uuid.uuid4()),
        "user_id": "direct",
        "target_username": username,
        "max_posts": max_posts,
        "status": "queued",
        "scraped_count": 0,
        "attempt": 0,
        "error_code": None,
        "error_message": None,
        "account_meta": None,
        "scrape_mode": None,
        "started_at": None,
        "finished_at": None,
    }
    store = MemoryStore(job)
    claimed = store.claim_job(job["id"])
    if claimed is None:
        raise RuntimeError("無法建立單次分析任務")

    scrape, clean, analyze = default_stages(settings)
    status = run_job(store, claimed, scrape=scrape, clean=clean, analyze=analyze)
    final_job = store.get_job(job["id"]) or job
    result = store.results.get(job["id"])
    if result is not None:
        result = {**result, "job_id": job["id"], "created_at": now_iso()}

    return {
        "status": status,
        "job": final_job,
        "result": result,
        "posts": store.list_posts(job["id"]),
    }
