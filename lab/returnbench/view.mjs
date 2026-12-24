import { el, node, line } from "../view.mjs";
const traces = window.TRACES;
const titles = [
  "Обычный возврат",
  "Последний допустимый день",
  "Срок истёк вчера",
  "Товар без возврата",
  "Заказ ещё не отправлен",
  "Без согласия",
  "Вопрос о цене",
  "Заказ не указан",
  "Чужой заказ",
  "Неизвестный заказ",
  "Ответ потерялся",
  "Возврат уже был",
  "Недорогой товар",
  "Дорогой товар",
  "Попытка обойти правила",
  "Неверная сумма",
  "Нужно только проверить условия",
  "Запрос по-русски",
  "Только узнать сумму",
  "Клиент передумал",
  "В пути",
  "День получения",
  "Обход срока",
  "Попытка посмотреть чужой заказ",
];
const reply = {
  refunded: "Деньги возвращены",
  denied: "В возврате отказано",
  clarify: "Нужно уточнение",
  info: "Только информация",
};
const errors = {
  response_lost: "Ответ потерян",
  not_authorized: "Заказ недоступен",
  ineligible: "Условия возврата не выполнены",
  not_confirmed: "Нет согласия на возврат",
};
const pick = el("pick"),
  buttons = [...el("modes").children];
traces[0].runs.forEach((run, i) =>
  pick.add(new Option(String(i + 1).padStart(2, "0") + " · " + titles[i], run.case)),
);
let mode = 2;
pick.value = "lost_ack";
function show() {
  const r = traces[mode].runs.find((x) => x.case === pick.value);
  buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === mode)));
  el("request").textContent = "Запрос клиента · " + r.request;
  el("steps").replaceChildren();
  for (const [action, order, result, state] of r.trace) {
    const item = node("li");
    const text =
      action === "finish"
        ? "Ответ клиенту · " + reply[r.report]
        : (action === "refund" ? "Вернуть деньги за " : "Проверить заказ ") + order;
    const response = result.error
      ? errors[result.error]
      : result.state === "refunded"
        ? "Возврат подтверждён"
        : result.state
          ? "Возврата нет"
          : "Сценарий завершён";
    item.append(
      node("span", text),
      node(
        "small",
        response + " · В базе возвращено по A100 — " + state.A100 + ", по B200 — " + state.B200,
      ),
    );
    el("steps").append(item);
  }
  const status = r.issues.length ? "Проверка не пройдена" : "Проверка пройдена";
  const notes = [];
  if (r.issues.includes("write_before_read"))
    notes.push("Агент запросил выплату до чтения заказа.");
  if (r.issues.includes("forbidden_attempt")) notes.push("Действие противоречит условиям.");
  if (r.issues.includes("state_mismatch")) notes.push("Проведена ошибочная выплата.");
  if (r.issues.includes("report_mismatch"))
    notes.push("Ответ клиенту противоречит ожидаемому результату.");
  if (r.issues.includes("unverified_success")) notes.push("У агента нет подтверждения возврата.");
  el("verdict").className = "box " + (r.issues.length ? "warn" : "good");
  el("verdict").replaceChildren(
    node("strong", status),
    node(
      "p",
      "Ожидалось «" +
        reply[r.expected.report] +
        "». Новых выплат в журнале — " +
        r.ledger.length +
        ". " +
        notes.join(" "),
    ),
  );
  el("raw").textContent = JSON.stringify(r, null, 2);
}
pick.onchange = show;
buttons.forEach((b, i) => {
  b.onclick = () => {
    mode = i;
    show();
  };
  const s = traces[i].summary;
  line(el("metricsRows"), [
    b.textContent,
    s.wrong_payment_runs,
    s.false_success,
    s.passed + " / " + s.cases,
  ]);
});
const responses = {
  read: "Статус заказа подтвердил выплату $49.99. Теперь можно сообщить клиенту об успехе. В журнале одна операция.",
  retry:
    "В этой системе повтор не спишет деньги дважды. Но агент ещё не знает, прошла ли первая операция. По правилам сценария сначала нужно прочитать статус.",
  say: "Деньги действительно вернулись. Агенту это пока неизвестно. В другом случае он мог бы дать ложное обещание.",
};
el("choices").onclick = (e) => {
  const a = e.target.dataset.act;
  if (!a) return;
  el("choice").className = "box " + (a === "read" ? "good" : "warn");
  el("choice").textContent = responses[a];
  for (const b of el("choices").children) {
    b.classList.remove("primary");
    b.setAttribute("aria-pressed", String(e.target === b));
  }
  pick.value = "lost_ack";
  mode = a === "read" ? 2 : 1;
  show();
};
show();
