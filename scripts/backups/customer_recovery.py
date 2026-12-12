"""Compute the same ordered customer-data digest on D1 and on a local restore."""

import hashlib
import json
import sqlite3
import subprocess

FIELDS = {
    "customer_google_accounts": ("subject", "display_name"),
    "customer_profiles": ("subject", "name", "phone"),
    "customer_addresses": ("id", "subject", "label", "street", "city", "pincode"),
    "customer_verified_emails": ("subject", "email"),
    "customer_google_links": ("google_subject", "account_subject"),
    "order_requests": ("id", "customer_subject"),
}

def select_rows(table, fields):
    return f"SELECT {', '.join(fields)} FROM {table} ORDER BY {fields[0]}"


def digest(records):
    result = hashlib.sha256()
    for record in records:
        result.update(json.dumps(record, ensure_ascii=True, separators=(",", ":")).encode("ascii"))
        result.update(b"\n")
    return result.hexdigest()


def restored_digest(db):
    return digest((table, *row) for table, fields in FIELDS.items()
                  for row in db.execute(select_rows(table, fields)))


def live_digest(database):
    def records():
        page_size = 200
        for table, fields in FIELDS.items():
            offset = 0
            while True:
                query = f"{select_rows(table, fields)} LIMIT {page_size} OFFSET {offset}"
                response = subprocess.run(
                    ["wrangler", "d1", "execute", database, "--remote", "--json", "--command", query],
                    capture_output=True, text=True, encoding="utf-8",
                )
                if response.returncode:
                    raise SystemExit(f"Live reference read failed for {table}")
                page = json.loads(response.stdout)[0]
                if not page["success"]:
                    raise SystemExit(f"Live reference read failed for {table}")
                for row in page["results"]:
                    yield (table, *(row[field] for field in fields))
                if len(page["results"]) < page_size:
                    break
                offset += page_size

    return digest(records())


def check_schema(db):
    for table, fields in FIELDS.items():
        actual = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
        if not set(fields) <= actual:
            raise ValueError("Missing customer recovery columns")
    for table, column in {
        "customer_profiles": "subject", "customer_addresses": "subject",
        "customer_google_sessions": "subject", "customer_verified_emails": "subject",
        "customer_google_links": "account_subject", "order_requests": "customer_subject",
    }.items():
        if not any(row[2:5] == ("customer_google_accounts", column, "subject")
                   for row in db.execute(f"PRAGMA foreign_key_list({table})")):
            raise ValueError("Missing customer ownership constraint")
