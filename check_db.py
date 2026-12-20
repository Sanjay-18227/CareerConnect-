
import sqlite3
from pathlib import Path

# Locate the database in the project folder
db_path = Path(__file__).resolve().parent / "careerconnect.db"

if not db_path.exists():
    print("ERROR: careerconnect.db was not found!")
else:
    connection = sqlite3.connect(db_path)
    cursor = connection.cursor()

    cursor.execute("""
        SELECT name
        FROM sqlite_master
        WHERE type = ?
        ORDER BY name
    """, ("table",))

    tables = cursor.fetchall()

    print("\nCAREERCONNECT DATABASE TABLES")
    print("-----------------------------")

    if tables:
        for table in tables:
            print(" -", table[0])
    else:
        print("No tables found.")

    connection.close()
