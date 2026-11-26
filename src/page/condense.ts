import { SKY_RAMP } from "../sky/cells.ts";

export const condense = (el: HTMLElement, text: string, delay: (i: number) => number): void => {
  const letters = [...text];
  const ramp = SKY_RAMP.slice(0, 5);
  const turn = String(Number(el.dataset.turn ?? 0) + 1);
  el.dataset.turn = turn;
  let begin = -1;
  const frame = (now: number): void => {
    // a newer text took over this element
    if (el.dataset.turn !== turn) {
      return;
    }
    begin = begin < 0 ? now : begin;
    let busy = false;
    el.textContent = letters
      .map((letter, i) => {
        if (letter.trim() === "") {
          return letter;
        }
        const step = Math.floor((now - begin - delay(i)) / 55);
        if (step >= ramp.length) {
          return letter;
        }
        busy = true;
        return step < 0 ? " " : ramp[step];
      })
      .join("");
    if (busy) {
      requestAnimationFrame(frame);
    }
  };
  requestAnimationFrame(frame);
};
