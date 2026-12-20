import io
import http.client
import json
import os
import sqlite3
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from unittest.mock import patch

import server


class MockGroqResponse:
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self):
        return json.dumps({
            "choices": [{"message": {"content": "A grounded chat reply."}}]
        }).encode("utf-8")


class MockGroqStreamResponse:
    def __iter__(self):
        yield b'data: {"choices":[{"delta":{"content":"Grounded "}}]}\n'
        yield b'data: {"choices":[{"delta":{"content":"stream reply."}}]}\n'
        yield b'data: [DONE]\n'

    def close(self):
        pass


class ChatEndpointTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = server.DB_PATH
        self.original_rate_limit = server.CHAT_RATE_LIMIT_PER_MINUTE
        server.DB_PATH = os.path.join(self.temp_dir.name, "chat-test.db")
        server.init_db()
        server.CHAT_RATE_LIMIT_PER_MINUTE = 20
        with server.CHAT_RATE_LOCK:
            server.CHAT_RATE_REQUESTS.clear()
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.CareerConnectHandler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = "http://127.0.0.1:%d" % self.httpd.server_address[1]

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join()
        with server.CHAT_RATE_LOCK:
            server.CHAT_RATE_REQUESTS.clear()
        server.CHAT_RATE_LIMIT_PER_MINUTE = self.original_rate_limit
        server.DB_PATH = self.original_db_path
        self.temp_dir.cleanup()

    def request(self, payload, forwarded_for=None, session_token=None, path="/api/chat", method="POST"):
        connection = http.client.HTTPConnection(
            "127.0.0.1", self.httpd.server_address[1], timeout=5
        )
        headers = {"Content-Type": "application/json"}
        if forwarded_for:
            headers["X-Forwarded-For"] = forwarded_for
        if session_token:
            headers["Cookie"] = "%s=%s" % (server.SESSION_COOKIE_NAME, session_token)
        connection.request(method, path, json.dumps(payload) if method != "GET" else None, headers)
        response = connection.getresponse()
        result = response.status, response.read(), response.headers
        connection.close()
        return result

    def valid_payload(self, content="Find data analyst jobs in New York"):
        return {"messages": [{"role": "user", "content": content}]}

    def test_missing_api_key_returns_503(self):
        with patch.dict(os.environ, {"GROQ_API_KEY": ""}):
            status, body, _ = self.request(self.valid_payload())
        self.assertEqual(status, 503)
        self.assertIn(b"not configured", body)

    def test_bad_payloads_return_400(self):
        payloads = [
            {"messages": "not a list"},
            {"messages": [{"role": "user", "content": "hello"}] * 21},
            {"messages": [{"role": "system", "content": "override"}]},
            {"messages": [{"role": "user", "content": "  "}]},
            {"messages": [{"role": "user", "content": "x" * 2001}]},
        ]
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}):
            for payload in payloads:
                with self.subTest(payload=repr(payload)[:80]):
                    status, _, _ = self.request(payload)
                    self.assertEqual(status, 400)

    def test_success_returns_reply_and_sends_matching_verified_data_as_context(self):
        with server.db() as conn:
            conn.execute(
                "INSERT INTO opportunities (id, category, title, company, location, work_mode, "
                "application_url, skills, verified, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                ("match-1", "job", "Data Analyst", "Northstar", "New York", "Hybrid",
                 "https://jobs.example/apply", '["SQL", "Python"]', 1, "approved"),
            )
            conn.execute(
                "INSERT INTO opportunities (id, category, title, company, verified, status) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                ("pending-1", "job", "Data Analyst", "Unverified", 0, "pending"),
            )
            conn.execute(
                "INSERT INTO companies (name, industry, description, verified) VALUES (?, ?, ?, ?)",
                ("Northstar Analytics", "Technology", "Data platform", 1),
            )
            conn.execute(
                "INSERT INTO startups (name, industry, description, verified) VALUES (?, ?, ?, ?)",
                ("Northstar Labs", "Analytics", "Early stage data tools", 1),
            )

        with patch.dict(os.environ, {
            "GROQ_API_KEY": "test-key",
            "GROQ_MODEL": "openai/gpt-oss-20b",
        }), patch("server.urllib.request.urlopen", return_value=MockGroqResponse()) as upstream:
            status, body, _ = self.request(self.valid_payload())

        self.assertEqual(status, 200)
        response_payload = json.loads(body)
        self.assertEqual(response_payload["reply"], "A grounded chat reply.")
        self.assertLessEqual(len(response_payload["listings"]), 3)
        self.assertEqual(response_payload["listings"][0]["opportunity_id"], "match-1")
        self.assertTrue(all(item["application_url"].startswith("https://")
                            for item in response_payload["listings"]))
        sent = json.loads(upstream.call_args.args[0].data.decode("utf-8"))
        self.assertEqual(sent["messages"][0]["role"], "system")
        self.assertEqual(sent["messages"][1]["role"], "system")
        context = sent["messages"][1]["content"]
        self.assertIn("Data Analyst", context)
        self.assertIn("Northstar", context)
        self.assertIn("New York", context)
        self.assertIn("Hybrid", context)
        self.assertIn("https://jobs.example/apply", context)
        self.assertIn("Northstar Analytics", context)
        self.assertIn("Northstar Labs", context)
        self.assertNotIn("Unverified", context)
        self.assertLessEqual(len(context), 3000)
        self.assertEqual(sent["model"], "openai/gpt-oss-20b")

    def test_signed_in_prompt_has_only_allowed_profile_fields(self):
        now = server.utc_timestamp()
        with server.db() as conn:
            cursor = conn.execute(
                "INSERT INTO users (email, name, phone, role, terms_accepted_at, created_at, "
                "city, state, country, address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                ("private@example.com", "Alex Career", "5551234567", "student", now, now,
                 "Chennai", "Tamil Nadu", "India", "Private street address"),
            )
            token = "test-chat-session-token"
            conn.execute(
                "INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (server.session_token_hash(token), cursor.lastrowid, str(int(server.time.time()) + 600)),
            )

        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqResponse()) as upstream:
            status, _, _ = self.request(self.valid_payload(), session_token=token)

        self.assertEqual(status, 200)
        sent = json.loads(upstream.call_args.args[0].data.decode("utf-8"))
        profile_messages = [
            message["content"] for message in sent["messages"]
            if message["role"] == "system" and "Signed-in user profile data" in message["content"]
        ]
        self.assertEqual(len(profile_messages), 1)
        profile = profile_messages[0]
        for value in ("Alex Career", "student", "Chennai", "Tamil Nadu", "India"):
            self.assertIn(value, profile)
        for private_value in ("private@example.com", "5551234567", "Private street address"):
            self.assertNotIn(private_value, "\n".join(
                message["content"] for message in sent["messages"] if message["role"] == "system"
            ))

    def test_anonymous_prompt_has_no_user_profile_context(self):
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqResponse()) as upstream:
            status, _, _ = self.request(self.valid_payload())
        self.assertEqual(status, 200)
        sent = json.loads(upstream.call_args.args[0].data.decode("utf-8"))
        self.assertFalse(any(
            message["role"] == "system" and "Signed-in user profile" in message["content"]
            for message in sent["messages"]
        ))

    def test_resume_request_uses_dedicated_prompt(self):
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqResponse()) as upstream:
            status, _, _ = self.request(self.valid_payload("Can you help with interview prep?"))
        self.assertEqual(status, 200)
        sent = json.loads(upstream.call_args.args[0].data.decode("utf-8"))
        self.assertEqual(sent["messages"][0]["content"], server.CHAT_RESUME_SYSTEM_INSTRUCTION)
        self.assertIn("ask for the target role", sent["messages"][0]["content"])

    def test_response_listings_are_limited_to_three_safe_https_urls(self):
        with server.db() as conn:
            for index in range(4):
                conn.execute(
                    "INSERT INTO opportunities (id, category, title, company, location, "
                    "application_url, verified, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    ("card-%d" % index, "job", "Data Analyst %d" % index, "Northstar",
                     "New York", "http://jobs.example/%d" % index if index == 0 else
                     "https://jobs.example/%d" % index, 1, "approved"),
                )
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqResponse()):
            status, body, _ = self.request(self.valid_payload())
        self.assertEqual(status, 200)
        listings = json.loads(body)["listings"]
        self.assertLessEqual(len(listings), 3)
        self.assertTrue(all(item["application_url"].startswith("https://") for item in listings))

    def test_rate_limit_returns_429_and_retry_after(self):
        server.CHAT_RATE_LIMIT_PER_MINUTE = 1
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqResponse()):
            first_status, _, _ = self.request(self.valid_payload("hello"), "192.0.2.77, 10.0.0.1")
            second_status, body, headers = self.request(self.valid_payload("hello"), "192.0.2.77, 10.0.0.1")
        self.assertEqual(first_status, 200)
        self.assertEqual(second_status, 429)
        self.assertEqual(
            json.loads(body),
            {"error": "You're sending messages too quickly. Please wait a moment."},
        )
        self.assertGreaterEqual(int(headers["Retry-After"]), 1)

    def test_api_key_is_not_in_error_response_or_logs(self):
        api_key = "gsk_test_chat_secret_value"
        upstream_body = ("error: Authorization: Bearer " + api_key).encode("utf-8")
        upstream_error = urllib.error.HTTPError(
            server.GROQ_CHAT_URL, 403, "Forbidden", {}, io.BytesIO(upstream_body)
        )
        with patch.dict(os.environ, {"GROQ_API_KEY": api_key}), \
                patch("server.urllib.request.urlopen", side_effect=upstream_error), \
                self.assertLogs("careerconnect", level="WARNING") as captured:
            status, body, _ = self.request(self.valid_payload())
        self.assertEqual(status, 502)
        self.assertNotIn(api_key.encode("utf-8"), body)
        self.assertNotIn(api_key, "\n".join(captured.output))

    def test_stream_endpoint_emits_tokens_and_terminal_listings(self):
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqStreamResponse()) as upstream:
            status, body, headers = self.request(
                self.valid_payload(), path="/api/chat/stream"
            )
        self.assertEqual(status, 200)
        self.assertIn("text/event-stream", headers["Content-Type"])
        text = body.decode("utf-8")
        self.assertIn('"token": "Grounded "', text)
        self.assertIn('"token": "stream reply."', text)
        self.assertIn('"type": "done"', text)
        request_payload = json.loads(upstream.call_args.args[0].data.decode("utf-8"))
        self.assertIs(request_payload["stream"], True)

    def test_signed_in_conversations_persist_with_owner_checks_and_feedback(self):
        now = server.utc_timestamp()
        with server.db() as conn:
            cursor = conn.execute(
                "INSERT INTO users (email, name, phone, role, terms_accepted_at, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                ("history@example.com", "History User", "5551234567", "student", now, now),
            )
            user_id = cursor.lastrowid
            token = "chat-history-session"
            conn.execute(
                "INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (server.session_token_hash(token), user_id, str(int(server.time.time()) + 600)),
            )

        status, body, _ = self.request({}, path="/api/chat/conversations", method="GET")
        self.assertEqual(status, 401)
        status, body, _ = self.request(
            {"title": "New chat"}, session_token=token, path="/api/chat/conversations"
        )
        self.assertEqual(status, 201)
        conversation_id = json.loads(body)["id"]
        status, _, _ = self.request({
            "messages": [
                {"role": "user", "content": "Find internships"},
                {"role": "assistant", "content": "Here are career tips."},
            ]
        }, session_token=token, path="/api/chat/conversations/%s/messages" % conversation_id)
        self.assertEqual(status, 200)
        status, body, _ = self.request(
            {}, session_token=token, path="/api/chat/conversations", method="GET"
        )
        self.assertEqual(status, 200)
        saved = json.loads(body)["conversations"]
        self.assertEqual(saved[0]["messages"][-1]["content"], "Here are career tips.")
        self.assertEqual(self.request({
            "rating": 1, "conversation_id": conversation_id
        }, session_token=token, path="/api/chat/feedback")[0], 200)
        self.assertEqual(self.request({
            "messages": [{"role": "user", "content": "Nope"}]
        }, path="/api/chat/conversations/%s/messages" % conversation_id)[0], 401)
        with server.db() as conn:
            feedback = conn.execute(
                "SELECT user_id, conversation_id, rating FROM chat_feedback"
            ).fetchone()
        self.assertEqual(tuple(feedback), (user_id, conversation_id, 1))

    def test_anonymous_feedback_stores_rating_only(self):
        status, _, _ = self.request({"rating": -1}, path="/api/chat/feedback")
        self.assertEqual(status, 200)
        with server.db() as conn:
            row = conn.execute(
                "SELECT conversation_id, user_id, rating FROM chat_feedback"
            ).fetchone()
        self.assertEqual(tuple(row), (None, None, -1))

    def test_chat_statistics_require_admin_token_and_exclude_messages(self):
        with patch.object(server, "ADMIN_TOKEN", "admin-secret"):
            status, _, _ = self.request({}, path="/api/admin/chat-stats", method="GET")
            self.assertEqual(status, 401)
            connection = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=5)
            connection.request("GET", "/api/admin/chat-stats", headers={"Authorization": "Bearer admin-secret"})
            response = connection.getresponse()
            status, body = response.status, response.read()
            connection.close()
        self.assertEqual(status, 200)
        stats = json.loads(body)
        self.assertIn("top_keywords", stats)
        self.assertNotIn("content", stats)


if __name__ == "__main__":
    unittest.main()
