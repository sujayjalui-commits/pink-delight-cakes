"""Restore SQL exports into temporary SQLite databases; never print customer data."""

import argparse
import hashlib
import json
import sqlite3
import tempfile
import subprocess

from customer_recovery import FIELDS, check_schema, live_digest, restored_digest
from pathlib import Path

REQUIRED_TABLES = {
    "business_settings", "admin_users", "products", "product_options",
    "order_requests", "order_request_status_history", "testimonials", "rate_limit_events",
}


class RestoreError(ValueError):
    pass


def verify_backup(path, expected_customers=None):
    path = Path(path)
    content = path.read_bytes()
    if not content.strip():
        raise RestoreError("Backup is empty")
    with tempfile.TemporaryDirectory(prefix="d1-restore-check-") as temp:
        db = sqlite3.connect(str(Path(temp) / "restored.sqlite"))
        try:
            # A full export can insert child tables before parents. Validate all
            # relationships after import, instead of depending on dump ordering.
            db.execute("PRAGMA foreign_keys = OFF")
            db.set_authorizer(lambda action, *_: sqlite3.SQLITE_DENY
                              if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH)
                              else sqlite3.SQLITE_OK)
            db.executescript(content.decode("utf-8-sig"))
            if db.in_transaction:
                raise RestoreError("Backup ends with an uncommitted transaction")
            tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            missing = (REQUIRED_TABLES | set(FIELDS) | {"customer_google_sessions"}) - tables
            if missing:
                raise RestoreError("Missing required tables: " + ", ".join(sorted(missing)))
            if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise RestoreError("Restored database failed integrity check")
            if db.execute("PRAGMA foreign_key_check").fetchone() is not None:
                raise RestoreError("Restored database has broken foreign keys")
            check_schema(db)
            customer_digest = restored_digest(db)
            if expected_customers is not None and customer_digest != expected_customers:
                raise RestoreError("Restored customer data differs from reference")
            return {"customerDataSha256": customer_digest,
                    "customerSourceMatch": "passed" if expected_customers is not None else "unchecked",
                    "file": path.name, "bytes": len(content),
                    "sha256": hashlib.sha256(content).hexdigest(),
                    "restore": "passed", "integrity": "passed", "foreignKeys": "passed"}
        finally:
            db.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--source-database", help="Compare restored customer records with this live D1 database")
    args = parser.parse_args()
    files = sorted(args.directory.glob("*.sql"))
    if not files:
        raise SystemExit("No SQL backups found")
    try:
        reference = live_digest(args.source_database) if args.source_database else None
        reports = [verify_backup(path, reference) for path in files]
    except RestoreError as error:
        raise SystemExit(str(error)) from None
    except subprocess.CalledProcessError as error:
        import re
        diagnostic = (error.stdout or "") + (error.stderr or "")
        codes = re.findall(r'(?:code[" ]*:\s*|code: )(\d+)', diagnostic)
        absent = [name for name in FIELDS if f'no such table: {name}' in diagnostic]
        raise SystemExit(f"Live reference query failed (exit {error.returncode}, codes {codes}, missing tables {absent})") from None
    except sqlite3.Error as error:
        raise SystemExit("SQLite restore failed: " + getattr(error, "sqlite_errorname", "unknown")) from None
    except (OSError, UnicodeError, ValueError, KeyError, IndexError, subprocess.SubprocessError) as error:
        # SQL exception text can include data. Keep it out of public Actions logs.
        raise SystemExit(f"Backup restore verification failed ({type(error).__name__}); inspect the export privately.") from None
    (args.directory / "verification.json").write_text(json.dumps(reports, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(reports)} SQL backup(s): restore, integrity, and foreign keys passed.")


if __name__ == "__main__":
    main()
