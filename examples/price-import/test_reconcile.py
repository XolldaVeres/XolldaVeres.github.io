import sqlite3
import unittest
from io import StringIO
from itertools import permutations

from reconcile import kopecks, load, reconcile


class PriceTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        load(self.db, "catalog.csv")

    def snapshot(self):
        return dict(self.db.execute("SELECT sku, kopecks FROM prices"))

    def test_exact_identifiers_and_repeat_imports(self):
        stats, _ = load(self.db, "supplier.csv")
        self.assertEqual(dict(stats), dict(added=1, updated=1, unchanged=1,
                                           duplicates=1, invalid=3, blocked=3))
        expected = {"0012": 11990, "12": 7700, "ФЛ-07": 48000, "КАБ-04": 2999}
        self.assertEqual(self.snapshot(), expected)
        writes = self.db.total_changes
        for _ in range(2):
            stats, _ = load(self.db, "supplier.csv")
            self.assertEqual(stats["unchanged"], 3)
            self.assertEqual(self.db.total_changes, writes)
            self.assertEqual(self.snapshot(), expected)

    def test_conflict_or_invalid_price_blocks_entire_sku_in_any_order(self):
        before = self.snapshot()
        for other in ("002;30", "002;нет", "002;", "002;40;лишнее"):
            for pair in (["002;40", other], [other, "002;40"]):
                source = StringIO("Артикул;Цена, ₽\n" + "\n".join(pair))
                reconcile(self.db, source)
                self.assertEqual(self.snapshot(), before)

    def test_money(self):
        self.assertEqual(kopecks("0,29"), 29)
        self.assertEqual(kopecks("1.2"), 120)
        for raw in ("", "NaN", "-1", "0", "1e2", "1,005", "9" * 17):
            with self.assertRaises(ValueError):
                kopecks(raw)

    def test_bad_header(self):
        before = self.snapshot()
        with self.assertRaises(ValueError):
            reconcile(self.db, StringIO("Цена;Артикул\n10;12"))
        self.assertEqual(self.snapshot(), before)

    def apply(self, rows, version=None):
        source = StringIO("Артикул;Цена, ₽\n" + rows)
        return reconcile(self.db, source, version=version)

    def test_latest_valid_price_per_sku_wins_in_every_file_order(self):
        files = [(1, "A;10\nB;11"), (2, "B;12\nC;15"), (3, "A;20\nB;18\nB;19")]
        for i, batch in enumerate(permutations(files)):
            with self.subTest(order=[v for v, _ in batch]):
                for version, rows in batch:
                    self.apply(rows.replace(";", f"{i};"), version)
                for sku, price in (("A", 2000), ("B", 1200), ("C", 1500)):
                    self.assertEqual(self.snapshot()[f"{sku}{i}"], price)

    def test_equal_version_is_idempotent_or_conflicting(self):
        load(self.db, "supplier.csv", version=8)
        writes = self.db.total_changes
        stats, _ = self.apply("0012;119.9\n12;99", 8)
        self.assertEqual(stats["unchanged"], 1)
        self.assertEqual(stats["blocked"], 1)
        self.assertEqual(stats["conflict"], 1)
        self.assertEqual(self.db.total_changes, writes)
        self.assertEqual(self.snapshot()["12"], 7700)

    def test_unchanged_price_advances_version_and_rejects_replays(self):
        self.apply("0012;20", 2)
        stats, _ = self.apply("0012;20", 4)
        self.assertEqual(stats["version_advanced"], 1)
        writes = self.db.total_changes
        for version, reason in ((3, "stale"), (None, "missing_version")):
            stats, messages = self.apply("0012;2", version)
            self.assertEqual(stats["blocked"], 1)
            self.assertEqual(stats[reason], 1)
            self.assertIn("0012", messages[0])
            self.assertEqual(self.db.total_changes, writes)
        self.assertEqual(self.snapshot()["0012"], 2000)
        self.apply("0012;25\n12;19")
        self.assertEqual(self.snapshot()["0012"], 2000)
        self.assertEqual(self.snapshot()["12"], 1900)

    def test_migrates_existing_two_column_catalogue(self):
        self.db.execute("DROP TABLE prices")
        self.db.execute("CREATE TABLE prices (sku TEXT PRIMARY KEY, kopecks INTEGER)")
        self.db.execute("INSERT INTO prices VALUES ('0012', 599)")
        self.db.commit()
        self.apply("0012;5,99", 5)
        self.apply("0012;99", 4)
        self.assertEqual(self.snapshot(), {"0012": 599})

    def test_invalid_versions_cannot_change_prices(self):
        writes = self.db.total_changes
        for invalid in (0, -1, True, 1.0, "5", 2**63):
            with self.subTest(version=invalid), self.assertRaises(ValueError):
                self.apply("0012;20", invalid)
        self.assertEqual(self.db.total_changes, writes)
