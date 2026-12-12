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

# Hex-encoded SQLite JSON gives both engines identical byte framing, including NULLs.
ROWS = " UNION ALL ".join(
    f"SELECT '{table}' AS kind, {columns[0]} AS record_id, "
    f"hex(json_array('{table}', {', '.join(columns)})) AS payload FROM {table}"
    for table, columns in FIELDS.items()
)
QUERY = f"SELECT payload FROM ({ROWS}) ORDER BY kind, record_id"


def digest(rows):
    result = hashlib.sha256()
    for payload in rows:
        result.update(payload.encode("ascii"))
        result.update(b"\n")
    return result.hexdigest()


def restored_digest(db):
    return digest(row[0] for row in db.execute(QUERY))


def live_digest(database):
    def rows():
        offset = 0
        page_size = 200
        while True:
            query = f"{QUERY} LIMIT {page_size} OFFSET {offset}"
            response = subprocess.run(
                ["wrangler", "d1", "execute", database, "--remote", "--json", "--command", query],
                capture_output=True, check=True, text=True, encoding="utf-8",
            )
            page = json.loads(response.stdout)[0]
            if not page["success"]:
                raise ValueError("Customer reference query failed")
            for row in page["results"]:
                yield row["payload"]
            if len(page["results"]) < page_size:
                return
            offset += page_size

    return digest(rows())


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
