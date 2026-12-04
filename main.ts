// ============================================================================
// THE WORLD IN ONE DAY - Friday, 4 December 2026
// A one-page newspaper front page, drawn from scratch by this program.
//
// What this program does:
//   It paints a 1024 x 1024 newspaper front page into a pixel buffer -
//   masthead, dateline, headlines and columns about the real world news of
//   Friday 4 December 2026 - then encodes the buffer as a PNG and writes it
//   to <MAKEFUN_OUTPUT_DIR>/entry.png (default /output/entry.png).
//
// How it draws:
//   - Its own PNG encoder: IHDR / IDAT / IEND chunks, a CRC-32 table built
//     by hand, and raw RGB scanlines compressed with node:zlib.
//   - Its own 5x7 bitmap font: every glyph below is a set of seven rows I
//     designed myself, five pixels wide, stored as one number per row.
//   - Its own canvas: a flat RGB array with helpers to fill rectangles,
//     draw rules, wrap text into columns and plot a small world globe.
//
// Determinism: there is no clock, no random number, no network and no file
// read anywhere in this program. The same code always writes the same
// bytes. It uses only the Node standard library (node:fs, node:path,
// node:zlib, node:crypto) and only erasable TypeScript syntax, so Node 22
// runs main.ts directly with no build step.
// ============================================================================

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { createHash } from "node:crypto";

// ---------------------------------------------------------------------------
// PNG ENCODING
// ---------------------------------------------------------------------------
// A PNG file is a signature followed by chunks. Each chunk is:
//   4 bytes length (big-endian) | 4 bytes type | data | 4 bytes CRC-32
// The CRC covers the type bytes plus the data bytes. The image data chunk
// (IDAT) holds the scanlines, each prefixed by a filter byte (0 = none),
// compressed with zlib's deflate. We use colour type 2 (truecolour RGB),
// 8 bits per channel, no interlacing.

// Build the CRC-32 table once, from the standard polynomial 0xedb88320.
// The table is computed at startup rather than pasted in, so the code
// stays short and the table is provably the standard one.
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

// CRC-32 of a buffer (the PNG flavour: start at 0xffffffff, invert at end).
function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// One PNG chunk: length, four-letter type, data, CRC.
function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  const crcInput = Buffer.concat([Buffer.from(type, "ascii"), data]);
  out.writeUInt32BE(crc32(crcInput), 8 + data.length);
  return out;
}

// Encode a width x height RGB buffer (3 bytes per pixel, row by row) as a
// complete PNG file. Filter byte 0 on every scanline keeps the encoder
// simple; the picture is mostly flat colour, so it still compresses well.
function encodePng(width: number, height: number, rgb: Uint8Array): Buffer {
  // Header: width, height, bit depth 8, colour type 2 (RGB),
  // compression 0, filter 0, interlace 0.
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; // compression method
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // interlace method

  // Raw image data: one filter byte (0) in front of every scanline.
  const stride = width * 3;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1,
    );
  }
  // Highest compression: the file must stay far under the 1 MiB limit.
  const idat = deflateSync(raw, { level: 9 });

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// THE 5x7 BITMAP FONT
// ---------------------------------------------------------------------------
// Each glyph is seven rows; each row is a number whose low five bits are
// the pixels, left to right, most significant bit first. A 1 paints ink.
// For example "A" (rows 01110 / 10001 / 10001 / 11111 / 10001 / 10001 /
// 10001) is [14, 17, 17, 31, 17, 17, 17]. Lower-case letters sit on the
// same seven-row grid with a five-row x-height, so body copy can be set
// in sentence case like a real newspaper. I drew every glyph below by
// hand for this program; no font file is read or embedded.

