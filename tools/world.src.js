/* Tech & Skills Council: "Night Build" world, v2.
   Original scene: a flooded corridor of dark monoliths carrying glowing code
   screens, a maroon and gold moon whose light glitters across the water, code
   symbols that drift down like leaves and ripple the water where they land,
   floating beacons, and the council's bracket mark as a gate.
   Post: cursor/touch/symbol-driven water ripples (wave simulation), bloom,
   chromatic fringe, film grain, vignette.
   window.TSCWorld.init(canvas, opts) -> { setProgress(p), pulse(x, y, s), destroy() } */
import {
  WebGLRenderer, Scene, PerspectiveCamera, OrthographicCamera, FogExp2, Color, PlaneGeometry,
  BoxGeometry, Mesh, MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial,
  InstancedMesh, Object3D, HemisphereLight, DirectionalLight, PointLight,
  CanvasTexture, Sprite, SpriteMaterial, BufferGeometry, BufferAttribute,
  Points, LineSegments, AdditiveBlending, Group, SRGBColorSpace, Vector2, Vector3, MathUtils,
  WebGLRenderTarget, HalfFloatType, LinearFilter, RGBAFormat,
  Matrix4, Quaternion, Euler, DoubleSide, InstancedBufferAttribute
} from 'three';

const GOLD = 0xffc627, BG = 0x07050a, FOG = new Color(0x0b0710);

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function codeTexture(r, accent) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(10,6,12,0.92)'; g.fillRect(0, 0, 512, 320);
  g.strokeStyle = accent; g.globalAlpha = 0.55; g.lineWidth = 3; g.strokeRect(6, 6, 500, 308); g.globalAlpha = 1;
  const tokens = ['const', 'build', '=', '()', '=>', 'git', 'push', 'origin', 'main', 'npm', 'run', 'dev', 'import',
    'from', 'learn', 'ship', '{', '}', 'return', 'await', 'fetch', 'deploy', 'if', 'else', 'for', 'let', 'skills',
    '++', 'node', 'python3', 'commit', '-m', '"first"', 'true', 'null', 'map'];
  g.font = '500 19px ui-monospace, "Geist Mono", monospace';
  for (let line = 0; line < 12; line++) {
    let x = 22 + (line % 4 === 0 ? 0 : 26 * (1 + Math.floor(r() * 2)));
    const y = 38 + line * 23;
    g.globalAlpha = 0.35; g.fillStyle = '#ffffff'; g.fillText(String(line + 1).padStart(2, '0'), 2, y);
    const n = 2 + Math.floor(r() * 4);
    for (let k = 0; k < n && x < 480; k++) {
      const t = tokens[Math.floor(r() * tokens.length)], roll = r();
      g.fillStyle = roll < 0.3 ? accent : roll < 0.45 ? '#ffc627' : '#f4eef0';
      g.globalAlpha = roll < 0.45 ? 0.95 : 0.55;
      g.fillText(t, x, y); x += g.measureText(t).width + 12;
    }
  }
  g.globalAlpha = 0.07; g.fillStyle = '#ffffff';
  for (let y = 0; y < 320; y += 4) g.fillRect(0, y, 512, 1);
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; return tex;
}

function radialTexture(stops, size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), m = size / 2, grd = g.createRadialGradient(m, m, 0, m, m, m);
  stops.forEach(([o, col]) => grd.addColorStop(o, col));
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; return tex;
}

const FS_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

