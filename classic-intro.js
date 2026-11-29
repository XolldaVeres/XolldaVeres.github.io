(() => {
  const intro = document.querySelector("#intro");
  const code = intro.querySelector("#typed-code");
  const skip = intro.querySelector(".intro__skip");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const sessionKey = "portfolio-classic-intro";
  if (location.hash || reducedMotion.matches || typeof intro.showModal !== "function") return;

  try {
    if (sessionStorage.getItem(sessionKey)) return;
    sessionStorage.setItem(sessionKey, "seen");
  } catch {
    // The intro can also run when the browser opens a local preview with storage disabled.
  }

  const source = [
    "const developer = {",
    "  name: 'Vasilii Osipov',",
    "  role: 'Python / AI Automation Developer',",
    "  focus: ['telegram bots', 'ai tools', 'automation'],",
    "  strengths: ['logic', 'user scenarios', 'working systems']",
    "};",
    "",
    "portfolio.init();",
  ].join("\n");

  let timer = 0;
  let frame = 0;

  function closeIntro() {
    if (!intro.open || intro.classList.contains("is-hidden")) return;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    intro.classList.add("is-hidden");
    timer = setTimeout(() => intro.close(), reducedMotion.matches ? 0 : 240);
  }

  function type(start) {
    const firstCharacter = start;
    function update(now) {
      const count = Math.min(Math.floor((now - firstCharacter) / 18) + 1, source.length);
      if (count !== code.textContent.length) code.textContent = source.slice(0, count);
      if (count < source.length) frame = requestAnimationFrame(update);
      else timer = setTimeout(closeIntro, 480);
    }
    update(start);
  }

  skip.addEventListener("click", closeIntro);
  intro.addEventListener("cancel", event => {
    event.preventDefault();
    closeIntro();
  });
  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) closeIntro();
  });
  intro.showModal();
  timer = setTimeout(() => { frame = requestAnimationFrame(type); }, 220);
})();
