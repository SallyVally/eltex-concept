import {
  BoxGeometry, BufferAttribute, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial,
  Path, PlaneGeometry, Shape, SRGBColorSpace,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mobileGraphics } from "./render-performance.js";

const width = .430;
const height = .044;
const depth = .203;
const face = depth / 2;
const imageX = value => (value - 900) * width / 1650;
const imageY = value => .0434 - (value - 389) * height / 157;
const imageWidth = value => value * width / 1650;
const imageHeight = value => value * height / 157;
const rj45Columns = [660, 719, 778, 837, 901, 961, 1020, 1079, 1143, 1203, 1262, 1322];
const uplinks = [1401, 1481, 1561, 1642];
const portGroups = [749, 990, 1232.5];
const upperVentRuns = [[107, 11], [362, 8], [558, 8], [754, 8], [949, 8], [1144, 8], [1340, 8], [1535, 9]];
const lowerVentRuns = [[110, 11], [363, 8], [558, 8], [753, 8], [947, 8], [1141, 8], [1335, 8], [1529, 9]];

function roundedRect(path, x, y, w, h, radius) {
  const l = x - w / 2, r = x + w / 2, b = y - h / 2, t = y + h / 2;
  path.moveTo(l + radius, b);
  path.lineTo(r - radius, b);
  path.quadraticCurveTo(r, b, r, b + radius);
  path.lineTo(r, t - radius);
  path.quadraticCurveTo(r, t, r - radius, t);
  path.lineTo(l + radius, t);
  path.quadraticCurveTo(l, t, l, t - radius);
  path.lineTo(l, b + radius);
  path.quadraticCurveTo(l, b, l + radius, b);
  return path;
}

function polygon(path, points) {
  path.moveTo(...points[0]);
  for (const point of points.slice(1)) path.lineTo(...point);
  path.closePath();
  return path;
}

function hexagon(x, y, rx, ry) {
  return polygon(new Path(), Array.from({ length: 6 }, (_, index) => {
    const angle = Math.PI / 6 + index * Math.PI / 3;
    return [imageX(x + rx * Math.cos(angle)), imageY(y + ry * Math.sin(angle))];
  }));
}

function circularHole(x, y, radius) {
  const segments = mobileGraphics.matches ? 10 : 18;
  return polygon(new Path(), Array.from({ length: segments }, (_, index) => {
    const angle = index * Math.PI * 2 / segments;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  }));
}

function imageRect(path, x, y, w, h, radius = .00022) {
  return roundedRect(path, imageX(x), imageY(y), imageWidth(w), imageHeight(h), radius);
}

function metalSheet(outline, holes, thickness) {
  outline.holes.push(...holes);
  return new ExtrudeGeometry(outline, { depth: thickness, steps: 1, bevelEnabled: false, curveSegments: 3 });
}

function jackPath(path, x, y, inverted) {
  const points = [
    [-24, -15], [-19, -15], [-19, -18], [19, -18], [19, -15], [24, -15], [24, 16],
    [15, 16], [15, 19], [-15, 19], [-15, 16], [-24, 16],
  ];
  return polygon(path, points.map(([dx, dy]) => [imageX(x + dx), imageY(y + (inverted ? -dy : dy))]));
}

