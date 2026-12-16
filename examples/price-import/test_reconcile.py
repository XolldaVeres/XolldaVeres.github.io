import sqlite3
import unittest
from io import StringIO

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
