# SteveReader tablet UI specification

SteveReader pairs a warm, cover-led library with a quiet, paper-like reader. Apple Books sets the bar for reading comfort and unobtrusive controls. Ivory paper, ink-black text, and one deep green accent give SteveReader its own identity.

## References

- [Bookish](https://www.pinterest.com/pin/961237114275175088/) — Give the library warmth and let the covers carry most of the color.
- [Reading Journal Spreads](https://www.pinterest.com/pin/1083467622893754981/) — Use a tidy grid with short labels beneath each cover.
- [Lith](https://www.pinterest.com/pin/855402522968994099/) — Give each screen one obvious action. In the library it is Continue reading.
- [Apple Books on iPad](https://support.apple.com/en-euro/guide/ipad/ipadc8494b6b/27/ipados/27) — Leave generous space around the text and group appearance settings together.

The Pinterest references are mostly phone concepts. SteveReader adapts them to tablets with a wider shelf and a limited reading line length.

## Wireframe

```text
 LIBRARY                           READER · CONTROLS VISIBLE
┌───────────────────────────┐     ┌───────────────────────────┐
│ Library     Search  Import│     │ Library           Aa   ☆  │
│                           │     │                           │
│ ┌─────┐  Book title       │     │       Chapter title       │
│ │cover│  Chapter 4 · 32%   │     │                           │
│ └─────┘  [Continue reading]│     │   One column of text.     │
│                           │     │   Space on both sides.    │
│ All books                 │     │                           │
│ [cover]  [cover]  [cover]  │     │                           │
│  Title    Title    Title  │     │ Chapters            32%   │
└───────────────────────────┘     └───────────────────────────┘
```

## Library

One header and one wide resume card. Put the cover on the left and the title, progress, and green Continue reading button on the right. Under All books, use three equal covers across on a typical portrait tablet. Use a 2:3 cover ratio, 16 logical units between covers, and 24 logical units around the screen. Add columns as the tablet gets wider, keeping covers around 140–180 logical units wide.

## Reader

Center one column with roughly 55–65 characters per line. Start with Source Serif 4 at 21/33 for book text and Inter at 16 for controls. Use #F8F5ED for paper, #242722 for text, and #315B48 for the accent. Keep one column in landscape by default and offer a two-page spread in Aa. On phones, use 16-unit side margins and let the column fill the available width.

## Controls and motion

- Tap the center to reveal or hide the top and bottom bars with a 160 ms fade. Keep the text in place.
- Give each control a minimum 48 × 48 logical-unit touch area.
- Open Aa in a small panel on tablets and a bottom sheet on phones. Show text size, spacing, and theme first.
- Long-press text to select it and reveal Highlight, Note, and Copy.
- Turn pages promptly on swipe. Save progress by passage so rotation, text resizing, and reopening preserve the reading position.

## First prototype check

On a tablet with one EPUB, open the library, resume in one tap, turn a page, enlarge the text, rotate, then close and reopen at the same passage.

