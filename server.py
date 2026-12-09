import csv
from contextlib import contextmanager
import io
import json
import os
import sqlite3
import threading
import time
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("CAREERCONNECT_DB", os.path.join(ROOT, "careerconnect.db"))
ADMIN_TOKEN = os.environ.get("CAREERCONNECT_ADMIN_TOKEN", "")


@contextmanager
def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init_db():
    with db() as conn:
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS companies (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            slug TEXT UNIQUE,
            description TEXT,
            industry TEXT,
            website TEXT,
            headquarters TEXT,
            careers_url TEXT,
            logo_url TEXT,
            verified INTEGER DEFAULT 0,
            source_url TEXT,
            last_verified_at TEXT
        );
        CREATE TABLE IF NOT EXISTS startups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            slug TEXT UNIQUE,
            description TEXT,
            industry TEXT,
            stage TEXT,
            location TEXT,
            website TEXT,
            careers_url TEXT,
            hiring INTEGER DEFAULT 0,
            verified INTEGER DEFAULT 0,
            source_url TEXT,
            last_verified_at TEXT
        );
        CREATE TABLE IF NOT EXISTS opportunities (
            id TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            title TEXT NOT NULL,
            company TEXT,
            company_id INTEGER,
            location TEXT,
            work_mode TEXT,
            experience TEXT,
            employment_type TEXT,
            salary_label TEXT,
            salary_min INTEGER,
            description TEXT,
            application_url TEXT,
            posting_date TEXT,
            deadline TEXT,
            skills TEXT,
            source_name TEXT,
            source_url TEXT,
            verified INTEGER DEFAULT 0,
            status TEXT DEFAULT 'pending',
            last_verified_at TEXT
        );
        """)


def json_bytes(payload, status=200):
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    return status, body


def row_dict(row):
    item = dict(row)
    if "skills" in item and isinstance(item["skills"], str):
        try:
            item["skills"] = json.loads(item["skills"])
        except Exception:
            item["skills"] = [s.strip() for s in item["skills"].split(",") if s.strip()]
    return item


def authorized(headers):
    auth = headers.get("Authorization", "")
    return bool(ADMIN_TOKEN) and auth == "Bearer " + ADMIN_TOKEN


def slugify(value):
    return "-".join(urllib.parse.unquote(str(value)).lower().split())


def dedupe_key(item):
    return (item.get("application_url") or item.get("source_url") or "").strip().lower() or (
        (item.get("title") or "").strip().lower() + "|" +
        (item.get("company") or "").strip().lower() + "|" +
        (item.get("location") or "").strip().lower()
    )


def sync_remotive():
    url = "https://remotive.com/api/remote-jobs"
    request = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "CareerConnect/1.0"})
    with urllib.request.urlopen(request, timeout=20) as response:
        payload = json.loads(response.read().decode("utf-8"))

    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    imported = 0
    seen = set()
    with db() as conn:
        for raw in payload.get("jobs", [])[:100]:
            application_url = raw.get("url") or ""
            title = raw.get("title") or "Untitled"
            item = {
                "id": "remotive-" + str(raw.get("id")),
                "category": "internship" if "intern" in title.lower() else "job",
                "title": title,
                "company": raw.get("company_name") or "",
                "location": raw.get("candidate_required_location") or "Remote",
                "work_mode": "Remote",
                "experience": "",
                "employment_type": raw.get("job_type") or "Full-time",
                "salary_label": raw.get("salary") or "",
                "salary_min": None,
                "description": raw.get("description") or "",
                "application_url": application_url,
                "posting_date": raw.get("publication_date") or "",
                "deadline": "",
                "skills": json.dumps(raw.get("tags") or []),
                "source_name": "Remotive",
                "source_url": application_url,
                "verified": 1,
                "status": "approved",
                "last_verified_at": now,
            }
            key = dedupe_key(item)
            if key in seen:
                continue
            seen.add(key)
            conn.execute("""
                INSERT INTO opportunities (
                    id, category, title, company, location, work_mode, experience,
                    employment_type, salary_label, salary_min, description,
                    application_url, posting_date, deadline, skills, source_name,
                    source_url, verified, status, last_verified_at
                ) VALUES (
                    :id, :category, :title, :company, :location, :work_mode, :experience,
                    :employment_type, :salary_label, :salary_min, :description,
                    :application_url, :posting_date, :deadline, :skills, :source_name,
                    :source_url, :verified, :status, :last_verified_at
                )
                ON CONFLICT(id) DO UPDATE SET
                    category=excluded.category, title=excluded.title, location=excluded.location,
                    salary_label=excluded.salary_label, description=excluded.description,
                    application_url=excluded.application_url,
                    posting_date=excluded.posting_date, skills=excluded.skills,
                    source_url=excluded.source_url, verified=excluded.verified,
                    last_verified_at=excluded.last_verified_at
            """, item)
            imported += 1
    return imported


class CareerConnectHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def send_json(self, payload, status=200):
        status_code, body = json_bytes(payload, status)
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        params = urllib.parse.parse_qs(parsed.query)
        if path == "/api/status":
            return self.send_json({"ok": True, "admin_configured": bool(ADMIN_TOKEN)})
        if path == "/api/jobs":
            return self.api_opportunities("job", params)
        if path == "/api/internships":
            return self.api_opportunities("internship", params)
        if path == "/api/companies":
            with db() as conn:
                rows = conn.execute("SELECT * FROM companies WHERE verified=1 ORDER BY name").fetchall()
            return self.send_json([row_dict(r) for r in rows])
        if path == "/api/startups":
            with db() as conn:
                rows = conn.execute("SELECT * FROM startups WHERE verified=1 ORDER BY name").fetchall()
            return self.send_json([row_dict(r) for r in rows])
        if path == "/api/admin":
            if not authorized(self.headers):
                return self.send_json({"error": "Admin authorization required"}, 401)
            with db() as conn:
                data = {
                    "companies": [row_dict(r) for r in conn.execute("SELECT * FROM companies ORDER BY name").fetchall()],
                    "startups": [row_dict(r) for r in conn.execute("SELECT * FROM startups ORDER BY name").fetchall()],
                    "opportunities": [row_dict(r) for r in conn.execute("SELECT * FROM opportunities ORDER BY posting_date DESC").fetchall()],
                }
            return self.send_json(data)
        return super().do_GET()

    def api_opportunities(self, category, params):
        q = (params.get("q", [""])[0]).lower()
        location = (params.get("location", [""])[0]).lower()
        with db() as conn:
            rows = conn.execute(
                "SELECT * FROM opportunities WHERE category=? AND status='approved' AND verified=1 ORDER BY posting_date DESC",
                (category,)
            ).fetchall()
        result = []
        for row in rows:
            item = row_dict(row)
            searchable = " ".join([
                item.get("title", ""), item.get("company", ""), item.get("category", ""),
                item.get("location", ""), " ".join(item.get("skills", []))
            ]).lower()
            if q and q not in searchable:
                continue
            if location and location not in searchable:
                continue
            result.append(item)
        return self.send_json(result)

    def read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if not length:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/admin/import-csv":
            if not authorized(self.headers):
                return self.send_json({"error": "Admin authorization required"}, 401)
            payload = self.read_json()
            text = payload.get("csv", "")
            reader = csv.DictReader(io.StringIO(text))
            required_columns = {"category", "title", "company", "application_url", "source_url"}
            if not reader.fieldnames or not required_columns.issubset(set(reader.fieldnames)):
                return self.send_json({"error": "CSV must include category, title, company, application_url, and source_url columns"}, 400)
            imported = 0
            errors = []
            with db() as conn:
                for row_number, raw in enumerate(reader, start=2):
                    category = (raw.get("category") or "job").strip().lower()
                    if category not in ("job", "internship"):
                        errors.append("Row %d: category must be job or internship" % row_number)
                        continue
                    title = (raw.get("title") or "").strip()
                    company = (raw.get("company") or "").strip()
                    application_url = (raw.get("application_url") or "").strip()
                    source_url = (raw.get("source_url") or "").strip()
                    if not title or not company:
                        errors.append("Row %d: title and company are required" % row_number)
                        continue
                    if not application_url.startswith("https://") or not source_url.startswith("https://"):
                        errors.append("Row %d: application_url and source_url must use HTTPS" % row_number)
                        continue
                    opportunity_id = "csv-" + slugify(raw.get("title", "") + "-" + raw.get("company", "") + "-" + raw.get("location", "")) + "-" + str(imported)
                    skills = [s.strip() for s in (raw.get("skills") or "").split("|") if s.strip()]
                    if conn.execute("SELECT 1 FROM opportunities WHERE application_url=? OR source_url=?", (application_url, source_url)).fetchone():
                        errors.append("Row %d: opportunity source or application URL already exists" % row_number)
                        continue
                    conn.execute("""
                        INSERT OR REPLACE INTO opportunities (
                            id, category, title, company, location, work_mode, experience,
                            employment_type, salary_label, salary_min, description,
                            application_url, posting_date, deadline, skills, source_name,
                            source_url, verified, status, last_verified_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CSV import', ?, 1, 'pending', ?)
                    """, (
                        opportunity_id, category, title, company,
                        raw.get("location"), raw.get("work_mode"), raw.get("experience"),
                        raw.get("employment_type"), raw.get("salary_label"),
                        int(raw["salary_min"]) if str(raw.get("salary_min", "")).isdigit() else None,
                        raw.get("description"), application_url, raw.get("posting_date"),
                        raw.get("deadline"), json.dumps(skills), source_url,
                        time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                    ))
                    imported += 1
            return self.send_json({"imported": imported, "errors": errors})
        if parsed.path == "/api/admin/refresh":
            if not authorized(self.headers):
                return self.send_json({"error": "Admin authorization required"}, 401)
            try:
                imported = sync_remotive()
                return self.send_json({"imported": imported, "source": "Remotive"})
            except Exception as error:
                return self.send_json({"error": str(error)}, 502)
        if parsed.path == "/api/admin/verify":
            if not authorized(self.headers):
                return self.send_json({"error": "Admin authorization required"}, 401)
            payload = self.read_json()
            with db() as conn:
                conn.execute("UPDATE opportunities SET status='approved', verified=1, last_verified_at=? WHERE id=?",
                             (time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), payload.get("id")))
            return self.send_json({"ok": True})
        if parsed.path == "/api/admin/reject":
            if not authorized(self.headers):
                return self.send_json({"error": "Admin authorization required"}, 401)
            payload = self.read_json()
            with db() as conn:
                conn.execute("UPDATE opportunities SET status='rejected', verified=0 WHERE id=?", (payload.get("id"),))
            return self.send_json({"ok": True})
        return self.send_json({"error": "Not found"}, 404)

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/admin/opportunities/"):
            if not authorized(self.headers):
                return self.send_json({"error": "Admin authorization required"}, 401)
            opportunity_id = urllib.parse.unquote(parsed.path.rsplit("/", 1)[-1])
            payload = self.read_json()
            fields = ("title", "company", "location", "work_mode", "experience", "employment_type",
                      "salary_label", "description", "application_url", "posting_date", "deadline",
                      "source_url", "status")
            values = {field: payload.get(field) for field in fields if field in payload}
            if not values:
                return self.send_json({"error": "No editable fields supplied"}, 400)
            assignments = ", ".join(field + "=?" for field in values)
            args = list(values.values()) + [opportunity_id]
            with db() as conn:
                conn.execute("UPDATE opportunities SET " + assignments + " WHERE id=?", args)
            return self.send_json({"ok": True})
        return self.send_json({"error": "Not found"}, 404)


def start_refresh_loop():
    def run():
        while True:
            try:
                sync_remotive()
            except Exception:
                pass
            time.sleep(6 * 60 * 60)
    threading.Thread(target=run, daemon=True).start()


if __name__ == "__main__":
    init_db()
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "127.0.0.1")
    try:
        sync_remotive()
    except Exception:
        pass
    start_refresh_loop()
    print("CareerConnect server running at http://127.0.0.1:%d" % port)
    ThreadingHTTPServer((host, port), CareerConnectHandler).serve_forever()
