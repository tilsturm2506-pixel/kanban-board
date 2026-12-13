// Taskflow – Kanban-Board fürs Studium
// Daten werden im Browser (localStorage) gespeichert.
{
  const KEY = 'taskflow-v1';

  // Farbpalette für Spalten und Module
  const COLORS = [
    { id: 'coral',  name: 'Koralle', v: '#ff6b6b' },
    { id: 'sun',    name: 'Sonne',   v: '#ffc53d' },
    { id: 'sky',    name: 'Himmel',  v: '#4dabf7' },
    { id: 'teal',   name: 'Türkis',  v: '#22c3a6' },
    { id: 'pink',   name: 'Rosa',    v: '#f783ac' },
    { id: 'orange', name: 'Orange',  v: '#ff922b' },
    { id: 'violet', name: 'Lila',    v: '#9775fa' },
    { id: 'lime',   name: 'Limette', v: '#a9e34b' }
  ];
  const PRIO = { high: 'Hoch', mid: 'Mittel', low: 'Niedrig' };

  // ---------- Hilfsfunktionen ----------
  const $ = s => document.querySelector(s);
  const uid = () => Math.random().toString(36).slice(2, 10);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hex = id => (COLORS.find(c => c.id === id) || COLORS[2]).v;
  const colorId = id => (COLORS.some(c => c.id === id) ? id : 'sky');

  const pad = n => String(n).padStart(2, '0');
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const dayDiff = s => Math.round((parseDay(s) - parseDay(todayStr())) / 864e5);
  const fmtDay = s => parseDay(s).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  // ---------- Daten ----------
  function defaults() {
    return {
      columns: [
        { id: uid(), name: 'To Do', color: 'coral', done: false },
        { id: uid(), name: 'In Arbeit', color: 'sun', done: false },
        { id: uid(), name: 'Erledigt', color: 'teal', done: true }
      ],
      modules: [],
      tasks: []
    };
  }

  // Prüft und bereinigt Daten (beim Laden und beim Import)
  function normalize(d) {
    if (!d || !Array.isArray(d.columns) || !Array.isArray(d.tasks) || !Array.isArray(d.modules) || !d.columns.length) return null;
    const columns = d.columns.map(c => ({ id: String(c.id || uid()), name: String(c.name ?? 'Spalte'), color: colorId(c.color), done: !!c.done }));
    const modules = d.modules.map(m => ({ id: String(m.id || uid()), name: String(m.name ?? 'Modul'), color: colorId(m.color) }));
    const colIds = new Set(columns.map(c => c.id));
    const modIds = new Set(modules.map(m => m.id));
    const tasks = d.tasks.filter(t => t && colIds.has(String(t.col))).map(t => ({
      id: String(t.id || uid()),
      col: String(t.col),
      title: String(t.title ?? ''),
      notes: String(t.notes ?? ''),
      module: modIds.has(String(t.module)) ? String(t.module) : null,
      prio: PRIO[t.prio] ? t.prio : '',
      due: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : '',
      checklist: Array.isArray(t.checklist)
        ? t.checklist.map(c => ({ id: String(c.id || uid()), text: String(c.text ?? ''), done: !!c.done }))
        : []
    }));
    return { columns, modules, tasks };
  }

  function load() {
    try { return normalize(JSON.parse(localStorage.getItem(KEY))) || defaults(); }
    catch (e) { return defaults(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* Speicher nicht verfügbar */ }
  }

  let state = load();
  const undoStack = [];

  // Jede Änderung läuft hierüber: Zwischenstand für "Rückgängig" merken, speichern, neu zeichnen
  function change(fn) {
    const before = JSON.stringify(state);
    fn();
    if (JSON.stringify(state) === before) return false;
    undoStack.push(before);
    if (undoStack.length > 50) undoStack.shift();
    save();
    render();
    return true;
  }
  function undo() {
    const s = undoStack.pop();
    if (!s) return;
    state = JSON.parse(s);
    save();
    render();
    toast('Rückgängig gemacht');
  }

  // ---------- Filter ----------
  const filter = { q: '', module: '', prio: '' };
  const modOf = id => state.modules.find(m => m.id === id);

  function matches(t) {
    if (filter.module === 'none' && t.module) return false;
    if (filter.module && filter.module !== 'none' && t.module !== filter.module) return false;
    if (filter.prio && t.prio !== filter.prio) return false;
    if (filter.q) {
      const hay = [t.title, t.notes, modOf(t.module)?.name, ...t.checklist.map(c => c.text)].join(' ').toLowerCase();
      if (!hay.includes(filter.q.toLowerCase())) return false;
    }
    return true;
  }

  // ---------- Darstellung ----------
  function dueInfo(t, done) {
    if (!t.due) return null;
    const n = dayDiff(t.due);
    if (done) return { cls: '', txt: fmtDay(t.due) };
    if (n < 0) return { cls: 'over', txt: `Überfällig seit ${plural(-n, 'Tag', 'Tagen')}` };
    if (n === 0) return { cls: 'today', txt: 'Heute fällig' };
    if (n === 1) return { cls: 'soon', txt: 'Morgen fällig' };
    if (n <= 3) return { cls: 'soon', txt: `In ${n} Tagen · ${fmtDay(t.due)}` };
    return { cls: '', txt: fmtDay(t.due) };
  }

  function cardHTML(t, done) {
    const m = modOf(t.module);
    const due = dueInfo(t, done);
    const cl = t.checklist;
    const ok = cl.filter(c => c.done).length;
    const chips = (m ? `<span class="tag" style="--t:${hex(m.color)}">${esc(m.name)}</span>` : '')
      + (t.prio ? `<span class="prio">${PRIO[t.prio]}</span>` : '');
    const meta = (due ? `<span class="due ${due.cls}">${esc(due.txt)}</span>` : '')
      + (cl.length ? `<span class="check"><span class="bar"><i style="width:${Math.round(ok / cl.length * 100)}%"></i></span>${ok}/${cl.length}</span>` : '');
    return `<article class="card${t.prio ? ' p-' + t.prio : ''}" draggable="true" tabindex="0" data-id="${esc(t.id)}">
      ${chips ? `<div class="chips">${chips}</div>` : ''}
      <h3>${esc(t.title)}</h3>
      ${t.notes ? `<p class="notes">${esc(t.notes)}</p>` : ''}
      ${meta ? `<div class="meta">${meta}</div>` : ''}
    </article>`;
  }

  function emptyHTML(total, isFirst) {
    if (total) return '<p class="empty">Keine Treffer für den Filter</p>';
    if (isFirst && !state.tasks.length) return '<p class="empty">Noch keine Aufgaben.<br>Tippe unten einen Titel ein und drücke Enter.</p>';
    return '<p class="empty">Aufgaben hierher ziehen</p>';
  }

  function render() {
    $('#board').innerHTML = state.columns.map((c, i) => {
      const all = state.tasks.filter(t => t.col === c.id);
      const shown = all.filter(matches);
      const count = shown.length === all.length ? all.length : `${shown.length}/${all.length}`;
      return `<section class="col${c.done ? ' done' : ''}" data-col="${esc(c.id)}" style="--c:${hex(c.color)}">
        <header class="col-head" draggable="true" data-col="${esc(c.id)}" title="Ziehen zum Verschieben">
          <span class="grip" aria-hidden="true"></span>
          <h2>${esc(c.name)}</h2>
          <span class="count">${count}</span>
          <button class="icon" type="button" data-act="editCol" data-id="${esc(c.id)}" aria-label="Spalte ${esc(c.name)} bearbeiten">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4" cy="10" r="2"/><circle cx="10" cy="10" r="2"/><circle cx="16" cy="10" r="2"/></svg>
          </button>
        </header>
        <div class="cards" data-drop="${esc(c.id)}"><div class="sub">${shown.map(t => cardHTML(t, c.done)).join('') || emptyHTML(all.length, i === 0)}</div></div>
        <form class="quick" data-col="${esc(c.id)}">
          <input name="t" placeholder="Aufgabe hinzufügen" aria-label="Neue Aufgabe in ${esc(c.name)}" autocomplete="off">
          <button class="btn" aria-label="Hinzufügen">+</button>
        </form>
      </section>`;
    }).join('') + '<button class="add-col" type="button" data-act="addCol">+ Spalte hinzufügen</button>';

    renderStats();
    renderModuleFilter();
    $('#btnUndo').disabled = !undoStack.length;
    fit();
  }

  // Spaltenbreite automatisch anpassen: Passen nicht alle Karten in die Höhe,
  // wird die Spalte um Unterspalten breiter (maximal bis zur Board-Breite).
  // Die Karten werden in Reihenfolge möglichst gleichmäßig auf die Unterspalten verteilt.
  const BASE = 300, STEP = 283, GAP = 12; // Grundbreite, Breite je weiterer Unterspalte, Abstand

  // Karten (Höhen hs) der Reihe nach in Gruppen packen, jede Gruppe höchstens H hoch
  function pack(hs, H) {
    const groups = [[]];
    let h = 0;
    hs.forEach((x, i) => {
      const cur = groups[groups.length - 1];
      if (cur.length && h + GAP + x > H) { groups.push([i]); h = x; }
      else { h = cur.length ? h + GAP + x : x; cur.push(i); }
    });
    return groups;
  }

  function fit() {
    if (drag) return;
    const bs = getComputedStyle(board);
    const boardH = board.clientHeight - parseFloat(bs.paddingTop) - parseFloat(bs.paddingBottom);
    const boardW = board.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
    const maxN = Math.max(1, Math.floor((boardW - BASE) / STEP) + 1);

    board.querySelectorAll('.col').forEach(col => {
      const list = col.querySelector('.cards');
      const cards = [...list.querySelectorAll('.card')];
      const ls = getComputedStyle(list);
      // Verfügbare Höhe für Karten = Board-Höhe minus Spaltenkopf, Eingabefeld und Innenabstand
      const avail = boardH - (col.offsetHeight - list.clientHeight) - parseFloat(ls.paddingTop) - parseFloat(ls.paddingBottom);
      const hs = cards.map(c => c.offsetHeight); // offsetHeight ignoriert Hover-Drehung
      const total = hs.reduce((a, b) => a + b, 0) + GAP * Math.max(0, hs.length - 1);

      let groups = [cards.map((_, i) => i)];
      if (cards.length > 1 && maxN > 1 && total > avail) {
        const n = Math.min(pack(hs, avail).length, maxN);
        // Kleinste Höhe suchen, bei der n Unterspalten reichen -> gleichmäßige Verteilung
        let lo = Math.max(...hs), hi = total;
        while (lo < hi) {
          const mid = Math.floor((lo + hi) / 2);
          if (pack(hs, mid).length <= n) hi = mid; else lo = mid + 1;
        }
        groups = pack(hs, lo);
      }

      // Nur umbauen, wenn sich die Aufteilung ändert
      const subs = [...list.querySelectorAll('.sub')];
      const same = subs.length === groups.length
        && groups.every((g, k) => g.length === subs[k].querySelectorAll('.card').length);
      if (same) return;

      col.style.flexBasis = groups.length > 1 ? `${BASE + (groups.length - 1) * STEP}px` : '';
      cards.forEach(c => subs[0].append(c));
      subs.slice(1).forEach(sub => sub.remove());
      groups.slice(1).forEach(g => {
        const sub = document.createElement('div');
        sub.className = 'sub';
        g.forEach(i => sub.append(cards[i]));
        list.append(sub);
      });
    });
  }

  function renderStats() {
    const done = new Set(state.columns.filter(c => c.done).map(c => c.id));
    const open = state.tasks.filter(t => !done.has(t.col));
    const over = open.filter(t => t.due && dayDiff(t.due) < 0).length;
    const week = open.filter(t => t.due && dayDiff(t.due) >= 0 && dayDiff(t.due) <= 7).length;
    const parts = [`${open.length} offen`];
    if (over) parts.push(`${over} überfällig`);
    if (week) parts.push(`${week} in den nächsten 7 Tagen fällig`);
    $('#stats').textContent = parts.join(' · ');
  }

  function renderModuleFilter() {
    const sel = $('#fModule');
    if (filter.module && filter.module !== 'none' && !modOf(filter.module)) filter.module = '';
    sel.innerHTML = '<option value="">Alle Module</option>'
      + state.modules.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')
      + '<option value="none">Ohne Modul</option>';
    sel.value = filter.module;
  }

  function swatches(name, selected) {
    return `<div class="sw" role="radiogroup" aria-label="Farbe">${COLORS.map(c =>
      `<label class="dot" style="--t:${c.v}" title="${c.name}"><input type="radio" name="${name}" value="${c.id}"${c.id === selected ? ' checked' : ''} aria-label="${c.name}"></label>`
    ).join('')}</div>`;
  }

  // ---------- Hinweis-Leiste ----------
  let toastTimer;
  function toast(msg, withUndo) {
    const el = $('#toast');
    el.replaceChildren();
    const s = document.createElement('span');
    s.textContent = msg;
    el.append(s);
    if (withUndo) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Rückgängig';
      b.onclick = undo;
      el.append(b);
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 5000);
  }

  // ---------- Aufgabe bearbeiten ----------
  let draft = null;   // Arbeitskopie der Aufgabe im Dialog
  let isNew = false;

  function openTask(id, colId) {
    const t = state.tasks.find(x => x.id === id);
    isNew = !t;
    draft = t ? structuredClone(t)
      : { id: uid(), col: colId || state.columns[0].id, title: '', notes: '', module: null, prio: '', due: '', checklist: [] };
    $('#tHead').textContent = isNew ? 'Neue Aufgabe' : 'Aufgabe bearbeiten';
    $('#tName').value = draft.title;
    $('#tModule').innerHTML = '<option value="">Kein Modul</option>'
      + state.modules.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
    $('#tModule').value = draft.module || '';
    $('#tPrio').value = draft.prio;
    $('#tDue').value = draft.due;
    $('#tCol').innerHTML = state.columns.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    $('#tCol').value = draft.col;
    $('#tNotes').value = draft.notes;
    $('#tCheckNew').value = '';
    $('#tDelete').hidden = isNew;
    renderChecks();
    $('#dlgTask').showModal();
    if (isNew) $('#tName').focus();
  }

  function renderChecks() {
    $('#tChecks').innerHTML = draft.checklist.map((c, i) => `
      <li class="${c.done ? 'ok' : ''}" data-i="${i}">
        <input type="checkbox"${c.done ? ' checked' : ''} aria-label="Erledigt">
        <input type="text" value="${esc(c.text)}" aria-label="Unteraufgabe">
        <button class="icon" type="button" data-del aria-label="Unteraufgabe entfernen">
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg>
        </button>
      </li>`).join('') || '<li class="muted">Noch keine Unteraufgaben</li>';
  }

  function addCheck() {
    const inp = $('#tCheckNew');
    const text = inp.value.trim();
    if (!text) return;
    draft.checklist.push({ id: uid(), text, done: false });
    inp.value = '';
    renderChecks();
    inp.focus();
  }

  $('#tChecks').addEventListener('input', e => {
    const li = e.target.closest('li[data-i]');
    if (!li) return;
    const item = draft.checklist[li.dataset.i];
    if (e.target.type === 'checkbox') { item.done = e.target.checked; li.classList.toggle('ok', item.done); }
    else item.text = e.target.value;
  });
  $('#tChecks').addEventListener('click', e => {
    const li = e.target.closest('li[data-i]');
    if (li && e.target.closest('[data-del]')) { draft.checklist.splice(li.dataset.i, 1); renderChecks(); }
  });
  $('#tCheckAdd').addEventListener('click', addCheck);
  $('#tCheckNew').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addCheck(); } });

  $('#formTask').addEventListener('submit', e => {
    const title = $('#tName').value.trim();
    if (!title) { e.preventDefault(); return; }
    addCheck();
    Object.assign(draft, {
      title,
      module: $('#tModule').value || null,
      prio: $('#tPrio').value,
      due: $('#tDue').value,
      col: $('#tCol').value,
      notes: $('#tNotes').value.trim(),
      checklist: draft.checklist.filter(c => c.text.trim())
    });
    change(() => {
      const i = state.tasks.findIndex(t => t.id === draft.id);
      if (i < 0) state.tasks.push(draft);
      else if (state.tasks[i].col !== draft.col) { state.tasks.splice(i, 1); state.tasks.push(draft); }
      else state.tasks[i] = draft;
    });
  });

  $('#tDelete').addEventListener('click', () => {
    change(() => { state.tasks = state.tasks.filter(t => t.id !== draft.id); });
    $('#dlgTask').close();
    toast('Aufgabe gelöscht', true);
  });

  // ---------- Spalten ----------
  let editCol = null;

  function openCol(id) {
    editCol = state.columns.find(c => c.id === id) || null;
    $('#cHead').textContent = editCol ? 'Spalte bearbeiten' : 'Neue Spalte';
    $('#cName').value = editCol ? editCol.name : '';
    const used = new Set(state.columns.map(c => c.color));
    const free = (COLORS.find(c => !used.has(c.id)) || COLORS[2]).id;
    $('#cColors').innerHTML = swatches('colColor', editCol ? editCol.color : free);
    $('#cDone').checked = editCol ? editCol.done : false;
    $('#cDelete').hidden = !editCol;
    $('#dlgCol').showModal();
    $('#cName').focus();
  }

  $('#formCol').addEventListener('submit', e => {
    const name = $('#cName').value.trim();
    if (!name) { e.preventDefault(); return; }
    const color = $('#formCol').querySelector('input[name=colColor]:checked')?.value || 'sky';
    const done = $('#cDone').checked;
    change(() => {
      const c = editCol && state.columns.find(x => x.id === editCol.id);
      if (c) Object.assign(c, { name, color, done });
      else {
        // Neue Spalte vor der ersten "Erledigt"-Spalte einfügen
        const i = state.columns.findIndex(x => x.done);
        state.columns.splice(i < 0 ? state.columns.length : i, 0, { id: uid(), name, color, done });
      }
    });
  });

  $('#cDelete').addEventListener('click', () => {
    if (state.columns.length === 1) { toast('Die letzte Spalte kann nicht gelöscht werden'); return; }
    const id = editCol.id;
    const n = state.tasks.filter(t => t.col === id).length;
    change(() => {
      state.columns = state.columns.filter(c => c.id !== id);
      state.tasks = state.tasks.filter(t => t.col !== id);
    });
    $('#dlgCol').close();
    toast(n ? `Spalte und ${plural(n, 'Aufgabe', 'Aufgaben')} gelöscht` : 'Spalte gelöscht', true);
  });

  // ---------- Module ----------
  let modDraft = [];

  function openModules() {
    modDraft = structuredClone(state.modules);
    renderModList();
    $('#mNew').value = '';
    $('#dlgModules').showModal();
  }

  function renderModList() {
    $('#mList').innerHTML = modDraft.map((m, i) => `
      <li data-i="${i}" style="--t:${hex(m.color)}">
        <input type="text" value="${esc(m.name)}" aria-label="Modulname">
        <button class="icon" type="button" data-del aria-label="Modul ${esc(m.name)} löschen">
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg>
        </button>
        ${swatches('mod-' + i, m.color)}
      </li>`).join('') || '<li class="muted" style="--t:transparent">Noch keine Module angelegt.</li>';
  }

  function addModule() {
    const inp = $('#mNew');
    const name = inp.value.trim();
    if (!name) return;
    const used = new Set(modDraft.map(m => m.color));
    const color = (COLORS.find(c => !used.has(c.id)) || COLORS[modDraft.length % COLORS.length]).id;
    modDraft.push({ id: uid(), name, color });
    inp.value = '';
    renderModList();
    inp.focus();
  }

  $('#mList').addEventListener('input', e => {
    const li = e.target.closest('li[data-i]');
    if (!li) return;
    const m = modDraft[li.dataset.i];
    if (e.target.type === 'radio') { m.color = e.target.value; li.style.setProperty('--t', hex(m.color)); }
    else m.name = e.target.value;
  });
  $('#mList').addEventListener('click', e => {
    const li = e.target.closest('li[data-i]');
    if (li && e.target.closest('[data-del]')) { modDraft.splice(li.dataset.i, 1); renderModList(); }
  });
  $('#mAdd').addEventListener('click', addModule);
  $('#mNew').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addModule(); } });

  $('#formModules').addEventListener('submit', () => {
    addModule();
    const mods = modDraft.filter(m => m.name.trim()).map(m => ({ ...m, name: m.name.trim() }));
    const ids = new Set(mods.map(m => m.id));
    change(() => {
      state.modules = mods;
      state.tasks.forEach(t => { if (t.module && !ids.has(t.module)) t.module = null; });
    });
  });

  // Alle Dialoge: "Abbrechen"-Buttons
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

  // ---------- Board-Interaktionen ----------
  const board = $('#board');
  const boardObserver = new ResizeObserver(() => fit());
  boardObserver.observe(board);
  document.fonts?.ready.then(fit); // nach dem Laden der Schriften neu messen

  board.addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act?.dataset.act === 'editCol') return openCol(act.dataset.id);
    if (act?.dataset.act === 'addCol') return openCol(null);
    const card = e.target.closest('.card');
    if (card) openTask(card.dataset.id);
  });
  board.addEventListener('dblclick', e => {
    const h = e.target.closest('.col-head h2');
    if (h) openCol(h.closest('.col').dataset.col);
  });
  board.addEventListener('keydown', e => {
    const card = e.target.closest('.card');
    if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTask(card.dataset.id); }
  });

  // Schnell-Eingabe unten in jeder Spalte
  board.addEventListener('submit', e => {
    const form = e.target.closest('.quick');
    if (!form) return;
    e.preventDefault();
    const title = form.elements.t.value.trim();
    if (!title) return;
    const colId = form.dataset.col;
    change(() => state.tasks.push({ id: uid(), col: colId, title, notes: '', module: null, prio: '', due: '', checklist: [] }));
    const inp = board.querySelector(`.quick[data-col="${CSS.escape(colId)}"] input`);
    inp?.focus();
    inp?.closest('.col').querySelector('.cards').lastElementChild?.scrollIntoView({ block: 'nearest' });
  });

  // ---------- Drag & Drop ----------
  let drag = null;     // { type: 'card' | 'col', id }
  let colTarget = -1;  // Zielposition beim Spalten-Verschieben

  function cleanup() {
    // Platzhalter entfernen; ein als Ablagefläche markierter Hinweis bleibt stehen
    board.querySelectorAll('.ph').forEach(p => (p.classList.contains('empty') ? p.classList.remove('ph') : p.remove()));
    board.querySelectorAll('.dragging,.drop-before,.drop-after').forEach(el => el.classList.remove('dragging', 'drop-before', 'drop-after'));
    drag = null;
    colTarget = -1;
  }

  board.addEventListener('dragstart', e => {
    const card = e.target.closest('.card');
    const head = !card && e.target.closest('.col-head');
    if (card) { drag = { type: 'card', id: card.dataset.id }; card.classList.add('dragging'); }
    else if (head) { drag = { type: 'col', id: head.dataset.col }; head.parentElement.classList.add('dragging'); }
    else return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', drag.id);
  });

  board.addEventListener('dragover', e => {
    if (!drag) return;
    e.preventDefault();
    if (drag.type === 'card') {
      const list = e.target.closest('.col')?.querySelector('.cards');
      if (!list) return;
      // Leere Spalte: den Hinweis selbst als Ablagefläche markieren (nicht ausblenden,
      // sonst verwirft der Browser das Ablegen, weil das Element unter dem Mauszeiger verschwindet)
      const hint = list.querySelector('.empty');
      if (hint && !list.querySelector('.card:not(.dragging)')) {
        board.querySelectorAll('.ph:not(.empty)').forEach(p => p.remove());
        board.querySelectorAll('.empty.ph').forEach(h => h !== hint && h.classList.remove('ph'));
        hint.classList.add('ph');
        return;
      }
      board.querySelectorAll('.empty.ph').forEach(h => h.classList.remove('ph'));
      let ph = board.querySelector('.ph');
      if (!ph) { ph = document.createElement('div'); ph.className = 'ph'; }
      // Erste Karte "hinter" dem Mauszeiger: in einer Unterspalte weiter rechts
      // oder in derselben Unterspalte weiter unten
      const next = [...list.querySelectorAll('.card:not(.dragging)')].find(c => {
        const r = c.getBoundingClientRect();
        return r.left > e.clientX || (e.clientX <= r.right && e.clientY < r.top + r.height / 2);
      });
      if (next) { if (ph.nextElementSibling !== next) next.before(ph); }
      else {
        const last = [...list.querySelectorAll('.sub')].pop();
        if (ph.parentElement !== last || ph.nextElementSibling) last.append(ph);
      }
    } else {
      const cols = [...board.querySelectorAll('.col')];
      let idx = cols.findIndex(c => { const r = c.getBoundingClientRect(); return e.clientX < r.left + r.width / 2; });
      if (idx < 0) idx = cols.length;
      colTarget = idx;
      cols.forEach((c, i) => {
        c.classList.toggle('drop-before', i === idx);
        c.classList.toggle('drop-after', idx === cols.length && i === cols.length - 1);
      });
    }
  });

  board.addEventListener('drop', e => {
    if (!drag) return;
    e.preventDefault();
    const d = drag;
    if (d.type === 'card') {
      const ph = board.querySelector('.ph');
      if (ph) {
        const colId = ph.closest('.cards').dataset.drop;
        // Nächste Karte nach dem Platzhalter (über alle Unterspalten hinweg)
        const order = [...ph.closest('.cards').querySelectorAll('.card:not(.dragging), .ph')];
        const nextId = order[order.indexOf(ph) + 1]?.dataset.id;
        cleanup();
        change(() => {
          const i = state.tasks.findIndex(t => t.id === d.id);
          const [t] = state.tasks.splice(i, 1);
          t.col = colId;
          const j = nextId ? state.tasks.findIndex(x => x.id === nextId) : -1;
          if (j < 0) state.tasks.push(t); else state.tasks.splice(j, 0, t);
        });
      }
    } else if (colTarget >= 0) {
      const target = colTarget;
      cleanup();
      change(() => {
        const from = state.columns.findIndex(c => c.id === d.id);
        const [c] = state.columns.splice(from, 1);
        state.columns.splice(target > from ? target - 1 : target, 0, c);
      });
    }
    cleanup();
  });
  board.addEventListener('dragend', cleanup);

  // ---------- Kopfleiste ----------
  $('#search').addEventListener('input', e => { filter.q = e.target.value.trim(); render(); });
  $('#fModule').addEventListener('change', e => { filter.module = e.target.value; render(); });
  $('#fPrio').addEventListener('change', e => { filter.prio = e.target.value; render(); });
  $('#btnNew').addEventListener('click', () => openTask(null));
  $('#btnModules').addEventListener('click', openModules);
  $('#btnUndo').addEventListener('click', undo);

  $('#btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `taskflow-backup-${todayStr()}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Backup exportiert');
  });

  $('#btnImport').addEventListener('click', () => $('#fileImport').click());
  $('#fileImport').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = normalize(JSON.parse(await file.text()));
      if (!data) throw new Error('Ungültig');
      change(() => { state = data; });
      toast(`Import erfolgreich: ${plural(data.tasks.length, 'Aufgabe', 'Aufgaben')}`, true);
    } catch (err) {
      toast('Die Datei ist kein gültiges Taskflow-Backup');
    }
  });

  // Tastenkürzel: Strg/Cmd + Z = Rückgängig, "/" = Suche
  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return;
    const typing = e.target.matches('input, textarea, select');
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); }
    if (e.key === '/' && !typing) { e.preventDefault(); $('#search').focus(); }
  });

  // Fälligkeiten nach Mitternacht aktualisieren
  let lastDay = todayStr();
  setInterval(() => { if (todayStr() !== lastDay) { lastDay = todayStr(); render(); } }, 60000);

  render();
}
