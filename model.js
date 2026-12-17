export const tones = ['leaf', 'iris', 'amber', 'sky', 'rose'];
export const storageKey = 'pointage.fr.v1';

export function dayKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${month}-${day}`;
}

export function dateFromKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(2000, month - 1, day, 12);
  date.setFullYear(year);
  return date;
}

export function offsetDays(date, amount) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

export function recentDays(date = new Date()) {
  return Array.from({ length: 7 }, (_, index) => dayKey(offsetDays(date, index - 6)));
}

export function binsFor(mode, period) {
  if (mode === 'year') {
    return Array.from({ length: 12 }, (_, index) => `${period}-${String(index + 1).padStart(2, '0')}`);
  }
  const date = dateFromKey(`${period}-01`);
  date.setMonth(date.getMonth() + 1, 0);
  return Array.from({ length: date.getDate() }, (_, index) => `${period}-${String(index + 1).padStart(2, '0')}`);
}

export function makeSeries(entries, keys) {
  const values = new Map(keys.map(key => [key, { total: 0, entries: 0 }]));
  for (const entry of entries) {
    const bin = values.get(entry.day.slice(0, keys[0]?.length));
    if (bin) {
      bin.total += entry.delta;
      bin.entries += 1;
    }
  }
  return keys.map(key => ({ key, ...values.get(key) }));
}

export function emptyData() {
  return { version: 1, counters: [], entries: [] };
}

export function parseData(raw) {
  const data = JSON.parse(raw);
  if (data?.version !== 1 || !Array.isArray(data.counters) || !Array.isArray(data.entries)) {
    throw new Error('Ce fichier ne contient pas une sauvegarde Pointage compatible.');
  }
  const ids = new Set();
  const counters = data.counters.map(counter => {
    if (!counter || typeof counter.id !== 'string' || !counter.id || ids.has(counter.id)
        || typeof counter.name !== 'string' || !counter.name.trim() || counter.name.length > 64
        || !tones.includes(counter.tone) || typeof counter.archived !== 'boolean') {
      throw new Error('La sauvegarde contient un compteur invalide.');
    }
    ids.add(counter.id);
    return { id: counter.id, name: counter.name.trim(), tone: counter.tone, archived: counter.archived };
  });
  const entryIds = new Set();
  const entries = data.entries.map(entry => {
    if (!entry || typeof entry.id !== 'string' || !entry.id || entryIds.has(entry.id)
        || !ids.has(entry.counterId) || !Number.isSafeInteger(entry.delta) || !entry.delta
        || typeof entry.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.day)
        || dayKey(dateFromKey(entry.day)) !== entry.day || !Number.isFinite(entry.createdAt)) {
      throw new Error('La sauvegarde contient un mouvement invalide.');
    }
    entryIds.add(entry.id);
    return { id: entry.id, counterId: entry.counterId, delta: entry.delta, day: entry.day, createdAt: entry.createdAt };
  });
  return { version: 1, counters, entries };
}
