import * as core from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import * as BufferGeometryUtils from './vendor/utils/BufferGeometryUtils.js';
import { EffectComposer } from './vendor/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/postprocessing/RenderPass.js';
import { ShaderPass } from './vendor/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from './vendor/postprocessing/UnrealBloomPass.js';

const THREE = { ...core, OrbitControls, GLTFLoader, BufferGeometryUtils,
  EffectComposer, RenderPass, ShaderPass, UnrealBloomPass };

let exportScene;
/*!
 * desert-city-bg.js  (v2)
 * Layered 2.5D desert spaceport background for an intro page.
 * The scenery is the painted concept art cut into depth layers, so it keeps the
 * painted look; ships, pads, dust, stars and meteors are real 3D on top.
 *
 * Needs three.js r128 + examples/js: OrbitControls, GLTFLoader, BufferGeometryUtils,
 * EffectComposer, RenderPass, ShaderPass, UnrealBloomPass, CopyShader, LuminosityHighPassShader.
 *
 *   const bg = DesertCityBackground.create(canvas, { assetBase: 'assets/' });
 *   bg.ready.then(...); bg.start();
 */
(function (global) {
  "use strict";

  /* ---- geometry of the source painting (pixels) ---- */
  const IMG_W = 1920,
    IMG_H = 1408;
  const F = 1700; /* focal length in painting pixels */
  const CX = 960; /* vanishing point x */
  const CY = 1262; /* horizon row (camera sits at eye level) */
  const D_TARGET = 640; /* orbit pivot distance */
  const SUN_PX = [1740, 1266];

  function toWorld(px, py, d, out) {
    return (out || new THREE.Vector3()).set(
      ((px - CX) * d) / F,
      ((CY - py) * d) / F,
      -d,
    );
  }

  /* ---- utils ---- */
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rand = mulberry32(20261126);
  const rr = (a, b) => a + (b - a) * rand();
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInCubic = (t) => {
    t = clamp(t, 0, 1);
    return t * t * t;
  };
  const easeInOut = (t) => {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  /* ---- painter's order ----
   * The painted cards do NOT use the depth buffer any more (that is what let ships slice through them).
   * Every card is drawn back-to-front in an explicit order, and 3D things (pads, ships, dust) are slotted
   * *between* two cards, so they are simply hidden by the cards in front of them and never intersect one.
   * three.js sorts by Group.renderOrder first, then Object3D.renderOrder, so we set both. */
  const ORDER = { base: 100, step: 10 };
  function asGroup(obj) {
    const g = new THREE.Group();
    g.add(obj);
    return g;
  }
  function subOrder(o) {
    const m = o.material;
    if (!m || Array.isArray(m)) return 0;
    if (m.userData && m.userData.glass)
      return 1; /* glass after the hull */
    if (m.blending === THREE.AdditiveBlending)
      return 2; /* flames / glows / lamps last */
    if (m.transparent && m.depthWrite === false) return 1; /* decals */
    return 0;
  }
  function stamp(root, base, forceSub) {
    root.traverse(function (o) {
      if (o.isGroup) {
        o.renderOrder = base;
        return;
      }
      const m = o.material;
      if (!m) return;
      o.renderOrder =
        base + (forceSub === undefined ? subOrder(o) : forceSub);
      (Array.isArray(m) ? m : [m]).forEach(function (mm) {
        mm.transparent = true;
      }); /* transparent list = honours renderOrder */
    });
    return root;
  }

  const U = {
    uTime: { value: 0 },
    uScale: { value: 700 },
    uPR: { value: 1 },
  };

  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    if (!repeat) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }
  function makeGlowTexture() {
    return canvasTex(128, 128, function (g, w, h) {
      const gr = g.createRadialGradient(
        w / 2,
        h / 2,
        0,
        w / 2,
        h / 2,
        w / 2,
      );
      gr.addColorStop(0, "rgba(255,255,255,1)");
      gr.addColorStop(0.25, "rgba(255,255,255,0.55)");
      gr.addColorStop(0.6, "rgba(255,255,255,0.12)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
  }

  /* ---- glowing point lights (size is in world units, so it scales with distance) ---- */
  const DOT_VS = [
    "attribute float aSize; attribute float aPhase; attribute vec3 aColor;",
    "uniform float uScale; uniform float uTime; uniform float uBlink; uniform float uGain;",
    "varying vec3 vCol; varying float vI;",
    "void main(){",
    "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
    "  gl_Position = projectionMatrix * mv;",
    "  float b = 1.0;",
    "  if (uBlink > 0.5) b = 0.55 + 0.45 * sin(uTime * (1.2 + aPhase * 2.0) + aPhase * 40.0);",
    "  vI = b; vCol = aColor;",
    "  gl_PointSize = max(1.5, aSize * uScale / (-mv.z));",
    "}",
  ].join("\n");
  const DOT_FS = [
    "varying vec3 vCol; varying float vI; uniform float uGain;",
    "void main(){",
    "  vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0;",
    "  float a = clamp(1.0 - d, 0.0, 1.0); a *= a;",
    "  gl_FragColor = vec4(vCol * (0.5 + vI) * uGain, a);",
    "}",
  ].join("\n");
  function makeDots(pts, blink, gain) {
    const n = pts.length;
    const pos = new Float32Array(n * 3),
      col = new Float32Array(n * 3),
      size = new Float32Array(n),
      ph = new Float32Array(n);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      c.setHex(p.c === undefined ? 0xffffff : p.c);
      if (p.rgb) c.setRGB(p.rgb[0] / 255, p.rgb[1] / 255, p.rgb[2] / 255);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      size[i] = p.s === undefined ? 0.5 : p.s;
      ph[i] = p.p === undefined ? rand() : p.p;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    g.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: DOT_VS,
      fragmentShader: DOT_FS,
      uniforms: {
        uScale: U.uScale,
        uTime: U.uTime,
        uBlink: { value: blink ? 1 : 0 },
        uGain: { value: gain || 1.4 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const p3 = new THREE.Points(g, m);
    p3.frustumCulled = false;
    return p3;
  }

  /* ================================================================ SKY === */
  function makeSkyDome(skyTex) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTex: { value: skyTex },
        uF: { value: F },
        uC: { value: new THREE.Vector2(CX, CY) },
        uWH: { value: new THREE.Vector2(IMG_W, IMG_H) },
      },
      vertexShader:
        "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: [
        "varying vec3 vDir; uniform sampler2D uTex; uniform float uF; uniform vec2 uC; uniform vec2 uWH;",
        "void main(){",
        "  vec3 d = normalize(vDir);",
        "  float px = uC.x + uF * d.x / (-d.z + 1e-4);",
        "  float py = uC.y - uF * d.y / (-d.z + 1e-4);",
        "  if (d.z > -0.02) { px = uC.x + sign(d.x) * 6000.0; py = uC.y - sign(d.y + 1e-3) * 3000.0; }",
        "  vec2 uv = vec2(clamp(px / uWH.x, 0.002, 0.998), clamp(1.0 - py / uWH.y, 0.002, 0.998));",
        "  vec3 col = texture2D(uTex, uv).rgb;",
        "  gl_FragColor = vec4(col, 1.0);",
        "}",
      ].join("\n"),
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(5200, 48, 24), mat);
    m.renderOrder = -20;
    m.frustumCulled = false;
    return m;
  }

  function makeSun(glowTex) {
    const g = new THREE.Group();
    const p = toWorld(SUN_PX[0], SUN_PX[1], 4700);
    const discR = (27 * 4700) / F;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(discR, 40),
      new THREE.MeshBasicMaterial({
        color: 0xffeccb,
        fog: false,
        depthWrite: false,
      }),
    );
    disc.position.copy(p);
    disc.renderOrder = -15;
    g.add(disc);
    function glow(size, color, op) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: color,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
          fog: false,
          opacity: op,
        }),
      );
      s.position.copy(p);
      s.scale.set((size * 4700) / F, ((size * 4700) / F) * 0.62, 1);
      s.renderOrder = -14;
      g.add(s);
      return s;
    }
    glow(120, 0xffd8a0, 0.85);
    glow(380, 0xffb070, 0.32);
    glow(1000, 0xff9a5a, 0.14);
    return g;
  }

  function makeStars() {
    const N = 1800;
    const pos = new Float32Array(N * 3),
      size = new Float32Array(N),
      ph = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const az = rr(-0.95, 0.95);
      const el = THREE.MathUtils.degToRad(
        Math.pow(rand(), 0.85) * 54 + 6,
      );
      const R = 4600;
      pos[i * 3] = Math.sin(az) * Math.cos(el) * R;
      pos[i * 3 + 1] = Math.sin(el) * R;
      pos[i * 3 + 2] = -Math.cos(az) * Math.cos(el) * R;
      size[i] = rand() < 0.05 ? rr(2.2, 3.2) : rr(0.9, 1.7);
      ph[i] = rand() * 6.283;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    g.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uPR: U.uPR },
      vertexShader: [
        "attribute float aSize; attribute float aPhase; uniform float uTime; uniform float uPR; varying float vA;",
        "void main(){",
        "  vec3 d = normalize(position);",
        "  float tw = 0.6 + 0.4 * sin(uTime * (0.8 + aPhase * 0.25) + aPhase * 9.0);",
        "  float up = smoothstep(0.16, 0.5, d.y);",
        "  float sunSide = 1.0 - smoothstep(0.1, 0.9, d.x) * (1.0 - smoothstep(0.1, 0.5, d.y));",
        "  vA = up * sunSide * tw;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "  gl_PointSize = aSize * uPR;",
        "}",
      ].join("\n"),
      fragmentShader:
        "varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float a = clamp(1.0 - length(c) * 2.0, 0.0, 1.0); gl_FragColor = vec4(vec3(0.82, 0.9, 1.0), clamp(a * vA * 1.2, 0.0, 1.0)); }",
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = -12;
    return p;
  }

  function makeMeteors() {
    const group = new THREE.Group();
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(-0.5, 0, 0);
    const pool = [];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uAlpha: { value: 0 } },
        vertexShader:
          "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: [
          "varying vec2 vUv; uniform float uAlpha;",
          "void main(){",
          "  float u = vUv.x; float v = abs(vUv.y - 0.5) * 2.0;",
          "  float core = pow(u, 2.6);",
          "  float w = 1.0 - smoothstep(0.0, 1.0, v * (1.0 + (1.0 - u) * 2.2));",
          "  float head = smoothstep(0.92, 1.0, u);",
          "  float a = (core + head * 1.4) * w * uAlpha;",
          "  gl_FragColor = vec4(vec3(0.86, 0.94, 1.0) * (1.0 + head * 1.5), a);",
          "}",
        ].join("\n"),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = -11;
      mesh.userData = {
        life: 0,
        dur: 1,
        dir: new THREE.Vector3(),
        peak: 1,
        speed: 600,
      };
      group.add(mesh);
      pool.push(mesh);
    }
    let timer = 0.6;
    const P = new THREE.Vector3(),
      right = new THREE.Vector3(),
      tup = new THREE.Vector3();
    const X = new THREE.Vector3(),
      Y = new THREE.Vector3(),
      Z = new THREE.Vector3(),
      UP = new THREE.Vector3(0, 1, 0),
      M4 = new THREE.Matrix4();
    function spawn() {
      const m = pool.find(function (q) {
        return !q.visible;
      });
      if (!m) return;
      const az = rr(-0.55, 0.5),
        el = THREE.MathUtils.degToRad(rr(9, 36));
      P.set(
        Math.sin(az) * Math.cos(el),
        Math.sin(el),
        -Math.cos(az) * Math.cos(el),
      );
      right.crossVectors(P, UP).normalize();
      tup.crossVectors(right, P).normalize();
      const big = rand() < 0.2;
      const a = big
        ? THREE.MathUtils.degToRad(rr(262, 278))
        : THREE.MathUtils.degToRad(rr(200, 236));
      X.copy(right)
        .multiplyScalar(Math.cos(a))
        .addScaledVector(tup, Math.sin(a))
        .normalize();
      Z.copy(P).multiplyScalar(-1);
      Y.crossVectors(Z, X).normalize();
      M4.makeBasis(X, Y, Z);
      m.quaternion.setFromRotationMatrix(M4);
      m.position.copy(P).multiplyScalar(4400);
      const len = big ? rr(560, 900) : rr(300, 620);
      m.scale.set(len, big ? rr(7, 10) : rr(4, 7), 1);
      const d = m.userData;
      d.dur = big ? rr(1.1, 1.6) : rr(0.7, 1.2);
      d.life = 0;
      d.dir.copy(X);
      d.peak = big ? 1.0 : rr(0.5, 0.85);
      d.speed = big ? rr(900, 1300) : rr(1100, 1900);
      m.visible = true;
      m.material.uniforms.uAlpha.value = 0;
    }
    function update(dt) {
      timer -= dt;
      if (timer <= 0) {
        spawn();
        timer = rr(0.5, 2.3);
      }
      for (let i = 0; i < pool.length; i++) {
        const m = pool[i];
        if (!m.visible) continue;
        const d = m.userData;
        d.life += dt;
        const k = d.life / d.dur;
        if (k >= 1) {
          m.visible = false;
          continue;
        }
        m.position.addScaledVector(d.dir, d.speed * dt);
        m.material.uniforms.uAlpha.value = Math.sin(Math.PI * k) * d.peak;
      }
    }
    return { group: group, update: update };
  }

  /* ============================================================ LAYERS === */
  function loadTexture(url) {
    return new Promise(function (resolve, reject) {
      new THREE.TextureLoader().load(
        url,
        resolve,
        undefined,
        function () {
          reject(new Error("texture failed: " + url));
        },
      );
    });
  }
  function loadJSON(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error("fetch failed: " + url);
      return r.json();
    });
  }

  /* one painted layer becomes a vertical card at its depth; scaled so it matches the painting from the home view */
  function makeCard(L, tex, order) {
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.generateMipmaps = true;
    const wu = (L.w * L.d) / F,
      hu = (L.h * L.d) / F;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.03,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wu, hu), mat);
    toWorld(L.x + L.w / 2, L.y + L.h / 2, L.d, m.position);
    m.frustumCulled = false;
    m.userData.layer = L.name;
    m.renderOrder = order;
    const g = asGroup(m);
    g.renderOrder = order;
    return g;
  }

  /* ============================================================== DUST === */
  function makeDust() {
    const N = 300;
    const pos = new Float32Array(N * 3),
      vel = new Float32Array(N * 3);
    const age = new Float32Array(N).fill(1),
      life = new Float32Array(N),
      size = new Float32Array(N),
      alpha = new Float32Array(N);
    for (let i = 0; i < N; i++) pos[i * 3 + 1] = -9999;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: U.uScale },
      vertexShader: [
        "attribute float aSize; attribute float aAlpha; uniform float uScale; varying float vA;",
        "void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vA = aAlpha; gl_PointSize = max(1.0, aSize * uScale / (-mv.z)); }",
      ].join("\n"),
      fragmentShader:
        "varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float a = clamp(1.0 - length(c) * 2.0, 0.0, 1.0); gl_FragColor = vec4(0.95, 0.76, 0.56, a * a * vA); }",
      transparent: true,
      depthWrite: false,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    let cursor = 0;
    function emit(x, y, z, count, spread, up, sz) {
      for (let k = 0; k < count; k++) {
        const i = cursor;
        cursor = (cursor + 1) % N;
        const a = rand() * Math.PI * 2,
          s = rr(0.4, 1) * spread;
        pos[i * 3] = x + Math.cos(a) * sz * 0.2;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = z + Math.sin(a) * sz * 0.2;
        vel[i * 3] = Math.cos(a) * s;
        vel[i * 3 + 1] = rr(0.2, 1.0) * up;
        vel[i * 3 + 2] = Math.sin(a) * s * 0.6;
        age[i] = 0;
        life[i] = rr(1.8, 3.4);
        size[i] = rr(0.7, 1.4) * sz;
      }
    }
    function update(dt) {
      for (let i = 0; i < N; i++) {
        if (age[i] >= life[i]) {
          alpha[i] = 0;
          continue;
        }
        age[i] += dt;
        const k = age[i] / life[i];
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3] *= 0.985;
        vel[i * 3 + 2] *= 0.985;
        vel[i * 3 + 1] *= 0.97;
        alpha[i] = (1 - k) * 0.5 * smooth(0, 0.08, k);
        size[i] += dt * size[i] * 0.35;
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.aAlpha.needsUpdate = true;
      g.attributes.aSize.needsUpdate = true;
    }
    return { points: pts, emit: emit, update: update };
  }

  /* ============================================================== PADS === */
  function toonGradient() {
    const d = new Uint8Array([70, 150, 255]);
    const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  }
  /* landing shelf cut into the cliff: oval shelf, round pad with ring, bollards, "H 01" marking */
  function makePad(grad, label, opts) {
    opts = opts || {};
    const g = new THREE.Group();
    const sand = new THREE.MeshToonMaterial({
      color: 0x7d5c58,
      gradientMap: grad,
    });
    const sandDark = new THREE.MeshToonMaterial({
      color: 0x58403f,
      gradientMap: grad,
    });
    const metal = new THREE.MeshToonMaterial({
      color: 0x343b50,
      gradientMap: grad,
    });
    const shelf = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.32, 0.24, 36),
      sand,
    );
    shelf.scale.set(1.0, 1, 0.88);
    shelf.position.y = -0.12;
    g.add(shelf);
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(1.46, 0.07, 6, 40),
      sand,
    );
    lip.rotation.x = Math.PI / 2;
    lip.scale.set(1, 0.88, 1);
    lip.position.y = 0.01;
    g.add(lip);
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.96, 0.96, 0.07, 40),
      metal,
    );
    disc.position.y = 0.035;
    g.add(disc);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.76, 0.81, 56),
      new THREE.MeshBasicMaterial({
        color: 0x8fe9ff,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.075;
    g.add(ring);
    const mk = canvasTex(256, 256, function (c, w, h) {
      c.clearRect(0, 0, w, h);
      c.fillStyle = "rgba(210,225,240,0.92)";
      c.font = "bold 150px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("H", w / 2, h / 2 + 8);
    });
    const hmark = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.9),
      new THREE.MeshBasicMaterial({
        map: mk,
        transparent: true,
        depthWrite: false,
      }),
    );
    hmark.rotation.x = -Math.PI / 2;
    hmark.position.y = 0.08;
    g.add(hmark);
    const num = canvasTex(256, 128, function (c, w, h) {
      c.clearRect(0, 0, w, h);
      c.fillStyle = "rgba(235,225,205,0.92)";
      c.font = "bold 96px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(label || "01", w / 2, h / 2);
    });
    const nmark = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.45),
      new THREE.MeshBasicMaterial({
        map: num,
        transparent: true,
        depthWrite: false,
      }),
    );
    nmark.rotation.x = -Math.PI / 2;
    nmark.position.set(0.15, 0.012, 1.04);
    g.add(nmark);
    const lamps = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2,
        r = 1.12;
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.16, 0.1),
        metal,
      );
      post.position.set(Math.cos(a) * r, 0.08, Math.sin(a) * r * 0.88);
      g.add(post);
      lamps.push({
        x: Math.cos(a) * r,
        y: 0.2,
        z: Math.sin(a) * r * 0.88,
        c: 0xffb35a,
        s: 0.12,
        p: i / 8,
      });
    }
    if (opts.ribs)
      [-0.95, 0.0, 0.95].forEach(function (x) {
        const rib = new THREE.Mesh(
          new THREE.BoxGeometry(0.2, 0.85, 1.5),
          sandDark,
        );
        rib.position.set(x, -0.55, -0.55);
        rib.rotation.x = 0.55;
        g.add(rib);
      });
    const lights = makeDots(lamps, true, 1.6);
    lights.update = null;
    g.add(lights);
    g.userData.deckY = 0.075;
    return g;
  }

  /* ============================================================== SHIPS === */
  function smoothNormalAttr(geo) {
    const p = geo.attributes.position,
      n = geo.attributes.normal,
      cnt = p.count;
    const acc = new Map(),
      keys = new Array(cnt),
      Q = 2000;
    for (let i = 0; i < cnt; i++) {
      const k =
        Math.round(p.getX(i) * Q) +
        "," +
        Math.round(p.getY(i) * Q) +
        "," +
        Math.round(p.getZ(i) * Q);
      keys[i] = k;
      let a = acc.get(k);
      if (!a) {
        a = [0, 0, 0];
        acc.set(k, a);
      }
      a[0] += n.getX(i);
      a[1] += n.getY(i);
      a[2] += n.getZ(i);
    }
    const out = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      const a = acc.get(keys[i]);
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      out[i * 3] = a[0] / l;
      out[i * 3 + 1] = a[1] / l;
      out[i * 3 + 2] = a[2] / l;
    }
    geo.setAttribute("aSmooth", new THREE.BufferAttribute(out, 3));
  }

  const OUTLINE_VS =
    "attribute vec3 aSmooth; uniform float uWidth; void main(){ vec3 pos = position + normalize(aSmooth) * uWidth; gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0); }";
  const OUTLINE_FS =
    "uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.0); }";

  function toToon(orig, grad) {
    const name = orig.name || "";
    const c = orig.color ? orig.color.clone() : new THREE.Color(1, 1, 1);
    if (!orig.map) c.convertLinearToSRGB();
    const m = new THREE.MeshToonMaterial({
      color: c,
      map: orig.map || null,
      gradientMap: grad,
      side: THREE.DoubleSide,
    });
    if (
      orig.emissive &&
      orig.emissive.r + orig.emissive.g + orig.emissive.b > 0
    ) {
      m.emissive = orig.emissive.clone().convertLinearToSRGB();
      m.emissiveIntensity = /ion engine/i.test(name) ? 1.7 : 1.3;
    }
    if (/propulsion/i.test(name)) {
      m.color.set(0x9fe8ff);
      m.emissive = new THREE.Color(0x58d8ff);
      m.emissiveIntensity = 1.0;
    }
    if (/navigation/i.test(name)) {
      m.emissiveIntensity = 2.0;
    }
    if (/amber cockpit/i.test(name)) {
      m.color.set(0xd8982f);
      m.emissive = new THREE.Color(0x6a3c08);
    }
    if (m.emissive.r + m.emissive.g + m.emissive.b === 0) {
      // Give the hull a minimum fill while preserving its paint and texture.
      m.emissive.copy(m.color).multiplyScalar(0.36);
      m.emissive.r = Math.max(m.emissive.r, 0.025);
      m.emissive.g = Math.max(m.emissive.g, 0.030);
      m.emissive.b = Math.max(m.emissive.b, 0.040);
      m.emissiveMap = orig.map || null;
    }
    m.userData.glass = false;
    if (orig.transparent || /glass|^default$/i.test(name)) {
      m.transparent = true;
      m.opacity = 0.62;
      m.color.set(0x5fb4e6);
      m.emissive = new THREE.Color(0x0e4468);
      m.emissiveIntensity = 0.7;
      m.depthWrite = false;
      m.userData.glass = true;
    }
    return m;
  }

  /* Turn a loaded glTF into a unit-length, nose -Z / engines +Z, toon-shaded model with outlines.
   * Returns { root, engines:[{x,y,z,r}], width } */
  function prepareShip(gltf, grad, opts) {
    opts = opts || {};
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const items = [];
    const all = new THREE.Box3(),
      eng = new THREE.Box3();
    const engBoxes = [];
    scene.traverse(function (o) {
      if (!o.isMesh) return;
      let geo = o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      if (geo.index) geo = geo.toNonIndexed();
      Object.keys(geo.attributes).forEach(function (k) {
        if (k !== "position" && k !== "normal" && k !== "uv")
          geo.deleteAttribute(k);
      });
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!mat.map && geo.attributes.uv) geo.deleteAttribute("uv");
      geo.computeBoundingBox();
      const isEng = /ion engine|propulsion/i.test(mat.name || "");
      items.push({ geo: geo, mat: mat, isEng: isEng });
      all.union(geo.boundingBox);
      if (isEng) {
        eng.union(geo.boundingBox);
        engBoxes.push(geo.boundingBox.clone());
      }
    });
    if (!items.length) throw new Error("ship has no meshes");
    /* orient: engines on +Z */
    const ac = all.getCenter(new THREE.Vector3());
    let flip = false;
    if (!eng.isEmpty()) {
      flip = eng.getCenter(new THREE.Vector3()).z < ac.z;
    }
    const M = new THREE.Matrix4();
    if (flip) M.makeRotationY(Math.PI);
    const all2 = new THREE.Box3();
    items.forEach(function (it) {
      it.geo.applyMatrix4(M);
      it.geo.computeBoundingBox();
      all2.union(it.geo.boundingBox);
    });
    const sz = all2.getSize(new THREE.Vector3()),
      c2 = all2.getCenter(new THREE.Vector3());
    const s = 1 / sz.z;
    const N = new THREE.Matrix4()
      .makeScale(s, s, s)
      .multiply(
        new THREE.Matrix4().makeTranslation(-c2.x, -all2.min.y, -c2.z),
      );
    items.forEach(function (it) {
      it.geo.applyMatrix4(N);
      it.geo.computeBoundingBox();
    });
    /* engines */
    const T = new THREE.Matrix4().multiplyMatrices(N, M);
    const boxes = engBoxes.map(function (b) {
      return b.clone().applyMatrix4(T);
    });
    const engines = [];
    if (opts.kind === "cargo" && boxes.length) {
      const u = new THREE.Box3();
      boxes.forEach(function (b) {
        u.union(b);
      });
      const cc = u.getCenter(new THREE.Vector3()),
        w = u.max.x - u.min.x;
      [0.22, 0.5, 0.78].forEach(function (f) {
        engines.push({
          x: lerp(u.min.x, u.max.x, f),
          y: cc.y,
          z: u.max.z,
          r: w / 8,
        });
      });
    } else if (boxes.length) {
      [-1, 1].forEach(function (sg) {
        const u = new THREE.Box3();
        boxes.forEach(function (b) {
          if ((b.min.x + b.max.x) * 0.5 * sg > 0.01) u.union(b);
        });
        if (!u.isEmpty()) {
          const cc = u.getCenter(new THREE.Vector3());
          engines.push({ x: cc.x, y: cc.y, z: u.max.z, r: 0.05 });
        }
      });
    }
    if (!engines.length) engines.push({ x: 0, y: 0.08, z: 0.5, r: 0.05 });
    const fb = new THREE.Box3();
    items.forEach(function (it) {
      fb.union(it.geo.boundingBox);
    });
    const width = fb.max.x - fb.min.x;

    /* group by material, merge, build toon + outline */
    const byMat = new Map();
    items.forEach(function (it) {
      let a = byMat.get(it.mat);
      if (!a) {
        a = [];
        byMat.set(it.mat, a);
      }
      a.push(it.geo);
    });
    const root = new THREE.Group(),
      body = new THREE.Group();
    root.add(body);
    const outlineMats = [];
    byMat.forEach(function (geos, mat) {
      let merged =
        geos.length > 1 && THREE.BufferGeometryUtils
          ? THREE.BufferGeometryUtils.mergeGeometries(geos, false)
          : geos[0];
      const tm = toToon(mat, grad);
      const list = merged ? [merged] : geos;
      list.forEach(function (g) {
        const mesh = new THREE.Mesh(g, tm);
        mesh.frustumCulled = false;
        body.add(mesh);
        if (!tm.userData.glass && opts.outline !== false) {
          smoothNormalAttr(g);
          const om = new THREE.ShaderMaterial({
            vertexShader: OUTLINE_VS,
            fragmentShader: OUTLINE_FS,
            side: THREE.BackSide,
            uniforms: {
              uWidth: { value: opts.outlineWidth || 0.0045 },
              uColor: { value: new THREE.Color(0x0b1226) },
            },
          });
          outlineMats.push(om);
          const ol = new THREE.Mesh(g, om);
          ol.frustumCulled = false;
          body.add(ol);
        }
      });
    });

    /* engine flames (unit space, apex toward +Z) */
    const plumeGeo = new THREE.ConeGeometry(1, 1, 12, 1, true);
    plumeGeo.translate(0, 0.5, 0);
    plumeGeo.rotateX(Math.PI / 2);
    const downGeo = new THREE.ConeGeometry(1, 1, 10, 1, true);
    downGeo.translate(0, 0.5, 0);
    downGeo.rotateX(Math.PI);
    const addMat = function (col) {
      return new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    };
    const glowTex = opts.glowTex;
    const plumes = [],
      glows = [],
      downs = [];
    engines.forEach(function (e) {
      const pl = new THREE.Mesh(plumeGeo, addMat(0x7fe0ff));
      pl.position.set(e.x, e.y, e.z);
      pl.scale.set(e.r, e.r, 0.02);
      pl.userData.r = e.r;
      root.add(pl);
      plumes.push(pl);
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0x8fe6ff,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
          fog: false,
        }),
      );
      sp.position.set(e.x, e.y, e.z + e.r * 0.5);
      sp.userData.r = e.r;
      root.add(sp);
      glows.push(sp);
    });
    const downSpots =
      opts.kind === "cargo"
        ? [
            [-0.1, 0.55],
            [0.1, 0.55],
            [-0.1, -0.35],
            [0.1, -0.35],
          ]
        : [
            [-0.22, 0.05],
            [0.22, 0.05],
          ];
    downSpots.forEach(function (d) {
      const dn = new THREE.Mesh(downGeo, addMat(0xffc27a));
      dn.position.set(d[0] * width * 1.2, 0.01, d[1] * 0.4);
      dn.scale.set(0.035, 0.02, 0.035);
      dn.visible = false;
      root.add(dn);
      downs.push(dn);
    });
    root.userData = {
      engines: engines,
      plumes: plumes,
      glows: glows,
      downs: downs,
      width: width,
      outlineMats: outlineMats,
    };
    return root;
  }

  function bez(p0, p1, p2, p3, t, out) {
    const u = 1 - t,
      a = u * u * u,
      b = 3 * u * u * t,
      c = 3 * u * t * t,
      d = t * t * t;
    return out.set(
      a * p0.x + b * p1.x + c * p2.x + d * p3.x,
      a * p0.y + b * p1.y + c * p2.y + d * p3.y,
      a * p0.z + b * p1.z + c * p2.z + d * p3.z,
    );
  }

  /* cfg: { L (ship length, world units), pad:{pos,R}, hover, facing(Vector3 xz), from, to, wait, rest, arriveT, hold } */
  function Ship(model, cfg, dust) {
    this.model = model;
    this.cfg = cfg;
    this.dust = dust;
    this.L = cfg.L;
    this.state = "idle";
    this.t = 0;
    this.wait = cfg.wait || 2;
    this.pos = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    this.dir = cfg.facing.clone().normalize();
    this.q = new THREE.Quaternion();
    this.tq = new THREE.Quaternion();
    this.dummy = new THREE.Object3D();
    this.p0 = new THREE.Vector3();
    this.p1 = new THREE.Vector3();
    this.p2 = new THREE.Vector3();
    this.p3 = new THREE.Vector3();
    this.T = 10;
    this.deck = cfg.pad.pos.clone();
    model.scale.setScalar(cfg.L);
    model.visible = false;
  }
  Ship.prototype.setEngines = function (main, down, time) {
    const u = this.model.userData;
    for (let i = 0; i < u.plumes.length; i++) {
      const flick = 1 + 0.12 * Math.sin(time * 38 + i * 2.1),
        r = u.plumes[i].userData.r;
      u.plumes[i].scale.set(
        r * (0.6 + main * 0.6),
        r * (0.6 + main * 0.6),
        Math.max(0.01, main * 0.55 * flick),
      );
      u.glows[i].material.opacity = clamp(0.1 + main * 0.9, 0, 1);
      u.glows[i].scale.setScalar(r * (3.0 + main * 4.5));
    }
    /* vertical lift / landing flames (near ship only) */
    for (let i = 0; i < u.downs.length; i++) {
      const flick = 1 + 0.15 * Math.sin(time * 44 + i * 1.3),
        w = 0.06 * (0.5 + down * 0.7);
      /* never longer than the gap to the pad, so the flame stops at the deck instead of going through it */
      const gap = Math.max(0, (this.pos.y - this.deck.y) / this.L) * 0.92;
      const len = Math.min(down * 0.5 * flick, gap);
      u.downs[i].scale.set(w, Math.max(0.005, len), w);
      u.downs[i].visible =
        !!this.cfg.downFlames && down > 0.03 && len > 0.02;
    }
  };
  Ship.prototype.plan = function () {
    const c = this.cfg,
      L = this.L;
    this.hoverPt = this.deck
      .clone()
      .add(new THREE.Vector3(0, c.hover, 0));
    if (c.rnd) c.rnd(c); /* new random route every visit */
    this.p0.copy(c.from);
    this.p3.copy(this.hoverPt);
    const f = c.facing.clone().setY(0).normalize();
    this.p2.copy(this.p3).addScaledVector(f, -3.4 * L);
    this.p2.y += 0.5 * L;
    this.p1.copy(this.p0).lerp(this.p3, 0.5);
    this.p1.y +=
      0.18 * (c.curv || 1) * this.p0.distanceTo(this.p3) + 0.5 * L;
    if (c.loop) {
      /* fly in high from the right, pass the platform, make a U-turn beyond it, then come back in a shallow glide (<= c.glide) and land heading along c.facing */
      const a = c.facing.clone().setY(0).normalize();
      const far = c.farDir.clone().setY(0);
      const lat = far.addScaledVector(a, -far.dot(a)).normalize();
      const H = this.hoverPt,
        tg = Math.tan(c.glide * 0.8);
      const pt = (xa, l, alt) =>
        new THREE.Vector3(
          H.x + a.x * xa + lat.x * l,
          H.y + alt,
          H.z + a.z * xa + lat.z * l,
        );
      const he = rr(3.2, 4.5) * L,
        hp = he + rr(1.0, 1.8) * L,
        off = rr(5, 8) * L;
      const Dh = he / tg,
        X = -Dh,
        r = off / 2;
      const pts = [];
      const e =
        c.from; /* entry point: horizontal place from the random from-point, height set so the descent stays shallow */
      const e0 = pt(rr(2.5, 4) * Dh * 0.6, off * 1.4, 0);
      e0.x = e.x;
      e0.z = e.z;
      const dh = Math.hypot(
        e0.x - pt(250, off, 0).x,
        e0.z - pt(250, off, 0).z,
      );
      e0.y = H.y + hp + Math.min(rr(0.25, 0.9) * dh * tg, 2200);
      pts.push(e0, pt(250, off, hp), pt(X * 0.0 - 60, off, hp * 0.98));
      const ha = (hp + he) / 2;
      pts.push(pt(X, off, ha));
      for (let i = 1; i <= 3; i++) {
        const th = (Math.PI * i) / 4;
        pts.push(
          pt(
            X - r * Math.sin(th),
            off / 2 + r * Math.cos(th),
            ha - (ha - he) * (i / 4),
          ),
        );
      }
      pts.push(pt(X, 0, he));
      for (let i = 1; i <= 3; i++)
        pts.push(pt(X * (1 - i / 4), 0, he * (1 - i / 4)));
      pts.push(H.clone());
      this.curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
      this.curveLen = this.curve.getLength();
      this.p0.copy(pts[0]);
    }
    if (c.maxDesc) {
      /* keep the whole approach no steeper than maxDesc: if it is too steep, start further away (more ground distance) */
      const q = new THREE.Vector3(),
        q0 = new THREE.Vector3();
      const steepest = () => {
        let m = 0;
        bez(this.p0, this.p1, this.p2, this.p3, 0, q0);
        for (let i = 1; i <= 60; i++) {
          bez(this.p0, this.p1, this.p2, this.p3, i / 60, q);
          const hz = Math.hypot(q.x - q0.x, q.z - q0.z) + 1e-6;
          m = Math.max(m, Math.atan2(q0.y - q.y, hz));
          q0.copy(q);
        }
        return m;
      };
      for (let n = 0; n < 40 && steepest() > c.maxDesc; n++) {
        this.p0.x = this.p3.x + (this.p0.x - this.p3.x) * 1.12;
        this.p0.z = this.p3.z + (this.p0.z - this.p3.z) * 1.12;
        this.p1.copy(this.p0).lerp(this.p3, 0.5);
        this.p1.y +=
          0.18 * (c.curv || 1) * this.p0.distanceTo(this.p3) + 0.5 * L;
      }
    }
    this.T = c.loop
      ? this.curveLen / (c.cruise * L) + (c.decelT || 0) * 0.5
      : c.arriveT || 12;
    this.t = 0;
    this.state = "arrive";
    this.pos.copy(this.p0);
    this.prev.copy(this.p0);
    this.dir.copy(this.p3).sub(this.p0).normalize();
    this.dummy.position.copy(this.pos);
    this.dummy.lookAt(this.pos.clone().sub(this.dir));
    this.q.copy(this.dummy.quaternion);
    this.tq.copy(this.q);
    this.model.quaternion.copy(this.q);
    this.model.position.copy(this.pos);
    this.model.visible = true;
  };
  Ship.prototype.update = function (dt, time) {
    dt *=
      this.cfg.speed ||
      1; /* per-ship speed multiplier: 1 = normal, 2 = twice as fast */
    const c = this.cfg,
      L = this.L,
      R = c.pad.R;
    if (this.state === "idle") {
      this.wait -= dt;
      if (this.wait <= 0) this.plan();
      return;
    }
    this.prev.copy(this.pos);
    this.t += dt;
    this.kk = clamp(this.t / this.T, 0, 1);
    const dustSz = R * 0.45;
    if (this.state === "arrive") {
      const k = clamp(this.t / this.T, 0, 1);
      if (c.decelT) {
        /* constant speed, then brake evenly over the last decelT seconds and level out */
        const D = c.decelT,
          vv = 1 / (this.T - D * 0.5),
          tl = this.T - this.t;
        const sP = tl > D ? vv * this.t : 1 - (0.5 * vv * tl * tl) / D;
        if (c.loop) this.pos.copy(this.curve.getPointAt(clamp(sP, 0, 1)));
        else
          bez(
            this.p0,
            this.p1,
            this.p2,
            this.p3,
            clamp(sP, 0, 1),
            this.pos,
          );
        const br = smooth(this.T - D, this.T, this.t);
        this.setEngines(lerp(1.0, 0.3, br), br * 0.9, time);
      } else {
        bez(
          this.p0,
          this.p1,
          this.p2,
          this.p3,
          easeOutCubic(k),
          this.pos,
        );
        this.setEngines(
          lerp(1.0, 0.3, k),
          k > 0.8 ? (k - 0.8) * 4 : 0,
          time,
        );
      }
      if (k >= 1) {
        this.state = "descend";
        this.t = 0;
        this.T = c.descendT || 8.2;
        this.dir.copy(c.facing).setY(0).normalize();
      }
    } else if (this.state === "descend") {
      const k = clamp(this.t / this.T, 0, 1),
        e = easeInOut(k);
      this.pos.copy(this.hoverPt);
      this.pos.y = lerp(this.hoverPt.y, this.deck.y + c.rest, e);
      this.pos.y += Math.sin(time * 2.2) * 0.012 * L * (1 - k);
      this.setEngines(0.12, 0.95 - 0.55 * k, time);
      const h = this.pos.y - this.deck.y;
      if (h < L * 0.9 && rand() < 0.9)
        this.dust.emit(
          this.deck.x + rr(-R, R) * 0.5,
          this.deck.y + 0.2,
          this.deck.z + rr(-R, R) * 0.3,
          2,
          R * 1.1 * (1 - h / (L * 0.95)),
          R * 0.35,
          dustSz,
        );
      if (k >= 1) {
        this.dust.emit(
          this.deck.x,
          this.deck.y + 0.3,
          this.deck.z,
          36,
          R * 1.4,
          R * 0.6,
          dustSz,
        );
        this.state = "landed";
        this.t = 0;
        this.T = c.hold || 10;
      }
    } else if (this.state === "landed") {
      const k = clamp(this.t / 1.5, 0, 1);
      this.setEngines(0, 0.3 * (1 - k), time);
      if (this.t > this.T) {
        if (c.uturn) {
          /* no vertical lift: roll out nose-up at 20 deg, add thrust, then U-turn away */
          this.state = "climb";
          this.t = 0;
          this.T = (c.climbT || 14) + (c.turnDelay || 0);
          this.hdg = c.facing.clone().setY(0).normalize();
          this.turnSign = this.hdg.x < 0 ? -1 : 1;
          this.bank = 0;
        } else {
          this.state = "lift";
          this.t = 0;
          this.T = c.liftT || 3.4;
        }
      }
    } else if (this.state === "lift") {
      const k = clamp(this.t / this.T, 0, 1),
        e = easeInOut(k);
      this.pos.copy(this.deck);
      this.pos.y =
        this.deck.y + c.rest + e * (c.hover - c.rest + 0.2 * L);
      this.setEngines(0.1 + 0.2 * k, 0.95, time);
      if (c.liftCreep) {
        /* forward speed builds while the nose swings round: no turning on the spot */
        const fl = c.facing.clone().setY(0).normalize(),
          sp = c.liftCreep * L * smooth(0.45, 1.0, k);
        this.liftOff = (
          this.liftOff || new THREE.Vector3()
        ).addScaledVector(fl, sp * dt);
        this.pos.x += this.liftOff.x;
        this.pos.z += this.liftOff.z;
      }
      if (k < 0.75 && rand() < 0.9)
        this.dust.emit(
          this.deck.x + rr(-R, R) * 0.5,
          this.deck.y + 0.2,
          this.deck.z + rr(-R, R) * 0.3,
          2,
          R * 1.2,
          R * 0.35,
          dustSz,
        );
      if (k >= 1) {
        this.state = "depart";
        this.t = 0;
        this.T = c.departT || 11;
        this.liftOff = null;
        this.p0.copy(this.pos);
        this.p3.copy(c.to);
        const f = c.facing.clone().setY(0).normalize();
        this.p1
          .copy(this.p0)
          .addScaledVector(f, c.liftCreep ? 12 * L : 1.6 * L);
        this.p1.y += c.liftCreep ? 2 * L : 0.9 * L;
        this.p2.copy(this.p0).lerp(this.p3, 0.5);
        this.p2.y += 0.5 * L;
      }
    } else if (this.state === "climb") {
      const k = clamp(this.t / this.T, 0, 1),
        g = c.climbPitch,
        f = this.hdg;
      const v = L * (0.25 + 12 * Math.pow(k, 2.6)); /* thrust ramps up */
      const ta = 0.25 + (c.turnDelay || 0) / this.T,
        tb =
          0.65 +
          (c.turnDelay || 0) /
            this.T; /* turn starts turnDelay seconds later */
      const tk = smooth(ta, tb, k);
      const psi = Math.PI * tk * this.turnSign;
      const hx = f.x * Math.cos(psi) + f.z * Math.sin(psi),
        hz = -f.x * Math.sin(psi) + f.z * Math.cos(psi);
      this.pos.x += hx * Math.cos(g) * v * dt;
      this.pos.z += hz * Math.cos(g) * v * dt;
      this.pos.y += Math.sin(g) * v * dt;
      this.bank =
        this.turnSign *
        0.6 *
        Math.sin(Math.PI * clamp((k - ta) / (tb - ta), 0, 1));
      this.setEngines(lerp(0.45, 1.0, k), 0, time);
      if (this.t < 1.8 && rand() < 0.9)
        this.dust.emit(
          this.deck.x + rr(-R, R) * 0.5,
          this.deck.y + 0.2,
          this.deck.z + rr(-R, R) * 0.3,
          2,
          R * 1.2,
          R * 0.35,
          dustSz,
        );
      if (k >= 1) {
        this.state = "idle";
        this.model.visible = false;
        this.wait = c.rest2 || rr(4, 9);
        this.setEngines(0, 0, time);
        return;
      }
    } else if (this.state === "depart") {
      const k = clamp(this.t / this.T, 0, 1);
      bez(
        this.p0,
        this.p1,
        this.p2,
        this.p3,
        c.liftCreep
          ? 0.15 * k + 0.85 * k * k * k
          : easeInCubic(k * 0.65 + 0.35 * k * k),
        this.pos,
      );
      this.setEngines(0.5 + 0.5 * k, Math.max(0, 0.6 - k * 2.2), time);
      if (k >= 1) {
        this.state = "idle";
        this.model.visible = false;
        this.wait = c.rest2 || rr(4, 9);
        this.setEngines(0, 0, time);
        return;
      }
    }
    /* heading + attitude */
    const v = this.pos.clone().sub(this.prev);
    const climbing = this.state === "climb";
    /* cruiser: from mid-approach to touchdown, face along the pad heading with the nose up */
    const flareOn =
      c.flare > 0 &&
      ((this.state === "arrive" && this.kk > 0.35) ||
        this.state === "descend" ||
        this.state === "landed");
    const flying =
      (this.state === "arrive" || this.state === "depart" || climbing) &&
      !flareOn;
    let pitch = 0;
    if (flareOn) {
      if (this.state === "arrive")
        pitch =
          c.flare *
          smooth(0.35, 0.6, this.kk) *
          (1 -
            smooth(
              0.78,
              1.0,
              this.kk,
            )); /* 12 deg, then back to 0 at the hover point */
    }
    if (
      c.loop &&
      this.state === "arrive" &&
      dt > 0 &&
      v.lengthSq() > 1e-8
    ) {
      const d2 = v.clone().setY(0).normalize(),
        d1 = this.dir0 || d2;
      const cr =
        d1.z * d2.x - d1.x * d2.z; /* + / - = which way it is turning */
      this.bankT = clamp((cr / dt) * 0.5, -0.6, 0.6);
      this.bank = lerp(this.bank || 0, this.bankT, 1 - Math.exp(-dt * 3));
      this.dir0 = d2;
    }
    const braking =
      this.state === "arrive" &&
      c.decelT &&
      this.t > this.T - c.decelT - 1.5;
    if (braking) {
      /* last second before the platform: stop pointing down the glide path, line up with the pad heading and level out */
      const w = smooth(this.T - c.decelT - 0.3, this.T, this.t),
        fd = c.facing.clone().setY(0).normalize();
      if (v.lengthSq() > 1e-8) {
        v.normalize();
        this.dir.lerp(v, 1 - Math.exp(-dt * 4));
      }
      this.dir.lerp(fd, w * (1 - Math.exp(-dt * 6))).normalize();
      this.dummy.position.copy(this.pos);
      this.dummy.lookAt(this.pos.clone().sub(this.dir));
      this.tq.copy(this.dummy.quaternion);
    } else if (flying && v.lengthSq() > 1e-8) {
      v.normalize();
      this.dir
        .lerp(v, 1 - Math.exp(-dt * (climbing ? 6 : 4)))
        .normalize();
      this.dummy.position.copy(this.pos);
      this.dummy.lookAt(this.pos.clone().sub(this.dir));
      this.tq.copy(this.dummy.quaternion);
      if (climbing || (c.loop && this.state === "arrive"))
        this.tq.multiply(
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 0, 1),
            this.bank || 0,
          ),
        );
    } else if (!flying && !braking) {
      const hd = (flareOn ? c.facing : this.dir)
        .clone()
        .setY(0)
        .normalize();
      this.dummy.position.copy(this.pos);
      this.dummy.lookAt(this.pos.clone().sub(hd));
      this.tq.copy(this.dummy.quaternion);
      if (pitch !== 0)
        this.tq.multiply(
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0),
            pitch,
          ),
        );
    }
    this.q.slerp(this.tq, 1 - Math.exp(-dt * (flying ? 3.2 : 2.2)));
    this.model.quaternion.copy(this.q);
    this.model.position.copy(this.pos);
  };

  /* ============================================================== MAIN ==== */
  const GRADE_SHADER = {
    uniforms: {
      tDiffuse: { value: null },
      uTime: U.uTime,
      uRes: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader:
      "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;",
      "float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }",
      "void main(){",
      "  vec2 d = vUv - 0.5;",
      "  vec3 c = texture2D(tDiffuse, vUv).rgb;",
      "  c *= 1.0 - smoothstep(0.45, 1.0, length(d) * 1.3) * 0.22;",
      "  c += (hash(vUv * uRes + fract(uTime)) - 0.5) * 0.010;",
      "  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);",
      "}",
    ].join("\n"),
  };

  function create(canvas, opts) {
    opts = opts || {};
    const base = (opts.assetBase || "assets/").replace(/\/?$/, "/");
    const assetURL = opts.assetURL || (name => base + name);
    const reduced = !!(
      global.matchMedia &&
      global.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
    const cfg = {
      quality: opts.quality || "auto",
      anchorX:
        opts.anchorX === undefined
          ? 0.2
          : opts.anchorX /* which part of the painting stays in view on narrow screens */,
      anchorY:
        opts.anchorY === undefined
          ? 1
          : opts.anchorY /* 0 = keep the top, 1 = keep the bottom (desert) when the screen is wider than the painting */,
      minHeight:
        opts.minHeight === undefined
          ? 960
          : opts.minHeight /* painting rows that must stay in view (keeps horizon + desert) */,
      maxWidth:
        opts.maxWidth === undefined
          ? 2200
          : opts.maxWidth /* widest slice of the painting we will show before cropping vertically */,
      interactive:
        opts.interactive === undefined
          ? false
          : opts.interactive /* view is locked by default */,
      intro: false /* intro camera move removed */,
      ships: opts.ships === undefined ? true : opts.ships,
      range: opts.range || {
        azimuth: 0.24,
        polar: 0.09,
        zoomIn: 0.82,
        zoomOut: 1.14,
      },
    };
    const handlers = {
      onProgress: opts.onProgress,
      onReady: opts.onReady,
      onError: opts.onError,
    };

    const renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: false,
      powerPreference: "high-performance",
      alpha: false,
    });
    renderer.setClearColor(0x1b3a78, 1);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 5, 12000);
    const view = { l: -0.5, r: 0.5, t: 0.4, b: -0.4 };
    camera.updateProjectionMatrix = function () {
      const n = this.near;
      this.projectionMatrix.makePerspective(
        view.l * n,
        view.r * n,
        view.t * n,
        view.b * n,
        n,
        this.far,
      );
      this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
    };

    /* lights for the 3D parts (ships, pads) */
    const sunLight = new THREE.DirectionalLight(0xffb27a, 0.85);
    sunLight.position.set(900, 160, -350);
    scene.add(sunLight);
    const fill = new THREE.DirectionalLight(0xa9b9ff, 0.3);
    fill.position.set(-300, 220, 500);
    scene.add(fill);
    scene.add(new THREE.HemisphereLight(0x86a8e6, 0xb88a62, 0.5));

    const grad = toonGradient();
    const glowTex = makeGlowTexture();
    const dusts = [];
    const ships = [];
    const layerOrder = {};
    let skyDome = null,
      sunGroup = null,
      stars = null,
      meteors = null;

    /* ---- post processing ---- */
    let composer = null,
      bloom = null,
      grade = null,
      pr = 1,
      width = 1,
      height = 1;
    function buildComposer() {
      try {
        if (
          !THREE.EffectComposer ||
          !THREE.UnrealBloomPass ||
          !THREE.ShaderPass ||
          !THREE.RenderPass
        )
          return;
        let rt = null;
        try {
          rt = new THREE.WebGLRenderTarget(2, 2, {
            format: THREE.RGBAFormat,
          });
          rt.samples = 4;
        } catch (e) {
          rt = null;
        }
        composer = rt
          ? new THREE.EffectComposer(renderer, rt)
          : new THREE.EffectComposer(renderer);
        composer.addPass(new THREE.RenderPass(scene, camera));
        bloom = new THREE.UnrealBloomPass(
          new THREE.Vector2(2, 2),
          0.42,
          0.6,
          0.86,
        );
        composer.addPass(bloom);
        grade = new THREE.ShaderPass(GRADE_SHADER);
        composer.addPass(grade);
      } catch (e) {
        composer = null;
        bloom = null;
        grade = null;
        if (global.console) console.warn("post-processing off:", e);
      }
    }

    /* ---- sizing ----
     * Goal: whatever the window shape, the horizon and the desert stay in view.
     *  - taller than the painting (phones): full height, crop the sides (anchorX keeps the towers)
     *  - a bit wider: "cover" crop, keeping the bottom
     *  - much wider: never crop below minHeight rows; show more of the (already wider) layers instead
     *  - ultra wide: stop at maxWidth, then crop the sky only (bottom is always kept) */
    function layout() {
      const a = width / height;
      let wpx, hpx;
      if (a >= IMG_W / IMG_H) {
        hpx = Math.max(IMG_W / a, Math.min(cfg.minHeight, IMG_H));
        wpx = hpx * a;
        if (wpx > cfg.maxWidth) {
          wpx = cfg.maxWidth;
          hpx = wpx / a;
        }
      } else {
        hpx = IMG_H;
        wpx = hpx * a;
      }
      const ax = wpx > IMG_W ? 0.5 : cfg.anchorX;
      const x0 = (IMG_W - wpx) * ax,
        y0 = (IMG_H - hpx) * cfg.anchorY;
      view.l = (x0 - CX) / F;
      view.r = (x0 + wpx - CX) / F;
      view.t = (CY - y0) / F;
      view.b = (CY - y0 - hpx) / F;
      camera.updateProjectionMatrix();
      U.uScale.value = (height * pr) / (view.t - view.b);
    }
    function resize() {
      width = Math.max(1, canvas.clientWidth || global.innerWidth);
      height = Math.max(1, canvas.clientHeight || global.innerHeight);
      renderer.setPixelRatio(pr);
      renderer.setSize(width, height, false);
      U.uPR.value = pr;
      if (composer) {
        composer.setPixelRatio && composer.setPixelRatio(pr);
        composer.setSize(width, height);
      }
      if (grade) grade.uniforms.uRes.value.set(width * pr, height * pr);
      layout();
    }
    function setQuality(q) {
      cfg.quality = q;
      const dpr = global.devicePixelRatio || 1;
      if (q === "high") {
        pr = Math.min(dpr, 2);
      } else if (q === "medium") {
        pr = Math.min(dpr, 1.25);
      } else if (q === "low") {
        pr = 1;
      } else {
        pr = Math.min(dpr, 1.5);
      }
      if (bloom) bloom.enabled = q !== "low";
      resize();
    }

    /* ---- free view ---- */
    const controls = new THREE.OrbitControls(camera, canvas);
    const home = {
      pos: new THREE.Vector3(0, 0, 0),
      target: new THREE.Vector3(0, 0, -D_TARGET),
    };
    controls.target.copy(home.target);
    camera.position.copy(home.pos);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.rotateSpeed = 0.35;
    controls.zoomSpeed = 0.5;
    function applyRange() {
      const r = cfg.range;
      controls.minAzimuthAngle = -r.azimuth;
      controls.maxAzimuthAngle = r.azimuth;
      controls.minPolarAngle = Math.PI / 2 - r.polar;
      controls.maxPolarAngle = Math.PI / 2 + r.polar;
      controls.minDistance = D_TARGET * r.zoomIn;
      controls.maxDistance = D_TARGET * r.zoomOut;
    }
    applyRange();
    controls.update();
    controls.enabled = cfg.interactive;
    controls.enableZoom = controls.enableRotate = cfg.interactive;
    let clockT = 0,
      tween = null;
    controls.addEventListener("start", function () {
      tween = null;
    });
    function tweenTo(pos, target, dur) {
      tween = {
        t: 0,
        dur: dur,
        p0: camera.position.clone(),
        t0: controls.target.clone(),
        p1: pos.clone(),
        t1: target.clone(),
      };
    }
    function goHome(sec) {
      tweenTo(home.pos, home.target, sec === undefined ? 1.2 : sec);
    }
    function startIntro() {
      const off = new THREE.Vector3().setFromSpherical(
        new THREE.Spherical(D_TARGET * 0.9, Math.PI / 2 - 0.05, 0.09),
      );
      camera.position.copy(home.target).add(off);
      controls.update();
      tweenTo(home.pos, home.target, 5.5);
    }

    /* ---- loading ---- */
    let loaded = 0,
      total = 1;
    function tick() {
      loaded++;
      if (handlers.onProgress)
        handlers.onProgress(Math.min(1, loaded / total));
    }
    function track(p) {
      total++;
      return p.then(
        function (v) {
          tick();
          return v;
        },
        function (e) {
          tick();
          throw e;
        },
      );
    }

    const ready = (async function () {
      const manifest = await loadJSON(assetURL("manifest.json"));
      const [lights, skyTex] = await Promise.all([
        loadJSON(assetURL("lights.json")),
        loadTexture(assetURL("sky.png")),
      ]);
      const layerTex = await Promise.all(
        manifest.layers.map(function (L) {
          return track(loadTexture(assetURL(L.file.split("/").pop())));
        }),
      );
      skyTex.minFilter = skyTex.magFilter = THREE.LinearFilter;
      skyTex.generateMipmaps = false;
      skyDome = makeSkyDome(skyTex);
      scene.add(skyDome);
      sunGroup = makeSun(glowTex);
      scene.add(sunGroup);
      stars = makeStars();
      scene.add(stars);
      meteors = makeMeteors();
      scene.add(meteors.group);
      /* far -> near; each card gets its own slot in the draw order */
      manifest.layers
        .map(function (L, i) {
          return { L: L, tex: layerTex[i] };
        })
        .sort(function (p, q) {
          return q.L.d - p.L.d;
        })
        .forEach(function (e, i) {
          const o = ORDER.base + i * ORDER.step;
          layerOrder[e.L.name] = o;
          scene.add(makeCard(e.L, e.tex, o));
        });
      /* window lights on the towers (drawn right after the tower card, under everything nearer) */
      const tw = manifest.layers.filter(function (L) {
        return L.name === "tower";
      })[0];
      if (tw && lights.length) {
        const pts = lights.map(function (p) {
          const w = toWorld(p[0], p[1], tw.d - 0.8);
          return {
            x: w.x,
            y: w.y,
            z: w.z,
            rgb: [
              Math.min(255, p[2][0] * 1.3 + 40),
              Math.min(255, p[2][1] * 1.3 + 40),
              Math.min(255, p[2][2] * 1.3 + 40),
            ],
            s: (rr(2.6, 4.2) * tw.d) / F,
            p: rand(),
          };
        });
        scene.add(
          stamp(
            asGroup(makeDots(pts, true, 1.5)),
            layerOrder.tower + 1,
            0,
          ),
        );
      }
      buildComposer();
      setQuality(cfg.quality);
      if (cfg.intro) startIntro();
      tick();
      if (handlers.onReady) handlers.onReady();
      /* ships come in after the scenery is visible */
      if (cfg.ships && THREE.GLTFLoader) {
        const loader = new THREE.GLTFLoader();
        const files = opts.shipFiles || {
          light: "ships/interceptor.glb",
          cargo: "ships/cruiser.glb",
        };
        /* a name ending in .txt is a base64 copy of the .glb (for hosts that only serve text files) */
        const load = function (name) {
          return new Promise(function (res, rej) {
            if (/\.txt$/i.test(name)) {
              fetch(assetURL(name))
                .then(function (r) {
                  if (!r.ok) throw new Error("fetch failed: " + name);
                  return r.text();
                })
                .then(function (t) {
                  const bin = atob(t.replace(/\s+/g, "")),
                    u = new Uint8Array(bin.length);
                  for (let i = 0; i < bin.length; i++)
                    u[i] = bin.charCodeAt(i);
                  loader.parse(u.buffer, "", res, rej);
                })
                .catch(rej);
            } else loader.load(assetURL(name), res, undefined, rej);
          });
        };
        const [gi, gc] = await Promise.all([
          load(files.light).catch(function (e) {
            console.warn(e);
            return null;
          }),
          load(files.cargo).catch(function (e) {
            console.warn(e);
            return null;
          }),
        ]);
        if (gi)
          addShip(
            prepareShip(gi, grad, {
              kind: "light",
              glowTex: glowTex,
              outlineWidth: 0.003,
            }),
            "near",
          );
        if (gc)
          addShip(
            prepareShip(gc, grad, {
              kind: "cargo",
              glowTex: glowTex,
              outlineWidth: 0.003,
            }),
            "far",
          );
      }
    })();
    ready.catch(function (e) {
      if (global.console) console.error(e);
      if (handlers.onError) handlers.onError(e);
    });

    function addShip(model, which) {
      scene.add(model);
      let padPos,
        L,
        R,
        hover,
        facing,
        from,
        to,
        wait,
        hold,
        label,
        flare = 0,
        uturn = false,
        maxDesc = 0,
        loop = false,
        glide = 0,
        cruise = 0,
        decelT = 0,
        liftCreep = 0,
        turnDelay = 0;
      const W = model.userData.width;
      if (which === "near") {
        padPos = toWorld(560, 1186, 590);
        padPos.y -= 0.8 * 0.46 * ((116 * 590) / F);
        L = (116 * 590) / F;
        R = 0.45 * L;
        hover = 0.8 * L;
        label = "01";
        facing = new THREE.Vector3(1, 0, 0.55);
        from = toWorld(-250, 420, 1500);
        to = toWorld(2300, 520, 1700);
        wait = 3;
        hold = 11;
        loop = true; /* fly past the platform, U-turn, then glide in and land */
        glide =
          (15 * Math.PI) / 180; /* never descend steeper than 15 deg */
        cruise = 7; /* approach speed, ship-lengths per second */
        decelT = 2; /* brake + level out during the last second before the platform */
        liftCreep = 0.5; /* forward speed (ship-lengths/s) already building while it lifts and starts to turn */
      } else {
        padPos = toWorld(1116, 1266, 886);
        L = (150 * 886) / F;
        R = 0.3 * L;
        hover = 0.5 * L;
        label = "07";
        facing = new THREE.Vector3(-1, 0, 0.45);
        from = toWorld(2300, 380, 1500);
        to = toWorld(-300, 300, 1800);
        wait = 16;
        hold = 12;
        flare = (12 * Math.PI) / 180; /* nose up before settling */
        uturn = true;
        turnDelay = 2; /* fly straight for 2 more seconds after take-off, then start the U-turn */
      }
      /* draw slot: just BEHIND the named layer (and so behind everything nearer than it) */
      const behind =
        (opts.shipLayers && opts.shipLayers[which]) ||
        (which === "near" ? "plat" : "sand_mid");
      const slot =
        (layerOrder[behind] !== undefined
          ? layerOrder[behind]
          : ORDER.base + ORDER.step * 20) - 6;
      const dust = makeDust();
      dusts.push(dust);
      scene.add(stamp(asGroup(dust.points), slot, 3));
      stamp(model, slot);
      const pad = makePad(grad, label, { ribs: which !== "near" });
      pad.scale.setScalar(R);
      pad.position.copy(padPos);
      scene.add(stamp(pad, slot));
      const deck = padPos.clone();
      deck.y += 0.075 * R;
      const sh = new Ship(
        model,
        {
          L: L,
          pad: { pos: deck, R: R * 0.96 },
          hover: hover,
          facing: facing,
          from: from,
          to: to,
          wait: wait,
          hold: hold,
          rest: 0.0,
          /* random route for the near ship: always enters from the open sky on the left and leaves high to the right, so it never crosses the painted mountains (set randomRoute:false for the fixed path) */
          rnd:
            which === "near" && opts.randomRoute !== false
              ? function (c) {
                  const y1 = rr(150, 480),
                    y2 = rr(150, 520),
                    d1 = rr(1300, 1800),
                    d2 = rr(1300, 1800);
                  c.from = toWorld(rr(2100, 2450), y1, d1);
                  c.to = toWorld(rr(2100, 2500), y2, d2);
                  c.curv = rr(0.6, 1.6);
                }
              : null,
          speed:
            which === "near"
              ? opts.nearSpeed === undefined
                ? 1
                : opts.nearSpeed
              : opts.farSpeed === undefined
                ? 1
                : opts.farSpeed,
          flare: flare,
          downFlames: which === "near",
          uturn: uturn,
          maxDesc: maxDesc,
          loop: loop,
          glide: glide,
          cruise: cruise,
          farDir: toWorld(588, 1186, 990).sub(toWorld(588, 1186, 590)),
          decelT: decelT,
          liftCreep: liftCreep,
          turnDelay: turnDelay,
          climbPitch: (20 * Math.PI) / 180,
          climbT: 14,
          descendT:
            which === "near"
              ? 4.2
              : 8.4 /* cruiser descends at half speed */,
        },
        dust,
      );
      ships.push(sh);
    }

    /* ---- loop ---- */
    let running = false,
      raf = 0,
      last = 0,
      fpsAcc = 0,
      fpsN = 0,
      fpsDone = cfg.quality !== "auto";
    function step(dt) {
      clockT += dt;
      U.uTime.value = clockT;
      if (meteors) meteors.update(dt);
      for (let i = 0; i < ships.length; i++) ships[i].update(dt, clockT);
      for (let i = 0; i < dusts.length; i++) dusts[i].update(dt);
    }
    let override = null;
    function updateCamera(dt) {
      if (override) {
        camera.position.copy(override.pos);
        camera.lookAt(override.target);
        if (skyDome) skyDome.position.copy(camera.position);
        if (sunGroup) sunGroup.position.copy(camera.position);
        if (stars) stars.position.copy(camera.position);
        if (meteors) meteors.group.position.copy(camera.position);
        return;
      }
      if (tween) {
        tween.t += dt;
        const k = easeInOut(tween.t / tween.dur);
        camera.position.lerpVectors(tween.p0, tween.p1, k);
        controls.target.lerpVectors(tween.t0, tween.t1, k);
        if (tween.t >= tween.dur) tween = null;
      }
      controls.update();
      if (skyDome) skyDome.position.copy(camera.position);
      if (sunGroup) sunGroup.position.copy(camera.position);
      if (stars) stars.position.copy(camera.position);
      if (meteors) meteors.group.position.copy(camera.position);
    }
    function render() {
      if (composer) composer.render();
      else renderer.render(scene, camera);
    }
    function frame(now) {
      if (!running) return;
      raf = global.requestAnimationFrame(frame);
      const t = now / 1000,
        dt = Math.min(0.05, last ? t - last : 0.016);
      last = t;
      if (!fpsDone && skyDome) {
        fpsAcc += dt;
        fpsN++;
        if (fpsAcc > 3) {
          const fps = fpsN / fpsAcc;
          fpsDone = true;
          if (fps < 24) setQuality("low");
          else if (fps < 40) setQuality("medium");
        }
      }
      step(dt);
      updateCamera(dt);
      render();
    }
    function start() {
      if (running) return;
      running = true;
      last = 0;
      raf = global.requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      if (raf) global.cancelAnimationFrame(raf);
    }
    function onVis() {
      if (global.document.hidden) stop();
      else start();
    }
    global.document.addEventListener("visibilitychange", onVis);
    global.addEventListener("resize", resize);
    buildComposer();
    setQuality(cfg.quality);

    function dispose() {
      stop();
      global.removeEventListener("resize", resize);
      global.document.removeEventListener("visibilitychange", onVis);
      controls.dispose();
      scene.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.material)
          (Array.isArray(o.material) ? o.material : [o.material]).forEach(
            function (m) {
              m.dispose();
            },
          );
      });
      renderer.dispose();
    }

    return {
      ready: ready,
      start: start,
      stop: stop,
      dispose: dispose,
      resize: resize,
      setQuality: setQuality,
      goHome: goHome,
      setInteractive: function (v) {
        cfg.interactive = !!v;
        controls.enabled =
          controls.enableZoom =
          controls.enableRotate =
            !!v;
      },
      setAnchor: function (x, y) {
        if (x !== undefined) cfg.anchorX = x;
        if (y !== undefined) cfg.anchorY = y;
        layout();
      },
      setRange: function (r) {
        Object.assign(cfg.range, r || {});
        applyRange();
      },
      /* testing helpers */
      advance: function (sec) {
        const n = Math.round(sec * 30);
        for (let i = 0; i < n; i++) step(1 / 30);
      },
      renderOnce: function () {
        updateCamera(0.016);
        render();
      },
      debugCamera: function (pos, target, fovDeg) {
        if (!pos) {
          override = null;
          layout();
          return;
        }
        override = {
          pos: new THREE.Vector3().fromArray(pos),
          target: new THREE.Vector3().fromArray(target),
        };
        const t = Math.tan(THREE.MathUtils.degToRad(fovDeg || 40) / 2),
          a = width / height;
        view.l = -t * a;
        view.r = t * a;
        view.t = t;
        view.b = -t;
        camera.updateProjectionMatrix();
      },
      setNearSpeed: function (v) {
        if (ships[0]) ships[0].cfg.speed = v;
      },
      setFarSpeed: function (v) {
        if (ships[1]) ships[1].cfg.speed = v;
      },
      ships: ships,
      renderer: renderer,
      scene: scene,
      camera: camera,
      controls: controls,
    };
  }

  exportScene = { create };
})(typeof window !== "undefined" ? window : this);
export const { create } = exportScene;
