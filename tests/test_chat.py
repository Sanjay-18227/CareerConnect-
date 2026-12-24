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


class MockMuseResponse:
    def __init__(self, payload):
        self.payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self):
        return self.payload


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

    def request(
        self, payload, forwarded_for=None, session_token=None, path="/api/chat",
        method="POST", origin=None, extra_headers=None,
    ):
        connection = http.client.HTTPConnection(
            "127.0.0.1", self.httpd.server_address[1], timeout=5
        )
        headers = {"Content-Type": "application/json"}
        if forwarded_for:
            headers["X-Forwarded-For"] = forwarded_for
        if session_token:
            headers["Cookie"] = "%s=%s" % (server.SESSION_COOKIE_NAME, session_token)
        if origin:
            headers["Origin"] = origin
        if extra_headers:
            headers.update(extra_headers)
        body = json.dumps(payload) if method not in ("GET", "OPTIONS") else None
        connection.request(method, path, body, headers)
        response = connection.getresponse()
        result = response.status, response.read(), response.headers
        connection.close()
        return result

    def valid_payload(self, content="Find data analyst jobs in New York"):
        return {"messages": [{"role": "user", "content": content}]}

    def test_missing_api_key_returns_503(self):
        with patch.dict(os.environ, {"GROQ_API_KEY": ""}):
            status, body, _ = self.request(self.valid_payload("Can you help with my resume?"))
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
            status, body, _ = self.request(self.valid_payload("Help improve my resume for a Northstar Data Analyst role in New York"))

        self.assertEqual(status, 200)
        response_payload = json.loads(body)
        self.assertEqual(response_payload["reply"], "A grounded chat reply.")
        self.assertLessEqual(len(response_payload["listings"]), 3)
        self.assertEqual(response_payload["listings"][0]["opportunity_id"], "match-1")
        self.assertTrue(all(item["application_url"].startswith("https://")
                            for item in response_payload["listings"]))
        sent = json.loads(upstream.call_args.args[0].data.decode("utf-8"))
        context = next(item["content"] for item in sent["messages"] if item["role"] == "system" and
                       "Current CareerConnect listings" in item["content"])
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
            status, _, _ = self.request(self.valid_payload("Can you help with my resume?"), session_token=token)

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
            status, _, _ = self.request(self.valid_payload("Can you help with my resume?"))
        self.assertEqual(status, 200)
        sent = json.loads(upstream.call_args.args[0].data.decode("utf-8"))
        self.assertFalse(any(
            message["role"] == "system" and "Signed-in user profile" in message["content"]
            for message in sent["messages"]
        ))

    def test_ordinary_resume_help_does_not_query_opportunity_context(self):
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqResponse()), \
                patch("server.query_chat_context") as query_context:
            status, body, _ = self.request(self.valid_payload("Can you help improve my resume?"))

        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["listings"], [])
        query_context.assert_not_called()

    def test_resume_request_uses_dedicated_prompt(self):
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqResponse()) as upstream:
            status, _, _ = self.request(self.valid_payload("Can you help with interview prep?"))
        self.assertEqual(status, 200)
        sent = json.loads(upstream.call_args.args[0].data.decode("utf-8"))
        self.assertIn("You are in interview prep mode", sent["messages"][0]["content"])
        self.assertIn("If the target role is unknown, ask for it first", sent["messages"][0]["content"])

    def test_response_listings_are_limited_to_five_safe_https_urls(self):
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
        self.assertLessEqual(len(listings), 5)
        self.assertTrue(all(not item["application_url"] or item["application_url"].startswith("https://") for item in listings))

    def test_internship_intent_returns_category_rows_without_text_matching_intent(self):
        with server.db() as conn:
            conn.execute(
                "INSERT INTO opportunities (id, category, title, company, location, application_url, verified, status) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                ("intern-1", "internship", "Python Developer Intern", "Northstar", "Chennai",
                 "https://jobs.example/intern", 1, "approved"),
            )
            conn.execute(
                "INSERT INTO opportunities (id, category, title, company, application_url, verified, status) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                ("job-1", "job", "Python Developer", "Northstar",
                 "https://jobs.example/job", 1, "approved"),
            )
            conn.execute(
                "INSERT INTO opportunities (id, category, title, company, application_url, verified, status) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                ("pending-intern", "internship", "Data Intern", "Northstar",
                 "https://jobs.example/pending", 1, "pending"),
            )
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqResponse()) as upstream:
            status, body, _ = self.request(self.valid_payload("Find internships"))
        self.assertEqual(status, 200)
        result = json.loads(body)
        self.assertEqual([item["opportunity_id"] for item in result["listings"]], ["intern-1"])
        self.assertTrue(all(item["category"] == "internship" for item in result["listings"]))
        self.assertFalse(upstream.called)
        self.assertIn("Python Developer Intern", json.dumps(result["listings"]))
        self.assertIn("internships=1", server.query_chat_context("Find internships")[0])

    def test_keyword_miss_falls_back_to_recent_category_and_reports_filters(self):
        with server.db() as conn:
            conn.execute(
                "INSERT INTO opportunities (id, category, title, company, location, work_mode, application_url, "
                "verified, status, posting_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                ("intern-recent", "internship", "Marketing Intern", "Northstar", "Chennai", "onsite",
                 "https://jobs.example/recent", 1, "approved", "2026-11-01"),
            )
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqResponse()) as upstream:
            status, body, _ = self.request(self.valid_payload("remote python internships in Chennai"))
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["listings"][0]["opportunity_id"], "intern-recent")
        context, _ = server.query_chat_context("remote python internships in Chennai")
        self.assertIn("Exact filters matched no listings", context)
        self.assertIn("work_mode=remote", context)
        self.assertIn("skills=python", context)
        with server.db() as conn:
            event = conn.execute("SELECT keyword_set, category FROM chat_search_events").fetchone()
        self.assertEqual(tuple(event), ("python", "internship"))

    def test_zero_internship_count_prompts_no_listings_yet(self):
        with server.db() as conn:
            conn.execute(
                "INSERT INTO opportunities (id, category, title, company, application_url, verified, status) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                ("job-only", "job", "Python Developer", "Northstar",
                 "https://jobs.example/job", 1, "approved"),
            )
            conn.execute(
                "INSERT INTO opportunities (id, category, title, company, application_url, verified, status) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                ("unverified-intern", "internship", "Data Intern", "Northstar",
                 "https://jobs.example/intern", 0, "approved"),
            )
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqResponse()) as upstream:
            status, body, _ = self.request(self.valid_payload("Find internships"))
        self.assertEqual(status, 200)
        result = json.loads(body)
        self.assertIn("No verified internships are currently available", result["reply"])
        self.assertEqual(result["listings"], [])
        self.assertFalse(upstream.called)
        self.assertIn("internships=0", server.query_chat_context("Find internships")[0])

    def test_smart_filter_parser_extracts_examples(self):
        filters = server.parse_chat_search("remote python internships in Chennai")
        self.assertEqual(filters["category"], "internship")
        self.assertEqual(filters["work_mode"], "remote")
        self.assertEqual(filters["location"], "chennai")
        self.assertEqual(filters["skills"], ["python"])
        self.assertEqual(server.parse_chat_search("jobs under 5 LPA")["salary_min"], 500000)
        self.assertEqual(server.parse_chat_search("frontend roles for freshers")["experience"], "fresher")

    def test_intent_router_covers_expected_categories(self):
        examples = {
            "Find jobs": "find_jobs",
            "Find internships": "find_internships",
            "Show startups": "find_startups",
            "Find companies": "find_companies",
            "Help with my resume": "resume_help",
            "Interview practice": "interview_prep",
            "How do I register?": "account_help",
            "What deadlines are coming up?": "deadlines",
            "Recommend jobs for me": "recommendations",
            "Hello": "smalltalk",
            "Tell me something": "other",
        }
        for message, expected in examples.items():
            with self.subTest(message=message):
                self.assertEqual(server.route_chat_intent(message), expected)

    def test_postprocess_removes_page_filenames_and_caps_regular_answers(self):
        cleaned = server.CareerConnectHandler.postprocess_chat_reply(
            "Sure! Visit internships.html and jobs.html for more. " + "career advice " * 40,
            "other",
        )
        self.assertNotRegex(cleaned, r"\b\w+\.html\b")
        self.assertNotIn("Sure!", cleaned)
        self.assertLessEqual(len(cleaned.split()), 120)

    def test_groq_429_retries_once_then_succeeds(self):
        error = urllib.error.HTTPError(server.GROQ_CHAT_URL, 429, "Too Many Requests", {}, io.BytesIO(b"limited"))
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.time.sleep") as sleep, \
                patch("server.urllib.request.urlopen", side_effect=[error, MockGroqResponse()]) as upstream:
            result = server.CareerConnectHandler.groq_request(
                object.__new__(server.CareerConnectHandler), "test-key",
                json.dumps({"model": "test-model", "messages": []}),
            )
        self.assertEqual(result["choices"][0]["message"]["content"], "A grounded chat reply.")
        self.assertEqual(upstream.call_count, 2)
        sleep.assert_called_once_with(0.25)

    def test_muse_sync_maps_rows_and_is_idempotent(self):
        payload = json.dumps({"results": [{
            "id": 77, "name": "Software Intern", "company": {"name": "Northstar"},
            "locations": [{"name": "Flexible / Remote"}],
            "contents": "<p>Build <strong>Python</strong> tools</p>",
            "refs": {"landing_page": "https://jobs.example/77"},
            "publication_date": "2026-12-01", "categories": [{"name": "Technology"}],
        }]}).encode("utf-8")
        with patch("server.urllib.request.urlopen", return_value=MockMuseResponse(payload)) as upstream:
            first = server.sync_themuse()
            second = server.sync_themuse()
        self.assertEqual(first, 1)
        self.assertEqual(second, 1)
        self.assertEqual(upstream.call_count, 6)
        self.assertTrue(all("CareerConnect/1.0" == call.args[0].headers.get("User-agent")
                            for call in upstream.call_args_list))
        with server.db() as conn:
            rows = conn.execute("SELECT * FROM opportunities WHERE id='themuse-77'").fetchall()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["category"], "internship")
        self.assertEqual(rows[0]["work_mode"], "Remote")
        self.assertEqual(rows[0]["description"], "Build Python tools")
        self.assertEqual(rows[0]["source_name"], "The Muse")

    def test_muse_sync_handles_malformed_json(self):
        with patch("server.urllib.request.urlopen", return_value=MockMuseResponse(b"{")):
            self.assertEqual(server.sync_themuse(), 0)

    def test_groq_failure_keeps_database_listing_cards(self):
        with server.db() as conn:
            conn.execute(
                "INSERT INTO opportunities (id, category, title, company, location, application_url, verified, status) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                ("resume-job", "job", "Python Developer", "Northstar", "Chennai",
                 "https://jobs.example/python", 1, "approved"),
            )
        failures = [
            urllib.error.HTTPError(server.GROQ_CHAT_URL, 503, "Unavailable", {}, io.BytesIO(b"offline")),
            urllib.error.HTTPError(server.GROQ_CHAT_URL, 503, "Unavailable", {}, io.BytesIO(b"offline")),
        ]
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", side_effect=failures):
            status, body, _ = self.request(self.valid_payload("Help me improve my resume for Python jobs in Chennai"))
        result = json.loads(body)
        self.assertEqual(status, 200)
        self.assertIn("trouble reaching", result["reply"])
        self.assertEqual(result["listings"][0]["opportunity_id"], "resume-job")

    def test_chat_suggestions_endpoint_is_public_and_returns_prompts(self):
        status, body, headers = self.request({}, path="/api/chat/suggestions", method="GET")
        self.assertEqual(status, 200)
        self.assertIn("application/json", headers["Content-Type"])
        self.assertGreaterEqual(len(json.loads(body)["suggestions"]), 3)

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
            status, body, _ = self.request(self.valid_payload("Help me with my resume"))
        self.assertEqual(status, 200)
        self.assertNotIn(api_key.encode("utf-8"), body)
        self.assertNotIn(api_key, "\n".join(captured.output))

    def test_stream_endpoint_emits_tokens_and_terminal_listings(self):
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch("server.urllib.request.urlopen", return_value=MockGroqStreamResponse()) as upstream:
            status, body, headers = self.request(
                self.valid_payload("Help with my resume please"), path="/api/chat/stream"
            )
        self.assertEqual(status, 200)
        self.assertIn("text/event-stream", headers["Content-Type"])
        text = body.decode("utf-8")
        self.assertIn("Grounded stream reply.", text)
        self.assertIn('"type": "done"', text)
        request_payload = json.loads(upstream.call_args.args[0].data.decode("utf-8"))
        self.assertIs(request_payload["stream"], True)

    def test_chat_endpoints_allow_configured_pages_origin_and_preflight(self):
        pages_origin = "https://sanjay-18227.github.io"
        with patch.object(server, "ALLOWED_ORIGINS", {pages_origin}), \
                patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}), \
                patch(
                    "server.urllib.request.urlopen",
                    side_effect=[MockGroqResponse(), MockGroqStreamResponse()],
                ):
            status, _, json_headers = self.request(
                self.valid_payload("Explain CareerConnect"),
                origin=pages_origin,
            )
            self.assertEqual(status, 200)
            self.assertEqual(json_headers.get("Access-Control-Allow-Origin"), pages_origin)
            self.assertEqual(json_headers.get("Access-Control-Allow-Credentials"), "true")

            status, _, stream_headers = self.request(
                self.valid_payload("Explain CareerConnect"),
                path="/api/chat/stream",
                origin=pages_origin,
            )
            self.assertEqual(status, 200)
            self.assertEqual(stream_headers.get("Access-Control-Allow-Origin"), pages_origin)
            self.assertEqual(stream_headers.get("Content-Type").split(";", 1)[0], "text/event-stream")

            status, _, preflight_headers = self.request(
                {},
                path="/api/chat/stream",
                method="OPTIONS",
                origin=pages_origin,
                extra_headers={
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "content-type",
                },
            )
            self.assertEqual(status, 204)
            self.assertEqual(preflight_headers.get("Access-Control-Allow-Origin"), pages_origin)
            self.assertIn("POST", preflight_headers.get("Access-Control-Allow-Methods", ""))
            self.assertIn("Content-Type", preflight_headers.get("Access-Control-Allow-Headers", ""))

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
            {"title": "New chat", "mode": "interview_prep"}, session_token=token, path="/api/chat/conversations"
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
        self.assertEqual(saved[0]["mode"], "interview_prep")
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

    def test_chat_completion_cannot_use_another_users_conversation_mode(self):
        now = server.utc_timestamp()
        with server.db() as conn:
            ids = []
            for email in ("owner@example.com", "visitor@example.com"):
                cursor = conn.execute(
                    "INSERT INTO users (email, name, phone, role, terms_accepted_at, created_at) "
                    "VALUES (?, 'User', '5551234567', 'student', ?, ?)", (email, now, now),
                )
                ids.append(cursor.lastrowid)
            owner_token = "mode-owner-token"
            visitor_token = "mode-visitor-token"
            for token, user_id in ((owner_token, ids[0]), (visitor_token, ids[1])):
                conn.execute(
                    "INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                    (server.session_token_hash(token), user_id, str(int(server.time.time()) + 600)),
                )
            conversation_id = "private-mode-conversation"
            conn.execute(
                "INSERT INTO chat_conversations (id, user_id, title, created_at, updated_at, mode) "
                "VALUES (?, ?, 'Private', ?, ?, 'interview_prep')",
                (conversation_id, ids[0], now, now),
            )
        with patch.dict(os.environ, {"GROQ_API_KEY": "test-key"}):
            status, _, _ = self.request(
                {"conversation_id": conversation_id, "messages": [{"role": "user", "content": "hello"}]},
                session_token=visitor_token,
            )
        self.assertEqual(status, 404)

    def test_chat_statistics_require_admin_token_and_exclude_messages(self):
        with server.db() as conn:
            conn.execute(
                "INSERT INTO chat_search_events (keyword_set, category, created_at) VALUES (?, ?, ?)",
                ("quantum python", "job", server.utc_timestamp()),
            )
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
        self.assertEqual(stats["zero_result_searches"], 1)
        self.assertEqual(stats["top_zero_result_searches"][0]["keywords"], "quantum python")
        self.assertNotIn("user_id", json.dumps(stats))
        self.assertNotIn("content", stats)


if __name__ == "__main__":
    unittest.main()
