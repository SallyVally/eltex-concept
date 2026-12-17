import {
  Color, DepthTexture, DirectionalLight, HalfFloatType, HemisphereLight, LinearFilter,
  Mesh, MeshBasicMaterial, NeutralToneMapping, OrthographicCamera, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SRGBColorSpace, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget,
} from "three";
import { makeMES2300 } from "./mes2300.js";
import { mountKitScene } from "./kit-scene.js";
import { mountConnectionCover } from "./connection-cover.js";
import { mountArticleStudio } from "./article-studio.js";

const cameraStage = document.querySelector(".product-camera");
const canvas = document.querySelector("#product-canvas");
const shotSelector = document.querySelector(".product-shots");
const powerLabels = document.querySelector("#power-comparison-labels");
const configuration = document.querySelector("#mes2300-options");
const query = new URLSearchParams(location.search);
const fullMotion = query.get("motion") === "on";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const shots = [
  { camera: [.468, .292, 1.102], target: [0, .021, 0], width: .53, portrait: .48, aperture: 0 },
  { camera: [-.142, .065, .259], target: [-.008, .030, .103], width: .164, portrait: .095, aperture: 1 },
  { camera: [.258, .062, .251], target: [.159, .029, .104], width: .127, portrait: .082, aperture: .60 },
  { camera: [-.247, .061, .254], target: [-.170, .026, .102], width: .112, portrait: .072, aperture: .48 },
  { camera: [-.247, .061, .254], target: [-.174, .025, .102], width: .112, portrait: .088, aperture: .32 },
].map(shot => ({
  ...shot, camera: new Vector3(...shot.camera), target: new Vector3(...shot.target),
}));

function lightCard(scene, width, height, position, color, strength) {
  const card = new Mesh(
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({ color: new Color(color).multiplyScalar(strength) }),
  );
  card.position.set(...position);
  card.lookAt(0, .025, .04);
  scene.add(card);
}

function studioReflection(renderer) {
  const studio = new Scene();
  studio.background = new Color("#373b44");
  lightCard(studio, 1.1, .24, [-.37, .68, .68], "#fff5e7", 8.5);
  lightCard(studio, .54, .12, [.11, .26, -.62], "#e7eeff", 5.7);
  lightCard(studio, .10, .45, [.68, .24, .24], "#dbe6ff", 4.2);
  lightCard(studio, .45, .16, [-.68, -.04, .35], "#fff7e6", 2.4);
  const pmrem = new PMREMGenerator(renderer);
  const reflection = pmrem.fromScene(studio, .007, .01, 3);
  pmrem.dispose();
  for (const card of studio.children) {
    card.geometry.dispose();
    card.material.dispose();
  }
  return reflection.texture;
}

mountKitScene(studioReflection, reducedMotion, fullMotion);
mountConnectionCover(studioReflection, reducedMotion, fullMotion);
mountArticleStudio(studioReflection, postProcess, reducedMotion, fullMotion);

const lightTravel = { value: 0 };

function finishMetal(material) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uLightTravel = lightTravel;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vStudioPosition;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvStudioPosition = (modelMatrix * vec4(position, 1.)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vStudioPosition;
        uniform float uLightTravel;
        float studioHash(vec3 v) {
          return fract(sin(dot(mod(v, 289.), vec3(12.9898,78.233,37.719))) * 43758.5453);
        }
        float studioFinish(vec3 v) {
          vec3 anchor = floor(v);
          vec3 f = fract(v);
          f = f*f*(3.-2.*f);
          vec2 offset = vec2(0.,1.);
          return mix(
            mix(mix(studioHash(anchor),studioHash(anchor+offset.yxx),f.x),
                mix(studioHash(anchor+offset.xyx),studioHash(anchor+offset.yyx),f.x),f.y),
            mix(mix(studioHash(anchor+offset.xxy),studioHash(anchor+offset.yxy),f.x),
                mix(studioHash(anchor+offset.xyy),studioHash(anchor+offset.yyy),f.x),f.y),f.z);
        }
      `)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        float finish = studioFinish(vStudioPosition * vec3(2300., 6100., 4800.));
        float focus = 1. - smoothstep(.3, 1.7, length(fwidth(vStudioPosition*5200.)));
        roughnessFactor = clamp(roughnessFactor + (finish-.5)*.19*focus, .08, .95);
        diffuseColor.rgb *= 1. + (finish-.5)*.063*focus;
      `)
      .replace("#include <opaque_fragment>", `
        vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
        float lid = smoothstep(.7,.995,worldNormal.y);
        float specularPosition = vStudioPosition.z - .28*vStudioPosition.x - uLightTravel;
        float strip = exp(-pow(abs(specularPosition)/.053, 3.));
        float returnLight = exp(-pow(specularPosition/.16, 2.));
        outgoingLight += vec3(.45,.46,.49) * (.16*strip + .025*returnLight) * lid;
        #include <opaque_fragment>
      `);
  };
}

