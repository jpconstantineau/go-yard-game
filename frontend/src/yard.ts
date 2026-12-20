import * as T from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import type { Car, Yard, Rolling } from "../bindings/yardmaster/models";
import { Parts, generator, mat, pi, v } from "./render/materials";
import { Fleet, engineLength, dieselLength, carHeight } from "./render/fleet";
import { industry } from "./render/industry";
import { Lens } from "./render/lens";
import {
  endOfYard,
  bowl,
  trackMotion,
  routeTrace,
  trackX,
  sw,
  carPose,
  receivingPose,
  reception,
  permanentWay,
  switchGear,
  shopX,
  hump,
} from "./render/track";

export function weather(y: Yard) {
  return ["Clear", "Cloudy", "Rain", "Clear", "Snow"][
    Math.floor(y.Tick / (20 * y.Rules.WeatherSeconds)) % 5
  ];
}
const types = [
  "Western Pacific GP7",
  "Boxcar",
  "Tank car",
  "Covered hopper",
  "Gondola",
  "Refrigerated car",
  "Loaded flatcar",
  "Switch fan",
  "Grain terminal",
  "EMD SD40",
];
export const inspectionViews = types;

function glow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "#fffde6");
  gradient.addColorStop(0.12, "#fff5bcce");
  gradient.addColorStop(0.37, "#ffad4440");
  gradient.addColorStop(1, "#f3972100");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(canvas);
}
export class Scene {
  renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  world = new T.Scene();
  private lens = new Lens();
  private preparedScreen = false;
  private focus = 0;
  sun = new T.DirectionalLight(0xffdfab, 2.5);
  fill = new T.HemisphereLight(0xcde3ff, 0x806858, 0.65);
  camera = new T.PerspectiveCamera(34, 1, 0.1, 1050);
  fleet = new Fleet(this.world);
  gear = new Parts(this.world);
  lights: T.PointLight[];
  rain: T.Points<T.BufferGeometry, T.PointsMaterial>;
  glow: T.Sprite[] = [];
  headlight = new T.SpotLight(0xffecc4, 15, 42, 0.36, 0.7, 1.45);
  sky?: T.DataTexture;
  demo = false;
  view = -1;
  zoom = 1;
  angle = 0;
  elevation = 0.21;
  el: HTMLDivElement;
  constructor(el: HTMLDivElement) {
    this.el = el;
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFShadowMap;
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.02;
    el.appendChild(r.domElement);
    this.world.background = new T.Color(0xa3bac5);
    this.world.fog = new T.FogExp2(0xd6cdb5, 0.003);
    new HDRLoader().load("/materials/industrial_sunset_02_2k.hdr", (tex) => {
      tex.mapping = T.EquirectangularReflectionMapping;
      this.sky = tex;
      this.world.environment = tex;
      this.world.background = tex;
    });
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.013;
    this.sun.shadow.bias = -0.00009;
    this.world.add(
      this.sun,
      this.sun.target,
      this.fill,
      this.headlight,
      this.headlight.target,
    );
    const map = glow();
    for (let j = 0; j < 3; j++) {
      const sprite = new T.Sprite(
        new T.SpriteMaterial({
          map,
          transparent: true,
          blending: T.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      this.glow.push(sprite);
      this.world.add(sprite);
    }
    permanentWay(this.world);
    this.lights = industry(this.world);
    const drops = new Float32Array(9000 * 3),
      rand = generator(341);
    for (let i = 0; i < drops.length; i += 3) {
      drops[i] = rand() * 150 - 75;
      drops[i + 1] = rand() * 80;
      drops[i + 2] = rand() * 320 - 71;
    }
    this.rain = new T.Points(
      new T.BufferGeometry().setAttribute(
        "position",
        new T.BufferAttribute(drops, 3),
      ),
      new T.PointsMaterial({
        size: 0.23,
        transparent: true,
        opacity: 0.67,
        depthWrite: false,
      }),
    );
    this.world.add(this.rain);
    el.addEventListener(
      "wheel",
      (e) => {
        if (!this.demo || this.view >= 0) {
          this.zoom = T.MathUtils.clamp(
            this.zoom * Math.exp(-0.001 * e.deltaY),
            this.view >= 0 ? 0.52 : 0.81,
            this.view >= 0 ? 2.45 : 1.7,
          );
          e.preventDefault();
        }
      },
      { passive: false },
    );
    el.onpointerdown = (e) => {
      if (e.button === 0) el.setPointerCapture(e.pointerId);
    };
    el.onpointermove = (e) => {
      if (e.buttons !== 1) return;
      if (this.view >= 0) {
        this.angle -= e.movementX * 0.006;
        this.elevation = T.MathUtils.clamp(
          this.elevation + e.movementY * 0.005,
          -0.064,
          1.28,
        );
      } else if (!this.demo)
        this.angle = T.MathUtils.clamp(
          this.angle - e.movementX * 0.004,
          -0.105,
          0.105,
        );
    };
  }
  reset() {
    this.zoom = 1;
    this.angle = 0;
    this.view = -1;
  }
  inspect(view: number) {
    this.reset();
    this.view = view;
    this.angle = view === 0 || view === 9 ? -0.77 : view === 8 ? 0.18 : -1.15;
    this.elevation = view === 7 || view === 8 ? 0.33 : 0.14;
  }
  project(p: T.Vector3) {
    const pos = p.clone().project(this.camera);
    return { left: (pos.x + 1) * 50 + "%", top: (1 - pos.y) * 50 + "%" };
  }
  move(c: Rolling, t: number, unit: number, clearTo: number) {
    const end = clearTo - (c.Length * unit) / 2;
    const { position, angle, distance } = carPose(
      c.Reserved,
      t - c.Start,
      c.Duration,
      end,
      c.Length * unit,
      c.ExtraApproach,
    );
    this.fleet.car(c, position.x, position.z, c.Length * unit, angle);
    return {
      position,
      distance,
      length: c.Length * unit,
      height: carHeight(c),
      track: c.Reserved,
      destination: c.Dest,
      id: c.ID,
    };
  }
  private frameCamera(t: number) {
    const cam = this.camera,
      origin = v(0, 0, 80);
    if (this.view >= 0) {
      // A separate shop siding shows all six car bodies even on a new game.
      if (this.view === 7) origin.set(0, 0.45, sw[0].z);
      else if (this.view === 8) origin.set(-40, 12, -104);
      else
        origin.set(
          shopX,
          this.view === 3 ? 1.1 : this.view === 4 ? 0.75 : 1.01,
          this.view === 9 ? 188 : 174 - this.view * 11,
        );
      const radius =
        (this.view === 8
          ? 48
          : this.view === 7
            ? 8
            : this.view === 0 || this.view === 9
              ? 9.3
              : 8.75) / this.zoom;
      cam.position
        .setFromSphericalCoords(radius, pi / 2 - this.elevation, this.angle)
        .add(origin);
      cam.position.y = Math.max(cam.position.y, 0.46);
      cam.lookAt(origin);
      cam.fov = 39;
    } else if (this.demo) {
      const phase = t * 0.00094;
      origin.set(trackX(8) + 1.49, 1.17, 184);
      cam.position.set(
        -1.48 + Math.sin(phase) * 0.37,
        1.97 + Math.cos(phase) * 0.42,
        191.07 + Math.sin(phase * 0.74) * 0.68,
      );
      const cycle = (t / 20) % 46;
      const pan =
        T.MathUtils.smoothstep(cycle, 18, 25) -
        T.MathUtils.smoothstep(cycle, 39, 46);
      cam.position.lerp(v(-10, 39, 74), pan);
      origin.lerp(v(0, 0, -48), pan);
      cam.lookAt(origin);
      cam.fov = 34;
    } else {
      const dist = 550 / this.zoom;
      const pitch = 0.13;
      origin.set(0, 0, 56);
      cam.position
        .setFromSphericalCoords(dist, pi / 2 - pitch, this.angle)
        .add(origin);
      cam.lookAt(origin);
      cam.fov = Math.max(5.68, 8.55 / cam.aspect);
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.fleet.frame(cam);
    this.focus = cam.position.distanceTo(origin);
    const extent =
      this.view === 8
        ? 50
        : this.demo || this.view >= 0
          ? Math.max(13, this.focus * 1.1)
          : 164;
    const shadow = this.sun.shadow.camera;
    Object.assign(shadow, {
      left: -extent,
      right: extent,
      bottom: -extent,
      top: extent,
      near: 0.5,
      far: 550,
    });
    shadow.updateProjectionMatrix();
    this.sun.target.position.copy(origin);
    this.sun.position.set(-110, 87, 96).add(origin);
  }
  private climate(y: Yard, t: number) {
    const day =
      (1 + Math.cos((t / (y.Rules.CycleSeconds * 20) - 0.14) * 2 * pi)) / 2;
    const sky = weather(y),
      cloudy = sky !== "Clear";
    const fog = this.world.fog as T.FogExp2;
    fog.color
      .setHex(0x101f34)
      .lerp(new T.Color(cloudy ? 0x98a4b4 : 0xd2c3ae), day);
    fog.density =
      T.MathUtils.lerp(
        0.0021,
        0.00036,
        T.MathUtils.smoothstep(this.focus, 19, 120),
      ) * (cloudy ? 1.55 : 1);
    const light = (cloudy ? 0.41 : 1) * day;
    this.world.backgroundIntensity = 0.018 + light * 0.62;
    this.world.environmentIntensity = 0.075 + day * (cloudy ? 0.68 : 0.85);
    this.world.backgroundBlurriness = cloudy ? 0.16 : 0.015;
    this.fill.intensity = 0.41 + day * 0.32;
    this.sun.intensity = light * 2.8;
    this.headlight.intensity =
      this.demo || this.view === 0 ? 12 + 52 * (1 - day) : 0;
    for (const bulb of this.lights) bulb.intensity = 5 + 210 * (1 - day) ** 2;
    mat.sand.roughness = sky === "Rain" ? 0.38 : 0.96;
    mat.sand.color.setHex(sky === "Rain" ? 0x827f7c : 0xe3dfd7);
    mat.sand.emissive.setHex(sky === "Snow" ? 0x858689 : 0x000000);
    mat.sand.emissiveIntensity = day * 0.67;
    this.rain.visible = sky === "Rain" || sky === "Snow";
    if (this.rain.visible) {
      const pts = this.rain.geometry.attributes.position;
      this.rain.material.size = sky === "Rain" ? 0.17 : 0.31;
      for (let i = 0; i < pts.count; i++)
        pts.setY(
          i,
          (((i * 37.13 - t * (sky === "Rain" ? 1.6 : 0.22)) % 80) + 80) % 80,
        );
      pts.needsUpdate = true;
    }
  }
  private headlights(x: number, z: number, visible: boolean) {
    this.headlight.position.set(x, 1.61, z + 3.49);
    this.headlight.target.position.set(x, 0.05, z + 20);
    this.headlight.visible = visible;
    for (const [j, s] of this.glow.entries()) {
      s.visible = visible && j === 0;
      s.position.set(
        x + (j === 0 ? 0 : j === 1 ? 0.57 : -0.57),
        1.62,
        z + 2.95,
      );
      s.scale.setScalar(0.32);
    }
  }
  private tracePath(points: T.Vector3[], w: number, h: number) {
    let path = "",
      visible = false;
    for (const point of points) {
      point.y = 0.18;
      point.project(this.camera);
      if (Math.abs(point.z) > 1) {
        visible = false;
        continue;
      }
      path +=
        (visible ? "L" : "M") +
        (((point.x + 1) * w) / 2).toFixed(1) +
        " " +
        (((1 - point.y) * h) / 2).toFixed(1);
      visible = true;
    }
    return path;
  }
  showTrace = true;
  // Gameplay renders directly to the screen without the demo spotlight.
  // Submit those variants together once the first menu frame is visible.
  prepareGameplay() {
    const visible = this.headlight.visible;
    try {
      this.headlight.visible = false;
      this.renderer.compile(this.world, this.camera);
      this.preparedScreen = true;
    } finally {
      this.headlight.visible = visible;
    }
  }
  draw(y: Yard, demo: boolean, t: number) {
    this.demo = demo;
    const w = this.el.clientWidth,
      h = this.el.clientHeight;
    if (!w || !h) return;
    if (
      this.renderer.domElement.clientWidth !== w ||
      this.renderer.domElement.clientHeight !== h
    )
      this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.frameCamera(t);
    this.climate(y, t);
    const unit = (endOfYard - bowl) / y.Rules.Capacity;
    const motion = y.Tracks!.map((tr) => trackMotion(tr, t, unit));
    this.headlights(0, 0, false);
    for (const [i, tr] of y.Tracks!.entries()) {
      const x = trackX(i);
      const { departing, offset, head } = motion[i];
      let z = head;
      for (const c of tr.Cars ?? []) {
        this.fleet.car(c, x, z - (c.Length * unit) / 2, c.Length * unit);
        z -= c.Length * unit;
      }
      if (!tr.Active) continue;
      if (departing) {
        z = endOfYard + offset;
        for (const c of tr.Departed ?? []) {
          this.fleet.car(c, x, z - (c.Length * unit) / 2, c.Length * unit);
          z -= c.Length * unit;
        }
      }
      if (departing || tr.Due - t < 20 * 18 || demo) {
        const locomotiveZ =
          endOfYard + (i % 2 === 0 ? engineLength : dieselLength) / 2 + offset;
        this.fleet.locomotive(x, locomotiveZ, 4701 + i * 17);
        if (demo && i === 8 && this.view < 0)
          this.headlights(x, locomotiveZ, true);
      }
      if (!demo)
        this.gear.put(
          "tube",
          "light",
          x,
          0.25,
          49,
          0.41,
          0.1,
          0.41,
          tr.Used + tr.Reserved >
            y.Rules.Capacity - Math.min(...y.Rules.Lengths!)
            ? 0xff5645
            : 0x85ffbd,
        );
    }
    for (const [i, tr] of (y.Trains ?? []).slice(0, 4).entries()) {
      let z = i === 0 ? hump : reception;
      for (const c of tr.Cars ?? []) {
        const { position, angle } = receivingPose(
          i,
          z - (c.Length * unit) / 2,
          c.Length * unit,
        );
        this.fleet.car(c, position.x, position.z, c.Length * unit, angle);
        z -= c.Length * unit;
      }
      const l = i === 0 || i % 2 === 1 ? dieselLength : engineLength;
      const { position, angle } = receivingPose(i, z - l / 2, l);
      this.fleet.locomotive(position.x, position.z, 1501 + i, angle, i === 0);
    }
    if (this.view >= 0) {
      this.fleet.locomotive(shopX, 174, 713);
      this.fleet.locomotive(shopX, 188, 1502);
      for (let i = 0; i < 6; i++) {
        const car: Car = {
          ID: 67 + i * 12,
          Kind: i,
          Length: y.Rules.Lengths![i],
          Dest: i,
        };
        this.fleet.car(car, shopX, 163 - i * 11, car.Length * unit);
      }
      this.headlights(shopX, 174, this.view === 0);
    }
    // Reserve the physical slots in release order, including cars still
    // rolling down the same route ahead of this one.
    const slots = motion.map((m) => m.clearTo);
    const positions = (y.Moving ?? []).map((c) => {
      const pose = this.move(c, t, unit, slots[c.Reserved]);
      slots[c.Reserved] -= pose.length;
      return pose;
    });
    switchGear(this.gear, y);
    this.gear.finish();
    this.fleet.finish();
    if (
      this.focus < 65 &&
      this.renderer.extensions.has("EXT_color_buffer_float")
    )
      this.lens.render(this.renderer, this.world, this.camera, this.focus);
    else {
      // Devices without floating-point targets use this path for the menu too.
      if (!this.preparedScreen && demo)
        this.renderer.compile(this.world, this.camera);
      this.renderer.render(this.world, this.camera);
    }
    return {
      switches: sw.slice(0, 15).map((p) => this.project(p)),
      cars: positions.map((p) => this.project(p.position.add(v(0, 2.5, 0)))),
      traces:
        !this.showTrace || demo || this.view >= 0
          ? []
          : positions.map((car) => {
              const tr = y.Tracks![car.track];
              const { head, clearTo } = motion[car.track];
              const blocker =
                tr.Cars?.at(-1) ??
                (head < endOfYard ? tr.Departed?.at(-1) : undefined);
              const { green, red } = routeTrace(car, positions, clearTo, {
                eye: this.camera.position,
                blockerHeight: carHeight(blocker),
              });
              return {
                id: car.id,
                green: this.tracePath(green, w, h),
                red: this.tracePath(red, w, h),
              };
            }),
    };
  }
}
