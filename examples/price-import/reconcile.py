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


def reconcile(db, source):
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
        db.execute("""CREATE TABLE IF NOT EXISTS prices (
            sku TEXT PRIMARY KEY NOT NULL, kopecks INTEGER NOT NULL CHECK(kopecks > 0)
        )""")
        db.execute("BEGIN IMMEDIATE")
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
            old = db.execute("SELECT kopecks FROM prices WHERE sku = ?", (sku,)).fetchone()
            if old is None:
                db.execute("INSERT INTO prices VALUES (?, ?)", (sku, price))
                counts["added"] += 1
            elif old[0] != price:
                db.execute("UPDATE prices SET kopecks = ? WHERE sku = ?", (price, sku))
                counts["updated"] += 1
            else:
                counts["unchanged"] += 1
    return counts, notes


def load(db, name):
    with (HERE / name).open(encoding="utf-8-sig", newline="") as source:
        return reconcile(db, source)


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
