import assert from "node:assert/strict";
import { test } from "node:test";
import {
  approach,
  carPose,
  routeTrace,
  crossingTime,
  crest,
  hump,
  merge,
  path,
  pitch,
  receiving,
  sw,
  trackX,
} from "../src/render/alignment.ts";
import { readFileSync } from "node:fs";

test("extra approach time keeps switch crossings synchronized", () => {
  for (const extra of [5, 20, 45, 100]) {
    const duration = 160 + extra;
    const pose = (t) => carPose(0, t, duration, 155, 7, extra);
    let previous = 0;
    for (let t = 0; t <= duration; t += 0.5) {
      assert.ok(pose(t).distance >= previous);
      previous = pose(t).distance;
    }
    for (let row = 0; row < 4; row++) {
      const t = crossingTime(duration, extra, row);
      assert.equal(t, extra + 25 + row * 32);
      assert.ok(Math.abs(pose(t).position.z - sw[2 ** row - 1].z) < 0.01);
    }
  }
});

test("all 256 route pairs turn red exactly at the first wrong switch", () => {
  for (let track = 0; track < 16; track++) {
    for (let destination = 0; destination < 16; destination++) {
      const car = { track, destination, length: 6, distance: 10, height: 1.7 };
      const { green, red } = routeTrace(car, [], 130);
      assert.equal(green[0].z, hump + 13);
      const last = red.at(-1) ?? green.at(-1);
      assert.ok(Math.abs(last.z - 130) < 1e-6);
      assert.equal(last.x, trackX(track));
      if (track === destination) {
        assert.equal(red.length, 0);
        continue;
      }
      let node = 0;
      for (let bit = 8; (track & bit) === (destination & bit); bit >>= 1)
        node = 2 * node + (track & bit ? 2 : 1);
      assert.ok(green.at(-1).distanceTo(sw[node]) < 1e-6);
      assert.ok(red[0].distanceTo(sw[node]) < 1e-6);
    }
  }
});

test("clip both colours at the coupler and the car ahead", () => {
  const car = {
    track: 0,
    destination: 8,
    length: 6,
    distance: 10,
    height: 1.7,
  };
  const blocked = routeTrace(car, [{ ...car, distance: 33 }], 180);
  assert.equal(blocked.green.at(-1).z, hump + 30);
  assert.equal(blocked.red.length, 0);
  const past = routeTrace(
    { ...car, distance: 50 },
    [{ ...car, distance: 75 }],
    180,
  );
  assert.equal(past.green.length, 0);
  assert.ok(past.red[0].z > sw[0].z);
  assert.ok(past.red.at(-1).z < sw[1].z);
  const corrected = routeTrace(
    { ...car, destination: 0, distance: 50 },
    [],
    180,
  );
  assert.equal(corrected.red.length, 0);
  assert.ok(Math.abs(corrected.green.at(-1).z - 180) < 1e-6);
});

test("route begins at the coupler and ends at standing stock or the empty track end", () => {
  for (let track = 0; track < 16; track++) {
    const car = { track, destination: track, length: 8, distance: 12 };
    for (const end of [44, 91, 180]) {
      const trace = routeTrace(car, [car], end).green;
      assert.equal(trace[0].z, hump + 16);
      assert.ok(Math.abs(trace.at(-1).z - end) < 1e-6);
      assert.equal(trace.at(-1).x, trackX(track));
    }
  }
});

test("only the nearest car still on the shared rails blocks the trace", () => {
  const car = { track: 0, destination: 0, length: 6, distance: 10 };
  const ahead = { track: 0, length: 8, distance: 34 };
  const end = (...cars) => routeTrace(car, cars, 180).green.at(-1);
  assert.equal(end({ ...ahead, distance: 70 }, ahead).z, hump + 30);
  assert.equal(end({ ...ahead, track: 8, distance: 42 }).z, hump + 38);
  assert.ok(Math.abs(end({ ...ahead, track: 8, distance: 45 }).z - 180) < 1e-6);
  assert.equal(end({ ...ahead, distance: 15 }), undefined);
  const onBowl = carPose(0, 160, 160, 105, 8);
  assert.ok(
    Math.abs(end({ ...ahead, distance: onBowl.distance }).z - 101) < 1e-6,
  );
});

test("the overlay clears the visible roof and extends again when the track empties", () => {
  const car = { track: 0, destination: 0, length: 6, height: 1.8, distance: 0 };
  const eye = crest.clone().set(trackX(0), 72.18, 550);
  const stop = routeTrace(car, [], 130, { eye, blockerHeight: 2 }).green.at(-1);
  assert.ok(Math.abs(stop.z - 118) < 1e-6);
  const clear = routeTrace(car, [], 180, { eye, blockerHeight: 0 }).green.at(
    -1,
  );
  assert.ok(Math.abs(clear.z - 180) < 1e-6);
});

