import {
  CatmullRomCurve3, Color, DepthTexture, DirectionalLight, Group, HalfFloatType, HemisphereLight, Mesh,
  MeshStandardMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial,
  SpotLight, SRGBColorSpace, TubeGeometry, Vector3, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { cameraMove } from "./cinematography.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { firstUplink, makeMES2300 } from "./mes2300.js";
import { articleModels, batchArticleMeshes } from "./article-models.js";
import { mobileGraphics, pixelRatio, frameInterval, samples, pageSceneActive, watchModal, observeScene } from "./render-performance.js";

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

function makeStudioFloor() {
  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uConnected: { value: false },
      uCable: { value: false },
      uSignal: { value: new Vector3() },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position,1.);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec3 vWorld;
      uniform float uTime;
      uniform bool uConnected, uCable;
      uniform vec3 uSignal;
      float hash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx)*.1031);
        p3 += dot(p3, p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x), f.y);
      }
      float band(float d, float width, float feather) {
        return 1.-smoothstep(width, width+feather, abs(d));
      }
      float contact(vec2 p) {
        vec2 d = abs(p)-vec2(.211,.099);
        float dist = length(max(d,0.)) + min(max(d.x,d.y),0.);
        return 1.-.56*exp(-max(0.,dist)*150.)-.38*exp(-max(0.,dist)*28.);
      }
      vec3 reflection(vec2 p, vec3 ray, float grain) {
        vec3 reflected = vec3(ray.x,-ray.y,ray.z);
        float t = (.102-p.y)/min(-.0001,reflected.z);
        float x = p.x + t*reflected.x;
        float y = t*reflected.y;
        if(t < 0. || y > .065 || abs(x) > .235) return vec3(0.);
        float blur = .0009 + .008*y/.044;
        x += blur*grain;
        float face = band(x,.211,.005)*band(y,.041,.013);
        float ports = band(x-.026,.116,blur)*band(y-.021,.011,blur);
        float socket = band(x+.183,.014,blur)*band(y-.024,.01,blur);
        float uplink = band(x-.181,.034,blur)*band(y-.011,.005,blur);
        return vec3(.23,.25,.28) * face * (1.-.77*max(ports,max(socket,uplink))) * exp(-y*66.);
      }
      void main(){
        vec2 p = vWorld.xz;
        vec3 ray = normalize(vWorld-cameraPosition);
        float grit = hash(floor(p*4900.))-.5;
        float texture = noise(p*43.)*.5 + noise(p*159.)*.28 + noise(p*670.)*.22;
        float beam = p.x-.38*p.y + .025*sin(uTime*.36);
        float spot = exp(-dot(p*vec2(2.4,2.7),p*vec2(2.4,2.7)));
        float strips = band(beam-.04,.104,.074) + .43*band(beam+.14,.018,.036);
        float edgeLight = band(beam-.315,.050,.044)+.48*band(beam-.42,.004,.015);
        float grazing = pow(1.-clamp(-ray.y,0.,1.),3.);
        vec3 base = vec3(.006,.007,.009) + vec3(.030,.037,.044)*(1.3*spot+.32);
        base += vec3(.22,.255,.275)*strips*(.22+grazing)*(.42+spot);
        base += vec3(.048,.080,.15)*edgeLight*(.41+grazing);
        float joint = min(abs(fract(p.x*3.1+.65)-.5),abs(fract(p.y*3.1+.89)-.5));
        base *= 1.-.28*band(joint,.0009,.0019);
        base *= .72+.56*texture + .12*grit;
        if(uConnected) {
          base *= contact(p-vec2(.032,-.171))*contact(p-vec2(-.057,.145));
          if (uSignal.z > 0.) {
            vec2 d = p - uSignal.xy;
            base += vec3(.064,.285,.88) * uSignal.z * exp(-dot(d,d)*1580.);
          }
        } else if(uCable) {
          base *= 1.-.82*band(length(p)-.08,.003,.014);
        } else {
          base *= contact(p);
          base += reflection(p,ray,grit)*(.6+texture*.65);
        }
        float mist = smoothstep(.40,1.8,length(p));
        vec3 horizon = vec3(.012,.014,.017);
        gl_FragColor = vec4(mix(base,horizon,mist),1.);
      }`,
  });
  const floor = new Mesh(new PlaneGeometry(30, 30), material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.0004;
  return floor;
}

function coatMetal(material) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCase;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCase = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCase;")
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        vec3 p = floor(vCase*vec3(7100.,9500.,6700.));
        float grit = fract(sin(dot(mod(p,289.),vec3(23.61,74.11,12.37)))*43758.54)-.5;
        roughnessFactor = clamp(roughnessFactor + grit*.14,.06,1.);
        diffuseColor.rgb *= 1.+grit*.073;
      `)
      .replace("#include <opaque_fragment>", `
        float cut = vCase.x - vCase.z*.38;
        float falloff = .22 + .78*smoothstep(-.16,.09,cut);
        float strip = 1.-smoothstep(.007,.03,abs(cut+.14));
        outgoingLight *= mix(1.,falloff+.30*strip,smoothstep(.040,.0435,vCase.y));
        outgoingLight += vec3(.037,.068,.14)*smoothstep(.13,.25,cut)*smoothstep(.035,.044,vCase.y);
        #include <opaque_fragment>`);
  };
}

