import { one } from "../dom.ts";
import { condense } from "./condense.ts";
import { scatter } from "./front.ts";

export const initTimeline = (still: MediaQueryList): void => {
  const screen = one<HTMLElement>(".story .screen");
  const caption = one<HTMLElement>(".story .caption");
  const beats = [...document.querySelectorAll<HTMLLIElement>(".story li")];
  // all captions share one grid cell, so the box never resizes and the list can't jump under the cursor
  const notes = beats.map((beat) => {
    const note = document.createElement("span");
    note.textContent = beat.querySelector("p")?.textContent?.trim().replace(/\s+/g, " ") ?? "";
    return note;
  });
  caption.append(...notes);
  let picked = beats.length - 1;
  const showBeat = (index: number): void => {
    const beat = beats[index];
    const scene = beat.querySelector("pre")?.textContent ?? "";
    notes.forEach((note, i) => note.toggleAttribute("data-on", i === index));
    if (still.matches) {
      screen.textContent = scene;
      return;
    }
    const columns: number[] = [];
    let column = 0;
    for (const letter of scene) {
      columns.push(column);
      column = letter === "\n" ? 0 : column + 1;
    }
    // fills in left to right, with a little noise per letter
    condense(screen, scene, (i) => columns[i] * 9 + scatter(i, 7) * 90);
  };
  beats.forEach((beat, index) => {
    const button = beat.querySelector("button");
    button?.addEventListener("click", () => {
      picked = index;
      beats.forEach((other, i) => other.querySelector("button")?.setAttribute("aria-pressed", String(i === index)));
      showBeat(index);
    });
    beat.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse") {
        showBeat(index);
      }
    });
    beat.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") {
        showBeat(picked);
      }
    });
  });
  beats[picked]?.querySelector("button")?.click();
};
