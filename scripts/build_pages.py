from pathlib import Path
import shutil


ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "dist" / "pages"
STATIC_DIRECTORIES = ("assets", "css", "js")


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for page in ROOT.glob("*.html"):
        shutil.copy2(page, OUTPUT / page.name)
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
