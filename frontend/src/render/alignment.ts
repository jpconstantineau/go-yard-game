import { Vector3 } from "three";
import type { Track } from "../../bindings/yardmaster/models";

// Two 8-track groups, service roads between cuts of four. 136 drawing units
// represent the 330 m bowl. Track centres within each cut are 14 ft apart.
export const pitch = (14 * 0.3048 * 136) / 330;
export const trackX = (i: number) =>
  (Math.floor(i / 4) - 1.5) * 11 + ((i % 4) - 1.5) * pitch;
export const endOfYard = 180,
  bowl = 44,
  hump = -174,
  reception = -253;
const post = (x: number, z: number, slope = 0) =>
  Object.assign(new Vector3(x, 0, z), { slope });
type Point = ReturnType<typeof post>;
export const crest = post(0, hump);
export const sw = [
  post(0, -134),
  post(-5.6, -77, -0.105),
  post(5.6, -77, 0.105),
  post(-14.3, -27, -0.056),
  post(-5.5, -27),
  post(5.5, -27),
  post(14.3, -27, 0.056),
  ...Array.from({ length: 8 }, (_, i) =>
    post((trackX(i * 2) + trackX(i * 2 + 1)) / 2, 15),
  ),
  ...Array.from({ length: 16 }, (_, i) => post(trackX(i), bowl)),
];
export const leadX = (i: number) => (i - 1.5) * 2.48;

// Integrate smooth heading ramps. Each arm reaches half the No. 7 frog
// angle, runs tangent through the crossing, then eases onto its next heading.
const ramp = (u: number) => u * u * u * (1 - u * 0.5);
const toe = 7,
  frog = 9;
export function path(a: Point, b: Point, f: number) {
  const span = b.z - a.z;
  const d = f * span,
    z = a.z + d;
  const delta = b.x - a.x;
  if (delta === 0 && a.slope === 0 && b.slope === 0)
    return new Vector3(a.x, 0, z);
  if (d <= 0) return new Vector3(a.x + a.slope * d, 0, z);
  if (d >= span) return new Vector3(b.x + b.slope * (d - span), 0, z);
  const sign = Math.sign(delta / span - a.slope);
  const branch = Math.tan(Math.atan(a.slope) + sign * Math.atan(1 / 14));
  const start =
    a.x +
    a.slope * d +
    (branch - a.slope) * (d <= toe ? toe * ramp(d / toe) : d - toe / 2);
  if (d <= frog) return new Vector3(start, 0, z);
  const x0 = a.x + (a.slope * toe) / 2 + branch * (frog - toe / 2);
  // Terminate the final curve early so the bowl has a straight approach.
  const len = b.z === bowl ? (2 * (b.x - x0)) / branch : span - frog;
  const u = Math.min((d - frog) / len, 1);
  const remainder = b.x - x0 - (len * (branch + b.slope)) / 2;
  const x =
    x0 +
    len * (branch * u + (b.slope - branch) * ramp(u)) +
    remainder * u ** 3 * (10 - 15 * u + 6 * u * u);
  return new Vector3(x, 0, z);
}

// Sample the same rail centreline by distance for both wheel trucks. The
// table is built once per physical segment, shared by all sixteen routes.
class Segment {
  samples: Vector3[] = [];
  lengths = [0];
  constructor(a: Point, b: Point) {
    for (let i = 0; i <= 256; i++) {
      const p = path(a, b, i / 256);
      if (i)
        this.lengths.push(
          this.lengths[i - 1] + p.distanceTo(this.samples[i - 1]),
        );
      this.samples.push(p);
    }
  }
  get length() {
    return this.lengths[256];
  }
  at(distance: number) {
    let lo = 0,
      hi = 256;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.lengths[mid] < distance) lo = mid;
      else hi = mid;
    }
    return this.samples[lo]
      .clone()
      .lerp(
        this.samples[hi],
        (distance - this.lengths[lo]) / (this.lengths[hi] - this.lengths[lo]),
      );
  }
}
const legs = sw.map(
  (p, i) => new Segment(i === 0 ? crest : sw[(i - 1) >> 1], p),
);
const routes = Array.from({ length: 16 }, (_, dest) => {
  const sections = Array.from(
    { length: 5 },
    (_, i) => legs[((16 + dest) >> (4 - i)) - 1],
  );
  const stations = [0];
  for (const leg of sections) stations.push(stations.at(-1)! + leg.length);
  return { sections, stations };
});
function pointAt(dest: number, distance: number) {
  const { sections, stations } = routes[dest];
  for (let i = 0; i < sections.length; i++)
    if (distance < stations[i + 1])
      return sections[i].at(distance - stations[i]);
  return new Vector3(trackX(dest), 0, bowl + distance - stations[5]);
}

type RollingPosition = {
  track: number;
  destination: number;
  distance: number;
  length: number;
  height: number;
};

// The first different rail section starts at the switch where the routes part.
function sharedDistance(track: number, other: number) {
  const { sections, stations } = routes[track];
  const split = sections.findIndex(
    (leg, i) => leg !== routes[other].sections[i],
  );
  return split < 0 ? Infinity : stations[split];
}

function traceRange(track: number, start: number, end: number) {
  const points: Vector3[] = [];
  if (end <= start) return points;
  // Sample curves by distance and always include both exact endpoints.
  const fanEnd = Math.min(routes[track].stations[5], end);
  for (let d = start; d < fanEnd; d += 2) points.push(pointAt(track, d));
  if (end > fanEnd) points.push(pointAt(track, Math.max(start, fanEnd)));
  points.push(pointAt(track, end));
  return points;
}

