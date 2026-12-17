import {
  Color, DepthTexture, DirectionalLight, HalfFloatType, HemisphereLight, LinearFilter,
  Mesh, NeutralToneMapping, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene,
  ShaderMaterial, SRGBColorSpace, Vector3, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { articleModels, batchArticleMeshes } from "./article-models.js";
import { cameraMove, studioLight } from "./cinematography.js";
import { mobileGraphics, pixelRatio, frameInterval, samples } from "./render-performance.js";

export function mountArticleStudio(environment, postProcess, reducedMotion, forceMotion) {
  const dialog = document.querySelector("#article-dialog");
  if (!dialog) return;
  const stage = dialog.querySelector(".article-stage");
  const canvas = stage.querySelector("canvas");
  const controls = dialog.querySelector(".article-views");
  const shotButtons = [...controls.querySelectorAll("[data-article-shot]")];
  const play = controls.querySelector("[data-article-motion]");
  const camera = new PerspectiveCamera(35, 1, .008, 8);
  const screen = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let renderer, target, film, scene, model, active, key;
  let frame = 0, elapsed = 0, previous = 0, dirty = true, selected = 0, playing = false;
  let pose, transition, visible = false;

  function prepare() {
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false });
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    target = new WebGLRenderTarget(1,1,{
      type: renderer.extensions.has("EXT_color_buffer_float") ? HalfFloatType : undefined,
      minFilter: LinearFilter, magFilter: LinearFilter, depthTexture: new DepthTexture(),
      samples: samples(renderer),
    });
    film = postProcess(target, camera);
    scene = new Scene();
    scene.background = new Color("#252831");
    scene.environment = environment(renderer);
    scene.environmentIntensity = .84;
    key = new DirectionalLight("#fff5e3", 2.65);
    key.position.set(-.42,.57,.46);
    const rim = new DirectionalLight("#c6d6ff", 1.85);
    rim.position.set(.49,.24,-.35);
    const fill = new DirectionalLight("#f4efe9", .7);
    fill.position.set(.06,.12,.43);
    const lower = new DirectionalLight("#e7e5df", .93);
    lower.position.set(.14,-.47,.36);
    scene.add(key,rim,fill,lower,new HemisphereLight("#e3eaf6","#85858a",.64));
    const shadow = new Mesh(new PlaneGeometry(.55,.55), new ShaderMaterial({
      uniforms: {},
      vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 vUv; void main(){
        vec2 p=(vUv-.5)*2.;
        float shade=exp(-dot(p*p,vec2(4.,4.)));
        gl_FragColor=vec4(.008,.010,.015,.9*shade);
      }`,
      transparent:true, depthWrite:false,
    }));
    shadow.rotation.x = -Math.PI/2;
    shadow.position.y = -.021;
    scene.add(shadow);
  }

  function clearModel() {
    if (!model) return;
    scene.remove(model);
    const materials = new Set(), geometries = new Set();
    model.traverse(object => {
      if (!object.isMesh) return;
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) { material.map?.dispose(); material.dispose(); }
    model = null;
  }

  function updateMotion() {
    const label = playing ? "Приостановить анимацию" : "Включить анимацию";
    play.textContent = playing ? "Ⅱ" : "▶";
    play.title = label;
    play.setAttribute("aria-label", label);
  }

  function schedule() {
    if (active && dialog.open && visible && !document.hidden && !frame) frame = requestAnimationFrame(draw);
  }

  function draw(now) {
    frame = 0;
    if (!active || !dialog.open || !visible || document.hidden) { previous = 0; return; }
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    if (!dirty && previous && now-previous < frameInterval()) { schedule(); return; }
    if (playing) elapsed += previous ? Math.min((now-previous)/1000,.065) : 0;
    previous = now;
    if (dirty) {
      const ratio = pixelRatio(width,height,1.7,1000000);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width,height,false);
      target.setSize(canvas.width,canvas.height);
      film.uniforms.uSize.value.set(canvas.width,canvas.height);
      film.uniforms.uMobile.value = Number(mobileGraphics.matches);
      const nextSamples = samples(renderer);
      if (target.samples !== nextSamples) { target.dispose(); target.samples = nextSamples; }
      camera.aspect = width/height;
      dirty = false;
    }
    const view = active.views[selected];
    const current = {
      position: new Vector3(...view.position), target: new Vector3(...view.target),
      width: view.width, aperture: view.aperture,
    };
    if (view.connector) {
      current.target.fromArray(model.userData[view.connector === true ? "detailTarget" : view.connector]);
      current.position.add(current.target);
    }
    if (transition) {
      const t = Math.min(1,(elapsed-transition.start)/.8);
      const e = t*t*(3-2*t);
      current.position.lerp(transition.pose.position,1-e);
      current.target.lerp(transition.pose.target,1-e);
      current.width = transition.pose.width+(current.width-transition.pose.width)*e;
      current.aperture = transition.pose.aperture+(current.aperture-transition.pose.aperture)*e;
      if (t===1) transition=null;
    }
    pose=current;
    const time = elapsed;
    const distance = cameraMove(camera,current,time,selected!==0);
    const sceneWidth = current.width*Math.max(1,camera.aspect/1.6);
    camera.fov = 2*Math.atan(sceneWidth/(2*distance*camera.aspect))*180/Math.PI;
    camera.updateProjectionMatrix();
    studioLight(key,time,selected!==0);
    film.uniforms.uFocus.value=distance;
    film.uniforms.uAperture.value=current.aperture;
    film.uniforms.uTime.value=time;
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    renderer.setRenderTarget(null);
    renderer.render(film.scene,screen);
    canvas.hidden=false;
    stage.dataset.live="ready";
    controls.hidden=false;
    if (playing || transition) schedule();
  }

  function load(sku) {
    if (frame) { cancelAnimationFrame(frame); frame=0; }
    clearModel();
    active=null;
    canvas.hidden=true;
    controls.hidden=true;
    stage.dataset.live="poster";
    const entry=articleModels[sku];
    if (!entry || !dialog.open) return;
    try {
      if (!renderer) prepare();
      active=entry;
      model=entry.create();
      if (mobileGraphics.matches) batchArticleMeshes(model);
      model.scale.setScalar(entry.scale);
      scene.add(model);
      selected=0; elapsed=0; previous=0; dirty=true; pose=null; transition=null;
      playing=forceMotion || !reducedMotion.matches;
      for (const [index,button] of shotButtons.entries()) {
        button.textContent = entry.views[index].title;
        button.setAttribute("aria-pressed",String(index===0));
      }
      updateMotion();
      schedule();
    } catch (error) {
      active=null;
      console.warn("3D-просмотр",error.message);
    }
  }

  dialog.addEventListener("articleopen",event=>load(event.detail));
  dialog.addEventListener("close",()=>{
    if (dialog.open) return;
    active=null; previous=0; clearModel();
  });
  controls.addEventListener("click",event=>{
    const shot=event.target.closest("[data-article-shot]");
    if (shot) {
      const next=Number(shot.dataset.articleShot);
      if (next===selected) return;
      transition=playing&&pose ? { pose,start:elapsed } : null;
      selected=next;
      for (const [index,button] of shotButtons.entries()) button.setAttribute("aria-pressed",String(index===selected));
    } else if (event.target.closest("[data-article-motion]")) {
      playing=!playing;
      if (!playing) transition=null;
      updateMotion();
    }
    previous=0; schedule();
  });
  new ResizeObserver(()=>{dirty=true;schedule();}).observe(stage);
  mobileGraphics.addEventListener("change",()=>{dirty=true;schedule();});
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;previous=0;schedule();}).observe(stage);
  reducedMotion.addEventListener("change",()=>{playing=forceMotion||!reducedMotion.matches;transition=null;updateMotion();schedule();});
  document.addEventListener("visibilitychange",()=>{previous=0;schedule();});
  canvas.addEventListener("webglcontextlost",event=>{
    event.preventDefault();
    active=null; canvas.hidden=true; controls.hidden=true; stage.dataset.live="poster";
  });
}
