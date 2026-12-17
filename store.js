import { emptyData, parseData, storageKey } from './model.js';

const cacheKey = owner => `${storageKey}.${owner || 'guest'}`;
const emptyDocument = () => ({ ...emptyData(), seen: {} });

export function applyOperations(source, operations, device) {
  const target = structuredClone(source);
  for (const { seq, action, ...payload } of operations) {
    if (seq <= (target.seen[device] ?? 0)) continue;
    if (action === 'create') target.counters.push(payload.counter);
    if (action === 'edit') {
      const counter = target.counters.find(item => item.id === payload.counterId);
      if (counter) Object.assign(counter, payload.fields);
    }
    if (action === 'count') target.entries.push(payload.entry);
    if (action === 'undo') target.entries = target.entries.filter(item => item.id !== payload.entryId);
    if (action === 'import') {
      const counters = new Set(target.counters.map(item => item.id));
      const entries = new Set(target.entries.map(item => item.id));
      target.counters.push(...payload.data.counters.filter(item => !counters.has(item.id)));
      target.entries.push(...payload.data.entries.filter(item => !entries.has(item.id)));
    }
    target.seen[device] = seq;
  }
  return target;
}

function readDocument(document) {
  const data = parseData(JSON.stringify(document));
  const seen = Object.fromEntries(Object.entries(document.seen ?? {}).filter(([id, seq]) =>
    /^[a-f0-9-]{36}$/.test(id) && Number.isSafeInteger(seq) && seq > 0));
  return { ...data, seen };
}

function accessCache(owner, callback) {
  const key = cacheKey(owner);
  const access = () => {
    const raw = localStorage.getItem(key);
    const cache = raw ? JSON.parse(raw) : { device: crypto.randomUUID(), base: emptyDocument(), queue: [], seq: 0 };
    return callback(cache, value => localStorage.setItem(key, JSON.stringify(value)));
  };
  if (navigator.locks) return navigator.locks.request(key, access);
  return Promise.resolve().then(access);
}

