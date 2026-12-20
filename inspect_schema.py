
import sqlite3
from pathlib import Path

db_path = Path(__file__).resolve().parent / "careerconnect.db"

connection = sqlite3.connect(db_path)
cursor = connection.cursor()

for table in ["users", "auth_sessions"]:
    print(f"\n===== {table.upper()} =====")

    cursor.execute(f"PRAGMA table_info({table})")

    for column in cursor.fetchall():
        print({
            "column": column[1],
            "type": column[2],
            "not_null": column[3],
            "primary_key": column[5]
        })

connection.close()
