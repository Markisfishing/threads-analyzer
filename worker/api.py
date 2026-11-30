"""供 Vercel 前端呼叫的無資料庫分析 API。"""
from __future__ import annotations

import hmac
import json
import logging
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
from urllib.parse import urlparse

from worker.config import load_settings
from worker.direct import analyze_username

log = logging.getLogger("worker.api")
ANALYZE_LOCK = Lock()
USERNAME_RE = re.compile(r"^[a-z0-9._]{1,30}$")


def normalize_username(value: object) -> str | None:
    value = str(value or "").strip()
    match = re.match(r"^(?:https?://)?(?:www\.)?threads\.(?:com|net)/@([^/?#\s]+)(?:/[^?#\s]*)?(?:[?#].*)?$", value, re.I)
    if match:
        value = match.group(1)
    elif "/" in value or ":" in value:
        return None
    value = value.removeprefix("@").lower()
    return value if USERNAME_RE.fullmatch(value) else None


def json_bytes(payload: dict) -> bytes:
    return json.dumps(payload, ensure_ascii=False, default=str).encode("utf-8")


class Handler(BaseHTTPRequestHandler):
    server_version = "ThreadsAnalyzerAPI/1.0"

    def _send(self, status: int, payload: dict) -> None:
        body = json_bytes(payload)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self) -> bool:
        expected = os.environ.get("ANALYZER_API_TOKEN", "").strip()
        if not expected:
            return True
        actual = self.headers.get("Authorization", "")
        return hmac.compare_digest(actual, f"Bearer {expected}")

    def do_GET(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        if urlparse(self.path).path == "/health":
            self._send(200, {"ok": True})
            return
        self._send(404, {"error": "找不到 API 路徑"})

    def do_POST(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        if urlparse(self.path).path != "/analyze":
            self._send(404, {"error": "找不到 API 路徑"})
            return
        if not self._authorized():
            self._send(401, {"error": "未授權的分析請求"})
            return
        if not ANALYZE_LOCK.acquire(blocking=False):
            self._send(429, {"error": "目前已有分析進行中，請稍後再試"})
            return

        try:
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = 0
            if length <= 0 or length > 64 * 1024:
                self._send(400, {"error": "請求內容大小不正確"})
                return
            try:
                body = json.loads(self.rfile.read(length))
            except (json.JSONDecodeError, UnicodeDecodeError):
                self._send(400, {"error": "請求必須是 JSON"})
                return

            username = normalize_username(body.get("username")) if isinstance(body, dict) else None
            max_posts = body.get("max_posts", 30) if isinstance(body, dict) else 30
            if username is None:
                self._send(400, {"error": "請輸入有效的 username 或 Threads 網址"})
                return
            if isinstance(max_posts, bool) or not isinstance(max_posts, int) or not 30 <= max_posts <= 100:
                self._send(400, {"error": "目標篇數需為 30–100 的整數"})
                return

            log.info("開始單次分析 @%s（目標 %d 篇）", username, max_posts)
            data = analyze_username(username, max_posts, load_settings())
            if data["result"] is None:
                job = data["job"]
                self._send(422, {
                    "error": job.get("error_message") or "分析失敗，請稍後再試",
                    "code": job.get("error_code"),
                    "status": data["status"],
                })
                return
            self._send(200, data)
        except Exception:  # noqa: BLE001 - API 邊界統一回傳錯誤，詳細內容寫 log
            log.exception("單次分析發生未預期錯誤")
            self._send(500, {"error": "分析服務發生錯誤，請稍後再試"})
        finally:
            ANALYZE_LOCK.release()

    def log_message(self, fmt: str, *args) -> None:
        log.info("%s - %s", self.address_string(), fmt % args)


def serve(host: str | None = None, port: int | None = None) -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    bind_host = host or os.environ.get("ANALYZER_API_HOST", "0.0.0.0")
    # Render 等平台會以 PORT 指定對外監聽埠；本機／Docker 才使用 ANALYZER_API_PORT。
    bind_port = port or int(os.environ.get("PORT") or os.environ.get("ANALYZER_API_PORT", "8000"))
    server = ThreadingHTTPServer((bind_host, bind_port), Handler)
    log.info("分析 API 啟動：http://%s:%d", bind_host, bind_port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log.info("分析 API 結束")
    finally:
        server.server_close()
