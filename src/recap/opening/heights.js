// Metres. The accepted library width (223 source units) sets the scene scale.
export const m = (223 * 0.56) / 48;
export const heights = {
  one: 12,
  two: 9,
  three: 12,
  auditorium: 6,
  four: 12,
  six: 15,
  clinic: 15,
  rearDorm: 15,
  dorm4: 6,
  gym: 6,
  canteen: 6,
  chapel: 10,
  admissions: 5,
  link: 15,
  twenty: 30, // provisional: ten storeys at 3 m
  main: 38.45,
  upper: 36.25,
  spire: 12.1,
};
export const top = heights.main + heights.upper + heights.spire;
export const depth = (42.8 * m) / 183;
export const entryOffset = 91.5 * (depth - 0.56);
export function elevation(y) {
  if (y <= 134) return (m * heights.main * y) / 134;
  if (y <= 257) return m * (heights.main + (heights.upper * (y - 134)) / 123);
  return m * (heights.main + heights.upper + (heights.spire * (y - 257)) / 24);
}
