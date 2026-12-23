import http.client
import os
from pathlib import Path
import re
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer

import server


class SiteHealthTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = server.DB_PATH
        server.DB_PATH = os.path.join(self.temp_dir.name, "site-health.db")
        server.init_db()
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.CareerConnectHandler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join()
        server.DB_PATH = self.original_db_path
        self.temp_dir.cleanup()

    def request(self, path):
        connection = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=5)
        connection.request("GET", path)
        response = connection.getresponse()
        result = response.status, response.getheader("Content-Type", ""), response.read()
        connection.close()
        return result

    def test_every_html_page_and_local_static_reference_is_available(self):
        root = Path(server.ROOT)
        pages = sorted(root.glob("*.html"))
        self.assertGreater(len(pages), 0)
        for page in pages:
            with self.subTest(page=page.name):
                status, _, _ = self.request("/" + page.name)
                self.assertEqual(status, 200)
                content = page.read_text(encoding="utf-8", errors="replace")
                ids = re.findall(r"\bid\s*=\s*[\"']([^\"']+)", content, re.I)
                duplicates = sorted({item for item in ids if ids.count(item) > 1})
                self.assertEqual(duplicates, [], "duplicate element IDs")
                for tag, attributes in re.findall(r"<(a|link|script|img)\b([^>]*)>", content, re.I):
                    attribute = "href" if tag.lower() in ("a", "link") else "src"
                    match = re.search(r"\b" + attribute + r"\s*=\s*[\"']([^\"']+)", attributes, re.I)
                    if not match:
                        continue
                    target = match.group(1).split("#", 1)[0].split("?", 1)[0]
                    if target.startswith("/"):
                        continue
                    if target and not re.match(r"^(https?:|mailto:|tel:|#|data:)", target, re.I):
                        self.assertTrue((root / target).is_file(), "%s has missing %s: %s" % (page.name, tag, target))
                    if tag.lower() == "img":
                        self.assertRegex(attributes, r"\balt\s*=", "%s image needs alt text" % page.name)

    def test_get_api_routes_return_json_without_server_errors(self):
        routes = (
            "/api/status", "/api/auth/me", "/api/auth/google/pending", "/api/jobs",
            "/api/internships", "/api/companies", "/api/startups", "/api/chat/suggestions",
            "/api/chat/conversations", "/api/admin", "/api/admin/chat-stats",
            "/api/me/recommendations", "/api/me/upcoming-deadlines", "/api/me/saved",
            "/api/me/applications", "/api/me/profile-details", "/api/me/summary",
            "/api/not-a-route",
        )
        for route in routes:
            with self.subTest(route=route):
                status, content_type, body = self.request(route)
                self.assertLess(status, 500, body.decode("utf-8", "replace"))
                self.assertIn("application/json", content_type)
                self.assertNotIn(b"Traceback", body)


if __name__ == "__main__":
    unittest.main()
