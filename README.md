# UG to PDF

A Chrome extension that turns the Ultimate Guitar song you're looking at into a clean, printable A4 PDF.

Each PDF has:
- the song title, artist and type (chords or tab)
- key, capo, tuning and difficulty
- a chord diagram for every chord in the song (minus the ones you already know, if you hide them)
- the strumming patterns (when the page has them)
- the author's notes (you can switch these off)
- the song itself, with chords lined up over the lyrics and tab staves kept whole

## Install

1. Go to the [latest release](https://github.com/quelotic/ug-to-pdf/releases/latest), download **ug-to-pdf-v….zip** and unzip it.
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the unzipped `ug-to-pdf` folder.
5. Pin **UG to PDF** from the puzzle-piece menu so the button stays in the toolbar.

Keep the folder where it is: Chrome loads the extension from it. To update, download the new release, replace the folder, and click the reload icon on the extension's card in `chrome://extensions`.

## Use

1. Open a chords or tab page on Ultimate Guitar (the address starts with `tabs.ultimate-guitar.com/tab/`). Official and Pro tabs aren't supported.
2. Click the **UG to PDF** button. It's greyed out on any other page. A new tab opens with the pages on the right and the options on the left.
3. Change the options. The pages update straight away, and what you see is what will print.
4. Click **Print / Save as PDF**, choose **Save as PDF** as the destination, and save. The file name is filled in as `Artist - Song (Type)`.

### Options

Every song starts with the default options. The chords you hide are remembered for every song, and the edits you make to a song's layout and text are remembered for that song.

| Option | What it does |
|---|---|
| Song info | The line under the title. Key, capo and tuning are on by default; difficulty is off |
| Chord diagrams | A fingering box for every chord used, in small, medium or large, with or without finger numbers. Hide the chords you already know by clicking them under "Chords to show" or on the page; they stay hidden in every song |
| Strumming patterns | Up/down arrows with the 1 & 2 & counts and the bpm |
| Author's notes / legend | The comments before the song starts, with their own text size |
| Footer | On every page: song name, date and "Page X of Y" (on by default), and the link to the song (off by default) |
| Columns | **Auto** uses two columns when the lines are short enough and it saves pages. Or pick One or Two |
| Song text size | **Fit width** picks the largest size that keeps every line on one line. **Manual** lets you set it with the slider |
| Keep sections together | Moves a whole verse, chorus or tab block to the next column instead of splitting it (on by default) |
| Colour chords / Black & white | Chord names in colour, or all black |

### Fine-tuning the layout

Point at any line of the song in the preview and a small toolbar appears:

| Button | What it does |
|---|---|
| **+** / **−** | Add or remove a blank line above it |
| **⤓** | Start a new column or page there |
| **✂** | Let this one section split across columns (when "Keep sections together" is on) |
| **✎** | Edit the text (or double-click the line) |
| **🗑** | Remove that part. A small tag stays in the preview so you can put it back |

You can also double-click the author's notes to edit them. A dashed "section moved" line shows where a section was pushed to the next column; it isn't printed.

These changes are saved for each song. **Undo all my edits** in the options removes them.

## Privacy

The extension only reads the song page you click it on. It collects nothing and sends nothing anywhere; your options and edits stay in your browser.

## Disclaimer

This is an independent project. It is not affiliated with, endorsed by or connected to Ultimate Guitar. It only reformats the song page you already have open, for your own printing. Songs and tabs belong to their authors and rights holders.

## License

[GPL-3.0](LICENSE) © 2026 quelotic
