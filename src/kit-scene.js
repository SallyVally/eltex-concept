import {
  CatmullRomCurve3, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NeutralToneMapping, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  SRGBColorSpace, TubeGeometry, Vector3, WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { firstUplink, makeMES2300 } from "./mes2300.js";
import { mobileGraphics, pixelRatio, frameInterval, pageSceneActive, watchModal, observeScene } from "./render-performance.js";

const views = {
  wide: { target: new Vector3(.017, .013, .055), width: .69, height: .65, azimuth: .27, elevation: .88 },
  ports: { target: new Vector3(.169, .017, .150), width: .42, height: .44, azimuth: .24, elevation: .88 },
};

function contactShadow(x, z) {
  const shadow = new Mesh(new PlaneGeometry(.53, .31), new ShaderMaterial({
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vUv;
      void main() {
        vec2 edge = abs(vUv - .5) - vec2(.37, .30);
        float distanceToBase = length(max(edge, 0.)) + min(max(edge.x, edge.y), 0.);
        gl_FragColor = vec4(.008, .011, .018, .75 * (1. - smoothstep(-.02, .10, distanceToBase)));
      }`,
    transparent: true,
    depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(x, -.0015, z);
  return shadow;
}

export function plug(position, jacket) {
  const connector = new Group();
  connector.position.copy(position);
  const metal = new MeshStandardMaterial({ color: "#87929e", roughness: .32, metalness: .82 });
  const pull = new MeshStandardMaterial({ color: "#344d8f", roughness: .46 });
  function part(width, height, depth, radius, y, z, material) {
    const mesh = new Mesh(new RoundedBoxGeometry(width, height, depth, 2, radius), material);
    mesh.position.set(0, y, z);
    connector.add(mesh);
  }
  part(.0125, .0088, .033, .0008, 0, .0115, metal);
  part(.0136, .0096, .011, .0011, 0, .026, metal);
  part(.011, .0031, .014, .00075, .0052, .025, pull);
  part(.0072, .006, .014, .00135, 0, .036, jacket);
  for (let index = 0; index < 3; index++) part(.0078, .0066, .0014, .0006, 0, .034 + index * .003, jacket);
  return connector;
}

function cablePath(first, second, length) {
  const slack = length === "RSM10PDAC2" ? .045 : 0;
  return new CatmullRomCurve3([
    first.clone().add(new Vector3(0, 0, .040)),
    first.clone().add(new Vector3(0, .001, .066)),
    new Vector3(.229, .010, .020),
    new Vector3(.277 + slack, .007, .111),
    new Vector3(.268 + slack, .009, .235),
    new Vector3(.211 + slack * .45, .012, .356 + slack),
    new Vector3(.126, .011, .365 + slack),
    second.clone().add(new Vector3(.003, .001, .068)),
    second.clone().add(new Vector3(0, 0, .040)),
  ]);
}

function createKit(canvas, createEnvironment) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.03;
  const scene = new Scene();
  scene.background = new Color("#202631");
  scene.environment = createEnvironment(renderer);
  scene.environmentIntensity = .58;
  scene.add(new HemisphereLight("#e8eeff", "#484854", .89));
  const key = new DirectionalLight("#fff3df", 1.95);
  key.position.set(-.37, .72, .42);
  scene.add(key);
  const rim = new DirectionalLight("#a6bdff", 1.44);
  rim.position.set(.56, .26, -.43);
  scene.add(rim);

  const floor = new Mesh(new PlaneGeometry(4, 4), new MeshBasicMaterial({ color: "#232934" }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.002;
  scene.add(floor);

  const finish = makeMES2300(() => {}).group;
  const units = [finish, finish.clone(true)];
  units[0].position.set(.032, 0, -.171);
  units[1].position.set(-.057, 0, .145);
  const ports = units.map(unit => {
    scene.add(contactShadow(unit.position.x, unit.position.z), unit);
    return new Vector3(...firstUplink).add(unit.position);
  });
  const jacket = new MeshStandardMaterial({ color: "#436cc5", roughness: .47, metalness: .09 });
  for (const point of ports) scene.add(plug(point, jacket));
  const cable = new Mesh(new TubeGeometry(cablePath(...ports, "RSM10PDAC1"), 92, .0032, 10, false), jacket);
  scene.add(cable);
  let length = "RSM10PDAC1";

  return {
    renderer, scene, key, camera: new OrthographicCamera(-1, 1, 1, -1, .03, 4),
    labelAnchors: units.map(unit => unit.position.clone().add(new Vector3(.133, .045, .040))),
    select(first, second, nextLength) {
      for (const [unit, power] of [[units[0], first], [units[1], second]]) {
        unit.getObjectByName("power-AC").visible = power === "AC";
        unit.getObjectByName("power-DC").visible = power === "DC";
      }
      if (nextLength !== length) {
        cable.geometry.dispose();
        cable.geometry = new TubeGeometry(cablePath(...ports, nextLength), 92, .0032, 10, false);
        length = nextLength;
      }
    },
  };
}

export function mountKitScene(createEnvironment, reducedMotion, forceMotion) {
  const stage = document.querySelector(".kit-stage");
  const canvas = stage.querySelector("canvas");
  const controls = stage.querySelector(".kit-views");
  const labels = stage.querySelector(".kit-unit-labels");
  const form = document.querySelector("#kit-order");
  const { first, second, cable } = form.elements;
  const target = new Vector3();
  const projected = new Vector3();
  let studio, visible, requested, dirty = true, suspended = false;
  let shot = "wide", framing = 0, previous = 0, elapsed = 0;

  function schedule() {
    if (studio && visible && !suspended && pageSceneActive() && !requested) requested = requestAnimationFrame(draw);
  }

  function draw(now) {
    requested = 0;
    if (!visible || suspended || !pageSceneActive()) { previous = 0; return; }
    const { renderer, scene, camera, key } = studio;
    if (!dirty && previous && now-previous < frameInterval()) { schedule(); return; }
    const delta = previous ? Math.min((now - previous) / 1000, .10) : 1 / 60;
    previous = now;
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    if (dirty) {
      renderer.setPixelRatio(pixelRatio(width, height, 1.7, 1400000));
      renderer.setSize(width, height, false);
      dirty = false;
    }
    const motion = forceMotion || !reducedMotion.matches;
    const desired = shot === "ports" ? 1 : 0;
    framing = motion ? framing + (desired - framing) * (1 - Math.exp(-7 * delta)) : desired;
    if (Math.abs(framing - desired) < .001) framing = desired;
    const mix = name => views.wide[name] + (views.ports[name] - views.wide[name]) * framing;
    const ratio = width / height;
    const portrait = Math.max(0, Math.min(1, (1.18 - ratio) / .32));
    const extent = Math.max(mix("width") * (1 + portrait * .095) / ratio, mix("height"));
    if (motion) elapsed += delta;
    const azimuth = mix("azimuth") + (motion ? Math.sin(elapsed * .34) * .075 : 0);
    const elevation = mix("elevation") + portrait * .12;
    target.lerpVectors(views.wide.target, views.ports.target, framing);
    camera.position.set(Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation),
      Math.cos(elevation) * Math.cos(azimuth)).add(target);
    camera.lookAt(target);
    camera.left = -extent * ratio / 2;
    camera.right = -camera.left;
    camera.top = extent / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    key.position.x = -.37 + (motion ? .14 * Math.sin(elapsed * .61) : 0);
    renderer.render(scene, camera);
    for (const [index, anchor] of studio.labelAnchors.entries()) {
      projected.copy(anchor).project(camera);
      const x = (projected.x + 1) * width / 2 - 11.5;
      const y = (1 - projected.y) * height / 2 - 11.5;
      labels.children[index].style.transform = `translate(${x}px, ${y}px)`;
    }
    if (canvas.hidden) {
      canvas.hidden = false;
      controls.hidden = false;
      labels.hidden = false;
      stage.dataset.live = "ready";
    }
    if (motion || framing !== desired) schedule();
  }

  function select() {
    studio?.select(first.value, second.value, cable.value);
    previous = 0;
    schedule();
  }

  observeScene(stage, nextVisible => {
    visible = nextVisible;
    previous = 0;
    if (visible && !studio && !stage.dataset.live) {
      try {
        studio = createKit(canvas, createEnvironment);
        select();
      } catch (error) {
        stage.dataset.live = "diagram";
        console.warn("Схема подключения MES2300-24P", error.message);
      }
    }
    schedule();
  });
  new ResizeObserver(() => { dirty = true; schedule(); }).observe(stage);
  mobileGraphics.addEventListener("change", () => { dirty = true; schedule(); });
  watchModal(() => { previous = 0; schedule(); });
  document.addEventListener("visibilitychange", () => { previous = 0; schedule(); });
  reducedMotion.addEventListener("change", schedule);
  form.addEventListener("change", select);
  controls.addEventListener("click", event => {
    const button = event.target.closest("[data-kit-shot]");
    if (!button) return;
    shot = button.dataset.kitShot;
    for (const option of controls.children) option.setAttribute("aria-pressed", String(option === button));
    previous = 0;
    schedule();
  });
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    suspended = true;
    canvas.hidden = true;
    controls.hidden = true;
    labels.hidden = true;
    stage.dataset.live = "diagram";
  });
  canvas.addEventListener("webglcontextrestored", () => { suspended = false; dirty = true; schedule(); });
}