function makeSilkscreen(dc) {
  const canvas = document.createElement("canvas");
  canvas.width = mobileGraphics.matches ? 2048 : 4096;
  canvas.height = mobileGraphics.matches ? 200 : 400;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(canvas.width / 1650, 0, 0, canvas.height / 157, -75 * canvas.width / 1650, -389 * canvas.height / 157);
  ctx.fillStyle = "#25292d";
  ctx.textBaseline = "middle";
  function print(text, x, y, size, align = "left", weight = 500) {
    ctx.font = `${weight} ${size}px Arial, sans-serif`;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  }
  print(dc ? "36–72 V DC" : "200–240 V AC  50–60 Hz", dc ? 161 : 135, 416, 10.1);
  if (dc) {
    print("−", 179, 431, 10.5, "center");
    print("+", 198, 431, 10.5, "center");
  }
  print("1…24  ·  10/100/1000BASE-T  802.3at PoE+", 280, 419, 8.6);
  print("XG1…XG4  ·  1000BASE-X / 10GBASE-R", 280, 430, 8.6);
  print("UnitID", 497, 417, 10);
  print("F", 516, 450, 8.7);
  print("Console", 572, 462, 10.1, "center");
  for (const [index, title] of ["Power", "Master", "Status", "PoE"].entries()) {
    print(title, 497, 473 + index * 16, 9.5, "right");
  }
  for (const [index, x] of rj45Columns.entries()) {
    print(String(index * 2 + 1), x, 416, 9.2, "center");
    print(String(index * 2 + 2), x, 529, 9.2, "center");
  }
  for (const [index, x] of uplinks.entries()) print(`XG${index + 1}`, x, 474, 9.9, "center");
  print("LNK", 1692, 492, 9.5);
  print("SPD", 1692, 509, 9.5);
  const logo = [[1519, 418], [1524, 414], [1528, 420]];
  ctx.beginPath();
  ctx.moveTo(...logo[0]);
  ctx.lineTo(...logo[1]);
  ctx.lineTo(...logo[2]);
  ctx.lineWidth = 1.65;
  ctx.strokeStyle = ctx.fillStyle;
  ctx.stroke();
  for (const [x, y] of logo) {
    ctx.beginPath();
    ctx.arc(x, y, 2.45, 0, 2 * Math.PI);
    ctx.fill();
  }
  print("ELTEX", 1535, 417, 14.3, "left", 650);
  print("MES2300-24P", 1603, 417, 11.6);
  ctx.beginPath();
  ctx.moveTo(379, 531);
  ctx.lineTo(396, 531);
  ctx.lineTo(387.5, 516);
  ctx.closePath();
  ctx.lineWidth = .85;
  ctx.stroke();
  print("✶", 387.5, 526, 9.5, "center");
  print("CLASS 1", 411, 519, 7.7);
  print("LASER DEVICE", 402, 528, 7.7);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function makeMES2300(finishMetal) {
  const group = new Group();
  group.name = "MES2300-24P";
  const powerVariants = { AC: new Group(), DC: new Group() };
  group.add(...Object.values(powerVariants));
  const coating = new MeshStandardMaterial({ color: "#e7e7e5", metalness: .08, roughness: .64 });
  const sideCoating = coating.clone();
  sideCoating.vertexColors = true;
  const fascia = new MeshStandardMaterial({ color: "#e5e5e2", metalness: .10, roughness: .57 });
  const jackShield = new MeshStandardMaterial({ color: "#d0d1cf", metalness: .40, roughness: .40 });
  const zinc = new MeshStandardMaterial({ color: "#b4b8b8", metalness: .78, roughness: .31 });
  const bareEdge = new MeshStandardMaterial({ color: "#929697", metalness: .68, roughness: .36 });
  const plastic = new MeshStandardMaterial({ color: "#202225", roughness: .61 });
  const shade = new MeshStandardMaterial({ color: "#100f11", roughness: .94 });
  const gold = new MeshStandardMaterial({ color: "#b99358", metalness: .73, roughness: .33 });
  const pin = new MeshStandardMaterial({ color: "#b9a593", metalness: .75, roughness: .34 });
  const unlit = new MeshStandardMaterial({ color: "#4b514a", metalness: .11, roughness: .52 });
  const led = new MeshStandardMaterial({ color: "#b7ba71", roughness: .43 });
  const display = new MeshStandardMaterial({ color: "#44494a", metalness: .08, roughness: .5 });
  const segment = new MeshStandardMaterial({ color: "#8a8b6d", roughness: .62 });
  for (const mat of [coating, sideCoating, fascia, jackShield, zinc, bareEdge]) finishMetal(mat);

  const batches = new Map();
  let destination = batches;
  function stage(geometry, material, x = 0, y = 0, z = 0) {
    const surface = geometry.index ? geometry.toNonIndexed() : geometry;
    if (surface !== geometry) geometry.dispose();
    surface.translate(x, y, z);
    surface.deleteAttribute("uv");
    if (!destination.has(material)) destination.set(material, []);
    destination.get(material).push(surface);
  }
  function block(material, x, y, z, w, h, d, radius = 0) {
    stage(radius ? new RoundedBoxGeometry(w, h, d, mobileGraphics.matches ? 1 : 2, radius) : new BoxGeometry(w, h, d), material, x, y, z);
  }
  function faceShape(material, path, holes, thickness, z) {
    stage(metalSheet(path, holes, thickness), material, 0, 0, z - thickness);
  }
  function light(material, x, y, z, radius) {
    stage(new CylinderGeometry(radius, radius * .85, .00086, 18).rotateX(Math.PI / 2), material, imageX(x), imageY(y), z);
  }

  const frontWindows = [
    imageRect(new Path(), 573, 495, 66, 51, .00052),
    ...portGroups.map(x => imageRect(new Path(), x, 472, 239, 94, .00024)),
    ...uplinks.map(x => imageRect(new Path(), x, 502, 61, 40, .00035)),
    ...uplinks.flatMap(x => [491, 509].map(y =>
      circularHole(imageX(x + 40), imageY(y), .00134))),
  ];
  const ventRow = (x, y, count, pitch, radiusY) => Array.from({ length: count }, (_, index) =>
    hexagon(x + index * pitch, y, 8.6, radiusY));
  const vents = [
    ...upperVentRuns.flatMap(([x, count]) => ventRow(x, 395, count, 19.55, 4.8)),
    ...ventRow(647, 405, 37, 19.54, 4.0),
    ...lowerVentRuns.flatMap(([x, count]) => ventRow(x, 540, count, 19.44, 4.9)),
    ...ventRow(1369, 407.5, 7, 19.5, 7.45),
    ...ventRow(1378, 425, 6, 19.5, 7.8),
    ...ventRow(1368, 441.5, 18, 19.45, 7.8),
    ...ventRow(1377, 458, 17, 19.5, 7.8),
  ];
  for (const [index, center] of portGroups.entries()) {
    const holes = rj45Columns.slice(index * 4, index * 4 + 4)
      .flatMap(x => [jackPath(new Path(), x, 446, false), jackPath(new Path(), x, 500, true)]);
    faceShape(jackShield, imageRect(new Shape(), center, 472, 237, 92, .00021), holes, .0009, face - .00041);
    block(shade, imageX(center), imageY(472), face - .013,
      imageWidth(234), imageHeight(94), .002);
  }
  for (const x of rj45Columns) {
    for (const [y, orientation] of [[446, 1], [500, -1]]) {
      const center = imageY(y);
      block(plastic, imageX(x), center + orientation * .00405, face - .0052, .0113, .00185, .0076, .00015);
      block(plastic, imageX(x), center - orientation * .00435, face - .0064, .0110, .0012, .006, .00015);
      for (let contact = 0; contact < 8; contact++) {
        const contactX = imageX(x) + (contact - 3.5) * .00091;
        const strip = new BoxGeometry(.00040, .00023, .0038).rotateX(.27 * orientation);
        stage(strip, gold, contactX, center + orientation * .00272, face - .0064);
      }
      const ledY = center + orientation * .00405;
      block(led, imageX(x - 18), ledY, face - .00046, .00150, .00078, .0009, .00013);
      block(unlit, imageX(x + 18), ledY, face - .00046, .00144, .00078, .0009, .00013);
    }
  }

  for (const x of uplinks) {
    const opening = () => imageRect(new Path(), x, 502, 49.5, 27, .00018);
    faceShape(bareEdge, imageRect(new Shape(), x, 502, 58, 36, .00028), [opening()], .00145, face - .00065);
    faceShape(plastic, imageRect(new Shape(), x, 502, 56, 34, .00018), [opening()], .0081, face - .00210);
    block(shade, imageX(x), imageY(502), face - .014, imageWidth(55), imageHeight(32), .0015);
    for (const offset of [-22, 22]) {
      block(bareEdge, imageX(x + offset), imageY(501), face - .0064, .00048, .0047, .0040, .00011);
    }
    for (let contact = 0; contact < 7; contact++) {
      block(gold, imageX(x) + (contact - 3) * .00103, imageY(493.5), face - .0111,
        .00058, .00027, .00125, .00007);
    }
    light(unlit, x + 40, 491, face - .00063, .00122);
    light(unlit, x + 40, 509, face - .00063, .00122);
  }

  faceShape(jackShield, imageRect(new Shape(), 573, 495, 63, 48, .0005),
    [jackPath(new Path(), 573, 495, true)], .002, face - .00035);
  block(shade, imageX(573), imageY(495), face - .012, .0155, .0123, .002);
  block(display, imageX(474), imageY(438), face - .00012, imageWidth(33), imageHeight(53), .0012, .00045);
  for (const y of [419, 437, 455]) {
    block(segment, imageX(474), imageY(y), face + .00053, .0038, .00045, .00011);
  }
  for (const x of [465, 483]) for (const y of [429, 445]) {
    block(segment, imageX(x), imageY(y), face + .00053, .00044, .0031, .00011);
  }
  light(shade, 506, 450, face - .00038, .00088);
  for (let index = 0; index < 4; index++) light(unlit, 506, 472 + index * 16.3, face + .00006, .00145);

  block(coating, 0, height - .0015, -.0010, width - .0016, .0030, depth - .0018, .00125);
  block(bareEdge, 0, .0012, -.0009, width - .0018, .0024, depth - .0024, .00078);
  block(shade, 0, height / 2, face - .031, width - .004, height - .0048, .002);
  block(bareEdge, 0, height / 2, -face + .0015, width - .004, height - .005, .0026, .0007);
  for (const side of [-1, 1]) {
    const outline = roundedRect(new Shape(), 0, height / 2, depth - .003, height - .0050, .0010);
    const holes = [];
    for (let row = 0; row < 6; row++) {
      for (let column = 0; column < 8; column++) {
        const x = side * (-.080 + .0041 * column);
        const y = .0095 + row * .0049;
        holes.push(circularHole(x, y, .00098));
      }
    }
    const panel = metalSheet(outline, holes, .00075);
    const normals = panel.getAttribute("normal");
    const colors = new Float32Array(normals.count * 3);
    for (let index = 0; index < normals.count; index++) {
      colors.fill(Math.abs(normals.getZ(index)) > .5 ? 1 : .095, index * 3, index * 3 + 3);
    }
    panel.setAttribute("color", new BufferAttribute(colors, 3));
    panel.rotateY(side * Math.PI / 2);
    stage(panel, sideCoating, side * (width / 2 - .0011), 0, 0);
    block(shade, side * (width / 2 - .0042), height / 2, 0, .001, height - .007, depth - .010);
    for (const y of [.0061, .0378]) {
      stage(new CylinderGeometry(.00147, .0016, .00058, 12).rotateZ(Math.PI / 2),
        bareEdge, side * (width / 2 - .00018), y, .089);
    }
  }

  function collect(meshes, parent) {
    for (const [material, geometry] of meshes) {
      parent.add(new Mesh(mergeGeometries(geometry), material));
      for (const part of geometry) part.dispose();
    }
  }
  collect(batches, group);
  for (const [name, variant] of Object.entries(powerVariants)) {
    variant.name = `power-${name}`;
    destination = new Map();
    const dc = name === "DC";
    const socketCutout = dc
      ? imageRect(new Path(), 191, 473, 44, 64, .0006)
      : imageRect(new Path(), 195, 461, 117, 84, .0031);
    faceShape(fascia, roundedRect(new Shape(), 0, height / 2, width, height, .00115),
      [...frontWindows, ...vents, socketCutout], .00082, face);
    if (dc) {
      const terminal = new MeshStandardMaterial({ color: "#7bb884", roughness: .56 });
      const terminalDepth = face + .0019;
      const holes = [182, 199].flatMap(x => [
        circularHole(imageX(x), imageY(461.5), .00163),
        imageRect(new Path(), x, 485, 13, 19, .00025),
      ]);
      faceShape(terminal, imageRect(new Shape(), 191, 473, 43, 62, .00055), holes, .0049, terminalDepth);
      block(shade, imageX(191), imageY(474), face - .0044, .0123, .0179, .0013, .0003);
      for (const x of [182, 199]) {
        stage(new CylinderGeometry(.00124, .00124, .00065, 16).rotateX(Math.PI / 2), pin,
          imageX(x), imageY(461.5), terminalDepth - .0014);
        block(shade, imageX(x), imageY(461.5), terminalDepth - .00106, .0017, .00038, .0001);
      }
    } else {
      const opening = polygon(new Path(), [
        [-44,-25], [-34,-34], [34,-34], [44,-25], [44,28], [35,34], [-35,34], [-44,28],
      ].map(([x, y]) => [imageX(195 + x), imageY(461 + y)]));
      faceShape(plastic, imageRect(new Shape(), 195, 461, 122, 89, .0040), [opening], .0054, face + .0013);
      block(shade, imageX(195), imageY(462), face - .021, .030, .021, .002, .0012);
      for (const [x, y] of [[195, 447], [173, 466], [217, 466]]) {
        block(pin, imageX(x), imageY(y), face - .011, .0011, .0031, .009, .00022);
      }
    }
    collect(destination, variant);
    const text = new Mesh(new PlaneGeometry(width, height), new MeshStandardMaterial({
      map: makeSilkscreen(dc), transparent: true, depthWrite: false, polygonOffset: true,
      polygonOffsetFactor: -1, roughness: .8,
    }));
    text.position.set(0, .0214, face + .000075);
    variant.add(text);
  }
  const showPower = name => {
    powerVariants.AC.visible = name === "AC";
    powerVariants.DC.visible = name === "DC";
  };
  showPower("AC");
  return { group, showPower };
}

export const firstUplink = [imageX(uplinks[0]), imageY(502), face];
