from pathlib import Path
import os
import shutil


ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "dist" / "pages"
STATIC_DIRECTORIES = ("assets", "css", "js")


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    api_base = os.environ.get("CAREERCONNECT_API_BASE", "").strip().rstrip("/")
    for page in ROOT.glob("*.html"):
        content = page.read_text(encoding="utf-8")
        content = content.replace(
            '<meta name="careerconnect-api-base" content="">',
            '<meta name="careerconnect-api-base" content="%s">' % api_base,
        )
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
