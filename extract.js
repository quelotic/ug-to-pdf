// Runs in the page's MAIN world (injected via chrome.scripting.executeScript).
// Must be fully self-contained: no references to anything outside this function.
// Returns plain JSON describing the song, or { error } if the page isn't a UG tab page.
function ugExtract() {
  try {
    let data = null;
    const app = window.UGAPP;
    if (app && app.store && app.store.page && app.store.page.data) {
      data = app.store.page.data;
    } else {
      // Older page layout kept the JSON in a data attribute.
      const el = document.querySelector('.js-store');
      if (el && el.dataset && el.dataset.content) {
        data = JSON.parse(el.dataset.content).store.page.data;
      }
    }
    if (!data || !data.tab || !data.tab_view || !data.tab_view.wiki_tab) {
      return { error: 'No song found on this page. Open a chords or tab page on ultimate-guitar.com.' };
    }
    const tab = data.tab;
    const tv = data.tab_view;
    const meta = (tv.meta && !Array.isArray(tv.meta)) ? tv.meta : {};

    // Keep only the first two fingering variations per chord to keep storage small.
    const chords = {};
    if (tv.applicature && typeof tv.applicature === 'object') {
      for (const [name, vars] of Object.entries(tv.applicature)) {
        if (Array.isArray(vars) && vars.length) {
          chords[name] = vars.slice(0, 2).map(v => ({
            frets: v.frets, fingers: v.fingers, listCapos: v.listCapos || [], fret: v.fret
          }));
        }
      }
    }

    const strummings = Array.isArray(tv.strummings) ? tv.strummings.map(s => ({
      part: s.part || '',
      bpm: s.bpm || null,
      denominator: s.denuminator || s.denominator || 8,
      triplet: !!s.is_triplet,
      measures: (s.measures || []).map(m => m.measure)
    })) : [];

    return {
      id: tab.id,
      song: tab.song_name || '',
      artist: tab.artist_name || '',
      type: tab.type || tab.type_name || '',
      version: tab.version || null,
      key: meta.tonality || tab.tonality_name || '',
      capo: meta.capo != null ? Number(meta.capo) || 0 : 0,
      tuning: meta.tuning ? { name: meta.tuning.name || '', value: meta.tuning.value || '' } : null,
      difficulty: tv.ug_difficulty || meta.difficulty || tab.difficulty || '',
      author: (tv.wiki_tab && tv.wiki_tab.username) || tab.username || '',
      url: tab.tab_url || location.href,
      content: tv.wiki_tab.content || '',
      chords,
      strummings
    };
  } catch (e) {
    return { error: 'Could not read the song: ' + (e && e.message ? e.message : e) };
  }
}