function createKit(canvas, createEnvironment, postProcess) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, stencil: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = .96;
  const camera = new PerspectiveCamera(35, 1, .01, 20);
  const scene = new Scene();
  scene.background = new Color(.012,.014,.017);
  scene.environment = createEnvironment(renderer);
  scene.environmentIntensity = .35;
  const floor = makeStudioFloor();
  const key = new SpotLight("#fff5e6", 1.24, 1.7, .68, .93, 2);
  key.position.set(-.31,.33,.36);
  const rim = new DirectionalLight("#92aeeb", 1.65);
  rim.position.set(.66,.09,-.32);
  const fill = new DirectionalLight("#d9e9ff", 1.10);
  fill.position.set(-.65,.33,.52);
  scene.add(floor, key, key.target, rim, fill, new HemisphereLight("#c6d9fc", "#343337", .31));

  const master = makeMES2300(coatMetal).group;
  const switches = [master, master.clone(true)];
  const locations = [new Vector3(.032,0,-.171), new Vector3(-.057,0,.145)];
  const ports = locations.map(location => new Vector3(...firstUplink).add(location));
  const connections = new Group();
  const jacket = new MeshStandardMaterial({ color: "#25262a", roughness: .41, metalness: .10 });
  const signalPosition = { value: -1 };
  const insulation = jacket.clone();
  insulation.onBeforeCompile = shader => {
    shader.uniforms.uTravel = signalPosition;
    shader.vertexShader = "varying float vDistance;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n vDistance = uv.x;"
    );
    shader.fragmentShader = "varying float vDistance; uniform float uTravel;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        if (uTravel >= 0.) {
          float d = vDistance - uTravel;
          totalEmissiveRadiance += vec3(.14,.55,1.65) * exp(-d*d*135.)
            + vec3(1.6,2.,2.6) * exp(-d*d*1550.);
        }`
    );
  };
  const wire = new Mesh(undefined, insulation);
  const point = new Vector3();
  connections.add(plug(ports[0],jacket), plug(ports[1],jacket), wire);
  scene.add(...switches,connections);
  const coils = new Map();
  const target = new WebGLRenderTarget(1,1,{
    type: renderer.extensions.has("EXT_color_buffer_float") ? HalfFloatType : undefined,
    depthTexture: new DepthTexture(1,1),
  });
  const film = postProcess(target,camera);
  const screen = new PerspectiveCamera();
  let length;

  function select(first,second,cable) {
    for (const [index,power] of [first,second].entries()) {
      switches[index].getObjectByName("power-AC").visible = power === "AC";
      switches[index].getObjectByName("power-DC").visible = power === "DC";
    }
    if (length !== cable) {
      wire.geometry.dispose();
      wire.geometry = new TubeGeometry(cablePath(...ports,cable),92,.0032,12,false);
      length = cable;
    }
  }

  function show(selected,shot) {
    const connected = shot === "wide" || shot === "ports";
    const showCable = !connected && selected === "cable";
    floor.material.uniforms.uConnected.value = connected;
    floor.material.uniforms.uCable.value = showCable;
    connections.visible = connected;
    for (const [index,unit] of switches.entries()) {
      unit.visible = connected || selected === ["first","second"][index];
      if (connected) unit.position.copy(locations[index]);
      else unit.position.set(0,0,0);
    }
    if (showCable && !coils.has(length)) {
      const coil = articleModels.RSM10PDAC1.create(length);
      batchArticleMeshes(coil);
      coils.set(length,coil);
      scene.add(coil);
    }
    for (const [sku,coil] of coils) coil.visible = showCable && sku === length;
    return showCable ? coils.get(length).userData.detailTarget : null;
  }

  function resize(width,height) {
    renderer.setPixelRatio(pixelRatio(width,height,1.6,1550000));
    renderer.setSize(width,height,false);
    const count = samples(renderer);
    if (target.samples !== count) { target.dispose(); target.samples = count; }
    target.setSize(canvas.width,canvas.height);
    camera.aspect = width/height;
    film.uniforms.uSize.value.set(canvas.width,canvas.height);
    film.uniforms.uMobile.value = Number(mobileGraphics.matches);
  }

  function render(pose,time,frameWidth,centerX,centerY,travel) {
    signalPosition.value = travel;
    const glow = floor.material.uniforms.uSignal.value;
    if (travel >= 0) {
      wire.geometry.parameters.path.getPointAt(travel,point);
      glow.set(point.x,point.z,.52 + .48*Math.sin(Math.PI*travel));
    } else glow.z = 0;
    const distance = cameraMove(camera,pose,time,pose.aperture > 0,pose.roll);
    camera.fov = 2*Math.atan(frameWidth/(2*distance*camera.aspect))*180/Math.PI;
    camera.setViewOffset(canvas.width,canvas.height,canvas.width*(.5-centerX),canvas.height*(.5-centerY),canvas.width,canvas.height);
    key.position.x = -.29 + Math.sin(time*.49)*.16;
    key.target.position.copy(pose.target);
    floor.material.uniforms.uTime.value = time;
    film.uniforms.uTime.value = time;
    film.uniforms.uFocus.value = distance;
    film.uniforms.uAperture.value = pose.aperture;
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    renderer.setRenderTarget(null);
    renderer.render(film.scene,screen);
  }

  return { show, select, resize, render, camera,
    anchors: [...locations.map(location => location.clone().add(new Vector3(.045,.054,.03))),new Vector3(.274,.014,.235)],
  };
}

function viewPose(shot,selected,detailTarget) {
  function frame(target,offset,width,height,roll,aperture=0) {
    const point = new Vector3(...target);
    return { target: point, position: new Vector3(...offset).add(point), width, height, roll, aperture };
  }
  if (shot === "wide") return frame([.016,.018,.102],[.48,.93,1.45],.77,.56,0);
  if (shot === "ports") return frame([.177,.018,.169],[.34,.32,.72],.37,.275,-.05,.34);
  if (selected === "cable") {
    return shot === "detail"
      ? frame(detailTarget,[.16,.31,.13],.103,.094,-.20,.44)
      : frame([0,.015,-.015],[.075,.37,.31],.31,.255,-.16);
  }
  if (shot === "detail") return frame([-.165,.023,.102],[-.090,.047,.245],.135,.098,-.095,.56);
  return selected === "first"
    ? frame([0,.024,.021],[.325,.206,.705],.54,.272,.085)
    : frame([0,.024,.020],[-.37,.24,.68],.54,.295,-.055);
}

export function mountKitScene(createEnvironment,reducedMotion,forceMotion,postProcess) {
  const builder = document.querySelector("#kit-builder");
  const stage = builder.querySelector(".kit-stage");
  const canvas = stage.querySelector("canvas");
  const controls = builder.querySelector(".kit-views");
  const labels = stage.querySelector(".kit-unit-labels");
  const { first, second, cable } = builder.querySelector("form").elements;
  const desktop = matchMedia("(min-width: 791px)");
  const projected = new Vector3();
  let studio, desired, pose, transition, requested, signal;
  let previous = 0, elapsed = 0;
  let visible = false, suspended = false, dirty = true;

  function schedule() {
    if (studio && visible && !suspended && pageSceneActive() && !requested) requested = requestAnimationFrame(draw);
  }

  function update(event) {
    if (!studio) return;
    const { selected,shot } = builder.dataset;
    signal = shot === "ports" ? event?.detail : null;
    studio.select(first.value,second.value,cable.value);
    const detailTarget = studio.show(selected,shot);
    const next = viewPose(shot,selected,detailTarget);
    const family = ["wide","ports"].includes(shot) ? "pair" : selected === "cable" ? "coil" : "switch";
    next.family = family;
    if (pose && pose.family === family) {
      transition = { start: elapsed, from: pose };
    } else {
      transition = null;
      if (pose && (forceMotion || !reducedMotion.matches)) {
        const from = { ...next, width: next.width*1.15, roll: next.roll-.08 };
        transition = { start: elapsed, from };
      }
    }
    desired = next;
    schedule();
  }

  function draw(now) {
    requested = 0;
    if (!visible || suspended || !pageSceneActive()) { previous = 0; return; }
    if (!dirty && previous && now-previous < frameInterval()) { schedule(); return; }
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    if (dirty) { studio.resize(width,height); dirty = false; }
    const motion = forceMotion || !reducedMotion.matches;
    if (motion && previous) elapsed += Math.min(.09,(now-previous)/1000);
    previous = now;
    pose = { ...desired };
    if (transition && motion) {
      const progress = Math.min(1,(elapsed-transition.start)/.70);
      const ease = 1-Math.pow(1-progress,3);
      pose.target = transition.from.target.clone().lerp(desired.target,ease);
      pose.position = transition.from.position.clone().lerp(desired.position,ease);
      for (const key of ["width","height","roll","aperture"]) {
        pose[key] = transition.from[key]+(desired[key]-transition.from[key])*ease;
      }
      if (progress === 1) transition = null;
    } else transition = null;
    const compact = !desktop.matches;
    const aspect = width/height;
    const region = compact ? .96 : Math.min(.63, .72-139/width);
    const frameWidth = Math.max(pose.width/region,pose.height*aspect/(compact ? .64 : .74));
    const centerX = compact ? .50 : 1 - region/2 - .022;
    let travel = -1;
    if (signal && motion) {
      const progress = Math.max(0, (now - signal.start) / signal.duration);
      if (progress < 1) travel = signal.reverse ? 1 - progress : progress;
      else signal = null;
    }
    studio.render(pose,motion ? elapsed : 0,frameWidth,centerX,.565,travel);
    const overview = builder.dataset.shot === "wide";
    labels.hidden = !overview;
    if (overview) {
      for (const [index,anchor] of studio.anchors.entries()) {
        projected.copy(anchor).project(studio.camera);
        const x = (projected.x+1)*width/2;
        const y = (1-projected.y)*height/2;
        const label = labels.children[index];
        label.hidden = x < 20 || x > width-20 || y < 20 || y > height-25;
        label.style.transform = `translate(${x-22}px,${y-22}px)`;
      }
    }
    if (canvas.hidden) {
      canvas.hidden = false;
      controls.hidden = false;
      stage.dataset.live = "ready";
    }
    if (motion) schedule();
  }

  function fallback() {
    canvas.hidden = true;
    labels.hidden = controls.hidden = true;
    stage.dataset.live = "diagram";
  }

  observeScene(stage, nextVisible => {
    visible = nextVisible;
    previous = 0;
    if (visible && !studio && !stage.dataset.live) {
      try {
        studio = createKit(canvas,createEnvironment,postProcess);
        update();
      } catch (error) {
        fallback();
        console.warn("Схема подключения MES2300-24P",error.message);
      }
    }
    schedule();
  });
  new ResizeObserver(() => { dirty = true; schedule(); }).observe(stage);
  mobileGraphics.addEventListener("change", () => { dirty = true; schedule(); });
  watchModal(() => { previous = 0; schedule(); });
  document.addEventListener("visibilitychange", () => { previous = 0; schedule(); });
  reducedMotion.addEventListener("change", schedule);
  builder.addEventListener("kitfocus", update);
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    suspended = true;
    fallback();
  });
  canvas.addEventListener("webglcontextrestored", () => { suspended = false; dirty = true; update(); });
}
