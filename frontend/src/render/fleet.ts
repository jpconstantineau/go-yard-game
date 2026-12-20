import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Car } from "../../bindings/yardmaster/models";
import { Parts, mat, pi, v } from "./materials";

// Model dimensions are in yard units. Each local GLB contains two versions
// of the same mesh, with the wheel tread at y=0 and its long axis along Z.
const stock = [
  ["boxcar", 1.3, 1.7],
  ["tank", 1.31, 2.13],
  ["hopper", 1.36, 1.96],
  ["gondola", 1.33, 1.08],
  ["reefer", 1.43, 1.8],
  ["flatcar", 1.3, 1.38],
  ["gp7", 1.35, 1.85],
  ["sd40", 1.29, 1.92],
] as const;
export const engineLength = 6.92;
export const dieselLength = 8.42;
export const carHeight = (car?: Car) => (car ? stock[car.Kind][2] : 0);
const transform = new T.Object3D();
const tint = new T.Color();
const paint = [0xffefe0, 0xbcb7a3, 0xe0e3e4, 0xbfcfdd, 0xdbcab5, 0xfffffa];

// One lettering atlas per car class, projected onto the imported metalwork.
// The instance slot is stable across camera changes and saved replays.
function lettering(kind: number) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  for (let i = 0; i < 32; i++) {
    const x = (i % 2) * 512,
      y = Math.floor(i / 2) * 64;
    g.font = "bold 26px Arial";
    g.fillText(
      ["PYRX", "QNTX", "PFGX", "MRGX", "NCRX", "PNDX"][kind] +
        " " +
        (71200 + kind * 300 + i),
      x + 5,
      y + 26,
    );
    g.font = "bold 11px monospace";
    g.fillText("LD LMT  220400   LT WT  65600", x + 5, y + 44);
    g.fillText("COTS  08-21      AB  12", x + 5, y + 56);
    g.font = "bold 35px Arial";
    g.textAlign = "center";
    g.fillText(
      [
        "PRAIRIE",
        "NON-ODORIZED",
        "PRAIRIE GRAIN",
        "PRAIRIE",
        "NORTH COLD",
        "PRAIRIE",
      ][kind],
      x + 382,
      y + 45,
      236,
    );
    g.textAlign = "left";
  }
  const texture = new T.CanvasTexture(c);
  texture.anisotropy = 4;
  return texture;
}

// Use vehicle-local coordinates for grime so it moves with the paint, including
// on door panels without texture coordinates in the source model.
function weathered(
  m: T.MeshStandardMaterial,
  kind: number,
  marks: T.Texture | null,
) {
  const body = /^Paint_|Roof_|Frame_|Rail_|SD40_Material/.test(m.name);
  if (!body) return;
  m.roughness = Math.max(m.roughness, 0.54);
  const label = marks && /^Paint_(Pressure|Hopper|Reefer|Boxcar)$/.test(m.name);
  m.customProgramCacheKey = () => "fleet" + kind + String(!!label);
  m.onBeforeCompile = (s) => {
    s.uniforms.steelScan = { value: mat.paint.map };
    s.vertexShader =
      "varying vec3 bodyPos;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nbodyPos=position;",
      );
    s.fragmentShader =
      "uniform sampler2D steelScan;varying vec3 bodyPos;\n" +
      s.fragmentShader.replace(
        "#include <map_fragment>",
        `
   #include <map_fragment>
   vec2 p=vec2(bodyPos.z*3.64+bodyPos.x*.037,bodyPos.y+bodyPos.x*.31);
   vec3 steel=mix(texture2D(steelScan,p).rgb,texture2D(steelScan,p*vec2(2.61,1.24)+.23).rgb,.37);
   float dust=texture2D(steelScan,p*vec2(6.1,1.37)).r;
   float wear=(1.-smoothstep(.005,.09,steel.r))*.28;
   float dirt=1.-smoothstep(.18,.57,bodyPos.y+dust*.14);
   diffuseColor.rgb*=.58+min(.51,steel.r*1.6+dust*.67);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.11,.044,.019),wear);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.098,.061,.033),dirt*.46);
   // MARKINGS
  `,
      );
    if (kind === 7) {
      // The source SD40 shares its cab UV island between both sides.
      s.fragmentShader = s.fragmentShader.replace(
        "#include <map_fragment>",
        `
        vec2 cabUV=vMapUv;
        if(bodyPos.x<-.47&&bodyPos.z>.21&&bodyPos.z<.32&&
          abs(cabUV.x-.122)<.008&&abs(cabUV.y-.355)<.021)
          cabUV.y=.710-cabUV.y;
        diffuseColor*=texture2D(map,cabUV);
      `,
      );
    }
    if (label) {
      s.uniforms.marks = { value: marks };
      s.vertexShader =
        "attribute float carNumber;varying float numberSlot;\n" +
        s.vertexShader.replace(
          "bodyPos=position;",
          "bodyPos=position;numberSlot=carNumber;",
        );
      s.fragmentShader =
        "uniform sampler2D marks;varying float numberSlot;\n" +
        s.fragmentShader.replace(
          "// MARKINGS",
          `
    float side=-sign(bodyPos.x)*bodyPos.z;
    float col=step(0.,side);
    vec2 stamp=vec2((side-mix(-.235,.235,col))/.19+.5,(bodyPos.y-${[0.71, 0.59, 0.71, 0.73, 0.72][kind]})/.15+.5);
    vec2 coords=(vec2(mod(numberSlot,2.),15.-floor(numberSlot*.5))+vec2((stamp.x+col)*.5,stamp.y))/vec2(2.,16.);
    float ink=texture2D(marks,coords).a;
    if(abs(bodyPos.x)>.39&&all(lessThan(abs(stamp-.5),vec2(.5)))){
     vec3 pigment=dot(diffuseColor.rgb,vec3(.3,.6,.1))>.145?vec3(.028,.027,.026):vec3(.8,.75,.64);
     diffuseColor.rgb=mix(diffuseColor.rgb,pigment,ink*.91);
    }
   `,
        );
    }
  };
}

