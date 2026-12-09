function zonedDateParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(values.weekday);
  if (weekday < 0) throw new Error(`Unsupported weekday in time zone ${timeZone}.`);
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    weekday,
  };
}

function localDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
) {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    }).formatToParts(new Date(candidate));
    const values = Object.fromEntries(formatted.map((part) => [part.type, part.value]));
    const represented = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
    );
    const adjustment = target - represented;
    if (adjustment === 0) break;
    candidate += adjustment;
  }
  const resolved = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date(candidate));
  const values = Object.fromEntries(resolved.map((part) => [part.type, part.value]));
  if (
    Number(values.year) !== year ||
    Number(values.month) !== month ||
    Number(values.day) !== day ||
    Number(values.hour) !== hour ||
    Number(values.minute) !== minute
  ) {
    throw new Error(`The requested local time does not exist in ${timeZone}.`);
  }
  return new Date(candidate);
}

export function getNextWeeklyRun(
  now: Date,
  weeklyDay: number,
  weeklyTime: string,
  timeZone: string,
) {
  if (!Number.isInteger(weeklyDay) || weeklyDay < 0 || weeklyDay > 6) {
    throw new Error('Weekly day must be between Sunday (0) and Saturday (6).');
  }
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/.exec(weeklyTime);
  if (!match) throw new Error('Weekly time must use 24-hour HH:mm format.');

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const today = zonedDateParts(now, timeZone);
  const daysUntil = (weeklyDay - today.weekday + 7) % 7;
  const date = new Date(Date.UTC(today.year, today.month - 1, today.day + daysUntil));
  let next = localDateTimeToUtc(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
    hour,
    minute,
    timeZone,
  );
  if (next <= now) {
    next = localDateTimeToUtc(
      date.getUTCFullYear(),
      date.getUTCMonth() + 1,
      date.getUTCDate() + 7,
      hour,
      minute,
      timeZone,
    );
  }
  return next;
}
