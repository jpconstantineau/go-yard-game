import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bowl,
  endOfYard,
  carPose,
  trackMotion,
} from "../src/render/alignment.ts";

const unit = (endOfYard - bowl) / 33000;
const car = { Length: 1650 };
const length = car.Length * unit;
const train = Array(19).fill(car);
const near = (a, b) =>
  assert.ok(Math.abs(a - b) < 1e-6, `${a} differs from ${b}`);

test("arrival follows the last car through coupling and stops in its own slot", () => {
  const at = (age) => {
    const coupled = age >= 2;
    const motion = trackMotion(
      { LastVisit: 1000, Departed: train, Used: coupled ? car.Length : 0 },
      1000 + age * 20,
      unit,
    );
    const front = coupled
      ? motion.head
      : carPose(0, 120 + age * 20, 160, motion.clearTo - length / 2, length)
          .position.z +
        length / 2;
    return { front, tail: endOfYard + motion.offset - train.length * length };
  };
  let last = at(0);
  for (let tick = 1; tick <= 14 * 80; tick++) {
    const now = at(tick / 80);
    assert.ok(now.front <= now.tail + 1e-6, "overtook at " + tick);
    assert.ok(
      now.front >= last.front - 1e-6 && now.front <= endOfYard + 1e-6,
      "rolled back or overshot",
    );
    if (tick > 2 * 80 && tick < 10 * 80)
      near(now.front - last.front, now.tail - last.tail);
    last = now;
  }
  near(at(2 - 1e-7).front, at(2).front);
  near(last.front, endOfYard);
});

test("the new cut follows as a unit with no jump at pickup or at the end of the animation", () => {
  const departed = [...train, { Length: 1500 }];
  const oldLength = 19 * 1650 + 1500;
  const at = (age, Used = 0) =>
    trackMotion({ LastVisit: 0, Departed: departed, Used }, age * 20, unit);
  near(at(0).clearTo, endOfYard - oldLength * unit);
  for (const age of [0, 2, 4, 7, 10, 12, 15.99, 16, 18]) {
    const cut = at(age, 1650 + 1500);
    near(cut.clearTo, at(age).head - (1650 + 1500) * unit);
    if (age < 16)
      assert.ok(cut.head <= endOfYard + cut.offset - oldLength * unit + 1e-6);
  }
  near(at(15.99).head, at(16).head);
  near(at(16).head, endOfYard);
  near(
    trackMotion({ LastVisit: 0, Departed: null, Used: 1650 }, 30, unit).clearTo,
    endOfYard - length,
  );
});
