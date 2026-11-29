(() => {
  const motion = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  const background = document.querySelector(".site-bg");
  const cards = document.querySelectorAll("[data-depth]");
  let scrollFrame = 0;

  function setBackgroundPosition() {
    scrollFrame = 0;
    const offset = motion.matches ? Math.min(scrollY * .075, 24) : 0;
    background.style.setProperty("--background-y", offset.toFixed(1) + "px");
  }

  addEventListener("scroll", () => {
    if (motion.matches && !scrollFrame) scrollFrame = requestAnimationFrame(setBackgroundPosition);
  }, {passive: true});
  motion.addEventListener("change", setBackgroundPosition);
  setBackgroundPosition();

  for (const card of cards) {
    let frame = 0;

    function reset() {
      cancelAnimationFrame(frame);
      for (const property of ["--rotate-x", "--rotate-y", "--glow-x", "--glow-y"]) {
        card.style.removeProperty(property);
      }
    }

    card.addEventListener("pointermove", event => {
      if (!motion.matches || event.pointerType === "touch") return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bounds = card.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width - .5;
        const y = (event.clientY - bounds.top) / bounds.height - .5;
        card.style.setProperty("--rotate-x", (-y * 8).toFixed(2) + "deg");
        card.style.setProperty("--rotate-y", (x * 10).toFixed(2) + "deg");
        card.style.setProperty("--glow-x", (x * 20).toFixed(2) + "px");
        card.style.setProperty("--glow-y", (y * 16).toFixed(2) + "px");
      });
    });
    card.addEventListener("pointerleave", reset);
    card.addEventListener("pointercancel", reset);
    motion.addEventListener("change", reset);
  }
})();
