import { one } from "../dom.ts";
import { currentTheme } from "../page/theme.ts";
import { moonAt } from "../planet/moon.ts";
import type { Planet } from "../planet/planet.ts";
import { SKY_HEIGHT } from "../sky/index.ts";
import { recall } from "./memory.ts";

type From = Readonly<{ x: number; y: number; size: number }>;

export const initWake = (planetCanvas: HTMLCanvasElement, planet: Planet, still: MediaQueryList): void => {
  const wake = async (requested: string | null, from?: From): Promise<void> => {
    const { enterAnomaly } = await import("../anomaly/index.ts");
    enterAnomaly({
      planet: planetCanvas,
      requested,
      dark: currentTheme() === "dark",
      still: still.matches,
      moonlight: moonAt(new Date()).lit,
      from,
    });
  };
  // a tab left open across a deploy asks for a chunk that no longer exists, a reload gets the new one
  const wakeOrReload = (from?: From): void => {
    wake(null, from).catch(() => location.reload());
  };

  // three quick clicks on the planet wake it up
  let pokes: number[] = [];
  planetCanvas.addEventListener("click", (e) => {
    pokes = [...pokes.filter((at) => e.timeStamp - at < 1200), e.timeStamp];
    planet.kick();
    if (pokes.length === 3) {
      pokes = [];
      wakeOrReload();
    }
  });
  // typing "jelly" works too, so the planet isn't the only way in
  let typed = "";
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) {
      return;
    }
    typed = (typed + e.key.toLowerCase()).slice(-5);
    if (typed === "jelly") {
      typed = "";
      wakeOrReload();
    }
  });
  const requested = new URLSearchParams(location.search).get("anomaly");
  if (requested !== null) {
    wake(requested).catch(() => undefined);
  }

  if (still.matches) {
    return;
  }
  const met = recall().wakes > 0;
  // something inside the planet stirs for people who have woken it before
  if (met) {
    planetCanvas.animate(
      { translate: ["0 0", "-2px 0", "2px -1px", "-1px 0", "0 0"] },
      { duration: 420, delay: 2600, easing: "ease-in-out" },
    );
  }
  // now and then a small jelly drifts through the sky, more often for people who have met it
  if (Math.random() < (met ? 0.85 : 0.6)) {
    setTimeout(() => {
      if (document.hidden || scrollY > SKY_HEIGHT * 0.6 || document.querySelector(".anomaly-canvas")) {
        return;
      }
      import("./sighting.ts")
        .then(({ sight }) =>
          sight({
            frame: one<HTMLElement>(".sky-frame"),
            dark: () => currentTheme() === "dark",
            moonlight: moonAt(new Date()).lit,
            wake: wakeOrReload,
          }),
        )
        .catch(() => undefined);
    }, 7000 + Math.random() * 9000);
  }
};