function postProcess(target, camera) {
  const scene = new Scene();
  const material = new ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      tColor: { value: target.texture },
      tDepth: { value: target.depthTexture },
      uSize: { value: new Vector2() },
      uNear: { value: camera.near },
      uFar: { value: camera.far },
      uFocus: { value: 1 },
      uAperture: { value: 0 },
    },
    vertexShader: `
      varying vec2 uvFilm;
      void main() {
        uvFilm = uv;
        gl_Position = vec4(position.xy,0.,1.);
      }
    `,
    fragmentShader: `
      #include <packing>
      uniform sampler2D tColor,tDepth;
      uniform vec2 uSize;
      uniform float uNear,uFar,uFocus,uAperture;
      varying vec2 uvFilm;

      float distanceAt(vec2 point) {
        return -perspectiveDepthToViewZ(texture2D(tDepth,point).r,uNear,uFar);
      }

      void main() {
        vec3 color = texture2D(tColor,uvFilm).rgb;
        if (uAperture > .001) {
          float depth = distanceAt(uvFilm);
          float blur = min(9.,abs(1./depth-1./uFocus)*5.2*uAperture)*min(1.25,uSize.y/650.);
          if (blur > .7) {
            float weights = 1.;
            for (int i=0; i<10; i++) {
              float sampleIndex = float(i)+.5;
              float angle = sampleIndex*2.399963;
              vec2 point = uvFilm + vec2(cos(angle),sin(angle))*sqrt(sampleIndex/10.)*blur/uSize;
              float weight = smoothstep(depth-.015,depth-.001,distanceAt(point));
              color += texture2D(tColor,point).rgb*weight;
              weights += weight;
            }
            color /= weights;
          }
        }
        float vignette = smoothstep(.18,.78,length((uvFilm-.5)*vec2(.96,1.10)));
        vec3 graded = mix(color, vec3(dot(color,vec3(.2126,.7152,.0722))), .12);
        graded *= mix(vec3(1.035,1.01,.965),vec3(.87,.94,1.12),1.-smoothstep(.015,.38,dot(color,vec3(.2126,.7152,.0722))));
        gl_FragColor = vec4(max(vec3(0.),graded*(1.-vignette*.28)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float grain = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        gl_FragColor.rgb = max(vec3(0.),gl_FragColor.rgb + grain*.013);
      }
    `,
  });
  scene.add(new Mesh(new PlaneGeometry(2, 2), material));
  return { scene, uniforms: material.uniforms };
}

