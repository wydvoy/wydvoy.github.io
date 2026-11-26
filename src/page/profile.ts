import { siRust, siTypescript } from "simple-icons";
import { one } from "../dom.ts";
import { ageAt } from "./age.ts";

const BORN = new Date(2005, 1, 27);
const APPRENTICED = new Date(2025, 7, 1);
const LOGOS: Record<string, { hex: string; path: string }> = {
  typescript: siTypescript,
  rust: siRust,
};

export const initProfile = (still: MediaQueryList): void => {
  for (const slot of document.querySelectorAll<HTMLElement>("[data-logo]")) {
    const logo = LOGOS[slot.dataset.logo ?? ""];
    if (logo) {
      const fill = logo.hex === "000000" ? "currentColor" : `#${logo.hex}`;
      slot.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="${fill}" d="${logo.path}"/></svg>`;
    }
  }

  one<HTMLElement>("#training-year").textContent =
    `year ${Math.min(3, ageAt(APPRENTICED, new Date()).years + 1)} of 3`;

  const ageButton = one<HTMLButtonElement>(".age");
  const ageTip = one<HTMLElement>("#age-tip");
  const ageBox = ageButton.parentElement ?? ageButton;
  let ticking = 0;
  ageButton.textContent = String(ageAt(BORN, new Date()).years);
  const tick = (): void => {
    const age = ageAt(BORN, new Date());
    const days = `${age.daysToNext} day${age.daysToNext === 1 ? "" : "s"}`;
    const next = age.isBirthday ? `${age.years} today` : `${age.years + 1} in ${days}`;
    ageTip.textContent = `${age.exact.toFixed(9)} years · ${next}`;
    if (!still.matches) {
      ticking = requestAnimationFrame(tick);
    }
  };
  const showAge = (): void => {
    cancelAnimationFrame(ticking);
    ageTip.dataset.open = "";
    tick();
  };
  const hideAge = (): void => {
    cancelAnimationFrame(ticking);
    delete ageTip.dataset.open;
  };
  ageBox.addEventListener("pointerenter", (e) => {
    if (e.pointerType === "mouse") {
      showAge();
    }
  });
  ageBox.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse" && document.activeElement !== ageButton) {
      hideAge();
    }
  });
  ageButton.addEventListener("focus", showAge);
  ageButton.addEventListener("blur", hideAge);
  ageButton.addEventListener("click", showAge);
  document.addEventListener("pointerdown", (e) => {
    if (!(e.target instanceof Node && ageBox.contains(e.target))) {
      hideAge();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideAge();
    }
  });
};
