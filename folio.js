"use strict";
const get = (id) => document.getElementById(id);
function anchor() {
  const here = get(location.hash.slice(1));
  const panel = here?.closest("details");
  if (panel && !panel.open) {
    panel.open = true;
    here.scrollIntoView({ block: "center" });
  }
}
window.addEventListener("hashchange", anchor);
anchor();
const signal = get("simulation");
if (signal) {
  const title = signal.querySelector("h3"),
    description = signal.querySelector(".copy");
  const initial = [title.textContent, description.textContent];
  const accepted = new Map([["request-A", 42]]);

  get("resend").onclick = () => {
    const fixed = signal.classList.toggle("fixed");

    const num = accepted.get("request-A");
    signal.querySelector(".micro span:last-child").textContent = fixed ? "02 / 02" : "01 / 02";
    signal.querySelector(".wire i").textContent = fixed ? "✓" : "×";
    signal.querySelector(".node small").textContent = fixed ? "Получен №" + num : "Нет ответа";
    signal.querySelector(".node:last-child small").textContent = accepted.size + " карточка";
    title.textContent = fixed ? "Два запроса. Одна заявка." : initial[0];
    description.textContent = fixed
      ? "CRM узнала тот же ключ и вернула №" +
        num +
        ". У менеджера одна карточка, а клиенту не нужно заполнять форму заново."
      : initial[1];
    get("resend").textContent = fixed ? "Начать заново ↻" : "Повторить отправку ↻";
  };
}
const panel = get("try");
if (panel) {
  const bar = get("buttons"),
    out = get("output");
  function show(title, description, kind = "") {
    const head = document.createElement("strong");
    head.textContent = title;
    out.className = "box " + kind;
    out.replaceChildren(head, document.createTextNode(description));
  }
  function button(title, fn) {
    const b = document.createElement("button");
    b.textContent = title;
    b.onclick = () => fn(b);
    bar.append(b);
    return b;
  }
  function reset(fn) {
    button("Сбросить", fn);
    fn();
  }
  const fixture = panel.dataset.case;
  if (fixture === "booking") {
    let guest, confirmed;
    for (const name of ["Анна", "Иван"])
      button(name + " · 11:00", () => {
        if (guest === name)
          return show(
            "Запись уже есть",
            "В расписании на 11:00 по-прежнему один человек. Повтор ничего не изменил.",
          );
        if (guest)
          return show(
            "Время занято",
            "На 11:00 уже записан другой клиент. В календаре мастера по-прежнему один визит.",
            "warn",
          );
        guest = name;
        confirmed = false;
        show(
          "Запись создана",
          "У мастера на 11:00 записан один клиент. " + guest + " может подтвердить визит.",
          "good",
        );
      });
    button("Я приду", () => {
      if (!guest) return show("Сначала выберите клиента", "Пока в расписании никого нет.");
      confirmed = true;
      show(
        "Планируют прийти · 1 из 1",
        guest + " подтвердил" + (guest === "Анна" ? "а" : "") + " визит на 11:00.",
        "good",
      );
    });
    button("Расписание мастера", () =>
      show(
        "11:00 · " + (guest || "свободно"),
        !guest ? "Пока записей нет." : confirmed ? "Клиент придёт." : "Ждём ответ клиента.",
      ),
    );
    button("Отменить визит", () => {
      guest = null;
      confirmed = false;
      show("11:00 · свободно", "Теперь на этот час можно записаться.");
    });
    reset(() => {
      guest = null;
      confirmed = false;
      show("11:00 · свободно", "Оба клиента открыли расписание до начала записи.");
    });
  }
  if (fixture === "leads") {
    let sent, stage;
    const status = () =>
      show(
        "Заявка №1 · " + ["ожидает ответа", "в работе", "закрыта"][stage],
        sent
          ? "Telegram принял уведомление для владельца."
          : "Доставка уведомления пока не подтверждена.",
        stage || sent ? "good" : "",
      );
    button("Повторить доставку", () => {
      sent = true;
      status();
    });
    button("Взять в работу", () => {
      if (stage !== 0)
        return show("Статус уже изменился", "Эту заявку нельзя взять повторно.", "warn");
      stage = 1;
      status();
    });
    button("Закрыть", () => {
      if (stage !== 1)
        return show("Переход недоступен", "Закрыть можно только заявку в работе.", "warn");
      stage = 2;
      status();
    });
    button("Статус клиента", status);
    reset(() => {
      sent = false;
      stage = 0;
      status();
    });
  }
  if (fixture === "crm") {
    let manager;
    for (const name of ["Ирина", "Виктор"])
      button("Взять · " + name, () => {
        if (manager)
          return show(
            "Повторное назначение отклонено",
            "Заявка №42 уже в работе. Ответственный — " + manager + ".",
            "warn",
          );
        manager = name;
        show(
          "Ответственный — " + manager,
          "Теперь этому менеджеру доступен полный текст заявки и контакт.",
          "good",
        );
      });
    button("Вернуть в очередь", () => {
      manager = null;
      show("Карточка снова свободна", "Другой сотрудник может принять её. История сохраняется.");
    });
    reset(() => {
      manager = null;
      show("Карточка №42 · свободна", "До назначения контакт и свободный текст скрыты.");
    });
  }
  if (fixture === "qualifier") {
    const labels = ["Услуга +1", "Срочно +2", "Есть бюджет +3"];
    let selected = [];
    function refresh() {
      const points = selected.reduce((sum, on, i) => sum + (on ? i + 1 : 0), 0);
      selected.forEach((v, i) => bar.children[i].setAttribute("aria-pressed", String(v)));
      show(
        "Приоритет · " + points + " из 6",
        points
          ? "Учтено — " + labels.filter((_, i) => selected[i]).join(", ") + "."
          : "Ни одно условие не выбрано.",
      );
    }
    labels.forEach((title, i) =>
      button(title, () => {
        selected[i] = !selected[i];
        refresh();
      }),
    );
    reset(() => {
      selected = [true, true, false];
      refresh();
    });
  }
  if (fixture === "hair") {
    for (const t of ["11:00", "11:15", "11:30", "12:00"])
      button(t, () => {
        const [h, m] = t.split(":").map(Number),
          overlap = 690 - h * 60 - m;
        if (overlap > 0)
          show(
            "Пересечение · " + overlap + " мин",
            "До завершения текущей процедуры мастер занят.",
            "warn",
          );
        else show("Можно начать в " + t, "Пересечения с первой процедурой нет.", "good");
      });
    bar.firstChild.click();
  }
}
