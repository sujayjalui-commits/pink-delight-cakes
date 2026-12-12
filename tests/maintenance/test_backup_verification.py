import importlib.util
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts/backups"))
spec = importlib.util.spec_from_file_location("verify_backup", ROOT / "scripts/backups/verify_backup.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class BackupVerificationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "fixture.sql"
        db = sqlite3.connect(":memory:")
        for migration in sorted((ROOT / "database/migrations").glob("*.sql")):
            db.executescript(migration.read_text(encoding="utf-8"))
        self.sql = "\n".join(db.iterdump())
        db.close()

    def verify(self, sql):
        self.path.write_text(sql, encoding="utf-8")
        return module.verify_backup(self.path)

    def test_complete_export_restores(self):
        result = self.verify(self.sql)
        self.assertEqual(result["restore"], "passed")
        self.assertEqual(len(result["sha256"]), 64)

    def test_customer_records_match_source_including_each_booking_owner(self):
        with sqlite3.connect(":memory:") as source:
            source.executescript(self.sql)
            source.executescript("""
                INSERT INTO customer_google_accounts VALUES ('a','A'),('b','B');
                INSERT INTO customer_profiles VALUES ('a','Example','9000000000');
                INSERT INTO customer_addresses VALUES ('addr','a','Home','Example street','Mumbai','400080');
                INSERT INTO order_requests(customer_subject,customer_name,customer_phone,product_snapshot,fulfillment_type)
                  VALUES ('a','A','9000000000','{}','pickup'),(NULL,'Guest','9000000001','{}','pickup');
            """)
            expected = module.restored_digest(source)
            dump = "\n".join(source.iterdump())
        self.path.write_text(dump, encoding="utf-8")
        self.assertEqual(module.verify_backup(self.path,expected)["customerSourceMatch"],"passed")
        for change in ["DELETE FROM customer_profiles", "DELETE FROM customer_addresses",
                       "UPDATE customer_addresses SET street='Changed'",
                       "UPDATE order_requests SET customer_subject='b' WHERE customer_subject='a'",
                       "UPDATE order_requests SET customer_subject=NULL WHERE customer_subject='a'"]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.path.write_text(dump + "\n" + change + ";", encoding="utf-8")
                module.verify_backup(self.path,expected)

    def test_missing_customer_schema_rejected_even_when_empty(self):
        for change in ["DROP TABLE customer_profiles", "DROP TABLE customer_addresses",
                       "ALTER TABLE order_requests DROP COLUMN customer_subject"]:
            with self.subTest(change=change), self.assertRaises((ValueError, sqlite3.Error)):
                self.verify(self.sql + "\nDROP INDEX customer_order_history; " + change + ";")

    def test_empty_export_rejected(self):
        with self.assertRaises(ValueError):
            self.verify(" \n")

    def test_missing_tables_rejected(self):
        with self.assertRaises(ValueError):
            self.verify("CREATE TABLE unrelated(id INTEGER);")

    def test_corrupt_sql_rejected(self):
        with self.assertRaises(sqlite3.Error):
            self.verify(self.sql + "\nTHIS IS NOT SQL;")

    def test_broken_foreign_key_rejected(self):
        with self.assertRaises(ValueError):
            self.verify(self.sql + "\nINSERT INTO product_options(product_id, option_group, option_label) VALUES (999999, 'flavor', 'Synthetic');")

    def test_uncommitted_dump_rejected(self):
        with self.assertRaises(ValueError):
            self.verify(self.sql.removesuffix("COMMIT;"))


if __name__ == "__main__":
    unittest.main()
