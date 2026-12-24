// Retrieval, never generation. Result indices always refer to the displayed paragraphs.
import { sample } from "./fixture.mjs";
export { sample };
export function split(text) {
  if (text.length > 200000) throw Error("Максимальный размер — 200 000 символов.");
  const parts = text
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (parts.length > 1500) throw Error("Документ содержит больше 1 500 абзацев.");
  return parts;
}
const stop = new Set(
  "как какой какие какая какое кого кому какое есть меня зачем где что когда чем при после что нужно надо кто новый мне можно ваш вам пока еще мою хочу чуть свой какие если какой только что сколько чему имеет нас для его так мне уже которого чего это был была будут где почему дней эту или про мне нужно каким наш запрашивать чтобы этим ли сейчас чтобы".split(
    " ",
  ),
);
const normalize = (w) => w.normalize("NFKC").toLowerCase().replace(/ё/g, "е");
function stem(w) {
  const dict = [
    [/^(дней|дни|день|дня|днями)$/, "день"],
    [/^(отдых|отдохн|отпуск)/, "отпуск"],
    [/^(доступ)/, "доступ"],
    [/^(переда|отда|отнес|направ)/, "передать"],
    [/^(потер|утер|потеря)/, "потеря"],
    [/^(встреч|прием|визит)/, "визит"],
    [/^(поездк|командиров)/, "поездка"],
    [/^(перенос|перенес|измен|перестав)/, "изменить"],
    [/^(обрат|писа|написа)/, "обращение"],
    [/^(договор|соглас)/, "согласовать"],
    [/^(дли[нт]|продолжител|количеств)/, "длина"],
    [/^(парол)/, "пароль"],
    [/^(ответ|отвеч)/, "ответ"],
    [/^(возвра|вернул)/, "возврат"],
  ];
  for (const [pattern, key] of dict) if (pattern.test(w)) return key;
  return w.length > 4
    ? w.replace(
        /(иями|ями|ому|ыми|ами|ого|его|ему|иться|аться|ить|ать|яет|ают|ить|ят|ов|ей|ом|ам|ем|ий|ие|ые|ый|ой|ая|ою|ую|ах|ых|ны|ут|а|у|е|и|ы|я|ю|ь)$/,
        "",
      )
    : w;
}
function words(text) {
  return normalize(text).match(/[\p{L}\d]+/gu) ?? [];
}
const terms = (text) => [
  ...new Set(
    words(text)
      .filter((w) => w.length > 2 && !stop.has(w))
      .map(stem),
  ),
];
const precise =
  /^(штраф|цен[аы]|стоимост|длина|преми|максим|миним|лимит|сколько.угодно|бесплат|платн|сто[ия]т|санкци|процент|тариф|скидк|телефон|адрес|увольн|пен[ия]|парковк|налог|размер|оплат|гарант)/;
export function lookup(query, parts = sample) {
  if (query.length > 600) throw Error("Вопрос длиннее 600 символов.");
  const q = terms(query),
    required = q.filter((w) => precise.test(w));
  if (!q.length || !parts.length) return [];
  const docs = parts.map((p) => new Set(terms(p)));
  const weight = new Map(
    q.map((w) => [
      w,
      Math.log(1 + (parts.length + 1) / (docs.filter((set) => set.has(w)).length + 1)),
    ]),
  );
  const results = [];
  docs.forEach((set, i) => {
    const matches = q.filter((w) => set.has(w));
    if (!matches.length || required.some((w) => !set.has(w))) return;
    if (matches.length < 2 && q.length > 3) return;
    if (
      matches.length === 1 &&
      [
        "сотрудник",
        "день",
        "дата",
        "дат",
        "обращение",
        "передать",
        "время",
        "согласовать",
        "ответ",
      ].includes(matches[0]) &&
      q.length > 1
    )
      return;
    const score = matches.reduce((v, w) => v + weight.get(w), 0);
    results.push({ n: i + 1, source: parts[i], score, matches });
  });
  results.sort((a, b) => b.score - a.score);
  return results.filter((r) => r.score >= results[0].score * 0.52).slice(0, 3);
}
export function baseline(query, parts = sample) {
  const terms = new Set(words(query).filter((w) => w.length > 2 && !stop.has(w)));
  const scores = parts.map((p) => new Set(words(p).filter((x) => terms.has(x))).size);
  return Math.max(...scores) ? [scores.indexOf(Math.max(...scores)) + 1] : [];
}
