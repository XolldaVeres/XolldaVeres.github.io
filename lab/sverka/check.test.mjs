import { test } from "node:test";
import assert from "node:assert/strict";
import { reconcile, money, display, parseCSV } from "./engine.mjs";
const match = (a, b) => reconcile("order_id;amount\n" + a, "payment_id;order_id;amount\n" + b);
test("cents, not floating point", () => {
  assert.equal(money("10 132,05"), 1013205n);
  assert.equal(display(123456n).replace(/\s/g, ""), "1234,56₽");
  assert.equal(match("A;0.30", "p;A;0.1\nq;A;0.2").rows[0].kind, "paid");
});
test("unambiguous amounts", () => {
  for (const v of [
    "-2",
    "0",
    "0.001",
    "1e3",
    "1 45",
    "12,",
    "+5",
    "1.2.3",
    "Infinity",
    "10000000000001",
    "2 ₽",
  ])
    assert.throws(() => money(v));
});
test("quoted csv, BOM, unicode, delimiter and line breaks", () => {
  assert.deepEqual(parseCSV('\uFEFFa,b\r\n"42,99","Б""Б\nт"\r\n'), [
    ["a", "b"],
    ["42,99", 'Б"Б\nт'],
  ]);
  assert.equal(
    reconcile('заказ,сумма\n001,"1,35"', "платёж,заказ,сумма\n3,001,1.35").rows[0].kind,
    "paid",
  );
});
test("duplicate payment normalized, counted once", () => {
  const r = match("001;20", "t;001;20\nt;001;20.00");
  assert.equal(r.duplicates, 1);
  assert.equal(r.rows[0].paid, 2000n);
  assert.equal(r.rows[0].kind, "paid");
});
test("contradictory ids excluded on both orders and listed", () => {
  const r = match("A;1\nB;5", "x;A;1\nx;B;3\nz;B;5");
  assert.deepEqual(
    r.rows.map((x) => x.kind),
    ["conflict", "conflict"],
  );
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.rows[0].paid, 0n);
  assert.equal(r.rows[1].paid, 500n);
});
test("missing, short, over, orphan", () => {
  const r = match("A;10\nB;20\nC;30", "q;B;11\nz;C;31\nw;D;1");
  assert.deepEqual(
    r.rows.map((x) => x.kind),
    ["unpaid", "partial", "over", "orphan"],
  );
  assert.equal(r.balance, 1900n);
  assert.equal(r.rows[3].due, null);
});
test("rejects ambiguity, no silent column guessing", () => {
  for (const a of ["a;1\na;1", ";3", "id;1;a", 'id;"3', 'id;"3"abc', 'id;3"', 'id;"3\n3"'])
    assert.throws(() => match(a, "p;a;1"));
  assert.throws(() => reconcile("id;sum\na;3", "id;order;sum\n1;a;3"));
});
test("payment-only file remains reviewable", () =>
  assert.equal(match("", "p;A;20").rows[0].kind, "orphan"));
test("id spaces are trimmed, leading zeros preserved", () =>
  assert.deepEqual(
    match(" 01 ;4", "p;1;4").rows.map((x) => x.id),
    ["01", "1"],
  ));
test("bounded input", () => assert.throws(() => parseCSV("id;amount\n" + "a".repeat(1000001))));
