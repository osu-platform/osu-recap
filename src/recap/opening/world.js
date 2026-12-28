import { m, elevation, depth, entryOffset } from "./heights";
import { plan } from "./plan";
import { library } from "./library";
const snow = 0xeaf5ff,
  shade = 0x9dbfe9,
  path = 0xffe6be,
  navy = 0x1b3667,
  red = 0xb44a3a,
  gold = 0xffc65d,
  cream = 0xffebce,
  glass = 0x4875ad;
export function world() {
  const vertices = [];
  let group = 0;
  function quad(a, b, c, d, color, k = 1) {
    for (const p of [a, b, c, a, c, d])
      vertices.push(
        ...p,
        ((color >> 16) * k) / 255,
        (((color >> 8) & 255) * k) / 255,
        ((color & 255) * k) / 255,
        group,
      );
  }
  function box(x, y, z, w, h, d, c) {
    const ring = (y) =>
      [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ].map(([i, j]) => [x + (i * w) / 2, y, z + (j * d) / 2]);
    const a = ring(y),
      b = ring(y + h);
    if (h)
      for (let i = 0; i < 4; i++) {
        let j = (i + 1) % 4;
        quad(a[i], a[j], b[j], b[i], c, [0.97, 0.6, 0.66, 0.77][i]);
      }
    quad(...b, c, 1.04);
  }
  function line(x, z, X, Z, w, c = path, y = 0.22) {
    const f = w / 2 / Math.hypot(X - x, Z - z),
      a = (Z - z) * f,
      b = (x - X) * f;
    quad(
      [x + a, y, z + b],
      [X + a, y, Z + b],
      [X - a, y, Z - b],
      [x - a, y, z - b],
      c,
    );
  }
  const rect = (x, z, w, d, c = shade, y = 0.1) => box(x, y, z, w, 0, d, c);
  function fir(x, z, h) {
    const saved = group;
    group = 4;
    line(x, z, x - h * 0.68, z - h * 0.2, h * 0.33, 0x779ecc, 0.31);
    group = 5;
    box(x, 0, z, 2, h * 0.4, 2, navy);
    for (let i = 0; i < 4; i++) {
      const w = h * (0.49 - 0.107 * i),
        y = h * (0.12 + i * 0.21);
      group = 6;
      box(x, y, z, w, h * 0.13, w, i % 2 ? 0x205486 : 0x193d70);
      group = 7;
      box(
        x,
        y + h * 0.13,
        z,
        w * 0.88,
        h * 0.105,
        w * 0.88,
        i === 0 ? 0xc1e1ff : snow,
      );
    }
    group = saved;
  }
  function lamp(x, z, h) {
    const saved = group;
    group = 9;
    box(x, 0, z, 1.6, h, 1.6, navy);
    box(x, h, z, 4, 6, 4, gold);
    box(x, h + 1, z, 3, 4, 4.2, 0xffedb5);
    box(x, h + 6, z, 6, 1, 6, navy);
    box(x, h + 7, z, 4, 1, 4, snow);
    rect(x, z, 8, 7, 0xffdc99, 0.36);
    group = saved;
  }
  function hall(x, z, w, d, height, c = cream, roof = 0x5977a4) {
    const h = height - 2.6;
    rect(x - 5, z - 3, w + 12, d + 7, 0x789fd4, 0.16);
    box(x, 0, z, w, 1.3, d, navy);
    box(x, 1.3, z, w, h - 1.3, d, c);
    box(x, h - 1, z, w + 1, 1, d + 1, roof);
    box(x, h, z, w + 2, 1.7, d + 2, snow);
    box(x, h + 1.7, z, w - 3, 0.9, d - 4, 0xb6cdee);
    const saved = group;
    group = 8 + saved;
    const n = Math.floor(w / 10),
      floors = Math.max(1, Math.floor(height / (3 * m) + 0.05)),
      pitch = (h - 2.3) / floors;
    for (let f = 0; f < floors; f++) {
      const y = 1.3 + (f + 0.19) * pitch;
      for (let j = 0; j < n; j++)
        box(
          x - w / 2 + ((j + 0.5) * w) / n,
          y,
          z + d / 2,
          5,
          0.62 * pitch,
          1,
          (j + f) % 4 === 1 ? gold : glass,
        );
      for (const s of [-1, 1])
        for (let i = 5; i < d; i += 12)
          box(
            x + (s * w) / 2,
            y,
            z - d / 2 + i,
            1,
            0.62 * pitch,
            5,
            (i + f) % 5 ? glass : gold,
          );
    }
    group = saved;
  }
  plan({
    box,
    line,
    quad,
    rect,
    hall,
    fir,
    lamp,
    group: (n) => {
      group = n;
    },
  });
  group = 3;
  const lib = library(true);
  // first.js emits 30 vertices per box. Keep its silhouette, replace the panes and porch.
  const stride = 30 * 6;
  for (let b = 0; b < lib.length - 12 * stride; b += stride) {
    const rgb = lib.slice(b + 3, b + 6);
    const color = Array.from(rgb).reduce(
      (n, f) => 256 * n + Math.round(f * 255),
      0,
    );
    if (
      b >= 56 * stride &&
      [0x244880, 0x548dc7, 0x72abe0, 0xffbd49, 0xffe399].includes(color)
    )
      continue;
    for (let i = b; i < b + stride; i += 6) {
      let x = lib[i],
        y = lib[i + 1],
        z = lib[i + 2];
      if (b >= 56 * stride && y >= 118 && y <= 135) {
        if (Math.abs(x) > 109) x = Math.sign(x) * 109.5;
        if (Math.abs(z) > 89) z = Math.sign(z) * 89.5;
      }
      if (y >= 255 && Math.abs(x) <= 2 && Math.abs(z) <= 2) {
        x *= 0.59;
        z *= 0.59;
      }
      vertices.push(
        x * 0.56,
        elevation(y),
        z * depth,
        lib[i + 3],
        lib[i + 4],
        lib[i + 5],
        group,
      );
    }
  }
  for (let side = 0; side < 4; side++) {
    const lateral = side % 2,
      s = side < 2 ? 1 : -1,
      r = lateral ? 98 : 78,
      span = lateral ? 28 : 36;
    function panes(x, z, w, start, end, count, lit) {
      const cols = w > 19 ? 3 : 2;
      function panel(dx, y, width, h, offset, color) {
        const thick = offset < 0.3 ? 2 : 0.58;
        const u = (x + dx) * (lateral ? depth : 0.56);
        const v =
          s *
          ((z + 2.5) * (lateral ? 0.56 : depth) -
            0.85 +
            offset -
            (thick - 0.58) / 2);
        const size = width * (lateral ? depth : 0.56);
        box(
          lateral ? v : u,
          y,
          lateral ? u : v,
          lateral ? thick : size,
          h,
          lateral ? size : thick,
          color,
        );
      }
      const y = elevation(start),
        dy = (elevation(end) - y) / count;
      panel(0, y, w, count * dy, 0.18, 0x453c35);
      for (let row = 0; row < count; row++)
        for (let j = 0; j < cols; j++) {
          const on = row === 0 || row === 3 ? lit : !lit;
          group = 25;
          panel(
            ((j + 0.5) / cols - 0.5) * w,
            y + row * dy + 0.48,
            w / cols - 1.05,
            dy - 0.72,
            0.56,
            on
              ? (j + row) % 3
                ? gold
                : 0xffe399
              : (j + row) % 3
                ? glass
                : 0x72abe0,
          );
          group = 3;
        }
    }
    panes(0, 14, 22, 210, 242, 5, false);
    for (let i = -1; i <= 1; i++)
      panes(i * 26, lateral ? 45 : 39, 20, 172, 203, 2, i === 0);
    for (let i = -2; i <= 2; i++) {
      panes(i * span * 0.62, r, span * 0.52, 134, 156, 2, i % 2 === 0);
      const edge = Math.abs(i) === 2,
        x = edge ? i * (lateral ? 32 : 42) : i * span,
        z = r + (edge ? 4 : 11),
        w = edge ? 16 : span * 0.75;
      if (lateral && i === -2) {
        // Stairwell at the north end of each side. Its openings face the park and the chapel.
        const wall = (dx, y, width, h, off, c) =>
          box(
            s * (102 * 0.56 + off),
            y,
            (x + dx) * depth,
            0.62,
            h,
            width * depth,
            c,
          );
        wall(0, elevation(32), 34, elevation(156) - elevation(32), 0.14, cream);
        for (const level of [37, 50, 63, 76, 89, 102, 136, 146]) {
          wall(0, elevation(level), 20, 4.7, 0.52, 0xa27d62);
          wall(0, elevation(level), 19, 3.8, 0.89, 0x594857);
          wall(3, elevation(level), 7, 1.8, 1.2, 0x21395e);
        }
        for (let j = -2; j <= 2; j++)
          wall(j * 4, elevation(119), 2.3, 4.6, 0.6, navy);
        panes(x, r, w, 3, 29, 2, false);
        continue;
      }
      panes(x, z, w, 34, 90, 5, (side + i) % 3 !== 0);
      panes(x, z, w, 96, 118, 2, i === -1 || i === 2);
      if (edge) panes(x, z, w, 136, 156, 2, false);
      panes(x, r, w, 3, 29, 2, i === 0 || edge);
    }
  }
  const entryStart = vertices.length;
  const granite = 0x8e443c,
    shadow = 0x49293a,
    brass = 0xe6ac52;
  // Raised terrace with lateral access and a short flight at the doors.
  box(0, 0, 55, 73, 4.8, 20, granite);
  box(0, 4.8, 55, 73, 0.3, 20, 0xbc7055);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++)
      box(
        s * (37 + i * 0.91),
        0,
        56,
        0.92,
        5.1 - i * 0.62,
        8,
        i % 2 ? granite : 0x9b5145,
      );

    for (let i = 0; i < 9; i++) {
      const x = s * (17.8 + i * 1.52);
      box(x, 5.1, 62, 0.42, 2.88, 0.5, granite);
      box(x, 5.45, 62, 0.72, 1.15, 0.72, 0xaa5944);
      box(x, 7.3, 62, 0.72, 0.44, 0.72, 0xaa5944);
    }
    box(s * 24, 7.99, 62, 14, 0.36, 1, 0xc17b59);
    box(s * 24, 5.25, 62, 14, 0.3, 1, shadow);
  }
  for (let i = 0; i < 3; i++) {
    box(0, 5.1 + i * 0.36, 54 - i * 0.82, 14, 0.36, 1.1, 0xb36a51);
    box(0, 5.35 + i * 0.36, 54.55 - i * 0.82, 14, 0.1, 0.15, 0xe5ab75);
  }
  box(0, 5.1, 50.28, 68, 22, 0.86, shadow);
  for (const s of [-1, 1]) box(s * 33.8, 5.1, 47.5, 2.4, 21.3, 6.6, granite);
  // Tall recessed panes, thin mullions. Stone surrounds the door up to the transom.
  for (let i = -2; i <= 2; i++) {
    const x = i * 12;
    for (let j = 0; j < 6; j++)
      for (let n = -1; n <= 1; n++) {
        if (Math.abs(x + n * 3.1) < 12 && j < 3) continue;
        box(
          x + n * 3.1,
          5.28 + j * 3.54,
          50.89,
          2.92,
          3.32,
          0.2,
          j === 5
            ? 0x29304d
            : j < 2
              ? 0xa57452
              : (j + n + i) % 3
                ? 0x49547a
                : 0x74667a,
        );
      }
    if (i) box(x + Math.sign(i) * 6, 5.1, 50.92, 2.3, 21.6, 0.9, granite);
  }
  box(0, 5.1, 51, 22, 11.1, 0.42, 0x793939);
  box(0, 5.1, 51.25, 8.7, 10.75, 0.15, shadow);
  for (const s of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      box(
        s * 5.2,
        5.15 + j * 2.7,
        51.35,
        1.96,
        2.65,
        0.34,
        j === 2 ? 0xb17060 : 0x9b503f,
      );
      box(
        s * 9,
        5.15 + j * 2.7,
        51.35,
        3.1,
        2.65,
        0.41,
        j === 2 ? 0xaa675a : 0x8e4538,
      );
    }
    box(s * 6.83, 5.17, 51.25, 1.04, 10.7, 0.1, 0x424469);
    box(s * 6.83, 10.6, 51.34, 1, 3.6, 0.1, 0x8c88a0);
  }
  box(0, 6.1, 51.45, 7.8, 9.52, 0.42, 0xae6529);
  box(0, 13.7, 51.72, 7.1, 1.64, 0.18, cream);
  for (const s of [-1, 1]) {
    box(s * 1.8, 6.18, 51.76, 3.48, 7.32, 0.24, 0xffcb61);
    for (let i = 0; i < 4; i++) {
      box(s * 1.8, 6.47 + i * 1.76, 51.92, 2.85, 1.46, 0.11, 0xc07b2a);
      box(s * 1.8, 6.57 + i * 1.76, 52.01, 2.65, 1.23, 0.1, 0xffbd4b);
    }
    box(s * 0.46, 9.4, 52.13, 0.21, 1.28, 0.19, shadow);
  }
  box(5.3, 10.4, 51.64, 1.6, 1.1, 0.1, navy);
  for (let i = -2; i <= 2; i++) {
    const x = i * 15.8;
    box(x, 5.1, 62, 2.86, 21.4, 3.24, granite);
    box(x, 22.9, 62, 2.89, 3.6, 3.26, shadow);
    box(x, 26, 62, 3.16, 0.33, 3.45, brass);
    box(x, 5.1, 62, 3.14, 0.42, 3.55, shadow);
  }
  box(0, 26.35, 55, 72, 4.35, 22, granite);
  box(0, 26.28, 55, 72, 0.19, 22.15, brass);
  box(0, 26.18, 55, 71.8, 0.12, 21.75, shadow);
  for (let i = -3; i <= 3; i++) box(i * 8, 26.1, 57, 1.25, 0.1, 1.25, cream);
  box(0, 30.73, 55, 72, 0.43, 22.15, snow);
  for (let i = -4; i <= 4; i++) box(i * 8, 31.16, 64, 0.13, 1, 0.13, navy);
  box(0, 32.16, 64, 65, 0.14, 0.14, navy);
  // Rasterise the university lettering once into runs of gold geometry on the canopy.
  const sign = document.createElement("canvas");
  sign.width = 840;
  sign.height = 36;
  const pen = sign.getContext("2d");
  pen.font = "bold 31px Arial";
  pen.textAlign = "center";
  pen.fillText("ОРЕНБУРГСКИЙ ГОСУДАРСТВЕННЫЙ УНИВЕРСИТЕТ", 420, 30, 820);
  const pixels = pen.getImageData(0, 0, 840, 36).data;
  for (let y = 0; y < 36; y++) {
    let start = -1;
    for (let i = 0; i <= 840; i++) {
      const on = i < 840 && pixels[(y * 840 + i) * 4 + 3] > 108;
      if (on && start < 0) start = i;
      if (!on && start >= 0) {
        const l = (start - 420) * 0.082,
          r = (i - 420) * 0.082,
          h = 30.03 - y * 0.084;
        quad(
          [l, h, 66.06],
          [r, h, 66.06],
          [r, h - 0.085, 66.06],
          [l, h - 0.085, 66.06],
          0xffda85,
        );
        start = -1;
      }
    }
  }
  for (let i = entryStart + 2; i < vertices.length; i += 7)
    vertices[i] += entryOffset;
  return new Float32Array(vertices);
}
