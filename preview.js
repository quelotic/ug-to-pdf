// Preview page: loads the extracted song, lays it out onto real A4 pages (the same pages are
// shown on screen and printed), and re-lays it out live whenever an option changes.
(() => {
  'use strict';

  const DEFAULTS = {
    showInfo: true, infoKey: true, infoCapo: true, infoTuning: true, infoDifficulty: false,
    showChords: true, showStrum: true, showNotes: true, notesSize: 9,
    footer: true, footTitle: true, footLink: false, footDate: true, footPages: true,
    chordSize: 'm', chordFingers: true,
    columns: 'auto', fontMode: 'auto', fontSize: 10, sectionBreaks: true,
    color: 'color'
  };
  const MM = 96 / 25.4;                 // px per mm (CSS reference pixel)
  const PAGE = { w: 210, h: 297, top: 12, side: 13, bottom: 9, footer: 7, gap: 8 };
  const FONT = { min: 6, max: 10, twoColMin: 7.5 };
  const CHORD_W = { s: 13, m: 16, l: 20 }; // mm

  const $ = (s, r = document) => r.querySelector(s);
  const sheet = $('#sheet');
  const { esc, chordHtml } = UGParse;

  let song = null, parsed = null, opts = { ...DEFAULTS };

  // ---------- storage ----------
  const hasChrome = typeof chrome !== 'undefined' && chrome.storage;
  // Options are not remembered: every preview starts from DEFAULTS. Clear what older versions saved.
  try {
    if (hasChrome && chrome.storage.sync) chrome.storage.sync.remove('ugpdfOpts');
    localStorage.removeItem('ugpdfOpts');
  } catch { /* not critical */ }

  // ---------- chords you know (remembered across songs) ----------
  // Unlike the layout options, this is about the player, not the song, so it is kept.
  const KNOWN_KEY = 'ugpdfKnownChords';
  let known = new Set();
  async function loadKnown() {
    try {
      if (hasChrome && chrome.storage.sync) return new Set((await chrome.storage.sync.get(KNOWN_KEY))[KNOWN_KEY] || []);
      return new Set(JSON.parse(localStorage.getItem(KNOWN_KEY) || '[]'));
    } catch { return new Set(); }
  }
  function saveKnown() {
    const list = [...known];
    try {
      if (hasChrome && chrome.storage.sync) chrome.storage.sync.set({ [KNOWN_KEY]: list });
      else localStorage.setItem(KNOWN_KEY, JSON.stringify(list));
    } catch { /* not critical */ }
  }
  function toggleKnown(name) {
    if (known.has(name)) known.delete(name); else known.add(name);
    saveKnown();
    schedule();
  }

  // ---------- manual edits (per song) ----------
  // edits: song-body block index -> {
  //   space: extra blank lines above, brk: start a new column/page, split: let the section split,
  //   hide: removed (a removed section header removes its whole section),
  //   lines: replacement text lines (pre/text blocks), title: replacement section title }
  let edits = {};
  let useEdits = true;
  // Edits are keyed by block position, so the key carries a version: bump it whenever the
  // parser changes how a song is split into blocks, or saved spacing would land on the wrong lines.
  const EDITS_VERSION = 2;
  const editsKey = () => `ugpdfEdits${EDITS_VERSION}_` + (song.id || song.url || song.song);
  async function loadEdits() {
    try {
      const k = editsKey();
      if (hasChrome && chrome.storage.local) return (await chrome.storage.local.get(k))[k] || {};
      return JSON.parse(localStorage.getItem(k) || '{}');
    } catch { return {}; }
  }
  function saveEdits() {
    for (const [i, e] of Object.entries(edits)) {
      if (!e.space && !e.brk && !e.split && !e.hide && !e.lines && e.title == null) delete edits[i];
    }
    try {
      const k = editsKey();
      const empty = !Object.keys(edits).length;
      if (hasChrome && chrome.storage.local) empty ? chrome.storage.local.remove(k) : chrome.storage.local.set({ [k]: edits });
      else empty ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(edits));
    } catch { /* not critical */ }
  }
  function changeEdit(idx, fn) {
    const e = edits[idx] || (edits[idx] = { space: 0, brk: false, split: false });
    e.space = e.space || 0;
    fn(e);
    e.space = Math.max(0, Math.min(20, e.space));
    saveEdits();
    schedule();
  }

  function wireEditBar() {
    const bar = el('div', 'edit-bar');
    bar.innerHTML =
      '<button type="button" data-act="add" title="Add a blank line above">+</button>' +
      '<button type="button" data-act="del" title="Remove a blank line above">−</button>' +
      '<button type="button" data-act="brk" title="Start a new column or page here">⤓</button>' +
      '<button type="button" data-act="split" title="Let this section split across columns">✂</button>' +
      '<span class="sep"></span>' +
      '<button type="button" data-act="edit" title="Edit this text (or double-click it)">✎</button>' +
      '<button type="button" data-act="hide" title="Remove this part">🗑</button>';
    bar.hidden = true;
    document.body.appendChild(bar);
    let target = null, hideT;
    const show = (node) => {
      clearTimeout(hideT);
      if (target && target !== node) target.classList.remove('hl');
      target = node;
      node.classList.add('hl');
      const idx = Number(node.dataset.idx);
      const e = edits[idx] || {};
      bar.querySelector('[data-act="del"]').disabled = !e.space;
      bar.querySelector('[data-act="brk"]').classList.toggle('on', !!e.brk);
      bar.querySelector('[data-act="brk"]').title = e.brk ? 'Remove the column/page break' : 'Start a new column or page here';
      // Section override: only meaningful while "Keep sections together" is on.
      const splitBtn = bar.querySelector('[data-act="split"]');
      const hasSec = opts.sectionBreaks && node.dataset.sec != null;
      splitBtn.hidden = !hasSec;
      if (hasSec) {
        const free = !!(edits[node.dataset.sec] && edits[node.dataset.sec].split);
        splitBtn.classList.toggle('on', free);
        splitBtn.title = free ? 'Keep this section together again' : 'Let this section split across columns';
      }
      const isSec = node.classList.contains('sec');
      bar.querySelector('[data-act="hide"]').title = isSec ? 'Remove this whole section' : 'Remove this part';
      bar.querySelector('[data-act="edit"]').title = isSec ? 'Rename this section (or double-click it)' : 'Edit this text (or double-click it)';
      const r = node.getBoundingClientRect();
      bar.hidden = false;
      bar.style.top = (r.top + window.scrollY) + 'px';
      const minLeft = $('.stage').getBoundingClientRect().left + window.scrollX + 4; // stay off the panel
      bar.style.left = Math.max(minLeft, r.left + window.scrollX - bar.offsetWidth - 6) + 'px';
    };
    const hideSoon = () => {
      clearTimeout(hideT);
      hideT = setTimeout(() => { bar.hidden = true; if (target) target.classList.remove('hl'); target = null; }, 350);
    };
    sheet.addEventListener('mouseover', (ev) => {
      if (editing) return;
      const node = ev.target.closest('[data-idx]');
      if (node && sheet.contains(node)) show(node);
    });
    sheet.addEventListener('dblclick', (ev) => {
      if (editing) return;
      const notes = ev.target.closest('[data-notes]');
      if (notes) { window.getSelection().removeAllRanges(); startNotesEdit(notes); return; }
      const node = ev.target.closest('[data-idx]');
      if (!node || !sheet.contains(node) || node.classList.contains('gap')) return;
      window.getSelection().removeAllRanges();
      bar.hidden = true; target = null;
      startEdit(node);
    });
    sheet.addEventListener('click', (ev) => {
      const ch = ev.target.closest('.chord[data-chord]');
      if (ch && !editing) { toggleKnown(ch.dataset.chord); return; }
      const na = ev.target.closest('[data-notes-act]');
      if (na && !editing) { startNotesEdit(na.closest('.notes, .notes-add')); return; }
      const r = ev.target.closest('[data-ridx]');
      if (!r) return;
      pendingAnchor = { idx: r.dataset.ridx, top: r.getBoundingClientRect().top };
      changeEdit(Number(r.dataset.ridx), (e) => { e.hide = false; });
    });
    sheet.addEventListener('mouseleave', hideSoon);
    bar.addEventListener('mouseenter', () => clearTimeout(hideT));
    bar.addEventListener('mouseleave', hideSoon);
    bar.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button');
      if (!btn || !target) return;
      const idx = Number(target.dataset.idx);
      const act = btn.dataset.act;
      if (act === 'edit') { const n = target; bar.hidden = true; target.classList.remove('hl'); target = null; startEdit(n); return; }
      pendingAnchor = anchorAt(target); // keep the line you clicked where it is
      if (act === 'hide') changeEdit(idx, (e) => { e.hide = true; });
      else if (act === 'split') changeEdit(Number(target.dataset.sec), (e) => { e.split = !e.split; });
      else changeEdit(idx, (e) => {
        if (act === 'add') e.space++;
        else if (act === 'del') e.space--;
        else e.brk = !e.brk;
      });
      bar.hidden = true; target = null; // the pages are rebuilt; hovering again re-shows the bar
    });
    $('#clearEdits').addEventListener('click', () => {
      if (!confirm('Undo all your spacing, removed parts and text changes for this song?')) return;
      edits = {}; saveEdits(); schedule();
    });
  }

  // ---------- editing text in place ----------
  let editing = false;

  // Swaps `node` for a text box. onSave(value) gets the text, or null for "Back to original".
  function openEditor(node, { text, cls = '', single = false, hasOrig = false, hint = '', onSave }) {
    editing = true;
    const box = el('div', 'editor ' + cls);
    const ta = el('textarea');
    ta.value = text;
    ta.spellcheck = false;
    ta.wrap = 'off';
    const tools = el('div', 'editor-tools');
    tools.innerHTML =
      '<button type="button" data-ed="save" class="primary">Save</button>' +
      '<button type="button" data-ed="cancel">Cancel</button>' +
      (hasOrig ? '<button type="button" data-ed="orig">Back to original</button>' : '') +
      `<span>${single ? 'Enter' : 'Ctrl+Enter'} saves · Esc cancels${hint ? ' · ' + hint : ''}</span>`;
    box.append(ta, tools);
    node.replaceWith(box);
    const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; };
    fit();
    ta.addEventListener('input', fit);
    ta.focus();

    const finish = (act) => {
      if (act) onSave(act === 'orig' ? null : ta.value.replace(/\r/g, ''), box.getBoundingClientRect().top);
      editing = false;
      schedule();
    };
    tools.addEventListener('click', (ev) => {
      const btn = ev.target.closest('button');
      if (btn) finish(btn.dataset.ed === 'cancel' ? null : btn.dataset.ed);
    });
    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); finish(null); }
      else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey || single)) { ev.preventDefault(); finish('save'); }
    });
  }

  // Typed text -> lines with chord marks. Lines that weren't changed keep their original marks.
  function toLines(value, knownLines) {
    const lines = value.split('\n').map(l => l.replace(/\s+$/, ''));
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const known = new Map();
    for (const l of knownLines) known.set(UGParse.stripChords(l), l);
    return lines.map(l => known.get(l) ?? UGParse.markChords(l));
  }

  function startEdit(node) {
    const idx = Number(node.dataset.idx);
    const b = curBody.find(x => x.idx === idx);
    const orig = parsed.body[idx];
    if (!b || !orig || (b.kind !== 'section' && !b.lines)) return;
    const isSec = b.kind === 'section';
    // Hide the rest of this block if it was split onto another column/page.
    sheet.querySelectorAll(`[data-part="${idx}"]`).forEach(p => { p.style.display = 'none'; });
    openEditor(node, {
      text: isSec ? b.title : b.lines.map(UGParse.stripChords).join('\n'),
      cls: isSec ? 'editor-sec' : '',
      single: isSec,
      hasOrig: !!(edits[idx] && (edits[idx].lines || edits[idx].title != null)),
      hint: isSec ? '' : 'lines with only chords turn into chords',
      onSave: (value, top) => {
        const e = edits[idx] || (edits[idx] = { space: 0, brk: false, split: false });
        if (value == null) { delete e.lines; delete e.title; }
        else if (isSec) {
          const t = value.split('\n')[0].trim();
          if (!t) e.hide = true;
          else if (t === orig.title) delete e.title; else e.title = t;
        } else {
          const out = toLines(value, [...orig.lines, ...b.lines]);
          if (!out.length) e.hide = true;
          else if (out.join('\n') === orig.lines.join('\n')) delete e.lines; else e.lines = out;
        }
        saveEdits();
        pendingAnchor = { idx, top };
      }
    });
  }

  // ---------- author's notes ----------
  // Stored as edits.notes = { lines } (raw lines with chord marks; [] = notes removed).
  const blocksToLines = (blocks) => blocks.flatMap(b =>
    b.kind === 'gap' ? [''] : b.kind === 'section' ? [`[${b.title}]`] : b.lines);
  function linesToBlocks(lines) {
    const out = [];
    let cur = null;
    for (const l of lines) {
      if (!l.trim()) { cur = null; if (out.length && out[out.length - 1].kind !== 'gap') out.push({ kind: 'gap' }); continue; }
      if (!cur) { cur = { kind: 'text', lines: [] }; out.push(cur); }
      cur.lines.push(l);
    }
    return out;
  }
  let curNotes = [];
  const effectiveNotes = () => (edits.notes ? linesToBlocks(edits.notes.lines) : parsed.notes);

  function startNotesEdit(node) {
    const origLines = blocksToLines(parsed.notes);
    openEditor(node, {
      text: blocksToLines(curNotes).map(UGParse.stripChords).join('\n'),
      cls: 'editor-notes',
      hasOrig: !!edits.notes && origLines.length > 0,
      hint: 'leave empty to remove the notes',
      onSave: (value) => {
        if (value == null) delete edits.notes;
        else {
          const out = toLines(value, [...origLines, ...blocksToLines(curNotes)]);
          if (out.join('\n') === origLines.join('\n')) delete edits.notes;
          else edits.notes = { lines: out };
          if (out.length) opts.showNotes = true;
        }
        saveEdits();
      }
    });
  }
  async function loadSong() {
    const p = new URLSearchParams(location.search);
    const key = p.get('key');
    if (key && hasChrome && chrome.storage.session) {
      const r = await chrome.storage.session.get(key);
      if (r[key]) return r[key];
      return { error: 'This preview has expired. Go back to the song page and click the extension button again.' };
    }
    const src = p.get('src'); // developer testing: ?src=relative/path.json
    if (src && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(src)) {
      const res = await fetch(src);
      return res.json();
    }
    return { error: 'Open a song on ultimate-guitar.com and click the UG to PDF button in the toolbar.' };
  }

  // ---------- options panel ----------
  function syncPanel() {
    document.querySelectorAll('[data-opt]').forEach(el => {
      const k = el.dataset.opt;
      if (el.type === 'checkbox') el.checked = !!opts[k];
      else if (el.type === 'radio') el.checked = String(opts[k]) === el.value;
      else el.value = opts[k];
    });
    $('#fontOut').textContent = fmtPt(currentFont || opts.fontSize);
    $('#notesOut').textContent = fmtPt(opts.notesSize);
    const nEdits = Object.keys(edits).length;
    $('#clearEdits').hidden = !nEdits;
    $('#clearEdits').textContent = `Undo all my edits (${nEdits} place${nEdits === 1 ? '' : 's'})`;
    $('#songRange').classList.toggle('disabled', opts.fontMode === 'auto');
    $('#songRange input').disabled = opts.fontMode === 'auto';
    // Sub-options are greyed out while their parent option is off (or not available).
    document.querySelectorAll('.sub[data-parent]').forEach(sub => {
      const parent = $(`[data-opt="${sub.dataset.parent}"]`);
      const off = !opts[sub.dataset.parent] || parent.disabled;
      sub.classList.toggle('off', off);
      sub.querySelectorAll('input').forEach(i => { i.disabled = off; });
    });
    const has = (k) => {
      if (!song || song.error) return false;
      if (k === 'chords') return parsed && chordNames().length;
      if (k === 'strum') return song.strummings && song.strummings.length;
      if (k === 'notes') return curNotes.length;
      return true;
    };
    // One toggle per chord in the song; pressed = shown.
    const names = has('chords') ? chordNames() : [];
    const pick = $('#chordPick');
    if (pick.dataset.names !== names.join('\n')) {
      pick.dataset.names = names.join('\n');
      pick.replaceChildren(...names.map(n => {
        const b = el('button');
        b.type = 'button';
        b.dataset.chord = n;
        b.textContent = n;
        return b;
      }));
    }
    let nHidden = 0;
    pick.querySelectorAll('button').forEach(b => {
      const off = known.has(b.dataset.chord);
      if (off) nHidden++;
      b.setAttribute('aria-pressed', String(!off));
      b.title = off ? `Show the ${b.dataset.chord} diagram` : `Hide the ${b.dataset.chord} diagram`;
      b.disabled = !opts.showChords;
    });
    $('#chordPickWrap').hidden = !names.length;
    $('#chordPickWrap').style.opacity = opts.showChords ? '' : 0.45;
    $('#showAllChords').hidden = !nHidden || !opts.showChords;
    const dis = { showChords: !has('chords'), showStrum: !has('strum'), showNotes: !has('notes') };
    for (const [k, off] of Object.entries(dis)) {
      const el = $(`[data-opt="${k}"]`);
      el.disabled = !!off;
      el.closest('label').title = off ? 'Not available for this song' : '';
      el.closest('label').style.opacity = off ? 0.45 : '';
    }
  }
  const fmtPt = (v) => (Math.round(v * 10) / 10) + ' pt';

  function wirePanel() {
    document.querySelectorAll('[data-opt]').forEach(el => {
      el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
        const k = el.dataset.opt;
        if (el.type === 'checkbox') opts[k] = el.checked;
        else if (el.type === 'range') { opts[k] = Number(el.value); if (k === 'fontSize') opts.fontMode = 'manual'; }
        else opts[k] = el.value;
        // Switching to manual starts from the size "Fit width" had picked.
        if (k === 'fontMode' && el.value === 'manual' && currentFont) opts.fontSize = currentFont;
        schedule();
      });
    });
    $('#chordPick').addEventListener('click', (ev) => {
      const b = ev.target.closest('button[data-chord]');
      if (b) toggleKnown(b.dataset.chord);
    });
    $('#showAllChords').addEventListener('click', () => {
      // Only this song's chords: the ones you know from other songs stay hidden there.
      for (const n of chordNames()) known.delete(n);
      saveKnown();
      schedule();
    });
    $('#print').addEventListener('click', () => window.print());
    $('#reset').addEventListener('click', () => { opts = { ...DEFAULTS }; schedule(); });
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(schedule, 150); });
  }

  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; render(); });
  }

  // ---------- rendering helpers ----------
  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function headerHtml() {
    const s = song;
    let h = `<h1>${esc(s.song || 'Untitled')}</h1>`;
    h += `<div class="by">${esc(s.artist || '')}${s.type ? `<span class="type">${esc(s.type)}${s.version > 1 ? ' · ver ' + s.version : ''}</span>` : ''}</div>`;
    if (opts.showInfo) {
      const items = [];
      if (opts.infoKey && s.key) items.push(['Key', esc(s.key)]);
      if (opts.infoCapo) items.push(['Capo', s.capo > 0 ? `${ordinal(s.capo)} fret` : 'No capo']);
      if (opts.infoTuning) {
        const t = s.tuning || { name: 'Standard', value: 'E A D G B E' };
        items.push(['Tuning', `${esc(t.name || '')}${t.value && t.value !== t.name ? ` <span>(${esc(t.value)})</span>` : ''}`]);
      }
      if (opts.infoDifficulty && s.difficulty) items.push(['Difficulty', esc(cap(s.difficulty))]);
      if (items.length) h += `<div class="info">${items.map(([k, v]) => `<div><b>${k}:</b> ${v}</div>`).join('')}</div>`;
    }
    return h;
  }
  const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
  const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

  // Chords as they appear in the song after the user's edits, plus any diagrams the page
  // supplied for chords that never appeared in the song text.
  function chordNames() {
    const text = [...curNotes, ...curBody].flatMap(b => b.lines || []).join('\n');
    const order = UGParse.chordsInOrder(text);
    for (const n of Object.keys(song.chords || {})) if (!order.includes(n) && !parsed.chordOrder.includes(n)) order.push(n);
    return order;
  }

  // The chords whose diagrams are printed: all of them except the ones you know.
  const shownChords = () => chordNames().filter(n => !known.has(n));

  function chordsHtml() {
    const names = shownChords();
    if (!names.length) return '';
    const items = names.map(n => {
      const v = ((song.chords || {})[n] || [])[0] || UGChordSvg.fallback(n);
      return `<div class="chord" data-chord="${esc(n).replace(/"/g, '&quot;')}" title="Click to hide (you know this one)"><div class="nm">${esc(n)}</div>${UGChordSvg.render(n, v, { fingers: opts.chordFingers })}</div>`;
    }).join('');
    return `<div class="blk-title">Chords</div><div class="chord-grid">${items}</div>`;
  }

  function strumHtml() {
    const list = song.strummings || [];
    if (!list.length) return '';
    const rows = list.map(p => `<div class="strum"><div class="lbl">${esc(p.part || 'Pattern')}${p.bpm ? `<span>${p.bpm} bpm${p.triplet ? ' · triplet' : ''}</span>` : ''}</div>${UGStrumSvg.render(p)}</div>`).join('');
    return `<div class="blk-title">Strumming</div><div class="strum-row">${rows}</div>`;
  }

  function blockEl(b) {
    switch (b.kind) {
      case 'gap': return el('div', b.user ? 'gap user' : 'gap');
      case 'removed': {
        // Takes no space; on screen it shows a small "restore" tag where the part was.
        const r = el('div', 'removed');
        r.dataset.ridx = b.idx;
        const btn = el('button', null, `${b.whole ? 'Section' : 'Part'} removed: <i>${esc(b.label)}</i> · <u>restore</u>`);
        btn.type = 'button';
        btn.title = 'Put this part back';
        r.appendChild(btn);
        return r;
      }
    }
    let n;
    if (b.kind === 'pre') n = el('pre', b.tab ? 'tab' : 'cl', b.lines.map(chordHtml).join('\n'));
    else if (b.kind === 'text') n = el('div', 'txt', b.lines.map(chordHtml).join('\n'));
    else if (b.kind === 'section') n = el('div', 'sec', esc(b.title));
    else n = el('div');
    // Tag the first piece of each song block so the preview can offer spacing controls on it.
    if (b.idx != null && b.cont) n.dataset.part = b.idx;
    if (b.edited) n.dataset.edited = '1';
    if (b.idx != null && !b.cont) {
      n.dataset.idx = b.idx;
      if (b.sec != null) n.dataset.sec = b.sec;
      if (edits[b.idx] && edits[b.idx].brk) n.dataset.brk = '1';
      if (b.kind === 'section' && b.free && opts.sectionBreaks) n.dataset.free = '1';
    }
    return n;
  }

  // ---------- measuring ----------
  // Returns a function giving a node's height (including its own margins) when laid out
  // at the given width. song=true measures inside the monospace song context.
  const measureBoxes = {};
  function measurer(widthMm, songCtx) {
    const k = songCtx ? 'song' : 'top';
    if (!measureBoxes[k]) {
      measureBoxes[k] = el('div', 'measure' + (songCtx ? ' song' : ''));
      document.body.appendChild(measureBoxes[k]);
    }
    const box = measureBoxes[k];
    box.style.width = widthMm + 'mm';
    return (node) => {
      box.appendChild(node);
      const cs = getComputedStyle(node);
      const h = node.getBoundingClientRect().height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom);
      box.removeChild(node);
      return h;
    };
  }

  function charWidthPerPt() {
    const s = el('span', null, 'M'.repeat(200));
    s.style.cssText = 'font-family:var(--mono);font-size:100pt;position:absolute;visibility:hidden;white-space:pre';
    document.body.appendChild(s);
    const w = s.getBoundingClientRect().width / 200 / 100; // px per char per pt
    s.remove();
    return w;
  }

  // ---------- layout ----------
  let currentFont = null;

  function layoutWith(cols, fontPt) {
    document.documentElement.style.setProperty('--song-size', fontPt + 'pt');
    const contentW = PAGE.w - 2 * PAGE.side;
    const colW = (contentW - (cols - 1) * PAGE.gap) / cols;
    const bodyH = (PAGE.h - PAGE.top - PAGE.bottom - (footerOn() ? PAGE.footer : 0)) * MM;

    // Top (full-width) items, all starting on page 1.
    const top = [];
    const head = el('header', 'song-head', headerHtml());
    top.push(head);
    if (opts.showChords && shownChords().length) top.push(el('section', 'chords', chordsHtml()));
    if (opts.showStrum && (song.strummings || []).length) top.push(el('section', 'strums', strumHtml()));
    if (opts.showNotes && curNotes.length) {
      const n = el('section', 'notes');
      n.dataset.notes = '1';
      if (edits.notes) n.dataset.edited = '1';
      const btn = el('button', 'notes-edit', '✎ Edit notes');
      btn.type = 'button';
      btn.dataset.notesAct = 'edit';
      n.appendChild(btn);
      curNotes.forEach(b => n.appendChild(blockEl(b)));
      top.push(n);
    } else if (!curNotes.length) {
      // No notes: an on-screen button (takes no space, not printed) to write some.
      const a = el('div', 'notes-add');
      a.innerHTML = `<button type="button" data-notes-act="edit">+ ${edits.notes && parsed.notes.length ? 'Notes removed · write new notes' : 'Add notes'}</button>`;
      top.push(a);
    }

    const mTop = measurer(contentW, false);
    const pages = [];
    let page = newPage();
    let remain = bodyH;
    for (const t of top) {
      const h = mTop(t);
      if (h > remain && page.top.length) { page = newPage(); remain = bodyH; }
      page.top.push(t); remain -= h;
    }

    // Song body as units (section header stays with what follows).
    const units = buildUnits(withEdits(curBody));
    const mCol = measurer(colW, true);
    let colIdx = 0;
    let colH = remain;            // height available for the columns on this page
    let colRemain = colH;
    const nextCol = () => {
      colIdx++;
      if (colIdx >= cols) { page = newPage(); colIdx = 0; colH = bodyH; }
      colRemain = colH;
    };
    if (colH < 30 * MM) { page = newPage(); colH = bodyH; colRemain = colH; }

    const place = (node, h) => { page.cols[colIdx].push(node); colRemain -= h; };
    const colEmpty = () => page.cols[colIdx].length === 0;

    // Automatic blank lines are dropped at the top of a column; ones the user added are kept.
    const skipAtTop = (b) => b.kind === 'gap' && !b.user && colEmpty();

    for (const unit of units) {
      if (unit[0].kind === 'break') { if (!colEmpty()) nextCol(); continue; }
      let blocks = unit.slice();
      const unitNode = () => { const d = el('div', 'grp'); blocks.forEach(b => d.appendChild(blockEl(b))); return d; };
      let node = unitNode();
      let h = mCol(node);
      if (h <= colRemain) { place(node, h); continue; }
      const kept = opts.sectionBreaks && !unit.some(b => b.free);
      if (h <= colH && !colEmpty()) {
        // Only flag the move when letting the section split would have used the space left
        // (its header plus first block fit there).
        let wouldFit = false;
        if (kept) {
          const first = fineUnits(blocks.filter(b => b.kind !== 'gap' || b.user))[0];
          if (first) {
            const d = el('div', 'grp'); first.forEach(b => d.appendChild(blockEl(b)));
            wouldFit = mCol(d) <= colRemain;
          }
        }
        nextCol();
        while (blocks.length && skipAtTop(blocks[0])) blocks.shift();
        node = unitNode(); h = mCol(node);
        if (wouldFit) node.dataset.moved = '1'; // shown on screen: moved to keep the section together
        if (h <= colRemain) { place(node, h); continue; }
      }
      // Too tall for the space left: place block by block.
      for (const b of blocks) {
        if (skipAtTop(b)) continue;
        let bn = blockEl(b), bh = mCol(bn);
        if (bh <= colRemain) { place(bn, bh); continue; }
        const splittable = (b.kind === 'pre' || b.kind === 'text') && b.lines.length > 1;
        // Move the whole block to the next column when it fits there and either sections are
        // kept together or it can't be split.
        const keepWhole = opts.sectionBreaks && !b.free && bh <= colH;
        if (!splittable || keepWhole) {
          const moved = !colEmpty();
          if (moved) nextCol();
          if (skipAtTop(b)) continue;
          bn = blockEl(b);
          if (moved && keepWhole && splittable) bn.dataset.moved = '1';
          place(bn, mCol(bn));
          continue;
        }
        // Split by lines, only at safe points (never inside a staff, never between a chord line
        // and its lyric).
        let lines = b.lines.slice(), first = true;
        while (lines.length) {
          let k = fitLines(b, lines, colRemain, mCol, false);
          if (k === 0) {
            if (!colEmpty()) { nextCol(); continue; }
            k = Math.max(1, fitLines(b, lines, colRemain, mCol, true)); // nothing safe fits even a whole column
          }
          const part = blockEl({ ...b, lines: lines.slice(0, k), cont: !first });
          place(part, mCol(part));
          first = false;
          lines = lines.slice(k);
          while (lines.length && !lines[0].trim()) lines.shift();
          if (lines.length) nextCol();
        }
      }
    }
    // Remove trailing empty page (can happen if the last action was nextCol()).
    while (pages.length > 1 && !pages[pages.length - 1].top.length && pages[pages.length - 1].cols.every(c => !c.length)) pages.pop();
    return { pages, cols, fontPt };

    function newPage() {
      const p = { top: [], cols: Array.from({ length: cols }, () => []) };
      pages.push(p);
      return p;
    }
  }

  // How many lines of `lines` fit into `avail` px, ending at a safe break point (0 if none).
  // force=true ignores break safety.
  function fitLines(b, lines, avail, measure, force) {
    let lo = 0, hi = lines.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const h = measure(blockEl({ ...b, lines: lines.slice(0, mid) }));
      if (h <= avail) lo = mid; else hi = mid - 1;
    }
    if (force || lo === 0 || lo === lines.length || b.kind !== 'pre') return lo;
    // Prefer a blank line in the lower half of what fits, else the last safe point.
    for (let k = lo; k >= Math.ceil(lo / 2); k--) if (!lines[k].trim() || !lines[k - 1].trim()) return k;
    for (let k = lo; k >= 1; k--) if (safeBreak(b, lines, k)) return k;
    return 0;
  }

  // May a pre block be cut between lines[k-1] and lines[k]?
  function safeBreak(b, lines, k) {
    const a = lines[k - 1], c = lines[k];
    if (!a.trim() || !c.trim()) return true;
    const sa = UGParse.isStaffLine(a), sc = UGParse.isStaffLine(c);
    if (sc) return false;               // inside a staff, or a label/chord line right above one
    if (sa) return true;                // just after a staff ends
    return !UGParse.isChordOnlyLine(a); // keep a chord line with the lyric under it
  }

  // Song body with the user's extra blank lines and column breaks put in. Every block also
  // records its section (index of its header) and whether the user let that section split.
  function withEdits(body) {
    const out = [];
    let sec = null, free = false;
    body.forEach((b) => {
      const i = b.idx;
      const e = useEdits && i != null ? edits[i] : null;
      if (b.kind === 'section') { sec = i; free = !!(e && e.split); }
      if (e && e.brk) out.push({ kind: 'break' });
      if (e && e.space) for (let n = 0; n < e.space; n++) out.push({ kind: 'gap', user: true, sec, free });
      out.push({ ...b, sec, free });
    });
    return out;
  }

  // The song body with the user's removals and text changes applied (always, so the automatic
  // font/column choices are made on the song as it will print). Blocks keep their original index.
  let curBody = [];
  function effectiveBody() {
    const out = [];
    let secHidden = false;
    parsed.body.forEach((b, i) => {
      const e = edits[i] || {};
      if (b.kind === 'section') secHidden = !!e.hide;
      else if (secHidden) return; // inside a removed section
      if (b.kind === 'gap') { out.push(b); return; }
      if (e.hide) {
        const label = b.kind === 'section' ? b.title : UGParse.stripChords((e.lines || b.lines)[0] || '').trim();
        out.push({ kind: 'removed', idx: i, whole: b.kind === 'section', label: label.length > 40 ? label.slice(0, 39) + '…' : label });
        return;
      }
      const nb = { ...b, idx: i };
      if (e.lines && nb.lines) {
        nb.lines = e.lines;
        nb.edited = true;
        // Typed-in chord lines need the aligned (non-wrapping) layout.
        if (nb.kind === 'text' && e.lines.some(UGParse.hasChord)) nb.kind = 'pre';
      }
      if (e.title != null && b.kind === 'section') { nb.title = e.title; nb.edited = true; }
      out.push(nb);
    });
    // A removed part can leave blank lines next to each other or at the start.
    let prev = 'gap';
    return out.filter((b) => {
      if (b.kind === 'removed') return true;
      const keep = b.kind !== 'gap' || prev !== 'gap';
      if (keep) prev = b.kind;
      return keep;
    });
  }

  function buildUnits(blocks) {
    if (!opts.sectionBreaks) return fineUnits(blocks);
    // Sections the user let split are laid out like with "Keep sections together" off.
    const units = [];
    for (const u of sectionUnits(blocks)) {
      if (u.some(b => b.free)) units.push(...fineUnits(u));
      else units.push(u);
    }
    return units;
  }

  function sectionUnits(blocks) {
    const units = [];
    {
      // One unit per section. A user break is its own unit; user blank lines just before a
      // section header move into that section's unit.
      let cur = [];
      for (const b of blocks) {
        if (b.kind === 'break') { if (cur.length) units.push(cur); units.push([b]); cur = []; continue; }
        if (b.kind === 'section' && cur.length) {
          let lead = [];
          while (cur.length && cur[cur.length - 1].kind === 'gap' && cur[cur.length - 1].user) lead.unshift(cur.pop());
          if (cur.length) units.push(cur);
          cur = lead;
        }
        cur.push(b);
      }
      if (cur.length) units.push(cur);
      return units;
    }
  }

  // Units of one block each, except a section header stays with the block after it.
  function fineUnits(blocks) {
    const units = [];
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.kind === 'section') {
        const u = [b];
        // keep header with the next block (skipping automatic blank lines only)
        let j = i + 1;
        while (j < blocks.length && blocks[j].kind === 'gap' && !blocks[j].user) j++;
        const next = blocks[j];
        if (next && next.kind !== 'section' && next.kind !== 'break' && next.kind !== 'gap') { u.push(next); i = j; }
        units.push(u);
      } else units.push([b]);
    }
    return units;
  }

  function autoFont(widthMm) {
    const chars = UGParse.measureWidth(curBody);
    if (!chars) return FONT.max;
    const pt = (widthMm * MM) / (chars * charPx);
    return Math.max(FONT.min, Math.min(FONT.max, Math.floor(pt * 4) / 4));
  }

  let charPx = 0.6;

  function render() {
    if (!song || editing) return; // re-rendered when the text editor closes
    document.documentElement.dataset.color = opts.color;
    document.documentElement.style.setProperty('--chord-w', CHORD_W[opts.chordSize] + 'mm');
    document.documentElement.style.setProperty('--notes-size', opts.notesSize + 'pt');
    const anchor = captureAnchor();
    const scrollY = window.scrollY;
    if (song.error) {
      sheet.className = 'sheet';
      sheet.innerHTML = `<section class="page"><div class="error"><h2>Nothing to print yet</h2><p>${esc(song.error)}</p></div></section>`;
      syncPanel();
      return;
    }

    curBody = effectiveBody();
    curNotes = effectiveNotes();
    const contentW = PAGE.w - 2 * PAGE.side;
    const halfW = (contentW - PAGE.gap) / 2;
    let result;
    // The automatic choices (columns, fitted size) are made on the song as written, so adding
    // your own spacing never flips the layout; the spacing is applied in the final pass below.
    useEdits = false;
    if (opts.fontMode === 'manual') {
      const f = opts.fontSize;
      if (opts.columns === 'auto') {
        const one = layoutWith(1, f);
        const two = UGParse.measureWidth(curBody) * charPx * f <= halfW * MM ? layoutWith(2, f) : null;
        result = two && two.pages.length < one.pages.length ? two : one;
      } else result = layoutWith(Number(opts.columns), f);
    } else {
      const f1 = autoFont(contentW);
      const f2 = autoFont(halfW);
      if (opts.columns === '1') result = layoutWith(1, f1);
      else if (opts.columns === '2') result = layoutWith(2, f2);
      else {
        const one = layoutWith(1, f1);
        result = one;
        if (f2 >= FONT.twoColMin && one.pages.length > 1) {
          const two = layoutWith(2, f2);
          if (two.pages.length < one.pages.length) result = two;
        }
      }
      // If a slightly smaller font saves a page, use it (e.g. one staff spilling onto a new page).
      for (const step of [0.5, 1]) {
        const f = result.fontPt - step;
        if (f < Math.max(FONT.min, 7)) break;
        const alt = layoutWith(result.cols, f);
        if (alt.pages.length < result.pages.length) { result = alt; break; }
      }
    }
    useEdits = true;
    if (Object.keys(edits).length) result = layoutWith(result.cols, result.fontPt);
    fitToScreen();
    currentFont = result.fontPt;
    document.documentElement.style.setProperty('--song-size', result.fontPt + 'pt');
    paint(result);
    restoreAnchor(anchor, scrollY);
    syncPanel();
    $('#pages').textContent = `${result.pages.length} page${result.pages.length > 1 ? 's' : ''} · ${result.cols === 2 ? 'two columns' : 'one column'} · song text ${fmtPt(result.fontPt)}`;
  }

  const footerOn = () => opts.footer && (opts.footTitle || opts.footLink || opts.footDate || opts.footPages);

  // Shrink the on-screen pages when the window is narrower than A4 (print is unaffected).
  function fitToScreen() {
    const stage = $('.stage');
    const avail = stage.clientWidth - 48;
    const pageW = PAGE.w * MM;
    sheet.style.zoom = avail < pageW ? String(Math.max(0.4, avail / pageW)) : '';
  }

  function paint({ pages, cols }) {
    const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    const bodyH = PAGE.h - PAGE.top - PAGE.bottom - (footerOn() ? PAGE.footer : 0);
    const frag = document.createDocumentFragment();
    pages.forEach((p, i) => {
      const pg = el('section', 'page');
      const body = el('div', 'page-body');
      body.style.height = bodyH + 'mm';
      p.top.forEach(n => body.appendChild(n));
      const colsEl = el('div', 'cols song cols-' + cols);
      p.cols.forEach(c => {
        const ce = el('div', 'col');
        c.forEach(n => ce.appendChild(n));
        colsEl.appendChild(ce);
      });
      body.appendChild(colsEl);
      pg.appendChild(body);
      if (footerOn()) {
        const f = el('footer', 'pfoot');
        const right = [opts.footDate ? esc(date) : '', opts.footPages ? `Page ${i + 1} of ${pages.length}` : ''].filter(Boolean).join(' · ');
        f.innerHTML = `<span>${opts.footTitle ? `${esc(song.artist)} – ${esc(song.song)}` : ''}</span>` +
          `<span class="url">${opts.footLink ? esc(song.url || '') : ''}</span><span>${right}</span>`;
        pg.appendChild(f);
      }
      frag.appendChild(pg);
    });
    sheet.replaceChildren(frag); // swap old pages for new in one step
  }

  // ---------- keeping the view steady across re-layouts ----------
  // An anchor is a song block (by index) and where its top was in the window. After the pages
  // are rebuilt, the window is scrolled so that block is back at the same spot.
  let pendingAnchor = null;
  function anchorAt(node) {
    return { idx: node.dataset.idx, top: node.getBoundingClientRect().top };
  }
  function captureAnchor() {
    if (pendingAnchor) { const a = pendingAnchor; pendingAnchor = null; return a; }
    // Otherwise: the first song block whose top is visible (or that straddles the top edge).
    for (const n of sheet.querySelectorAll('[data-idx]')) {
      const r = n.getBoundingClientRect();
      if (r.bottom > 0) return r.top > window.innerHeight ? null : anchorAt(n);
    }
    return null;
  }
  function restoreAnchor(a, fallbackY) {
    const n = a && sheet.querySelector(`[data-idx="${a.idx}"], [data-ridx="${a.idx}"]`);
    if (n) window.scrollBy(0, n.getBoundingClientRect().top - a.top);
    else window.scrollTo(0, fallbackY);
  }

  // ---------- boot ----------
  (async () => {
    wirePanel();
    wireEditBar();
    known = await loadKnown();
    song = await loadSong().catch(e => ({ error: 'Could not load the song: ' + e.message }));
    if (!song.error) {
      parsed = UGParse.parseSong(song.content);
      edits = await loadEdits();
      document.title = `${song.artist} - ${song.song}${song.type ? ' (' + song.type + ')' : ''}`;
    }
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    charPx = charWidthPerPt();
    render();
  })();
})();
