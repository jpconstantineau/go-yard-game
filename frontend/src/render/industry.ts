import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Parts, Stencils, mat, generator, pi, v } from "./materials";
import { trackX, shopX } from "./track";

type Plant = [number, number, number];
function scatter(
  world: T.Scene,
  model: T.Object3D,
  plants: Plant[],
  seed: number,
) {
  const random = generator(seed);
  model.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(model);
  const size = box.getSize(v()).y,
    center = box.getCenter(v());
  const matrix = new T.Matrix4(),
    temp = new T.Object3D();
  model.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    const material = mesh.material.clone();
    const batch = new T.InstancedMesh(mesh.geometry, material, plants.length);
    for (const [i, [x, z, h]] of plants.entries()) {
      temp.rotation.y = random() * pi * 2;
      temp.position.set(x, -0.035, z);
      temp.scale.setScalar(h / size);
      temp.updateMatrix();
      matrix
        .makeTranslation(-center.x, -box.min.y, -center.z)
        .multiply(mesh.matrixWorld);
      batch.setMatrixAt(i, matrix.premultiply(temp.matrix));
      batch.setColorAt(
        i,
        new T.Color(0xe5e0b8).multiplyScalar(0.53 + random() * 0.47),
      );
    }
    batch.receiveShadow = true;
    batch.castShadow = plants.length < 80;
    world.add(batch);
  });
}
async function cover(
  world: T.Scene,
  name: string,
  count: number,
  seed: number,
) {
  const random = generator(seed);
  const model = await new GLTFLoader().loadAsync(
    "/vegetation/" + name + "/" + name + "_1k.gltf",
  );
  const plants: Plant[] = [];
  const grass = name.startsWith("grass");
  // The glTF files contain collections of individually scanned plants.
  const variants: T.Mesh[] = [];
  model.scene.traverse((obj) => {
    if (obj instanceof T.Mesh) variants.push(obj);
  });
  for (let j = 0; j < count; j++) {
    const z = random() * 260 - 45;
    let x = (j % 2 ? 1 : -1) * (55 + random() * 5);
    if (grass && j % 3 === 0)
      x =
        trackX(Math.floor(random() * 16)) +
        (random() > 0.5 ? 1 : -1) * (1.07 + random() * 0.33);
    plants.push([
      x,
      z,
      grass ? 0.11 + random() * 0.28 : 0.47 + random() * 1.51,
    ]);
  }
  for (let j = 0; j < (grass ? 147 : 21); j++) {
    const z = 95 + random() * 102;
    const x =
      shopX +
      (j % 2 === 0 ? 1 : -1) *
        (grass ? 0.9 + random() * 0.77 : 6 + random() * 4.3);
    plants.push([
      x,
      z,
      grass ? 0.12 + random() * 0.25 : 0.42 + random() * 1.24,
    ]);
  }
  variants.slice(0, 3).forEach((obj, i) =>
    scatter(
      world,
      obj,
      plants.filter((_, j) => j % 3 === i),
      seed + i,
    ),
  );
}
async function treeline(world: T.Scene) {
  const { Tree } = await import("@dgreenheck/ez-tree");
  const rand = generator(82);
  for (const species of ["Pine Small", "Aspen Small"]) {
    const tree = new Tree();
    tree.loadPreset(species);
    const { branch, leaves } = tree.options;
    branch.levels = species === "Pine Small" ? 1 : 2;
    branch.children[0] = branch.levels === 1 ? 36 : 7;
    branch.children[1] = 4;
    branch.segments[1] = 3;
    branch.sections[1] = 3;
    branch.segments[2] = 3;
    branch.sections[2] = 2;
    leaves.count = branch.levels === 1 ? 12 : 9;
    leaves.size *= branch.levels === 1 ? 3.2 : 1.94;
    tree.generate();
    const plants: Plant[] = [];
    for (let j = 0; j < 110; j++) {
      const x = (j % 2 ? 1 : -1) * (115 + rand() * 19),
        z = rand() * 400 - 171;
      plants.push([x, z, 6 + rand() * 11]);
    }
    for (let j = 0; j < 33; j++)
      plants.push([
        (j % 2 ? 1 : -1) * (16 + rand() * 68),
        -209 - rand() * 33,
        6 + rand() * 7,
      ]);
    scatter(world, tree, plants, 126);
  }
}

