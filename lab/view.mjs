export const el = (id) => document.getElementById(id);
export function node(tag, text, css) {
  const x = document.createElement(tag);
  if (text !== undefined) x.textContent = text;
  if (css) x.className = css;
  return x;
}
export function line(parent, values) {
  const r = node("tr");
  for (const s of values) r.append(node("td", s));
  parent.append(r);
  return r;
}
export function kpis(parent, values) {
  parent.replaceChildren();
  for (const [amount, label] of values) {
    const b = node("div");
    b.append(node("strong", amount), node("span", label));
    parent.append(b);
  }
}
export async function read(file, limit) {
  if (!file || file.size > limit) throw Error("Файл слишком большой или недоступен.");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw Error("Не удалось открыть файл. Выберите текст в кодировке UTF-8.");
  }
}
