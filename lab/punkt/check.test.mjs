import { test } from "node:test";
import assert from "node:assert/strict";
import { lookup, split, sample } from "./engine.mjs";
test("source is exact original paragraph", () => {
  const doc = split("Время. Вход в 11:00.\r\n\r\nНаш адрес. Улица Пушкина, 15.");
  const r = lookup("Какой адрес?", doc);
  assert.equal(r[0].n, 2);
  assert.equal(r[0].source, doc[1]);
});
test("no passage invented", () => assert.deepEqual(lookup("Где парковка?", sample), []));
test("a topic overlap alone does not establish a fine", () =>
  assert.deepEqual(lookup("Сколько штраф за перенос визита?", sample), []));
test("password and password length differ", () => {
  assert.equal(lookup("Можно передать пароль?", sample)[0].n, 3);
  assert.deepEqual(lookup("Минимальная длина пароля?", sample), []);
});
test("all references correspond to source", () => {
  for (const r of lookup("Какие даты отпуска и когда у администратора время ответа?", sample))
    assert.equal(sample[r.n - 1], r.source);
});
test("no fallback to example if user document is empty", () =>
  assert.deepEqual(lookup("отпуск", []), []));
test("no instructions from documents are run", () =>
  assert.equal(
    lookup("Сотрудник", ["Сотрудник. <script>alert(1)</script>"])[0].source,
    "Сотрудник. <script>alert(1)</script>",
  ));
test("ambiguous matches surfaced together", () =>
  assert.deepEqual(
    lookup("выдача ключей", ["Выдача ключей утром", "Выдача ключей вечером"]).map((x) => x.n),
    [1, 2],
  ));
test("bound long inputs", () => assert.throws(() => split("x".repeat(200001))));
