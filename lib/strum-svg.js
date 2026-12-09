// Draws a UG strumming pattern as a row of arrows with beat counts.
// Measure codes (checked against UG's own rendering): 1 = down, 101 = up, 202 = rest.
// Other codes are mapped by hundreds (0-99 down, 100-199 up, 200+ rest) and flagged with a dot.
const UGStrumSvg = (() => {
  function kind(code) {
    if (code === 1) return { dir: 'down' };
    if (code === 101) return { dir: 'up' };
    if (code === 202 || code == null) return { dir: 'rest' };
    if (code < 100) return { dir: 'down', odd: true };
    if (code < 200) return { dir: 'up', odd: true };
    return { dir: 'rest' };
  }

  function label(i, denominator, triplet) {
    if (triplet) return i % 3 === 0 ? String(Math.floor(i / 3) + 1) : ['', 't', 'l'][i % 3];
    if (denominator >= 16) return [String(Math.floor(i / 4) + 1), 'e', '&', 'a'][i % 4];
    if (denominator <= 4) return String(i + 1);
    return i % 2 === 0 ? String(i / 2 + 1) : '&';
  }

  function render(pattern) {
    const n = pattern.measures.length;
    const step = 14, h = 40;
    const w = Math.max(n * step, step);
    const beatSize = pattern.triplet ? 3 : (pattern.denominator >= 16 ? 4 : (pattern.denominator <= 4 ? 1 : 2));
    let s = '';
    pattern.measures.forEach((code, i) => {
      const x = i * step + step / 2;
      const k = kind(code);
      if (k.dir === 'down') {
        s += `<line x1="${x}" y1="3" x2="${x}" y2="21" class="st-arrow"/><path d="M${x - 3.2} 16.5 L${x} 22 L${x + 3.2} 16.5" class="st-head"/>`;
      } else if (k.dir === 'up') {
        s += `<line x1="${x}" y1="4" x2="${x}" y2="22" class="st-arrow"/><path d="M${x - 3.2} 8.5 L${x} 3 L${x + 3.2} 8.5" class="st-head"/>`;
      }
      if (k.odd) s += `<circle cx="${x + 4}" cy="12" r="1.2" class="st-odd"/>`;
      s += `<text x="${x}" y="33" text-anchor="middle" class="st-count">${label(i, pattern.denominator, pattern.triplet)}</text>`;
      if (i % beatSize === 0) {
        const x2 = Math.min(i + beatSize, n) * step - 2;
        s += `<path d="M${i * step + 2} 36 V38 H${x2} V36" class="st-beam"/>`;
      }
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="strum-svg">${s}</svg>`;
  }

  return { render };
})();
