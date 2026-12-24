import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from scripts import build_pages


REPO_ROOT = Path(__file__).resolve().parent.parent
RAILWAY_API_BASE = "https://careerconnect-production-f89d2e0c.up.railway.app"


class PagesBuildTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)
        self.output = self.root / "dist" / "pages"
        for directory in build_pages.STATIC_DIRECTORIES:
            asset_dir = self.root / directory
            asset_dir.mkdir()
            (asset_dir / "asset.txt").write_text("static asset", encoding="utf-8")
        (self.root / "index.html").write_text(
            "<html><head><title>Home</title></head><body></body></html>",
            encoding="utf-8",
        )
        (self.root / "login.html").write_text(
            '<html><head><meta name="careerconnect-api-base" content=""></head></html>',
            encoding="utf-8",
        )

    def tearDown(self):
        self.temp_dir.cleanup()

    def build(self, environment, source_root=None):
        with patch.object(build_pages, "ROOT", source_root or self.root), \
                patch.object(build_pages, "OUTPUT", self.output), \
                patch.dict(os.environ, environment):
            build_pages.main()

    def test_api_base_is_added_to_every_page_without_exposing_backend_secrets(self):
        secret = "backend-only-test-secret"
        self.build({
            "CAREERCONNECT_API_BASE": "https://api.example.test/",
            "GITHUB_ACTIONS": "true",
            "GROQ_API_KEY": secret,
        })

        for page_name in ("index.html", "login.html"):
            content = (self.output / page_name).read_text(encoding="utf-8")
            self.assertEqual(content.count('name="careerconnect-api-base"'), 1)
            self.assertIn('content="https://api.example.test"', content)
        published_text = "\n".join(
            path.read_text(encoding="utf-8")
            for path in self.output.rglob("*")
            if path.is_file() and path.suffix.lower() in (".html", ".js", ".css")
        )
        self.assertNotIn(secret, published_text)
        self.assertNotIn("GROQ_API_KEY", published_text)

    def test_every_repository_html_page_receives_railway_api_base(self):
        expected_pages = sorted(path.name for path in REPO_ROOT.glob("*.html"))
        self.assertIn("index.html", expected_pages)
        self.assertGreaterEqual(len(expected_pages), 13)

        self.build(
            {
                "CAREERCONNECT_API_BASE": RAILWAY_API_BASE + "/",
                "GITHUB_ACTIONS": "true",
                "GROQ_API_KEY": "gsk_test_secret_must_not_leak",
            },
            source_root=REPO_ROOT,
        )

        expected_meta = '<meta name="careerconnect-api-base" content="%s">' % RAILWAY_API_BASE
        for page_name in expected_pages:
            with self.subTest(page=page_name):
                content = (self.output / page_name).read_text(encoding="utf-8")
                self.assertEqual(content.count('name="careerconnect-api-base"'), 1)
                self.assertIn(expected_meta, content)

        self.assertFalse((self.output / "server.py").exists())
        self.assertFalse((self.output / ".env").exists())
        self.assertEqual(list(self.output.rglob("*.db")), [])

    def test_pages_workflow_reads_repository_variable(self):
        workflow = (REPO_ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")
        self.assertIn("python scripts/build_pages.py", workflow)
        self.assertIn("CAREERCONNECT_API_BASE: ${{ vars.CAREERCONNECT_API_BASE }}", workflow)

    def test_frontend_files_do_not_bypass_api_url_helper(self):
        direct_fetch = re.compile(r"""fetch\(\s*['"`]/api/""")
        for path in list(REPO_ROOT.glob("*.html")) + list((REPO_ROOT / "js").glob("*.js")):
            with self.subTest(file=path.name):
                text = path.read_text(encoding="utf-8")
                self.assertIsNone(
                    direct_fetch.search(text),
                    "%s should route /api/ requests through CareerConnect.apiUrl" % path.name,
                )

    def test_main_js_api_url_behavior_for_pages_and_local_dev(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("node is required to test js/main.js runtime behavior")
        main_js = (REPO_ROOT / "js" / "main.js").read_text(encoding="utf-8")
        script = r"""
const fs = require('fs');
const vm = require('vm');

function runMain({ hostname, metaContent }) {
  const noop = () => {};
  const makeEl = () => ({
    rel: '', type: '', href: '', src: '', async: false, className: '', innerHTML: '',
    textContent: '', style: {},
    setAttribute: noop, getAttribute: () => '', addEventListener: noop,
    appendChild: noop, querySelector: () => makeEl(), querySelectorAll: () => [],
    classList: { add: noop, remove: noop, toggle: noop }
  });
  const metaEl = metaContent === undefined ? null : { getAttribute: () => metaContent };
  const sandbox = {
    window: { location: { hostname, href: 'https://' + hostname + '/CareerConnect-/' }, setTimeout: noop, clearTimeout: noop },
    document: {
      body: { getAttribute: () => 'home', appendChild: noop },
      head: { appendChild: noop },
      currentScript: null,
      getElementById: () => null,
      createElement: makeEl,
      querySelector: (selector) => selector === 'meta[name="careerconnect-api-base"]' ? metaEl : null,
      querySelectorAll: () => []
    },
    fetch: () => Promise.resolve({ ok: false }),
    URL,
    console: { error: noop }
  };
  sandbox.window.CareerConnect = undefined;
  vm.runInNewContext(fs.readFileSync(process.argv[1], 'utf8'), sandbox);
  return sandbox.window.CareerConnect;
}

const configured = runMain({
  hostname: 'sanjay-18227.github.io',
  metaContent: 'https://careerconnect-production-f89d2e0c.up.railway.app/'
});
const endpoints = [
  '/api/auth/me',
  '/api/chat/conversations',
  '/api/chat/suggestions',
  '/api/me/upcoming-deadlines',
  '/api/chat/stream',
  '/api/chat'
].map((p) => configured.apiUrl(p));

const unconfigured = runMain({ hostname: 'sanjay-18227.github.io', metaContent: undefined });
let unconfiguredError = '';
try {
  unconfigured.apiUrl('/api/chat/stream');
} catch (err) {
  unconfiguredError = err.message;
}

const local = runMain({ hostname: '127.0.0.1', metaContent: '' });
console.log(JSON.stringify({
  apiBase: configured.apiBase,
  endpoints,
  unconfiguredError,
  localUrl: local.apiUrl('/api/chat/stream')
}));
"""
        proc = subprocess.run(
            [node, "-e", script, str(REPO_ROOT / "js" / "main.js")],
            capture_output=True,
            text=True,
            check=True,
        )
        result = json.loads(proc.stdout)
        self.assertEqual(result["apiBase"], RAILWAY_API_BASE)
        self.assertEqual(
            result["endpoints"],
            [
                RAILWAY_API_BASE + "/api/auth/me",
                RAILWAY_API_BASE + "/api/chat/conversations",
                RAILWAY_API_BASE + "/api/chat/suggestions",
                RAILWAY_API_BASE + "/api/me/upcoming-deadlines",
                RAILWAY_API_BASE + "/api/chat/stream",
                RAILWAY_API_BASE + "/api/chat",
            ],
        )
        self.assertIn("CAREERCONNECT_API_BASE", result["unconfiguredError"])
        self.assertEqual(result["localUrl"], "/api/chat/stream")

    def test_local_pages_build_keeps_same_origin_api_base(self):
        self.build({"CAREERCONNECT_API_BASE": "", "GITHUB_ACTIONS": ""})

        content = (self.output / "index.html").read_text(encoding="utf-8")
        self.assertIn('name="careerconnect-api-base" content=""', content)

    def test_github_pages_build_requires_an_https_api_base(self):
        for api_base in ("", "http://api.example.test"):
            with self.subTest(api_base=api_base):
                with patch.object(build_pages, "ROOT", self.root), \
                        patch.object(build_pages, "OUTPUT", self.output), \
                        patch.dict(os.environ, {
                            "CAREERCONNECT_API_BASE": api_base,
                            "GITHUB_ACTIONS": "true",
                        }):
                    with self.assertRaisesRegex(RuntimeError, "CAREERCONNECT_API_BASE"):
                        build_pages.main()


if __name__ == "__main__":
    unittest.main()