function createStudio() {
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const scene = new Scene();
  scene.background = new Color("#14161b");
  scene.environment = studioReflection(renderer);
  scene.environmentIntensity = .72;

  const key = new DirectionalLight("#fffdf9", 2.29);
  key.position.set(-.27, .57, .64);
  const kicker = new DirectionalLight("#f2f5ff", 1.13);
  kicker.position.set(.66, .55, -.13);
  const frontFill = new DirectionalLight("#fffdfb", .40);
  frontFill.position.set(.035, .31, .75);
  scene.add(key, kicker, frontFill, new HemisphereLight("#eef1f7", "#88898d", .79));

  const floor = new Mesh(new PlaneGeometry(20, 20), new ShaderMaterial({
    vertexShader: `
      varying vec2 floorPosition;
      void main() {
        floorPosition = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec2 floorPosition;
      void main() {
        vec2 p = floorPosition;
        vec2 extent = abs(p-vec2(.005,-.009))-vec2(.209,.088);
        float footprint = length(max(extent,0.)) + min(max(extent.x,extent.y),0.);
        float contact = exp(-max(0.,footprint)*74.);
        float pool = exp(-dot(p*vec2(2.5,2.1),p*vec2(2.5,2.1)));
        vec3 color = mix(vec3(.006,.007,.010),vec3(.033,.035,.038),pool);
        gl_FragColor = vec4(color * (1.-.86*contact),1.);
      }
    `,
    toneMapped: false,
  }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const product = makeMES2300(finishMetal);
  scene.add(product.group);

  const camera = new PerspectiveCamera(35, 1, .012, 16);
  const target = new WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has("EXT_color_buffer_float") ? HalfFloatType : undefined,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthTexture: new DepthTexture(),
    samples: Math.min(4, renderer.capabilities.maxSamples),
  });
  const film = postProcess(target, camera);
  const screen = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return { renderer, scene, camera, target, film, screen, product };
}

const studioState = {
  visible: false, dirty: true, frame: 0, selected: 0, scene: null, suspended: false,
  previous: 0, elapsed: 0, pose: null, transition: null,
  power: configuration.elements.sku.value.endsWith("_DC") ? "DC" : "AC",
};

function changesWithTime() {
  return fullMotion || !reducedMotion.matches;
}

function schedule() {
  if (!studioState.frame && studioState.scene && studioState.visible && !studioState.suspended && !document.hidden) {
    studioState.frame = requestAnimationFrame(render);
  }
}

function getPose(index) {
  const shot = shots[index];
  const portrait = cameraStage.clientWidth <= 660;
  return {
    position: shot.camera.clone(),
    target: shot.target.clone(),
    width: portrait ? shot.portrait : shot.width,
    aperture: shot.aperture,
    roll: portrait && index === 0 ? -.24 : 0,
  };
}

function chooseShot(index) {
  if (studioState.selected === index) return;
  studioState.transition = changesWithTime() && studioState.pose
    ? { from: studioState.pose, start: studioState.elapsed }
    : null;
  studioState.selected = index;
  cameraStage.dataset.shot = index;
  studioState.dirty = true;
  for (const button of shotSelector.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.shot) === index));
  }
  schedule();
}