test("both routes at every turnout diverge through a No. 7 frog", () => {
  for (let i = 0; i < 15; i++) {
    const a = sw[i],
      left = sw[i * 2 + 1],
      right = sw[i * 2 + 2];
    const angle = (b) => {
      const start = path(a, b, 7 / (b.z - a.z)),
        end = path(a, b, 9 / (b.z - a.z));
      return Math.atan2(end.x - start.x, end.z - start.z);
    };
    assert.ok(
      Math.abs(angle(right) - angle(left) - 2 * Math.atan(1 / 14)) < 1e-6,
      "turnout " + i,
    );
    for (let j = 1; j <= 100; j++)
      assert.ok(path(a, left, j / 100).x < path(a, right, j / 100).x);
  }
  for (let i = 1; i < 16; i++)
    assert.ok(trackX(i) - trackX(i - 1) >= pitch - 1e-7);
});

test("smooth tangents and curve radii through the receiving and classification yards", () => {
  let smallest = Infinity;
  function check(a, b, fn) {
    const count = 600;
    const pts = Array.from({ length: count + 1 }, (_, j) =>
      fn(a, b, j / count),
    );
    const slope = (p, q) => (q.x - p.x) / (q.z - p.z);
    assert.ok(Math.abs(slope(pts[0], pts[1]) - a.slope) < 0.0001);
    assert.ok(Math.abs(slope(pts[count - 1], pts[count]) - b.slope) < 0.0001);
    for (let i = 1; i < count; i++) {
      const p = pts[i - 1],
        q = pts[i],
        r = pts[i + 1];
      const area2 = Math.abs(
        (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x),
      );
      if (area2 > 1e-12)
        smallest = Math.min(
          smallest,
          (((p.distanceTo(q) * q.distanceTo(r) * p.distanceTo(r)) /
            (2 * area2)) *
            330) /
            136,
        );
    }
  }
  sw.forEach((p, i) => check(i === 0 ? crest : sw[(i - 1) >> 1], p, path));
  receiving.forEach((p, i) => check(p, merge[i >> 1], approach));
  merge.forEach((p) => check(p, crest, approach));
  assert.ok(smallest > 140, "minimum radius " + smallest + " metres");
  console.log("Tightest sampled curve", smallest.toFixed(1), "m");
});

test("no backward roll or instantaneous changes at the four timed crossings", () => {
  for (const ticks of [140, 144, 147, 150, 154, 157, 160])
    for (let dest = 0; dest < 16; dest++)
      for (const end of [48, 176]) {
        const pose = (t) => carPose(dest, t, ticks, end, 8);
        let last = pose(0);
        assert.equal(last.position.z, hump);
        for (let j = 1; j <= ticks * 2; j++) {
          const p = pose(j / 2);
          assert.ok(p.position.z >= last.position.z);
          assert.ok(Math.abs(p.angle - last.angle) < 0.025);
          last = p;
        }
        assert.ok(Math.abs(last.position.z - end) < 1e-5);
        assert.ok(Math.abs(last.position.x - trackX(dest)) < 1e-5);
        for (const pct of [16, 36, 56, 76]) {
          const t = Math.floor((ticks * pct) / 100);
          const left = pose(t).position.sub(pose(t - 0.01).position);
          const right = pose(t + 0.01).position.sub(pose(t).position);
          assert.ok(left.distanceTo(right) < 0.0002);
        }
      }
});

test("offline fleet includes both detail levels, embedded textures and attribution", () => {
  for (const name of [
    "sd40",
    "gp7",
    "boxcar",
    "tank",
    "hopper",
    "gondola",
    "reefer",
    "flatcar",
  ]) {
    const file = readFileSync(
      new URL("../public/fleet/" + name + ".glb", import.meta.url),
    );
    assert.equal(file.toString("ascii", 0, 4), "glTF");
    const gltf = JSON.parse(
      file.toString("utf8", 20, 20 + file.readUInt32LE(12)),
    );
    assert.deepEqual(
      gltf.nodes.map((n) => n.name),
      ["Detail", "Distance"],
    );
    assert.ok(
      gltf.images.length > 0 && gltf.images.every((i) => i.bufferView != null),
    );
    const info = gltf.asset.extras ?? gltf.extras;
    assert.ok(info.author && info.source && info.license.includes("4.0"));
  }
});
