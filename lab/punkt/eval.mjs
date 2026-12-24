import fs from "node:fs";
import { baseline, lookup, sample } from "./engine.mjs";
import assert from "node:assert/strict";
const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
assert.deepEqual(sample, Object.values(JSON.parse(read("sections.json")).sections));
const data = read("questions.jsonl")
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));
export const results = data.map(({ id, question, expected }) => {
  const actual = lookup(question)
      .map((x) => x.n)
      .sort((a, b) => a - b),
    naive = baseline(question);
  return {
    id,
    question,
    expected,
    actual,
    naive,
    match: expected.join() == actual.join(),
    base: expected.join() == naive.join(),
  };
});
const right = results.filter((x) => x.match).length,
  control = results.filter((x) => x.base).length;
console.log({ questions: data.length, right, control });
for (let r of results) if (!r.match) console.log(r.id, r.expected, "→", r.actual);
fs.writeFileSync(
  new URL("results.mjs", import.meta.url),
  "export const results = " + JSON.stringify(results, null, 1) + "\n",
);
