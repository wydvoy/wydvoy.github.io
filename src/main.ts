import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./style.css";
import { one } from "./dom.ts";
import { initWake } from "./jelly/wake.ts";
import { initContributions } from "./page/contributions.ts";
import { playIntro } from "./page/intro.ts";
import { initLeaders } from "./page/leaders.ts";
import { initProfile } from "./page/profile.ts";
import { currentTheme, initTheme, SKY } from "./page/theme.ts";
import { initTimeline } from "./page/timeline.ts";
import { startPlanet } from "./planet/planet.ts";
import { CONTROLS, mountSky, SKY_HEIGHT } from "./sky/index.ts";

const still = matchMedia("(prefers-reduced-motion: reduce)");

one<HTMLElement>(".sky").style.height = `${SKY_HEIGHT}px`;
const sky = mountSky(one<HTMLCanvasElement>(".sky canvas"), {
  theme: SKY[currentTheme()],
  ignore: `${CONTROLS}, summary`,
});
const planetCanvas = one<HTMLCanvasElement>(".planet");
const planet = startPlanet(planetCanvas, () => currentTheme() === "dark", still);

initTheme({ sky, skyStill: one<HTMLElement>(".sky-still"), planet, planetCanvas, still });
initProfile(still);
initLeaders(still);
initTimeline(still);
playIntro(still);
initWake(planetCanvas, planet, still);
// the section stays hidden if GitHub is unreachable or rate limited
initContributions(still).catch(() => undefined);