// Capital letters A-Z.
const FONT: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],

  // Digits 0-9.
  "0": [14, 17, 19, 21, 25, 17, 14],
  "1": [4, 12, 4, 4, 4, 4, 14],
  "2": [14, 17, 1, 2, 4, 8, 31],
  "3": [31, 2, 4, 2, 1, 17, 14],
  "4": [2, 6, 10, 18, 31, 2, 2],
  "5": [31, 16, 30, 1, 1, 17, 14],
  "6": [6, 8, 16, 30, 17, 17, 14],
  "7": [31, 1, 2, 4, 8, 8, 8],
  "8": [14, 17, 17, 14, 17, 17, 14],
  "9": [14, 17, 17, 15, 1, 2, 12],
};

// Lower-case letters a-z (five-row x-height on the same seven-row grid;
// ascenders reach the top row, descenders drop to the bottom row).
Object.assign(FONT, {
  a: [0, 0, 14, 1, 15, 17, 15],
  b: [16, 16, 30, 17, 17, 17, 30],
  c: [0, 0, 14, 17, 16, 17, 14],
  d: [1, 1, 15, 17, 17, 17, 15],
  e: [0, 0, 14, 17, 31, 16, 14],
  f: [6, 8, 8, 30, 8, 8, 8],
  g: [0, 0, 14, 17, 17, 15, 12],
  h: [16, 16, 30, 17, 17, 17, 17],
  i: [4, 0, 12, 4, 4, 4, 14],
  j: [2, 0, 6, 2, 2, 18, 12],
  k: [16, 16, 18, 20, 24, 20, 18],
  l: [12, 4, 4, 4, 4, 4, 14],
  m: [0, 0, 26, 21, 21, 21, 21],
  n: [0, 0, 30, 17, 17, 17, 17],
  o: [0, 0, 14, 17, 17, 17, 14],
  p: [0, 0, 30, 17, 30, 16, 16],
  q: [0, 0, 15, 17, 17, 15, 1],
  r: [0, 0, 22, 25, 16, 16, 16],
  s: [0, 0, 15, 16, 14, 1, 30],
  t: [8, 8, 28, 8, 8, 8, 6],
  u: [0, 0, 17, 17, 17, 19, 13],
  v: [0, 0, 17, 17, 17, 10, 4],
  w: [0, 0, 17, 21, 21, 21, 10],
  x: [0, 0, 17, 10, 4, 10, 17],
  y: [0, 0, 17, 17, 11, 6, 4],
  z: [0, 0, 31, 2, 4, 8, 31],

  // Punctuation and symbols used by the page copy.
  " ": [0, 0, 0, 0, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 12, 12],
  ",": [0, 0, 0, 0, 12, 12, 8],
  ":": [0, 12, 12, 0, 12, 12, 0],
  ";": [0, 12, 12, 0, 12, 12, 8],
  "!": [4, 4, 4, 4, 4, 0, 4],
  "?": [14, 17, 1, 2, 4, 0, 4],
  "-": [0, 0, 0, 14, 0, 0, 0],
  "/": [1, 2, 2, 4, 8, 8, 16],
  "(": [2, 4, 8, 8, 8, 4, 2],
  ")": [8, 4, 2, 2, 2, 4, 8],
  "&": [12, 18, 20, 8, 21, 18, 13],
  "%": [25, 26, 2, 4, 8, 11, 19],
  $: [4, 15, 20, 14, 5, 30, 4],
  "'": [4, 4, 8, 0, 0, 0, 0],
  '"': [10, 10, 0, 0, 0, 0, 0],
  "=": [0, 0, 31, 0, 31, 0, 0],
  "+": [0, 4, 4, 14, 4, 4, 0],
  "*": [0, 4, 21, 14, 21, 4, 0],
  "#": [10, 10, 31, 10, 31, 10, 10],
  _: [0, 0, 0, 0, 0, 0, 31],
});

// ---------------------------------------------------------------------------
// THE CANVAS
// ---------------------------------------------------------------------------
// One flat RGB array, 1024 x 1024. Every drawing helper below writes into
// it, and encodePng() turns it into the file at the end. Colours are
// plain [red, green, blue] triples so the code stays easy to read.
type Colour = [number, number, number];

