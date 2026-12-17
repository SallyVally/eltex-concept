(() => {
  const canvas = document.querySelector("#ribbon-canvas");
  const stage = canvas.parentElement;
  const cover = stage.closest(".ribbon-cover");
  const masthead = document.querySelector(".masthead");
  const catalog = document.querySelector("#catalog");
  const catalogRows = document.querySelector("#catalog-rows");
  const motionButton = document.querySelector(".ribbon-motion");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const previewMotion = new URLSearchParams(location.search).get("motion");
  const preferenceKey = "eltex-corporate.cover-motion";
  let choice = previewMotion === "on" || previewMotion === "off" ? previewMotion : null;
  try { choice ??= localStorage.getItem(preferenceKey); } catch {}
  const compact = matchMedia("(max-width: 760px)");
  const mobileGraphics = matchMedia("(max-width: 760px), (pointer: coarse) and (max-width: 1100px)");
  let modalOpen = false;

  const vertexSource = `#version 300 es
    void main() {
      vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      gl_Position = vec4(corner * 2. - 1., 0., 1.);
    }
  `;

  const fragmentSource = `#version 300 es
    precision highp float;
    out vec4 pixel;
    uniform vec2 uResolution, uBend;
    uniform float uTime, uCompact, uScroll, uMobile;
    const vec3 paper = vec3(245., 242., 235.) / 255.;
    const float miss = 20.;
    const float bevel = .067;

    mat2 rotation(float theta) {
      float c = cos(theta), s = sin(theta);
      return mat2(c, s, -s, c);
    }

    vec2 bendAt(float x) {
      return rotation(x * 1.26) * uBend;
    }

    vec3 fold(vec3 p) {
      vec2 bend = bendAt(p.x);
      p.y -= .16*sin(p.x*1.65) - .035*p.x*p.x;
      p.z -= .31*cos(p.x*1.13) + .13*p.x;
      p.y -= .145 * bend.y;
      p.z -= .070 * bend.x;
      float twist = .38 + .71*sin(p.x*.92+.48) + .14 * bend.x;
      p.yz = rotation(-twist)*p.yz;
      return p;
    }

    vec3 extents(float x) {
      return vec3(2.59, .54 + .10*cos(x*1.2) + .026*x, .142);
    }

    float ribbon(vec3 p) {
      vec3 q = abs(fold(p)) - extents(p.x) + bevel;
      return length(max(q,0.)) + min(max(q.x,max(q.y,q.z)),0.) - bevel;
    }

    vec3 normalAt(vec3 p) {
      const vec2 e = vec2(.0013, -.0013);
      return normalize(e.xyy*ribbon(p + e.xyy) + e.yyx*ribbon(p + e.yyx)
                     + e.yxy*ribbon(p + e.yxy) + e.xxx*ribbon(p + e.xxx));
    }

    float trace(vec3 origin, vec3 ray, float start, float stop, float side) {
      float t = start;
      for (int step = 0; step < 72; step++) {
        if (uMobile > .5 && step >= 56) break;
        float distance = side*ribbon(origin + ray*t);
        if (distance < .0012) return t;
        t += distance*.63;
        if (t > stop) break;
      }
      return miss;
    }

    vec2 bounds(vec3 origin, vec3 ray) {
      vec3 inverse = sign(ray + .000001) / max(abs(ray),vec3(.000001));
      const vec3 volume = vec3(2.60,1.53,1.53);
      vec3 a = (-volume-origin)*inverse;
      vec3 b = ( volume-origin)*inverse;
      vec3 near = min(a,b), far = max(a,b);
      return vec2(max(near.x,max(near.y,near.z)),min(far.x,min(far.y,far.z)));
    }

    float gauss(float x) { return exp(-x*x); }

    float textureField(vec2 p) {
      return sin(p.x*15.3 + sin(p.y*8.1) + .47*sin(p.y*19.7))*.55
           + sin(p.x*38.1 - p.y*7.7 + sin(p.x*3.1 + p.y*15.))*.28
           + sin(p.x*91.7 + p.y*28.9)*.13;
    }

    vec3 lamps(vec3 reflected, vec3 position) {
      float drift = -.327 + .36*uScroll;
      float key = gauss((reflected.y + .57 - drift - reflected.x*.46)*3.6)
                    * gauss((reflected.x+.19)*.93);
      float slit = gauss((reflected.y - .38 + reflected.x*.69 + drift*.63)*17.0);
      float fill = gauss((reflected.y - .19 + reflected.x*.31)*2.9);
      float band = gauss((position.x - drift*2.15 + .35)*1.13);
      vec3 studio = vec3(.24,.26,.31) + key*vec3(.91,.90,.86) + fill*vec3(.31,.33,.41);
      float sweep = gauss((position.x - mix(-2.8, 2.8, uScroll))*2.4) * sin(uScroll*3.14159265);
      return studio + slit*vec3(.69,.78,.99) + band*vec3(.03,.065,.18)
           + sweep*vec3(.20,.34,.62);
    }

    vec3 transmittedLight(vec3 exit, vec3 ray) {
      vec2 background = exit.xy + ray.xy * ((-2.7-exit.z)/min(ray.z,-.24));
      float drift = -.466 + .24*uScroll;
      float darkFlag = gauss((background.y + background.x*.36 - drift + .36)*1.45);
      float whiteStrip = gauss((background.y - background.x*.28 + drift*.66 - .29)*4.7);
      float blueStrip = gauss((background.y - background.x*.27 + drift*.59 + .64)*6.0);
      return paper - darkFlag*vec3(.33,.333,.34)
                   + whiteStrip*vec3(.19,.20,.205)
                   - blueStrip*vec3(.115,.083,.045);
    }

    vec3 signalLight(vec3 entry, vec3 exit, vec2 channel, float direction, float phase, vec3 hue) {
      vec2 crossSectionRay = exit.yz - entry.yz;
      float depth = dot(channel - entry.yz, crossSectionRay) / max(dot(crossSectionRay, crossSectionRay), .00001);
      vec3 nearest = mix(entry, exit, clamp(depth, 0., 1.));
      float radius = length(nearest.yz - channel);
      float ahead = mod(direction * nearest.x - uTime * 1.18 + phase + 1.6, 3.2) - 1.6;
      float head = gauss(ahead * 10.);
      float tail = exp(min(ahead, 0.) * 4.3) * (1. - smoothstep(-.08, .03, ahead));
      float endFade = 1. - smoothstep(2.40, 2.58, abs(nearest.x));
      float core = gauss(radius * 44.);
      float halo = gauss(radius * 15.);
      return endFade * (hue * (core * (.07 + tail * .88) + halo * head * .43)
                       + vec3(.38, .44, .54) * core * head);
    }

    vec3 shade(vec3 origin, vec3 ray, float surface) {
      vec3 face = origin + ray*surface;
      vec3 local = fold(face);
      vec3 surfaceNormal = normalAt(face);
      float roughness = textureField(local.xy);
      vec3 microfacet = vec3(textureField(local.yx)*.016,roughness*.027,0.);
      vec3 normal = normalize(surfaceNormal + microfacet);
      float facing = clamp(dot(-ray,normal),0.,1.);
      float fresnel = .052 + .948*pow(1.-facing,4.1);
      const float ior = 1.492;
      vec3 inside = refract(ray,surfaceNormal,1./ior);
      vec3 innerOrigin = face + inside*.008;
      float measuredDepth = trace(innerOrigin,inside,0.,2.8,-1.);
      float depth = measuredDepth < miss ? measuredDepth : .30;
      vec3 exit = innerOrigin + inside*depth;
      vec3 exitNormal = measuredDepth < miss ? normalAt(exit) : -surfaceNormal;
      exitNormal = normalize(exitNormal + microfacet*.48);
      float exitCosine = clamp(dot(exitNormal,inside),0.,1.);
      float sineSquared = ior*ior*(1.-exitCosine*exitCosine);
      vec3 tangent = ior*(inside - exitNormal*exitCosine);
      vec3 through = normalize(tangent + exitNormal*sqrt(max(.0001,1.-sineSquared)));
      vec3 reflection = lamps(reflect(ray,normal),local);
      vec3 tint = exp(-vec3(.26,.177,.083)*depth);
      vec3 transmission = transmittedLight(exit,through)*tint;
      vec3 internal = lamps(reflect(inside,exitNormal),local)*vec3(.68,.77,.94);
      transmission = mix(transmission,internal,smoothstep(.86,1.,sineSquared));

      float edge = smoothstep(.23,.48,1.-abs(normal.z));
      float blue = gauss((local.x + .896)*1.19)*edge;
      float rim = smoothstep(.40,.81,1.-facing) * blue;
      vec3 color = mix(transmission,reflection,fresnel);
      color = mix(color,color*vec3(.28,.52,.97)+vec3(.012,.026,.13),blue*.68);
      color += rim*vec3(.041,.096,.27);
      vec3 localExit = fold(exit);
      vec3 forwardSignal = signalLight(local, localExit, vec2(-.21, .00), 1., .48, vec3(.07,.34,1.));
      vec3 returnSignal = signalLight(local, localExit, vec2(.21, -.02), -1., -.46, vec3(.15,.65,1.));
      color += (forwardSignal + returnSignal) * mix(.26, .83, 1. - fresnel);
      color += roughness*.025;
      return color;
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / uResolution;
      vec2 screen = (gl_FragCoord.xy - uResolution*.5) / uResolution.y;
      float aspect = uResolution.x / uResolution.y;
      float x = aspect*mix(.265,.145,uCompact) + uScroll*mix(.30,.12,uCompact);
      vec3 origin = vec3(-x, mix(.02,-.04,uCompact)+.08*uScroll, mix(4.65,4.27,uScroll));
      vec3 ray = normalize(vec3(screen*mix(2.27,2.09,uCompact), -3.48));
      mat2 pose = rotation(mix(-.83,-.65,uCompact) - .30*uScroll);
      origin.xy = pose*origin.xy;
      ray.xy = pose*ray.xy;
      vec2 interval = bounds(origin,ray);
      float distance = miss;
      if (interval.x < interval.y) distance = trace(origin,ray,max(0.,interval.x),interval.y,1.);

      vec3 color = paper;
      if (distance < miss) {
        color = shade(origin,ray,distance);
      } else {
        vec2 shadow = pose*(screen*3.14 - vec2(x+.08,.28));
        float shadowBend = .10 * bendAt(shadow.x).y;
        float penumbra = gauss((shadow.y+.58-.16*sin(shadow.x*1.65)-shadowBend)*3.1)
                       * (1.-smoothstep(2.10,2.78,abs(shadow.x)));
        color -= penumbra*vec3(.038,.041,.045)*smoothstep(.0,.24,uv.x);
      }
      float grain = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      color += grain*.022*float(distance < miss);
      pixel = vec4(clamp(color,0.,1.),1.);
    }
  `;

  function compile(gl, kind, source) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const error = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(error);
    }
    return shader;
  }

  function setup() {
    const gl = canvas.getContext("webgl2", {
      alpha: false, antialias: false, depth: false, stencil: false,
    });
    if (!gl) return null;

    const program = gl.createProgram();
    const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const error = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(error);
    }

    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    return {
      gl,
      resolution: gl.getUniformLocation(program, "uResolution"),
      time: gl.getUniformLocation(program, "uTime"),
      bend: gl.getUniformLocation(program, "uBend"),
      compact: gl.getUniformLocation(program, "uCompact"),
      scroll: gl.getUniformLocation(program, "uScroll"),
      mobile: gl.getUniformLocation(program, "uMobile"),
    };
  }

  let state;
  let visible = false;
  let needsResize = true;
  let frame = 0;
  let previous = 0;
  let elapsed = 0;
  let scrollFrame = 0;
  let scrollAmount = 0;
  let handoffActive = false;
  let litPhotos = [];
  let previousLight = false;

  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = value => value * value * (3 - 2 * value);

  function clearCatalogLight() {
    if (!previousLight) return;
    catalog.style.removeProperty("--handoff-glow");
    catalog.style.removeProperty("--handoff-x");
    for (const photo of litPhotos) {
      photo.style.removeProperty("--handoff-strength");
      photo.style.removeProperty("--handoff-position");
    }
    litPhotos = [];
    previousLight = false;
  }

  function updateScroll() {
    scrollFrame = 0;
    const coverRect = cover.getBoundingClientRect();
    const headerHeight = masthead.getBoundingClientRect().height;
    const enabled = isPlaying() && !modalOpen && state && stage.dataset.live === "ready";
    if (!enabled && !previousLight && scrollAmount === 0) return;
    if (enabled && coverRect.bottom > innerHeight*.50 && coverRect.top >= headerHeight-60) handoffActive = true;
    const travel = enabled && handoffActive ? clamp((headerHeight-coverRect.top)/coverRect.height) : 0;
    const nextAmount = ease(travel);
    const shift = Math.min(coverRect.height * travel * (compact.matches ? .07 : .25), compact.matches ? 50 : 210);
    cover.style.setProperty("--ribbon-travel", `${shift}px`);
    cover.style.setProperty("--ribbon-fade", `${ease(clamp((travel-.35)/.50))*75}px`);
    if (nextAmount !== scrollAmount) { scrollAmount = nextAmount; schedule(); }

    if (!enabled || !handoffActive || !catalogRows || catalogRows.dataset.featured !== "true") {
      clearCatalogLight();
      return;
    }
    const rowsRect = catalogRows.getBoundingClientRect();
    const progress = clamp((innerHeight - rowsRect.top) / (innerHeight*.86));
    if (!progress || progress >= 1 || coverRect.bottom < -innerHeight*1.5) {
      clearCatalogLight();
      return;
    }
    const strength = Math.sin(progress * Math.PI);
    const sweep = 1.13 - ease(progress)*1.26;
    catalog.style.setProperty("--handoff-glow", String(strength*.48));
    catalog.style.setProperty("--handoff-x", `${clamp(sweep)*100}%`);
    litPhotos = [...catalogRows.querySelectorAll(".catalog-photo")];
    for (const photo of litPhotos) {
      const rect = photo.getBoundingClientRect();
      const center = rowsRect.left + sweep*rowsRect.width;
      const position = (center-rect.left)/rect.width;
      const near = 1-clamp(Math.abs(position-.5)*.8);
      photo.style.setProperty("--handoff-position", `${position*100}%`);
      photo.style.setProperty("--handoff-strength", String(strength*near*.95));
    }
    previousLight = true;
  }

  function queueScroll() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll);
  }

  function isPlaying() {
    return choice === "on" || (choice !== "off" && !motion.matches);
  }

  function updateMotionButton() {
    if (!motionButton) return;
    const playing = isPlaying();
    const label = playing ? "Приостановить анимацию" : "Включить анимацию";
    motionButton.dataset.playing = String(playing);
    motionButton.setAttribute("aria-label", label);
    motionButton.title = label;
  }

  function schedule() {
    if (!frame && state && visible && !modalOpen && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function draw(now) {
    frame = 0;
    if (!state || !visible || modalOpen || document.hidden) { previous = 0; return; }
    const delta = previous ? now - previous : 0;
    if (!needsResize && previous && delta < (mobileGraphics.matches ? 31 : 28)) {
      schedule();
      return;
    }

    const { gl } = state;
    const animate = isPlaying();
    if (needsResize) {
      const { width, height } = stage.getBoundingClientRect();
      if (!width || !height) return;
      const limit = mobileGraphics.matches ? 235000 : 1000000;
      const scale = Math.min(devicePixelRatio || 1, mobileGraphics.matches ? 1.10 : 1.55, Math.sqrt(limit / (width * height)));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(state.resolution, canvas.width, canvas.height);
      gl.uniform1f(state.compact, Number(compact.matches));
      gl.uniform1f(state.mobile, Number(mobileGraphics.matches));
      needsResize = false;
    }

    if (animate) elapsed += Math.min(delta, 250) / 1000;

    previous = now;
    const time = choice === null && motion.matches ? 0 : elapsed;
    const onset = Math.min(time / .85, 1);
    const strength = onset * onset * (3 - 2 * onset) * (compact.matches ? .92 : 1);
    const phase = time * .85;
    gl.uniform1f(state.time, time);
    gl.uniform2f(state.bend, strength * Math.cos(phase), -strength * Math.sin(phase));
    gl.uniform1f(state.scroll, scrollAmount);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (canvas.hidden) {
      canvas.hidden = false;
      if (motionButton) motionButton.hidden = false;
      stage.dataset.live = "ready";
      queueScroll();
    }
    if (animate) schedule();
  }

  function activate() {
    try { state = setup(); }
    catch (error) { console.warn("WebGL обложки:", error.message); }
    if (!state) stage.dataset.live = "still";
    schedule();
  }

  function resetFrame() {
    needsResize = true;
    previous = 0;
    schedule();
    queueScroll();
  }

  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    state = null;
    canvas.hidden = true;
    if (motionButton) motionButton.hidden = true;
    stage.dataset.live = "still";
    queueScroll();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    resetFrame();
    activate();
  });

  new ResizeObserver(resetFrame).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    previous = 0;
    if (visible && !state && !stage.dataset.live) activate();
    schedule();
  }).observe(stage);
  document.addEventListener("visibilitychange", () => {
    previous = 0;
    schedule();
  });
  window.addEventListener("scroll", queueScroll, { passive: true });
  window.addEventListener("resize", queueScroll, { passive: true });
  catalogRows && new MutationObserver(queueScroll).observe(catalogRows, { childList: true });
  motion.addEventListener("change", () => {
    updateMotionButton();
    resetFrame();
  });
  compact.addEventListener("change", resetFrame);
  mobileGraphics.addEventListener("change", resetFrame);
  const modalObserver = new MutationObserver(() => {
    modalOpen = Boolean(document.querySelector("dialog[open]"));
    previous = 0;
    schedule();
    queueScroll();
  });
  for (const dialog of document.querySelectorAll("dialog")) modalObserver.observe(dialog, { attributes: true, attributeFilter: ["open"] });

  motionButton?.addEventListener("click", () => {
    choice = isPlaying() ? "off" : "on";
    try { localStorage.setItem(preferenceKey, choice); } catch {}
    updateMotionButton();
    previous = 0;
    schedule();
    queueScroll();
  });
  updateMotionButton();
})();
