// Dimensions in world units. Front faces south (+z), long side of 20 faces west.
const cream = 0xffe6b9,
  rose = 0xc58572,
  stone = 0x784c50,
  base = 0x54383a;
const snow = 0xeaf5ff,
  glass = 0x527da1,
  gold = 0xffc65d;

export function facades({ box, quad, rect, group }) {
  // Flat details share the campus vertex buffer. Keep the original window IDs
  // for visit lighting and the exact grid used by the teachers' story.
  function block(x, z, w, d, height, type, door) {
    const tower = type === 20,
      dining = type === "dining",
      third = type === 3;
    const floors = tower ? 9 : dining ? 2 : third ? 4 : 5;
    const h = height - 2.6,
      pitch = (h - 2.3) / floors;
    const plinth = third || dining ? 1.3 : pitch + 1.3;
    const wall = tower ? 2 : dining ? 0 : third ? 23 : 24;
    const panes = tower ? 48 : dining ? 8 : wall + 8;
    const front = z + d / 2;
    group(wall);
    rect(x - 5, z - 3, w + 12, d + 7, 0x789fd4, 0.16);
    box(x, 0, z, w, plinth, d, base);
    box(
      x,
      plinth,
      z,
      w,
      h - plinth,
      d,
      tower || type === "link" ? 0xda9062 : cream,
    );
    box(x, h - 1, z, w + 1, 1, d + 1, third ? stone : rose);
    box(x, h, z, w + 2, 1.7, d + 2, snow);
    box(x, h + 1.7, z, w - 3, 0.9, d - 4, 0xb6cdee);

    for (const side of [0, -1, 1]) {
      const span = side ? d : w;
      const count =
        dining && !side
          ? 7
          : tower && side
            ? 17
            : Math.max(1, Math.floor(span / (side ? 12 : third ? 10 : 9)));
      const step = span / count;
      function panel(u, y, width, size, color, offset = 0.18) {
        const point = (a, b) =>
          side
            ? [x + side * (w / 2 + offset), b, z - side * a]
            : [x + a, b, front + offset];
        const l = u - width / 2,
          r = u + width / 2;
        quad(
          point(l, y),
          point(r, y),
          point(r, y + size),
          point(l, y + size),
          color,
          side < 0 ? 0.82 : side ? 0.72 : 0.97,
        );
      }
      if (tower) {
        for (let f = 1; f < floors; f++)
          panel(0, 1.3 + f * pitch, span, 0.96, 0xf3b786);
        if (side === -1) panel(d / 2 - 9, plinth, 18, h - plinth, base, 0.35);
      }
      if (!side && (third || dining)) {
        for (let i = 1; i < count; i++) {
          if (dining || i % 4 === 0 || (door && i >= count - 3))
            panel(i * step - w / 2, 1.3, dining ? 2.6 : 1.65, h - 2.3, rose);
        }
      }
      group(panes);
      for (let i = 0; i < count; i++) {
        const u = (i + 0.5) * step - span / 2;
        if (tower && side === -1 && u > d / 2 - 18) continue;
        for (let f = 0; f < floors; f++) {
          if (!side && f === 0 && door && Math.abs(x + u - door) < 12) continue;
          const y = 1.3 + (f + 0.19) * pitch;
          const tall = !side && door && i >= count - 3 && f === 2;
          const width = dining ? step * 0.45 : third ? 5 : step * 0.49;
          panel(
            u,
            y,
            width,
            (tall ? 0.99 : 0.62) * pitch,
            (i + f) % 4 === 1 ? gold : glass,
            0.42,
          );
          if (!side || (tower && side === -1)) {
            group(wall);
            panel(u, y - 0.18, width + 0.48, 0.24, 0xfff1d6, 0.49);
            panel(u, y, 0.21, (tall ? 0.99 : 0.62) * pitch, 0xfff1d6, 0.5);
            group(panes);
          }
        }
      }
      group(wall);
    }
    if (door) teachingEntry(door, front);
    if (dining) diningEntry(x, front, h);
    if (tower) {
      shaft(x + 3, front, h, 13);
      canopy(x + 5, front, 35, 14, plinth, base);
    }
    if (type === "link") shaft(x + w / 2 - 2, front, h, 9);
  }

  function canopy(x, z, w, d, y, c) {
    for (const sign of [-1, 1])
      box(x + sign * (w / 2 - 1.6), 0, z + d - 1.2, 2, y, 2, c);
    box(x, y, z + d / 2, w, 1.7, d, c);
    box(x, y + 1.7, z + d / 2, w + 0.4, 0.66, d + 0.4, snow);
  }
  function shaft(x, z, h, w) {
    box(x, 0, z + 3, w, h, 7, base);
    box(x, 6, z + 3.1, w + 0.3, h - 7, 7.3, 0x7094a8);
    for (let i = -1; i <= 1; i++)
      box(x + i * w * 0.32, 6, z + 6.85, 0.35, h - 7, 0.4, base);
    for (let y = 6; y < h; y += 4.5)
      box(x, y, z + 3.2, w + 0.6, 0.32, 7.6, base);
    box(x, h, z + 3, w + 1, 1, 8, snow);
  }
  function teachingEntry(x, z) {
    for (let i = 0; i < 4; i++)
      box(x, i * 0.5, z + 6 - i * 0.6, 75, 0.5, 12 - i * 1.2, stone);
    canopy(x, z, 72, 8, 9, stone);
    canopy(x, z, 32, 8.6, 10, stone);
    box(x, 2, z + 0.8, 26, 8, 1.6, base);
    for (let i = -2; i <= 2; i++)
      box(x + i * 4.8, 2, z + 1.8, 4, 6.8, 0.5, 0x263552);
    box(x, 10, z + 8.65, 30, 1.8, 0.4, stone);
    entrySign(quad, x, 10.1, z + 8.94, 19, 3);
  }
  function diningEntry(x, z, h) {
    box(x, h - 2, z, 98, 2.7, 1.6, rose);
    box(x, h - 1, z, 24, 2.6, 2, rose);
    box(x, h + 1.6, z, 24, 0.5, 2, snow);
    canopy(x, z, 61, 6, 6, 0xc59488);
    box(x, 0, z + 3, 24, 8, 6, cream);
    box(x, 8, z + 3, 25, 1.2, 7, rose);
    box(x, 9.2, z + 3, 25, 0.5, 7, snow);
    box(x, 0, z + 6, 6, 6, 1, base);
    box(x, 6.4, z + 6.2, 13, 1.36, 0.6, 0x193a83);
    box(x - 20, 6.28, z + 6, 9, 1, 0.6, base);
    for (const sign of [-1, 1]) {
      box(x + sign * 7, 1.6, z + 6, 4.6, 4, 0.5, glass);
      box(x + sign * 8, 0, z + 8, 2, 1.6, 2, 0xcebbad);
      box(x + sign * 8, 1.6, z + 8, 2.6, 0.68, 2.6, snow);
      box(x + sign * 19, 0, z + 5, 1.5, 6, 1.5, 0xe3b3a5);
    }
  }
  return block;
}

