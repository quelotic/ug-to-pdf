# UG to PDF

A Chrome extension that turns the Ultimate Guitar song you're looking at into a clean, printable A4 PDF.

Each PDF contains:
- the song title, artist and type (chords or tab)
- key (when the page lists one), capo, tuning and difficulty
- a chord diagram for every chord in the song
- the strumming patterns (when the page has them)
- the author's notes (you can switch these off)
- the song itself, with chords lined up over the lyrics and tab staves kept whole

## Install (developer mode)

1. Get the code: `git clone https://github.com/quelotic/ug-to-pdf`, or on GitHub click **Code → Download ZIP** and unzip it.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the `ug-to-pdf` folder.
5. Pin **UG to PDF** from the puzzle-piece menu so the button stays in the toolbar.

## Use

1. Open any chords or tab page on `tabs.ultimate-guitar.com/tab/...`.
2. Click the **UG to PDF** button. (It's greyed out and does nothing on any other page.) A preview tab opens with the A4 pages on the right and the options on the left.
3. Change the options. The pages update straight away, and what you see is what will print.
4. Click **Print / Save as PDF**, choose **Save as PDF** as the destination, and save. The file name is filled in as `Artist - Song (Type)`.

### Options (remembered between songs)

| Option | What it does |
|---|---|
| Song info | The line under the title, with each item on its own switch: key, capo, tuning (on by default) and difficulty (off by default) |
| Chord diagrams | Fingering boxes for every chord used; size S/M/L; finger numbers on/off |
| Strumming patterns | Arrows with 1 & 2 & counts and the bpm |
| Author's notes / legend | The comments or legend before the song starts, with its own text size slider |
| Footer | On every page, each on its own switch: song name, date, "Page X of Y" (on by default) and the UG link (off by default) |
| Columns | **Auto** switches to two columns only when the lines are short enough and it saves pages; or force One or Two |
| Song text size | Only affects the song itself, not the notes. **Fit width** picks the largest size that keeps the widest line on one line (and drops a size if that saves a page); **Manual** uses the slider |
| Keep sections together | Moves a whole verse, chorus or tab block to the next column instead of splitting it (on by default). A tab staff is never split, whatever this is set to |
| Your own spacing | Point at any line of the song in the preview: **+** adds a blank line above it, **−** removes one, **⤓** starts a new column or page there, and **✂** (only while "Keep sections together" is on) lets that one section split across columns. A dashed "section moved" line in the preview shows where a section was pushed to the next column although part of it would have fitted; it isn't printed. Saved per song; **Clear my spacing** removes it. Auto columns and Fit width decide on the song as written, so your spacing never changes the column choice or the text size |
| Colour chords / Black & white | Chord names in colour, or all black for printing |

## How it works

- `background.js` reads the song data UG already sends with the page (`window.UGAPP.store.page.data`). It runs in the page's main world, so there is no scraping of the visible page and no extra network requests.
- `lib/parse.js` turns UG's `[ch]`, `[tab]` and `[Section]` markup into blocks.
- `lib/chord-svg.js` and `lib/strum-svg.js` draw the chord boxes and strum arrows as SVG, so they stay sharp in the PDF.
- `preview.js` measures every block and places it onto real 210 × 297 mm pages, so the on-screen pages match the printed ones.

Developer testing: `preview.html?src=path/to/song.json` loads a saved song JSON (the same shape `extract.js` returns) without the extension.

## Limits

- It only works on text chords/tab pages at `tabs.ultimate-guitar.com/tab/...`. It was tested on chords and tab pages, not on Official or Pro (interactive player) tabs.
- If UG changes how it stores the page data, update `extract.js`.

## Disclaimer

This is an independent project. It is not affiliated with, endorsed by or connected to Ultimate Guitar. It only reformats the song page you already have open, for your own printing. Songs and tabs belong to their authors and rights holders.

## License

[GPL-3.0](LICENSE) © 2026 quelotic