function render(now) {
  studioState.frame = 0;
  if (!studioState.visible || studioState.suspended || document.hidden || !studioState.scene) return;
  const { renderer, scene, camera, target, film, screen, product } = studioState.scene;
  const comparison = studioState.selected === 4;
  const stacked = cameraStage.clientWidth <= 660;
  const delta = studioState.previous ? (now - studioState.previous) / 1000 : 0;
  studioState.previous = now;
  studioState.elapsed += Math.min(delta, .12);
  if (studioState.dirty) {
    const { clientWidth: width, clientHeight: height } = cameraStage;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio || 1, 1.65, Math.sqrt(1400000 / (width * height)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    const panelWidth = comparison && !stacked ? Math.floor(width / 2) : width;
    const panelHeight = comparison && stacked ? Math.floor(height / 2) : height;
    const renderWidth = Math.max(1, Math.floor(panelWidth * ratio));
    const renderHeight = Math.max(1, Math.floor(panelHeight * ratio));
    film.uniforms.uSize.value.set(renderWidth, renderHeight);
    target.setSize(renderWidth, renderHeight);
    camera.aspect = panelWidth / panelHeight;
    studioState.dirty = false;
  }

  const pose = getPose(studioState.selected);
  if (studioState.transition) {
    const { from, start } = studioState.transition;
    const progress = Math.min(1, (studioState.elapsed - start) / .86);
    const ease = progress*progress*(3 - 2*progress);
    pose.position.lerp(from.position, 1 - ease);
    pose.target.lerp(from.target, 1 - ease);
    pose.width = from.width + (pose.width - from.width)*ease;
    pose.aperture = from.aperture + (pose.aperture - from.aperture)*ease;
    pose.roll = from.roll + (pose.roll - from.roll)*ease;
    if (progress === 1) studioState.transition = null;
  }
  studioState.pose = pose;

  const drift = changesWithTime() ? Math.sin(studioState.elapsed*.88) : 0;
  lightTravel.value = .032 + .065 * drift;
  camera.position.copy(pose.position);
  if (!comparison) {
    camera.position.x += drift * (studioState.selected ? .010 : .029);
    camera.position.y += drift * (studioState.selected ? .0025 : .008);
  }
  camera.lookAt(pose.target);
  camera.rotateZ(pose.roll);
  const distance = camera.position.distanceTo(pose.target);
  camera.fov = 2 * Math.atan(pose.width / (2 * camera.aspect * distance)) * 180 / Math.PI;
  camera.updateProjectionMatrix();
  film.uniforms.uFocus.value = distance;
  film.uniforms.uAperture.value = pose.aperture;
  const width = cameraStage.clientWidth;
  const height = cameraStage.clientHeight;
  function display(power, x, y, w, h) {
    product.showPower(power);
    renderer.setScissorTest(false);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.setScissorTest(true);
    renderer.render(film.scene, screen);
  }
  if (comparison) {
    if (stacked) {
      const split = Math.floor(height / 2);
      display("AC", 0, split, width, height - split);
      display("DC", 0, 0, width, split);
    } else {
      const split = Math.floor(width / 2);
      display("AC", 0, 0, split, height);
      display("DC", split, 0, width - split, height);
    }
  } else display(studioState.power, 0, 0, width, height);
  renderer.setScissorTest(false);
  powerLabels.hidden = !comparison;
  if (canvas.hidden) {
    canvas.hidden = false;
    cameraStage.dataset.live = "ready";
    shotSelector.hidden = false;
  }
  if (cameraStage.dataset.shot !== String(studioState.selected)) cameraStage.dataset.shot = studioState.selected;
  if (changesWithTime() || studioState.transition) schedule();
}

new IntersectionObserver(([entry]) => {
  studioState.visible = entry.isIntersecting;
  studioState.previous = 0;
  if (studioState.visible && !studioState.scene && !cameraStage.dataset.live) {
    try { studioState.scene = createStudio(); }
    catch (error) {
      cameraStage.dataset.live = "poster";
      console.warn("Студия MES2300-24P", error.message);
    }
  }
  schedule();
}, { rootMargin: "160px 0px" }).observe(cameraStage);

new ResizeObserver(() => { studioState.dirty = true; schedule(); }).observe(cameraStage);
document.addEventListener("visibilitychange", () => { studioState.previous = 0; schedule(); });
reducedMotion.addEventListener("change", () => {
  studioState.previous = 0;
  studioState.transition = null;
  schedule();
});
shotSelector.addEventListener("click", event => {
  const shot = event.target.closest("[data-shot]");
  if (shot) chooseShot(Number(shot.dataset.shot));
});
configuration.addEventListener("productpower", event => {
  studioState.power = event.detail;
  schedule();
});
document.querySelector("#revision-rows").addEventListener("click", event => {
  const link = event.target.closest("[data-power-comparison]");
  if (!link) return;
  chooseShot(4);
});
canvas.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  canvas.hidden = true;
  shotSelector.hidden = true;
  powerLabels.hidden = true;
  cameraStage.dataset.live = "poster";
  studioState.suspended = true;
});
canvas.addEventListener("webglcontextrestored", () => {
  studioState.suspended = false;
  studioState.dirty = true;
  studioState.previous = 0;
  if (studioState.scene) {
    const { scene, renderer } = studioState.scene;
    scene.environment.dispose();
    scene.environment = studioReflection(renderer);
  }
  schedule();
});
