import { stamp } from "../core/time.ts";
import { daylight } from "./daylight.js";

const order = [
  "opening", "campus-time", "entrances", "crossing", "familiar-gate",
  "longest-day", "shortest", "weekday", "rhythm", "dawn", "early",
  "study", "quiz", "teachers", "sport", "single", "gap", "presence",
  "subject-presence", "streak", "grades", "year-pass",
];

export function previewOrder(pages) {
  const rank = new Map(order.map((id, index) => [id, index]));
  return pages.slice().sort((a, b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length));
}

// [x, height, z, heading, tilt] in the same world space as flight.js.
export const panorama = [-120, 166, 525, .34, -.095];
const square = [383, 73, 91, -.33, .11];
const gradesEnd = [311, 339, 824, -.20, .09];
const routes = {
  shortest: [panorama, [-233, 52, 184, .29, .034]],
  weekday: [[-340, 475, 390, .67, .51], [334, 534, 435, -.33, .54]],
  dawn: [[435, 23, 164, -1.28, -.09], [347, 20, 156, -1.17, -.08]],
  study: [[-105, 69, 108, -.19, .053], [-118, 49, 65, -.24, .025]],
  quiz: [[275, 61, -106, .62, -.04], [322, 70, -142, .46, .01]],
  sport: [[177, 107, -201, -.38, .26], [64, 80, -191, .18, .17]],
  single: [[230, 34, 52, .54, -.013], [265, 26, 13, .44, -.045]],
  gap: [[365, 165, 201, -.21, .49], [204, 129, 154, .61, .39]],
  presence: [[501, 111, 58, -.93, .26], square],
  "subject-presence": [square, [196, 74, 84, .64, .12]],
  grades: [[535, 262, 422, -.65, .115], gradesEnd],
  "year-pass": [gradesEnd, [393, 405, 1220, -.20, .12]],
};

export function campusFrame({ id, durationMs }, elapsed, winter, event) {
  if (event && !event.sceneDate) return event;
  const route = routes[id];
  const frame = { ...winter };
  if (event?.sceneDate) {
    const { sceneDate, sceneClock } = event;
    frame.previous = frame.month = Number(sceneDate.slice(5, 7)) - 1;
    frame.light = daylight(sceneDate, stamp(sceneDate + "T" + (sceneClock || "00:00")));
    frame.move = 1;
    frame.sceneDate = sceneDate;
  }
  if (!route) return frame;
  const [from, to] = route;
  const t = Math.max(0, Math.min(1, elapsed / durationMs));
  const progress = id === "shortest" ? 1 - (1 - t) ** 16 : t * t * (3 - 2 * t);
  return {
    ...frame,
    end: t === 1,
    camera(_pose, aspect) {
      const pose = progress === 1 ? [...to] : from.map((value, i) => value + (to[i] - value) * progress);
      // Pull back along the optical axis on narrow screens.
      const distance = Math.max(0, .46 - aspect) * 210 * (id === "shortest" ? progress : 1);
      pose[0] -= Math.sin(pose[3]) * distance;
      pose[2] += Math.cos(pose[3]) * distance;
      return pose;
    },
  };
}
