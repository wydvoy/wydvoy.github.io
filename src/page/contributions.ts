import { one } from "../dom.ts";
import { addLeader } from "./leaders.ts";

const USER = "wydvoy";
// an old account of mine, so its repos don't count as someone else's
const OLD = "xvoyd";
const WEEKS = 53;
const DAY = 86_400_000;

type Commit = Readonly<{
  sha: string;
  commit: { author: { date: string } };
  repository: { full_name: string; html_url: string };
}>;

const search = async (query: string, page: number): Promise<Commit[]> => {
  const url = `https://api.github.com/search/commits?q=${encodeURIComponent(query)}&sort=author-date&order=desc&per_page=100&page=${page}`;
  const response = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (!response.ok) {
    throw new Error(`github ${response.status}`);
  }
  return ((await response.json()) as { items: Commit[] }).items;
};

const starsOf = async (repo: string): Promise<number> => {
  const response = await fetch(`https://api.github.com/repos/${repo}`);
  return response.ok ? ((await response.json()) as { stargazers_count: number }).stargazers_count : 0;
};

const span = (className: string, text: string): HTMLSpanElement => {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  if (className !== "name" && className !== "tag") {
    element.setAttribute("aria-hidden", "true");
  }
  return element;
};

const dayKey = (date: Date): string => date.toISOString().slice(0, 10);
const short = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));
const plural = (n: number): string => `${n} commit${n === 1 ? "" : "s"}`;
const spoken = (key: string): string =>
  new Date(key).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// fetched in the browser so it stays current without a rebuild
export const initContributions = async (still: MediaQueryList): Promise<void> => {
  const section = one<HTMLElement>(".contributions");
  const heat = one<HTMLElement>(".heat");
  const months = one<HTMLElement>(".heat-months");
  const readout = one<HTMLElement>(".heat-total");
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const start = new Date(today.getTime() - ((WEEKS - 1) * 7 + today.getUTCDay()) * DAY);

  const recent: Commit[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const items = await search(`author:${USER}`, page);
    recent.push(...items);
    if (items.length < 100 || new Date(items[items.length - 1].commit.author.date) < start) {
      break;
    }
  }
  const outside = await search(`author:${USER} -user:${USER} -user:${OLD}`, 1);

  const perDay = new Map<string, number>();
  const seen = new Set<string>();
  for (const { sha, commit } of recent) {
    const at = new Date(commit.author.date);
    if (at >= start && !seen.has(sha)) {
      seen.add(sha);
      perDay.set(dayKey(at), (perDay.get(dayKey(at)) ?? 0) + 1);
    }
  }

  let total = 0;
  const dots = new Map<string, HTMLElement>();
  for (let t = start.getTime(), i = 0; t <= today.getTime(); t += DAY, i += 1) {
    const date = new Date(t);
    const key = dayKey(date);
    const count = perDay.get(key) ?? 0;
    total += count;
    const dot = document.createElement("i");
    dot.dataset.level = String(count === 0 ? 0 : count < 2 ? 1 : count < 4 ? 2 : count < 8 ? 3 : 4);
    dot.dataset.day = key;
    dot.style.setProperty("--column", String(Math.floor(i / 7)));
    heat.append(dot);
    dots.set(key, dot);
    if (date.getUTCDate() <= 7 && date.getUTCDay() === 0) {
      const label = span("", date.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }));
      label.style.gridColumn = String(Math.floor(i / 7) + 1);
      months.append(label);
    }
  }
  const summary = `${total} public commits in the last year`;
  heat.setAttribute("aria-label", summary);
  readout.textContent = summary;
  heat.addEventListener("pointerover", (e) => {
    const day = e.target instanceof HTMLElement ? e.target.dataset.day : undefined;
    if (day) {
      readout.textContent = `${plural(perDay.get(day) ?? 0)} on ${spoken(day)}`;
    }
  });
  heat.addEventListener("pointerleave", () => (readout.textContent = summary));

  const repos = new Map<string, { url: string; shas: Set<string>; days: Set<string> }>();
  for (const { sha, commit, repository } of outside) {
    const repo = repos.get(repository.full_name) ?? { url: repository.html_url, shas: new Set(), days: new Set() };
    repo.shas.add(sha);
    repo.days.add(dayKey(new Date(commit.author.date)));
    repos.set(repository.full_name, repo);
  }
  const found = await Promise.all(
    [...repos].map(async ([name, repo]) => ({ name, ...repo, star: await starsOf(name).catch(() => 0) })),
  );
  found.sort((a, b) => b.shas.size - a.shas.size || b.star - a.star);
  for (const { name, url, shas, days, star } of found) {
    // a fork or port that pulled in commits I made to a bigger repo
    const forked = found.some((other) => other.star > star && [...shas].every((sha) => other.shas.has(sha)));
    const row = document.createElement("a");
    row.className = "row";
    row.href = url;
    const lead = span("lead", "");
    row.append(
      span("name", name),
      span("bar", "•".repeat(Math.min(shas.size, 24))),
      lead,
      span("tag", `${plural(shas.size)}${forked ? " via fork" : ""} · ★ ${short(star)}`),
    );
    section.append(row);
    addLeader(lead, still);
    const show = (on: boolean): void => {
      heat.toggleAttribute("data-focus", on);
      for (const day of days) {
        dots.get(day)?.toggleAttribute("data-lit", on);
      }
      const latest = [...days].sort().at(-1);
      readout.textContent = on && latest ? `${plural(shas.size)} to ${name}, last on ${spoken(latest)}` : summary;
    };
    row.addEventListener("pointerenter", () => show(true));
    row.addEventListener("pointerleave", () => show(false));
    row.addEventListener("focus", () => show(true));
    row.addEventListener("blur", () => show(false));
  }
  section.hidden = false;
};
