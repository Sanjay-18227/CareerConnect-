from datetime import datetime
import os
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(os.environ.get("CAREERCONNECT_DB", ROOT / "careerconnect.db"))
BACKUP_DIR = ROOT / "backups"


def main():
    if not SOURCE.is_file():
        raise SystemExit("Database not found: %s" % SOURCE)
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now().astimezone().strftime("%Y%m%d_%H%M%S_%f")
    destination = BACKUP_DIR / ("careerconnect_%s.db" % timestamp)
    with sqlite3.connect(str(SOURCE), timeout=30) as source:
        with sqlite3.connect(str(destination), timeout=30) as backup:
            source.backup(backup)
    print("Database backup created: %s" % destination)


if __name__ == "__main__":
    main()
