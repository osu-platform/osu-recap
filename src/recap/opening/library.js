// World units follow the 360-wide story. +Y up, +Z toward the entrance.
export function library(block) {
  const data = [],
    ivory = 0xffefcf,
    white = 0xe6f4ff,
    wine = 0x9e4139,
    dark = 0x492c43,
    gold = 0xffbd49,
    light = 0xffe399,
    sky = 0x548dc7,
    blue = 0x244880;
  function face(a, b, c, d, col, k) {
    for (const p of [a, b, c, a, c, d])
      data.push(
        ...p,
        ((col >> 16) * k) / 255,
        (((col >> 8) & 255) * k) / 255,
        ((col & 255) * k) / 255,
      );
  }
  function box(x, y, z, w, h, l, col, top = w, depth = l) {
    const ring = (y, w, l) =>
      [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ].map(([i, j]) => [x + (i * w) / 2, y, z + (j * l) / 2]);
    const a = ring(y, w, l),
      b = ring(y + h, top, depth);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face(a[i], a[j], b[j], b[i], col, [1, 0.74, 0.68, 0.86][i]);
    }
    face(...b, col, 1.09);
  }
  function tower(x, z, main = false) {
    let y = main ? 210 : 168;
    const w = main ? 28 : 20;
    box(x, y, z, w, main ? 32 : 10, w, gold);
    if (main) {
      for (const s of [-1, 1]) {
        box(x, y, z + s * 14, 22, 32, 1, blue);
        box(x + s * 14, y, z, 1, 32, 22, sky);
        for (const dx of [-5, 5])
          box(x + dx, y + 2, z + s * 15, block ? 6 : 9, 28, 1, sky);
        if (!block)
          for (let i = 1; i < 4; i++)
            box(x, y + i * 8, z + s * 16, 22, 1, 1, blue);
      }
    }
    y += main ? 32 : 10;
    box(x, y, z, w + 4, 3, w + 4, main ? gold : 0xb77339);
    if (block)
      for (let i = 0; i < 3; i++)
        box(x, y + 3 + 4 * i, z, 20 - i * 6, 4, 20 - i * 6, gold);
    else box(x, y + 3, z, 20, 10, 20, gold, 6, 6);
    box(
      x,
      y + 13,
      z,
      block ? 4 : 3,
      main ? 26 : 19,
      block ? 4 : 3,
      gold,
      block ? 4 : 0.3,
      block ? 4 : 0.3,
    );
  }
  box(0, 0, 0, 196, 36, 156, dark);
  box(0, 36, 0, 196, 120, 156, ivory);
  box(0, 156, 0, 196, 10, 156, wine);
  box(0, 166, 0, 198, 2, 158, white);
  box(0, 168, 0, 90, 40, 78, ivory);
  box(0, 208, 0, 94, 2, 82, white);
  tower(0, 0, true);
  for (const x of [-84, 84])
    for (const z of [-64, 64]) {
      box(x, 32, z, 36, 124, 36, ivory);
      box(x, 156, z, 36, 10, 36, wine);
      box(x, 166, z, 38, 2, 38, white);
      tower(x, z);
    }
  for (let side = 0; side < 4; side++) {
    const lateral = side % 2,
      s = side < 2 ? 1 : -1;
    const panel = (x, y, z, w, h, d, c) =>
      lateral ? box(s * z, y, x, d, h, w, c) : box(x, y, s * z, w, h, d, c);
    function pane(x, y, z, w, h, lit) {
      panel(x, y, z, w, h, 2, blue);
      const step = block ? 8 : 12;
      for (let j = 0; j < h - 2; j += step) {
        let on = lit;
        if (block && j % 24 === 0) on = !lit;
        const n = block ? Math.round(w / 8) : w > 19 ? 3 : 2;
        for (let i = 0; i < n; i++)
          panel(
            x - w / 2 + ((i + 0.5) * w) / n,
            y + j + 1,
            z + 1,
            w / n - (block ? 1.9 : 1),
            Math.min(step - 1, h - j - 2),
            1,
            on
              ? (i + j / step) % 3
                ? gold
                : light
              : (i + j / step) % 3
                ? sky
                : 0x72abe0,
          );
      }
    }
    const r = lateral ? 98 : 78,
      span = lateral ? 28 : 36;
    for (let i = -1; i <= 1; i++)
      pane(i * 26, 172, lateral ? 39 : 45, 20, 31, i === 0);
    for (let i = -2; i <= 2; i++)
      pane(i * span * 0.62, 134, r, span * 0.52, 22, i % 2 === 0);
    panel(0, 32, r + 5, span * 3.25, 92, 12, ivory);
    panel(0, 118, r + 6, span * 3.25, 15, 14, wine);
    panel(0, 133, r + 6, span * 3.3, 2, 15, white);
    for (let i = -2; i <= 2; i++) {
      const outer = Math.abs(i) === 2,
        x = outer ? i * (lateral ? 32 : 42) : i * span,
        z = r + (outer ? 4 : 11),
        w = outer ? 16 : span * 0.75;
      pane(x, 34, z, w, 56, (side + i) % 3 !== 0);
      panel(x, 90, z, w, 6, 2, wine);
      pane(x, 96, z, w, 22, i === -1 || i === 2);
      if (outer) pane(x, 136, z, w, 20, false);
      pane(x, 3, r, w, 26, i === 0 || outer);
    }
  }
  box(0, 0, 95, 134, 4, 34, wine);
  for (let i = 0; i < 3; i++) box(0, i * 1.5, 118 - i * 4, 68, 1.5, 5, white);
  for (let i = -2; i <= 2; i++) box(30 * i, 4, 106, 6, 27, 6, wine);
  box(0, 30, 95, 140, 7, 36, wine);
  box(0, 37, 95, 142, 2, 38, white);
  box(0, 32, 113, 128, 1, 1, gold);
  return new Float32Array(data);
}
