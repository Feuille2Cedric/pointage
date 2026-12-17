import { binsFor, dateFromKey, dayKey, makeSeries, parseData, recentDays, tones } from './model.js';
import { PointageStore } from './store.js';

const $ = selector => document.querySelector(selector);
const view = $('#view');
const modal = $('#modal');
const formatNumber = new Intl.NumberFormat('fr-FR');
const formatDate = options => new Intl.DateTimeFormat('fr-FR', options);
const longDate = formatDate({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const historyDate = formatDate({ day: 'numeric', month: 'long', year: 'numeric' });
const shortWeekday = formatDate({ weekday: 'short' });
const shortMonth = formatDate({ month: 'short' });
const monthYear = formatDate({ month: 'long', year: 'numeric' });
const names = { accueil: 'Mes compteurs', statistiques: 'Statistiques', historique: 'Historique' };
const toneNames = ['Vert', 'Violet', 'Orange', 'Bleu', 'Rose'];
const templates = [
  { name: 'Livres lus', tone: 'iris', icon: 'book' },
  { name: 'Séances de sport', tone: 'leaf', icon: 'activity' },
  { name: 'Films vus', tone: 'amber', icon: 'film' }
];
const paths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  chart: '<path d="M4 4v16h16M9 16v-3m5 3V9m5 7V5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5l3 2"/>',
  user: '<circle cx="12" cy="8" r="3"/><path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  book: '<path d="M12 6v14m0-14c-3-3-6-3-9-2v14c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 2Z"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
  activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  arrow: '<path d="M4.5 12h14m-5.5-5.5 5.5 5.5-5.5 5.5"/>',
  tally: '<path d="M6 7v12m6-14v14m6-12v12M3.5 15 20.5 9"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M7.5 3v4m9-4v4M3.5 10h17"/>',
  left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>',
  archive: '<path d="M5 8v12h14V8M9 12h6"/><rect x="3" y="4" width="18" height="4" rx="1"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  upload: '<path d="M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  sync: '<path d="M20 5v5h-5M4 19v-5h5m-4.3-4a7.5 7.5 0 0 1 12.5-4l2.8 4M4 14l2.8 4a7.5 7.5 0 0 0 12.5-4"/>'
};

const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const count = amount => formatNumber.format(amount);
const signed = amount => `${amount > 0 ? '+' : ''}${count(amount)}`;
const plural = (amount, word) => `${count(amount)} ${word}${Math.abs(amount) > 1 ? 's' : ''}`;
const selected = (value, current) => value === current ? ' selected' : '';
const disabled = value => value ? ' disabled' : '';
const today = () => dayKey();
const route = () => Object.hasOwn(names, location.hash.slice(1)) ? location.hash.slice(1) : 'accueil';
let statsMode = 'month';
let statsPeriod = today().slice(0, 7);
let statsCounter = '';
let historyCounter = '';
let historyPeriod = '';
let historyLimit = 25;
let showArchived = false;
let undo;
let toastTimer;
let importData;
let lastDate = today();

const store = new PointageStore(accountChanged => {
  if (accountChanged) {
    statsCounter = '';
    historyCounter = '';
    hideToast();
    if (modal.open) modal.close();
  }
  $('#account-label').textContent = store.user ? 'Mon compte' : 'Se connecter';
  render();
}, status => {
  $('#sync-status').textContent = status;
  $('.local-dot').classList.toggle('synced', status === 'Synchronisé');
  const accountStatus = $('#account-status');
  if (accountStatus) accountStatus.textContent = status;
});

function render() {
  const active = document.activeElement;
  const focused = view.contains(active) ? { action: active.dataset.action, id: active.dataset.id, field: active.id } : null;
  const page = route();
  $('#page-date').textContent = longDate.format(new Date());
  $('#page-title').textContent = names[page];
  for (const link of document.querySelectorAll('[data-route]')) {
    if (link.dataset.route === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const documentTitle = `${names[page]} · Pointage`;
  if (document.title !== documentTitle) document.title = documentTitle;
  const data = store.data;
  view.innerHTML = { accueil: dashboard, statistiques: statistics, historique: history }[page](data);
  if (focused?.field) document.getElementById(focused.field)?.focus({ preventScroll: true });
  else if (focused?.action) {
    Array.from(view.querySelectorAll('button[data-action]')).find(button =>
      button.dataset.action === focused.action && button.dataset.id === focused.id)?.focus({ preventScroll: true });
  }
}

function dashboard(data) {
  const totals = new Map();
  const daily = new Map();
  const currentDay = today();
  for (const entry of data.entries) {
    totals.set(entry.counterId, (totals.get(entry.counterId) ?? 0) + entry.delta);
    if (entry.day === currentDay) daily.set(entry.counterId, (daily.get(entry.counterId) ?? 0) + entry.delta);
  }
  const active = data.counters.filter(counter => !counter.archived);
  const archived = data.counters.filter(counter => counter.archived);
  const dayTotal = [...daily.values()].reduce((sum, amount) => sum + amount, 0);
  const recent = sortEntries(data.entries).slice(0, 4);
  return `
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-content"><h2 id="hero-title"><i></i> Total aujourd’hui</h2>
        <p class="hero-value">${count(dayTotal)}</p><p class="hero-meta">Tous compteurs confondus</p></div>
      <div class="hero-art" aria-hidden="true"><div class="orbit orbit-a"></div><div class="orbit orbit-b"></div><div class="orbit orbit-c"></div><div class="orbit-dot dot-a"></div><div class="orbit-dot dot-b"></div><div class="hero-tally">${icon('tally')}</div></div>
    </section>
    <section class="counter-section" aria-labelledby="counters-title">
      <div class="section-heading"><h2 id="counters-title">Compteurs actifs</h2><span class="count-tag">${count(active.length)}</span></div>
      ${active.length ? `<div class="counter-grid">${active.map(counter => counterCard(counter, totals.get(counter.id) ?? 0, daily.get(counter.id) ?? 0)).join('')}</div>` : `
        <div class="panel start-panel"><h3>${archived.length ? 'Aucun compteur actif' : 'Qu’est-ce qu’on compte ?'}</h3>
          <p>Choisis un exemple pour commencer ou crée un compteur à ton idée.</p>
          <div class="template-list">${templates.map((item, index) => `<button class="template" type="button" data-action="template" data-id="${index}"><span class="tile tone-${item.tone}">${icon(item.icon)}</span><strong>${item.name}</strong><span class="template-plus">${icon('plus')}</span></button>`).join('')}</div>
        </div>`}
      ${archived.length ? `<button class="text-button archive-toggle" type="button" data-action="toggle-archives" aria-expanded="${showArchived}" aria-controls="archived-counters">${icon('archive')} ${plural(archived.length, 'compteur')} ${archived.length === 1 ? 'archivé' : 'archivés'}</button>
      <div class="counter-grid archived-grid" id="archived-counters"${showArchived ? '' : ' hidden'}>${archived.map(counter => counterCard(counter, totals.get(counter.id) ?? 0, daily.get(counter.id) ?? 0)).join('')}</div>` : ''}
    </section>
    <div class="overview-grid">
      <section class="panel overview-panel" aria-labelledby="week-title">
        <div class="panel-heading"><div><h2 id="week-title">Activité récente</h2><p>7 derniers jours</p></div><a class="text-button" href="#statistiques">Statistiques ${icon('arrow')}</a></div>
        ${chart(makeSeries(data.entries, recentDays()), 'week')}
      </section>
      <section class="panel overview-panel" aria-labelledby="recent-title">
        <div class="panel-heading"><div><h2 id="recent-title">Derniers mouvements</h2><p>Ajouts et corrections</p></div><a class="text-button" href="#historique">Tout voir ${icon('arrow')}</a></div>
        ${recent.length ? movementList(recent, data.counters) : blank('clock', 'Aucun mouvement', 'Tes premiers comptages apparaîtront ici.')}
      </section>
    </div>`;
}

function counterCard(counter, total, daily) {
  const name = esc(counter.name);
  const id = esc(counter.id);
  return `<article class="panel counter-card tone-${counter.tone}">
      <div class="counter-head"><span class="tile">${icon('tally')}</span><h3>${name}</h3>
        <button class="icon-button" type="button" data-action="manage" data-id="${id}" aria-label="Options de ${name}">${icon('more')}</button></div>
      <div class="counter-value"><strong>${count(total)}</strong><span>${signed(daily)} aujourd’hui</span></div>
      ${counter.archived ? `<button class="button secondary" type="button" data-action="restore" data-id="${id}">Réactiver</button>` : `
        <div class="counter-actions"><button class="button decrement" type="button" data-action="minus" data-id="${id}" aria-label="Retirer 1 à ${name}">${icon('minus')}</button>
        <button class="button increment" type="button" data-action="plus" data-id="${id}" aria-label="Ajouter 1 à ${name}">${icon('plus')} 1</button></div>`}
    </article>`;
}

function counterOptions(counters, value) {
  return `<option value="">Tous les compteurs</option>${counters.map(counter => `<option value="${esc(counter.id)}"${selected(counter.id, value)}>${esc(counter.name)}${counter.archived ? ' (archivé)' : ''}</option>`).join('')}`;
}

function chart(series, mode) {
  const largest = Math.max(0, ...series.map(point => point.total));
  const smallest = Math.min(0, ...series.map(point => point.total));
  const spread = largest - smallest || 1;
  const zero = largest ? 100 * largest / spread : smallest ? 0 : 100;
  const label = (key, index) => {
    if (mode === 'week') return shortWeekday.format(dateFromKey(key)).replace('.', '');
    if (mode === 'year') return shortMonth.format(dateFromKey(`${key}-01`)).replace('.', '');
    return index === 0 || (index + 1) % 5 === 0 || (index === series.length - 1 && (index + 1) % 5 > 1) ? String(index + 1) : '';
  };
  return `<div class="chart-wrap ${mode === 'month' ? 'dense-chart' : ''}"><div class="chart" aria-hidden="true" style="--columns:${series.length};--zero:${zero}%">
    ${series.map(({ key, total }, index) => {
      const top = total < 0 ? zero + 100 * Math.abs(total) / spread : zero;
      const fullKey = mode === 'year' ? `${key}-01` : key;
      const date = mode === 'year' ? monthYear.format(dateFromKey(fullKey)) : historyDate.format(dateFromKey(fullKey));
      return `<div class="plot-col${key === today() ? ' plot-current' : ''}" title="${esc(date)} · ${signed(total)}"><div class="plot-track"><span class="plot-bar${total < 0 ? ' negative' : ''}" style="--end:${100 - top}%;--height:${100 * Math.abs(total) / spread}%"></span></div><span class="tick">${esc(label(key, index))}</span></div>`;
    }).join('')}</div></div>`;
}

function statistics(data) {
  const entries = statsCounter ? data.entries.filter(entry => entry.counterId === statsCounter) : data.entries;
  const series = makeSeries(entries, binsFor(statsMode, statsPeriod));
  const current = statsMode === 'month' ? today().slice(0, 7) : today().slice(0, 4);
  const periodLabel = statsMode === 'month' ? monthYear.format(dateFromKey(`${statsPeriod}-01`)) : statsPeriod;
  const total = series.reduce((sum, item) => sum + item.total, 0);
  const periodEntries = series.reduce((sum, item) => sum + item.entries, 0);
  const active = new Set(entries.filter(entry => entry.day.startsWith(statsPeriod)).map(entry => entry.day)).size;
  return `<section aria-label="Filtres statistiques" class="filters panel">
      <div class="period-controls"><div class="segmented" aria-label="Période d’analyse"><button type="button" data-action="period-mode" data-id="month" aria-pressed="${statsMode === 'month'}">Mois</button><button type="button" data-action="period-mode" data-id="year" aria-pressed="${statsMode === 'year'}">Année</button></div>
      <div class="period-nav"><button class="icon-button" type="button" aria-label="Période précédente" data-action="period-shift" data-id="-1">${icon('left')}</button><strong>${esc(periodLabel)}</strong><button class="icon-button" type="button" aria-label="Période suivante" data-action="period-shift" data-id="1"${disabled(statsPeriod >= current)}>${icon('right')}</button></div></div>
      <label class="filter-label">Compteur<select id="stats-counter">${counterOptions(data.counters, statsCounter)}</select></label>
    </section>
    <div class="stat-grid"><div class="panel stat-card"><span>Total net</span><strong>${count(total)}</strong></div><div class="panel stat-card"><span>Mouvements</span><strong>${count(periodEntries)}</strong></div><div class="panel stat-card"><span>Jours actifs</span><strong>${count(active)}</strong></div></div>
    <section class="panel detailed-chart" aria-labelledby="breakdown-title">
      <div class="panel-heading"><div><h2 id="breakdown-title">Comptages par ${statsMode === 'month' ? 'jour' : 'mois'}</h2><p>Ajouts et corrections cumulés</p></div><span class="tile tone-leaf">${icon('chart')}</span></div>
      ${chart(series, statsMode)}
      <details class="chart-data"><summary>Voir les valeurs du graphique</summary><table><thead><tr><th scope="col">${statsMode === 'month' ? 'Jour' : 'Mois'}</th><th scope="col">Total net</th><th scope="col">Mouvements</th></tr></thead><tbody>${series.map(item => `<tr><th scope="row">${esc(statsMode === 'month' ? historyDate.format(dateFromKey(item.key)) : monthYear.format(dateFromKey(`${item.key}-01`)))}</th><td>${signed(item.total)}</td><td>${count(item.entries)}</td></tr>`).join('')}</tbody></table></details>
    </section>`;
}

function sortEntries(entries) {
  return [...entries].sort((a, b) => b.day.localeCompare(a.day) || b.createdAt - a.createdAt);
}

function movementList(entries, counters) {
  const byId = new Map(counters.map(counter => [counter.id, counter]));
  return `<ul class="movements">${entries.map(entry => {
    const counter = byId.get(entry.counterId);
    return `<li><span class="tile tone-${counter?.tone || 'leaf'}">${icon('tally')}</span><div class="movement-label"><strong>${esc(counter?.name || 'Compteur')}</strong><time datetime="${entry.day}">${esc(historyDate.format(dateFromKey(entry.day)))}</time></div><span class="movement-value${entry.delta < 0 ? ' movement-negative' : ''}">${signed(entry.delta)}</span></li>`;
  }).join('')}</ul>`;
}

function blank(symbol, title, description) {
  return `<div class="blank"><span class="tile tone-muted">${icon(symbol)}</span><strong>${title}</strong><p>${description}</p></div>`;
}

function history(data) {
  const entries = sortEntries(data.entries.filter(entry => (!historyCounter || entry.counterId === historyCounter) && (!historyPeriod || entry.day.startsWith(historyPeriod))));
  return `<section class="filters panel" aria-label="Filtres de l’historique">
    <div class="history-filters"><label class="filter-label">Compteur<select id="history-counter">${counterOptions(data.counters, historyCounter)}</select></label><label class="filter-label">Mois<input type="month" id="history-period" value="${esc(historyPeriod)}" max="${today().slice(0, 7)}"></label></div>
    <button class="button secondary" type="button" data-action="adjust"${disabled(!data.counters.length)}>${icon('calendar')} Saisie datée</button>
    </section><section class="panel history-panel" aria-labelledby="movement-title"><div class="panel-heading"><div><h2 id="movement-title">Mouvements</h2><p>${plural(entries.length, 'résultat')}</p></div></div>
    ${entries.length ? movementList(entries.slice(0, historyLimit), data.counters) : blank('clock', 'Aucun mouvement', 'Les comptages et corrections de cette sélection s’affichent ici.')}
    ${entries.length > historyLimit ? '<button class="button secondary more-movements" type="button" data-action="more-history">Voir plus de mouvements</button>' : ''}</section>`;
}

function openModal(title, body) {
  modal.innerHTML = `<div class="modal-head"><h2 id="modal-title">${title}</h2><button class="icon-button" type="button" data-action="close-modal" aria-label="Fermer">${icon('close')}</button></div>${body}`;
  if (!modal.open) modal.showModal();
  modal.querySelector('[autofocus]')?.focus();
}

function buttons(label) {
  return `<div class="form-actions"><button class="button secondary" type="button" data-action="close-modal">Annuler</button><button class="button primary" type="submit">${label}</button></div>`;
}

function editor(counter) {
  const tone = counter?.tone || tones[store.data.counters.length % tones.length];
  openModal(counter ? 'Modifier le compteur' : 'Nouveau compteur', `
    <form data-form="counter" data-id="${esc(counter?.id || '')}">
      <label class="field">Nom du compteur<input name="name" value="${esc(counter?.name || '')}" maxlength="64" placeholder="Ex. Livres lus" required autofocus></label>
      <fieldset><legend>Couleur</legend><div class="swatches">${tones.map((value, index) => `<label title="${toneNames[index]}"><input type="radio" name="tone" value="${value}"${value === tone ? ' checked' : ''}><span class="tile tone-${value}">${icon('tally')}</span><span class="sr-only">${toneNames[index]}</span></label>`).join('')}</div></fieldset>
      <p class="form-error" role="alert" hidden></p>${buttons(counter ? 'Enregistrer' : 'Créer le compteur')}
    </form>`);
}

function adjustment(id) {
  const counters = store.data.counters;
  if (!counters.length) return;
  openModal('Ajouter un mouvement', `<p class="modal-copy">Choisis la date du comptage. Pour une correction, indique une quantité négative.</p>
    <form data-form="adjust">
      <label class="field">Compteur<select name="counterId">${counters.map(counter => `<option value="${esc(counter.id)}"${selected(counter.id, id)}>${esc(counter.name)}</option>`).join('')}</select></label>
      <div class="form-row"><label class="field">Date<input name="day" type="date" value="${today()}" max="${today()}" min="0001-01-01" required></label><label class="field">Quantité<input name="delta" type="number" step="1" value="1" required autofocus></label></div>
      <p class="form-error" role="alert" hidden></p>${buttons('Enregistrer')}
    </form>`);
}

function manage(counter) {
  const id = esc(counter.id);
  openModal(esc(counter.name), `<div class="option-list">
    <button class="button secondary" type="button" data-action="edit" data-id="${id}">Modifier le nom ou la couleur</button>
    <button class="button secondary" type="button" data-action="adjust" data-id="${id}">${icon('calendar')} Saisie datée ou correction</button>
    <button class="button secondary" type="button" data-action="counter-history" data-id="${id}">${icon('clock')} Voir l’historique</button>
    <button class="button secondary" type="button" data-action="${counter.archived ? 'restore' : 'archive'}" data-id="${id}">${icon('archive')} ${counter.archived ? 'Réactiver le compteur' : 'Archiver le compteur'}</button>
    </div>`);
}

async function account() {
  if (!store.user) {
    openModal('Se connecter', `<p class="modal-copy">Utilise le compte Supabase de tes autres apps pour retrouver tes compteurs sur tes appareils.</p>
      <form data-form="login"><label class="field">Adresse e-mail<input name="email" type="email" autocomplete="username" required autofocus></label>
      <label class="field">Mot de passe<input name="password" type="password" autocomplete="current-password" required></label>
      <p class="form-error" role="alert" hidden></p>${buttons('Se connecter')}</form>
      <div class="option-list backup-options">${backupButtons()}</div>`);
    return;
  }
  const guest = await store.guestData();
  if (!store.user) return;
  openModal('Mon compte', `<p class="modal-copy">${esc(store.user.email || 'Compte Supabase')}</p>
    <p class="account-status" id="account-status" role="status">${esc($('#sync-status').textContent)}</p>
    <div class="option-list">
      <button class="button secondary" type="button" data-action="sync">${icon('sync')} Synchroniser maintenant</button>
      ${guest.counters.some(counter => !store.data.counters.some(item => item.id === counter.id)) || guest.entries.some(entry => !store.data.entries.some(item => item.id === entry.id)) ? '<button class="button secondary" type="button" data-action="guest-import">Ajouter les comptages locaux</button>' : ''}
      ${backupButtons()}
      <button class="button text-button logout" type="button" data-action="logout">Se déconnecter</button>
    </div>`);
}

function backupButtons() {
  return `<button class="button secondary" type="button" data-action="export">${icon('download')} Exporter une sauvegarde</button>
    <button class="button secondary" type="button" data-action="import">${icon('upload')} Importer une sauvegarde</button>`;
}

function toast(message, entryId) {
  clearTimeout(toastTimer);
  undo = entryId;
  const node = $('#toast');
  node.hidden = false;
  $('#undo').hidden = !entryId;
  $('#toast-message').textContent = message;
  toastTimer = setTimeout(hideToast, entryId ? 9000 : 5500);
}

function hideToast() {
  clearTimeout(toastTimer);
  undo = undefined;
  $('#toast').hidden = true;
  $('#toast-message').textContent = '';
}

async function addEntry(counterId, delta, day) {
  const counter = store.data.counters.find(item => item.id === counterId);
  if (!counter) throw new Error('Choisis un compteur.');
  if (!Number.isSafeInteger(delta) || !delta) throw new Error('Saisis un nombre entier différent de zéro.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || dayKey(dateFromKey(day)) !== day || day > today() || day < '0001-01-01') {
    throw new Error('Choisis une date valide, aujourd’hui ou avant.');
  }
  const entry = { id: crypto.randomUUID(), counterId, delta, day, createdAt: Date.now() };
  await store.change({ action: 'count', entry });
  toast(`${signed(delta)} · ${counter.name}`, entry.id);
}

async function createCounter(name, tone) {
  if (!name) throw new Error('Donne un nom au compteur.');
  await store.change({ action: 'create', counter: { id: crypto.randomUUID(), name, tone, archived: false } });
  toast(`Compteur créé · ${name}`);
}

function shiftPeriod(amount) {
  if (statsMode === 'year') statsPeriod = String(Number(statsPeriod) + amount).padStart(4, '0');
  else {
    const date = dateFromKey(`${statsPeriod}-01`);
    date.setMonth(date.getMonth() + amount);
    statsPeriod = dayKey(date).slice(0, 7);
  }
  render();
}

function exportBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(store.data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `pointage-${today()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function handleAction(button) {
  const { action, id } = button.dataset;
  const counter = store.data.counters.find(item => item.id === id);
  switch (action) {
    case 'new': editor(); break;
    case 'template': await createCounter(templates[id].name, templates[id].tone); break;
    case 'close-modal': modal.close(); break;
    case 'dismiss': hideToast(); break;
    case 'plus': await addEntry(id, 1, today()); break;
    case 'minus': await addEntry(id, -1, today()); break;
    case 'manage': if (counter) manage(counter); break;
    case 'edit': if (counter) editor(counter); break;
    case 'adjust': adjustment(id); break;
    case 'toggle-archives': showArchived = !showArchived; render(); break;
    case 'archive':
    case 'restore': {
      if (!counter) break;
      const archived = action === 'archive';
      await store.change({ action: 'edit', counterId: id, fields: { archived } });
      if (modal.open) modal.close();
      toast(archived ? 'Compteur archivé' : 'Compteur réactivé');
      break;
    }
    case 'counter-history':
      historyCounter = id;
      historyPeriod = '';
      historyLimit = 25;
      modal.close();
      if (route() === 'historique') render();
      else location.hash = 'historique';
      break;
    case 'period-mode':
      if (statsMode === id) break;
      statsMode = id;
      statsPeriod = id === 'year' ? statsPeriod.slice(0, 4) : statsPeriod + (statsPeriod === today().slice(0, 4) ? today().slice(4, 7) : '-01');
      render();
      break;
    case 'period-shift': shiftPeriod(Number(id)); break;
    case 'more-history': historyLimit += 25; render(); break;
    case 'undo':
      if (undo) { await store.change({ action: 'undo', entryId: undo }); toast('Mouvement annulé'); }
      break;
    case 'account': await account(); break;
    case 'sync': await store.sync(); break;
    case 'logout': {
      const { error } = await store.client.auth.signOut({ scope: 'local' });
      if (error) throw new Error('La déconnexion a échoué. Réessaie.');
      await store.setUser(null);
      if (modal.open) modal.close();
      break;
    }
    case 'export': exportBackup(); break;
    case 'import': $('#import-file').click(); break;
    case 'guest-import':
      importData = await store.guestData();
      confirmImport();
      break;
  }
}

function confirmImport() {
  openModal('Importer les compteurs', `<p class="modal-copy">Ajouter ${plural(importData.counters.length, 'compteur')} et jusqu’à ${plural(importData.entries.length, 'mouvement')}. Les éléments déjà présents seront ignorés.</p>
    <form data-form="import"><p class="form-error" role="alert" hidden></p>${buttons('Importer')}</form>`);
}

async function handleForm(form) {
  const values = new FormData(form);
  switch (form.dataset.form) {
    case 'counter': {
      const name = values.get('name').trim();
      const tone = values.get('tone');
      if (!name || name.length > 64 || !tones.includes(tone)) throw new Error('Vérifie le nom et la couleur.');
      if (!form.dataset.id) await createCounter(name, tone);
      else {
        await store.change({ action: 'edit', counterId: form.dataset.id, fields: { name, tone } });
        toast('Compteur mis à jour');
      }
      break;
    }
    case 'adjust': await addEntry(values.get('counterId'), Number(values.get('delta')), values.get('day')); break;
    case 'login': {
      if (!store.client) throw new Error('La connexion Supabase est indisponible.');
      const { data, error } = await store.client.auth.signInWithPassword({ email: values.get('email').trim(), password: values.get('password') });
      if (error) throw new Error(error.code === 'invalid_credentials' ? 'Adresse e-mail ou mot de passe incorrect.' : 'Connexion impossible pour le moment. Réessaie.');
      await store.setUser(data.user);
      toast('Compte connecté');
      break;
    }
    case 'import':
      await store.change({ action: 'import', data: importData });
      importData = undefined;
      toast('Sauvegarde importée');
      break;
  }
  if (modal.open) modal.close();
}

function showError(error, form = null) {
  const message = error.name === 'QuotaExceededError' ? 'Le stockage de ce navigateur est plein. Le changement n’a pas été enregistré.' : error.message;
  const field = form?.querySelector('.form-error');
  if (field) { field.hidden = false; field.textContent = message; }
  else toast(message);
}

for (const element of document.querySelectorAll('[data-icon]')) element.innerHTML = icon(element.dataset.icon);
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (button) handleAction(button).catch(showError);
});
modal.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  handleForm(form).catch(error => showError(error, form)).finally(() => { submit.disabled = false; });
});
$('#import-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try { importData = parseData(await file.text()); confirmImport(); }
  catch { toast('Impossible d’ouvrir cette sauvegarde Pointage.'); }
});
view.addEventListener('change', event => {
  const { id, value } = event.target;
  if (id === 'stats-counter') statsCounter = value;
  else if (id === 'history-counter') historyCounter = value;
  else if (id === 'history-period') historyPeriod = value;
  else return;
  historyLimit = 25;
  render();
});
window.addEventListener('hashchange', () => {
  render();
  $('#content').focus({ preventScroll: true });
  window.scrollTo(0, 0);
});
setInterval(() => {
  if (lastDate !== today()) { lastDate = today(); render(); }
}, 30000);
render();
store.start().catch(() => { $('#sync-status').textContent = 'Stockage indisponible'; });
