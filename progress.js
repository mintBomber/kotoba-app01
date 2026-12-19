/** Browser-local learning records. No network or browser APIs are required. */
const owns = (object, property) => object != null && Object.prototype.hasOwnProperty.call(object, property);
const countValue = (object, property) => {
  const value = owns(object, property) ? object[property] : 0;
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
};
const entryFor = (records, key) => owns(records, key) && records[key] && typeof records[key] === 'object' ? records[key] : {};
const copyRecords = (records) => Object.assign(Object.create(null), records ?? {});

/** lastSeen is a timestamp in milliseconds, matching Date.now(). */
export function recordAnswer(progress, id, isCorrect, now = Date.now()) {
  const next = copyRecords(progress);
  const previous = entryFor(progress, id);
  const correct = Boolean(isCorrect);
  const streak = correct ? countValue(previous, 'streak') + 1 : 0;
  next[id] = {
    correct: countValue(previous, 'correct') + (correct ? 1 : 0),
    wrong: countValue(previous, 'wrong') + (correct ? 0 : 1),
    streak,
    lastSeen: now,
    mastered: streak >= 3,
  };
  return next;
}

export function localDateKey(date = new Date()) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new Error('学習記録の日付を確認してください。');
  }
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function recordActivity(activity, isCorrect, date = new Date()) {
  const day = localDateKey(date);
  const previous = entryFor(activity, day);
  const next = copyRecords(activity);
  next[day] = {
    answers: countValue(previous, 'answers') + 1,
    correct: countValue(previous, 'correct') + (isCorrect ? 1 : 0),
  };
  return next;
}

function dayOffset(date, offset) {
  // Use local calendar arithmetic: daylight-saving days need not be 24 hours.
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

export function streakDays(activity, date = new Date()) {
  localDateKey(date);
  let offset = countValue(entryFor(activity, localDateKey(date)), 'answers') > 0 ? 0 : -1;
  let streak = 0;
  while (countValue(entryFor(activity, localDateKey(dayOffset(date, offset))), 'answers') > 0) {
    streak += 1;
    offset -= 1;
  }
  return streak;
}

export function recentDays(activity, count = 7, date = new Date()) {
  localDateKey(date);
  if (!Number.isInteger(count) || count < 0 || count > 3660) {
    throw new Error('表示する日数を確認してください。');
  }
  return Array.from({ length: count }, (_, index) => {
    const day = dayOffset(date, index - count + 1);
    const key = localDateKey(day);
    const entry = entryFor(activity, key);
    return { key, date: day, answers: countValue(entry, 'answers'), correct: countValue(entry, 'correct') };
  });
}
