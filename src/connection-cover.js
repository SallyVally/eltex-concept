import {
  BoxGeometry, CatmullRomCurve3, Color, DirectionalLight, HemisphereLight, LinearFilter, Mesh, MeshStandardMaterial,
  NeutralToneMapping, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial,
  SRGBColorSpace, TubeGeometry, Vector3, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { plug } from "./kit-scene.js";
import { firstUplink, makeMES2300 } from "./mes2300.js";
import { mobileGraphics, pixelRatio, frameInterval, samples, pageSceneActive, watchModal, observeScene } from "./render-performance.js";

const ramp = new Vector3();
const aim = new Vector3();

function cablePath(ports, length) {
  const slack = length === "RSM10PDAC2" ? .052 : 0;
  const [upper, lower] = ports;
  return new CatmullRomCurve3([
    upper.clone().add(new Vector3(0, 0, .040)),
    upper.clone().add(new Vector3(0, 0, .062)),
    new Vector3(.157, .115, .226 + slack * .38),
    new Vector3(.176 + slack * .54, .073, .241 + slack),
    new Vector3(.160 + slack * .31, .035, .249 + slack * .83),
    lower.clone().add(new Vector3(.016, -.008, .099 + slack * .42)),
    lower.clone().add(new Vector3(0, 0, .056)),
    lower.clone().add(new Vector3(0, 0, .040)),
  ]);
}

function signalMaterial(time) {
  return new ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: `
      varying vec2 vCable;
      varying vec3 vNormal;
      void main() {
        vCable = uv;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vCable;
      varying vec3 vNormal;
      float pulse(float distance) {
        float head = exp(-distance * distance * 1620.);
        float tail = smoothstep(-.17, -.016, distance) * (1. - smoothstep(-.026, .004, distance));
        return head * .89 + tail * .47;
      }
      void main() {
        float forward = fract(uTime * .26 + .20);
        float backward = 1. - fract(uTime * .26 + .10);
        float a = pulse(vCable.x - forward) * smoothstep(0., .1, forward) * (1. - smoothstep(.91, 1., forward));
        float b = pulse(backward - vCable.x) * smoothstep(0., .1, backward) * (1. - smoothstep(.91, 1., backward));
        float side = .24 + .76 * abs(normalize(vNormal).z);
        float stripeA = .56 + .44 * cos((vCable.y - .30) * 6.2832);
        float stripeB = .56 + .44 * cos((vCable.y - .72) * 6.2832);
        vec3 jacket = vec3(.012, .023, .060) * side + vec3(.038, .074, .197) * pow(side, 5.);
        vec3 light = a * stripeA * vec3(.26,.65,1.30) + b * stripeB * vec3(.48,.91,1.28);
        gl_FragColor = vec4(jacket + light,1.);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createFilm(target) {
  const uniforms = { tColor: { value: target.texture } };
  const material = new ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy,0.,1.); }
    `,
    fragmentShader: `
      uniform sampler2D tColor;
      varying vec2 vUv;
      void main() {
        vec3 color = texture2D(tColor,vUv).rgb;
        float vignette = smoothstep(.23,.71,length((vUv-.5)*vec2(.91,1.04)));
        gl_FragColor = vec4(color*(1.-vignette*.27),1.);
        #include <colorspace_fragment>
        float grain = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        gl_FragColor.rgb = max(vec3(0.), gl_FragColor.rgb + grain*.023);
      }
    `,
  });
  const scene = new Scene();
  scene.add(new Mesh(new PlaneGeometry(2, 2), material));
  return { scene, camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1) };
}

