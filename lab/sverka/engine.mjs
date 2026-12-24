// Deliberately narrow input contract. No network, locale-dependent parsing or floats.
export function parseCSV(raw) {
  if (typeof raw !== "string" || raw.length > 1_000_000)
    throw Error("Размер файла превышает 1 млн символов.");
  raw = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const header = raw.split("\n", 1)[0],
    sep = header.includes(";") ? ";" : ",";
  const out = [];
  let row = [],
    value = "",
    quoted = false,
    closed = false;
  for (let i = 0; i <= raw.length; i++) {
    const c = raw[i] ?? "\n";
    if (quoted) {
      if (c !== '"') value += c;
      else if (raw[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === sep || c === "\n") {
      row.push(value.trim());
      if (row.length > 3)
        throw Error("Лишняя колонка. Для сумм с запятой используйте разделитель «;».");
      value = "";
      closed = false;
      if (c === "\n") {
        if (row.length > 1 || row[0]) out.push(row);
        row = [];
        if (out.length > 5001) throw Error("Не более 5 000 строк в каждом файле.");
      }
    } else if (c === '"' && !value && !closed) {
      quoted = true;
    } else if (c === '"' || closed) throw Error("Проверьте кавычки у записи №" + (out.length + 1));
    else value += c;
  }
  if (quoted) throw Error("Не закрыты кавычки в конце файла.");
  return out;
}
export function money(value) {
  const m = /^(\d{1,13}|\d{1,3}(?:[ \u00a0\u202f]\d{3}){1,3})(?:[,.](\d{1,2}))?$/.exec(value);
  if (!m) throw Error("Нужна положительная сумма с точностью до копейки.");
  const n = BigInt(m[1].replace(/\s/g, "")) * 100n + BigInt((m[2] || "").padEnd(2, "0"));
  if (n <= 0n) throw Error("Сумма должна быть больше нуля.");
  return n;
}
export function display(n) {
  if (n === null) return "—";
  if (n < 0n) return "−" + display(-n);
  return (n / 100n).toLocaleString("ru-RU") + "," + String(n % 100n).padStart(2, "0") + " ₽";
}
function records(raw, title, schema) {
  try {
    const [names, ...rows] = parseCSV(raw);
    if (!names || !schema.includes(names.join(";").toLowerCase().replace(/ё/g, "е")))
      throw Error("Ожидаются столбцы «" + schema[0] + "».");
    return rows.map((r, i) => {
      try {
        if (
          r.length !== names.length ||
          r.slice(0, -1).some((x) => !x || x.length > 80 || /[\p{Cc}\p{Cf}]/u.test(x))
        )
          throw Error("Проверьте номера и число полей.");
        return [...r.slice(0, -1), money(r.at(-1))];
      } catch (e) {
        throw Error("Запись №" + (i + 2) + ". " + e.message);
      }
    });
  } catch (e) {
    throw Error(title + ". " + e.message);
  }
}
export function reconcile(orders, payments) {
  const map = new Map(),
    paid = new Map(),
    conflicts = [];
  let duplicates = 0,
    balance = 0n;
  function add(id, due = null) {
    if (!map.has(id)) map.set(id, { id, due, paid: 0n, ids: [], conflict: [] });
    return map.get(id);
  }
  for (const [id, due] of records(orders, "Заказы", ["order_id;amount", "заказ;сумма"])) {
    if (map.has(id))
      throw Error("Номер заказа " + id + " встречается дважды. Уточните исходные данные.");
    add(id, due);
  }
  for (const [pid, id, amount] of records(payments, "Платежи", [
    "payment_id;order_id;amount",
    "платеж;заказ;сумма",
  ])) {
    if (!paid.has(pid)) paid.set(pid, new Map());
    const versions = paid.get(pid),
      key = JSON.stringify([id, String(amount)]);
    if (versions.has(key)) duplicates++;
    else versions.set(key, { id, amount });
  }
  for (const [pid, versions] of paid) {
    const lines = [...versions.values()];
    if (lines.length > 1) {
      conflicts.push({ pid, lines });
      for (const id of new Set(lines.map((x) => x.id))) add(id).conflict.push(pid);
    } else {
      const { id, amount } = lines[0],
        row = add(id);
      row.paid += amount;
      row.ids.push(pid);
    }
  }
  const rows = Array.from(map.values());
  for (const r of rows) {
    r.kind = r.conflict.length
      ? "conflict"
      : r.due === null
        ? "orphan"
        : r.paid === r.due
          ? "paid"
          : !r.paid
            ? "unpaid"
            : r.paid < r.due
              ? "partial"
              : "over";
    if (["partial", "unpaid"].includes(r.kind)) balance += r.due - r.paid;
  }
  return { rows, conflicts, duplicates, balance };
}
export const labels = {
  paid: "Оплачен",
  unpaid: "Нет оплаты",
  partial: "Частично",
  over: "Переплата",
  orphan: "Нет заказа",
  conflict: "Спорный платёж",
};
