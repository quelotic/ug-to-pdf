// Draws a guitar chord box as SVG from a UG "applicature" variation.
// UG arrays are ordered high e -> low E; -1 = muted, 0 = open, frets are absolute.
const UGChordSvg = (() => {
  const NS = 'http://www.w3.org/2000/svg';

  function render(name, v, opts = {}) {
    const showFingers = opts.fingers !== false;
    const W = 66, H = 84;            // viewBox units
    const left = 14, right = 60, top = 20, fretH = 11, frets = 5;
    const strings = 6;
    const dx = (right - left) / (strings - 1);
    const sx = (col) => left + col * dx;             // col 0 = low E (left)
    const colOf = (idx) => strings - 1 - idx;         // UG idx 0 = high e

    let body = '';
    if (!v || !Array.isArray(v.frets)) {
      body += `<text x="${W / 2}" y="50" class="cd-na" text-anchor="middle">no diagram</text>`;
      return wrap(name, body, W, H);
    }

    const played = v.frets.filter(f => f > 0);
    const maxF = played.length ? Math.max(...played) : 0;
    const minF = played.length ? Math.min(...played) : 0;
    const base = maxF <= frets ? 1 : minF;           // first fret shown
    const fy = (f) => top + (f - base + 0.5) * fretH; // centre of fret cell

    // Grid
    for (let i = 0; i <= frets; i++) {
      const y = top + i * fretH;
      body += `<line x1="${left}" y1="${y}" x2="${right}" y2="${y}" class="cd-fret"/>`;
    }
    for (let c = 0; c < strings; c++) {
      body += `<line x1="${sx(c)}" y1="${top}" x2="${sx(c)}" y2="${top + frets * fretH}" class="cd-str"/>`;
    }
    if (base === 1) body += `<rect x="${left - 0.6}" y="${top - 2.6}" width="${right - left + 1.2}" height="3" class="cd-nut"/>`;
    else body += `<text x="${left - 4.5}" y="${top + fretH * 0.5 + 2.2}" text-anchor="end" class="cd-base">${base}fr</text>`;

    // Muted/open markers
    v.frets.forEach((f, idx) => {
      const x = sx(colOf(idx));
      if (f < 0) body += `<text x="${x}" y="${top - 5}" text-anchor="middle" class="cd-x">×</text>`;
      else if (f === 0) body += `<circle cx="${x}" cy="${top - 7.5}" r="2.4" class="cd-open"/>`;
    });

    // Barres
    const barreFrets = new Set();
    (v.listCapos || []).forEach(b => {
      if (!(b.fret > 0)) return;
      const c1 = colOf(b.lastString), c2 = colOf(b.startString);
      const x1 = Math.min(sx(c1), sx(c2)), x2 = Math.max(sx(c1), sx(c2));
      const y = fy(b.fret);
      body += `<rect x="${x1 - 3.6}" y="${y - 3.6}" width="${x2 - x1 + 7.2}" height="7.2" rx="3.6" class="cd-dot"/>`;
      barreFrets.add(b.fret + ':' + Math.min(b.startString, b.lastString) + ':' + Math.max(b.startString, b.lastString));
    });
    const underBarre = (idx, f) => [...barreFrets].some(k => {
      const [bf, s, e] = k.split(':').map(Number);
      return bf === f && idx >= s && idx <= e;
    });

    // Finger dots
    v.frets.forEach((f, idx) => {
      if (f <= 0) return;
      const x = sx(colOf(idx)), y = fy(f);
      const finger = v.fingers && v.fingers[idx] > 0 ? v.fingers[idx] : '';
      if (!underBarre(idx, f)) body += `<circle cx="${x}" cy="${y}" r="3.7" class="cd-dot"/>`;
      if (showFingers && finger && !underBarre(idx, f)) {
        body += `<text x="${x}" y="${y + 2.3}" text-anchor="middle" class="cd-fing">${finger}</text>`;
      }
    });
    return wrap(name, body, W, H);
  }

  function wrap(name, body, W, H) {
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return `<svg xmlns="${NS}" viewBox="0 0 ${W} ${H}" class="chord-svg" role="img" aria-label="${esc(name)} chord">` +
      `<g transform="translate(0,6)">${body}</g>` +
      `</svg>`;
  }

  // Common shapes for chords the song page didn't supply a diagram for (e.g. ones the user typed
  // in while editing). Written low E -> high e: frets ("x" = muted), then fingers.
  const LIB = {
    C: 'x32010 032010', C7: 'x32310 032410', Cmaj7: 'x32000 032000', Cadd9: 'x32033 021034',
    Cm: 'x35543 013421', Csus2: 'x30013 030014', Csus4: 'x33011 034011',
    'C#m': 'x46654 013421', Db: 'x46664 012341',
    D: 'xx0232 000132', Dm: 'xx0231 000231', D7: 'xx0212 000213', Dm7: 'xx0211 000211',
    Dmaj7: 'xx0222 000111', Dsus2: 'xx0230 000130', Dsus4: 'xx0233 000134', 'D/F#': '200232 100243',
    Eb: 'x68886 013331',
    E: '022100 023100', Em: '022000 023000', E7: '020100 020100', Em7: '022030 012030',
    Emaj7: '021100 031200', Esus4: '022200 023400', E5: '022xxx 012000',
    F: '133211 134211', Fm: '133111 134111', Fmaj7: 'xx3210 003210', F7: '131211 131211',
    'F#m': '244222 134111', 'F#': '244322 134211', 'F#m7': '242222 131111',
    G: '320003 210003', G7: '320001 320001', Gmaj7: '320002 320001', Gm: '355333 134111',
    'G/B': 'x20003 010003', Gsus4: '330013 230014', G6: '320000 210000',
    'G#m': '466444 134111', Ab: '466544 134211',
    A: 'x02220 001230', Am: 'x02210 002310', A7: 'x02020 002030', Am7: 'x02010 002010',
    Amaj7: 'x02120 002130', Asus2: 'x02200 001200', Asus4: 'x02230 001240', A5: 'x022xx 001200',
    Bb: 'x13331 012341', B: 'x24442 012341', Bm: 'x24432 013421', B7: 'x21202 021304',
    Bm7: 'x24232 013121'
  };
  function fallback(name) {
    const n = String(name || '').trim().replace(/min(?!or)/, 'm').replace(/M7$/, 'maj7');
    const def = LIB[n];
    if (!def) return null;
    const [f, g] = def.split(' ');
    const frets = [...f].map(c => (c === 'x' ? -1 : Number(c))).reverse();   // -> UG order, high e first
    const fingers = [...g].map(Number).reverse();
    // A first finger on several strings at the same fret is a barre.
    const listCapos = [];
    const ones = fingers.map((x, i) => (x === 1 ? i : -1)).filter(i => i >= 0);
    if (ones.length > 1 && ones.every(i => frets[i] === frets[ones[0]])) {
      listCapos.push({ fret: frets[ones[0]], startString: Math.min(...ones), lastString: Math.max(...ones) });
    }
    return { frets, fingers, listCapos };
  }

  return { render, fallback };
})();
