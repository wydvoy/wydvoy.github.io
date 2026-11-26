const KEY = "jelly";

export type Memory = { wakes: number; fed: number };

const count = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

export const recall = (): Memory => {
  try {
    // visitors can put anything in storage, so only plain counts get through
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const record = typeof saved === "object" && saved !== null ? (saved as Record<string, unknown>) : {};
    return { wakes: count(record.wakes), fed: count(record.fed) };
  } catch {
    return { wakes: 0, fed: 0 };
  }
};

export const remember = (memory: Memory): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {}
};
