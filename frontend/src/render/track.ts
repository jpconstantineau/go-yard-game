import * as T from "three";
import { mat, Parts, pi, v, generator } from "./materials";
import type { Yard } from "../../bindings/yardmaster/models";

import {
  sw,
  path,
  trackX,
  crest,
  receiving,
  merge,
  hump,
  approach,
} from "./alignment";
export * from "./alignment";
export const shopX = -73;
// Sweep a bevelled ballast shoulder and continuous rail profiles along each spline.
// Texture coordinates follow arc length to keep the stone scale through curves.
class Strips {
  positions: number[] = [];
  uv: number[] = [];
  indices: number[] = [];
  constructor(
    public profile: [number, number][],
    public material: T.Material,
    public repeat: number,
  ) {}
  section(
    x: number,
    z: number,
    angle: number,
    along: number,
    first: boolean,
    dx = 0,
  ) {
    const count = this.profile.length;
    for (let j = 0; j < count; j++) {
      const [lateral, h] = this.profile[j],
        i = this.positions.length / 3;
      this.positions.push(
        x + (lateral + dx) * Math.cos(angle),
        h,
        z - (lateral + dx) * Math.sin(angle),
      );
      this.uv.push(j / (count - 1), along / this.repeat);
      if (!first && j)
        this.indices.push(i - count - 1, i - 1, i, i - count - 1, i, i - count);
    }
  }
  finish(world: T.Scene) {
    const geo = new T.BufferGeometry();
    geo.setAttribute(
      "position",
      new T.Float32BufferAttribute(this.positions, 3),
    );
    geo.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, this.material);
    mesh.receiveShadow = true;
    world.add(mesh);
  }
}
export function permanentWay(world: T.Scene) {
  const bed = new Strips(
    [
      [-1.119, 0.002],
      [-0.721, 0.046],
      [-0.59, 0.078],
      [0, 0.077],
      [0.59, 0.078],
      [0.721, 0.046],
      [1.119, 0.002],
    ],
    mat.stone,
    2.52,
  );
  const web = new Strips(
    [
      [-0.037, 0.097],
      [-0.037, 0.103],
      [-0.009, 0.115],
      [-0.009, 0.154],
      [0.009, 0.154],
      [0.009, 0.115],
      [0.037, 0.103],
      [0.037, 0.097],
    ],
    mat.oxidized,
    0.87,
  );
  const crown = new Strips(
    [
      [-0.019, 0.138],
      [-0.019, 0.153],
      [-0.013, 0.162],
      [0.013, 0.162],
      [0.019, 0.153],
      [0.019, 0.138],
    ],
    mat.running,
    1,
  );
  const fixtures = new Parts(world, 2048);
  const rand = generator(11381);
  function line(a: T.Vector3, b: T.Vector3, branch = false) {
    const n = a.x === b.x ? 1 : 192;
    let length = 0,
      sleeper = 0,
      previous = a;
    const points = [];
    for (let j = 0; j <= n; j++) {
      const point = (u: number) =>
        branch
          ? path(a as typeof crest, b as typeof crest, u)
          : a.x !== b.x
            ? approach(a as typeof crest, b as typeof crest, u)
            : a.clone().lerp(b, u);
      const p = point(j / n),
        d = point(j / n + 0.0001);
      const angle = Math.atan2(d.x - p.x, d.z - p.z);
      const step = p.distanceTo(previous);
      length += step;
      points.push({ p, angle, length });
      bed.section(p.x, p.z, angle, length, j === 0);
      if (j > 0)
        while (sleeper < length) {
          const pos = previous.clone().lerp(p, 1 - (length - sleeper) / step);
          const merging = a.x !== b.x && !branch;
          const shared =
            (branch && sleeper < 12) || (merging && b.z - pos.z < 12);
          const slope = (a as typeof crest).slope ?? 0;
          const offset = merging
            ? pos.x - b.x
            : pos.x - a.x - slope * (pos.z - a.z);
          const width = shared ? 1.21 + 2 * Math.abs(offset) : 1.154;
          if (!shared || offset <= 0) {
            const tieAngle = shared ? Math.atan(slope) : angle;
            fixtures.put(
              "box",
              "tie",
              shared ? pos.x - offset : pos.x,
              0.074,
              pos.z,
              0.109,
              0.055,
              width,
              rand() > 0.5 ? 0x967358 : 0x705c4c,
              tieAngle + pi / 2 + (rand() - 0.5) * 0.025,
            );
            if ((pos.z > 106 && pos.z < 225) || Math.abs(pos.z - sw[0].z) < 8)
              for (const s of [-1, 1]) {
                fixtures.put(
                  "box",
                  "trim",
                  pos.x + 0.302 * s * Math.cos(angle),
                  0.102,
                  pos.z - 0.302 * s * Math.sin(angle),
                  0.175,
                  0.018,
                  0.094,
                  0x51463a,
                  angle,
                );
                fixtures.put(
                  "box",
                  "running",
                  pos.x + 0.357 * s * Math.cos(angle),
                  0.123,
                  pos.z - 0.357 * s * Math.sin(angle),
                  0.028,
                  0.039,
                  0.061,
                  0x8b7052,
                  angle,
                );
              }
          }
          sleeper += 0.273;
        }
      previous = p;
    }
    for (const side of [-0.301, 0.301])
      for (const { p, angle, length } of points) {
        web.section(p.x, p.z, angle, length, length === 0, side);
        crown.section(p.x, p.z, angle, length, length === 0, side);
      }
  }
  for (let i = 1; i < 31; i++) line(sw[(i - 1) >> 1], sw[i], true);
  for (let i = 0; i < 16; i++) line(sw[i + 15], v(trackX(i), 0, 292));
  line(v(shopX, 0, 50), v(shopX, 0, 253));
  for (let i = 0; i < 4; i++) {
    line(v(receiving[i].x, 0, -430), receiving[i]);
    line(receiving[i], merge[i >> 1]);
  }
  for (const p of merge) line(p, v(0, 0, hump));
  line(crest, sw[0]);
  for (let i = 0; i < 15; i++) {
    const { x, z } = sw[i];
    fixtures.put(
      "box",
      "paint",
      x + 0.79,
      0.17,
      z - 0.33,
      0.407,
      0.24,
      0.69,
      0x524e44,
    );
    fixtures.put(
      "box",
      "trim",
      x,
      0.109,
      z + 0.28,
      1.72,
      0.038,
      0.064,
      0x443f39,
    );
    fixtures.put(
      "tube",
      "trim",
      x - 1.07,
      0.56,
      z - 0.15,
      0.063,
      1.12,
      0.063,
      0x595955,
    );
    fixtures.put(
      "box",
      "trim",
      x - 1.07,
      1.08,
      z - 0.15,
      0.27,
      0.41,
      0.16,
      0x282627,
    );
    fixtures.put(
      "box",
      "oxidized",
      x - 1.07,
      0.116,
      z - 0.15,
      0.268,
      0.123,
      0.294,
      0x756052,
    );
    fixtures.put(
      "box",
      "running",
      x - 1.07,
      1.269,
      z - 0.009,
      0.305,
      0.027,
      0.312,
      0x4a4744,
      -0.02,
      0.09,
    );
    fixtures.put(
      "tube",
      "trim",
      x - 1.07,
      1.11,
      z - 0.065,
      0.19,
      0.042,
      0.19,
      0x141718,
      0,
      pi / 2,
    );
    fixtures.put(
      "box",
      "trim",
      x - 1.07,
      0.908,
      z - 0.069,
      0.252,
      0.095,
      0.018,
      0xffe794,
    );
    fixtures.put(
      "box",
      "trim",
      x + 0.79,
      0.312,
      z - 0.33,
      0.427,
      0.044,
      0.712,
      0x7d7b72,
    );
    fixtures.put(
      "box",
      "trim",
      x + 0.783,
      0.344,
      z - 0.237,
      0.192,
      0.022,
      0.106,
      0xd6982e,
    );
    for (const s of [-1, 1]) {
      fixtures.put(
        "tube",
        "trim",
        x + 0.79 + s * 0.144,
        0.171,
        z + 0.164,
        0.059,
        0.377,
        0.059,
        0x6d6356,
        0,
        pi / 2,
      );
      for (const dz of [-0.277, 0.277])
        fixtures.put(
          "tube",
          "running",
          x + 0.79 + s * 0.164,
          0.339,
          z - 0.33 + dz,
          0.038,
          0.026,
          0.038,
          0x927453,
        );
    }
    for (let j = 0; j < 110; j++) {
      const side = j % 2 === 0 ? 1 : -1;
      const d = rand() * 0.047 + 0.021;
      fixtures.put(
        "box",
        "trim",
        x + side * (0.36 + rand() * 0.64),
        0.073,
        z - 2 + rand() * 3.5,
        d,
        d * 0.84,
        d,
        rand() > 0.5 ? 0x897b70 : 0x554f48,
        rand() * pi,
        rand() * 0.97,
        rand(),
      );
    }
  }
  // Check rails across from the frog keep the wheel flanges on the route.
  for (const [i, node] of sw.slice(0, 15).entries()) {
    for (const sign of [-1, 1]) {
      const child = sw[2 * i + (sign > 0 ? 2 : 1)];
      const at = (z: number) => path(node, child, z / (child.z - node.z));
      const a = at(6.36),
        b = at(9.2);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      fixtures.put(
        "box",
        "oxidized",
        (a.x + b.x) / 2 + sign * 0.236,
        0.134,
        (a.z + b.z) / 2 - sign * 0.236 * Math.sin(yaw),
        0.031,
        0.062,
        a.distanceTo(b),
        0x8b8177,
        yaw,
      );
    }
  }
  bed.finish(world);
  web.finish(world);
  crown.finish(world);
  fixtures.finish();
}
export function switchGear(batch: Parts, y: Yard) {
  for (let i = 0; i < 15; i++) {
    const { x, z } = sw[i],
      s = y.Right![i] ? 1 : -1,
      locked = y.Locked![i];
    batch.put(
      "box",
      "running",
      x - 0.269 * s,
      0.147,
      z + 0.56,
      0.039,
      0.03,
      1.12,
      0xb4aaa1,
      Math.atan(sw[i].slope) + 0.024 * s,
    );
    batch.put(
      "tube",
      "light",
      x - 1.07,
      1.11,
      z - 0.056,
      0.116,
      0.049,
      0.116,
      locked ? 0xfc4732 : 0x86e5a0,
      pi / 2,
    );
    batch.put(
      "box",
      "trim",
      x - 1.07,
      1.346,
      z - 0.15,
      0.045,
      0.246,
      0.35,
      0xf2bb32,
      s * pi * 0.25,
    );
  }
}