const timedFetch = (url, options = {}) => {
  const timeout = AbortSignal.timeout(12000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  return fetch(url, { ...options, signal, cache: 'no-store' });
};

export class PointageStore {
  constructor(onChange, onStatus) {
    this.onChange = onChange;
    this.onStatus = onStatus;
    this.user = null;
    this.ready = false;
    this.data = emptyData();
  }

  async refresh(owner = this.user?.id) {
    const snapshot = await accessCache(owner, cache => applyOperations(cache.base, cache.queue, cache.device));
    if (owner !== this.user?.id) return;
    const { counters, entries } = snapshot;
    const next = { version: 1, counters, entries };
    if (JSON.stringify(this.data) !== JSON.stringify(next)) {
      this.data = next;
      this.onChange();
    }
  }

  async setUser(user) {
    if (this.ready && user?.id === this.user?.id) return;
    this.ready = true;
    const changedAccount = this.user?.id !== user?.id;
    this.user = user ?? null;
    if (changedAccount) this.data = emptyData();
    this.onStatus(user ? 'Synchronisation…' : 'Sur cet appareil');
    this.onChange(changedAccount);
    await this.refresh();
    this.schedule(0);
  }

  async start() {
    const config = window.PERSONAL_SYNC_CONFIG;
    if (window.supabase && config) {
      this.client = window.supabase.createClient(config.url, config.key, {
        global: { fetch: timedFetch },
        auth: { storageKey: 'personal-app-auth', persistSession: true, autoRefreshToken: true }
      });
      this.client.auth.onAuthStateChange((_event, session) => {
        setTimeout(() => this.setUser(session?.user).catch(() => this.onStatus('Stockage indisponible')), 0);
      });
    } else await this.setUser(null);
    window.addEventListener('storage', event => {
      if (event.key === cacheKey(this.user?.id)) this.refresh().catch(() => this.onStatus('Stockage indisponible'));
    });
    window.addEventListener('online', () => this.schedule(0));
    window.addEventListener('offline', () => { if (this.user) this.onStatus('Hors connexion'); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.schedule(0); });
    setInterval(() => { if (!document.hidden) this.schedule(0); }, 10000);
  }

  async change(operation) {
    if (!this.ready) throw new Error('Attends la vérification de la session.');
    const owner = this.user?.id;
    await accessCache(owner, (cache, save) => {
      if (owner !== this.user?.id) throw new Error('La session a changé. Réessaie.');
      const item = { ...operation, seq: cache.seq + 1 };
      const next = { ...cache, seq: item.seq };
      if (owner) next.queue.push(item);
      else next.base = applyOperations(cache.base, [item], cache.device);
      save(next);
    });
    await this.refresh(owner);
    if (owner && owner === this.user?.id) {
      this.onStatus(navigator.onLine ? 'En attente de synchronisation' : 'Hors connexion');
      this.schedule(220);
    }
  }

  async guestData() {
    const { counters, entries } = await accessCache(null, cache => cache.base);
    return { version: 1, counters, entries };
  }

  schedule(delay) {
    clearTimeout(this.timer);
    if (this.user) this.timer = setTimeout(() => this.sync(), delay);
  }

  async sync() {
    if (!this.user || this.syncing) return;
    if (!navigator.onLine) { this.onStatus('Hors connexion'); return; }
    this.syncing = true;
    const owner = this.user.id;
    try {
      if (navigator.locks) {
        await navigator.locks.request(`${cacheKey(owner)}.sync`, { ifAvailable: true }, lock => {
          if (lock) return this.syncAccount(owner);
        });
      } else await this.syncAccount(owner);
    } catch (error) {
      if (this.user?.id === owner) {
        const schemaMissing = ['42P01', 'PGRST205', 'PGRST202'].includes(error.code);
        this.onStatus(schemaMissing ? 'Synchronisation à configurer' : 'Synchronisation en attente');
      }
    } finally {
      this.syncing = false;
      if (this.user && this.user.id !== owner) this.schedule(0);
    }
  }

  async syncAccount(owner) {
    const { data: sessionData, error: sessionError } = await this.client.auth.getSession();
    if (sessionError) throw sessionError;
    if (sessionData.session?.user.id !== owner || this.user?.id !== owner) return;
    // Keep requests bound to the account that owns this cache, including in another tab.
    const config = window.PERSONAL_SYNC_CONFIG;
    const io = window.supabase.createClient(config.url, config.key, {
      accessToken: async () => sessionData.session.access_token,
      global: { fetch: timedFetch }
    });
    const { data: row, error } = await io.from('pointage_documents').select('revision,document').eq('owner_id', owner).maybeSingle();
    if (error) throw error;
    if (this.user?.id !== owner) return;
    const remote = row ? readDocument(row.document) : emptyDocument();
    const { device, queue } = await accessCache(owner, cache => cache);
    const pending = queue.filter(item => item.seq > (remote.seen[device] ?? 0));
    const merged = applyOperations(remote, pending, device);
    if (pending.length) {
      if (this.user?.id !== owner) return;
      const { data: revision, error: saveError } = await io.rpc('pointage_save', {
        p_revision: row?.revision ?? 0,
        p_document: merged
      });
      if (saveError) throw saveError;
      if (revision === null) { this.schedule(300); return; }
    }
    const queued = await accessCache(owner, (cache, save) => {
      const remaining = cache.queue.filter(item => item.seq > (merged.seen[cache.device] ?? 0));
      if (JSON.stringify(cache.base) !== JSON.stringify(merged) || remaining.length !== cache.queue.length) {
        save({ ...cache, base: merged, queue: remaining });
      }
      return remaining.length;
    });
    if (this.user?.id !== owner) return;
    await this.refresh(owner);
    if (this.user?.id !== owner) return;
    this.onStatus(queued ? 'En attente de synchronisation' : 'Synchronisé');
    if (queued) this.schedule(220);
  }
}
