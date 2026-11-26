import { one } from "../dom.ts";
import { SKY_HEIGHT } from "../sky/index.ts";
import { condense } from "./condense.ts";
import { front } from "./front.ts";

export const playIntro = (still: MediaQueryList): void => {
  if (still.matches) {
    return;
  }
  const mark = one<HTMLElement>(".mark");
  condense(mark, mark.textContent ?? "", (i) => 180 + i * 70);
  const reveal = one<HTMLElement>(".sky-reveal");
  const { image, height } = front(SKY_HEIGHT, 160, true);
  Object.assign(reveal.style, { maskImage: image, maskSize: `100% ${height}px`, maskRepeat: "no-repeat" });
  reveal
    .animate(
      { maskPosition: [`0 ${-height}px`, "0 0"] },
      { duration: 1800, easing: "cubic-bezier(0.3, 0.1, 0.2, 1)", fill: "backwards" },
    )
    .finished.then(
      () => {
        reveal.style.maskImage = "";
      },
      () => undefined,
    );
};
