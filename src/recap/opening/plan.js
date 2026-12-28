import { facades, firstEntry } from "./facades";
import { m, heights as H, entryOffset } from "./heights";
// Pixel coordinates on the supplied 1246 x 894 overhead plan, north at top.
// Anchor at the centre of the library, excluding its portico.
// Satellite scale bar 30 m / 82 px, chapel–fountain ratio 538 / 560.
export const scale = 0.35 * m,
  X = (x) => (x - 462) * scale,
  Z = (y) => (y - 633) * scale;
export const fountain = [X(821), Z(621)],
  stop = [X(729), Z(758)],
  third = [X(817), Z(511)],
  twenty = [X(895), Z(130)];
export function plan({ box, line, quad, rect, hall, fir, lamp, group }) {
  const ice = 0xbcdaf6,
    snow = 0xeaf5ff,
    shade = 0x94b9de,
    navy = 0x1b3667,
    red = 0xb44a3a,
    cream = 0xffebce;
  const slab = (l, t, r, b, c, y = 0.13) =>
    rect(
      X((l + r) / 2),
      Z((t + b) / 2),
      (r - l) * scale,
      (b - t) * scale,
      c,
      y,
    );
  const way = (w, pts, c = snow, y = 0.26) => {
    for (let i = 2; i < pts.length; i += 2)
      line(
        X(pts[i - 2]),
        Z(pts[i - 1]),
        X(pts[i]),
        Z(pts[i + 1]),
        w * scale,
        c,
        y,
      );
  };
  const area = (pts, c, y = 0.12) => {
    const p = pts.map(([x, z]) => [X(x), y, Z(z)]);
    for (let i = 2; i < p.length; i++) quad(p[0], p[i - 1], p[i], p[0], c);
  };
  const strip = (x1, y1, x2, y2, width, color, h) =>
    area(
      [
        [x1, y1],
        [x2, y2],
        [x2, y2 + width],
        [x1, y1 + width],
      ],
      color,
      h,
    );
  // Road boundary bends south towards the east end of the square.
  for (const [x1, z1, x2, z2] of [
    [85, 704, 362, 728],
    [362, 728, 580, 756],
    [580, 756, 845, 772],
    [845, 772, 1148, 778],
  ]) {
    const pt = (x, z, h) => [X(x), h, Z(z)];
    for (const [a, b, c, h] of [
      [-13, 0, ice, 0],
      [0, 9, snow, 0.15],
      [9, 51, 0x426092, 0.15],
      [51, 63, ice, 0.15],
    ]) {
      strip(x1, z1 + a, x2, z2 + a, b - a, c, h);
    }
    for (const [l, r, c] of [
      [-15, -5, 0x325694],
      [-5, 0, ice],
    ]) {
      quad(
        pt(x1, 12, l),
        pt(x2, 12, l),
        pt(x2, z2 + 63, l),
        pt(x1, z1 + 63, l),
        c,
      );
      quad(
        pt(x1, z1 + 63, l),
        pt(x2, z2 + 63, l),
        pt(x2, z2 + 63, r),
        pt(x1, z1 + 63, r),
        c,
      );
      if (x1 === 85)
        quad(
          pt(x1, 12, l),
          pt(x1, z1 + 63, l),
          pt(x1, z1 + 63, r),
          pt(x1, 12, r),
          c,
        );
      if (x2 === 1148)
        quad(
          pt(x2, 12, l),
          pt(x2, z2 + 63, l),
          pt(x2, z2 + 63, r),
          pt(x2, 12, r),
          c,
        );
      quad(pt(x1, 12, l), pt(x2, 12, l), pt(x2, 12, r), pt(x1, 12, r), c);
    }
    way(2, [x1, z1 + 30, x2, z2 + 30], cream, 0.23);
    for (let x = x1; x < x2 - 10; x += 24)
      for (const d of [19.5, 40.5]) {
        const z = z1 + d + ((x - x1) / (x2 - x1)) * (z2 - z1);
        way(1, [x, z, x + 10, z + 0.6], cream, 0.23);
      }
  }
  for (let i = 0; i < 8; i++)
    slab(810, 782 + i * 5, 831, 784 + i * 5, snow, 0.28);
  // Yards, passages and pedestrian paths.
  for (const pts of [
    [201, 714, 198, 443, 266, 435, 276, 150, 287, 132, 845, 129, 851, 22],
    [110, 164, 108, 136, 273, 129, 273, 52, 290, 43, 380, 30, 850, 23],
    [175, 441, 174, 257, 275, 246],
    [267, 435, 510, 435, 528, 417, 536, 259, 805, 246, 847, 250, 848, 128],
    [622, 255, 623, 416, 635, 426, 749, 426, 763, 414, 764, 250],
    [846, 250, 920, 368, 976, 414, 1105, 412, 1128, 378, 1136, 157],
    [1018, 414, 1022, 764],
    [580, 758, 580, 560, 550, 534, 430, 533, 361, 578, 201, 578],
    [360, 578, 360, 726],
  ]) {
    way(10, pts, 0x7d9eca, 0.19);
  }
  slab(673, 171, 744, 237, shade);
  slab(760, 181, 810, 226, snow);
  slab(771, 197, 790, 216, shade, 0.24);
  slab(861, 398, 941, 428, shade);
  slab(900, 400, 934, 424, ice, 0.24);
  slab(210, 587, 353, 704, shade);
  slab(590, 516, 765, 745, shade);
  slab(870, 524, 1007, 752, shade);
  area(
    [
      [590, 745],
      [1007, 752],
      [1007, 762],
      [590, 748],
    ],
    shade,
  );
  slab(768, 514, 869, 698, snow);
  for (let i = 0; i < 3; i++)
    slab(784 + i * 30, 652, 799 + i * 30, 694, shade, 0.2);
  for (const pts of [
    [580, 574, 1017, 569],
    [582, 624, 769, 625],
    [
      647, 572, 646, 681, 656, 691, 775, 686, 780, 699, 860, 699, 868, 689,
      1014, 692,
    ],
    [671, 625, 727, 573],
    [861, 629, 976, 520],
    [907, 583, 1017, 664],
    [870, 689, 974, 754, 1017, 756],
    [998, 649, 990, 758],
    [804, 699, 804, 769],
    [836, 699, 836, 770],
    [263, 578, 263, 708],
    [198, 637, 361, 637],
    [309, 578, 309, 720],
    [362, 703, 580, 707],
    [404, 735, 434, 706],
    [506, 706, 536, 747],
    [402, 704, 402, 735],
    [527, 704, 527, 744],
  ]) {
    way(5, pts);
  }
  for (let i = 0; i < 16; i++) {
    const p = (a) => [262 + 32 * Math.cos(a), 638 + 32 * Math.sin(a)];
    way(7, [...p((i * Math.PI) / 8), ...p(((i + 1) * Math.PI) / 8)]);
  }
  // Footprints are split only at changes of wing, height or width.
  function wing(l, t, r, b, h, c, roof) {
    hall(
      X((l + r) / 2),
      Z((t + b) / 2),
      (r - l) * scale,
      (b - t) * scale,
      h * m,
      c,
      roof,
    );
  }
  function bridge(l, t, r, b, h = 17) {
    box(
      X((l + r) / 2),
      h - 7,
      Z((t + b) / 2),
      (r - l) * scale,
      7,
      (b - t) * scale,
      0x789dd4,
    );
    box(
      X((l + r) / 2),
      h,
      Z((t + b) / 2),
      (r - l) * scale,
      1,
      (b - t) * scale,
      snow,
    );
  }
  // 13Г, clinic, west block 2 with courtyard, separate east wing and small annex.
  wing(110, 153, 227, 193, 23 / m, 0xe5cfb6);
  group(11);
  wing(181, 262, 222, 429, H.clinic, 0xd3e4eb);
  group(22);
  wing(295, 164, 342, 236, H.two);
  wing(294, 236, 333, 463, H.two);
  wing(333, 270, 427, 312, H.two, 0xcb6251);
  wing(425, 178, 470, 420, H.two);
  wing(423, 160, 473, 178, H.two);
  wing(470, 387, 488, 420, H.two);
  wing(343, 338, 403, 381, H.two);
  bridge(331, 339, 343, 374);
  group(0);
  bridge(294, 463, 326, 507, 20);
  // Building 1 with two returns and the link to the library.
  const ochre = 0xffd5a5;
  group(21);
  wing(215, 506, 394, 543, H.one, ochre, red);
  // Between the chapel axis (263) and the eastern footpath (309).
  const entrance = 287;
  firstEntry(box, quad, X(entrance), Z(543), X(215), X(394));
  group(0);
  way(10, [entrance, 551, entrance, 568, 309, 578]);
  group(21);
  wing(215, 463, 253, 506, H.one, ochre, red);
  wing(358, 461, 394, 506, H.one, ochre, red);
  group(0);
  wing(394, 466, 556, 514, H.link);
  bridge(497, 514, 512, 584, 19);
  way(10, [414, 700, 414, 720, 510, 720, 510, 700]);
  // Chapel and dormitories 1 and 3.
  wing(249, 625, 276, 652, H.chapel * 0.55, 0xffb05a, 0x2566b3);
  for (let i = 0; i < 4; i++)
    box(
      X(262),
      m * H.chapel * (0.55 + i * 0.1125),
      Z(638),
      19 - i * 4,
      m * H.chapel * 0.1125,
      19 - i * 4,
      i < 3 ? 0x2566b3 : 0xffc65d,
    );
  wing(274, 57, 417, 104, H.rearDorm, 0xd28464);
  wing(401, 34, 692, 57, H.rearDorm, 0xd28464);
  wing(417, 57, 680, 76, H.rearDorm, 0xd28464);
  wing(680, 57, 818, 110, H.rearDorm, 0xd28464);
  group(12);
  wing(519, 163, 624, 242, H.gym, 0xc0d5ef);
  group(0);
  // Admissions, technical building, 6 (open west), overhead connection to 3.
  wing(565, 320, 611, 466, H.admissions);
  wing(646, 267, 746, 310, 16 / m, 0xc2c9d6);
  group(26);
  wing(651, 321, 736, 350, H.six);
  wing(686, 350, 736, 379, H.six);
  wing(651, 379, 736, 412, H.six);
  group(0);
  bridge(611, 322, 651, 348, 11);
  bridge(694, 412, 707, 461, 19);
  // Dining hall, dormitory 4 and its narrow link to teaching block 4.
  const facade = facades({ box, quad, rect, group });
  function building(l, t, r, b, height, type, door) {
    facade(X((l+r)/2), Z((t+b)/2), (r-l)*scale, (b-t)*scale, height*m, type, door);
  }
  building(964, 285, 1110, 394, H.canteen, "dining");
  wing(962, 103, 1110, 153, H.dorm4, 0xe6bc98);
  bridge(1027, 153, 1040, 176, 14);
  building(955, 175, 1128, 227, H.four, 4);
  building(861, 32, 922, 231, H.twenty, 20);
  building(922, 167, 955, 231, H.four, "link");
  building(556, 466, 611, 542, H.three, 3);
  building(611, 460, 871, 511, H.three, 3, third[0]);
  building(800, 260, 848, 432, H.three, 3);
  building(800, 432, 841, 460, H.three, 3);
  wing(871, 460, 984, 520, H.auditorium);
  wing(899, 430, 974, 460, H.auditorium);
  group(0);
  const [fx, fz] = fountain;
  for (let i = 0; i < 5; i++) {
    const w = [7, 12, 14, 12, 7][i];
    box(fx, 0, fz + (i - 2) * 2.8, w, 1.4, 2.8, 0x527fb9);
    box(fx, 1.4, fz + (i - 2) * 2.8, w - 1, 0.4, 2.8, 0x8feaff);
  }
  box(fx, 1.8, fz, 3, 2, 3, snow);
  const [sx, sz] = stop;
  box(sx, 0, sz, 32, 10, 1, 0x4875ad);
  for (const dx of [-16, 0, 16]) box(sx + dx, 0, sz, 1, 11, 1, navy);
  box(sx, 10, sz, 34, 1, 7, navy);
  box(sx, 11, sz, 35, 1, 8, snow);
  box(sx, 3, sz + 1, 26, 1, 2, red);
  box(sx + 21, 0, sz, 1, 15, 1, navy);
  box(sx + 21, 12, sz, 6, 7, 1, 0x235bc1);
  box(sx + 21, 13, sz + 0.6, 4, 3, 0.3, cream);
  for (const [px, pz] of [
    [599, 546],
    [636, 543],
    [694, 541],
    [729, 545],
    [618, 595],
    [691, 611],
    [742, 593],
    [676, 649],
    [719, 671],
    [619, 711],
    [747, 722],
    [880, 548],
    [913, 530],
    [976, 587],
    [960, 654],
    [891, 671],
    [919, 735],
    [762, 733],
    [228, 602],
    [289, 672],
    [333, 610],
    [222, 678],
    [172, 230],
    [971, 250],
    [741, 152],
    [356, 140],
    [403, 210],
    [785, 320],
  ]) {
    fir(X(px), Z(pz), 14 + (px % 10));
  }
  for (const i of [-1, 1]) {
    fir(55 * i, 51, 31);
    fir(49 * i, 62, 18);
    fir(i * 34, 67 + entryOffset, 21);
    fir(i * 22, 67 + entryOffset, 30);
    fir(i * 6, 67 + entryOffset, 7.2);
    lamp(i * 50, 53, 11);
  }
  for (const px of [772, 866])
    for (const pz of [559, 694]) lamp(X(px), Z(pz), 11);
}
