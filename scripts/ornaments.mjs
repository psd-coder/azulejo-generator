// Draws the tiled borders, the corner motifs and the centre figures into source/ornaments/.
// Run it with `node scripts/ornaments.mjs` after a change, and it writes every file again. Each
// ornament is one block below, built from the shape helpers. AGENTS.md lists the rules that the
// drawings follow.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../source/ornaments/", import.meta.url));

// The preview colours of the paint classes. The app ignores them and paints each class in the
// palette colours.
const COLORS = {
  blue: "#3a66be",
  light: "#86aaed",
  dark: "#0c3589",
  yellow: "#f4b50b",
  navy: "#232f39",
};
const CLASSES = Object.keys(COLORS);

const n = (value) => +value.toFixed(2);

// Writes one ornament. `layers` holds the shapes of each paint class.
function svg(name, w, h, layers) {
  const groups = CLASSES.filter((cls) => layers[cls]?.length).map(
    (cls) => `<g class="${cls}" fill="${COLORS[cls]}">\n${layers[cls].join("\n")}\n</g>`,
  );
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`;
  writeFileSync(`${OUT}${name}.svg`, `${head}\n${groups.join("\n")}\n</svg>\n`);
}

// The layers of several parts, joined class by class.
function merge(...parts) {
  const out = Object.fromEntries(CLASSES.map((cls) => [cls, []]));
  for (const part of parts) {
    for (const [cls, shapes] of Object.entries(part)) out[cls].push(...shapes);
  }
  return out;
}

const rect = (x, y, w, h, extra = "") =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${extra}/>`;
const circle = (cx, cy, r, extra = "") =>
  `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"${extra}/>`;
function ellipse(cx, cy, rx, ry, rot = 0, extra = "") {
  const turn = rot ? ` transform="rotate(${n(rot)} ${n(cx)} ${n(cy)})"` : "";
  return `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}"${turn}${extra}/>`;
}
const path = (d, extra = "") => `<path d="${d}"${extra}/>`;
const stroke = (cls, width, cap = "round") =>
  ` fill="none" stroke="${COLORS[cls]}" stroke-width="${width}" stroke-linecap="${cap}" stroke-linejoin="${cap === "round" ? "round" : "miter"}"`;
const moved = (transform) => ` transform="${transform}"`;
// Places a shape by `transform`, before its own transform when it has one.
const at = (transform, shape) =>
  shape.includes(' transform="')
    ? shape.replace(' transform="', ` transform="${transform} `)
    : shape.replace(/\/>$/, `${moved(transform)}/>`);
const line = (points) => points.map(([x, y], i) => `${i ? "L" : "M"} ${n(x)} ${n(y)}`).join(" ");
// A closed polygon.
const polygon = (points) => `${line(points)} Z`;
// A star with `count` points between the radii `outer` and `inner`, first point up.
function starPoints(cx, cy, count, outer, inner, turn = 0) {
  return Array.from({ length: count * 2 }, (_, i) => {
    const r = i % 2 ? inner : outer;
    const a = ((turn + (i * 180) / count) * Math.PI) / 180;
    return [cx + Math.sin(a) * r, cy - Math.cos(a) * r];
  });
}

// Rule lines along an edge tile, each [offset from the outer edge, thickness].
const edgeRules = (w, rules) => rules.map(([o, t]) => rect(0, o, w, t));
// The outer rule line as an L in a corner tile of size c. The inner rule ends at the corner tile.
const cornerRule = (c, [o, t]) => [rect(o, o, c - o, t), rect(o, o, t, c - o)];
// A lozenge with the half width hw and the half height hh.
const lozenge = (cx, cy, hw, hh) => [
  [cx, cy - hh],
  [cx + hw, cy],
  [cx, cy + hh],
  [cx - hw, cy],
];
// Fills a path even-odd, so the shapes inside its outline stay bare glaze.
const holes = ' fill-rule="evenodd"';

// A fleur-de-lis pointing up with its foot at the origin, s tall.
function lilyPath(s) {
  const p = (x, y) => `${n(x * s)} ${n(y * s)}`;
  let d = `M ${p(0, -1)} C ${p(0.2, -0.75)} ${p(0.16, -0.42)} ${p(0.07, -0.3)} L ${p(-0.07, -0.3)} C ${p(-0.16, -0.42)} ${p(-0.2, -0.75)} ${p(0, -1)} Z`;
  for (const k of [1, -1]) {
    d += ` M ${p(0.07 * k, -0.32)} C ${p(0.25 * k, -0.55)} ${p(0.5 * k, -0.62)} ${p(0.48 * k, -0.42)} C ${p(0.46 * k, -0.3)} ${p(0.36 * k, -0.3)} ${p(0.34 * k, -0.38)} C ${p(0.3 * k, -0.3)} ${p(0.18 * k, -0.24)} ${p(0.07 * k, -0.24)} Z`;
  }
  return `${d} M ${p(-0.06, -0.16)} L ${p(0, 0)} L ${p(0.06, -0.16)} Z`;
}
function lily(transform, s) {
  const m = moved(transform);
  return {
    blue: [path(lilyPath(s), m)],
    light: [ellipse(0, -0.64 * s, 0.05 * s, 0.17 * s, 0, m)],
    dark: [path(`M 0 ${n(-0.3 * s)} L 0 ${n(-0.9 * s)}`, `${stroke("dark", n(0.022 * s))}${m}`)],
    yellow: [rect(-0.2 * s, -0.27 * s, 0.4 * s, 0.1 * s, m)],
    navy: [path(lilyPath(s), `${stroke("navy", n(0.018 * s))}${m}`)],
  };
}

// An eight-petal rosette.
function rosette(cx, cy, r) {
  const blue = [];
  const light = [];
  const navy = [];
  for (let k = 0; k < 8; k++) {
    const a = k * 45;
    const rad = (a * Math.PI) / 180;
    const x = cx + Math.sin(rad) * r * 0.55;
    const y = cy - Math.cos(rad) * r * 0.55;
    blue.push(ellipse(x, y, r * 0.17, r * 0.42, a));
    navy.push(ellipse(x, y, r * 0.17, r * 0.42, a, stroke("navy", n(r * 0.035))));
    if (k % 2) light.push(ellipse(x, y, r * 0.08, r * 0.26, a));
  }
  return { blue, light, navy, yellow: [circle(cx, cy, r * 0.24)] };
}

// Four petals around a point.
function flower(cx, cy, r) {
  const blue = [];
  for (const [dx, dy, rot] of [
    [0, -1, 0],
    [1, 0, 90],
    [0, 1, 0],
    [-1, 0, 90],
  ]) {
    blue.push(ellipse(cx + dx * r, cy + dy * r, r * 0.48, r * 0.88, rot));
  }
  return { blue, dark: [circle(cx, cy, r * 0.24)] };
}

// Clips the segment p-q to the rectangle [x, y, w, h] (Liang-Barsky).
function clip([x0, y0], [x1, y1], [rx, ry, rw, rh]) {
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dy = y1 - y0;
  for (const [p, q] of [
    [-dx, x0 - rx],
    [dx, rx + rw - x0],
    [-dy, y0 - ry],
    [dy, ry + rh - y0],
  ]) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
  }
  return t0 < t1
    ? [
        [x0 + t0 * dx, y0 + t0 * dy],
        [x0 + t1 * dx, y0 + t1 * dy],
      ]
    : null;
}

// An acanthus leaf: three lobes fanning up from (x, y), a curl at their foot and a berry at the
// tip, s tall. `flip` -1 turns it down.
function acanthus(x, y, s, flip) {
  const t = `translate(${n(x)} ${n(y)}) scale(1 ${flip})`;
  const blue = [];
  const light = [];
  const navy = [];
  for (const a of [-42, 0, 42]) {
    const rad = (a * Math.PI) / 180;
    const cx = Math.sin(rad) * 0.42 * s;
    const cy = -Math.cos(rad) * 0.42 * s;
    blue.push(at(t, ellipse(cx, cy, 0.15 * s, 0.4 * s, a)));
    light.push(at(t, ellipse(cx, cy, 0.06 * s, 0.26 * s, a)));
    navy.push(at(t, ellipse(cx, cy, 0.15 * s, 0.4 * s, a, stroke("navy", n(0.025 * s)))));
  }
  return {
    blue: [...blue, at(t, circle(0, -0.08 * s, 0.17 * s))],
    light,
    dark: [at(t, circle(0, -0.08 * s, 0.08 * s))],
    yellow: [at(t, circle(0, -0.9 * s, 0.07 * s))],
    navy,
  };
}

// A strand of points along y = mid + amp * sin(2 pi x / period) from x0 to x1.
function wave(x0, x1, mid, amp, period, phase = 0) {
  const points = [];
  for (let x = x0; x <= x1 + 0.01; x += 10) {
    points.push([x, mid + amp * Math.sin((2 * Math.PI * x) / period + phase)]);
  }
  return points;
}

// A pointed lens made of two arcs, `length` long and `width` wide, turned `rot` degrees
// clockwise from upright.
function lensPath(cx, cy, length, width, rot = 0) {
  const a = (rot * Math.PI) / 180;
  const [dx, dy] = [(Math.sin(a) * length) / 2, (-Math.cos(a) * length) / 2];
  const r = n((length * length) / 4 / width + width / 4);
  const tip = `${n(cx + dx)} ${n(cy + dy)}`;
  return `M ${tip} A ${r} ${r} 0 0 1 ${n(cx - dx)} ${n(cy - dy)} A ${r} ${r} 0 0 1 ${tip} Z`;
}
// A circle as a path, for a hole in an even-odd path.
const circlePath = (cx, cy, r) =>
  `M ${n(cx - r)} ${n(cy)} A ${n(r)} ${n(r)} 0 1 0 ${n(cx + r)} ${n(cy)} A ${n(r)} ${n(r)} 0 1 0 ${n(cx - r)} ${n(cy)} Z`;

// Turns of a shape around the middle of a 1000 x 1000 corner motif.
const C = 500;
const turns = (offset, count, draw) =>
  Array.from({ length: count }, (_, k) =>
    draw(`translate(${C} ${C}) rotate(${offset + (k * 360) / count})`),
  );

// ---------- Tiled borders. The edge tile is 1000 wide, as high as the border width allows.

// Fleur-de-lis band: a lily on each edge tile and a rosette on the corner.
{
  const H = 500;
  const rules = [
    [28, 22],
    [450, 22],
  ];
  svg(
    "border-lilies-edge",
    1000,
    H,
    merge({ blue: edgeRules(1000, rules) }, lily("translate(500 428)", 330)),
  );
  svg(
    "border-lilies-corner",
    H,
    H,
    merge({ blue: cornerRule(H, rules[0]) }, rosette(250, 250, 140)),
  );
}

// Wan-Li panels: a latticed compartment between two small flowers on each edge tile, and a
// latticed diamond on the corner.
{
  const H = 550;
  const rules = [
    [22, 20],
    [508, 20],
  ];
  const box = [170, 110, 660, 330];
  const lattice = [];
  for (let d = -600; d <= 1400; d += 70) {
    for (const [p, q] of [
      [
        [d, 0],
        [d + 550, 550],
      ],
      [
        [d + 550, 0],
        [d, 550],
      ],
    ]) {
      const seg = clip(p, q, box);
      if (seg) lattice.push(path(line(seg), stroke("dark", 7)));
    }
  }
  svg(
    "border-wanli-edge",
    1000,
    H,
    merge(
      { blue: [...edgeRules(1000, rules), rect(...box)], light: [rect(188, 128, 624, 294)] },
      { dark: [rect(...box, stroke("dark", 14)), ...lattice, circle(500, 275, 30)] },
      flower(85, 275, 40),
      flower(915, 275, 40),
    ),
  );
  const c = 275;
  const r = 170;
  const diamond = (s) => `M ${c} ${c - s} L ${c + s} ${c} L ${c} ${c + s} L ${c - s} ${c} Z`;
  svg(
    "border-wanli-corner",
    H,
    H,
    merge(
      { blue: [...cornerRule(H, rules[0]), path(diamond(r))], light: [path(diamond(r - 26))] },
      {
        dark: [
          path(diamond(r), stroke("dark", 14)),
          path(
            `M ${c - r + 30} ${c} L ${c + r - 30} ${c} M ${c} ${c - r + 30} L ${c} ${c + r - 30}`,
            stroke("dark", 8),
          ),
          rect(c - 60, c - 60, 120, 120, stroke("dark", 8)),
          circle(c, c, 26),
        ],
      },
    ),
  );
}

// Checker band: two rows of squares that alternate along the strip.
{
  const q = 125;
  const blue = [];
  for (let col = 0; col < 8; col++) blue.push(rect(col * q, (col % 2) * q, q, q));
  svg("border-checker-edge", 1000, 2 * q, { blue });
  svg("border-checker-corner", 2 * q, 2 * q, { blue: [rect(0, 0, q, q), rect(q, q, q, q)] });
}

// Acanthus scroll: a wave stem with a leaf curling up from it and one curling down, and a
// large rosette on the corner.
{
  const H = 800;
  const rules = [
    [26, 20],
    [754, 20],
  ];
  svg(
    "border-acanthus-edge",
    1000,
    H,
    merge(
      {
        blue: [
          ...edgeRules(1000, rules),
          path("M 0 400 C 300 150 700 650 1000 400", stroke("blue", 26)),
        ],
      },
      acanthus(270, 330, 230, 1),
      acanthus(730, 470, 230, -1),
      { yellow: [circle(500, 400, 22), circle(0, 400, 16), circle(1000, 400, 16)] },
    ),
  );
  svg(
    "border-acanthus-corner",
    H,
    H,
    merge({ blue: cornerRule(H, rules[0]) }, rosette(410, 410, 250), {
      navy: [circle(410, 410, 300, stroke("navy", 8))],
    }),
  );
}

