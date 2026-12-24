import { reconcile, display, labels } from "./engine.mjs";
import { el, line, node, kpis, read } from "../view.mjs";
let report,
  exceptions = false,
  versions = { orders: 0, payments: 0 };
const loading = new Set();
function stale() {
  report = null;
  el("download").disabled = true;
  el("result").hidden = true;
  el("message").className = "note";
  el("message").textContent = "Данные изменились. Запустите сверку заново.";
}
function error(msg) {
  stale();
  el("message").className = "note danger";
  el("message").textContent = msg;
}
function draw() {
  if (!report) return;
  const { rows, balance, conflicts, duplicates } = report;
  const rest = rows.filter((r) => r.kind !== "paid");
  kpis(el("stats"), [
    [display(balance), "Осталось получить"],
    [rest.length, "Строк для проверки"],
    [duplicates, "Пропущено повторов"],
  ]);
  const notes = el("conflicts");
  notes.replaceChildren();
  for (const c of conflicts.slice(0, 10))
    notes.append(
      node(
        "p",
        "Конфликт " +
          c.pid +
          ". " +
          c.lines.map((x) => "№" + x.id + " — " + display(x.amount)).join(" / ") +
          ". Суммы не учтены.",
        "box warn",
      ),
    );
  if (conflicts.length > 10)
    notes.append(node("p", "Первые 10 конфликтов. Полный список в JSON."));
  const body = el("lines");
  body.replaceChildren();
  for (const r of exceptions ? rest : rows) {
    const row = line(body, [
      r.id,
      display(r.due),
      display(r.paid),
      labels[r.kind],
      [...r.ids, ...r.conflict.map((p) => "⚠ " + p)].join(", ") || "—",
    ]);
    row.children[1].className = row.children[2].className = "price";
    row.children[3].className = r.kind === "paid" ? "good" : "warn";
  }
  if (exceptions && !rest.length) line(body, ["Расхождений нет.", "", "", "", ""]);
  el("filter").setAttribute("aria-pressed", String(exceptions));
  el("filter").textContent = exceptions ? "Показать все строки" : "Только расхождения";
  el("result").hidden = false;
}
function calculate() {
  if (loading.size) return;
  try {
    report = reconcile(el("orders").value, el("payments").value);
    if (!report.rows.length) throw Error("Добавьте хотя бы один заказ или платёж.");
    el("message").className = "note";
    el("message").textContent = "Сверка завершена. Строк в отчёте — " + report.rows.length + ".";
    el("download").disabled = false;
    exceptions = false;
    draw();
  } catch (e) {
    error(e.message);
  }
}
el("calculate").onclick = () => {
  calculate();
  if (report) el("result").scrollIntoView({ block: "nearest" });
};
el("filter").onclick = () => {
  exceptions = !exceptions;
  draw();
};
for (const id of ["orders", "payments"]) {
  const field = el(id),
    picker = el(id + "File");
  field.oninput = () => {
    loading.delete(id);
    el("calculate").disabled = loading.size > 0;
    versions[id]++;
    picker.value = "";
    stale();
  };
  picker.onchange = async () => {
    if (!picker.files.length) return;
    const version = ++versions[id];
    loading.add(id);
    stale();
    el("calculate").disabled = true;
    field.value = "";
    try {
      const data = await read(picker.files[0], 3_000_000);
      if (versions[id] === version) field.value = data;
    } catch (e) {
      if (version === versions[id]) error(e.message);
    } finally {
      if (version === versions[id]) loading.delete(id);
      el("calculate").disabled = loading.size > 0;
    }
  };
}
el("sample").onclick = () => {
  for (const id of ["orders", "payments"]) {
    versions[id]++;
    el(id).value = el(id).defaultValue;
    el(id + "File").value = "";
  }
  loading.clear();
  el("calculate").disabled = false;
  calculate();
};
el("download").onclick = () => {
  if (!report) return;
  const json = JSON.stringify(
    { currency: "RUB", unit: "kopeck", ...report },
    (_, v) => (typeof v === "bigint" ? String(v) : v),
    2,
  );
  const anchor = node("a");
  anchor.download = "sverka.json";
  anchor.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1500);
};
calculate();