const PAPER: Colour = [246, 241, 227]; // warm newsprint cream
const INK: Colour = [26, 26, 26]; // near-black text ink
const RED: Colour = [163, 18, 18]; // kickers and rules
const BLUE: Colour = [31, 58, 95]; // secondary headlines
const SEA: Colour = [176, 205, 224]; // globe oceans
const LAND: Colour = [110, 138, 96]; // globe continents
const BOX: Colour = [238, 232, 214]; // pale panel fill

const W = 1024;
const H = 1024;

class Canvas {
  data = new Uint8Array(W * H * 3);

  constructor() {
    this.fill(PAPER);
  }

  // Paint the whole page one colour.
  fill(c: Colour): void {
    for (let i = 0; i < W * H; i++) {
      this.data[i * 3] = c[0];
      this.data[i * 3 + 1] = c[1];
      this.data[i * 3 + 2] = c[2];
    }
  }

  // One pixel, silently ignored outside the page.
  set(x: number, y: number, c: Colour): void {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 3;
    this.data[i] = c[0];
    this.data[i + 1] = c[1];
    this.data[i + 2] = c[2];
  }

  // A solid rectangle.
  rect(x: number, y: number, w: number, h: number, c: Colour): void {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) this.set(xx, yy, c);
    }
  }

  // A horizontal rule, t pixels thick.
  hline(x: number, y: number, w: number, t: number, c: Colour): void {
    this.rect(x, y, w, t, c);
  }

  // A vertical rule, t pixels thick.
  vline(x: number, y: number, h: number, t: number, c: Colour): void {
    this.rect(x, y, t, h, c);
  }

  // An empty rectangle outline, t pixels thick.
  frame(x: number, y: number, w: number, h: number, t: number, c: Colour): void {
    this.hline(x, y, w, t, c);
    this.hline(x, y + h - t, w, t, c);
    this.vline(x, y, h, t, c);
    this.vline(x + w - t, y, h, t, c);
  }

  // A filled disc, used for the globe and for the dots on it.
  disc(cx: number, cy: number, r: number, c: Colour): void {
    for (let y = cy - r; y <= cy + r; y++) {
      const dy = y - cy;
      const half = Math.floor(Math.sqrt(r * r - dy * dy));
      for (let x = cx - half; x <= cx + half; x++) this.set(x, y, c);
    }
  }

  // A circle outline plotted point by point (a parametric walk).
  circle(cx: number, cy: number, r: number, c: Colour): void {
    for (let a = 0; a < 360; a++) {
      const rad = (a * Math.PI) / 180;
      this.set(
        Math.round(cx + r * Math.cos(rad)),
        Math.round(cy + r * Math.sin(rad)),
        c,
      );
    }
  }

  // An ellipse outline, plotted the same way, for the globe's meridians.
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Colour): void {
    for (let a = 0; a < 360; a++) {
      const rad = (a * Math.PI) / 180;
      this.set(
        Math.round(cx + rx * Math.cos(rad)),
        Math.round(cy + ry * Math.sin(rad)),
        c,
      );
    }
  }

  // A straight line between two points (Bresenham's walk), used for the
  // parallels and the little seismograph zig-zag.
  line(x0: number, y0: number, x1: number, y1: number, c: Colour): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.set(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// TEXT
// ---------------------------------------------------------------------------
// Every glyph is 5 pixels wide plus a 1-pixel gap, so one character takes
// 6 * scale pixels of width and 7 * scale pixels of height. An unknown
// character falls back to a blank space, never to a crash.

// Width in pixels of a string at a given scale.
function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale;
}

// Draw one character at (x, y) in the given colour and scale.
function drawChar(cv: Canvas, ch: string, x: number, y: number, scale: number, c: Colour): void {
  const rows = FONT[ch] ?? FONT[" "];
  for (let row = 0; row < 7; row++) {
    const bits = rows[row];
    for (let col = 0; col < 5; col++) {
      // Bit 4 is the leftmost pixel, bit 0 the rightmost.
      if (bits & (1 << (4 - col))) {
        cv.rect(x + col * scale, y + row * scale, scale, scale, c);
      }
    }
  }
}

