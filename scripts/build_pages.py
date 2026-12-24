import html
from pathlib import Path
import os
import re
import shutil
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "dist" / "pages"
STATIC_DIRECTORIES = ("assets", "css", "js")
API_BASE_META_PATTERN = re.compile(
    r'<meta\b(?=[^>]*\bname=["\']careerconnect-api-base["\'])[^>]*>',
    re.IGNORECASE,
)


def inject_api_base(content, api_base):
    api_base_tag = '<meta name="careerconnect-api-base" content="%s">' % html.escape(
        api_base, quote=True
    )
    content = API_BASE_META_PATTERN.sub("", content)
    content, count = re.subn(
        r"(<head\b[^>]*>)",
        lambda match: match.group(1) + "\n  " + api_base_tag,
        content,
        count=1,
        flags=re.IGNORECASE,
    )
    if count != 1:
        raise RuntimeError("HTML page is missing a <head> element")
    return content


def main():
    api_base = os.environ.get("CAREERCONNECT_API_BASE", "").strip().rstrip("/")
    is_github_actions = os.environ.get("GITHUB_ACTIONS", "").lower() == "true"
    if is_github_actions and not api_base:
        raise RuntimeError("CAREERCONNECT_API_BASE must be set for GitHub Pages deployments")
    if api_base:
        parsed_api_base = urlsplit(api_base)
        if (parsed_api_base.scheme not in ("http", "https") or not parsed_api_base.netloc
                or parsed_api_base.username or parsed_api_base.password
                or parsed_api_base.query or parsed_api_base.fragment):
            raise RuntimeError("CAREERCONNECT_API_BASE must be an absolute HTTP(S) URL without credentials or query")
        if is_github_actions and parsed_api_base.scheme != "https":
            raise RuntimeError("CAREERCONNECT_API_BASE must use HTTPS for GitHub Pages deployments")

    OUTPUT.mkdir(parents=True, exist_ok=True)
    for page in ROOT.glob("*.html"):
        content = page.read_text(encoding="utf-8")
        content = inject_api_base(content, api_base)
        (OUTPUT / page.name).write_text(content, encoding="utf-8")
    for directory in STATIC_DIRECTORIES:
        shutil.copytree(ROOT / directory, OUTPUT / directory, dirs_exist_ok=True)

    (OUTPUT / ".nojekyll").touch()
    unexpected = [
        path for path in OUTPUT.rglob("*")
        if path.is_file() and (
            path.name.startswith(".env")
            or path.name == "server.py"
            or path.suffix.lower() in (".db", ".sqlite", ".sqlite3")
        )
    ]
    if unexpected:
        names = ", ".join(sorted(path.relative_to(OUTPUT).as_posix() for path in unexpected))
        raise RuntimeError("Private/backend files found in Pages output: " + names)
    print("Built static GitHub Pages site in %s" % OUTPUT)


if __name__ == "__main__":
    main()
