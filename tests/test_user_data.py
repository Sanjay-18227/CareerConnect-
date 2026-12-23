import http.client
import json
import os
import sqlite3
import tempfile
import threading
import time
import unittest
from http.server import ThreadingHTTPServer

import server


class UserDataEndpointTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = server.DB_PATH
        server.DB_PATH = os.path.join(self.temp_dir.name, "user-data.db")
        server.init_db()
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.CareerConnectHandler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.httpd.server_address[1]
        self.tokens = {}
        self.users = {}
        self.create_user("alice")
        self.create_user("bob")

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join()
        server.DB_PATH = self.original_db_path
        self.temp_dir.cleanup()

    def create_user(self, label):
        now = server.utc_timestamp()
        token = "session-" + label
        with server.db() as conn:
            cursor = conn.execute(
                "INSERT INTO users (email, name, phone, role, terms_accepted_at, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (label + "@example.com", label.title(), "5551234567", "student", now, now),
            )
            user_id = cursor.lastrowid
            conn.execute(
                "INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (server.session_token_hash(token), user_id, str(int(time.time()) + 3600)),
            )
        self.tokens[label] = token
        self.users[label] = user_id

    def request(self, method, path, payload=None, user=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        headers = {"Content-Type": "application/json"}
        if user:
            headers["Cookie"] = "%s=%s" % (server.SESSION_COOKIE_NAME, self.tokens[user])
        body = None if payload is None else json.dumps(payload)
        connection.request(method, path, body, headers)
        response = connection.getresponse()
        status, raw = response.status, response.read()
        connection.close()
        try:
            result = json.loads(raw.decode("utf-8")) if raw else None
        except json.JSONDecodeError:
            result = raw
        return status, result

    def test_every_user_data_route_requires_a_session(self):
        checks = [
            ("GET", "/api/me/saved", None),
            ("POST", "/api/me/saved", {"opportunity_id": "job-1"}),
            ("DELETE", "/api/me/saved/job-1", None),
            ("GET", "/api/me/applications", None),
            ("POST", "/api/me/applications", {"title": "Role", "company": "Co"}),
            ("PUT", "/api/me/applications/1", {"status": "applied"}),
            ("DELETE", "/api/me/applications/1", None),
            ("GET", "/api/me/profile-details", None),
            ("PUT", "/api/me/profile-details", {"headline": "Engineer"}),
            ("POST", "/api/me/import-local", {"saved_ids": [], "applications": []}),
            ("GET", "/api/me/summary", None),
            ("GET", "/api/me/recommendations", None),
            ("GET", "/api/me/upcoming-deadlines", None),
        ]
        for method, path, payload in checks:
            with self.subTest(method=method, path=path):
                self.assertEqual(self.request(method, path, payload)[0], 401)

    def test_saved_opportunity_duplicate_is_idempotent_and_private(self):
        self.assertEqual(self.request("POST", "/api/me/saved", {"opportunity_id": "job-1"}, "alice")[0], 200)
        self.assertEqual(self.request("POST", "/api/me/saved", {"opportunity_id": "job-1"}, "alice")[0], 200)
        _, alice_saved = self.request("GET", "/api/me/saved", user="alice")
        _, bob_saved = self.request("GET", "/api/me/saved", user="bob")
        self.assertEqual(len(alice_saved["saved"]), 1)
        self.assertEqual(bob_saved["saved"], [])
        self.assertEqual(self.request("DELETE", "/api/me/saved/job-1", user="bob")[0], 404)
        self.assertEqual(self.request("DELETE", "/api/me/saved/job-1", user="alice")[0], 200)

    def test_application_and_profile_rows_cannot_be_read_or_changed_by_another_user(self):
        status, created = self.request("POST", "/api/me/applications", {
            "opportunity_id": "job-1", "title": "Developer", "company": "Northstar", "status": "saved"
        }, "alice")
        self.assertEqual(status, 201)
        app_id = created["id"]
        _, bob_apps = self.request("GET", "/api/me/applications", user="bob")
        self.assertEqual(bob_apps["applications"], [])
        self.assertEqual(self.request("PUT", "/api/me/applications/%d" % app_id, {"status": "offer"}, "alice")[0], 200)
        self.assertEqual(self.request("PUT", "/api/me/applications/%d" % app_id, {"status": "offer"}, "bob")[0], 404)
        self.assertEqual(self.request("DELETE", "/api/me/applications/%d" % app_id, user="bob")[0], 404)
        self.assertEqual(self.request("PUT", "/api/me/profile-details", {
            "headline": "Backend developer", "skills": ["Python"]
        }, "alice")[0], 200)
        _, bob_profile = self.request("GET", "/api/me/profile-details", user="bob")
        self.assertEqual(bob_profile["profile"]["headline"], "")

    def test_invalid_status_and_oversized_fields_return_400(self):
        self.assertEqual(self.request("POST", "/api/me/applications", {
            "title": "Role", "company": "Co", "status": "pending"
        }, "alice")[0], 400)
        self.assertEqual(self.request("POST", "/api/me/applications", {
            "title": "x" * 201, "company": "Co"
        }, "alice")[0], 400)
        self.assertEqual(self.request("PUT", "/api/me/profile-details", {
            "headline": "x" * 201
        }, "alice")[0], 400)
        self.assertEqual(self.request("PUT", "/api/me/profile-details", {
            "skills": ["x" * 81]
        }, "alice")[0], 400)

    def test_local_import_deduplicates_and_is_one_time(self):
        payload = {
            "saved_ids": ["legacy-1", "legacy-1", "legacy-2"],
            "applications": [
                {"role": "Designer", "company": "Northstar", "status": "Submitted"},
                {"role": "Designer", "company": "Northstar", "status": "Submitted"},
            ],
        }
        status, result = self.request("POST", "/api/me/import-local", payload, "alice")
        self.assertEqual(status, 200)
        self.assertEqual(result["saved"], 2)
        self.assertEqual(result["applications"], 1)
        _, again = self.request("POST", "/api/me/import-local", payload, "alice")
        self.assertTrue(again["already_imported"])
        _, saved = self.request("GET", "/api/me/saved", user="alice")
        _, apps = self.request("GET", "/api/me/applications", user="alice")
        self.assertEqual(len(saved["saved"]), 2)
        self.assertEqual(len(apps["applications"]), 1)
        self.assertEqual(apps["applications"][0]["status"], "applied")

    def test_summary_counts_and_profile_completion(self):
        self.request("POST", "/api/me/saved", {"opportunity_id": "one"}, "alice")
        self.request("POST", "/api/me/applications", {
            "title": "Engineer", "company": "Northstar", "status": "applied"
        }, "alice")
        self.request("POST", "/api/me/applications", {
            "title": "Analyst", "company": "Northstar", "status": "interview"
        }, "alice")
        self.request("PUT", "/api/me/profile-details", {
            "headline": "Candidate", "education": "BSc", "skills": ["Python"],
            "target_role": "Engineer", "resume_summary": "Early career"
        }, "alice")
        status, summary = self.request("GET", "/api/me/summary", user="alice")
        self.assertEqual(status, 200)
        self.assertEqual(summary["saved"], 1)
        self.assertEqual(summary["applications"], 2)
        self.assertEqual(summary["applications_by_status"]["applied"], 1)
        self.assertEqual(summary["applications_by_status"]["interview"], 1)
        self.assertEqual(summary["profile_completion"], 80)

    def test_recommendations_rank_from_own_profile_without_exposing_profile_data(self):
        with server.db() as conn:
            conn.executemany(
                "INSERT INTO opportunities (id, category, title, company, location, skills, application_url, verified, status) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [("python-role", "job", "Python Developer", "Northstar", "Chennai", '["Python", "SQL"]',
                  "https://jobs.example/python", 1, "approved"),
                 ("other-role", "job", "Marketing Associate", "Southwind", "Delhi", '["Marketing"]',
                  "https://jobs.example/marketing", 1, "approved")],
            )
        self.request("PUT", "/api/me/profile-details", {
            "skills": ["Python", "SQL"], "target_role": "Python Developer"
        }, "alice")
        status, result = self.request("GET", "/api/me/recommendations", user="alice")
        self.assertEqual(status, 200)
        self.assertEqual(result["recommendations"][0]["id"], "python-role")
        self.assertGreater(result["recommendations"][0]["score"], 0)
        self.assertEqual(result["recommendations"][0]["matched_skills"], ["Python", "SQL"])
        _, bob_result = self.request("GET", "/api/me/recommendations", user="bob")
        self.assertNotIn("alice@example.com", json.dumps(bob_result))
        self.assertNotIn("Python", json.dumps(bob_result["recommendations"][0]["matched_skills"]))

    def test_upcoming_deadlines_only_returns_owned_saved_or_tracked_rows_in_window(self):
        today = server.datetime.now(server.timezone.utc).date()
        with server.db() as conn:
            for opportunity_id, deadline in (
                ("soon", (today + server.timedelta(days=2)).isoformat()),
                ("later", (today + server.timedelta(days=9)).isoformat()),
                ("expired", (today - server.timedelta(days=1)).isoformat()),
            ):
                conn.execute(
                    "INSERT INTO opportunities (id, category, title, company, deadline, verified, status) "
                    "VALUES (?, 'internship', ?, 'Northstar', ?, 1, 'approved')",
                    (opportunity_id, opportunity_id.title(), deadline),
                )
            conn.execute("INSERT INTO saved_opportunities (user_id, opportunity_id, created_at) VALUES (?, ?, ?)",
                         (self.users["alice"], "soon", server.utc_timestamp()))
            conn.execute(
                "INSERT INTO applications (user_id, opportunity_id, title, company, status, updated_at) "
                "VALUES (?, ?, ?, ?, 'applied', ?)",
                (self.users["alice"], "later", "Later", "Northstar", server.utc_timestamp()),
            )
            conn.execute("INSERT INTO saved_opportunities (user_id, opportunity_id, created_at) VALUES (?, ?, ?)",
                         (self.users["bob"], "soon", server.utc_timestamp()))
        status, result = self.request("GET", "/api/me/upcoming-deadlines", user="alice")
        self.assertEqual(status, 200)
        self.assertEqual([item["id"] for item in result["deadlines"]], ["soon"])
        bob_status, bob_result = self.request("GET", "/api/me/upcoming-deadlines", user="bob")
        self.assertEqual(bob_status, 200)
        self.assertEqual(bob_result["deadlines"][0]["id"], "soon")
        self.assertEqual(self.request("GET", "/api/me/upcoming-deadlines")[0], 401)

    def test_deleting_user_cascades_user_data(self):
        self.request("POST", "/api/me/saved", {"opportunity_id": "one"}, "alice")
        self.request("POST", "/api/me/applications", {
            "title": "Engineer", "company": "Northstar"
        }, "alice")
        self.request("PUT", "/api/me/profile-details", {"headline": "Candidate"}, "alice")
        self.request("POST", "/api/me/import-local", {"saved_ids": [], "applications": []}, "alice")
        with server.db() as conn:
            conn.execute("DELETE FROM users WHERE id=?", (self.users["alice"],))
            for table in ("saved_opportunities", "applications", "user_profile_details", "user_data_imports"):
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM " + table).fetchone()[0], 0)

    def test_user_data_migration_is_idempotent(self):
        server.init_db()
        server.init_db()
        with server.db() as conn:
            versions = conn.execute("SELECT version FROM schema_migrations ORDER BY version").fetchall()
            self.assertEqual([row["version"] for row in versions], [1, 2])
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='applications'").fetchone()[0], 1)


if __name__ == "__main__":
    unittest.main()
