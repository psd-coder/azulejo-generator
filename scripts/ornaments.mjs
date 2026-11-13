// Draws the tiled borders and the corner motifs into source/ornaments/. Run it with
// `node scripts/ornaments.mjs` after a change, and it writes every file again. Each ornament is
// one block below, built from the shape helpers. AGENTS.md lists the rules that the drawings
// follow.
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
