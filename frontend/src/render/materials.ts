import * as T from "three";

export const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const pi = Math.PI;
export function generator(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const loader = new T.TextureLoader();
function scan(name: string, x: number, y: number, metalness = 0, strength = 1) {
  const map = (kind: string) => {
    const t = loader.load("/materials/" + name + "_" + kind + "_1k.jpg");
    if (kind === "diff") t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(x, y);
    t.anisotropy = 8;
    return t;
  };
  return new T.MeshStandardMaterial({
    map: map("diff"),
    normalMap: map("nor_gl"),
    normalScale: new T.Vector2(strength, strength),
    roughnessMap: map("rough"),
    metalness,
  });
}
function painted() {
  const mat = scan("rusty_painted_metal", 1, 1, 0.27, 0.42);
  // Separate paint colour from the photographed corrosion and rain streaks.
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
   vec3 worn = texture2D(map,vMapUv).rgb;
   vec2 uv=vMapUv;
   float grit=texture2D(map,uv*vec2(6.7,2.8)).r;
   float run=texture2D(map,uv*vec2(11.3,.89)+.32).r;
   float pigment=clamp(worn.r*.83+.63+grit*.38+run*.23,.54,1.15);
   float corrosion=.28*(1.-smoothstep(.005,.068,worn.r));
   float soot=1.-.32*pow(1.-uv.y,3.)-.09*pow(uv.y,6.);
   float dust=smoothstep(.73,1.1,1.-uv.y+grit*.4);
   diffuseColor.rgb=mix(mix(diffuseColor.rgb*pigment*soot,vec3(.126,.045,.013),corrosion),vec3(.12,.076,.05),dust*.57);
  `,
    );
  };
  return mat;
}
function contact() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!,
    grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "#000b");
  grad.addColorStop(0.56, "#0008");
  grad.addColorStop(1, "#0000");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
  });
}
export const mat = {
  sand: scan("gravelly_sand", 107, 107, 0, 1.12),
  stone: scan("gravel_stones", 1, 1, 0, 1.25),
  tie: scan("wood_planks_dirt", 0.2, 0.92),
  oxidized: scan("rusty_metal_02", 1, 1, 0.5, 0.55),
  iron: scan("worn_corrugated_iron", 2, 1, 0.38, 0.57),
  cement: scan("concrete_wall_004", 2, 2),
  paint: painted(),
  shell: new T.MeshStandardMaterial({ metalness: 0.34, roughness: 0.46 }),
  running: new T.MeshStandardMaterial({ metalness: 0.89, roughness: 0.27 }),
  glass: new T.MeshStandardMaterial({
    metalness: 0.62,
    roughness: 0.19,
    envMapIntensity: 0.59,
  }),
  trim: new T.MeshStandardMaterial({ roughness: 0.68, metalness: 0.28 }),
  light: new T.MeshBasicMaterial({ toneMapped: false }),
  shadow: contact(),
};

// Blend the dirt, service lane and dry vegetation scans in world coordinates.
// Their relief and roughness maps follow the same shoulder and wheel-rut masks.
const grass = scan("sparse_grass", 1, 1);
const mud = scan("muddy_tracks", 1, 1);
mat.sand.onBeforeCompile = (shader) => {
  for (const [name, surface] of Object.entries({ grass, mud })) {
    for (const key of ["map", "roughnessMap", "normalMap"] as const) {
      shader.uniforms[name + key] = { value: surface[key] };
      shader.fragmentShader =
        "uniform sampler2D " + name + key + ";\n" + shader.fragmentShader;
    }
  }
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <map_fragment>",
      `
   #include <map_fragment>
   vec2 metres=(vMapUv/107.-.5)*vec2(800.,-800.);
   vec2 uvG=metres/8.9, uvM=metres/vec2(6.,9.3);
   float variation=texture2D(map,metres*.012).r;
   float grit=texture2D(grassmap,metres*.059).r;
   float lane=abs(mod(metres.x+5.5,11.)-5.5);
   float shoulder=smoothstep(.62,2.17,lane+grit*1.86);
   float side=smoothstep(54.,62.,abs(metres.x));
   float shop=abs(metres.x+73.);
   float verge=smoothstep(1.,2.9,shop);
   float fan=smoothstep(23.,43.,metres.y);
   float green=clamp(side*.92+shoulder*fan*.65+variation*.91+grit*1.1-.24,0.,1.);
   green*=mix(1.,verge,side);
   green*=.52+.48*smoothstep(.03,.18,grit);
   float rut=(1.-smoothstep(.73,1.9,lane+grit))*fan*(1.-side);
   rut=max(rut,1.-smoothstep(.92,2.59,abs(shop-4.3)+grit));
   vec3 surface=mix(diffuseColor.rgb*.63,texture2D(grassmap,uvG).rgb*.76,green);
   diffuseColor.rgb=mix(surface,texture2D(mudmap,uvM).rgb*1.52,rut*.83)*(.68+variation*1.26);
  `,
    )
    .replace(
      "#include <roughnessmap_fragment>",
      `
   #include <roughnessmap_fragment>
   roughnessFactor=mix(mix(roughnessFactor,texture2D(grassroughnessMap,uvG).g*roughness,green),texture2D(mudroughnessMap,uvM).g*roughness,rut);
  `,
    )
    .replace(
      "#include <normal_fragment_maps>",
      T.ShaderChunk.normal_fragment_maps.replace(
        /texture2D\( normalMap, vNormalMapUv \)\.xyz/g,
        "mix(mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(grassnormalMap,uvG).xyz,green),texture2D(mudnormalMap,uvM).xyz,rut)",
      ),
    );
};
const geometry = {
  box: new T.BoxGeometry(),
  tube: new T.CylinderGeometry(0.5, 0.5, 1, 12),
  drum: new T.CylinderGeometry(0.5, 0.5, 1, 36),
  roof: new T.CylinderGeometry(0.08, 0.5, 1, 32),
  ring: new T.TorusGeometry(0.465, 0.035, 5, 26),
  plane: new T.PlaneGeometry(),
};
export type Shape = keyof typeof geometry;
export type Surface = keyof typeof mat;
type Cluster = { mesh: T.InstancedMesh; index: number; limit: number };
const transform = new T.Object3D(),
  tint = new T.Color();
export class Parts {
  batches = new Map<string, Cluster>();
  constructor(
    readonly world: T.Object3D,
    readonly capacity = 512,
  ) {}
  // Grow only the affected group, keeping draw count independent of fleet size.
  put(
    shape: Shape,
    material: Surface,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    yaw = 0,
    pitch = 0,
    bank = 0,
  ) {
    const key = shape + material;
    let group = this.batches.get(key);
    if (!group || group.index === group.limit) {
      const limit = group ? group.limit * 2 : this.capacity;
      const mesh = new T.InstancedMesh(geometry[shape], mat[material], limit);
      mesh.frustumCulled = false;
      mesh.castShadow = material !== "light" && material !== "shadow";
      mesh.receiveShadow = mesh.castShadow;
      mesh.setColorAt(0, tint);
      if (group) {
        mesh.instanceMatrix.array.set(group.mesh.instanceMatrix.array);
        mesh.instanceColor!.array.set(group.mesh.instanceColor!.array);
        this.world.remove(group.mesh);
        group.mesh.dispose();
      }
      group = { mesh, limit, index: group?.index ?? 0 };
      this.world.add(mesh);
      this.batches.set(key, group);
    }
    transform.position.set(x, y, z);
    transform.scale.set(w, h, d);
    transform.rotation.set(pitch, yaw, bank, "YXZ");
    transform.updateMatrix();
    group.mesh.setMatrixAt(group.index, transform.matrix);
    group.mesh.setColorAt(group.index++, tint.setHex(color));
  }
  finish() {
    for (const g of this.batches.values()) {
      const m = g.mesh;
      m.count = g.index;
      for (const attr of [m.instanceMatrix, m.instanceColor!]) {
        attr.clearUpdateRanges();
        if (g.index) attr.addUpdateRange(0, g.index * attr.itemSize);
        attr.needsUpdate = true;
      }
      g.index = 0;
    }
  }
}

// Text on a physical panel. All reporting marks share one texture and draw call.
export class Stencils {
  private sheet = document.createElement("canvas");
  private ctx = this.sheet.getContext("2d")!;
  private texture: T.CanvasTexture;
  private stamps = new Map<string, number>();
  private mesh: T.InstancedMesh;
  private slots = new T.InstancedBufferAttribute(new Float32Array(4096), 1);
  private index = 0;
  constructor(world: T.Object3D) {
    this.sheet.width = 4096;
    this.sheet.height = 2048;
    this.texture = new T.CanvasTexture(this.sheet);
    this.texture.colorSpace = T.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const material = new T.MeshStandardMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const geo = new T.PlaneGeometry();
    geo.setAttribute("slot", this.slots);
    material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "attribute float slot;\n" +
        shader.vertexShader.replace(
          "#include <uv_vertex>",
          `
    #include <uv_vertex>
    vMapUv=(uv+vec2(mod(slot,16.),31.-floor(slot/16.)))/vec2(16.,32.);
   `,
        );
    };
    this.mesh = new T.InstancedMesh(geo, material, 4096);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    world.add(this.mesh);
  }
  write(
    text: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    yaw: number,
    color = 0xf5eee0,
    pitch = 0,
  ) {
    let slot = this.stamps.get(text);
    if (slot === undefined) {
      slot = this.stamps.size;
      if (slot >= 512) {
        slot = 0;
        this.stamps.clear();
      }
      this.stamps.set(text, slot);
      const cx = (slot % 16) * 256,
        cy = Math.floor(slot / 16) * 64,
        ctx = this.ctx;
      ctx.clearRect(cx, cy, 256, 64);
      ctx.font = "900 54px Arial";
      ctx.fillStyle = "white";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, cx + 128, cy + 34, 249);
      this.texture.needsUpdate = true;
    }
    transform.position.set(x, y, z);
    transform.rotation.set(pitch, yaw, 0, "YXZ");
    transform.scale.set(w, h, 1);
    transform.updateMatrix();
    this.mesh.setMatrixAt(this.index, transform.matrix);
    this.mesh.setColorAt(this.index, tint.setHex(color));
    this.slots.setX(this.index++, slot);
  }
  finish() {
    this.mesh.count = this.index;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.slots.needsUpdate = true;
    this.index = 0;
  }
}
