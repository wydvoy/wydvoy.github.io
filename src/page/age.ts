const DAY = 864e5;

export type Age = Readonly<{ years: number; exact: number; daysToNext: number; isBirthday: boolean }>;

const birthdayIn = (born: Date, year: number): Date =>
  new Date(year, born.getMonth(), born.getDate());

// counted in UTC so a daylight saving switch can't add or drop an hour
const calendarDay = (date: Date): number =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;

export const ageAt = (born: Date, now: Date): Age => {
  const thisYear = birthdayIn(born, now.getFullYear());
  const last = thisYear <= now ? thisYear : birthdayIn(born, now.getFullYear() - 1);
  const next = birthdayIn(born, last.getFullYear() + 1);
  const years = last.getFullYear() - born.getFullYear();
  const since = now.getTime() - last.getTime();
  return {
    years,
    exact: years + since / (next.getTime() - last.getTime()),
    daysToNext: calendarDay(next) - calendarDay(now),
    isBirthday: since < DAY,
  };
};
