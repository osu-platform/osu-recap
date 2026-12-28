import { X, Z } from "./plan";
import { heights, m } from "./heights";

// Roof anchors on the same survey as plan.js. No pins for untracked sites.
export const roofs = {
  1: [X(287), heights.one*m, Z(525)],
  2: [X(315), heights.two*m, Z(305)],
  3: [X(801), heights.three*m, Z(486)],
  4: [X(1060), heights.four*m, Z(201)],
  6: [X(670), heights.six*m, Z(393)],
  16: [X(201), heights.clinic*m, Z(355)],
  ФОЗ: [X(572), heights.gym*m, Z(203)],
  17: [0, heights.main*m, 0],
  20: [X(893), heights.twenty*m, Z(116)],
};

export const smooth = t => {
  const x = Math.max(0, Math.min(1,t));
  return x*x*(3-2*x);
};

export function mapFrame(data, ms, gate, duration) {
  const open = gate ? 1 : smooth(ms/3600);
  // rows are ranked largest first. Reverse only the reveal order, keeping the leader last.
  const visible = data.rows.filter(row => row.id);
  const step = Math.min(155, 1400 / Math.max(1, visible.length-1));
  const last = 3500 + Math.max(0,visible.length-1)*step;
  const labels = gate ? 1-smooth(ms/850) : smooth((ms-3500)/220);
  const reveal = new Map(visible.map((row,i) =>
    [row.id, gate ? 1 : smooth((ms-last+i*step)/220)]));
  // Derive every counter from player time so pause, replay and seeking agree.
  const counts = new Map();
  let sum = 0;
  visible.forEach((row,i) => {
    const t = gate ? 1 : smooth((ms-last+i*step-85)/680);
    const count = Math.round(row.count*t);
    counts.set(row.id,count);
    sum += count;
  });
  // Unassigned entries contribute to the total without a fictitious map pin.
  const unassigned = data.rows.find(row => !row.id)?.count ?? 0;
  sum += Math.round(unassigned*(gate ? 1 : smooth((ms-3585)/(last-3500+680))));
  const close = gate ? smooth((ms-220)/2680) : 0;
  return {
    month:11, previous:11, blend:1, fade:1, flight:1, end:ms >= duration,
    open, close, data, target: gate && roofs[data.gate.id],
    labels, reveal, counts, sum, result: gate ? 1 : smooth((ms-3370)/210),
  };
}

const gateViews = {
  4: [320,.62,.44,.07],
  16: [390,-.56,.52,.06],
  17: [565,.38,.43,-.01],
  20: [475,.63,.36,.065],
  ФОЗ: [285,.23,.49,.055],
};

export function mapPose(start, frame, aspect) {
  const { open, close, target } = frame;
  const yaw = .76, pitch = .91;
  const distance = Math.max(1140, 670/Math.max(.43,aspect));
  const pose = (x,y,z,d,a,b) => [
    x-d*Math.cos(b)*Math.sin(a), y+d*Math.sin(b), z+d*Math.cos(b)*Math.cos(a), a,b,
  ];
  const wide = pose(58, 0, -210, distance, yaw, pitch);
  wide[4] -= .09 + .24 * (aspect-.43);
  const view = start.map((v,i) => v+(wide[i]-v)*open);
  if (!target) return view;
  // Keep the highlighted facade in the gap between the heading and pass.
  const id = frame.data.gate.id;
  const [radius, heading, tilt, offset] = gateViews[id] ?? [340,.32,.49,.055];
  const near = pose(...target, radius, heading, tilt);
  near[4] += offset;
  return view.map((v,i) => v+(near[i]-v)*close);
}

// Same projection as the WebGL vertex shader, including the overscan behind Telegram.
export function positionPins(layer, {eye, yaw, pitch, focal, aspect}) {
  const a = Math.cos(yaw), b = Math.sin(yaw), w = Math.cos(pitch), s = Math.sin(pitch);
  const width = layer.clientWidth;
  const pins = Array.from(layer.children, pin => [pin, pin.offsetWidth]);
  for (const [pin, size] of pins) {
    const [x,y,z] = roofs[pin.dataset.id].map((v,i) => v-eye[i]);
    const forward = a*z-b*x;
    const k = .5*focal/(-w*forward-s*y);
    const cx = .5+k*(a*x+b*z)/aspect;
    const margin = size/2 + 5;
    const shift = Math.min(width-margin, Math.max(margin,cx*width))-cx*width;
    pin.style.setProperty("--shift", shift+"px");
    pin.style.left = 100*cx+"%";
    pin.style.top = (50-100*k*(w*y-s*forward))+"%";
  }
}
