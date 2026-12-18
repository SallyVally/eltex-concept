import {
  BoxGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry,
  Group, LatheGeometry, Mesh, MeshStandardMaterial, Path, PlaneGeometry, Shape,
  SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mobileGraphics } from "./render-performance.js";

const v = (x, y, z) => new Vector3(x, y, z);
function surface(color, roughness, metalness = 0) {
  const material = new MeshStandardMaterial({ color, roughness, metalness });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSurface;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurface = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSurface;")
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        vec3 samplePoint = vSurface * vec3(13700., 4700., 9600.);
        vec3 p = floor(samplePoint);
        float grit = fract(sin(dot(mod(p, 289.), vec3(15.27,62.19,51.21))) * 43758.5453) - .5;
        float resolved = 1. - smoothstep(.25,1.3,length(fwidth(samplePoint)));
        float streak = sin(vSurface.z*19300. + sin(vSurface.x*1800.)*.6);
        float streakWeight = 1. - smoothstep(.3,1.9,abs(fwidth(vSurface.z*19300.)));
        roughnessFactor = clamp(roughnessFactor + grit*.17*resolved + streak*.025*streakWeight,.13,.98);
        diffuseColor.rgb *= 1. + grit*.054*resolved;
      `);
  };
  return material;
}
const plastic = (color, roughness = .58) => surface(color, roughness);
const metal = (color, roughness = .29) => surface(color, roughness, .88);

function mesh(group, geometry, material, x = 0, y = 0, z = 0) {
  const object = new Mesh(geometry, material);
  object.position.set(x, y, z);
  group.add(object);
  return object;
}

function box(group, material, x, y, z, w, h, d, radius = 0) {
  const geometry = radius ? new RoundedBoxGeometry(w, h, d, mobileGraphics.matches ? 2 : 3, radius) : new BoxGeometry(w, h, d);
  return mesh(group, geometry, material, x, y, z);
}

export function batchArticleMeshes(group) {
  const batches = new Map();
  group.updateMatrixWorld(true);
  group.traverse(object => {
    if (!object.isMesh || object.material.map || object.material.transparent) return;
    const material = object.material;
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
    geometry.applyMatrix4(object.matrixWorld);
    geometry.deleteAttribute("uv");
    const batch = batches.get(material) ?? { material, objects: [], geometries: [] };
    batch.objects.push(object);
    batch.geometries.push(geometry);
    batches.set(material,batch);
  });
  for (const { material, objects, geometries } of batches.values()) {
    if (objects.length < 2) { geometries[0].dispose(); continue; }
    const combined = mergeGeometries(geometries);
    if (combined) {
      for (const object of objects) {
        object.removeFromParent();
        object.geometry.dispose();
      }
      group.add(new Mesh(combined,material));
    }
    for (const geometry of geometries) geometry.dispose();
  }
}

function label(group, width, length, x, y, z, sku, fiber) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ebe8da";
  ctx.fillRect(0, 0, 1024, 384);
  ctx.fillStyle = "#172b69";
  ctx.beginPath();
  ctx.moveTo(32, 90); ctx.lineTo(102, 24); ctx.lineTo(102, 152); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#b73332";
  ctx.beginPath();
  ctx.moveTo(110, 28); ctx.lineTo(177, 88); ctx.lineTo(110, 88); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#20201d";
  ctx.font = "bold 58px Arial";
  ctx.fillText("РУСМОДУЛЬ", 193, 91);
  ctx.font = "bold 41px Arial";
  ctx.fillText(sku, 40, 204);
  ctx.font = "35px Arial";
  ctx.fillText(fiber ? "10G  WDM   TX 1270   LC" : "10G  SFP+ DAC", 40, 270);
  ctx.font = "31px Arial";
  ctx.fillText("rusmod.ru", 40, 337);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const decal = mesh(group, new PlaneGeometry(length, width),
    new MeshStandardMaterial({ map: texture, roughness: .64 }), x, y, z);
  decal.rotation.x = -Math.PI / 2;
  decal.rotateZ(Math.PI / 2);
}

function transceiver(sku, fiber) {
  const group = new Group();
  const casing = metal("#c2bfb7", .32);
  const plated = metal("#c2a876", .34);
  const gold = metal("#d2a442", .25);
  const dark = plastic("#202123", .48);
  const board = plastic("#284f40", .74);
  const w = .014, h = .009, l = .057;
  box(group, casing, 0, 0, 0, w, h, l, .0008);
  box(group, plated, 0, .00375, -.003, .0138, .0022, .043, .00052);
  box(group, casing, 0, .0006, -.0232, .015, .0105, .012, .00065);
  box(group, dark, 0, .0005, -.0293, .0123, .0083, .0053, .0011);
  if (fiber) {
    box(group, dark, 0, 0, -.0317, .0095, .006, .001, .0005);
    box(group, plastic("#354044"), 0, 0, -.032, .0058, .0045, .001, .0005);
  }
  for (const x of [-.0055, .0055]) {
    for (let i = 0; i < 3; i++) {
      box(group, dark, x, -.0015 + i * .002, -.015, .0023, .0005, .005, .0002);
      box(group, plated, x, .005, -.011 + i * .0032, .0024, .00045, .0019, .00016);
    }
    const screw = mesh(group, new CylinderGeometry(.0011, .0011, .0004, 24), casing, x*.78, .0061, -.0227);
    box(group, dark, screw.position.x, .00632, screw.position.z, .0014, .0001, .00019);
    box(group, dark, screw.position.x, .00632, screw.position.z, .00019, .0001, .0014);
  }
  for (const x of [-.00702,.00702]) {
    for (let i=0;i<4;i++) box(group, dark, x, -.0015+i*.0012, -.014-i*.0005, .00016, .00019, .0045, .00006);
    box(group, dark, x, .0025, .005, .00015, .00018, .025);
  }
  box(group, casing, 0, -.0026, .031, .014, .0028, .012, .0005);
  for (const x of [-.0061, .0061]) box(group, plated, x, .0013, .030, .0011, .0068, .013, .0004);
  box(group, board, 0, .0001, .0305, .011, .001, .013, .0003);
  for (let i = 0; i < 10; i++) {
    box(group, gold, (i - 4.5) * .00103, .00072, .033, .00079, .00013, .0045, .00007);
  }
  for (let i=0;i<5;i++) {
    const padX=(i-2)*.00165;
    box(group, gold, padX, .00066, .0262, .00025, .00007, .00030, .00007);
  }
  for (const x of [-.0047, .0047]) {
    box(group, plated, x, .0058, -.026, .001, .0008, .008, .0003);
  }
  label(group, .0118, .0257, 0, .005, .001, sku, fiber);
  return group;
}

function aperture(shape, cx, cy, length, radius, angle) {
  const hole = new Path();
  const points = [];
  for (let i = 0; i <= 16; i++) {
    const a = i * Math.PI / 8;
    const x = Math.cos(a) * radius + (Math.cos(a) > 0 ? length / 2 : -length / 2);
    const y = Math.sin(a) * radius;
    points.push(new Vector2(cx + x*Math.cos(angle) - y*Math.sin(angle), cy + x*Math.sin(angle) + y*Math.cos(angle)));
  }
  hole.moveTo(points[0].x, points[0].y);
  for (const p of points.slice(1)) hole.lineTo(p.x, p.y);
  hole.closePath();
  shape.holes.push(hole);
}

function accessPoint() {
  const group = new Group();
  const shell = plastic("#e8e8e5", .42);
  const base = plastic("#dededb", .58);
  const seams = plastic("#b8b9b7", .72);
  const inside = plastic("#242529", .83);
  const screw = metal("#aaaeb0", .37);
  const outline = [
    [0,.0545],[.015,.0545],[.035,.0538],[.052,.0519],[.071,.0468],
    [.086,.0407],[.099,.0330],[.108,.0230],[.113,.0140],[.115,.0080],
    [.114,.0045],[.110,.0022],[.106,.0020],
  ];
  function capHeight(r) {
    const upper = outline.findIndex(point => point[0] >= r);
    if (upper <= 0) return outline[0][1];
    const [r0,y0] = outline[upper-1], [r1,y1] = outline[upper];
    return y0+(y1-y0)*(r-r0)/(r1-r0);
  }
  const profile = [...outline].reverse().map(([r,y]) => new Vector2(r,y));
  const radialSegments = mobileGraphics.matches ? 80 : 128;
  mesh(group, new LatheGeometry(profile, radialSegments), shell);
  mesh(group, new CylinderGeometry(.1108, .1108, .0023, radialSegments), seams, 0, .0015, 0);
  mesh(group, new CylinderGeometry(.106, .106, .0045, mobileGraphics.matches ? 64 : 96), inside, 0, -.0009, 0);
  const face = new Shape();
  face.absarc(0, 0, .110, 0, Math.PI*2, false);
  for (let row = 0; row < 3; row++) {
    const radius = .072 + row*.012;
    const count = 27 + row*5;
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count + row*.075;
      if (Math.sin(a) < -.70 && Math.abs(Math.cos(a)) < .61) continue;
      aperture(face, radius*Math.cos(a), radius*Math.sin(a), .010 + row*.002, .0017, a + .66);
    }
  }
  const underside = mesh(group, new ExtrudeGeometry(face, { depth: .0018, bevelEnabled: false, curveSegments: 17 }), base, 0, -.0034, 0);
  underside.rotation.x = Math.PI / 2;
  box(group, seams, 0, -.0041, -.006, .063, .004, .064, .002);
  box(group, base, 0, -.0061, -.006, .056, .003, .056, .002);
  for (const x of [-.032, .032]) for (const z of [-.027, .015]) box(group, base, x, -.009, z, .006, .009, .010, .0014);
  box(group, inside, 0, -.0059, .064, .050, .0044, .029, .003);
  box(group, screw, 0, -.0091, .061, .016, .009, .015, .0004);
  box(group, inside, 0, -.0129, .061, .0125, .002, .010, .0004);
  for (let i=0;i<8;i++) box(group, metal("#c59f53", .4), (i-3.5)*.0011, -.014, .058, .0006, .00035, .005);
  for (let i=0; i<5;i++) {
    const a = i*Math.PI*2/5;
    const x = .102*Math.cos(a), z = .102*Math.sin(a);
    mesh(group, new CylinderGeometry(.0025,.0025,.0011,26), screw, x,-.0052,z);
    box(group, inside, x,-.0058,z,.0028,.0002,.00038);
    box(group, inside, x,-.0058,z,.00038,.0002,.0028);
  }
  const engraving = plastic("#d4d5d2", .58);
  const outer = mesh(group, new TorusGeometry(.059, .00017, 8, 128), engraving, 0, capHeight(.059)+.00013, 0);
  outer.rotation.x = Math.PI/2;
  const mark = new CatmullRomCurve3(Array.from({length: 97}, (_, j) => {
    const t = j*Math.PI*2/96;
    const r = .023 + .009*Math.cos(3*t) + .0025*Math.cos(6*t);
    const x = r*Math.cos(t), z = r*Math.sin(t);
    return v(x,capHeight(r)+.00013,z);
  }),true);
  mesh(group,new TubeGeometry(mark,128,.00018,6,true),engraving);
  mesh(group, new CylinderGeometry(.0012,.0012,.0005,22), inside, 0,.0548,0);
  return group;
}

function dacCable(sku = "RSM10PDAC1") {
  const group = new Group();
  const jacket = plastic("#202124", .36);
  const binding = plastic("#262729", .55);
  const points = [];
  const turns = sku === "RSM10PDAC2" ? 4.65 : 2.65;
  for (let i = 0; i <= 220; i++) {
    const t = i/220;
    const angle = -.83 + t * turns * Math.PI * 2;
    const r = .078 + .0055*t;
    points.push(v(Math.cos(angle)*r, .007 + (turns - .65)*.0065*t, Math.sin(angle)*r));
  }
  const first = points[0], last = points.at(-1);
  const a = points[1].clone().sub(first).normalize();
  const b = last.clone().sub(points.at(-2)).normalize();
  const start = first.clone().addScaledVector(a,-.031);
  const end = last.clone().addScaledVector(b,.031);
  const curve = new CatmullRomCurve3([start,first.clone().addScaledVector(a,-.014),...points,last.clone().addScaledVector(b,.014),end]);
  mesh(group, new TubeGeometry(curve,mobileGraphics.matches ? 180 : 280,.00315,mobileGraphics.matches ? 10 : 12,false), jacket);
  for (const [pos, tangent] of [[start,a.clone().negate()],[end,b]]) {
    const connector = transceiver(sku,false);
    connector.rotation.y = Math.atan2(tangent.x,tangent.z);
    connector.position.copy(pos).addScaledVector(tangent,.028);
    group.add(connector);
    const joint = pos.clone().addScaledVector(tangent,.002);
    const relief = mesh(group, new CylinderGeometry(.0045,.0031,.011,20), jacket, joint.x,joint.y,joint.z);
    relief.quaternion.setFromUnitVectors(v(0,1,0),tangent.clone().normalize());
    for (let i=0;i<5;i++) {
      const collar = mesh(group, new TorusGeometry(.0039-i*.00014,.00043,6,24), binding);
      collar.position.copy(pos).addScaledVector(tangent, .003-i*.0019);
      collar.quaternion.setFromUnitVectors(v(0,0,1),tangent.clone().normalize());
    }
  }
  for (const z of [-.080,.080]) {
    const lift = (turns - 2.65)*.0065;
    box(group,binding,0,.013 + lift/2,z,.004,.021 + lift,.015,.0018);
    box(group,binding,0,.025 + lift,z,.008,.003,.006,.0007);
  }
  group.userData.detailTarget = start.clone().addScaledVector(a,-.043).toArray();
  group.userData.contactTarget = start.clone().addScaledVector(a,-.061).toArray();
  return group;
}

export const articleModels = {
  "WEP-30L": {
    create: accessPoint, scale: 1.0,
    views: [
      { title: "Общий вид", position: [.22,.30,.43], target: [0,.025,0], width: .34, aperture: 0 },
      { title: "Нижняя сторона", position: [.11,-.28,.29], target: [0,-.005,.022], width: .28, aperture: .19 },
      { title: "Разъём", position: [.047,-.128,.14], target: [0,-.007,.06], width: .095, aperture: .50 },
    ],
  },
  RSM10PDAC1: {
    create: dacCable, scale: 1.0,
    views: [
      { title: "Общий вид", position: [.06,.43,.27], target: [0,.012,-.018], width: .34, aperture: 0 },
      { title: "Разъём", position: [.16,.15,.13], target: [0,.015,0], width: .092, aperture: .46, connector: true },
      { title: "Контакты", position: [.09,.13,.09], target: [0,.015,0], width: .063, aperture: .32, connector: "contactTarget" },
    ],
  },
  RSM10W24L20: {
    create: () => transceiver("RSM10W24L20",true), scale: 3.4,
    views: [
      { title: "Общий вид", position: [.35,.26,-.32], target: [0,0,0], width: .30, aperture: 0 },
      { title: "Контакты", position: [.16,.14,.27], target: [0,.006,.097], width: .115, aperture: .41 },
      { title: "Заглушка LC", position: [.12,.10,-.27], target: [0,0,-.094], width: .113, aperture: .39 },
    ],
  },
};
