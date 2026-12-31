"""Small single-supplier price reconciliation demo. Python 3.10+."""
import csv
import re
import sqlite3
from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
HEADER = ["Артикул", "Цена, ₽"]


def kopecks(raw):
    # Bound input precision before conversion. No rounding of fractional kopecks.
    if not re.fullmatch(r"[0-9]{1,15}(?:[.,][0-9]{1,2})?", raw):
        raise ValueError("ожидается цена с точностью до копейки")
    amount = int(Decimal(raw.replace(",", ".")) * 100)
    if amount == 0:
        raise ValueError("цена должна быть положительной")
    return amount


def _version_issue(version, old_version, price_changed):
    if old_version is None:
        return None
    if version is None:
        return "missing_version", f"нет версии прайса, уже принята версия {old_version}"
    if version < old_version:
        return "stale", f"версия {version} старее принятой {old_version}"
    if version == old_version and price_changed:
        return "conflict", f"для версии {version} уже принята другая цена"
    return None


def reconcile(db, source, *, version=None):
    """Apply one supplier file, ordering accepted prices independently for each SKU."""
    if version is not None and (type(version) is not int or not 1 <= version < 2**63):
        raise ValueError("версия прайса должна быть целым числом от 1 до 2⁶³ − 1")
    rows = csv.reader(source, delimiter=";", strict=True)
    if next(rows, None) != HEADER:
        raise ValueError("неверный заголовок CSV")

    # Read the entire file before writing, so even a late conflict blocks the SKU.
    groups = defaultdict(list)
    counts = Counter()
    notes = []
    for row in rows:
        number = rows.line_num
        sku = row[0] if row else ""
        if not sku or sku != sku.strip():
            counts["invalid"] += 1
            notes.append(f"Строка {number} — артикул пуст или содержит пробел с краю")
            continue
        try:
            if len(row) != 2:
                raise ValueError("ожидаются два поля")
            price = kopecks(row[1])
        except ValueError as error:
            counts["invalid"] += 1
            notes.append(f"Строка {number}, {sku} — {error}")
            price = None
        groups[sku].append((number, price))

    with db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS prices (
            sku TEXT PRIMARY KEY NOT NULL, kopecks INTEGER NOT NULL CHECK(kopecks > 0),
            version INTEGER CHECK(version > 0)
        )""")
        if "version" not in {row[1] for row in db.execute("PRAGMA table_info(prices)")}:
            db.execute("ALTER TABLE prices ADD COLUMN version INTEGER CHECK(version > 0)")
        for sku, entries in groups.items():
            prices = {value for _, value in entries}
            if None in prices or len(prices) > 1:
                numbers = ", ".join(str(n) for n, _ in entries)
                reason = "ошибка цены" if None in prices else "разные цены"
                notes.append(f"{sku} — {reason} в строках {numbers}, пропущен")
                counts["blocked"] += 1
                continue
            if len(entries) > 1:
                counts["duplicates"] += len(entries) - 1
                notes.append(f"{sku} — повторные строки {', '.join(str(n) for n, _ in entries[1:])}")
            price = entries[0][1]
            old = db.execute("SELECT kopecks, version FROM prices WHERE sku = ?", (sku,)).fetchone()
            if old is None:
                db.execute("INSERT INTO prices (sku, kopecks, version) VALUES (?, ?, ?)",
                           (sku, price, version))
                counts["added"] += 1
                continue

            old_price, old_version = old
            issue = _version_issue(version, old_version, price != old_price)
            if issue:
                reason, message = issue
                counts[reason] += 1
                counts["blocked"] += 1
                notes.append(f"{sku} — {message}")
                continue
            if price == old_price and version == old_version:
                counts["unchanged"] += 1
                continue
            # A newer file with the same price must still supersede earlier files.
            db.execute("UPDATE prices SET kopecks = ?, version = ? WHERE sku = ?",
                       (price, version, sku))
            counts["updated" if price != old_price else "version_advanced"] += 1
    return counts, notes


def load(db, name, *, version=None):
    with (HERE / name).open(encoding="utf-8-sig", newline="") as source:
        return reconcile(db, source, version=version)


if __name__ == "__main__":
    conn = sqlite3.connect(":memory:")
    load(conn, "catalog.csv")
    for run in range(1, 4):
        stats, messages = load(conn, "supplier.csv")
        print(f"Проход {run} · добавлено {stats['added']}, обновлено {stats['updated']}, "
              f"без изменений {stats['unchanged']}, на проверку {stats['blocked']} арт.")
        if run == 1:
            print(*messages, sep="\n")
    print("\nИтоговый каталог")
    for code, value in conn.execute("SELECT sku, kopecks FROM prices ORDER BY sku"):
        print(f"{code:8} {value // 100:6},{value % 100:02} ₽")
    conn.close()
