// World coordinates (x, height, z), then heading and downward tilt in radians.
// Keep angles unwrapped. Shared tangents carry velocity through every waypoint.
const route = [
  [-15, 112, 424, .039, -.06],
  [185, 183, 330, -.402, .10],
  [337, 276, 180, -.77, .505],
  [373, 390, 58, -.86, .90],
  [280, 408, -35, -.49, 1.01],
  [118, 331, 32, .07, .811],
  [-32, 305, 255, .34, .435],
  [-164, 352, 565, .387, .222],
];

export function flight(start, progress) {
  // Ease only the ends, keeping the middle of the journey moving.
  const ramp = .15;
  const edge = Math.min(progress, 1-progress);
  const d = (edge < ramp ? edge*edge/(2*ramp) : edge-ramp/2) / (1-ramp);
  const position = (progress < .5 ? d : 1-d) * route.length;
  const i = Math.min(route.length-1, Math.floor(position));
  const t = position-i;
  const at = n => n <= 0 ? start : route[Math.min(n, route.length)-1];
  const a = at(i-1), b = at(i), c = at(i+1), e = at(i+2);
  return b.map((v, k) => v + (c[k]-v)*t*t*(3-2*t) +
    .5*t*(1-t)*((1-t)*(c[k]-a[k]) - t*(e[k]-v)));
}
