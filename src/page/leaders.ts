const DOTS = ".".repeat(160);

const gust = (lead: HTMLElement, still: MediaQueryList): void => {
  if (still.matches || lead.dataset.blowing !== undefined) {
    return;
  }
  lead.dataset.blowing = "";
  const shown = Math.ceil(lead.clientWidth / (lead.scrollWidth / DOTS.length)) + 4;
  let begin = -1;
  const frame = (now: number): void => {
    begin = begin < 0 ? now : begin;
    const head = ((now - begin) / 1000) * 120;
    let text = "";
    for (let i = 0; i < shown; i += 1) {
      const behind = head - i;
      text += behind < 0 || behind >= 4 ? "." : behind < 1 ? "~" : "-";
    }
    lead.textContent = text + DOTS.slice(shown);
    if (head < shown + 4) {
      requestAnimationFrame(frame);
    } else {
      lead.textContent = DOTS;
      delete lead.dataset.blowing;
    }
  };
  requestAnimationFrame(frame);
};

export const addLeader = (lead: HTMLElement, still: MediaQueryList): void => {
  lead.textContent = DOTS;
  lead.parentElement?.addEventListener("pointerenter", () => gust(lead, still));
  lead.parentElement?.addEventListener("focus", () => gust(lead, still));
};

export const initLeaders = (still: MediaQueryList): void => {
  for (const lead of document.querySelectorAll<HTMLElement>(".lead")) {
    addLeader(lead, still);
  }
};