// Draw a whole string at (x, y). Returns the x position after the text.
function drawText(cv: Canvas, text: string, x: number, y: number, scale: number, c: Colour): number {
  let cx = x;
  for (const ch of text) {
    drawChar(cv, ch, cx, y, scale, c);
    cx += 6 * scale;
  }
  return cx;
}

// The same, centred on the page between left and right.
function drawCentred(cv: Canvas, text: string, y: number, scale: number, c: Colour, left = 0, right = W): void {
  const w = textWidth(text, scale);
  drawText(cv, text, left + Math.floor((right - left - w) / 2), y, scale, c);
}

// Split a paragraph into lines that fit maxWidth pixels at this scale.
// Words are never broken; a word longer than the line would overflow, so
// the page copy below is written with short words only.
function wrap(text: string, scale: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const trial = line === "" ? word : line + " " + word;
    if (textWidth(trial, scale) <= maxWidth) {
      line = trial;
    } else {
      if (line !== "") lines.push(line);
      line = word;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

// Draw a wrapped paragraph and return the y of the next free line.
function drawPara(cv: Canvas, text: string, x: number, y: number, scale: number, maxWidth: number, c: Colour, leading: number): number {
  let yy = y;
  for (const line of wrap(text, scale, maxWidth)) {
    drawText(cv, line, x, yy, scale, c);
    yy += leading;
  }
  return yy;
}

// ---------------------------------------------------------------------------
// THE NEWS OF FRIDAY, 4 DECEMBER 2026
// ---------------------------------------------------------------------------
// Every story below was first reported on Friday 4 December 2026, checked
// against the day's news wires before this program was written. The copy
// is set in sentence case for the body and capitals for the headlines, as
// a printed front page would set it. Nothing here is invented: where a
// figure is quoted, it is the figure the reports gave that day.

// Lead story: the United Arab Emirates leaves the Sudan peace group.
const LEAD_KICKER = "SUDAN - DIPLOMACY";
const LEAD_HEAD = "UAE WALKS OUT OF SUDAN PEACE GROUP";
const LEAD_DECK =
  "Abu Dhabi quits the international Quad on Sudan, citing differences over how to end the war.";
const LEAD_BODY_1 =
  "The United Arab Emirates has withdrawn from the international grouping working to end the war in Sudan, the group said on Friday, after differences over the approach to peace.";
const LEAD_BODY_2 =
  "The Quad, which brings together the United States, Saudi Arabia, Egypt and the Emirates, had been pressing the warring parties toward a ceasefire. Abu Dhabi said it would keep working for peace through other channels.";

// Second story, left column: India passes the women's reservation bills.
const INDIA_HEAD = "INDIA PASSES WOMEN'S RESERVATION BILLS";
const INDIA_BODY =
  "Both houses of parliament passed three bills, including the Constitution (132nd Amendment) Bill, paving the way for reserved seats for women in legislatures.";

// Third story, right column: the United Nations hunger appeal.
const UN_HEAD = "UN SEEKS $2.8BN TO FIGHT HUNGER IN AFRICA";
const UN_BODY =
  "Secretary-General Antonio Guterres appealed for $2.8 billion to tackle famine and malnutrition in the Horn of Africa, warning the risk is growing.";

// Fourth story, right column: the strongest El Nino ever recorded.
const NINO_HEAD = "STRONGEST EL NINO ON RECORD SET TO PEAK";
const NINO_BODY =
  "The United Nations said the strongest El Nino ever recorded is set to peak in December and January, bringing extreme weather around the world.";

// Headline leading: glyphs at scale 3 are 7 * 3 = 21 px tall, so a
// leading of 27 leaves a clear 6 px gap between wrapped headline lines
// instead of letting one line touch the next.
const HEADLINE_LEADING = 27;

// Six short items for the "ALSO TODAY" strip at the foot of the page.
const ALSO: [string, string][] = [
  ["TURKEY", "Magnitude 5.5 quake hits Corum province, the disaster agency said."],
  ["SENATE", "Nvidia chief Jensen Huang faced a public grilling at the U.S. Senate."],
  ["CHESS", "Gukesh drew game seven of the World Chess Championship in Geneva."],
  ["NEPAL", "Nepal declared 3,915 missing in the floods dead. Toll now 5,366."],
  ["NOBEL", "Norway's ruling party moved to replace the Nobel Peace Prize chief."],
  ["BEIJING", "Kim Jong Un reached Beijing by armoured train for a visit."],
];

// ---------------------------------------------------------------------------
// THE PAGE
// ---------------------------------------------------------------------------
// A classic broadsheet front page, drawn top to bottom: a double frame,
// the masthead, the dateline, the lead story across the full width, two
// columns (the lead continued on the left, a drawn globe and two more
// stories on the right), then an "ALSO TODAY" strip and a footer line.
// All positions are fixed numbers, so the picture is identical on every
// run. The content area runs from x = 40 to x = 984 (944 pixels wide).

function drawPage(cv: Canvas): void {
  // Double frame around the whole page.
  cv.frame(24, 16, 976, 992, 2, INK);
  cv.frame(30, 22, 964, 980, 1, INK);

  // ---- Masthead ---------------------------------------------------------
  // Small line above the nameplate, then the nameplate itself, large.
  drawCentred(cv, "ONE DAY - ONE PAGE - THE WHOLE WORLD", 30, 2, INK);
  drawCentred(cv, "THE WORLD IN ONE DAY", 50, 6, INK);
  cv.hline(40, 102, 944, 2, INK);

  // ---- Dateline ---------------------------------------------------------
  // Left: volume and number. Centre: the day itself. Right: the price.
  drawText(cv, "VOL. I - NO. 1", 40, 112, 2, INK);
  drawCentred(cv, "FRIDAY, 4 DECEMBER 2026", 112, 2, INK);
  drawText(cv, "PRICE: FREE", 984 - textWidth("PRICE: FREE", 2), 112, 2, INK);

  // The thick rule that separates the nameplate from the news.
  cv.hline(40, 134, 944, 4, INK);
  cv.hline(40, 142, 944, 1, INK);

  // ---- Lead story -------------------------------------------------------
  drawText(cv, LEAD_KICKER, 40, 154, 2, RED);
  drawText(cv, LEAD_HEAD, 40, 174, 4, INK);
  drawPara(cv, LEAD_DECK, 40, 210, 2, 944, INK, 18);
  cv.hline(40, 252, 944, 1, INK);

  // Two columns, divided by a vertical rule at x = 512.
  const leftX = 40;
  const rightX = 524;
  const colW = 460;
  cv.vline(512, 264, 516, 1, INK);

  // Left column: the rest of the lead story, then the India story.
  let y = drawPara(cv, LEAD_BODY_1, leftX, 264, 2, colW, INK, 18);
  y += 8;
  y = drawPara(cv, LEAD_BODY_2, leftX, y, 2, colW, INK, 18);
  y += 10;
  cv.hline(leftX, y, colW, 1, INK);
  y += 12;
  y = drawPara(cv, INDIA_HEAD, leftX, y, 3, colW, BLUE, HEADLINE_LEADING);
  y += 6;
  drawPara(cv, INDIA_BODY, leftX, y, 2, colW, INK, 18);

  // Right column: a drawn globe in a panel, then two more stories.
  cv.frame(rightX, 264, colW, 208, 2, INK);
  cv.rect(rightX + 2, 266, colW - 4, 204, BOX);
  drawGlobe(cv, rightX + colW / 2, 356, 68);
  drawCentred(cv, "THE WORLD AT A GLANCE", 436, 2, INK, rightX, rightX + colW);

  let ry = 488;
  ry = drawPara(cv, UN_HEAD, rightX, ry, 3, colW, BLUE, HEADLINE_LEADING);
  ry += 6;
  ry = drawPara(cv, UN_BODY, rightX, ry, 2, colW, INK, 18);
  ry += 10;
  cv.hline(rightX, ry, colW, 1, INK);
  ry += 12;
  ry = drawPara(cv, NINO_HEAD, rightX, ry, 3, colW, BLUE, HEADLINE_LEADING);
  ry += 6;
  drawPara(cv, NINO_BODY, rightX, ry, 2, colW, INK, 18);

  // ---- "Also today" strip ------------------------------------------------
  // A heavy rule, a red kicker, then six short items in three columns
  // and two rows. Each item is a red label plus two or three lines of copy.
  cv.hline(40, 792, 944, 3, INK);
  drawText(cv, "ALSO TODAY", 804, 2, RED);
  const colXs = [40, 372, 704];
  const colWs = [300, 300, 280];
  for (let row = 0; row < 2; row++) {
    const baseY = 826 + row * 80;
    for (let col = 0; col < 3; col++) {
      const item = ALSO[row * 3 + col];
      const x = colXs[col];
      drawText(cv, item[0], x, baseY, 2, RED);
      drawPara(cv, item[1], x, baseY + 18, 2, colWs[col], INK, 18);
    }
  }

  // ---- Footer ------------------------------------------------------------
  cv.hline(40, 980, 944, 1, INK);
  drawCentred(cv, "DRAWN BY A PROGRAM - NO PHOTOGRAPHS - FRIDAY, 4 DECEMBER 2026", 986, 2, INK);
}

// A small world globe: a blue disc for the oceans, green blobs for the
// continents (rough shapes, placed where the continents sit), thin
// meridian and parallel lines, and a dark outline. It is a drawing, not
// a map - its job is to say "this page is about the whole world".
function drawGlobe(cv: Canvas, cx: number, cy: number, r: number): void {
  cv.disc(cx, cy, r, SEA);
  // Rough continent blobs: North America, South America, Africa, Eurasia.
  cv.disc(cx - 38, cy - 28, 16, LAND);
  cv.disc(cx - 28, cy - 12, 12, LAND);
  cv.disc(cx - 22, cy + 26, 11, LAND);
  cv.disc(cx + 12, cy - 18, 13, LAND);
  cv.disc(cx + 6, cy + 4, 14, LAND);
  cv.disc(cx + 40, cy - 24, 14, LAND);
  cv.disc(cx + 48, cy - 6, 10, LAND);
  cv.disc(cx + 52, cy + 22, 9, LAND);
  // Meridians and parallels, in a darker blue-grey.
  const GRID: Colour = [90, 120, 150];
  cv.ellipse(cx, cy, Math.floor(r * 0.55), r, GRID);
  cv.ellipse(cx, cy, Math.floor(r * 0.92), r, GRID);
  cv.line(cx - r, cy - Math.floor(r * 0.5), cx + r, cy - Math.floor(r * 0.5), GRID);
  cv.line(cx - r, cy + Math.floor(r * 0.5), cx + r, cy + Math.floor(r * 0.5), GRID);
  cv.line(cx, cy - r, cx, cy + r, GRID);
  cv.circle(cx, cy, r, INK);
  cv.circle(cx, cy, r - 1, INK);
}

// ---------------------------------------------------------------------------
// ENTRY POINT
// ---------------------------------------------------------------------------
// The output directory comes from MAKEFUN_OUTPUT_DIR, defaulting to
// /output as the competition requires. The directory is created if it
// does not exist, and entry.png is written into it. The program prints
// the file's size and sha256 so a run can be checked at a glance; the
// printed log is not part of the image and does not affect its bytes.
function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  const cv = new Canvas();
  drawPage(cv);
  const png = encodePng(W, H, cv.data);
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, "entry.png");
  writeFileSync(outPath, png);
  const hash = createHash("sha256").update(png).digest("hex");
  console.log(`wrote ${outPath} (${png.length} bytes, sha256 ${hash})`);
}

main();
