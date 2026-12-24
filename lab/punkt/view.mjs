import { lookup, split, sample } from "./engine.mjs";
import { el, node, kpis, read, line } from "../view.mjs";
import { results } from "./results.mjs";
let all = false,
  version = 0;
const input = el("content"),
  matches = el("matches");
function search() {
  matches.replaceChildren();
  el("sources").replaceChildren();
  try {
    const parts = split(input.value);
    if (!parts.length) throw Error("Добавьте текст или верните пример.");
    for (const [i, p] of parts.entries()) {
      const block = node("p", "§ " + (i + 1) + " · " + p, "source");
      block.id = "p" + (i + 1);
      block.tabIndex = -1;
      el("sources").append(block);
    }
    const found = lookup(el("question").value, parts);
    if (!found.length)
      matches.append(
        node(
          "p",
          "Подходящего фрагмента не нашлось. Проверьте текст или измените вопрос.",
          "box warn",
        ),
      );
    for (const hit of found) {
      const block = node("div", null, "box");
      const link = node("a", "Открыть абзац " + hit.n + " ↓", "textlink");
      link.href = "#p" + hit.n;
      link.onclick = () => {
        el("doc").open = true;
        requestAnimationFrame(() => el("p" + hit.n).focus());
      };
      block.append(
        node("strong", "§ " + hit.n + " · Возможное совпадение"),
        node("p", hit.source),
        node("br"),
        link,
      );
      matches.append(block);
    }
  } catch (e) {
    matches.append(node("p", e.message, "box warn"));
  }
}
function invalidate() {
  matches.replaceChildren(node("p", "Документ изменён. Нажмите «Искать по этому тексту».", "box"));
  el("sources").replaceChildren();
}
el("question").oninput = () => matches.replaceChildren();
el("search").onsubmit = (e) => {
  e.preventDefault();
  search();
};
el("suggest").onclick = (e) => {
  if (e.target.tagName === "BUTTON") {
    el("question").value = e.target.textContent;
    search();
  }
};
el("use").onclick = () => {
  search();
  matches.scrollIntoView({ block: "nearest" });
};
el("reset").onclick = () => {
  version++;
  el("readFile").value = "";
  input.value = sample.join("\n\n");
  search();
};
input.oninput = () => {
  version++;
  el("readFile").value = "";
  invalidate();
};
el("readFile").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const tag = ++version;
  invalidate();
  input.value = "";
  try {
    const text = await read(file, 700000);
    split(text);
    if (tag === version) {
      input.value = text;
      search();
    }
  } catch (e) {
    if (tag === version) matches.replaceChildren(node("p", e.message, "box warn"));
  }
};
function render() {
  el("lines").replaceChildren();
  for (const r of results.filter((x) => all || !x.match)) {
    const row = line(el("lines"), [
      r.question,
      ...[r.expected, r.actual, r.naive].map((a) => a.join(", ") || "—"),
    ]);
    row.children[2].className = r.match ? "good" : "warn";
  }
  el("more").textContent = all ? "Только ошибки" : "Все " + results.length + " вопросов";
}
el("more").onclick = () => {
  all = !all;
  render();
};
kpis(el("stats"), [
  [results.filter((x) => x.base).length + " / " + results.length, "Простое совпадение слов"],
  [results.filter((x) => x.match).length + " / " + results.length, "С учётом форм и синонимов"],
  [results.filter((x) => !x.match).length, "Ошибок в новой версии"],
]);
render();
el("reset").click();
if (/^#p\d+$/.test(location.hash)) {
  el("doc").open = true;
  el(location.hash.slice(1))?.focus();
}