function createStudio(canvas, environment) {
  const options = { alpha: false, antialias: false, stencil: false };
  const context = canvas.getContext("webgl2", options);
  if (!context) return null;
  const renderer = new WebGLRenderer({ canvas, context, ...options });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  const target = new WebGLRenderTarget(1, 1, { minFilter: LinearFilter, magFilter: LinearFilter });
  target.samples = samples(renderer);
  const scene = new Scene();
  scene.background = new Color("#101520");
  scene.environment = environment(renderer);
  scene.environmentIntensity = .34;
  const softbox = new DirectionalLight("#fff1dd", 1.29);
  softbox.position.set(-.31, .37, .45);
  const rim = new DirectionalLight("#92adff", 2.12);
  rim.position.set(.49, .19, -.19);
  const fill = new DirectionalLight("#c4d5fb", .29);
  fill.position.set(.09, .02, .44);
  scene.add(softbox, rim, fill, new HemisphereLight("#dbe6ff", "#252939", .57));

  const model = makeMES2300(material => {
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vMetal;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMetal = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vMetal;")
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          vec3 p = floor(vMetal * vec3(10800., 13000., 4500.));
          float grit = fract(sin(dot(mod(p, 289.), vec3(15.27, 62.19, 51.21))) * 43758.5453);
          roughnessFactor = clamp(roughnessFactor + (grit - .5) * .19, .12, 1.);
          diffuseColor.rgb *= .93 + .14 * grit;
        `);
    };
  }).group;
  const units = [model, model.clone(true)];
  units[0].position.set(.029, .104, -.029);
  units[1].position.set(-.061, .016, .017);
  const ports = units.map(unit => {
    scene.add(unit);
    return new Vector3(...firstUplink).add(unit.position);
  });
  const support = new MeshStandardMaterial({ color: "#151a25", metalness: .48, roughness: .50 });
  for (const [x, y, z] of [[.143, .051, -.091], [-.094, .051, -.091], [.028, .009, .021], [-.186, .009, .021]]) {
    const foot = new Mesh(new BoxGeometry(.064, y * 2, .059), support);
    foot.position.set(x, y, z);
    scene.add(foot);
  }
  const floor = new Mesh(new PlaneGeometry(3, 3), new ShaderMaterial({
    vertexShader: `
      varying vec2 vFloor;
      void main() { vFloor = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }
    `,
    fragmentShader: `
      varying vec2 vFloor;
      void main() {
        vec2 p = vFloor;
        float pool = exp(-dot(p*vec2(3.1,3.8),p*vec2(3.1,3.8)));
        float shadow = exp(-dot((p+vec2(.044,.014))*vec2(5.3,12.),(p+vec2(.044,.014))*vec2(5.3,12.)));
        gl_FragColor = vec4((vec3(.004,.006,.010)+pool*vec3(.012,.017,.032)) * (1.-.73*shadow),1.);
      }
    `,
  }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const jacket = new MeshStandardMaterial({ color: "#203467", roughness: .48, metalness: .18 });
  for (const point of ports) scene.add(plug(point, jacket));
  const time = { value: 0 };
  const cable = new Mesh(new TubeGeometry(cablePath(ports, "RSM10PDAC1"), 128, .00325, 16, false), signalMaterial(time));
  scene.add(cable);
  const camera = new PerspectiveCamera(38, 1, .015, 6);
  let length = "RSM10PDAC1";

  return {
    renderer, scene, camera, target, film: createFilm(target), softbox, time,
    select(first, second, nextLength) {
      for (const [index, power] of [first, second].entries()) {
        units[index].getObjectByName("power-AC").visible = power === "AC";
        units[index].getObjectByName("power-DC").visible = power === "DC";
      }
      if (nextLength !== length) {
        cable.geometry.dispose();
        cable.geometry = new TubeGeometry(cablePath(ports, nextLength), 128, .00325, 16, false);
        length = nextLength;
      }
    },
  };
}

export function mountConnectionCover(environment, reducedMotion, forceMotion) {
  const art = document.querySelector(".cover-art:has(#connection-canvas)");
  if (!art) return;
  const canvas = art.querySelector("canvas");
  const motionButton = art.querySelector(".cover-motion");
  const kit = document.querySelector("#kit-order");
  const narrow = matchMedia("(max-width: 960px)");
  const key = "eltex-corporate.connection-motion";
  let choice = forceMotion ? "on" : null;
  try { choice ??= localStorage.getItem(key); } catch {}
  let studio, visible, requested, elapsed = 0, previous = 0, dirty = true, suspended = false;

  const playing = () => choice === "on" || (choice !== "off" && !reducedMotion.matches);
  function updateButton() {
    const active = playing();
    const label = active ? "Приостановить анимацию" : "Включить анимацию";
    motionButton.dataset.playing = String(active);
    motionButton.title = label;
    motionButton.setAttribute("aria-label", label);
  }

  function schedule() {
    if (studio && visible && !suspended && pageSceneActive() && !requested) requested = requestAnimationFrame(draw);
  }

  function draw(now) {
    requested = 0;
    if (!visible || suspended || !pageSceneActive()) { previous = 0; return; }
    const { renderer, scene, camera, target, film, softbox, time } = studio;
    const motion = playing();
    const delta = previous ? now - previous : 0;
    if (motion && !dirty && delta > 0 && delta < Math.max(28,frameInterval())) { schedule(); return; }
    if (motion) elapsed += Math.min(delta, 92) / 1000;
    previous = now;
    const { clientWidth: width, clientHeight: height } = art;
    if (!width || !height) return;
    if (dirty) {
      const ratio = pixelRatio(width,height,1.45,1000000);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      target.setSize(canvas.width, canvas.height);
      const nextSamples = samples(renderer);
      if (target.samples !== nextSamples) { target.dispose(); target.samples = nextSamples; }
      camera.aspect = width / height;
      dirty = false;
    }
    const compact = narrow.matches;
    const reveal = Math.sin(Math.min(elapsed / 5.4, 1) * Math.PI / 2);
    ramp.set(.37 + reveal * .103, .184 + reveal * .043, .520 + reveal * .105);
    aim.set(.110 - reveal * .056, .073 - reveal * .005, .125 - reveal * .030);
    if (compact) ramp.x -= .013;
    camera.position.copy(ramp);
    camera.lookAt(aim);
    const horizontal = compact ? 42 + reveal * 9 : 39 + reveal * 8;
    const vertical = 2 * Math.atan(Math.tan(horizontal * Math.PI / 360) / camera.aspect) * 180 / Math.PI;
    camera.fov = compact ? Math.max(19, vertical) : Math.max(36, vertical);
    camera.updateProjectionMatrix();
    time.value = elapsed;
    softbox.position.x = -.31 + Math.sin(elapsed * .34) * .095;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(film.scene, film.camera);
    if (canvas.hidden) {
      canvas.hidden = false;
      motionButton.hidden = false;
      art.dataset.live = "ready";
    }
    if (motion) schedule();
  }

  function select() {
    const { first, second, cable } = kit.elements;
    studio?.select(first.value, second.value, cable.value);
    previous = 0;
    schedule();
  }

  observeScene(art,nextVisible => {
    visible = nextVisible;
    previous = 0;
    if (visible && !studio && !art.dataset.live) {
      try { studio = createStudio(canvas, environment); } catch {}
      if (studio) select();
      else art.dataset.live = "still";
    }
    schedule();
  });
  new ResizeObserver(() => { dirty = true; schedule(); }).observe(art);
  mobileGraphics.addEventListener("change", () => { dirty = true; schedule(); });
  watchModal(() => { previous = 0; schedule(); });
  document.addEventListener("visibilitychange", () => { previous = 0; schedule(); });
  reducedMotion.addEventListener("change", () => { updateButton(); previous = 0; schedule(); });
  kit.addEventListener("change", select);
  motionButton.addEventListener("click", () => {
    choice = playing() ? "off" : "on";
    try { localStorage.setItem(key, choice); } catch {}
    updateButton();
    previous = 0;
    schedule();
  });
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    suspended = true;
    canvas.hidden = true;
    motionButton.hidden = true;
    art.dataset.live = "still";
  });
  canvas.addEventListener("webglcontextrestored", () => {
    suspended = false;
    dirty = true;
    previous = 0;
    schedule();
  });
  updateButton();
}