// Altar-cloth fringe: a yellow band with blue diamonds, and tassels hanging from scallops
// towards the panel.
{
  const H = 600;
  const band = 210;
  const bandRules = [
    [18, 16],
    [186, 16],
  ];
  const tassels = { yellow: [], navy: [] };
  for (let k = 0; k < 8; k++) {
    const x = 62.5 + 125 * k;
    tassels.yellow.push(
      path(`M ${x} ${band} L ${x} 300`, stroke("yellow", 12)),
      circle(x, 305, 20),
      ellipse(x, 415, 36, 92),
    );
    tassels.navy.push(
      ellipse(x, 415, 36, 92, 0, stroke("navy", 6)),
      path(`M ${x - 14} 360 L ${x - 14} 480 M ${x + 14} 360 L ${x + 14} 480`, stroke("navy", 4)),
      path(`M ${x - 62.5} ${band} A 62.5 55 0 0 0 ${x + 62.5} ${band}`, stroke("navy", 6)),
    );
  }
  const diamonds = [125, 375, 625, 875].map((x) =>
    path(
      polygon([
        [x, 60],
        [x + 40, 102],
        [x, 144],
        [x - 40, 102],
      ]),
    ),
  );
  svg(
    "border-fringe-edge",
    1000,
    H,
    merge(
      { yellow: [rect(0, 0, 1000, band)], blue: [...edgeRules(1000, bandRules), ...diamonds] },
      { navy: [rect(0, band - 3, 1000, 6)] },
      tassels,
    ),
  );
  svg(
    "border-fringe-corner",
    H,
    H,
    merge(
      {
        yellow: [rect(0, 0, H, band), rect(0, 0, band, H)],
        blue: [
          ...cornerRule(H, bandRules[0]),
          ...cornerRule(H, bandRules[1]),
          path(
            polygon([
              [105, 60],
              [150, 105],
              [105, 150],
              [60, 105],
            ]),
          ),
        ],
        navy: [
          rect(band - 3, band - 3, H - band + 3, 6),
          rect(band - 3, band - 3, 6, H - band + 3),
        ],
      },
      rosette(405, 405, 150),
    ),
  );
}

// Art Nouveau floral: a whiplash stem with a poppy, a bud and leaves, between thin lines.
{
  const H = 450;
  const rules = [
    [16, 8],
    [426, 8],
  ];
  svg(
    "border-nouveau-edge",
    1000,
    H,
    merge(
      { navy: edgeRules(1000, rules) },
      {
        blue: [
          path("M 0 225 C 350 0 650 450 1000 225", stroke("blue", 22)),
          ellipse(500, 225, 90, 30, -40),
          ellipse(130, 290, 80, 26, 35),
          ellipse(880, 160, 70, 24, 35),
        ],
        light: [ellipse(500, 225, 50, 12, -40), ellipse(130, 290, 44, 10, 35)],
        yellow: [circle(310, 135, 72), ellipse(735, 318, 30, 50, 30)],
        dark: [],
        navy: [
          circle(310, 135, 72, stroke("navy", 6)),
          circle(310, 135, 20),
          ellipse(735, 318, 30, 50, 30, stroke("navy", 5)),
        ],
      },
    ),
  );
  const leaves = [45, 135, 225, 315].map((a) => {
    const rad = (a * Math.PI) / 180;
    return ellipse(225 + Math.sin(rad) * 120, 225 - Math.cos(rad) * 120, 30, 70, a);
  });
  svg(
    "border-nouveau-corner",
    H,
    H,
    merge(
      { navy: cornerRule(H, rules[0]) },
      {
        blue: leaves,
        yellow: [circle(225, 225, 85)],
        navy: [circle(225, 225, 85, stroke("navy", 6)), circle(225, 225, 24)],
      },
    ),
  );
}

// Twisted rope: slanted strands that overlap, eight on each edge tile, and a knot on
// the corner.
{
  const H = 250;
  const blue = [];
  const light = [];
  const navy = [];
  for (let k = 0; k < 8; k++) {
    const x = 62.5 + 125 * k;
    blue.push(ellipse(x, 125, 104, 36, -45));
    light.push(ellipse(x - 10, 115, 56, 11, -45));
    navy.push(ellipse(x, 125, 104, 36, -45, stroke("navy", 6)));
  }
  svg("border-rope-edge", 1000, H, { blue, light, navy });
  svg("border-rope-corner", H, H, {
    blue: [circle(125, 125, 80)],
    light: [circle(125, 125, 46)],
    dark: [circle(125, 125, 18)],
    navy: [circle(125, 125, 80, stroke("navy", 6))],
  });
}

// Strapwork: two straps that cross four times on each edge tile, each one passing over and
// under in turn, with yellow diamonds between them.
{
  const H = 550;
  const rules = [
    [20, 16],
    [514, 16],
  ];
  const strap = (phase) => wave(0, 1000, 275, 150, 500, phase);
  // The light middle of a strap, broken where the other strap passes over it.
  const middle = (phase, under) => {
    const segments = [];
    let run = [];
    for (const [x, y] of strap(phase)) {
      const gap = under.some((u) => Math.abs(x - u) < 42);
      if (gap) {
        if (run.length > 1) segments.push(run);
        run = [];
      } else run.push([x, y]);
    }
    if (run.length > 1) segments.push(run);
    return segments.map((points) => path(line(points), stroke("light", 26, "butt")));
  };
  const diamonds = [125, 375, 625, 875].map((x) =>
    path(
      polygon([
        [x, 245],
        [x + 30, 275],
        [x, 305],
        [x - 30, 275],
      ]),
    ),
  );
  svg(
    "border-strap-edge",
    1000,
    H,
    merge({
      blue: [
        ...edgeRules(1000, rules),
        path(line(strap(0)), stroke("blue", 56, "butt")),
        path(line(strap(Math.PI)), stroke("blue", 56, "butt")),
      ],
      light: [...middle(0, [250, 750]), ...middle(Math.PI, [0, 500, 1000])],
      yellow: diamonds,
    }),
  );
  // Two interlaced squares, one turned to a diamond.
  const square = (turn, cls, width) =>
    path(
      polygon(starPoints(275, 275, 4, 170, 120, turn).filter((_, i) => i % 2 === 0)),
      stroke(cls, width, "butt"),
    );
  svg("border-strap-corner", H, H, {
    blue: [...cornerRule(H, rules[0]), square(45, "blue", 44), square(0, "blue", 44)],
    light: [square(45, "light", 20), square(0, "light", 20)],
    yellow: [circle(275, 275, 45)],
  });
}

// Greek key: a meander on a base line, four keys on each edge tile, and a framed square on the
// corner.
{
  const H = 300;
  const keys = [];
  for (let k = 0; k < 4; k++) {
    const x = 250 * k;
    keys.push(
      line(
        [
          [25, 250],
          [25, 50],
          [225, 50],
          [225, 190],
          [90, 190],
          [90, 115],
          [160, 115],
        ].map(([px, py]) => [x + px, py]),
      ),
    );
  }
  svg("border-key-edge", 1000, H, {
    blue: [path(`M 0 250 L 1000 250 ${keys.join(" ")}`, stroke("blue", 28, "square"))],
  });
  svg("border-key-corner", H, H, {
    blue: [
      rect(50, 50, 200, 200, stroke("blue", 28, "square")),
      rect(110, 110, 80, 80, stroke("blue", 20, "square")),
    ],
    dark: [circle(150, 150, 14)],
  });
}

// Wolf's-tooth band: three paint teeth pointing out and two accent teeth pointing in between
// two rules, and one large triangle on the corner, where the rules meet in a mitre.
{
  const H = 250;
  const rules = [
    [32, 16],
    [202, 16],
  ];
  const [top, bottom] = [62, 188];
  const half = 152;
  const up = [196, 500, 804].map((x) =>
    path(
      polygon([
        [x - half, bottom],
        [x + half, bottom],
        [x, top],
      ]),
    ),
  );
  const down = [348, 652].map((x) =>
    path(
      polygon([
        [x - half, top],
        [x + half, top],
        [x, bottom],
      ]),
    ),
  );
  svg("border-sawtooth-edge", 1000, H, { blue: [...edgeRules(1000, rules), ...up], yellow: down });
  svg("border-sawtooth-corner", H, H, {
    blue: [
      ...cornerRule(H, rules[0]),
      ...cornerRule(H, rules[1]),
      path(
        polygon([
          [top, top],
          [bottom, top],
          [top, bottom],
        ]),
      ),
    ],
    yellow: [
      path(
        polygon([
          [bottom, top + 20],
          [bottom, bottom],
          [top + 20, bottom],
        ]),
      ),
    ],
  });
}

// Diamond point: a faceted pyramid in a yellow frame on each edge tile, with yellow bars at
// the sides, and a larger pyramid on the corner. `tones` paints the top, right, bottom and left
// facets.
{
  const H = 500;
  const rules = [
    [20, 18],
    [462, 18],
  ];
  function pyramid(cx, cy, s, tones) {
    const corners = [
      [cx - s, cy - s],
      [cx + s, cy - s],
      [cx + s, cy + s],
      [cx - s, cy + s],
    ];
    const out = { blue: [rect(cx - s, cy - s, 2 * s, 2 * s)], light: [], dark: [] };
    tones.forEach((tone, k) => {
      if (tone) out[tone].push(path(polygon([corners[k], corners[(k + 1) % 4], [cx, cy]])));
    });
    const f = s + 24;
    return merge(out, {
      yellow: [rect(cx - f, cy - f, 2 * f, 2 * f, stroke("yellow", 20, "square"))],
      navy: [
        rect(cx - s, cy - s, 2 * s, 2 * s, stroke("navy", 8, "square")),
        path(
          `${line([corners[0], corners[2]])} ${line([corners[1], corners[3]])}`,
          stroke("navy", 7),
        ),
      ],
    });
  }
  svg(
    "border-diamond-edge",
    1000,
    H,
    merge(
      {
        blue: [
          ...edgeRules(1000, rules),
          path(polygon(lozenge(240, 250, 38, 80))),
          path(polygon(lozenge(760, 250, 38, 80))),
        ],
        yellow: [rect(95, 110, 50, 280), rect(855, 110, 50, 280)],
      },
      pyramid(500, 250, 150, ["light", null, "dark", null]),
    ),
  );
  svg(
    "border-diamond-corner",
    H,
    H,
    merge(
      { blue: cornerRule(H, rules[0]) },
      pyramid(250, 250, 168, ["light", "dark", "dark", "light"]),
    ),
  );
}

// Arista star band: a bare eight-point star on a deep blue ground on each edge tile, with a
// yellow four-point star at each side, and one star with a yellow middle on the corner.
{
  const H = 450;
  const star = (cx) => polygon(starPoints(cx, 225, 8, 180, 76));
  const small = [150, 850].map((cx) => polygon(starPoints(cx, 225, 4, 82, 24)));
  const ground = `M 0 24 H 1000 V 426 H 0 Z ${star(500)} ${small.join(" ")}`;
  svg("border-stars-edge", 1000, H, {
    blue: [path(ground, holes)],
    dark: [path(ground, holes)],
    yellow: small.map((d) => path(d)),
    navy: [path(star(500), stroke("navy", 6))],
  });
  const corner = polygon(starPoints(225, 225, 8, 180, 76));
  const cornerGround = `M 24 24 H 426 V 426 H 24 Z ${corner}`;
  svg("border-stars-corner", H, H, {
    blue: [path(cornerGround, holes)],
    dark: [path(cornerGround, holes)],
    yellow: [circle(225, 225, 36)],
    navy: [path(corner, stroke("navy", 6)), circle(225, 225, 36, stroke("navy", 6))],
  });
}

