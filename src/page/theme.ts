import { moonAt } from "../planet/moon.ts";
import type { Planet } from "../planet/planet.ts";
import { type MountedSky, stillSky } from "../sky/index.ts";
import { front } from "./front.ts";

export type Theme = "light" | "dark";

export const SKY = { light: "sunset", dark: "dark" } as const;
const STORE = "theme";
// same colours as the theme-color tags in index.html
const BAR = { light: "#beb2e2", dark: "#122033" } as const;

const root = document.documentElement;

export const currentTheme = (): Theme => (root.dataset.theme === "dark" ? "dark" : "light");

type Parts = Readonly<{
  sky: MountedSky;
  skyStill: HTMLElement;
  planet: Planet;
  planetCanvas: HTMLCanvasElement;
  still: MediaQueryList;
}>;

export const initTheme = ({ sky, skyStill, planet, planetCanvas, still }: Parts): void => {
  const toggles = [...document.querySelectorAll<HTMLButtonElement>(".themes button")];
  const systemDark = matchMedia("(prefers-color-scheme: dark)");

  const apply = (theme: Theme): void => {
    root.dataset.theme = theme;
    sky.setTheme(SKY[theme]);
    const { background, imageRendering, opacity } = stillSky(SKY[theme]);
    Object.assign(skyStill.style, { background, imageRendering });
    skyStill.style.setProperty("--still-opacity", String(opacity));
    for (const button of toggles) {
      button.setAttribute("aria-pressed", String(button.dataset.theme === theme));
    }
    planet.draw();
    // the browser bar follows the theme picked here, not only the system one
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      meta.content = BAR[theme];
    }
    planetCanvas.title = theme === "dark" ? `Tonight's moon: ${moonAt(new Date()).name}` : "";
  };

  let wipe: ViewTransition | undefined;
  const switchTo = (theme: Theme): void => {
    if (theme === currentTheme()) {
      return;
    }
    if (still.matches || !document.startViewTransition) {
      apply(theme);
      return;
    }
    // night falls from the top of the sky, day comes back up from the horizon
    const down = theme === "dark";
    const { image, height } = front(innerHeight, Math.max(120, innerHeight * 0.2), down);
    const from = `0 ${down ? -height : innerHeight}px`;
    const to = `0 ${down ? 0 : innerHeight - height}px`;
    root.style.setProperty("--front", image);
    root.style.setProperty("--front-size", `100% ${height}px`);
    root.style.setProperty("--front-from", from);
    const transition = document.startViewTransition(() => apply(theme));
    wipe = transition;
    transition.ready
      .then(() => {
        root.animate(
          { maskPosition: [from, to] },
          {
            duration: 950,
            easing: "cubic-bezier(0.65, 0, 0.35, 1)",
            // without it the mask snaps back for a frame and the old page flashes
            fill: "forwards",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => undefined);
    transition.finished.finally(() => {
      // a quick second click skips this transition, and its mask is still in use
      if (wipe !== transition) {
        return;
      }
      for (const name of ["--front", "--front-size", "--front-from"]) {
        root.style.removeProperty(name);
      }
    });
  };

  for (const button of toggles) {
    button.addEventListener("click", () => {
      const theme: Theme = button.dataset.theme === "dark" ? "dark" : "light";
      try {
        localStorage.setItem(STORE, theme);
      } catch {}
      switchTo(theme);
    });
  }
  systemDark.addEventListener("change", () => {
    let chosen: string | null = null;
    try {
      chosen = localStorage.getItem(STORE);
    } catch {}
    if (chosen === null) {
      switchTo(systemDark.matches ? "dark" : "light");
    }
  });
  apply(currentTheme());
};
