// Turns UG's raw song markup into a list of blocks the preview can lay out.
//
// Block kinds:
//   { kind: 'section', title }                 "[Verse 1]" style header
//   { kind: 'pre', lines: [...], tab: bool }   aligned monospace block (tab staves, chord + lyric pairs)
//   { kind: 'text', lines: [...] }             prose/lyrics that may wrap
//   { kind: 'gap' }                            a blank line (runs collapsed)
// Lines inside 'pre' and 'text' still contain [ch]X[/ch] marks; render with chordHtml().
//
// parseSong() also returns `notes`: the blocks before the first section header / chord line /
// tab block (author comments, legends), so the preview can hide them.

const UGParse = (() => {
  const CH_RE = /\[ch\]([\s\S]*?)\[\/ch\]/g;
  const SECTION_RE = /^\s*\[([^\[\]\/]{1,40})\]\s*$/;
  const STAFF_RE = /[-–]{3,}|\|[-\d]/;

  const stripChords = (s) => s.replace(CH_RE, '$1');
  const hasChord = (s) => /\[ch\]/.test(s);
  const isChordOnlyLine = (s) => hasChord(s) && /^[\s()|.\-/x\d*]*$/i.test(s.replace(CH_RE, ''));
  const visLen = (s) => stripChords(s).replace(/\s+$/, '').length;

  function chordsInOrder(content) {
    const seen = new Set();
    const out = [];
    for (const m of content.matchAll(CH_RE)) {
      const name = m[1].trim();
      if (name && !seen.has(name)) { seen.add(name); out.push(name); }
    }
    return out;
  }

  function parseSong(content) {
    const raw = (content || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
    // Split into segments of in-tab / out-of-tab text.
    const segs = [];
    const TAB_RE = /\[tab\]([\s\S]*?)\[\/tab\]/g;
    let last = 0, m;
    while ((m = TAB_RE.exec(raw))) {
      if (m.index > last) segs.push({ tab: false, text: raw.slice(last, m.index) });
      segs.push({ tab: true, text: m[1] });
      last = TAB_RE.lastIndex;
    }
    if (last < raw.length) segs.push({ tab: false, text: raw.slice(last) });

    const blocks = [];
    const push = (b) => {
      const prev = blocks[blocks.length - 1];
      if (b.kind === 'gap' && (!prev || prev.kind === 'gap')) return;
      if (b.kind === 'text' && prev && prev.kind === 'text') { prev.lines.push(...b.lines); return; }
      blocks.push(b);
    };

    for (const seg of segs) {
      if (seg.tab) {
        const lines = seg.text.split('\n');
        while (lines.length && !lines[0].trim()) lines.shift();
        while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
        if (!lines.length) continue;
        const isStaff = lines.some(l => STAFF_RE.test(stripChords(l)));
        // A [tab] block made of several chord/lyric pairs separated by blanks: split on blanks
        // so the pieces can flow between pages and columns.
        let cur = [];
        const flush = () => { if (cur.length) push({ kind: 'pre', lines: cur, tab: isStaff }); cur = []; };
        for (const l of lines) {
          if (!l.trim()) { if (!isStaff) { flush(); push({ kind: 'gap' }); } else cur.push(''); }
          else cur.push(l.replace(/\s+$/, ''));
        }
        flush();
        continue;
      }
      const lines = seg.text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].replace(/\s+$/, '');
        if (!line.trim()) { push({ kind: 'gap' }); continue; }
        const sec = !hasChord(line) && line.match(SECTION_RE);
        if (sec) {
          // Every section heading gets the same space above it, even when the author left no
          // blank line (e.g. a "[Riff B]" cue right under a lyric line).
          push({ kind: 'gap' });
          push({ kind: 'section', title: sec[1].trim() });
          continue;
        }
        if (isChordOnlyLine(line)) {
          const next = lines[i + 1] !== undefined ? lines[i + 1].replace(/\s+$/, '') : '';
          const pairable = next.trim() && !hasChord(next) && !SECTION_RE.test(next);
          if (pairable) { push({ kind: 'pre', lines: [line, next], tab: false }); i++; }
          else push({ kind: 'pre', lines: [line], tab: false });
          continue;
        }
        if (STAFF_RE.test(line) && /^\s*[a-gA-G#b]?\s*\|?[-|\d]/.test(line)) {
          push({ kind: 'pre', lines: [line], tab: true });
          continue;
        }
        push({ kind: 'text', lines: [line] });
      }
    }
    while (blocks.length && blocks[blocks.length - 1].kind === 'gap') blocks.pop();
    while (blocks.length && blocks[0].kind === 'gap') blocks.shift();

    // Merge consecutive single-line chord-only pre blocks (e.g. "Am C D" rows of an intro).
    const merged = [];
    for (const b of blocks) {
      const prev = merged[merged.length - 1];
      if (b.kind === 'pre' && !b.tab && prev && prev.kind === 'pre' && !prev.tab &&
          b.lines.length === 1 && prev.lines.every(isChordOnlyLine) && isChordOnlyLine(b.lines[0])) {
        prev.lines.push(b.lines[0]);
      } else merged.push(b);
    }

    // Notes = the author's comments/legend before the song starts.
    // If there is a section header and nothing before it uses [ch] chords or tab staves,
    // everything before it is notes (this keeps e.g. a hand-written fingering chart with the
    // comments). Otherwise notes are just the leading text blocks.
    const firstSection = merged.findIndex(b => b.kind === 'section');
    const isMusic = (b) => b.kind === 'pre' && (b.tab || b.lines.some(hasChord));
    let noteEnd;
    if (firstSection > 0 && !merged.slice(0, firstSection).some(isMusic)) {
      noteEnd = firstSection;
    } else {
      noteEnd = merged.findIndex(b => b.kind === 'section' || b.kind === 'pre');
      if (noteEnd < 0) noteEnd = 0;
    }
    const notes = merged.slice(0, noteEnd);
    while (notes.length && notes[notes.length - 1].kind === 'gap') notes.pop();
    const body = merged.slice(noteEnd);
    while (body.length && body[0].kind === 'gap') body.shift();

    return { notes, body, chordOrder: chordsInOrder(raw) };
  }

  // Width (in characters) of aligned content, used to pick a font size.
  // Uses the 98th percentile so one stray long line doesn't shrink everything.
  function measureWidth(blocks) {
    const lens = [];
    for (const b of blocks) if (b.kind === 'pre') for (const l of b.lines) lens.push(visLen(l));
    if (!lens.length) return 0;
    lens.sort((a, b) => a - b);
    const p = lens[Math.min(lens.length - 1, Math.floor(lens.length * 0.98))];
    return Math.max(p, 1);
  }

  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function chordHtml(line) {
    let out = '', last = 0;
    for (const m of line.matchAll(CH_RE)) {
      out += esc(line.slice(last, m.index)) + '<b class="ch">' + esc(m[1]) + '</b>';
      last = m.index + m[0].length;
    }
    return out + esc(line.slice(last));
  }

  const isStaffLine = (s) => STAFF_RE.test(stripChords(s || ''));

  // Plain text typed by the user -> line with [ch] marks. A line counts as a chord line when
  // every word is a chord name or bar filler ("|", "%", "x2", "N.C."...) and at least one is a chord.
  const CHORD_NAME_RE = /^[A-G](?:#|b)?(?:maj|min|m|M|dim|aug|sus|add|\+|°|ø)?\d{0,2}(?:(?:maj|min|sus|add|dim|aug|no|b|#|\+|-)\d{1,2})*(?:\/[A-G](?:#|b)?)?$/;
  const FILLER_RE = /^(?:\|+:?|:?\|+|%|-+|\/+|\.+|\*+|x\d+|\(x?\d+x?\)|N\.?C\.?)$/i;
  const isChordName = (t) => CHORD_NAME_RE.test(t.replace(/^\(|\)$/g, ''));
  function markChords(line) {
    if (hasChord(line)) return line;
    const words = line.trim().split(/\s+/).filter(Boolean);
    if (!words.length || !words.some(isChordName) || !words.every(w => isChordName(w) || FILLER_RE.test(w))) return line;
    return line.replace(/\S+/g, (w) => {
      if (!isChordName(w)) return w;
      const m = w.match(/^(\(?)(.*?)(\)?)$/);
      return `${m[1]}[ch]${m[2]}[/ch]${m[3]}`;
    });
  }

  return { parseSong, measureWidth, chordHtml, esc, stripChords, hasChord, isStaffLine, isChordOnlyLine, chordsInOrder, markChords };
})();