// Small letters are flat runs, so the two signs need no textures or draw calls.
function entrySign(quad, x, y, z, width, number) {
  const sign = document.createElement("canvas");
  sign.width = 160;
  sign.height = 14;
  const pen = sign.getContext("2d");
  pen.font = "bold 13px Arial";
  pen.textAlign = "center";
  pen.fillText("УЧЕБНЫЙ КОРПУС №" + number, 80, 13, 158);
  const pixels = pen.getImageData(0, 0, 160, 14).data;
  for (let row = 0; row < 14; row++) {
    const top = y + (14 - row) * 0.11;
    let start = -1;
    for (let col = 0; col <= 160; col++) {
      const ink = col < 160 && pixels[4 * (160 * row + col) + 3] > 100;
      if (ink && start < 0) start = col;
      if (!ink && start >= 0) {
        const l = x + (start - 80) * width / 160;
        const r = x + (col - 80) * width / 160;
        quad([l, top, z], [r, top, z], [r, top - .11, z], [l, top - .11, z], 0xffda85);
        start = -1;
      }
    }
  }
}

export function firstEntry(box, quad, x, z, left, right) {
  // Thin granite cladding sits behind the original ground-floor windows.
  box((left + right) / 2, 0, z, right - left, 7.9, .55, stone);
  box(x, 2, z + 1.5, 21, 7.7, 3, 0x37292c);
  for (const side of [-1, 1]) {
    box(x + side * 11, 0, z + 2, 2.2, 9.7, 4.5, stone);
    for (let i = 0; i < 3; i++)
      box(x + side * (3.8 + i * 2.55), 3.2, z + 3.1, 2.4, 3.7, .3, 0x527488);
    box(x + side * 1.17, 2.1, z + 3.2, 2.14, 4.8, .4, 0x192631);
    box(x + side * .32, 4, z + 3.48, .13, 1.1, .2, 0xe7d2a7);
  }
  for (let i = -3; i <= 3; i++)
    box(x + i * 2.85, 7.1, z + 3.1, 2.68, 1.85, .3, 0x7796a5);
  box(x - 3.8, 5.85, z + 3.4, 1.8, 1, .2, 0x244a84);
  box(x, 9.3, z + 3.5, 27, 2.3, 7, stone);
  box(x, 11.6, z + 3.5, 27.3, .46, 7.3, snow);
  // The shared box primitive has no bottom. Close the soffit above the doors.
  quad([x - 13.5, 9.3, z], [x + 13.5, 9.3, z],
    [x + 13.5, 9.3, z + 7], [x - 13.5, 9.3, z + 7], 0x422c2a);
  entrySign(quad, x, 9.65, z + 7.12, 18, 1);
  for (let i = 0; i < 6; i++) {
    const depth = 11 - i * .86;
    box(x, i * .35, z + depth / 2, 23, .35, depth, i % 2 ? stone : 0x976762);
    for (const side of [-1, 1]) {
      box(x + side * 12, 0, z + depth - .43, 2, 1 + i * .35, .86, stone);
      box(x + side * 12, 1 + i * .35, z + depth - .43, 2, .22, .86, snow);
    }
  }
}
