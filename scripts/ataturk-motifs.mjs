/**
 * Our own line drawings for the Atatürk cards that carry no photograph: the six
 * principles and the measures/calendar/time card. Drawn here from scratch, no
 * icon set or reference artwork is copied. Each is the inside of a 400×400 SVG,
 * stroked in white on nothing: the generator reads it as the watermark's mask.
 */
const line = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const circle = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
const path = (d) => `<path d="${d}"/>`;

/** A toothed wheel with a hub. */
function gear(cx, cy, r, teeth, turn = 0) {
  const points = [];
  for (let i = 0; i < teeth; i++) {
    const at = turn + (i * 2 * Math.PI) / teeth;
    const step = (2 * Math.PI) / teeth;
    for (const [part, radius] of [[0, r * 0.8], [0.18, r], [0.48, r], [0.66, r * 0.8]]) {
      points.push(`${(cx + radius * Math.cos(at + part * step)).toFixed(1)},${(cy + radius * Math.sin(at + part * step)).toFixed(1)}`);
    }
  }
  return `<polygon points="${points.join(" ")}"/>` + circle(cx, cy, r * 0.3);
}

/** A head and shoulders, seen from the front. */
const person = (x, y, s) => circle(x, y, 26 * s) + path(`M ${x - 48 * s} ${y + 96 * s} C ${x - 48 * s} ${y + 22 * s}, ${x + 48 * s} ${y + 22 * s}, ${x + 48 * s} ${y + 96 * s}`);

const columns = [80, 128, 176, 224, 272, 320];

export const MOTIFS = {
  // A building on six columns.
  cumhuriyetcilik: [
    path("M 40 132 L 200 44 L 360 132 Z"),
    circle(200, 100, 14),
    path("M 52 132 H 348 V 156 H 52 Z"),
    ...columns.map((x) => line(x - 11, 166, x - 11, 306) + line(x + 11, 166, x + 11, 306) + line(x - 17, 166, x + 17, 166) + line(x - 17, 306, x + 17, 306)),
    path("M 48 318 H 352 V 338 H 48 Z"),
    path("M 30 338 H 370 V 360 H 30 Z"),
  ],
  // A balance.
  laiklik: [
    circle(200, 58, 14),
    line(200, 72, 200, 338),
    path("M 64 104 C 130 88, 180 92, 200 92 C 220 92, 270 88, 336 104"),
    ...[64, 336].flatMap((x) => [line(x, 104, x - 44, 226), line(x, 104, x + 44, 226), line(x - 52, 226, x + 52, 226), path(`M ${x - 52} 226 C ${x - 40} 270, ${x + 40} 270, ${x + 52} 226`)]),
    path("M 150 338 H 250 L 268 362 H 132 Z"),
  ],
  // Many people together.
  halkcilik: [person(200, 96, 1.15), person(92, 138, 0.95), person(308, 138, 0.95), person(140, 262, 1.05), person(260, 262, 1.05)],
  // A head in profile with wheels turning in it.
  inkilapcilik: [
    path("M 128 366 C 130 320, 122 300, 100 276 C 66 240, 52 206, 56 166 C 64 86, 128 40, 204 40 C 288 40, 336 100, 332 170 L 362 232 C 366 240, 360 246, 350 246 L 330 246 L 328 286 C 326 308, 310 316, 290 314 L 250 310 L 250 366"),
    gear(166, 150, 58, 10),
    gear(248, 196, 38, 8, 0.25),
  ],
  // An open book.
  devletcilik: [
    path("M 200 104 C 160 72, 100 68, 40 86 V 308 C 100 290, 160 294, 200 326 C 240 294, 300 290, 360 308 V 86 C 300 68, 240 72, 200 104 Z"),
    line(200, 104, 200, 326),
    path("M 24 112 V 332 C 96 312, 164 318, 200 346 C 236 318, 304 312, 376 332 V 112"),
    ...[136, 174, 212, 250].flatMap((y) => [path(`M 68 ${y} C 104 ${y - 10}, 140 ${y - 6}, 174 ${y + 12}`), path(`M 332 ${y} C 296 ${y - 10}, 260 ${y - 6}, 226 ${y + 12}`)]),
  ],
  // People who share a language.
  milliyetcilik: [
    path("M 46 34 H 168 C 184 34, 192 44, 192 58 V 110 C 192 124, 184 134, 168 134 H 112 L 84 164 L 90 134 H 46 C 30 134, 22 124, 22 110 V 58 C 22 44, 30 34, 46 34 Z"),
    path("M 232 54 H 354 C 370 54, 378 64, 378 78 V 122 C 378 136, 370 146, 354 146 H 318 L 322 176 L 292 146 H 232 C 216 146, 208 136, 208 122 V 78 C 208 64, 216 54, 232 54 Z"),
    ...[66, 96].map((y) => line(52, y, 162, y)),
    ...[88, 114].map((y) => line(238, y, 348, y)),
    person(92, 224, 0.95), person(308, 224, 0.95), person(200, 244, 1.1),
  ],
  // A clock face, a tear-off calendar leaf and a rule.
  olcu: [
    circle(128, 136, 108), circle(128, 136, 96),
    ...Array.from({ length: 12 }, (_, i) => {
      const a = (i * Math.PI) / 6;
      const from = i % 3 === 0 ? 74 : 84;
      return line((128 + from * Math.cos(a)).toFixed(1), (136 + from * Math.sin(a)).toFixed(1), (128 + 92 * Math.cos(a)).toFixed(1), (136 + 92 * Math.sin(a)).toFixed(1));
    }),
    line(128, 136, 128, 72), line(128, 136, 172, 154), circle(128, 136, 6),
    path("M 252 82 H 376 V 258 H 252 Z"), line(252, 122, 376, 122), line(280, 66, 280, 96), line(348, 66, 348, 96),
    path("M 292 162 L 316 150 V 224"), line(296, 224, 336, 224), line(274, 242, 354, 242),
    path("M 20 296 H 380 V 344 H 20 Z"),
    ...Array.from({ length: 35 }, (_, i) => line(30 + i * 10, 296, 30 + i * 10, i % 5 === 0 ? 322 : 310)),
  ],
};