// Distances are comparable only along the common prefix of two routes.
// A car straddling a turnout blocks both branches until its rear clears.
export function routeTrace(
  car: RollingPosition,
  moving: RollingPosition[],
  clearToZ: number,
  view?: { eye: Vector3; blockerHeight: number },
) {
  const { stations } = routes[car.track];
  const start = car.distance + car.length / 2;
  let end = stations[5] + clearToZ - bowl;
  let height = view?.blockerHeight ?? 0;
  for (const other of moving) {
    if (other.distance <= car.distance) continue;
    const rear = other.distance - other.length / 2;
    if (rear < end && rear <= sharedDistance(car.track, other.track)) {
      end = rear;
      height = other.height;
    }
  }
  // An overlay has no depth buffer. Clip the hidden part of the rail
  // where the sight line meets the roof or side of the car ahead.
  if (view && height && end > start) {
    const rear = pointAt(car.track, end);
    const tangent = rear
      .clone()
      .sub(pointAt(car.track, end - 1))
      .normalize();
    const sight = view.eye.clone().sub(rear);
    const along = Math.max(0, sight.dot(tangent));
    const across = Math.abs(sight.x * tangent.z - sight.z * tangent.x);
    const roof = height / Math.max(0.01, sight.y - 0.18 - height);
    const side = 0.66 / Math.max(0.01, across - 0.66);
    end -= along * Math.min(roof, side);
  }
  const split = sharedDistance(car.track, car.destination);
  return {
    green: traceRange(car.track, start, Math.min(end, split)),
    red: traceRange(car.track, Math.max(start, split), end),
  };
}

// The pickup frees logical capacity immediately, but the next cut still has
// to follow the outgoing rear coupler. Derive both positions from the same
// clock so pausing, resuming and replaying need no extra animation state.
export function trackMotion(
  track: Pick<Track, "LastVisit" | "Departed" | "Used">,
  tick: number,
  unit: number,
) {
  const age = (tick - track.LastVisit) / 20;
  const departing = age >= 0 && age < 16;
  const offset = departing ? age ** 1.8 * 1.71 : 0;
  let head = endOfYard;
  if (departing && track.Departed?.length) {
    const length =
      track.Departed.reduce((sum, car) => sum + car.Length, 0) * unit;
    // Open a little daylight between cuts without pushing an approaching
    // car backwards at pickup. Match the train's speed once the gap opens.
    const gap = Math.min(0.7, offset / 2);
    const remaining = length + gap - offset;
    // Ease out over the last car length. The approach and stop have
    // matching speeds at each end of this quadratic braking section.
    const brake = Math.min(5, length / 2);
    if (remaining >= brake) head -= remaining;
    else if (remaining > -brake) head -= (remaining + brake) ** 2 / (4 * brake);
  }
  return { departing, offset, head, clearTo: head - track.Used * unit };
}

export function crossingTime(duration: number, extra: number, row: number) {
  return extra + Math.floor(((duration - extra) * (16 + row * 20)) / 100);
}

export function carPose(
  dest: number,
  elapsed: number,
  duration: number,
  endZ: number,
  length: number,
  extra = 0,
) {
  const { stations } = routes[dest];
  // Match integer crossing ticks in Rolling.crossing(), including faster levels.
  const times = [
    0,
    ...[0, 1, 2, 3].map((row) => crossingTime(duration, extra, row)),
    duration,
  ];
  const row = Math.min(4, times.filter((t) => elapsed >= t).length - 1);
  const i = Math.max(0, row),
    dt = times[i + 1] - times[i];
  const u = Math.min(1, Math.max(0, (elapsed - times[i]) / dt));
  const d0 = stations[i],
    d1 = i === 4 ? stations[5] + endZ - bowl : stations[i + 1];
  const velocity = (k: number) => {
    const speed = [0, 265, 265, 230, 200, 0][k] / (duration - extra);
    return k === 1 ? Math.min(speed, (1.5 * stations[1]) / times[1]) : speed;
  };
  // Cubic distance, with shared derivatives across the switch points.
  const d =
    d0 +
    (d1 - d0) * u * u * (3 - 2 * u) +
    dt * u * (1 - u) * ((1 - u) * velocity(i) - u * velocity(i + 1));
  const front = pointAt(dest, d + length * 0.34),
    rear = pointAt(dest, d - length * 0.34);
  const angle = Math.atan2(front.x - rear.x, front.z - rear.z);
  return { position: front.lerp(rear, 0.5), angle, distance: d };
}

export const receiving = [0, 1, 2, 3].map((i) => post(leadX(i), reception));
export const merge = [post(-2.48, -223), post(2.48, -223)];
export function approach(a: Point, b: Point, f: number) {
  const p = path(post(b.x, -b.z), post(a.x, -a.z), 1 - f);
  p.z *= -1;
  return p;
}
export function receivingPose(i: number, z: number, length: number) {
  const a = receiving[i],
    b = merge[i >> 1];
  const at = (s: number) => {
    if (s < a.z) return new Vector3(a.x, 0, s);
    if (s < b.z) return approach(a, b, (s - a.z) / (b.z - a.z));
    return approach(b, crest, (s - b.z) / (crest.z - b.z));
  };
  const front = at(z + length * 0.34),
    rear = at(z - length * 0.34);
  const angle = Math.atan2(front.x - rear.x, front.z - rear.z);
  return { position: front.lerp(rear, 0.5), angle };
}
