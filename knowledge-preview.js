const examples = {
  visit: {
    question: "Как перенести визит клиента?",
    answer: "Напишите администратору и укажите имя клиента, номер записи и желаемый день. Новая дата согласована после подтверждения администратора.",
    source: "Учебная инструкция, пункт 4",
  },
  access: {
    question: "Не могу войти в рабочий сервис. К кому обратиться?",
    answer: "Обратитесь к внутреннему администратору. Пароли и коды подтверждения коллегам не передавайте.",
    source: "Учебная инструкция, пункт 3",
  },
  leave: {
    question: "За сколько дней нужно согласовать отпуск?",
    answer: "Согласуйте даты с руководителем не менее чем за 14 календарных дней. Затем передайте заявление кадровому специалисту.",
    source: "Учебная инструкция, пункт 1",
  },
};

const questions = document.querySelectorAll("[data-example]");
const question = document.querySelector(".demo-chat__question");
const answer = document.querySelector(".demo-chat__answer p");
const source = document.querySelector(".demo-chat__source");

for (const button of questions) {
  button.addEventListener("click", () => {
    const example = examples[button.dataset.example];
    question.textContent = example.question;
    answer.textContent = example.answer;
    source.textContent = example.source;

    for (const choice of questions) {
      choice.setAttribute("aria-pressed", String(choice === button));
    }
  });
}