export function industry(world: T.Scene) {
  const parts = new Parts(world);
  const p = parts.put.bind(parts);
  const words = new Stencils(world);
  const ground = new T.Mesh(new T.PlaneGeometry(800, 800), mat.sand);
  ground.rotation.x = -pi / 2;
  ground.receiveShadow = true;
  world.add(ground);
  const rand = generator(983);
  const steel = 0x686461,
    slate = 0x434849;
  {
    const terminal = new T.Group();
    const parts = new Parts(terminal),
      words = new Stencils(terminal);
    const p = parts.put.bind(parts);
    // Storage silos, conical caps, roof hatches, headhouse and conveyor galleries.
    p("box", "cement", -40, 0.036, -50, 39, 0.072, 13.6, 0xafa99b);
    p("box", "cement", 37.6, 0.036, -47.2, 31, 0.072, 23.41, 0xa49d91);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 48; j++)
        p(
          "tube",
          "trim",
          -57.4 + j * 0.65,
          20.058,
          -50.15 + side * 0.96,
          0.023,
          0.54,
          0.023,
          steel,
        );
      for (const y of [19.98, 20.32])
        p(
          "box",
          "trim",
          -42,
          y,
          -50.15 + side * 0.96,
          30.64,
          0.032,
          0.03,
          steel,
        );
    }
    for (let j = 0; j < 8; j++) {
      const x = -56.1 + j * 4.5;
      p("box", "trim", x, 1.02, -44.8, 0.182, 2.04, 0.21, steel);
      p("box", "trim", x, 2.1, -44.8, 0.166, 0.15, 1.74, slate);
    }
    for (let j = 0; j < 4; j++)
      p(
        "tube",
        "running",
        -40,
        2.26,
        -45.48 + j * 0.42,
        0.252,
        34.3,
        0.252,
        0x958677,
        0,
        0,
        pi / 2,
      );
    for (let i = 0; i < 14; i++) {
      const x = -29 - (i % 7) * 4.45,
        z = -48 - 4.5 * Math.floor(i / 7);
      p("drum", "cement", x, 8, z, 4.41, 16, 4.41, 0xfff9e7);
      p("roof", "shell", x, 16.73, z, 4.57, 1.5, 4.57, 0x989791);
      p("drum", "trim", x, 17.52, z, 0.82, 0.27, 0.82, steel);
      for (const y of [1.2, 8, 15.89])
        p("drum", "trim", x, y, z, 4.44, 0.061, 4.44, 0xa59b86);
      if (i < 7) {
        for (const dx of [-0.19, 0.19])
          p("tube", "running", x + dx, 8, z + 2.244, 0.041, 16, 0.041, steel);
        for (let j = 0; j < 68; j++)
          p("box", "trim", x, j * 0.234, z + 2.252, 0.405, 0.023, 0.022, steel);
      }
    }
    p("box", "iron", -42, 18.65, -50.15, 31.27, 1.99, 2.03, 0xede1c7);
    p("box", "trim", -42, 19.71, -50.15, 31.52, 0.21, 2.19, slate);
    p("box", "cement", -25.5, 13, -53, 6.32, 26, 8.53, 0xefe5d4);
    p("box", "iron", -25.5, 26, -53, 6.62, 2.94, 8.78, 0xbb4d30);
    p("box", "shell", -25.5, 27.54, -53, 6.82, 0.19, 8.93, slate);
    words.write("PRAIRIE", -25.5, 26, -48.59, 5.5, 1.16, 0);
    for (let j = 0; j < 12; j++) {
      for (const dx of [-1.91, 0, 1.91])
        p(
          "box",
          "glass",
          -25.5 + dx,
          1.12 + 2 * j,
          -48.71,
          0.93,
          0.87,
          0.09,
          slate,
        );
    }
    for (let j = 0; j < 13; j++) {
      p("box", "trim", -54 + j * 2, 18.56, -49, 0.08, 1.94, 0.13, slate);
      p("box", "glass", -53 + j * 2, 18.68, -49.08, 1.6, 0.576, 0.18, slate);
    }
    // Cylindrical liquid tanks, circumferential guardrails, access ladders and pipework.
    for (let i = 0; i < 12; i++) {
      const x = 27 + (i % 4) * 7,
        z = -55 + Math.floor(i / 4) * 7,
        h = i < 8 ? 9 : 6;
      p("drum", "cement", x, 0.23, z, 6.56, 0.46, 6.56, 0xf1e9e2);
      p("drum", "paint", x, h * 0.5 + 0.43, z, 6.15, h, 6.15, 0xb5b9b0);
      words.write(
        "TK " + (101 + i),
        x,
        h * 0.57,
        z + 3.09,
        1.19,
        0.51,
        0,
        slate,
      );
      for (let course = 1; course < h / 1.5; course++)
        p(
          "drum",
          "trim",
          x,
          0.43 + course * 1.5,
          z,
          6.163,
          0.019,
          6.163,
          0x786e5e,
        );
      p("drum", "shell", x, h - 0.4, z, 6.19, 0.415, 6.19, 0x993f28);
      p("roof", "shell", x, h + 0.71, z, 6.17, 0.61, 6.17, 0xbcbab0);
      for (let j = 0; j < 18; j++) {
        const a = (j * pi) / 9;
        p(
          "tube",
          "trim",
          x + Math.cos(a) * 3,
          h + 0.78,
          z + Math.sin(a) * 3,
          0.029,
          0.741,
          0.029,
          steel,
        );
      }
      for (const y of [h + 0.84, h + 1.151])
        p("ring", "trim", x, y, z, 6.48, 6.48, 0.48, steel, 0, pi / 2);
      for (const dx of [-0.19, 0.19])
        p(
          "tube",
          "trim",
          x + dx,
          h / 2 + 0.5,
          z + 3.12,
          0.042,
          h + 1,
          0.042,
          0xf6a824,
        );
      for (let j = 0; j < (h + 1) * 4; j++)
        p("box", "trim", x, j * 0.25, z + 3.13, 0.42, 0.024, 0.024, steel);
    }
    for (let j = 0; j < 3; j++)
      p(
        "tube",
        "running",
        38,
        0.55,
        -36 + j * 0.49,
        0.24,
        32,
        0.24,
        steel,
        0,
        0,
        pi / 2,
      );
    parts.finish();
    words.finish();
    world.add(terminal);
    terminal.position.z = -56;
  }
  // Freight sheds, loading docks, ventilators, ridge flashing and skylights.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      if (i === 4 || (i === 6 && side === 1) || (i === 8 && side === -1))
        continue;
      const x = side * ((side < 0 && i >= 5 ? 100 : 72) + rand() * 5),
        z = -88 + i * 34,
        h = 3.8 + rand() * 3.6,
        w = 13.7 + rand() * 3.3,
        l = 17 + rand() * 13;
      const wall = i % 2 ? 0xc1b7a3 : 0x77909b;
      p("box", "cement", x, 0.56, z, w + 0.32, 1.13, l + 0.3, 0xccc8c4);
      p("box", "iron", x, h * 0.5 + 0.64, z, w, h, l, wall);
      for (const s of [-1, 1]) {
        p(
          "box",
          "iron",
          x + s * w * 0.25,
          h + 1.09,
          z,
          w * 0.527,
          0.148,
          l + 0.72,
          i % 3 === 1 ? 0xb04730 : 0x898c83,
          0,
          0,
          -s * 0.126,
        );
        if (i % 3 !== 1)
          for (let j = -1; j <= 1; j++)
            p(
              "box",
              "glass",
              x + s * w * 0.23,
              h + 1.24,
              z + j * 6,
              w * 0.28,
              0.093,
              1.69,
              0x657576,
              0,
              0,
              -s * 0.126,
            );
      }
      p("box", "shell", x, h + 1.62, z, 0.34, 0.12, l + 0.8, slate);
      for (let j = -1; j <= 1; j++) {
        p("drum", "trim", x + 0.9, h + 1.87, z + j * 7, 0.53, 1.2, 0.53, steel);
        p(
          "roof",
          "running",
          x + 0.9,
          h + 2.54,
          z + j * 7,
          0.94,
          0.24,
          0.94,
          steel,
        );
        const door = x - side * (w / 2 + 0.05);
        p("box", "trim", door, 1.69, z + j * 6, 0.13, 3.06, 3.69, slate);
        p(
          "box",
          "iron",
          door - side * 0.079,
          1.62,
          z + j * 6,
          0.05,
          2.72,
          3.26,
          0xe6decc,
        );
        p(
          "box",
          "shell",
          door - side * 0.48,
          3.32,
          z + j * 6,
          1.1,
          0.14,
          4.19,
          steel,
        );
        for (const dz of [-1.96, 1.96])
          p(
            "tube",
            "shell",
            door - side * 0.47,
            0.42,
            z + j * 6 + dz,
            0.117,
            0.84,
            0.117,
            0xe09930,
          );
      }
    }
    // Sag in each conductor between successive utility poles.
    for (let j = 0; j < 19; j++) {
      const x = side * 58,
        z = -99 + j * 18;
      p("tube", "tie", x, 3.47, z, 0.163, 6.94, 0.163, 0x886d51);
      p("box", "tie", x, 6.61, z, 2.72, 0.13, 0.138, 0x91745b);
      for (const dx of [-1.1, -0.51, 0.51, 1.1]) {
        p("tube", "glass", x + dx, 6.752, z, 0.091, 0.196, 0.091, 0x719783);
        for (let k = 0; k < 7; k++) {
          const a = (pi * k) / 7,
            b = (pi * (k + 1)) / 7;
          p(
            "box",
            "trim",
            x + dx,
            6.85 - 0.195 * (Math.sin(a) + Math.sin(b)),
            z + ((k + 0.5) * 18) / 7,
            0.016,
            0.016,
            2.6,
            0x292622,
            0,
            Math.atan((0.39 * (Math.sin(b) - Math.sin(a)) * 7) / 18),
          );
        }
      }
    }
    // Shipping containers sit in discrete bays outside the switch fan.
    for (let i = 0; i < 17; i++) {
      const x = side * (38 + (i % 3) * 5.53),
        z = -83 + Math.floor(i / 3) * 1.44;
      for (let j = 0; j < (i % 3 === 0 ? 2 : 1); j++) {
        const y = 0.582 + j * 1.165,
          c = [0xab4029, 0x315163, 0x5e7162, 0xc2a165, 0xa4a8a2][
            Math.floor(rand() * 5)
          ];
        p("box", "paint", x, y, z, 5.24, 1.142, 1.105, c);
        for (let k = 0; k < 24; k++)
          p(
            "box",
            "shell",
            x - 2.453 + k * 0.213,
            y,
            z,
            0.064,
            1.063,
            1.152,
            c,
          );
        p("box", "iron", x, y + 0.562, z, 5.187, 0.034, 1.126, 0xc1ada3);
        words.write(
          i % 2 ? "PRAIRIE" : "NORTHLINE",
          x,
          y,
          z + 0.588,
          2.7,
          0.47,
          0,
        );
      }
    }
  }
  // Tie stacks and salvaged rails beside the maintenance siding.
  for (const [x, z] of [
    [-81, 155],
    [-80, 161],
    [-65, 127],
    [-64, 182],
    [-81, 119],
  ]) {
    for (let j = 0; j < 6; j++)
      for (let k = 0; k < 8; k++) {
        p(
          "box",
          "tie",
          x + (rand() - 0.5) * 0.062,
          0.047 + j * 0.096,
          z + k * 0.143,
          1.204,
          0.095,
          0.134,
          rand() > 0.5 ? 0x8b7158 : 0x675242,
          (rand() - 0.5) * 0.04,
        );
      }
    for (const dx of [-0.395, 0.395])
      p("box", "trim", x + dx, 0.3, z + 0.5, 0.023, 0.594, 1.158, 0x353636);
    for (let j = 0; j < 7; j++)
      p(
        "box",
        "oxidized",
        x + j * 0.082,
        0.066,
        z + 4.75,
        0.069,
        0.123,
        5.51,
        0xaa805e,
      );
  }
  // Yard lighting towers sit in the service gaps, never on a rail.
  const lights: T.PointLight[] = [];
  for (const x of [-22, -11, 0, 11, 22])
    for (const z of [51, 116, 177]) {
      p("box", "cement", x, 0.32, z, 0.89, 0.64, 0.89, 0xeae1cf);
      p("tube", "running", x, 5.73, z, 0.145, 11.46, 0.145, steel);
      p("box", "trim", x, 11.02, z, 2.2, 0.1, 0.12, steel);
      for (let j = 0; j < 4; j++) {
        p(
          "box",
          "trim",
          x - 0.81 + 0.54 * j,
          11.36,
          z,
          0.47,
          0.5,
          0.208,
          slate,
          0,
          -0.47,
        );
        p(
          "box",
          "light",
          x - 0.81 + 0.54 * j,
          11.323,
          z + 0.115,
          0.408,
          0.428,
          0.018,
          0xffeacc,
          0,
          0.47,
        );
      }
      if (x !== 0 && z !== 51) {
        const lamp = new T.PointLight(0xffdfae, 0, 54, 1.58);
        lamp.position.set(x, 10.5, z);
        lights.push(lamp);
        world.add(lamp);
      }
    }
  const random = generator(821);
  for (let j = 0; j < 2300; j++) {
    const z = 100 + random() * 104;
    const x = shopX + (random() > 0.5 ? 1 : -1) * (0.59 + random() ** 2 * 0.65);
    const w = 0.018 + random() * 0.049;
    p(
      "box",
      "trim",
      x,
      0.023,
      z,
      w,
      w * 0.78,
      w * 0.94,
      random() > 0.5 ? 0x65605c : 0x898682,
      random() * pi,
      random(),
      random(),
    );
  }
  for (let j = 0; j < 5200; j++) {
    const x =
      trackX(Math.floor(random() * 16)) +
      (random() > 0.5 ? 1 : -1) * (0.83 + random() * 0.62);
    const z = 44 + random() * 175;
    for (let i = 0; i < 3; i++)
      p(
        "box",
        "trim",
        x,
        0.058,
        z,
        0.018,
        0.066 + random() * 0.206,
        0.032,
        random() > 0.5 ? 0x756b36 : 0x867543,
        random() * pi,
        random() - 0.5,
        random() - 0.5,
      );
  }
  parts.finish();
  words.finish();
  void Promise.all([
    treeline(world),
    cover(world, "shrub_02", 38, 43),
    cover(world, "grass_medium_02", 195, 79),
  ]).catch(console.error);
  return lights;
}