// Chintamani: three bare balls with yellow dots between two bare wavy stripes on a cobalt
// ground, and three balls in a triangle on the corner.
{
  const H = 500;
  const disc = ([cx, cy, r]) =>
    `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
  // A wavy stripe from p to q that tapers at both ends.
  function stripe([x0, y0], [x1, y1], width, amp) {
    const [dx, dy] = [x1 - x0, y1 - y0];
    const length = Math.hypot(dx, dy);
    const [ux, uy] = [dx / length, dy / length];
    const side = [];
    for (const k of [1, -1]) {
      for (let i = 0; i <= 24; i++) {
        const t = k === 1 ? i / 24 : 1 - i / 24;
        const off = amp * Math.sin(2 * Math.PI * t) + k * width * Math.sin(Math.PI * t);
        side.push([x0 + dx * t - uy * off, y0 + dy * t + ux * off]);
      }
    }
    return polygon(side);
  }
  const balls = [
    [420, 165, 64],
    [580, 165, 64],
    [500, 335, 64],
  ];
  const stripes = [stripe([175, 70], [365, 440], 26, 16), stripe([825, 70], [635, 440], 26, -16)];
  const ground = `M 0 20 H 1000 V 480 H 0 Z ${balls.map(disc).join(" ")} ${stripes.join(" ")}`;
  svg("border-chintamani-edge", 1000, H, {
    blue: [path(ground, holes)],
    yellow: balls.map(([cx, cy, r]) => circle(cx, cy, r * 0.36)),
    navy: [
      ...balls.map(([cx, cy, r]) => circle(cx, cy, r, stroke("navy", 5))),
      ...stripes.map((d) => path(d, stroke("navy", 5))),
    ],
  });
  const trio = [
    [175, 175, 72],
    [345, 205, 72],
    [205, 345, 72],
  ];
  svg("border-chintamani-corner", H, H, {
    blue: [path(`M 20 20 H 480 V 480 H 20 Z ${trio.map(disc).join(" ")}`, holes)],
    yellow: trio.map(([cx, cy, r]) => circle(cx, cy, r * 0.36)),
    navy: trio.map(([cx, cy, r]) => circle(cx, cy, r, stroke("navy", 5))),
  });
}

// Guilloche: two rings that interlace on each edge tile, each one passing over the other once
// and each holding a small yellow rosette, blue lozenges towards the seams, and one ring with a
// rosette on the corner.
{
  const H = 300;
  const rules = [
    [24, 10],
    [266, 10],
  ];
  const r = 88;
  const width = 26;
  const [a, b] = [425, 575];
  const rise = Math.sqrt(r * r - ((b - a) / 2) ** 2);
  // A ring, broken where the other ring passes over it.
  function ring(cx, under) {
    const runs = [[]];
    for (let i = 0; i <= 120; i++) {
      const t = (i / 120) * 2 * Math.PI;
      const p = [cx + Math.cos(t) * r, 150 + Math.sin(t) * r];
      if (Math.hypot(p[0] - 500, p[1] - under) < width * 0.85) runs.push([]);
      else runs.at(-1).push(p);
    }
    return runs
      .filter((run) => run.length > 1)
      .map((run) => path(line(run), stroke("blue", width, "butt")));
  }
  const rosetteOf = (cx, cy) => ({
    yellow: [
      ellipse(cx, cy - 22, 11, 20),
      ellipse(cx, cy + 22, 11, 20),
      ellipse(cx - 22, cy, 20, 11),
      ellipse(cx + 22, cy, 20, 11),
    ],
    blue: [circle(cx, cy, 9)],
  });
  svg(
    "border-guilloche-edge",
    1000,
    H,
    merge(
      {
        blue: [
          ...edgeRules(1000, rules),
          ...ring(a, 150 + rise),
          ...ring(b, 150 - rise),
          path(polygon(lozenge(155, 150, 95, 30))),
          path(polygon(lozenge(845, 150, 95, 30))),
        ],
      },
      rosetteOf(a, 150),
      rosetteOf(b, 150),
    ),
  );
  svg(
    "border-guilloche-corner",
    H,
    H,
    merge(
      { blue: [...cornerRule(H, rules[0]), circle(150, 150, r, stroke("blue", width))] },
      rosetteOf(150, 150),
    ),
  );
}

// Square kufic: a block of right-angled bars in the manner of square kufic script, mirrored,
// with a yellow dot in the middle, and a square knot on the corner. Each row lists cells of
// 40 units: X is a bar, Y a yellow cell.
{
  const H = 400;
  const u = 40;
  const rules = [
    [24, 14],
    [362, 14],
  ];
  const cells = (rows, x0, y0) => {
    const out = { blue: [], yellow: [] };
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length;) {
        let end = c;
        while (row[end + 1] === row[c]) end++;
        if (row[c] !== ".") {
          out[row[c] === "Y" ? "yellow" : "blue"].push(
            rect(x0 + c * u, y0 + r * u, (end - c + 1) * u, u),
          );
        }
        c = end + 1;
      }
    });
    return out;
  };
  const left = [
    "X.....XXX..Y",
    "X.....X.....",
    "X.XXX.X.XXX.",
    "X.X.X.X.X...",
    "X.XXX.X.X.XX",
    "X...X.X...X.",
    "XXXXXXXXXXXX",
  ];
  const rows = left.map((row) => row + [...row.slice(0, -1)].reverse().join(""));
  svg("border-kufic-edge", 1000, H, merge({ blue: edgeRules(1000, rules) }, cells(rows, 40, 60)));
  const knot = ["XXXXXXX", "X......", "X.XXXXX", "X.X...X", "X.X.Y.X", "X.X...X", "X.XXXXX"];
  svg("border-kufic-corner", H, H, merge({ blue: cornerRule(H, rules[0]) }, cells(knot, 60, 60)));
}

// Art Deco steps: a yellow bar with stepped blocks on each side between bands with bare
// lozenges, and a stepped square on the corner.
{
  const H = 350;
  const band = (y) =>
    path(
      `M 0 ${y - 24} H 1000 V ${y + 24} H 0 Z ${Array.from({ length: 8 }, (_, k) =>
        polygon(lozenge(62.5 + 125 * k, y, 44, 14)),
      ).join(" ")}`,
      holes,
    );
  const steps = [90, 70, 50, 30].flatMap((h, k) => {
    const x = 390 - 80 * k;
    return [rect(x, 175 - h, 60, 2 * h), rect(1000 - x - 60, 175 - h, 60, 2 * h)];
  });
  svg("border-deco-edge", 1000, H, {
    blue: [band(42), band(308), ...steps, rect(40, 165, 110, 20), rect(850, 165, 110, 20)],
    dark: steps.slice(0, 2),
    yellow: [rect(470, 80, 60, 190)],
  });
  // A square with two steps cut into each corner.
  const stepped = (c, a, s) =>
    polygon(
      [0, 90, 180, 270].flatMap((turn) =>
        [
          [-a + 2 * s, -a],
          [a - 2 * s, -a],
          [a - 2 * s, -a + s],
          [a - s, -a + s],
          [a - s, -a + 2 * s],
        ].map(([x, y]) => {
          const rad = (turn * Math.PI) / 180;
          return [
            c + x * Math.cos(rad) - y * Math.sin(rad),
            c + x * Math.sin(rad) + y * Math.cos(rad),
          ];
        }),
      ),
    );
  svg("border-deco-corner", H, H, {
    blue: [
      path(
        [
          polygon([
            [18, 18],
            [H, 18],
            [H, 66],
            [66, 66],
            [66, H],
            [18, H],
          ]),
          ...[
            lozenge(162.5, 42, 44, 14),
            lozenge(287.5, 42, 44, 14),
            lozenge(42, 162.5, 14, 44),
            lozenge(42, 287.5, 14, 44),
            lozenge(42, 42, 16, 16),
          ].map(polygon),
        ].join(" "),
        holes,
      ),
      path(stepped(175, 106, 27)),
    ],
    light: [path(stepped(175, 74, 18))],
    yellow: [rect(149, 149, 52, 52)],
  });
}

// Sicilian quatrefoil: a four-petal rosette with petals hatched in yellow inside a ring, with
// quarter arcs in the tile corners, and a larger rosette on the corner.
{
  const H = 550;
  const rules = [
    [28, 10],
    [512, 10],
  ];
  // The petal of a rosette at (cx, cy), turned by `turn`, with a yellow grid clipped to it.
  function petal(cx, cy, turn, dist, rx, ry) {
    const t = `translate(${cx} ${cy}) rotate(${turn})`;
    const [ix, iy] = [rx * 0.8, ry * 0.86];
    const hatch = [];
    for (let c = -ix + 14; c < ix; c += 22) {
      const y = iy * Math.sqrt(1 - (c / ix) ** 2);
      hatch.push(
        line([
          [c, -dist - y],
          [c, -dist + y],
        ]),
      );
    }
    for (let d = -iy + 14; d < iy; d += 22) {
      const x = ix * Math.sqrt(1 - (d / iy) ** 2);
      hatch.push(
        line([
          [-x, -dist + d],
          [x, -dist + d],
        ]),
      );
    }
    return {
      blue: [at(t, ellipse(0, -dist, rx, ry))],
      yellow: [path(hatch.join(" "), `${stroke("yellow", 6, "butt")}${moved(t)}`)],
      navy: [at(t, ellipse(0, -dist, rx, ry, 0, stroke("navy", 6)))],
    };
  }
  const quatrefoil = (cx, cy, r, dist, rx, ry) =>
    merge(...[45, 135, 225, 315].map((turn) => petal(cx, cy, turn, dist, rx, ry)), {
      blue: [circle(cx, cy, r, stroke("blue", 30))],
      yellow: [circle(cx, cy, r - 27, stroke("yellow", 12)), circle(cx, cy, 18)],
      navy: [circle(cx, cy, 18, stroke("navy", 5))],
    });
  // A quarter arc round the tile corner (x, y), ending clear of both tile edges.
  function arc(x, y) {
    const [sx, sy] = [x ? -1 : 1, y ? -1 : 1];
    const r = 130;
    const a0 = Math.asin(54 / r);
    const points = [];
    for (let i = 0; i <= 16; i++) {
      const a = a0 + ((Math.PI / 2 - 2 * a0) * i) / 16;
      points.push([x + sx * r * Math.cos(a), y + sy * r * Math.sin(a)]);
    }
    return {
      blue: [path(line(points), stroke("blue", 24))],
      yellow: [circle(x + sx * 58, y + sy * 58, 16)],
    };
  }
  svg(
    "border-sicily-edge",
    1000,
    H,
    merge(
      { blue: edgeRules(1000, rules) },
      quatrefoil(500, 275, 205, 92, 48, 76),
      arc(0, 0),
      arc(1000, 0),
      arc(0, H),
      arc(1000, H),
    ),
  );
  svg(
    "border-sicily-corner",
    H,
    H,
    merge(
      { blue: cornerRule(H, rules[0]) },
      quatrefoil(275, 275, 215, 98, 52, 82),
      arc(H, 0),
      arc(0, H),
      arc(H, H),
    ),
  );
}

// Reciprocal merlons: a painted battlement hangs from the outer edge, one stepped merlon on each
// edge tile, and the glaze between merlons has the same stepped shape upside down. The corner
// holds a stepped diagonal.
{
  const H = 300;
  // The step line over the left half of the tile, [x where a step ends, its depth].
  const steps = [
    [110, 80],
    [250, 130],
    [390, 195],
    [500, 245],
  ];
  const half = [];
  let x0 = 0;
  for (const [x1, y] of steps) {
    half.push([x0, y], [x1, y]);
    x0 = x1;
  }
  const edge = [...half, ...half.toReversed().map(([x, y]) => [1000 - x, y])];
  const diamond = (cx, cy, s) =>
    path(
      polygon([
        [cx, cy - s],
        [cx + s, cy],
        [cx, cy + s],
        [cx - s, cy],
      ]),
    );
  svg("border-merlon-edge", 1000, H, {
    blue: [path(polygon([[0, 0], ...edge, [1000, 0]]))],
    yellow: [diamond(500, 165, 34)],
    navy: [path(line(edge), stroke("navy", 8, "butt"))],
  });
  const stair = [
    [H, 80],
    [210, 80],
    [210, 145],
    [145, 145],
    [145, 210],
    [80, 210],
    [80, H],
  ];
  svg("border-merlon-corner", H, H, {
    blue: [path(polygon([[0, 0], ...stair, [0, H]]))],
    yellow: [diamond(100, 100, 30)],
    navy: [path(line(stair), stroke("navy", 8, "butt"))],
  });
}

// Egg-and-dart: two eggs on each edge tile, each one inside a U-shaped moulding that hangs from
// the outer rule, with a dart between them. The corner holds one egg on the diagonal.
{
  const H = 300;
  const rules = [
    [22, 18],
    [270, 14],
  ];
  // A U open towards the top with an egg in it, centred on the origin.
  const egg = (t) => ({
    blue: [
      path(
        "M -108 -100 L -108 0 A 108 105 0 0 0 108 0 L 108 -100",
        `${stroke("blue", 26)}${moved(t)}`,
      ),
      at(t, ellipse(0, 0, 70, 88)),
    ],
    light: [at(t, ellipse(-22, -18, 22, 42))],
    navy: [at(t, ellipse(0, 0, 70, 88, 0, stroke("navy", 6)))],
  });
  const dart = {
    blue: [
      path("M 500 40 L 500 190", stroke("blue", 14)),
      path(
        polygon([
          [500, 250],
          [534, 180],
          [500, 196],
          [466, 180],
        ]),
      ),
    ],
  };
  svg(
    "border-eggdart-edge",
    1000,
    H,
    merge(
      { blue: edgeRules(1000, rules) },
      egg("translate(250 140)"),
      egg("translate(750 140)"),
      dart,
    ),
  );
  svg(
    "border-eggdart-corner",
    H,
    H,
    merge({ blue: cornerRule(H, rules[0]) }, egg("translate(168 168) rotate(-45)")),
  );
}

// Scalloped festoon: a broad outer rule with a row of scallops hanging from it, a dot in each
// scallop, and a thin inner rule. In the corner the scallops turn through a quarter circle.
{
  const H = 350;
  const band = [30, 50];
  const rules = [band, [300, 14]];
  const r = 100;
  const scallops = { blue: [], yellow: [], navy: [] };
  for (let k = 0; k < 4; k++) {
    const x = 125 + 250 * k;
    scallops.blue.push(path(`M ${x - r} 78 A ${r} ${r} 0 0 0 ${x + r} 78 Z`));
    scallops.navy.push(
      path(`M ${x - r - 14} 80 A ${r + 14} ${r + 14} 0 0 0 ${x + r + 14} 80`, stroke("navy", 6)),
    );
    scallops.yellow.push(circle(x, 122, 24));
  }
  svg("border-festoon-edge", 1000, H, merge({ blue: edgeRules(1000, rules) }, scallops));
  // The band turns along a circle around the inner corner of the tile, and two scallops hang
  // from it.
  const R = H - (band[0] + band[1]);
  const onCircle = (a, rad) => [H - Math.sin(a) * rad, H - Math.cos(a) * rad];
  // A half circle that hangs inwards between two points of the band circle.
  const arc = (a0, a1, rad) => {
    const [px, py] = onCircle(a0, rad);
    const [qx, qy] = onCircle(a1, rad);
    const rh = Math.hypot(qx - px, qy - py) / 2;
    return `M ${n(px)} ${n(py)} A ${n(rh)} ${n(rh)} 0 0 1 ${n(qx)} ${n(qy)}`;
  };
  const corner = {
    blue: [path(`M 0 0 L ${H} 0 L ${H} ${H - R} A ${R} ${R} 0 0 0 ${H - R} ${H} L 0 ${H} Z`)],
    light: [circle(110, 110, 44)],
    yellow: [circle(110, 110, 18)],
    navy: [],
  };
  for (const deg of [22.5, 67.5]) {
    const a = (deg * Math.PI) / 180;
    const half = (19 * Math.PI) / 180;
    const [px, py] = onCircle(a - half, R);
    const [qx, qy] = onCircle(a + half, R);
    const rr = Math.hypot(qx - px, qy - py) / 2;
    corner.blue.push(path(`${arc(a - half, a + half, R)} A ${R} ${R} 0 0 1 ${n(px)} ${n(py)} Z`));
    corner.yellow.push(circle(...onCircle(a, R - rr * 0.44), 20));
    corner.navy.push(path(arc(a - half - 0.05, a + half + 0.05, R), stroke("navy", 6)));
  }
  svg("border-festoon-corner", H, H, corner);
}

// Zellige star band: an eight-point star of cut colour cells on each edge tile, crosses between
// the stars, and the cells of the next stars cut off before the tile edge. The corner holds one
// star.
{
  const H = 500;
  const rules = [
    [16, 14],
    [470, 14],
  ];
  // Moves each edge of a convex polygon inwards by d, so the glaze shows between the cells.
  const inset = (points, d) => {
    const count = points.length;
    const area = points.reduce((s, [x, y], i) => {
      const [x1, y1] = points[(i + 1) % count];
      return s + x * y1 - x1 * y;
    }, 0);
    const side = Math.sign(area);
    const edges = points.map(([x, y], i) => {
      const [x1, y1] = points[(i + 1) % count];
      const len = Math.hypot(x1 - x, y1 - y);
      return [x - ((y1 - y) / len) * side * d, y + ((x1 - x) / len) * side * d, x1 - x, y1 - y];
    });
    return edges.map(([px, py, dx, dy], i) => {
      const [qx, qy, ex, ey] = edges[(i + count - 1) % count];
      const t = ((qx - px) * ey - (qy - py) * ex) / (dx * ey - dy * ex);
      return [px + t * dx, py + t * dy];
    });
  };
  // Cuts a polygon to the box [x0, y0, x1, y1] (Sutherland-Hodgman).
  const cut = (points, box) => {
    let out = points;
    for (const [axis, bound, keep] of [
      [0, box[0], 1],
      [0, box[2], -1],
      [1, box[1], 1],
      [1, box[3], -1],
    ]) {
      const inside = (p) => (p[axis] - bound) * keep >= 0;
      const next = [];
      out.forEach((p, i) => {
        const q = out[(i + 1) % out.length];
        if (inside(p)) next.push(p);
        if (inside(p) !== inside(q)) {
          const t = (bound - p[axis]) / (q[axis] - p[axis]);
          next.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
        }
      });
      out = next;
    }
    return out;
  };
  // The cells of a star around (cx, cy): a small middle octagon and a point from it to each tip,
  // split into the points along the axes and the points along the diagonals.
  const R = 200;
  const star = (cx, cy) => {
    const p = starPoints(cx, cy, 8, R, R * 0.7654);
    const m = starPoints(cx, cy, 8, R * 0.3, R * 0.3);
    const tips = [0, 2, 4, 6, 8, 10, 12, 14].map((i) => [
      m[(i + 15) % 16],
      p[(i + 15) % 16],
      p[i],
      p[i + 1],
      m[i + 1],
    ]);
    return {
      middle: [m.filter((_, i) => i % 2)],
      axes: tips.filter((_, k) => k % 2 === 0),
      diagonals: tips.filter((_, k) => k % 2),
    };
  };
  // A cross between two stars: a middle square and a forked arm on each side.
  const cross = (cx, cy) => {
    const w = R / 4;
    const arm = (turn) =>
      [
        [w, -w],
        [2 * w, -w],
        [w, 0],
        [2 * w, w],
        [w, w],
      ].map(([x, y]) => {
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        return [cx + x * c - y * s, cy + x * s + y * c];
      });
    const square = [
      [cx - w, cy - w],
      [cx + w, cy - w],
      [cx + w, cy + w],
      [cx - w, cy + w],
    ];
    const prongs = [0, 1, 2, 3].flatMap((k) => {
      const [a, b, c, d, e] = arm((k * Math.PI) / 2);
      return [
        [a, b, c],
        [c, d, e],
      ];
    });
    return { square: [square], prongs };
  };
  const cells = (stars, crosses, box) => {
    const shape = (points) => {
      const cell = cut(inset(points, 7), box);
      return cell.length > 2 ? [path(polygon(cell))] : [];
    };
    const all = (list) => list.flatMap(shape);
    const s = stars.map(([x, y]) => star(x, y));
    const c = crosses.map(([x, y]) => cross(x, y));
    const axes = all(s.flatMap((t) => t.axes));
    const diagonals = all(s.flatMap((t) => t.diagonals));
    const prongs = all(c.flatMap((t) => t.prongs));
    const middles = all(s.flatMap((t) => t.middle));
    return {
      blue: [...axes, ...prongs, ...middles],
      dark: middles,
      yellow: [...diagonals, ...all(c.flatMap((t) => t.square))],
    };
  };
  svg(
    "border-zellige-edge",
    1000,
    H,
    merge(
      { blue: edgeRules(1000, rules) },
      cells(
        [
          [0, 250],
          [500, 250],
          [1000, 250],
        ],
        [
          [250, 250],
          [750, 250],
        ],
        [40, 40, 960, 460],
      ),
    ),
  );
  svg(
    "border-zellige-corner",
    H,
    H,
    merge({ blue: cornerRule(H, rules[0]) }, cells([[250, 250]], [], [40, 40, 460, 460])),
  );
}

// Puebla rosette: a cobalt square with an eight-petal rosette left in the glaze and an accent
// middle, between two small flowers. The corner adds a ring of dots around the rosette.
{
  const H = 400;
  const rules = [
    [18, 12],
    [370, 12],
  ];
  // The square with the rosette cut out of it.
  const tile = (cx, cy, side, r) => {
    const s = side / 2;
    const petals = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const a = (k * Math.PI) / 4;
      return lensPath(
        cx + Math.sin(a) * r * 0.62,
        cy - Math.cos(a) * r * 0.62,
        r * 0.76,
        r * 0.36,
        k * 45,
      );
    });
    const square = polygon([
      [cx - s, cy - s],
      [cx + s, cy - s],
      [cx + s, cy + s],
      [cx - s, cy + s],
    ]);
    return {
      blue: [path(`${square} ${circlePath(cx, cy, r * 0.22)} ${petals.join(" ")}`, holes)],
      yellow: [circle(cx, cy, r * 0.17)],
      navy: [path(square, stroke("navy", 8, "butt"))],
    };
  };
  svg(
    "border-talavera-edge",
    1000,
    H,
    merge(
      { blue: edgeRules(1000, rules) },
      tile(500, 200, 300, 125),
      flower(185, 200, 48),
      flower(815, 200, 48),
      {
        yellow: [70, 300, 700, 930].flatMap((x) => [circle(x, 90, 16), circle(x, 310, 16)]),
      },
    ),
  );
  const ring = Array.from({ length: 12 }, (_, k) => {
    const a = (k * Math.PI) / 6 + Math.PI / 12;
    return circle(210 + Math.sin(a) * 112, 210 - Math.cos(a) * 112, 11);
  });
  svg(
    "border-talavera-corner",
    H,
    H,
    merge({ blue: cornerRule(H, rules[0]) }, tile(210, 210, 290, 88), { yellow: ring }),
  );
}

// Timurid rosettes: two dark rosettes in panels left in the glaze on a cobalt ground, with small
// accent flowers between them. The corner holds one rosette.
{
  const H = 400;
  // A rosette of eight lens petals around a disc, drawn in blue with dark over it.
  const rosetteOf = (t, r) => {
    const m = moved(t);
    const petals = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const a = (k * Math.PI) / 4;
      return path(
        lensPath(Math.sin(a) * r * 0.55, -Math.cos(a) * r * 0.55, r * 0.9, r * 0.42, k * 45),
        m,
      );
    });
    const veins = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const a = (k * Math.PI) / 4;
      return path(
        lensPath(Math.sin(a) * r * 0.6, -Math.cos(a) * r * 0.6, r * 0.5, r * 0.1, k * 45),
        m,
      );
    });
    const disc = at(t, circle(0, 0, r * 0.45));
    return {
      blue: [...petals, disc],
      dark: [...petals, disc],
      light: veins,
      yellow: [at(t, circle(0, 0, r * 0.2))],
    };
  };
  // A small flower of five round petals.
  const bloom = (cx, cy, r) => ({
    yellow: [0, 1, 2, 3, 4].map((k) => {
      const a = (k * 2 * Math.PI) / 5;
      return circle(cx + Math.sin(a) * r * 0.55, cy - Math.cos(a) * r * 0.55, r * 0.45);
    }),
    navy: [circle(cx, cy, r * 0.22)],
  });
  const ground = [
    "M 0 0 L 1000 0 L 1000 400 L 0 400 Z",
    polygon([
      [0, 40],
      [1000, 40],
      [1000, 48],
      [0, 48],
    ]),
    polygon([
      [0, 352],
      [1000, 352],
      [1000, 360],
      [0, 360],
    ]),
    lensPath(250, 200, 380, 270, 90),
    lensPath(750, 200, 380, 270, 90),
    circlePath(500, 200, 16),
  ];
  svg(
    "border-timurid-edge",
    1000,
    H,
    merge(
      { blue: [path(ground.join(" "), holes)], dark: [rect(0, 0, 1000, 40)] },
      rosetteOf("translate(250 200) scale(1.3 1)", 118),
      rosetteOf("translate(750 200) scale(1.3 1)", 118),
      bloom(500, 105, 42),
      bloom(500, 295, 42),
    ),
  );
  const corner = [
    `M 0 0 L ${H} 0 L ${H} ${H} L 0 ${H} Z`,
    polygon([
      [40, 40],
      [H, 40],
      [H, 48],
      [48, 48],
      [48, H],
      [40, H],
    ]),
    circlePath(224, 224, 142),
  ];
  svg(
    "border-timurid-corner",
    H,
    H,
    merge(
      {
        blue: [path(corner.join(" "), holes)],
        dark: [rect(0, 0, H, 40), rect(0, 0, 40, H)],
      },
      rosetteOf("translate(224 224)", 122),
    ),
  );
}

// Peacock-feather eyes: a row of three pointed ovals on each edge tile, each one an outline, an
// accent ring and a dark pupil. The corner holds a rosette of eight eyes.
{
  const H = 350;
  const rules = [
    [16, 14],
    [322, 12],
  ];
  // An eye with its point up and its widest part on the origin, s wide on each side.
  const eyePath = (s) => {
    const p = (x, y) => `${n(x * s)} ${n(y * s)}`;
    return `M ${p(0, -1.35)} C ${p(0.5, -1)} ${p(1, -0.55)} ${p(1, 0)} A ${n(s)} ${n(s)} 0 0 1 ${p(-1, 0)} C ${p(-1, -0.55)} ${p(-0.5, -1)} ${p(0, -1.35)} Z`;
  };
  const eye = (t, s) => {
    const m = moved(t);
    return {
      blue: [
        path(eyePath(s), `${stroke("blue", n(0.17 * s))}${m}`),
        at(t, circle(0, 0.2 * s, 0.4 * s)),
      ],
      dark: [at(t, circle(0, 0.2 * s, 0.4 * s))],
      yellow: [
        path(
          `${eyePath(0.66 * s)} ${circlePath(0, 0.08 * s, 0.4 * s)}`,
          `${holes}${moved(`${t} translate(0 ${n(0.12 * s)})`)}`,
        ),
      ],
      navy: [path(eyePath(1.12 * s), `${stroke("navy", n(0.04 * s))}${m}`)],
    };
  };
  svg(
    "border-peacock-edge",
    1000,
    H,
    merge(
      { blue: edgeRules(1000, rules) },
      ...[167, 500, 833].map((x) => eye(`translate(${x} 188)`, 100)),
      { blue: [333, 667].map((x) => circle(x, 70, 16)) },
    ),
  );
  const c = 180;
  svg(
    "border-peacock-corner",
    H,
    H,
    merge(
      { blue: cornerRule(H, rules[0]) },
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) =>
        eye(`translate(${c} ${c}) rotate(${k * 45}) translate(0 -90)`, 33),
      ),
      { yellow: [circle(c, c, 40)], navy: [circle(c, c, 14)] },
    ),
  );
}

// Antwerp palmettes: two palmettes facing out from a stem in the middle of each edge tile, with
// tendrils that curl into loops. The corner holds one palmette on the diagonal.
{
  const H = 500;
  const rules = [
    [20, 16],
    [464, 16],
  ];
  // A palmette with its foot on the origin, pointing up, s long: a fan of lens lobes on a cup.
  const palmette = (t, s) => {
    const m = moved(t);
    const lobes = [
      [-56, 0.62],
      [-28, 0.82],
      [0, 1],
      [28, 0.82],
      [56, 0.62],
    ].map(([deg, k]) => {
      const a = (deg * Math.PI) / 180;
      const d = 0.1 * s + (k * s) / 2;
      return { x: Math.sin(a) * d, y: -Math.cos(a) * d, len: k * s, deg };
    });
    return {
      blue: [
        ...lobes.map((l) => path(lensPath(l.x, l.y, l.len, l.len * 0.3, l.deg), m)),
        at(t, circle(0, -0.04 * s, 0.17 * s)),
      ],
      light: lobes.map((l) => path(lensPath(l.x, l.y, l.len * 0.6, l.len * 0.08, l.deg), m)),
      yellow: [at(t, circle(0, -0.04 * s, 0.09 * s))],
      navy: lobes.map((l) =>
        path(lensPath(l.x, l.y, l.len, l.len * 0.3, l.deg), `${stroke("navy", n(0.018 * s))}${m}`),
      ),
    };
  };
  // A tendril from the top of the stem that curls into a loop in the top left of the tile.
  const tendril = (t) => ({
    blue: [
      path(
        "M 500 160 C 500 90 430 66 340 70 C 240 74 150 66 112 118 C 84 158 112 202 152 194 C 184 188 186 152 162 144",
        `${stroke("blue", 16)}${moved(t)}`,
      ),
      at(t, ellipse(330, 112, 18, 48, 70)),
    ],
    yellow: [at(t, circle(420, 104, 14))],
  });
  const quarters = [
    "",
    "translate(0 500) scale(1 -1)",
    "translate(1000 0) scale(-1 1)",
    "translate(1000 500) scale(-1 -1)",
  ];
  svg(
    "border-palmette-edge",
    1000,
    H,
    merge(
      {
        blue: [
          ...edgeRules(1000, rules),
          path("M 500 150 L 500 350 M 420 250 L 580 250", stroke("blue", 22)),
        ],
      },
      ...quarters.map((q) => tendril(q || "translate(0 0)")),
      palmette("translate(425 250) rotate(-90)", 250),
      palmette("translate(575 250) rotate(90)", 250),
      { yellow: [circle(500, 250, 32)], navy: [circle(500, 250, 32, stroke("navy", 6))] },
    ),
  );
  svg(
    "border-palmette-corner",
    H,
    H,
    merge(
      { blue: [...cornerRule(H, rules[0]), path("M 70 70 L 130 130", stroke("blue", 22))] },
      palmette("translate(125 125) rotate(135)", 280),
      { yellow: [circle(400, 110, 18), circle(110, 400, 18), circle(70, 70, 20)] },
    ),
  );
}

// ---------- Corner motifs: 1000 x 1000 with the tile corner in the middle. An inset motif is
// drawn for the top left corner, pointing into the tile.

// Ox-head: four heads with horns, pointing out along the diagonals.
svg(
  "corner-ox",
  1000,
  1000,
  merge(
    ...turns(45, 4, (t) => ({
      blue: [
        at(t, ellipse(0, -250, 80, 100)),
        path(
          "M -48 -320 Q -210 -320 -175 -470 M 48 -320 Q 210 -320 175 -470",
          `${stroke("blue", 42)}${moved(t)}`,
        ),
      ],
      light: [at(t, ellipse(0, -185, 34, 28))],
      dark: [at(t, ellipse(0, -292, 40, 28))],
      navy: [at(t, circle(-30, -262, 11)), at(t, circle(30, -262, 11))],
    })),
    { blue: [circle(C, C, 55)], dark: [circle(C, C, 26)] },
  ),
);

// Spider: a round body with eight curled legs.
svg(
  "corner-spider",
  1000,
  1000,
  merge(
    ...turns(22.5, 8, (t) => ({
      blue: [
        path(
          "M 110 0 Q 270 90 380 25 Q 440 -10 405 -62 Q 372 -100 335 -62",
          `${stroke("blue", 34)}${moved(t)}`,
        ),
      ],
    })),
    {
      blue: [circle(C, C, 125)],
      light: [circle(C, C, 92)],
      dark: [circle(C, C, 52)],
      navy: [circle(C, C, 125, stroke("navy", 10))],
    },
  ),
);

// Fleur-de-lis: four lilies pointing out along the diagonals.
svg(
  "corner-lily",
  1000,
  1000,
  merge(...turns(45, 4, (t) => lily(`${t} translate(0 -70)`, 400)), {
    yellow: [circle(C, C, 55)],
    navy: [circle(C, C, 55, stroke("navy", 9))],
  }),
);

// Carnation: four flowers on stems, pointing out along the diagonals.
svg(
  "corner-carnation",
  1000,
  1000,
  merge(
    ...turns(45, 4, (t) => {
      const m = moved(t);
      const petals = [-2, -1, 0, 1, 2].map((j) => {
        const a = j * 24;
        const rad = (a * Math.PI) / 180;
        return [Math.sin(rad) * 80, -330 - Math.cos(rad) * 80, a];
      });
      return {
        blue: [
          path("M 0 -60 L 0 -270", `${stroke("blue", 20)}${m}`),
          at(t, ellipse(55, -170, 60, 20, -35)),
          at(t, ellipse(-55, -170, 60, 20, 35)),
          path(
            polygon([
              [-30, -265],
              [30, -265],
              [45, -320],
              [-45, -320],
            ]),
            m,
          ),
        ],
        yellow: petals.map(([x, y, a]) =>
          at(`${t} translate(${n(x)} ${n(y)}) rotate(${a})`, ellipse(0, 0, 32, 75)),
        ),
        navy: petals.map(([x, y, a]) =>
          at(
            `${t} translate(${n(x)} ${n(y)}) rotate(${a})`,
            ellipse(0, 0, 32, 75, 0, stroke("navy", 6)),
          ),
        ),
      };
    }),
    { blue: [circle(C, C, 40)] },
  ),
);

// Fret: a square spiral in each quarter, after the Wan-Li corners.
svg(
  "corner-fret",
  1000,
  1000,
  merge(
    ...turns(0, 4, (t) => ({
      blue: [
        path(
          line(
            [
              [0.12, 0.12],
              [0.9, 0.12],
              [0.9, 0.9],
              [0.3, 0.9],
              [0.3, 0.3],
              [0.72, 0.3],
              [0.72, 0.72],
              [0.5, 0.72],
            ].map(([x, y]) => [x * 420, y * 420]),
          ),
          `${stroke("blue", 34, "square")}${moved(t)}`,
        ),
      ],
    })),
    {
      dark: [
        path(
          polygon([
            [C, C - 40],
            [C + 40, C],
            [C, C + 40],
            [C - 40, C],
          ]),
        ),
      ],
    },
  ),
);

// Leaf: a three-lobed leaf on a short stem, inset in the top left corner. Each lobe is
// [angle clockwise from up, length, width] from the foot of the leaf.
{
  const foot = 300;
  const lobes = [
    [87, 400, 120],
    [135, 540, 150],
    [183, 400, 120],
  ].map(([deg, length, width]) => {
    const rad = (deg * Math.PI) / 180;
    const [dx, dy] = [Math.sin(rad), -Math.cos(rad)];
    return {
      deg,
      length,
      width,
      dx,
      dy,
      cx: foot + (dx * length) / 2,
      cy: foot + (dy * length) / 2,
    };
  });
  svg("corner-leaf", 1000, 1000, {
    blue: [
      path(`M 60 60 Q 170 140 ${foot} ${foot}`, stroke("blue", 32)),
      ...lobes.map((l) => ellipse(l.cx, l.cy, l.width, l.length / 2, l.deg)),
    ],
    light: lobes.map((l) => ellipse(l.cx, l.cy, l.width * 0.45, l.length * 0.35, l.deg)),
    dark: lobes.map((l) =>
      path(
        line([
          [foot, foot],
          [foot + l.dx * l.length * 0.85, foot + l.dy * l.length * 0.85],
        ]),
        stroke("dark", 14),
      ),
    ),
  });
}

// Little star: an eight-point star with a light middle.
svg("corner-star", 1000, 1000, {
  blue: [path(polygon(starPoints(C, C, 8, 300, 140)))],
  light: [circle(C, C, 70)],
  navy: [path(polygon(starPoints(C, C, 8, 300, 140)), stroke("navy", 8))],
});

// Half star: a large eight-point star, so each tile shows a quarter of it.
svg("corner-halfstar", 1000, 1000, {
  blue: [path(polygon(starPoints(C, C, 8, 470, 250)))],
  light: [path(polygon(starPoints(C, C, 8, 300, 150, 22.5)))],
  yellow: [circle(C, C, 55)],
  navy: [path(polygon(starPoints(C, C, 8, 470, 250)), stroke("navy", 8))],
});

// Dot: a dot in the corner with one more on each diagonal, so each tile shows one whole dot.
svg("corner-dot", 1000, 1000, {
  blue: [
    circle(C, C, 90),
    ...[45, 135, 225, 315].map((a) => {
      const rad = (a * Math.PI) / 180;
      return circle(C + Math.sin(rad) * 240, C - Math.cos(rad) * 240, 55);
    }),
  ],
  light: [circle(C, C, 40)],
});

// Trellis: two diagonal bars that cross on the corner, with a lozenge on the crossing. The bars
// run to the corners of the motif, so at a large size they meet the bars of the next corner.
{
  const bar = (t) => path("M 0 -80 L 0 -710", `${stroke("blue", 76, "butt")}${moved(t)}`);
  const lozenge = polygon([
    [C, C - 200],
    [C + 200, C],
    [C, C + 200],
    [C - 200, C],
  ]);
  svg(
    "corner-trellis",
    1000,
    1000,
    merge(
      ...turns(45, 4, (t) => ({
        blue: [bar(t)],
        light: [path("M 0 -200 L 0 -710", `${stroke("light", 16, "butt")}${moved(t)}`)],
      })),
      {
        yellow: [path(lozenge)],
        navy: [path(lozenge, stroke("navy", 10)), circle(C, C, 40)],
      },
    ),
  );
}

// Quarter rosette: eight round lobes with a dark scalloped rim and a yellow petal in each, around
// a light middle in a dark ring. The lobes sit off the tile edges, two in each quarter.
svg(
  "corner-rosette",
  1000,
  1000,
  merge(
    ...turns(22.5, 8, (t) => ({
      blue: [at(t, circle(0, -320, 125))],
      dark: [
        path("M -108.3 -300.9 A 110 110 0 1 1 108.3 -300.9", `${stroke("dark", 30)}${moved(t)}`),
      ],
      yellow: [at(t, ellipse(0, -330, 38, 75))],
      navy: [
        at(t, ellipse(0, -330, 38, 75, 0, stroke("navy", 8))),
        at(t, circle(0, -472, 18)),
        path("M -123.1 -298.3 A 125 125 0 1 1 123.1 -298.3", `${stroke("navy", 8)}${moved(t)}`),
      ],
    })),
    {
      blue: [circle(C, C, 278)],
      light: [circle(C, C, 210)],
      dark: [circle(C, C, 228, stroke("dark", 28))],
      navy: [circle(C, C, 214, stroke("navy", 10))],
    },
  ),
);

// Eight-point star: two overlapped squares in yellow around a blue ring, with four points
// reaching into the tiles along the diagonals.
{
  const R = 470;
  const star = polygon(starPoints(C, C, 8, R, R * 0.7654));
  const square = (turn) =>
    path(polygon(starPoints(C, C, 4, R, R, turn).filter((_, i) => i % 2 === 0)), stroke("navy", 8));
  const hole = 245;
  const disc = `M ${C - hole} ${C} A ${hole} ${hole} 0 1 0 ${C + hole} ${C} A ${hole} ${hole} 0 1 0 ${C - hole} ${C} Z`;
  svg("corner-khatam", 1000, 1000, {
    blue: [circle(C, C, 205, stroke("blue", 80)), path(polygon(starPoints(C, C, 8, 120, 70)))],
    light: [circle(C, C, 205, stroke("light", 18))],
    dark: [circle(C, C, 40)],
    yellow: [path(`${star} ${disc}`, ' fill-rule="evenodd"')],
    navy: [
      path(star, stroke("navy", 12)),
      square(0),
      square(45),
      circle(C, C, hole, stroke("navy", 10)),
    ],
  });
}

// Camellia knot: eight yellow rings, two in each quarter, that overlap in a lobed blue knot,
// with blue petals fanning out from them.
{
  const d = 200;
  const r = 95;
  const knot = Array.from({ length: 8 }, (_, k) => {
    const a = 22.5 + k * 45;
    const rad = (a * Math.PI) / 180;
    return [C + Math.sin(rad) * d, C - Math.cos(rad) * d];
  });
  const fan = [-34, -17, 0, 17, 34];
  svg(
    "corner-camelia",
    1000,
    1000,
    merge(
      ...turns(45, 4, (t) => ({
        blue: fan.map((a) => at(`${t} rotate(${a})`, ellipse(0, -400, 26, a ? 62 : 72))),
        dark: fan.map((a) =>
          path("M 0 -355 L 0 -450", `${stroke("dark", 10)}${moved(`${t} rotate(${a})`)}`),
        ),
      })),
      {
        blue: [circle(C, C, 240), ...knot.map(([x, y]) => circle(x, y, r))],
        light: knot.map(([x, y]) => circle(x, y, 48)),
        yellow: knot.map(([x, y]) => circle(x, y, r, stroke("yellow", 34))),
        navy: knot.flatMap(([x, y]) => [
          circle(x, y, r + 17, stroke("navy", 6)),
          circle(x, y, r - 17, stroke("navy", 6)),
        ]),
      },
    ),
  );
}

// Lisbon sunburst: a blue ring crossed by a thin double cross along the join, ringed by pointed
// yellow petals with dark tips.
{
  const petal = "M 0 -230 Q 58 -330 0 -430 Q -58 -330 0 -230 Z";
  const tip = "M 0 -395 Q 26 -430 0 -472 Q -26 -430 0 -395 Z";
  const cross = [-55, 55]
    .flatMap((o) => [
      `M ${C + o} ${C - 218} L ${C + o} ${C + 218}`,
      `M ${C - 218} ${C + o} L ${C + 218} ${C + o}`,
    ])
    .join(" ");
  svg(
    "corner-sunflower",
    1000,
    1000,
    merge(
      ...turns(15, 12, (t) => ({
        blue: [path(tip, moved(t))],
        dark: [path(tip, moved(t))],
        yellow: [path(petal, moved(t))],
        navy: [path(petal, `${stroke("navy", 7)}${moved(t)}`)],
      })),
      {
        blue: [circle(C, C, 175, stroke("blue", 100))],
        light: [circle(C, C, 175, stroke("light", 16))],
        navy: [
          circle(C, C, 225, stroke("navy", 8)),
          circle(C, C, 125, stroke("navy", 8)),
          path(cross, stroke("navy", 8, "butt")),
        ],
      },
    ),
  );
}

// Linked rings: a ring around the corner, so four tiles close it, with four yellow petals
// inside on the diagonals.
{
  const petal = "M 0 -80 Q 62 -170 0 -262 Q -62 -170 0 -80 Z";
  svg(
    "corner-rings",
    1000,
    1000,
    merge(
      ...turns(45, 4, (t) => ({
        blue: [at(t, circle(0, -430, 32))],
        yellow: [path(petal, moved(t))],
        navy: [path(petal, `${stroke("navy", 8)}${moved(t)}`)],
      })),
      {
        blue: [circle(C, C, 335, stroke("blue", 70))],
        light: [circle(C, C, 335, stroke("light", 18))],
        navy: [circle(C, C, 370, stroke("navy", 8)), circle(C, C, 300, stroke("navy", 8))],
      },
    ),
  );
}

// Gothic trefoil: three round lobes on a short stem, inset in the top left corner, with a small
// yellow trefoil inside. The lobes meet in the middle of the leaf, so its outline is three arcs
// between the points where they cross.
{
  const T = 500;
  const pointAt = (deg, dist) => {
    const rad = (deg * Math.PI) / 180;
    return [T + Math.cos(rad) * dist, T + Math.sin(rad) * dist];
  };
  const lobes = [45, 165, -75];
  const trefoil = (r) => {
    const arcs = lobes.map((a, i) => {
      const [x0, y0] = pointAt(a - 60, r);
      const [x1, y1] = pointAt(a + 60, r);
      return `${i ? "" : `M ${n(x0)} ${n(y0)} `}A ${r} ${r} 0 1 1 ${n(x1)} ${n(y1)}`;
    });
    return `${arcs.join(" ")} Z`;
  };
  svg("corner-trefoil", 1000, 1000, {
    blue: [path(`M 85 85 L ${T} ${T}`, stroke("blue", 60)), path(trefoil(150)), circle(85, 85, 42)],
    light: lobes.map((a) => circle(...pointAt(a, 170), 62)),
    yellow: [path(trefoil(72))],
    navy: [path(trefoil(150), stroke("navy", 10)), path(trefoil(72), stroke("navy", 8))],
  });
}

// Deco fan: quarter-circle bands that step out from the corner, paint and accent in turn, with
// ribs on the paint bands.
{
  const o = 40;
  const band = (r1, r2) =>
    `M ${o + r1} ${o} L ${o + r2} ${o} A ${r2} ${r2} 0 0 1 ${o} ${o + r2} L ${o} ${o + r1}${r1 ? ` A ${r1} ${r1} 0 0 0 ${o + r1} ${o}` : ""} Z`;
  const bands = [
    [0, 200, "yellow"],
    [250, 420, "blue"],
    [470, 620, "yellow"],
    [670, 900, "blue"],
  ];
  const ribs = bands
    .filter(([, , cls]) => cls === "blue")
    .flatMap(([r1, r2]) =>
      [22.5, 45, 67.5].map((a) => {
        const [dx, dy] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
        return path(
          line([
            [o + dx * (r1 + 24), o + dy * (r1 + 24)],
            [o + dx * (r2 - 24), o + dy * (r2 - 24)],
          ]),
          stroke("dark", 18, "butt"),
        );
      }),
    );
  svg(
    "corner-fan",
    1000,
    1000,
    merge(...bands.map(([r1, r2, cls]) => ({ [cls]: [path(band(r1, r2))] })), {
      dark: ribs,
      navy: bands.map(([r1, r2]) => path(band(r1, r2), stroke("navy", 20))),
    }),
  );
}

// Three berries: two crossed stalks from the corner, each ending in a dark berry, and a third
// berry on the diagonal. The second stalk mirrors the first about the diagonal.
{
  const mirror = (shape) => at("matrix(0 1 1 0 0 0)", shape);
  const half = [
    path(
      "M 560 250 L 150 330 C 90 342 78 400 118 414 C 150 424 166 392 142 378",
      stroke("blue", 36),
    ),
  ];
  const berry = (x, y) => ({ blue: [circle(x, y, 74)], dark: [circle(x, y, 58)] });
  svg(
    "corner-berries",
    1000,
    1000,
    merge(
      { blue: [...half, ...half.map(mirror), path("M 300 300 L 470 470", stroke("blue", 36))] },
      berry(560, 250),
      berry(250, 560),
      berry(480, 480),
    ),
  );
}

// Lacería star: two interlaced square straps make an eight-point star in accent on a paint
// field, with four straps running out along the diagonals. The straps are bare glaze between
// outlines, and each strap passes over and under the other in turn.
{
  const s = 300;
  const w = 44;
  const k = s * (Math.SQRT2 - 1);
  const field = 480;
  const reach = field * Math.SQRT2 - w / 2;
  const turn = (a, [x, y]) => {
    const rad = (a * Math.PI) / 180;
    return [x * Math.cos(rad) - y * Math.sin(rad), x * Math.sin(rad) + y * Math.cos(rad)];
  };
  const place = (points) => points.map(([x, y]) => [C + x, C + y]);
  const square = (h) => [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];
  const diamond = (h) => square(h).map((p) => turn(45, p));
  // Each strap with the crossings where it passes under the other one.
  const straps = [
    {
      outline: square,
      under: [
        [k, -s],
        [s, k],
        [-k, s],
        [-s, -k],
      ],
    },
    {
      outline: diamond,
      under: [
        [-k, -s],
        [s, -k],
        [k, s],
        [-s, k],
      ],
    },
  ];
  const segments = (verts) => verts.map((a, i) => [a, verts[(i + 1) % verts.length]]);
  const distance = (p, verts) =>
    Math.min(
      ...segments(verts).map(([a, b]) => {
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const t = Math.max(
          0,
          Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)),
        );
        return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
      }),
    );
  // The outlines of both edges of each strap, broken where the strap passes under.
  const edges = [];
  straps.forEach(({ outline, under }, i) => {
    const over = straps[1 - i].outline(s);
    for (const h of [s - w / 2, s + w / 2]) {
      const points = segments(outline(h)).flatMap(([a, b]) => {
        const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
        return Array.from({ length: steps }, (_, j) => [
          a[0] + ((b[0] - a[0]) * j) / steps,
          a[1] + ((b[1] - a[1]) * j) / steps,
        ]);
      });
      // A diagonal strap leaves the star tip, so the outline does not close the tip.
      const opensTip = ([x, y]) =>
        Math.abs(Math.abs(x) - Math.abs(y)) < (w / 2) * Math.SQRT2 &&
        Math.abs(x) + Math.abs(y) > 2 * s;
      const keep = points.map(
        (p) =>
          (!under.some((u) => Math.hypot(p[0] - u[0], p[1] - u[1]) < 1.5 * w) ||
            distance(p, over) > w / 2) &&
          !opensTip(p),
      );
      const first = keep.indexOf(false);
      let run = [];
      for (let j = 0; j <= points.length; j++) {
        const index = (first + j) % points.length;
        if (keep[index]) run.push(points[index]);
        else {
          if (run.length > 1) edges.push(run);
          run = [];
        }
      }
    }
  });
  const outer = s + w / 2;
  const tip = outer * Math.SQRT2;
  const diagonals = [45, 135, 225, 315];
  const runs = diagonals.flatMap((a) =>
    [-w / 2, w / 2].map((x) => [turn(a, [x, w / 2 - tip]), turn(a, [x, -reach])]),
  );
  const strips = diagonals.map((a) =>
    polygon(
      place(
        [
          [-w / 2, -tip],
          [w / 2, -tip],
          [w / 2, -reach],
          [0, -reach - w / 2],
          [-w / 2, -reach],
        ].map((p) => turn(a, p)),
      ),
    ),
  );
  const octagon = (r) => starPoints(C, C, 8, r, r, 22.5).filter((_, i) => i % 2 === 0);
  // The star stays clear of the strap outlines by `clear`.
  const clear = 10;
  const r = s - w / 2 - clear;
  const point = Math.SQRT2 * (outer + clear) - r;
  const tips = Array.from({ length: 8 }, (_, j) =>
    polygon(
      place(
        [
          [r, -r],
          [point, -r],
          [r, -point],
        ].map((p) => turn(j * 45, p)),
      ),
    ),
  );
  svg("corner-laceria", 1000, 1000, {
    blue: [
      path(
        [
          polygon(place(square(field))),
          polygon(starPoints(C, C, 8, tip, outer * Math.hypot(1, Math.SQRT2 - 1))),
          ...strips,
        ].join(" "),
        ' fill-rule="evenodd"',
      ),
      ...[...edges, ...runs].map((points) => path(line(place(points)), stroke("blue", 12))),
    ],
    yellow: [path(polygon(octagon(r / Math.cos(Math.PI / 8)))), ...tips.map((d) => path(d))],
  });
}

// Winged leaf: two C-scrolls mirrored about the diagonal, each with a pointed accent leaf, and a
// small accent square on the diagonal.
{
  const scroll = {
    blue: [
      path(
        "M 190 110 C 300 30 470 30 570 90 C 660 145 650 270 560 285 C 495 295 465 235 505 205",
        stroke("blue", 58),
      ),
    ],
    dark: [circle(505, 205, 32)],
    yellow: [ellipse(360, 185, 105, 38, 14)],
    navy: [ellipse(360, 185, 105, 38, 14, stroke("navy", 14))],
  };
  const mirror = (layers) =>
    Object.fromEntries(
      Object.entries(layers).map(([cls, shapes]) => [
        cls,
        shapes.map((shape) => at("matrix(0 1 1 0 0 0)", shape)),
      ]),
    );
  const box = polygon([
    [140, 55],
    [225, 140],
    [140, 225],
    [55, 140],
  ]);
  svg(
    "corner-winged",
    1000,
    1000,
    merge(scroll, mirror(scroll), {
      yellow: [path(box)],
      navy: [path(box, stroke("navy", 14))],
    }),
  );
}

// Lobed medallion: a cartouche band with four lobes centred on the join, so each tile shows one
// lobe that ends in a cusp, with a bud inside it.
{
  const d = 240;
  const lobes = [45, 135, 225, 315].map((a) => {
    const rad = (a * Math.PI) / 180;
    return [Math.sin(rad) * d, -Math.cos(rad) * d];
  });
  const outline = (r, cusp) =>
    polygon(
      Array.from({ length: 360 }, (_, deg) => {
        const rad = (deg * Math.PI) / 180;
        const [ux, uy] = [Math.sin(rad), -Math.cos(rad)];
        let rho = 0;
        for (const [lx, ly] of lobes) {
          const b = ux * lx + uy * ly;
          const disc = b * b - (lx * lx + ly * ly - r * r);
          if (disc >= 0) rho = Math.max(rho, b + Math.sqrt(disc));
        }
        const off = Math.abs((deg % 90) - 45);
        rho = Math.max(rho, cusp * (1 - off / 30));
        return [C + ux * rho, C + uy * rho];
      }),
    );
  const outer = outline(190, 480);
  const inner = outline(145, 410);
  const buds = turns(45, 4, (t) => ({
    blue: [
      path("M 0 -120 L 0 -215", `${stroke("blue", 16)}${moved(t)}`),
      at(t, ellipse(-38, -205, 17, 48, -40)),
      at(t, ellipse(38, -205, 17, 48, 40)),
    ],
    yellow: [at(t, ellipse(0, -290, 42, 72))],
    navy: [at(t, ellipse(0, -290, 42, 72, 0, stroke("navy", 7)))],
  }));
  svg(
    "corner-medallion",
    1000,
    1000,
    merge({ blue: [path(`${outer} ${inner}`, ' fill-rule="evenodd"')] }, ...buds, {
      navy: [path(outer, stroke("navy", 8)), path(inner, stroke("navy", 8))],
    }),
  );
}

// Pinwheel: a paint and an accent triangle in each quarter, turned around the corner.
{
  const g = 30;
  const R = 450;
  const gap = 18;
  svg(
    "corner-pinwheel",
    1000,
    1000,
    merge(
      ...turns(0, 4, (t) => {
        const blade = polygon([
          [g + gap, -g],
          [R, -g],
          [R, gap - R],
        ]);
        const other = polygon([
          [g, -g - gap],
          [g, -R],
          [R - gap, -R],
        ]);
        return {
          blue: [path(blade, moved(t))],
          yellow: [path(other, moved(t))],
          navy: [
            path(blade, `${stroke("navy", 8)}${moved(t)}`),
            path(other, `${stroke("navy", 8)}${moved(t)}`),
          ],
        };
      }),
    ),
  );
}

// ---------- Centre figures: 1000 x 1000, drawn upright in the middle of a tile.

// A tulip head with its foot at (cx, by), s tall: two paint side petals behind an accent middle
// petal.
function tulipHead(cx, by, s) {
  const sides = [-1, 1].map((k) =>
    lensPath(cx + k * 0.2 * s, by - 0.46 * s, 0.92 * s, 0.4 * s, k * 24),
  );
  const lights = [-1, 1].map((k) =>
    lensPath(cx + k * 0.25 * s, by - 0.5 * s, 0.6 * s, 0.13 * s, k * 24),
  );
  const middle = (extra) => ellipse(cx, by - 0.5 * s, 0.22 * s, 0.5 * s, 0, extra);
  return {
    blue: sides.map((d) => path(d)),
    light: lights.map((d) => path(d)),
    dark: sides.map((d) => path(d, stroke("dark", n(0.03 * s)))),
    yellow: [middle()],
    navy: [
      middle(stroke("navy", n(0.03 * s))),
      path(`M ${cx} ${n(by - 0.15 * s)} L ${cx} ${n(by - 0.7 * s)}`, stroke("navy", n(0.02 * s))),
    ],
  };
}

// A leaf: a pointed lens with a light vein and an outline.
const leaf = (cx, cy, length, width, rot) => ({
  blue: [path(lensPath(cx, cy, length, width, rot))],
  light: [path(lensPath(cx, cy, length * 0.7, width * 0.3, rot))],
  navy: [path(lensPath(cx, cy, length, width, rot), stroke("navy", 10))],
});

// Dutch tulip: a tulip on a straight stem with two curved leaves, standing on a small mound.
svg(
  "centre-tulip",
  1000,
  1000,
  merge(
    {
      blue: [
        path("M 500 880 L 500 420", stroke("blue", 30)),
        path("M 290 920 C 330 830 420 810 500 810 C 580 810 670 830 710 920 Z"),
      ],
      dark: [
        path("M 390 890 L 405 855 M 500 895 L 500 850 M 610 890 L 595 855", stroke("dark", 14)),
      ],
      navy: [path("M 250 922 L 750 922", stroke("navy", 16))],
    },
    leaf(385, 650, 380, 130, -38),
    leaf(615, 650, 380, 130, 38),
    tulipHead(500, 450, 380),
  ),
);

// Pomegranate: a round fruit with a crown of points and two leaves, and seeds shown through an
// opening in its side.
{
  const [cx, cy, r] = [500, 595, 300];
  // A burst opening: a ragged oval with its edge in small teeth.
  const opening = polygon(
    Array.from({ length: 28 }, (_, k) => {
      const a = (k * 2 * Math.PI) / 28;
      const f = k % 2 ? 0.86 : 1;
      return [cx + Math.sin(a) * 215 * f, cy + 40 - Math.cos(a) * 125 * f];
    }),
  );
  const seeds = [];
  for (const [dy, count] of [
    [-52, 3],
    [0, 4],
    [52, 3],
  ]) {
    for (let k = 0; k < count; k++) {
      seeds.push([cx + (k - (count - 1) / 2) * 64, cy + 40 + dy]);
    }
  }
  const crown = polygon([
    [405, 330],
    [390, 160],
    [448, 235],
    [500, 125],
    [552, 235],
    [610, 160],
    [595, 330],
  ]);
  svg(
    "centre-pomegranate",
    1000,
    1000,
    merge(leaf(290, 245, 290, 110, -60), leaf(710, 245, 290, 110, 60), {
      blue: [path(crown), path(`${circlePath(cx, cy, r)} ${opening}`, holes)],
      light: [
        path(lensPath(cx - 212, cy - 30, 320, 70, 18)),
        path(lensPath(cx + 212, cy - 30, 320, 70, -18)),
      ],
      dark: [path("M 415 305 L 585 305", stroke("dark", 18))],
      yellow: seeds.map(([x, y]) => ellipse(x, y, 24, 20)),
      navy: [
        circle(cx, cy, r, stroke("navy", 12)),
        path(crown, stroke("navy", 10)),
        path(opening, stroke("navy", 12)),
        ...seeds.map(([x, y]) => ellipse(x, y, 24, 20, 0, stroke("navy", 6))),
      ],
    }),
  );
}

// Flower vase: a two-handled vase holding a tulip and two rosettes on curved stems.
{
  const body =
    "M 405 520 L 595 520 L 595 548 L 565 548 C 565 590 590 610 640 640 C 720 690 720 800 610 850 L 590 870 L 625 900 L 375 900 L 410 870 L 390 850 C 280 800 280 690 360 640 C 410 610 435 590 435 548 L 405 548 Z";
  const handles = ["M 440 575 C 330 545 290 610 330 690", "M 560 575 C 670 545 710 610 670 690"];
  svg(
    "centre-vase",
    1000,
    1000,
    merge(
      {
        blue: [
          path("M 500 520 L 500 300", stroke("blue", 22)),
          path("M 470 520 C 450 420 360 380 300 330", stroke("blue", 22)),
          path("M 530 520 C 550 420 640 380 700 330", stroke("blue", 22)),
        ],
      },
      leaf(430, 430, 150, 60, -60),
      leaf(570, 430, 150, 60, 60),
      rosette(290, 300, 135),
      rosette(710, 300, 135),
      tulipHead(500, 320, 260),
      {
        blue: [path(body), ...handles.map((d) => path(d, stroke("blue", 26)))],
        light: [path(lensPath(420, 745, 190, 48, 0)), path(lensPath(580, 745, 190, 48, 0))],
        dark: [
          path("M 365 650 L 635 650", stroke("dark", 16)),
          path("M 330 780 C 420 805 580 805 670 780", stroke("dark", 16)),
        ],
        yellow: [path(polygon(lozenge(500, 720, 38, 52)))],
        navy: [
          path(body, stroke("navy", 10)),
          path(polygon(lozenge(500, 720, 38, 52)), stroke("navy", 8)),
        ],
      },
    ),
  );
}

// Star roundel: two paint rings around an eight-point star with accent dots between its points.
{
  const star = polygon(starPoints(C, C, 8, 330, 160));
  const dots = Array.from({ length: 8 }, (_, k) => {
    const a = ((22.5 + k * 45) * Math.PI) / 180;
    return circle(C + Math.sin(a) * 290, C - Math.cos(a) * 290, 26);
  });
  svg("centre-roundel", 1000, 1000, {
    blue: [
      circle(C, C, 432, stroke("blue", 34)),
      circle(C, C, 375, stroke("blue", 16)),
      path(star),
    ],
    light: [path(polygon(starPoints(C, C, 8, 230, 110)))],
    dark: [circle(C, C, 90)],
    yellow: [circle(C, C, 58), ...dots],
    navy: [path(star, stroke("navy", 10)), circle(C, C, 58, stroke("navy", 8))],
  });
}

// Compass rose: four long main points split light and dark along their axis, four diagonal
// points and eight small ones inside a ring, with an accent centre.
{
  const point = (a, length, half) => {
    const t = `translate(${C} ${C}) rotate(${a})`;
    return {
      left: path(
        polygon([
          [0, 0],
          [0, -length],
          [-half, -half],
        ]),
        moved(t),
      ),
      right: path(
        polygon([
          [0, 0],
          [0, -length],
          [half, -half],
        ]),
        moved(t),
      ),
      whole: path(
        polygon([
          [0, -length],
          [half, -half],
          [0, 0],
          [-half, -half],
        ]),
        moved(t),
      ),
      outline: path(
        line([
          [-half * 0.6, -half * 0.6],
          [-half, -half],
          [0, -length],
          [half, -half],
          [half * 0.6, -half * 0.6],
        ]),
        `${stroke("navy", 8)}${moved(t)}`,
      ),
    };
  };
  const small = Array.from({ length: 8 }, (_, k) => point(22.5 + k * 45, 260, 34));
  const diagonal = [45, 135, 225, 315].map((a) => point(a, 340, 58));
  const main = [0, 90, 180, 270].map((a) => point(a, 450, 72));
  svg("centre-compass", 1000, 1000, {
    blue: [
      circle(C, C, 300, stroke("blue", 18)),
      ...small.map((p) => p.whole),
      ...diagonal.map((p) => p.whole),
      ...main.map((p) => p.whole),
    ],
    light: main.map((p) => p.left),
    dark: [...diagonal.map((p) => p.right), ...main.map((p) => p.right)],
    yellow: [circle(C, C, 55)],
    navy: [...main.map((p) => p.outline), circle(C, C, 55, stroke("navy", 10))],
  });
}

// Bird on a sprig: a dove facing left, standing on a short sprig with leaves and berries.
{
  const bodyShape =
    "M 215 355 C 215 290 270 250 330 262 C 385 272 405 330 400 380 C 470 380 590 400 690 460 L 905 600 L 870 665 L 690 590 C 620 640 500 660 420 630 C 330 595 290 520 300 450 C 255 440 215 405 215 355 Z";
  const wing =
    "M 420 430 C 520 400 640 430 720 520 C 640 560 520 580 440 540 C 400 510 395 460 420 430 Z";
  const sprig = "M 170 770 C 330 735 600 735 840 760";
  svg(
    "centre-bird",
    1000,
    1000,
    merge(
      { blue: [path(sprig, stroke("blue", 22))] },
      leaf(260, 815, 150, 60, -120),
      leaf(420, 700, 150, 60, 30),
      leaf(650, 805, 150, 60, 120),
      leaf(780, 705, 150, 60, 50),
      {
        blue: [path(bodyShape)],
        light: [path(wing)],
        dark: [
          path("M 480 470 C 560 470 630 500 690 530", stroke("dark", 12)),
          path("M 470 515 C 550 530 610 540 660 548", stroke("dark", 12)),
          path("M 760 560 L 890 630", stroke("dark", 12)),
        ],
        yellow: [
          path(
            polygon([
              [220, 330],
              [150, 360],
              [222, 380],
            ]),
          ),
          circle(330, 750, 22),
          circle(540, 735, 22),
          circle(870, 760, 22),
        ],
        navy: [
          path(bodyShape, stroke("navy", 10)),
          path(wing, stroke("navy", 8)),
          circle(290, 330, 16),
          path("M 470 640 L 455 745 M 560 650 L 570 742", stroke("navy", 14)),
        ],
      },
    ),
  );
}

// Sailing ship: a three-mast ship with a high stern on two wave lines, its sails bare glaze with
// paint outlines and accent flags on the masts.
{
  const hull = "M 130 600 L 640 610 L 650 540 L 870 520 L 840 610 L 770 720 L 240 720 Z";
  const sail = (x, y0, y1, w) =>
    `M ${x - w} ${y0} Q ${x} ${y0 + 25} ${x + w} ${y0} L ${x + w + 10} ${y1} Q ${x} ${y1 + 40} ${x - w - 10} ${y1} Z`;
  const masts = [
    [300, 220, 62],
    [480, 130, 80],
    [670, 200, 66],
  ];
  const sails = masts.flatMap(([x, top, w]) => [
    sail(x, top + 70, top + 200, w),
    sail(x, top + 215, 545, w + 15),
  ]);
  const jib = polygon([
    [110, 560],
    [280, 260],
    [280, 545],
  ]);
  svg("centre-ship", 1000, 1000, {
    blue: [
      path(hull),
      ...sails.map((d) => path(d, stroke("blue", 22))),
      path(jib, stroke("blue", 20)),
      path(line(wave(80, 920, 775, 16, 140)), stroke("blue", 20)),
      path(line(wave(120, 880, 845, 16, 140, Math.PI)), stroke("blue", 20)),
    ],
    light: [190, 290, 390, 490, 590].map((x) => rect(x + 50, 640, 40, 30)),
    dark: [
      path("M 170 615 L 845 615", stroke("dark", 14)),
      path("M 250 700 L 765 700", stroke("dark", 18)),
      rect(690, 560, 140, 34),
    ],
    yellow: masts.map(([x, top]) =>
      path(
        polygon([
          [x, top],
          [x - 110, top + 28],
          [x, top + 56],
        ]),
      ),
    ),
    navy: [
      ...masts.map(([x, top]) => path(`M ${x} ${top} L ${x} 610`, stroke("navy", 14))),
      path("M 135 598 L 60 535", stroke("navy", 12)),
      path(hull, stroke("navy", 10)),
      ...masts.map(([x, top]) =>
        path(
          polygon([
            [x, top],
            [x - 110, top + 28],
            [x, top + 56],
          ]),
          stroke("navy", 6),
        ),
      ),
    ],
  });
}

// Mirrors a shape about the vertical middle line of a 1000-wide figure.
const mirror = (shape) => at("translate(1000 0) scale(-1 1)", shape);
// A heart with its top notch near (cx, cy - 0.25 w) and its point at (cx, cy + 0.5 w), w wide.
function heartPath(cx, cy, w) {
  const p = (x, y) => `${n(cx + x * w)} ${n(cy + y * w)}`;
  return `M ${p(0, -0.25)} C ${p(0.05, -0.45)} ${p(0.5, -0.5)} ${p(0.5, -0.15)} C ${p(0.5, 0.1)} ${p(0.2, 0.3)} ${p(0, 0.5)} C ${p(-0.2, 0.3)} ${p(-0.5, 0.1)} ${p(-0.5, -0.15)} C ${p(-0.5, -0.5)} ${p(-0.05, -0.45)} ${p(0, -0.25)} Z`;
}

// Swallow: a swallow seen from below in flight, with long sickle wings, a forked tail, a light
// belly and an accent throat.
{
  const wing = "M 475 350 C 380 260 200 230 50 320 C 190 350 320 470 465 530 Z";
  const tail = polygon([
    [440, 590],
    [560, 590],
    [670, 900],
    [565, 740],
    [500, 720],
    [435, 740],
    [330, 900],
  ]);
  const body = ellipse(500, 470, 75, 175);
  const head = circle(500, 290, 70);
  svg("centre-swallow", 1000, 1000, {
    blue: [path(wing), mirror(path(wing)), path(tail), body, head],
    light: [ellipse(500, 520, 45, 110)],
    dark: [
      path(lensPath(260, 345, 330, 70, -70)),
      mirror(path(lensPath(260, 345, 330, 70, -70))),
      path("M 500 640 L 500 720", stroke("dark", 18)),
    ],
    yellow: [ellipse(500, 345, 42, 30)],
    navy: [
      path(wing, stroke("navy", 10)),
      mirror(path(wing, stroke("navy", 10))),
      path(tail, stroke("navy", 10)),
      ellipse(500, 470, 75, 175, 0, stroke("navy", 10)),
      circle(500, 290, 70, stroke("navy", 10)),
      circle(470, 270, 13),
      circle(530, 270, 13),
    ],
  });
}

// Barcelos rooster: a rooster facing left on a small mound, with an accent comb, beak and wattle,
// a light wing and accent hearts on its body.
{
  const body =
    "M 250 270 C 250 210 320 190 355 240 L 380 330 C 420 420 520 430 600 400 C 640 300 700 210 800 190 C 905 180 930 320 890 430 C 860 520 800 590 720 620 C 640 690 500 700 420 660 C 320 610 280 520 300 420 C 300 380 260 330 250 300 Z";
  const comb = `${circlePath(255, 205, 36)} ${circlePath(300, 170, 42)} ${circlePath(350, 185, 38)}`;
  const beak = polygon([
    [255, 245],
    [195, 270],
    [255, 290],
  ]);
  const wing = ellipse(530, 520, 125, 78, -12);
  const hearts = [heartPath(530, 515, 80), heartPath(370, 500, 70), heartPath(800, 330, 70)];
  const mound = "M 300 900 C 340 830 420 815 500 815 C 580 815 660 830 700 900 Z";
  svg("centre-rooster", 1000, 1000, {
    blue: [path(body), path(mound)],
    light: [wing],
    dark: [
      path("M 640 410 C 680 310 740 250 820 240", stroke("dark", 24)),
      path("M 680 480 C 730 390 790 350 870 360", stroke("dark", 24)),
      path("M 720 560 C 770 490 820 470 870 470", stroke("dark", 24)),
      path("M 400 880 L 410 850 M 500 885 L 500 845 M 600 880 L 590 850", stroke("dark", 14)),
    ],
    yellow: [path(comb), path(beak), ellipse(262, 320, 22, 36), ...hearts.map((d) => path(d))],
    navy: [
      path("M 470 680 L 455 830 M 560 675 L 570 830", stroke("navy", 16)),
      path("M 405 835 L 470 835 M 545 835 L 615 835", stroke("navy", 14)),
      path(body, stroke("navy", 10)),
      path(comb, stroke("navy", 8)),
      path(beak, stroke("navy", 8)),
      ellipse(530, 520, 125, 78, -12, stroke("navy", 8)),
      ...hearts.map((d) => path(d, stroke("navy", 6))),
      circle(300, 250, 14),
      path("M 270 922 L 730 922", stroke("navy", 16)),
    ],
  });
}

// Sardine: a slightly arched sardine facing left, with a dark back, a light belly, two rows of
// scales and an accent eye and fin.
{
  const body =
    "M 80 520 C 190 400 450 350 630 385 C 710 400 770 430 815 460 L 815 540 C 770 560 710 585 630 600 C 450 635 210 640 80 520 Z";
  const tail = polygon([
    [800, 465],
    [930, 360],
    [890, 500],
    [930, 640],
    [800, 535],
  ]);
  const fin = polygon([
    [430, 392],
    [520, 300],
    [580, 382],
  ]);
  const scales = [];
  for (const [y0, dy] of [
    [480, 0],
    [535, 30],
  ]) {
    for (let x = 340 + dy; x <= 720; x += 60) {
      const y = y0 + (x - 340) * -0.03;
      scales.push(`M ${n(x - 28)} ${n(y)} A 28 28 0 0 0 ${n(x + 28)} ${n(y)}`);
    }
  }
  svg("centre-sardine", 1000, 1000, {
    blue: [path(body), path(tail), path(fin)],
    light: [path("M 250 585 C 420 605 600 585 790 530", stroke("light", 30))],
    dark: [path("M 270 435 C 420 395 600 395 795 470", stroke("dark", 34))],
    yellow: [circle(175, 490, 30), path(lensPath(320, 575, 100, 38, 60))],
    navy: [
      path(body, stroke("navy", 10)),
      path(tail, stroke("navy", 10)),
      path(fin, stroke("navy", 8)),
      ...scales.map((d) => path(d, stroke("navy", 7))),
      path("M 255 435 C 295 490 295 560 250 610", stroke("navy", 12)),
      path("M 82 522 L 140 530", stroke("navy", 10)),
      circle(175, 490, 15),
    ],
  });
}

// Windmill: a post mill with a gabled body on a mound, four lattice sails in an X and an accent
// hub.
{
  const [hx, hy] = [500, 420];
  const house = polygon([
    [430, 470],
    [430, 370],
    [500, 300],
    [570, 370],
    [570, 470],
    [570, 690],
    [430, 690],
  ]);
  const sails = [45, 135, 225, 315].map((a) => {
    const t = `translate(${hx} ${hy}) rotate(${a})`;
    const bars = [-150, -220, -290, -360].map((y) => `M 0 ${y} L 78 ${y}`).join(" ");
    return {
      frame: at(t, rect(0, -400, 78, 310, stroke("blue", 16))),
      bars: at(t, path(`${bars} M 39 -90 L 39 -400`, stroke("blue", 12))),
      arm: at(t, path("M 0 -40 L 0 -410", stroke("navy", 18))),
    };
  });
  const mound = "M 220 900 C 290 800 400 770 500 770 C 600 770 710 800 780 900 Z";
  svg("centre-windmill", 1000, 1000, {
    blue: [path(house), path(mound), ...sails.flatMap((s) => [s.frame, s.bars])],
    light: [rect(470, 520, 60, 50)],
    dark: [rect(470, 610, 60, 80), path("M 300 870 C 400 840 600 840 700 870", stroke("dark", 16))],
    yellow: [circle(hx, hy, 40)],
    navy: [
      path(house, stroke("navy", 10)),
      path("M 470 690 L 420 790 M 530 690 L 580 790 M 500 690 L 500 790", stroke("navy", 14)),
      ...sails.map((s) => s.arm),
      circle(hx, hy, 40, stroke("navy", 10)),
      path("M 200 902 L 800 902", stroke("navy", 16)),
    ],
  });
}

// Anchor: a ring, a stock with round ends, a shank and curved arms with flukes, and an accent
// rope looped around the shank.
{
  const arms = "M 210 600 C 230 760 360 860 500 860 C 640 860 770 760 790 600";
  const fluke = polygon([
    [150, 650],
    [205, 520],
    [275, 640],
    [210, 610],
  ]);
  const rope = "M 470 190 C 320 240 330 430 500 460 C 400 490 400 620 500 650";
  const shank = rect(472, 200, 56, 640);
  const stock = rect(330, 230, 340, 46);
  svg("centre-anchor", 1000, 1000, {
    blue: [
      circle(500, 140, 58, stroke("blue", 32)),
      shank,
      stock,
      circle(330, 253, 33),
      circle(670, 253, 33),
      path(arms, stroke("blue", 50, "butt")),
      path(fluke),
      mirror(path(fluke)),
      circle(500, 860, 46),
    ],
    light: [rect(360, 243, 280, 14)],
    dark: [path("M 500 300 L 500 820", stroke("dark", 16))],
    yellow: [path(rope, stroke("yellow", 30)), mirror(path(rope, stroke("yellow", 30)))],
    navy: [
      circle(500, 140, 74, stroke("navy", 8)),
      circle(500, 140, 42, stroke("navy", 8)),
      path(fluke, stroke("navy", 10)),
      mirror(path(fluke, stroke("navy", 10))),
      rect(472, 200, 56, 640, stroke("navy", 10)),
      rect(330, 230, 340, 46, stroke("navy", 10)),
    ],
  });
}

// A point at radius r and angle a degrees clockwise from up, around (cx, cy).
const polar = (cx, cy, r, a) => {
  const rad = (a * Math.PI) / 180;
  return [cx + Math.sin(rad) * r, cy - Math.cos(rad) * r];
};

// Scallop shell: seven ribs fanning up from a hinge with two ears, each rib ending in a round
// lobe, alternate ribs light, with an accent hinge.
{
  const [hx, hy, r] = [500, 820, 440];
  const angles = [-54, -36, -18, 0, 18, 36, 54];
  const lobe = n(r * Math.sin((9 * Math.PI) / 180));
  let fan = `M ${hx} ${hy}`;
  for (const a of angles) {
    const [x0, y0] = polar(hx, hy, r, a - 9);
    const [x1, y1] = polar(hx, hy, r, a + 9);
    fan += ` L ${n(x0)} ${n(y0)} A ${lobe} ${lobe} 0 0 1 ${n(x1)} ${n(y1)}`;
  }
  fan += " Z";
  const ribs = angles
    .filter((_, k) => k % 2)
    .map((a) => polygon([polar(hx, hy, 90, a), polar(hx, hy, r, a - 5), polar(hx, hy, r, a + 5)]));
  const seams = angles
    .slice(0, -1)
    .map((a) => line([polar(hx, hy, 60, a + 9), polar(hx, hy, r, a + 9)]));
  const ear = polygon([
    [480, 770],
    [310, 800],
    [330, 890],
    [480, 890],
  ]);
  svg("centre-shell", 1000, 1000, {
    blue: [path(fan), path(ear), mirror(path(ear))],
    light: ribs.map((d) => path(d)),
    dark: [
      ...seams.map((d) => path(d, stroke("dark", 12))),
      path("M 340 845 L 470 845", stroke("dark", 12)),
      mirror(path("M 340 845 L 470 845", stroke("dark", 12))),
    ],
    yellow: [circle(hx, hy + 10, 48)],
    navy: [
      path(fan, stroke("navy", 10)),
      path(ear, stroke("navy", 10)),
      mirror(path(ear, stroke("navy", 10))),
      circle(hx, hy + 10, 48, stroke("navy", 8)),
    ],
  });
}

// Grapes: a bunch of round grapes with light highlights under a vine leaf of three lobes and an
// accent tendril.
{
  const grapes = [];
  for (const [y, count] of [
    [400, 3],
    [490, 4],
    [580, 3],
    [670, 2],
    [760, 1],
  ]) {
    for (let k = 0; k < count; k++) grapes.push([500 + (k - (count - 1) / 2) * 112, y]);
  }
  const lobes = [20, 62, 104].map((a, k) => {
    const length = k === 1 ? 300 : 250;
    const [x, y] = polar(540, 330, length / 2, a);
    return leaf(x, y, length, 120, a);
  });
  svg(
    "centre-grapes",
    1000,
    1000,
    merge(...lobes, {
      blue: [
        path("M 500 350 C 500 280 520 220 560 160", stroke("blue", 26)),
        ...grapes.map(([x, y]) => circle(x, y, 56)),
      ],
      light: grapes.map(([x, y]) => circle(x - 18, y - 20, 16)),
      yellow: [
        path("M 490 290 C 400 230 290 250 290 330 C 290 390 370 395 375 340", stroke("yellow", 20)),
        circle(540, 330, 26),
      ],
      navy: grapes.map(([x, y]) => circle(x, y, 56, stroke("navy", 9))),
    }),
  );
}

// Lemon branch: an arched branch with lens leaves along its top and three accent lemons hanging
// from it.
{
  const lemons = [
    [245, 650, -12],
    [500, 720, 0],
    [755, 650, 12],
  ];
  const fruit = lemons.map(([x, y, rot]) => lensPath(x, y, 300, 210, 90 + rot));
  svg(
    "centre-lemons",
    1000,
    1000,
    merge(
      {
        blue: [
          path("M 90 440 C 300 300 700 300 910 440", stroke("blue", 28)),
          ...lemons.map(([x, y]) =>
            path(`M ${x} ${y - 90} L ${x} ${y < 700 ? 370 : 340}`, stroke("blue", 18)),
          ),
        ],
      },
      leaf(170, 310, 210, 85, -35),
      leaf(370, 250, 210, 85, -10),
      leaf(630, 250, 210, 85, 10),
      leaf(830, 310, 210, 85, 35),
      {
        yellow: fruit.map((d) => path(d)),
        navy: fruit.map((d) => path(d, stroke("navy", 10))),
      },
    ),
  );
}

// Cypress: a tall pointed flame with light chevrons up its middle, on a short accent trunk and a
// small base.
{
  const tree =
    "M 500 80 C 570 250 670 460 660 650 C 655 750 585 800 500 800 C 415 800 345 750 340 650 C 330 460 430 250 500 80 Z";
  const chevrons = [];
  for (let y = 220; y <= 700; y += 80) {
    const w = 105 * Math.min(1, ((y - 80) / 560) ** 0.7);
    chevrons.push(
      polygon([
        [500 - w, y + 0.6 * w],
        [500, y],
        [500 + w, y + 0.6 * w],
        [500 + w, y + 0.6 * w + 26],
        [500, y + 26],
        [500 - w, y + 0.6 * w + 26],
      ]),
    );
  }
  const base = polygon([
    [380, 850],
    [620, 850],
    [590, 920],
    [410, 920],
  ]);
  svg("centre-cypress", 1000, 1000, {
    blue: [path(`${tree} ${chevrons.join(" ")}`, holes), path(base)],
    light: [path(lensPath(410, 600, 260, 40, 6))],
    dark: [path("M 400 885 L 600 885", stroke("dark", 14))],
    yellow: [rect(475, 795, 50, 60)],
    navy: [
      path(tree, stroke("navy", 10)),
      ...chevrons.map((d) => path(d, stroke("navy", 6))),
      path(base, stroke("navy", 10)),
      rect(475, 795, 50, 60, stroke("navy", 8)),
    ],
  });
}

// Carnation spray: one stem with a fanned carnation head of five toothed petals over an accent
// calyx, two tulip buds on side stems and two leaves.
{
  const [bx, by] = [500, 400];
  const petals = [-52, -26, 0, 26, 52].map((a) =>
    polygon([
      [bx, by],
      ...[-13, -6.5, 0, 6.5, 13].map((d, k) => polar(bx, by, k % 2 ? 250 : 290, a + d)),
    ]),
  );
  const veins = [-26, 26].map((a) =>
    polygon([polar(bx, by, 60, a), polar(bx, by, 230, a - 5), polar(bx, by, 230, a + 5)]),
  );
  const calyx = polygon([
    [430, 370],
    [570, 370],
    [540, 470],
    [460, 470],
  ]);
  const side = "M 500 700 C 440 640 360 600 330 540";
  svg(
    "centre-spray",
    1000,
    1000,
    merge(
      {
        blue: [
          path("M 500 900 L 500 450", stroke("blue", 28)),
          path(side, stroke("blue", 22)),
          mirror(path(side, stroke("blue", 22))),
        ],
      },
      leaf(400, 790, 230, 90, -55),
      leaf(600, 790, 230, 90, 55),
      tulipHead(330, 560, 200),
      tulipHead(670, 560, 200),
      {
        blue: petals.map((d) => path(d)),
        light: veins.map((d) => path(d)),
        dark: [path(polygon([polar(bx, by, 60, -4), polar(bx, by, 250, 0), polar(bx, by, 60, 4)]))],
        yellow: [path(calyx)],
        navy: [...petals.map((d) => path(d, stroke("navy", 10))), path(calyx, stroke("navy", 10))],
      },
    ),
  );
}

// Sun: a paint disc with an accent middle, between eight straight rays and eight wavy rays.
{
  const straight = polygon([
    [-40, -190],
    [0, -440],
    [40, -190],
  ]);
  const wavy = line(
    Array.from({ length: 21 }, (_, k) => [24 * Math.sin((k / 20) * 3 * Math.PI), -200 - k * 10]),
  );
  const rays = Array.from({ length: 8 }, (_, k) => `translate(${C} ${C}) rotate(${k * 45})`);
  const waves = rays.map((t) => at(`${t} rotate(22.5)`, path(wavy, stroke("blue", 34))));
  svg("centre-sun", 1000, 1000, {
    blue: [...rays.map((t) => path(straight, moved(t))), ...waves, circle(C, C, 190)],
    light: [circle(C, C, 150, stroke("light", 26))],
    dark: rays.map((t) => path("M 0 -200 L 0 -380", `${stroke("dark", 12)}${moved(t)}`)),
    yellow: [circle(C, C, 105)],
    navy: [
      ...rays.map((t) => path(straight, `${stroke("navy", 8)}${moved(t)}`)),
      circle(C, C, 190, stroke("navy", 10)),
      circle(C, C, 105, stroke("navy", 8)),
    ],
  });
}

// Armillary sphere: a meridian ring around an equator, a colure and a small globe, crossed by a
// tilted accent ecliptic band, on a stand with an accent knob.
{
  const [cx, cy, r] = [500, 440, 300];
  const base = polygon([
    [400, 850],
    [600, 850],
    [640, 910],
    [360, 910],
  ]);
  svg("centre-armillary", 1000, 1000, {
    blue: [
      circle(cx, cy, r, stroke("blue", 36)),
      ellipse(cx, cy, r, 85, 0, stroke("blue", 24)),
      ellipse(cx, cy, 85, r, 0, stroke("blue", 24)),
      rect(475, cy + r, 50, 850 - cy - r),
      path(base),
      circle(cx, cy, 60),
    ],
    light: [circle(cx - 18, cy - 18, 22)],
    dark: [path("M 410 880 L 590 880", stroke("dark", 14))],
    yellow: [ellipse(cx, cy, r, 105, -25, stroke("yellow", 46)), circle(cx, cy - r - 40, 30)],
    navy: [
      ellipse(cx, cy, r + 23, 128, -25, stroke("navy", 8)),
      ellipse(cx, cy, r - 23, 82, -25, stroke("navy", 8)),
      circle(cx, cy, 60, stroke("navy", 8)),
      path(`M ${cx} ${cy - r - 10} L ${cx} ${cy - r + 80}`, stroke("navy", 12)),
      circle(cx, cy - r - 40, 30, stroke("navy", 8)),
      path(base, stroke("navy", 10)),
    ],
  });
}

// Crown: a heraldic crown of five points topped by pearls of bare glaze, over a band with accent
// jewels.
{
  const tips = [
    [190, 360],
    [345, 300],
    [500, 240],
    [655, 300],
    [810, 360],
  ];
  const body = polygon([
    [200, 640],
    ...tips.flatMap(([x, y], k) =>
      k
        ? [
            [x - 77.5, 520],
            [x, y],
          ]
        : [[x, y]],
    ),
    [800, 640],
  ]);
  const band = rect(180, 630, 640, 130);
  const jewels = [345, 500, 655].map((x) => polygon(lozenge(x, 695, x === 500 ? 44 : 34, 46)));
  svg("centre-crown", 1000, 1000, {
    blue: [path(body), band],
    light: tips.slice(1, 4).map(([x, y]) => path(lensPath(x, (y + 600) / 2, 560 - y, 34))),
    dark: [path("M 180 650 L 820 650 M 180 742 L 820 742", stroke("dark", 14))],
    yellow: [...jewels.map((d) => path(d)), ...[262, 738].map((x) => circle(x, 695, 22))],
    navy: [
      path(body, stroke("navy", 10)),
      rect(180, 630, 640, 130, stroke("navy", 10)),
      ...jewels.map((d) => path(d, stroke("navy", 8))),
      ...tips.map(([x, y]) => circle(x, y - 42, 38, stroke("navy", 12))),
    ],
  });
}

// Talavera heart: a heart ring holding a rosette, with lens leaves and an accent dot around it.
{
  const heart = heartPath(500, 520, 620);
  const leaves = [
    [445, 255, -50],
    [140, 650, -145],
    [420, 870, -105],
  ];
  svg(
    "centre-heart",
    1000,
    1000,
    merge(
      ...leaves.flatMap(([x, y, rot]) => [
        leaf(x, y, 150, 60, rot),
        leaf(1000 - x, y, 150, 60, -rot),
      ]),
      rosette(500, 535, 185),
      {
        blue: [path(heart, stroke("blue", 60))],
        light: [path(heart, stroke("light", 14))],
        yellow: [circle(500, 255, 28)],
        navy: [circle(500, 255, 28, stroke("navy", 8))],
      },
    ),
  );
}
