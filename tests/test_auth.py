import json
import os
import sqlite3
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from unittest.mock import patch

import requests
import server


class AuthenticationEndpointTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = server.DB_PATH
        server.DB_PATH = os.path.join(self.temp_dir.name, "test.db")
        server.init_db()
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.CareerConnectHandler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = "http://127.0.0.1:%d" % self.httpd.server_address[1]
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor())

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join()
        server.DB_PATH = self.original_db_path
        self.temp_dir.cleanup()

    def request(self, path, method="GET", payload=None):
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            self.base_url + path,
            data=data,
            method=method,
            headers={"Content-Type": "application/json"},
        )
        try:
            response = self.opener.open(request)
        except urllib.error.HTTPError as error:
            status = error.code
            body = error.read()
            error.close()
        else:
            status = response.status
            body = response.read()
            response.close()
        return status, json.loads(body.decode("utf-8"))

    def test_external_database_seeds_catalog_without_local_accounts(self):
        source_path = os.path.join(self.temp_dir.name, "catalog.db")
        source = sqlite3.connect(source_path)
        try:
            with source:
                source.executescript("""
                    CREATE TABLE companies (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
                    CREATE TABLE startups (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
                    CREATE TABLE opportunities (id TEXT PRIMARY KEY, category TEXT NOT NULL, title TEXT NOT NULL);
                    CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL);
                    INSERT INTO companies (id, name) VALUES (17, 'Public company');
                    INSERT INTO users (id, email) VALUES (1, 'private@example.com');
                """)
        finally:
            source.close()

        server.DB_PATH = os.path.join(self.temp_dir.name, "railway.db")
        server.init_db(
            seed_external_catalog=True,
            catalog_source_path=source_path,
        )

        with server.db() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM users").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM auth_sessions").fetchone()[0], 0)
            company = conn.execute("SELECT id, name FROM companies").fetchone()
            self.assertEqual(tuple(company), (17, "Public company"))

    def test_password_registration_login_and_logout_share_server_session(self):
        payload = {
            "name": "Test User",
            "email": "test@example.com",
            "phone": "+1 555 123 4567",
            "role": "student",
            "date_of_birth": "2000-05-14",
            "gender": "female",
            "password": "secure-password",
            "terms_accepted": True,
        }
        status, response = self.request("/api/auth/register", "POST", payload)
        self.assertEqual(status, 201)
        self.assertEqual(response["user"]["role"], "student")
        self.assertEqual(self.request("/api/auth/me")[0], 200)
        profile_status, profile_response = self.request("/api/auth/profile", "POST", {
            "name": "Test User",
            "email": "test@example.com",
            "phone": "+1 555 123 4567",
            "location": "Chennai",
            "address": "123 Anna Salai, Chennai, Tamil Nadu",
            "location_accuracy": "Coordinates: 13.082680, 80.270718 (accuracy within 20 m)",
        })
        self.assertEqual(profile_status, 200)
        self.assertEqual(profile_response["user"]["location"], "Chennai")
        self.assertEqual(profile_response["user"]["address"], "123 Anna Salai, Chennai, Tamil Nadu")
        self.assertEqual(self.request("/api/auth/register", "POST", payload)[0], 409)

        self.assertEqual(self.request("/api/auth/logout", "POST", {})[0], 200)
        self.assertEqual(self.request("/api/auth/me")[0], 401)
        self.assertEqual(
            self.request("/api/auth/login", "POST", {
                "email": "test@example.com",
                "password": "secure-password",
            })[0],
            200,
        )
        self.assertEqual(self.request("/api/auth/me")[0], 200)
        self.assertEqual(
            self.request("/api/auth/login", "POST", {
                "email": "test@example.com",
                "password": "incorrect-password",
            })[0],
            401,
        )

    def test_registration_accepts_configured_roles_and_rejects_unknown_role(self):
        for index, role in enumerate(server.ACCOUNT_ROLES):
            status, response = self.request("/api/auth/register", "POST", {
                "name": "Role User",
                "email": "role%d@example.com" % index,
                "phone": "5551234567",
                "role": role,
                "date_of_birth": "1998-08-20",
                "gender": "male",
                "password": "secure-password",
                "terms_accepted": True,
            })
            self.assertEqual(status, 201)
            self.assertEqual(response["user"]["role"], role)

        status, response = self.request("/api/auth/register", "POST", {
            "name": "Invalid Role",
            "email": "invalid-role@example.com",
            "phone": "5551234567",
            "role": "admin",
            "date_of_birth": "1998-08-20",
            "gender": "male",
            "password": "secure-password",
            "terms_accepted": True,
        })
        self.assertEqual(status, 400)
        self.assertIn("account role", response["error"])

    def test_google_email_linking_requires_verified_matching_email(self):
        now = server.utc_timestamp()
        with server.db() as conn:
            conn.execute(
                "INSERT INTO users (email, name, phone, role, password_hash, terms_accepted_at, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                ("match@example.com", "Match User", "5551234567", "student",
                 server.hash_password("password123"), now, now),
            )
            with self.assertRaises(PermissionError):
                server.resolve_google_account(
                    conn, "google-subject", "match@example.com", False
                )
            self.assertIsNone(conn.execute(
                "SELECT google_sub FROM users WHERE email=?",
                ("match@example.com",),
            ).fetchone()["google_sub"])

            linked = server.resolve_google_account(
                conn, "google-subject", "MATCH@example.com", True
            )
            self.assertEqual(linked["email"], "match@example.com")
            self.assertEqual(conn.execute(
                "SELECT google_sub FROM users WHERE email=?",
                ("match@example.com",),
            ).fetchone()["google_sub"], "google-subject")

    def google_session(self):
        state = "test-state"
        nonce = "test-nonce"
        token = "test-session-token"
        with server.db() as conn:
            conn.execute(
                "INSERT INTO auth_sessions (token_hash, expires_at, oauth_state, oauth_nonce) "
                "VALUES (?, ?, ?, ?)",
                (server.session_token_hash(token), str(int(time.time()) + 600), state, nonce),
            )
        client = requests.Session()
        client.cookies.set(server.SESSION_COOKIE_NAME, token, domain="127.0.0.1", path="/")
        return client, state, nonce

    def post_mocked_google_callback(self, client, state, claims):
        with (
            patch.object(server, "GOOGLE_CLIENT_ID", "test-client-id"),
            patch.object(server, "GOOGLE_CLIENT_SECRET", "test-client-secret"),
            patch.object(server, "OAuth2Session") as oauth_session,
            patch.object(server.id_token, "verify_oauth2_token", return_value=claims),
        ):
            oauth_session.return_value.fetch_token.return_value = {"id_token": "mock-id-token"}
            return client.get(
                self.base_url + "/auth/google/callback",
                params={"state": state, "code": "mock-code"},
                allow_redirects=False,
            )

    def test_google_callback_links_verified_match_and_issues_session(self):
        now = server.utc_timestamp()
        with server.db() as conn:
            conn.execute(
                "INSERT INTO users (email, name, phone, role, password_hash, terms_accepted_at, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                ("match@example.com", "Match User", "5551234567", "student",
                 server.hash_password("password123"), now, now),
            )
        client, state, nonce = self.google_session()
        response = self.post_mocked_google_callback(client, state, {
            "sub": "google-subject",
            "email": "match@example.com",
            "email_verified": True,
            "name": "Match User",
            "nonce": nonce,
        })

        self.assertEqual(response.status_code, 303)
        self.assertEqual(response.headers["Location"], "/dashboard.html")
        profile = client.get(self.base_url + "/api/auth/me")
        self.assertEqual(profile.status_code, 200)
        self.assertEqual(profile.json()["user"]["email"], "match@example.com")
        with server.db() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM users").fetchone()[0], 1)
            self.assertEqual(conn.execute(
                "SELECT google_sub FROM users WHERE email=?",
                ("match@example.com",),
            ).fetchone()["google_sub"], "google-subject")

    def test_google_callback_rejects_unverified_match(self):
        now = server.utc_timestamp()
        with server.db() as conn:
            conn.execute(
                "INSERT INTO users (email, name, phone, role, password_hash, terms_accepted_at, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                ("match@example.com", "Match User", "5551234567", "student",
                 server.hash_password("password123"), now, now),
            )
        client, state, nonce = self.google_session()
        response = self.post_mocked_google_callback(client, state, {
            "sub": "google-subject",
            "email": "match@example.com",
            "email_verified": False,
            "name": "Match User",
            "nonce": nonce,
        })

        self.assertEqual(response.status_code, 403)
        with server.db() as conn:
            self.assertIsNone(conn.execute(
                "SELECT google_sub FROM users WHERE email=?",
                ("match@example.com",),
            ).fetchone()["google_sub"])

    def test_new_google_account_requires_profile_completion(self):
        client, state, nonce = self.google_session()
        response = self.post_mocked_google_callback(client, state, {
            "sub": "new-google-subject",
            "email": "new@example.com",
            "email_verified": True,
            "name": "New User",
            "nonce": nonce,
        })
        self.assertEqual(response.status_code, 303)
        self.assertEqual(response.headers["Location"], "/register.html?google=complete")
        pending = client.get(self.base_url + "/api/auth/google/pending")
        self.assertEqual(pending.status_code, 200)
        self.assertEqual(pending.json()["email"], "new@example.com")

        completion = client.post(self.base_url + "/api/auth/google/complete", json={
            "name": "New User",
            "phone": "5551234567",
            "role": "professor",
            "date_of_birth": "1995-03-12",
            "gender": "male",
            "terms_accepted": True,
        })
        self.assertEqual(completion.status_code, 201)
        completed_user = client.get(self.base_url + "/api/auth/me").json()["user"]
        self.assertEqual(completed_user["email"], "new@example.com")
        self.assertEqual(completed_user["role"], "professor")


if __name__ == "__main__":
    unittest.main()