class Batch {
  count = 0;
  meshes: T.InstancedMesh[] = [];
  private numbers: T.InstancedBufferAttribute;
  constructor(
    private world: T.Scene,
    root: T.Object3D,
    public capacity: number,
    kind: number,
    marks: T.Texture | null,
  ) {
    this.numbers = new T.InstancedBufferAttribute(
      new Float32Array(capacity),
      1,
    );
    root.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return;
      const m = obj.material as T.MeshStandardMaterial;
      // The original fixed 660 decal would obscure the per-car reporting marks.
      if (kind === 0 && m.name === "Labels") return;
      weathered(m, kind, marks);
      obj.geometry.setAttribute("carNumber", this.numbers);
      if (m.map) m.map.anisotropy = 8;
      const mesh = new T.InstancedMesh(obj.geometry, m, capacity);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.setColorAt(0, tint.setScalar(1));
      this.meshes.push(mesh);
      world.add(mesh);
    });
  }
  add(matrix: T.Matrix4, color: number, id: number) {
    if (this.count === this.capacity) {
      this.capacity *= 2;
      const old = this.numbers;
      this.numbers = new T.InstancedBufferAttribute(
        new Float32Array(this.capacity),
        1,
      );
      this.numbers.array.set(old.array);
      this.meshes = this.meshes.map((m) => {
        const bigger = new T.InstancedMesh(
          m.geometry,
          m.material,
          this.capacity,
        );
        bigger.geometry.setAttribute("carNumber", this.numbers);
        bigger.castShadow = bigger.receiveShadow = true;
        bigger.frustumCulled = false;
        bigger.setColorAt(0, tint);
        bigger.instanceMatrix.array.set(m.instanceMatrix.array);
        bigger.instanceColor!.array.set(m.instanceColor!.array);
        this.world.remove(m);
        m.dispose();
        this.world.add(bigger);
        return bigger;
      });
    }
    this.numbers.setX(this.count, id % 32);
    for (const m of this.meshes) {
      m.setMatrixAt(this.count, matrix);
      m.setColorAt(this.count, tint.setHex(color));
    }
    this.count++;
  }
  finish() {
    this.numbers.needsUpdate = true;
    for (const mesh of this.meshes) {
      mesh.count = this.count;
      mesh.visible = this.count > 0;
      if (!mesh.visible) continue;
      for (const attr of [mesh.instanceMatrix, mesh.instanceColor!]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, this.count * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
    this.count = 0;
  }
}

export class Fleet {
  eye = v();
  private frustum = new T.Frustum();
  private bounds = new T.Sphere();
  private projection = new T.Matrix4();
  frame(camera: T.PerspectiveCamera) {
    this.eye.copy(camera.position);
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
  }
  ready: Promise<void>;
  private models: Batch[][] = [];
  private shadows: Parts;
  constructor(world: T.Scene) {
    const loader = new GLTFLoader();
    this.shadows = new Parts(world);
    this.ready = Promise.all(
      stock.map(async ([key], i) => {
        const { scene } = await loader.loadAsync("/fleet/" + key + ".glb");
        const marks = i < 5 ? lettering(i) : null;
        this.models[i] = ["Detail", "Distance"].map((name, j) => {
          const obj = scene.getObjectByName(name);
          if (!obj) throw new Error("Missing " + name + " in " + key);
          return new Batch(world, obj, j === 0 ? 12 : 64, i, marks);
        });
      }),
    ).then(() => {});
  }
  private vehicle(
    kind: number,
    x: number,
    z: number,
    length: number,
    angle: number,
    color: number,
    id = 0,
  ) {
    const [, w, h] = stock[kind];
    this.bounds.center.set(x, h / 2, z);
    this.bounds.radius = length * 0.5 + 1.3;
    if (!this.frustum.intersectsSphere(this.bounds)) return;
    const distance = Math.hypot(this.eye.x - x, this.eye.z - z, this.eye.y);
    const batch = this.models[kind][distance < (kind === 6 ? 15 : 24) ? 0 : 1];
    transform.position.set(x, 0.158, z);
    transform.rotation.set(0, angle, 0);
    transform.scale.set(w, h, length);
    transform.updateMatrix();
    batch.add(transform.matrix, color, id);
    this.shadows.put(
      "plane",
      "shadow",
      x,
      0.172,
      z,
      2.26,
      length * 1.37,
      1,
      0x141312,
      angle,
      -pi / 2,
    );
  }
  locomotive(
    x: number,
    z: number,
    roadNumber: number,
    angle = 0,
    switcher = false,
  ) {
    const sd40 = switcher || roadNumber % 2 === 0;
    this.vehicle(
      sd40 ? 7 : 6,
      x,
      z,
      sd40 ? dieselLength : engineLength,
      angle,
      0xffffff,
    );
  }
  car(c: Car, x: number, z: number, length: number, angle = 0) {
    this.vehicle(
      c.Kind,
      x,
      z,
      length - 0.025,
      angle,
      paint[c.ID % paint.length],
      c.ID,
    );
  }
  finish() {
    for (const model of this.models) for (const batch of model) batch.finish();
    this.shadows.finish();
  }
}
