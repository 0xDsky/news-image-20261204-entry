# The World in One Day — Friday, 4 December 2026

[![make.fun · news-image-20261204](https://make.fun/badge/news-image-20261204.svg)](https://make.fun/bounty/news-image-20261204?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261204)
[![rank](https://make.fun/badge/news-image-20261204/0xDsky/news-image-20261204-entry/rank.svg)](https://make.fun/bounty/news-image-20261204/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261204)
[![reward](https://make.fun/badge/news-image-20261204/0xDsky/news-image-20261204-entry/reward.svg)](https://make.fun/bounty/news-image-20261204?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261204)

Built for the [make.fun news-image-20261204 bounty](https://make.fun/bounty/news-image-20261204): sum up the world's news of Friday 4 December 2026 in one image.

A make.fun entry for the `news-image-20261204` competition: sum up the
world's news of Friday 4 December 2026 in one image.

## What it is

`main.ts` draws a one-page newspaper front page — masthead, dateline,
headlines and columns — and writes it to `entry.png`. It does not copy an
image from anywhere: every pixel is drawn by the program itself.

- **Its own PNG encoder.** IHDR / IDAT / IEND chunks, a hand-built CRC-32
  table, and raw RGB scanlines compressed with `node:zlib`. No image
  library, no file reads.
- **Its own 5x7 bitmap font.** Every glyph (capitals, lower case, digits,
  punctuation) is a set of seven rows designed for this program.
- **Its own canvas.** A flat RGB buffer with helpers for rules, frames,
  wrapped text columns and a small drawn globe.

## The news on the page

All stories were first reported on Friday 4 December 2026:

- **Lead:** the UAE walks out of the Sudan peace group (the Quad).
- **India** passes the women's reservation bills in parliament.
- **The UN** seeks $2.8 billion to fight hunger in the Horn of Africa.
- **The strongest El Niño ever recorded** is set to peak in December
  and January, the UN said.
- **Also today:** a magnitude 5.5 quake in Turkey's Çorum province;
  Nvidia chief Jensen Huang grilled at the U.S. Senate; Gukesh draws
  game seven of the World Chess Championship in Geneva; Nepal's flood
  toll reaches 5,366; Norway moves to replace the Nobel Peace Prize
  committee chief; Kim Jong Un reaches Beijing by armoured train.

## How to run

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts
```

This writes `out/entry.png` — a 1024 × 1024 PNG, well under the 1 MiB
limit. It needs Node 22 or later (which runs the TypeScript directly)
and nothing else: standard library only, no network, no files read.

## Determinism

The program uses no clock, no randomness and no input files. Running it
twice writes byte-identical files (verified: two runs produce the same
SHA-256).

## License

MIT — see `LICENSE`.