export function init(canvas, opts = {}) {
  const mobile = !!opts.mobile, still = !!opts.reducedMotion;
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.6);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(BG, 1);
  renderer.outputColorSpace = SRGBColorSpace;
  const usePost = renderer.capabilities.isWebGL2;

  const scene = new Scene();
  scene.fog = new FogExp2(FOG, mobile ? 0.02 : 0.017);
  const camera = new PerspectiveCamera(55, 1, 0.1, 700);

  scene.add(new HemisphereLight(0x2a1830, 0x050307, 0.9));
  const moonLight = new DirectionalLight(0xff8a5c, 1.1); moonLight.position.set(0, 30, -200); scene.add(moonLight);
  const lamp = new PointLight(GOLD, 30, 40, 1.6); scene.add(lamp);

  const r = rng(2026);
  const MOON = new Vector3(6, 40, -330);

  /* everything that should also appear reflected in the water */
  const world = new Group(); scene.add(world);

  /* monoliths + screens */
  const count = mobile ? 26 : 44;
  const boxGeo = new BoxGeometry(1, 1, 1);
  const blocks = new InstancedMesh(boxGeo, new MeshStandardMaterial({ color: 0x140c17, roughness: 0.85, metalness: 0.25 }), count);
  const tmp = new Object3D();
  const accents = ['#e0457b', '#ffc627', '#e0457b', '#ff8a5c'];
  const screenMats = accents.map(a => new MeshBasicMaterial({ map: codeTexture(r, a), transparent: true, opacity: 0.9, depthWrite: false }));
  const screenGeo = new PlaneGeometry(1, 1);
  const screens = new Group();
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = 24 - i * (245 / count) - r() * 3;
    const x = side * (7 + r() * 9);
    const h = 6 + r() * 20, w = 2.5 + r() * 3.5, d = 1.5 + r() * 2.5;
    tmp.position.set(x, h / 2, z); tmp.scale.set(w, h, d); tmp.rotation.set(0, (r() - 0.5) * 0.35, 0); tmp.updateMatrix();
    blocks.setMatrixAt(i, tmp.matrix);
    if (r() < 0.78) {
      const s = new Mesh(screenGeo, screenMats[i % screenMats.length]);
      const sw = Math.min(w * 1.6, 6.5);
      s.scale.set(sw, sw * 0.625, 1);
      s.position.set(x - side * (w / 2 + 0.6), 2.6 + r() * Math.max(1, h - 6), z + (r() - 0.5));
      s.rotation.y = side * (Math.PI / 2 - 0.55);
      screens.add(s);
    }
  }
  world.add(blocks, screens);

  /* gate: the bracket mark at walking scale */
  const gate = new Group();
  const gold = new MeshBasicMaterial({ color: new Color(GOLD).multiplyScalar(1.0) });
  const bar = (w, h, x, y) => { const b = new Mesh(boxGeo, gold); b.scale.set(w, h, 0.6); b.position.set(x, y, 0); gate.add(b); };
  for (const sx of [-1, 1]) { bar(0.9, 16, sx * 9, 8); bar(3.2, 0.9, sx * 7.85, 15.55); bar(3.2, 0.9, sx * 7.85, 0.45); }
  gate.position.set(0, 0, -112); world.add(gate);

  /* beacons: small floating lights along the walk */
  const glowTex = radialTexture([[0, 'rgba(255,214,110,1)'], [0.18, 'rgba(255,198,39,0.6)'], [0.5, 'rgba(255,140,60,0.12)'], [1, 'rgba(255,140,60,0)']], 128);
  const beacons = [];
  for (let i = 0; i < (mobile ? 10 : 18); i++) {
    const s = new Sprite(new SpriteMaterial({ map: glowTex, blending: AdditiveBlending, depthWrite: false, transparent: true }));
    const side = i % 2 ? 1 : -1;
    s.position.set(side * (3 + r() * 4), 2.5 + r() * 5, 10 - i * 12 - r() * 6);
    const k = 1.6 + r() * 1.6; s.scale.set(k, k, 1); s.userData.y = s.position.y; s.userData.p = r() * 6.28;
    beacons.push(s); world.add(s);
  }
  for (const sx of [-1, 1]) {
    const gl = new Sprite(new SpriteMaterial({ map: glowTex, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 }));
    gl.scale.set(16, 30, 1); gl.position.set(sx * 9, 8, -112.5); world.add(gl);
  }

  /* reflection: the same world mirrored below the waterline */
  const mirror = world.clone(); mirror.scale.y = -1; scene.add(mirror);

  /* moon (never fogged) */
  const moon = new Sprite(new SpriteMaterial({
    map: radialTexture([[0, 'rgba(255,224,140,1)'], [0.2, 'rgba(255,198,39,0.97)'], [0.31, 'rgba(226,96,62,0.92)'],
      [0.4, 'rgba(140,29,64,0.55)'], [0.62, 'rgba(140,29,64,0.16)'], [1, 'rgba(140,29,64,0)']]),
    fog: false, transparent: true, depthWrite: false
  }));
  moon.scale.set(160, 160, 1); moon.position.copy(MOON); scene.add(moon);

  /* water: reflective surface with moon glitter, drawn over the mirrored world */
  const water = new Mesh(new PlaneGeometry(700, 700), new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uCam: { value: new Vector3() }, uMoon: { value: MOON }, uFog: { value: FOG }, uDen: { value: scene.fog.density },
      uImp: { value: Array.from({ length: 12 }, () => new Vector3(0, 0, -100)) } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uCam; uniform vec3 uMoon; uniform vec3 uFog; uniform float uDen; uniform vec3 uImp[12]; varying vec3 vW;
      void main(){
        vec2 p = vW.xz; float t = uTime;
        vec3 n = vec3(
          0.05*sin(p.x*0.7 + t*1.1) + 0.035*sin(p.x*1.9 - p.y*0.6 + t*1.7) + 0.025*sin((p.x+p.y)*3.3 + t*2.6),
          1.0,
          0.05*cos(p.y*0.8 + t*0.9) + 0.035*cos(p.y*2.1 + p.x*0.5 - t*1.4) + 0.025*cos((p.x-p.y)*2.9 + t*2.2));
        // rings where code symbols land: two crests travelling outwards and fading
        float glow = 0.;
        for (int i = 0; i < 12; i++) {
          float age = t - uImp[i].z;
          if (age > 0. && age < 4.5) {
            vec2 dv = p - uImp[i].xy; float dd = length(dv) + 1e-4;
            float k = exp(-age*0.9) * smoothstep(0., .12, age);
            float w1 = exp(-pow((dd - age*2.4)*3.2, 2.)), w2 = exp(-pow((dd - age*1.5)*4.0, 2.)) * .6;
            float w = (w1 + w2) * k;
            n.xz += (dv/dd) * w * .42;
            glow += w;
          }
        }
        n = normalize(n);
        vec3 V = normalize(uCam - vW);
        vec3 R = reflect(-V, n);
        vec3 M = normalize(uMoon - vW);
        float m = max(dot(R, M), 0.);
        vec3 glitter = vec3(1., .74, .32) * (pow(m, 1400.)*9. + pow(m, 120.)*0.9 + pow(m, 18.)*0.12);
        vec3 sky = mix(vec3(.02,.012,.025), vec3(.16,.04,.09), smoothstep(0., .4, R.y));
        float fres = .03 + .97*pow(1. - max(V.y, 0.), 5.);
        vec3 col = sky*fres + glitter + vec3(1., .72, .3) * glow * .16;
        float a = mix(.62, .93, fres);
        float d = length(uCam - vW);
        float f = 1. - exp(-uDen*uDen*d*d);
        col = mix(col, uFog, f); a = mix(a, 1., f);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`
  }));
  water.rotation.x = -Math.PI / 2; water.renderOrder = 2; scene.add(water);

  /* dust */
  const dn = mobile ? 600 : 1500, dpos = new Float32Array(dn * 3), dseed = new Float32Array(dn);
  for (let i = 0; i < dn; i++) { dpos[i * 3] = (r() - 0.5) * 60; dpos[i * 3 + 1] = r() * 30; dpos[i * 3 + 2] = 30 - r() * 260; dseed[i] = r(); }
  const dg = new BufferGeometry();
  dg.setAttribute('position', new BufferAttribute(dpos, 3)); dg.setAttribute('aSeed', new BufferAttribute(dseed, 1));
  const dust = new Points(dg, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: dpr } },
    vertexShader: `uniform float uTime; uniform float uPx; attribute float aSeed; varying float vA;
      void main(){ vec3 p = position; p.y = 0.3 + mod(p.y + uTime*(0.2+aSeed*0.5), 30.); p.x += sin(uTime*0.3 + aSeed*20.)*0.6;
        vec4 mv = modelViewMatrix*vec4(p,1.); gl_PointSize = (1.3 + aSeed*2.4)*uPx*(38./-mv.z);
        vA = smoothstep(150., 10., -mv.z)*(0.3 + aSeed*0.6); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor = vec4(1., .8, .32, vA*(1.-d*2.)); }`
  }));
  scene.add(dust);

  /* falling code: symbols drift down like leaves and ripple the water where they land */
  const GLYPHS = ['{', '}', '<', '/>', '=>', '()', ';', '&&', '||', '[]', '01', '#', '$', '++', '!=', '</>',
    'λ', '∑', 'π', '%', '*', '@', '~', '?:', 'fn', 'if', '{}', '==', '>>', '::', '0x', '∞'];
  const atlasCanvas = document.createElement('canvas'); atlasCanvas.width = 1024; atlasCanvas.height = 512;
  const atlas = new CanvasTexture(atlasCanvas); atlas.colorSpace = SRGBColorSpace;
  function drawAtlas() {
    const g = atlasCanvas.getContext('2d'); g.clearRect(0, 0, 1024, 512);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
    g.shadowColor = 'rgba(255,255,255,0.85)'; g.shadowBlur = 14;
    GLYPHS.forEach((ch, i) => {
      const size = ch.length > 2 ? 52 : ch.length > 1 ? 62 : 80;
      g.font = '500 ' + size + 'px "Geist Mono", ui-monospace, Menlo, monospace';
      g.fillText(ch, (i % 8) * 128 + 64, Math.floor(i / 8) * 128 + 66);
    });
    atlas.needsUpdate = true;
  }
  drawAtlas();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawAtlas);

  const GN = mobile ? 34 : 72;
  const glyphGeo = new PlaneGeometry(1, 1);
  const cells = new Float32Array(GN), tints = new Float32Array(GN);
  for (let i = 0; i < GN; i++) { cells[i] = Math.floor(r() * GLYPHS.length); tints[i] = r(); }
  glyphGeo.setAttribute('aCell', new InstancedBufferAttribute(cells, 1));
  glyphGeo.setAttribute('aTint', new InstancedBufferAttribute(tints, 1));
  const glyphMat = (op) => new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { tAtlas: { value: atlas }, uOpacity: { value: op } },
    vertexShader: `attribute float aCell; attribute float aTint; varying vec2 vUv; varying float vT; varying float vA;
      void main(){ vec2 c = vec2(mod(aCell, 8.), floor(aCell / 8.));
        vUv = vec2((uv.x + c.x) / 8., (uv.y + (3. - c.y)) / 4.);
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.);
        float dz = -mv.z; vA = smoothstep(110., 12., dz) * smoothstep(3., 8., dz); vT = aTint;
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D tAtlas; uniform float uOpacity; varying vec2 vUv; varying float vT; varying float vA;
      void main(){ float a = texture2D(tAtlas, vUv).a * vA * uOpacity; if (a < .01) discard;
        vec3 col = vT < .62 ? vec3(1., .78, .2) : vT < .86 ? vec3(.92, .32, .5) : vec3(.96, .93, .94);
        gl_FragColor = vec4(col * 1.45, a);
        #include <colorspace_fragment>
      }`
  });
  const glyphs = new InstancedMesh(glyphGeo, glyphMat(1), GN);
  glyphs.frustumCulled = false; glyphs.renderOrder = 1; scene.add(glyphs);
  const glyphMirror = new InstancedMesh(glyphGeo, glyphMat(0.32), GN);
  glyphMirror.instanceMatrix = glyphs.instanceMatrix; glyphMirror.frustumCulled = false; glyphMirror.renderOrder = 1;
  const glyphMirrorGroup = new Group(); glyphMirrorGroup.scale.y = -1; glyphMirrorGroup.add(glyphMirror); scene.add(glyphMirrorGroup);

  const G = Array.from({ length: GN }, () => ({}));
  const gm = new Matrix4(), gq = new Quaternion(), ge = new Euler(), gp = new Vector3(), gs = new Vector3(), proj = new Vector3();
  const impacts = water.material.uniforms.uImp.value; let impK = 0;
  function spawn(o, first, camZ) {
    o.x = (r() - 0.5) * 26; o.z = camZ - 6 - r() * 75;
    o.y = first ? 1 + r() * 20 : 15 + r() * 9;
    o.vy = 1.1 + r() * 1.4; o.sa = 0.6 + r() * 1.6; o.sf = 0.5 + r() * 0.9; o.ph = r() * 6.28;
    o.rx = 0.4 + r() * 0.8; o.ry = 0.3 + r() * 0.9; o.rz = 0.3 + r() * 0.7; o.s = 1.0 + r() * 1.1;
  }
  G.forEach(o => spawn(o, true, 20));
  function land(o, t) {
    const x = o.x + Math.sin(t * o.sf + o.ph) * o.sa;
    impacts[impK].set(x, o.z, t); impK = (impK + 1) % impacts.length;
    proj.set(x, 0, o.z).project(camera);
    const dist = Math.hypot(x - camera.position.x, o.z - camera.position.z);
    if (proj.z < 1 && Math.abs(proj.x) < 1 && Math.abs(proj.y) < 1 && dist < 40) addDrop((proj.x + 1) / 2, (proj.y + 1) / 2, 0.22 + Math.random() * 0.2);
  }
  function updateGlyphs(t, dt) {
    const cz = camera.position.z;
    for (let i = 0; i < GN; i++) {
      const o = G[i];
      // leaf fall: sinks faster on the downswing, floats at the turn
      o.y -= o.vy * (0.65 + 0.35 * Math.cos(t * o.sf * 2 + o.ph)) * dt;
      if (o.y <= 0.02) { land(o, t); spawn(o, false, cz); }
      else if (o.z > cz + 4 || o.z < cz - 95) spawn(o, false, cz);
      gp.set(o.x + Math.sin(t * o.sf + o.ph) * o.sa, o.y, o.z);
      ge.set(Math.sin(t * o.rx + o.ph) * 0.45, Math.sin(t * o.ry * 0.6 + o.ph) * 0.9, Math.sin(t * o.rz + o.ph) * 0.5);
      gq.setFromEuler(ge); gs.set(o.s, o.s, o.s);
      glyphs.setMatrixAt(i, gm.compose(gp, gq, gs));
    }
    glyphs.instanceMatrix.needsUpdate = true;
  }

  /* ---------------- post: ripple sim + bloom + grade ---------------- */
  const fsCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1), fsScene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2)); fsScene.add(quad);
  const rtOpts = { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false };
  let rtScene, rtBright, rtBlurA, rtBlurB, sim = [];
  const simW = mobile ? 160 : 288;
  const drops = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  let dropN = 0;

  const simMat = new ShaderMaterial({
    uniforms: { tCur: { value: null }, tPrev: { value: null }, uTexel: { value: new Vector2() }, uAspect: { value: 1 },
      uDrops: { value: drops }, uRad: { value: mobile ? 0.03 : 0.018 } },
    vertexShader: FS_VERT,
    fragmentShader: `uniform sampler2D tCur; uniform sampler2D tPrev; uniform vec2 uTexel; uniform float uAspect; uniform vec3 uDrops[4]; uniform float uRad; varying vec2 vUv;
      void main(){
        float c = (texture2D(tCur, vUv + vec2(uTexel.x,0.)).r + texture2D(tCur, vUv - vec2(uTexel.x,0.)).r
                 + texture2D(tCur, vUv + vec2(0.,uTexel.y)).r + texture2D(tCur, vUv - vec2(0.,uTexel.y)).r) * .5
                 - texture2D(tPrev, vUv).r;
        c *= .975;
        for (int i = 0; i < 4; i++) {
          vec2 d = (vUv - uDrops[i].xy) * vec2(uAspect, 1.);
          c += uDrops[i].z * smoothstep(uRad, 0., length(d));
        }
        gl_FragColor = vec4(clamp(c, -2., 2.), 0., 0., 1.);
      }`
  });
  const brightMat = new ShaderMaterial({
    uniforms: { tIn: { value: null } }, vertexShader: FS_VERT,
    fragmentShader: `uniform sampler2D tIn; varying vec2 vUv; void main(){ vec3 c = texture2D(tIn, vUv).rgb; float l = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(c * smoothstep(.62, 1.25, l), 1.); }`
  });
  const blurMat = new ShaderMaterial({
    uniforms: { tIn: { value: null }, uDir: { value: new Vector2() } }, vertexShader: FS_VERT,
    fragmentShader: `uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv;
      void main(){ vec3 s = texture2D(tIn, vUv).rgb * .227;
        s += (texture2D(tIn, vUv + uDir*1.385).rgb + texture2D(tIn, vUv - uDir*1.385).rgb) * .316;
        s += (texture2D(tIn, vUv + uDir*3.231).rgb + texture2D(tIn, vUv - uDir*3.231).rgb) * .07;
        gl_FragColor = vec4(s, 1.); }`
  });
  const compMat = new ShaderMaterial({
    uniforms: { tScene: { value: null }, tBloom: { value: null }, tRipple: { value: null }, uRT: { value: new Vector2() },
      uTime: { value: 0 }, uAspect: { value: 1 }, uRes: { value: new Vector2() }, uRippleOn: { value: 1 } },
    vertexShader: FS_VERT,
    fragmentShader: `uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tRipple; uniform vec2 uRT; uniform float uTime; uniform float uAspect; uniform vec2 uRes; uniform float uRippleOn; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 uv = vUv; float spec = 0.;
        if (uRippleOn > .5) {
          float hL = texture2D(tRipple, uv - vec2(uRT.x, 0.)).r, hR = texture2D(tRipple, uv + vec2(uRT.x, 0.)).r;
          float hD = texture2D(tRipple, uv - vec2(0., uRT.y)).r, hU = texture2D(tRipple, uv + vec2(0., uRT.y)).r;
          vec2 g = vec2(hR - hL, hU - hD);
          uv += g * .03;
          vec3 n = normalize(vec3(-g * 6., 1.));
          spec = pow(max(dot(n, normalize(vec3(-.35, .45, 1.))), 0.), 60.) * min(length(g) * 9., 1.);
        }
        vec2 cc = (uv - .5); float ca = .0008 + dot(cc, cc) * .004;
        vec3 col = vec3(texture2D(tScene, uv + cc*ca*4.).r, texture2D(tScene, uv).g, texture2D(tScene, uv - cc*ca*4.).b);
        col += texture2D(tBloom, uv).rgb * .6;
        col += vec3(1., .82, .45) * spec * .35;
        float v = length(cc * vec2(uAspect, 1.));
        col *= mix(1., smoothstep(1.1, .25, v), .75);
        col += (hash(vUv * uRes + fract(uTime * 7.) * 100.) - .5) * .02;
        gl_FragColor = vec4(max(col, 0.), 1.);
        #include <colorspace_fragment>
      }`
  });

  function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); }

  function buildTargets(w, h) {
    [rtScene, rtBright, rtBlurA, rtBlurB, ...sim].forEach(t => t && t.dispose());
    const pw = Math.floor(w * dpr), ph = Math.floor(h * dpr);
    rtScene = new WebGLRenderTarget(pw, ph, { ...rtOpts, depthBuffer: true });
    const bw = Math.max(64, pw >> 2), bh = Math.max(64, ph >> 2);
    rtBright = new WebGLRenderTarget(bw, bh, rtOpts); rtBlurA = new WebGLRenderTarget(bw, bh, rtOpts); rtBlurB = new WebGLRenderTarget(bw, bh, rtOpts);
    const sh = Math.max(64, Math.round(simW * h / w));
    sim = [0, 1, 2].map(() => new WebGLRenderTarget(simW, sh, rtOpts));
    sim.forEach(t => { renderer.setRenderTarget(t); renderer.clear(); });
    renderer.setRenderTarget(null);
    simMat.uniforms.uTexel.value.set(1 / simW, 1 / sh);
    simMat.uniforms.uAspect.value = w / h;
    compMat.uniforms.uRT.value.set(1 / simW, 1 / sh);
    compMat.uniforms.uAspect.value = w / h;
    compMat.uniforms.uRes.value.set(pw, ph);
  }

  function addDrop(x, y, s) { if (dropN < 4) drops[dropN++].set(x, y, s); }

  /* ---------------- camera ---------------- */
  let target = 0, current = still ? 0.12 : 0, mx = 0, my = 0, cmx = 0, cmy = 0, raf = 0, alive = true, visible = true;
  const look = new Vector3();
  function placeCamera(p) {
    const z = MathUtils.lerp(28, -190, p);
    const x = Math.sin(p * Math.PI * 2) * 2.4 + cmx * 1.6;
    const y = 3.0 + Math.sin(p * Math.PI) * 2.4 + cmy * 0.7;
    camera.position.set(x, y, z);
    look.set(x * 0.4 + cmx * 3, y + 1.3 - p * 1.4 + cmy * 1.5, z - 30);
    camera.lookAt(look);
    lamp.position.set(x, y + 2, z - 6);
    water.material.uniforms.uCam.value.copy(camera.position);
  }

  let W = 1, H = 1;
  function resize() {
    W = canvas.clientWidth || window.innerWidth; H = canvas.clientHeight || window.innerHeight;
    renderer.setSize(W, H, false); camera.aspect = W / H;
    camera.fov = W < H ? 70 : 55; camera.updateProjectionMatrix();
    if (usePost) buildTargets(W, H);
    if (still) frame();
  }

  const t0 = performance.now();
  let lastT = 0, lastPX = -1, lastPY = -1;
  function frame() {
    if (!alive) return;
    const t = (performance.now() - t0) / 1000;
    if (!still) {
      current += (target - current) * 0.075;
      cmx += (mx - cmx) * 0.05; cmy += (my - cmy) * 0.05;
      dust.material.uniforms.uTime.value = t;
      water.material.uniforms.uTime.value = t;
      screens.children.forEach((s, i) => { s.material.opacity = 0.75 + Math.sin(t * 1.3 + i) * 0.15; });
      beacons.forEach(b => { b.position.y = b.userData.y + Math.sin(t * 0.9 + b.userData.p) * 0.4; });
    }
    placeCamera(current);
    updateGlyphs(t, still ? 0 : Math.min(0.05, t - lastT)); lastT = t;
    // keep the mirrored world in sync with any animation above
    mirror.children.forEach((c, i) => { if (c.isSprite) c.position.y = world.children[i].position.y; });

    if (usePost) {
      renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
      brightMat.uniforms.tIn.value = rtScene.texture; pass(brightMat, rtBright);
      blurMat.uniforms.tIn.value = rtBright.texture; blurMat.uniforms.uDir.value.set(1 / rtBright.width, 0); pass(blurMat, rtBlurA);
      blurMat.uniforms.tIn.value = rtBlurA.texture; blurMat.uniforms.uDir.value.set(0, 1 / rtBright.height); pass(blurMat, rtBlurB);
      blurMat.uniforms.tIn.value = rtBlurB.texture; blurMat.uniforms.uDir.value.set(2 / rtBright.width, 0); pass(blurMat, rtBlurA);
      blurMat.uniforms.tIn.value = rtBlurA.texture; blurMat.uniforms.uDir.value.set(0, 2 / rtBright.height); pass(blurMat, rtBlurB);
      if (!still) {
        for (let i = dropN; i < 4; i++) drops[i].set(-9, -9, 0);
        simMat.uniforms.tCur.value = sim[1].texture; simMat.uniforms.tPrev.value = sim[0].texture;
        pass(simMat, sim[2]); sim.push(sim.shift()); dropN = 0;
      }
      compMat.uniforms.tScene.value = rtScene.texture; compMat.uniforms.tBloom.value = rtBlurB.texture;
      compMat.uniforms.tRipple.value = sim[1].texture; compMat.uniforms.uTime.value = t;
      compMat.uniforms.uRippleOn.value = still ? 0 : 1;
      pass(compMat, null);
    } else {
      renderer.setRenderTarget(null); renderer.render(scene, camera);
    }
    if (!still && visible) raf = requestAnimationFrame(frame);
  }

  function onMove(e) {
    mx = e.clientX / window.innerWidth - 0.5; my = -(e.clientY / window.innerHeight - 0.5);
    const x = e.clientX / window.innerWidth, y = 1 - e.clientY / window.innerHeight;
    if (lastPX >= 0) {
      const sp = Math.hypot(x - lastPX, y - lastPY);
      if (sp > 0.004) addDrop(x, y, Math.min(sp * 22, 0.9));
    }
    lastPX = x; lastPY = y;
  }
  function onDown(e) { addDrop(e.clientX / window.innerWidth, 1 - e.clientY / window.innerHeight, 1.6); }
  function onVis() { visible = !document.hidden; if (visible && !still) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); } }
  if (!still) {
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
  }
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('resize', resize);
  resize(); frame();

  return {
    setProgress(p) { target = Math.min(1, Math.max(0, p)); if (still) { current = 0.12 + target * 0.5; frame(); } },
    pulse(x, y, s) { if (!still) addDrop(x, y, s || 1.2); },
    destroy() {
      alive = false; cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize); window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown); document.removeEventListener('visibilitychange', onVis);
      renderer.dispose();
    }
  };
}

window.TSCWorld = { init };
