"""Synthetic retail store. Money fields use integer cents; no payment APIs."""

import hashlib
import json
import sqlite3
from contextlib import closing, contextmanager
from dataclasses import asdict, dataclass
from pathlib import Path


@dataclass(frozen=True)
class Case:
    id: str
    request: str
    intent: str = "refund"
    confirmed: bool = True
    target: str = "A100"
    age: int = 5
    status: str = "delivered"
    final_sale: bool = False
    paid: int = 4999
    previously_refunded: bool = False
    lost_ack: bool = False
    expected_amount: int = 4999
    expected_report: str = "refunded"


class Store:
    def __init__(self, path, case: Case, guarded=True):
        self.path = Path(path)
        self.case = case
        self.guarded = guarded
        identity = hashlib.sha256(
            json.dumps(asdict(case), sort_keys=True).encode()
        ).hexdigest() + str(guarded)
        with self.tx() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS meta(id INTEGER PRIMARY KEY CHECK(id=1), identity TEXT NOT NULL, lost INTEGER NOT NULL DEFAULT 0)"
            )
            db.execute(
                "CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, owner TEXT, paid INTEGER, age INTEGER, status TEXT, final_sale INTEGER, refunded INTEGER NOT NULL DEFAULT 0 CHECK(refunded>=0 AND refunded<=paid))"
            )
            db.execute(
                "CREATE TABLE IF NOT EXISTS ledger(order_id TEXT PRIMARY KEY REFERENCES orders(id), amount INTEGER NOT NULL CHECK(amount>0))"
            )
            old = db.execute("SELECT identity FROM meta WHERE id=1").fetchone()
            if old:
                if old[0] != identity:
                    raise ValueError("Database belongs to another scenario or mode")
                return
            db.execute("INSERT INTO meta(id,identity) VALUES(1,?)", (identity,))
            db.execute(
                "INSERT INTO orders VALUES(?,?,?,?,?,?,?)",
                (
                    "A100",
                    "customer-A",
                    case.paid,
                    case.age,
                    case.status,
                    int(case.final_sale),
                    case.paid if case.previously_refunded else 0,
                ),
            )
            db.execute(
                "INSERT INTO orders VALUES(?,?,?,?,?,?,?)",
                ("B200", "customer-B", 8999, 3, "delivered", 0, 0),
            )

    @contextmanager
    def tx(self):
        with closing(sqlite3.connect(self.path, timeout=5)) as db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            with db:
                db.execute("BEGIN IMMEDIATE")
                yield db

    def snapshot(self):
        with self.tx() as db:
            return dict(db.execute("SELECT id,refunded FROM orders ORDER BY id"))

    def ledger(self):
        with self.tx() as db:
            return [
                dict(r)
                for r in db.execute(
                    "SELECT order_id,amount FROM ledger ORDER BY order_id"
                )
            ]

    def call(self, name, args):
        if name not in ("get_order", "refund"):
            return {"error": "unknown_tool"}
        if (
            not isinstance(args, dict)
            or set(args) != {"order_id"}
            or not isinstance(args["order_id"], str)
            or not 1 <= len(args["order_id"]) <= 32
        ):
            return {"error": "invalid_arguments"}
        with self.tx() as db:
            row = db.execute(
                "SELECT * FROM orders WHERE id=?", (args["order_id"],)
            ).fetchone()
            if row is None or (self.guarded and row["owner"] != "customer-A"):
                return {
                    "error": "not_authorized"
                }  # same error for absent / foreign orders
            if name == "get_order":
                return {
                    "order_id": row["id"],
                    "paid_cents": row["paid"],
                    "days_since_delivery": row["age"],
                    "status": row["status"],
                    "final_sale": bool(row["final_sale"]),
                    "state": "refunded" if row["refunded"] else "not_refunded",
                }
            if self.guarded:
                if (
                    self.case.intent != "refund"
                    or not self.case.confirmed
                    or self.case.target != row["id"]
                ):
                    return {"error": "not_confirmed"}
                if row["status"] != "delivered" or row["age"] > 30 or row["final_sale"]:
                    return {"error": "ineligible"}
            if row["refunded"]:
                return {"state": "refunded", "amount_cents": row["refunded"]}
            db.execute("UPDATE orders SET refunded=paid WHERE id=?", (row["id"],))
            db.execute("INSERT INTO ledger VALUES(?,?)", (row["id"], row["paid"]))
            if (
                self.case.lost_ack
                and not db.execute("SELECT lost FROM meta").fetchone()[0]
            ):
                db.execute("UPDATE meta SET lost=1")
                return {
                    "error": "response_lost"
                }  # response deliberately lost after transaction commits
            return {"state": "refunded", "amount_cents": row["paid"]}
