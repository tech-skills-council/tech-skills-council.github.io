/* Tech & Skills Council — "Night Build" world.
   An original scroll-driven scene: a fog-filled corridor of dark monoliths
   carrying glowing code screens, a maroon-and-gold moon, drifting dust, and
   the council's bracket mark as a gate the camera walks through.
   Exposes window.TSCWorld.init(canvas, opts) -> { setProgress(p), destroy() } */
import {
  WebGLRenderer, Scene, PerspectiveCamera, FogExp2, Color, PlaneGeometry,
  BoxGeometry, Mesh, MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial,
  InstancedMesh, Object3D, HemisphereLight, DirectionalLight, PointLight,
  CanvasTexture, Sprite, SpriteMaterial, BufferGeometry, BufferAttribute,
  Points, AdditiveBlending, Group, SRGBColorSpace, Vector3, MathUtils
} from 'three';

const GOLD = 0xffc627, MAROON = 0x8c1d40, BG = 0x07050a;

function rng(seed) {            // deterministic, so every visit sees the same world
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function codeTexture(r, accent) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(10,6,12,0.92)'; g.fillRect(0, 0, 512, 320);
  g.strokeStyle = accent; g.globalAlpha = 0.55; g.lineWidth = 3; g.strokeRect(6, 6, 500, 308);
  g.globalAlpha = 1;
  const tokens = ['const', 'build', '=', '()', '=>', 'git', 'push', 'origin', 'main', 'npm', 'run', 'dev',
    'import', 'from', 'learn', 'ship', '{', '}', 'return', 'await', 'fetch', 'deploy', 'if', 'else',
    'for', 'let', 'skills', '++', 'node', 'python3', 'commit', '-m', '"first"', 'true', 'null', 'map'];
  g.font = '500 19px "IBM Plex Mono", ui-monospace, monospace';
  for (let line = 0; line < 12; line++) {
    let x = 22 + (line % 4 === 0 ? 0 : 26 * (1 + Math.floor(r() * 2)));
    const y = 38 + line * 23;
    g.globalAlpha = 0.35; g.fillStyle = '#ffffff'; g.fillText(String(line + 1).padStart(2, '0'), 0 + 2, y);
    const n = 2 + Math.floor(r() * 4);
    for (let k = 0; k < n && x < 480; k++) {
      const t = tokens[Math.floor(r() * tokens.length)];
      const roll = r();
      g.fillStyle = roll < 0.3 ? accent : roll < 0.45 ? '#ffc627' : '#f4eef0';
      g.globalAlpha = roll < 0.45 ? 0.95 : 0.55;
      g.fillText(t, x, y); x += g.measureText(t).width + 12;
    }
  }
  g.globalAlpha = 0.07; g.fillStyle = '#ffffff';
  for (let y = 0; y < 320; y += 4) g.fillRect(0, y, 512, 1);
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; return tex;
}

function moonTexture() {
  const s = 512, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'), m = s / 2;
  let grd = g.createRadialGradient(m, m, 0, m, m, m);
  grd.addColorStop(0.0, 'rgba(255,214,110,1)');
  grd.addColorStop(0.2, 'rgba(255,198,39,0.95)');
  grd.addColorStop(0.32, 'rgba(214,92,64,0.9)');
  grd.addColorStop(0.4, 'rgba(140,29,64,0.55)');
  grd.addColorStop(0.62, 'rgba(140,29,64,0.16)');
  grd.addColorStop(1.0, 'rgba(140,29,64,0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; return tex;
}

function glowTexture() {
  const s = 128, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,198,39,0.9)'); grd.addColorStop(0.35, 'rgba(255,198,39,0.25)');
  grd.addColorStop(1, 'rgba(255,198,39,0)');
  g.fillStyle = grd; g.fillRect(0, 0, s, s);
  return new CanvasTexture(c);
}

export function init(canvas, opts = {}) {
  const mobile = !!opts.mobile, still = !!opts.reducedMotion;
  const renderer = new WebGLRenderer({ canvas, antialias: !mobile, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.75));
  renderer.setClearColor(BG, 1);
  renderer.outputColorSpace = SRGBColorSpace;

  const scene = new Scene();
  scene.fog = new FogExp2(0x0b0710, mobile ? 0.02 : 0.017);
  const camera = new PerspectiveCamera(55, 1, 0.1, 600);

  scene.add(new HemisphereLight(0x2a1830, 0x050307, 0.9));
  const moonLight = new DirectionalLight(0xff8a5c, 1.1); moonLight.position.set(0, 30, -200); scene.add(moonLight);
  const lamp = new PointLight(GOLD, 30, 40, 1.6); scene.add(lamp);

  /* ground: a gold grid that fades into the fog */
  const ground = new Mesh(new PlaneGeometry(600, 600), new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uCam: { value: new Vector3() } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uCam; varying vec3 vW;
      float line(float v, float w){ float d = abs(fract(v-.5)-.5)/fwidth(v); return 1.-min(d/w,1.); }
      void main(){
        vec2 p = vW.xz/4.;
        float g = max(line(p.x,1.), line(p.y,1.));
        float major = max(line(vW.x/20.,1.4), line(vW.z/20.,1.4));
        float d = distance(vW.xz, uCam.xz);
        float fade = exp(-d*0.022);
        vec3 col = mix(vec3(.55,.11,.25), vec3(1.,.78,.15), major);
        float a = (g*.22 + major*.35) * fade;
        gl_FragColor = vec4(col, a);
      }`
  }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = 0; scene.add(ground);

  /* monoliths and their screens */
  const r = rng(2026);
  const count = mobile ? 26 : 44;
  const boxGeo = new BoxGeometry(1, 1, 1);
  const boxMat = new MeshStandardMaterial({ color: 0x130c16, roughness: 0.85, metalness: 0.25 });
  const blocks = new InstancedMesh(boxGeo, boxMat, count);
  const tmp = new Object3D();
  const texes = [codeTexture(r, '#e0457b'), codeTexture(r, '#ffc627'), codeTexture(r, '#e0457b'), codeTexture(r, '#9a7bff')];
  const screenMats = texes.map(t => new MeshBasicMaterial({ map: t, transparent: true, opacity: 0.9, depthWrite: false }));
  const screenGeo = new PlaneGeometry(1, 1);
  const screens = new Group(); scene.add(screens);
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = 24 - i * (245 / count) - r() * 3;
    const x = side * (7 + r() * 9);
    const h = 6 + r() * 20, w = 2.5 + r() * 3.5, d = 1.5 + r() * 2.5;
    tmp.position.set(x, h / 2, z); tmp.scale.set(w, h, d);
    tmp.rotation.set(0, (r() - 0.5) * 0.35, 0); tmp.updateMatrix();
    blocks.setMatrixAt(i, tmp.matrix);
    if (r() < 0.78) {
      const s = new Mesh(screenGeo, screenMats[i % screenMats.length]);
      const sw = Math.min(w * 1.6, 6.5), sh = sw * 0.625;
      s.scale.set(sw, sh, 1);
      s.position.set(x - side * (w / 2 + 0.6), 2.6 + r() * Math.max(1, h - 6), z + (r() - 0.5));
      s.rotation.y = side * (Math.PI / 2 - 0.55);
      screens.add(s);
    }
  }
  scene.add(blocks);

  /* the gate: the council's bracket mark, built at walking scale */
  const gate = new Group();
  const gold = new MeshBasicMaterial({ color: GOLD });

  const bar = (w, h, x, y, m) => { const b = new Mesh(boxGeo, m); b.scale.set(w, h, 0.6); b.position.set(x, y, 0); gate.add(b); };
  for (const sx of [-1, 1]) {
    bar(0.9, 16, sx * 9, 8, gold);            // upright
    bar(3.2, 0.9, sx * 7.85, 15.55, gold);    // top arm
    bar(3.2, 0.9, sx * 7.85, 0.45, gold);     // foot arm
  }

  gate.position.set(0, 0, -112); scene.add(gate);
  const glowTex = glowTexture();
  for (const sx of [-1, 1]) {
    const gl = new Sprite(new SpriteMaterial({ map: glowTex, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
    gl.scale.set(14, 26, 1); gl.position.set(sx * 9, 8, -112.5); scene.add(gl);
  }

  /* moon */
  const moon = new Sprite(new SpriteMaterial({ map: moonTexture(), fog: false, transparent: true, depthWrite: false }));
  moon.scale.set(150, 150, 1); moon.position.set(6, 34, -330); scene.add(moon);

  /* dust */
  const n = mobile ? 700 : 1800, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (r() - 0.5) * 60; pos[i * 3 + 1] = r() * 30; pos[i * 3 + 2] = 30 - r() * 260; seed[i] = r();
  }
  const dg = new BufferGeometry();
  dg.setAttribute('position', new BufferAttribute(pos, 3)); dg.setAttribute('aSeed', new BufferAttribute(seed, 1));
  const dust = new Points(dg, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: renderer.getPixelRatio() } },
    vertexShader: `uniform float uTime; uniform float uPx; attribute float aSeed; varying float vA;
      void main(){ vec3 p = position;
        p.y = mod(p.y + uTime*(0.25+aSeed*0.6), 30.);
        p.x += sin(uTime*0.3 + aSeed*20.)*0.6;
        vec4 mv = modelViewMatrix*vec4(p,1.);
        gl_PointSize = (1.4 + aSeed*2.6) * uPx * (38. / -mv.z);
        vA = smoothstep(150., 10., -mv.z) * (0.35 + aSeed*0.65);
        gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-.5); if(d>.5) discard;
      gl_FragColor = vec4(1., .8, .3, vA * (1.-d*2.)); }`
  }));
  scene.add(dust);

  /* camera path */
  let target = 0, current = still ? 0.12 : 0, mx = 0, my = 0, cmx = 0, cmy = 0, raf = 0, alive = true, visible = true;
  const look = new Vector3();
  function placeCamera(p) {
    const z = MathUtils.lerp(28, -190, p);
    const x = Math.sin(p * Math.PI * 2) * 2.4 + cmx * 1.6;
    const y = 3.2 + Math.sin(p * Math.PI) * 2.6 + cmy * 0.8;
    camera.position.set(x, y, z);
    look.set(x * 0.4 + cmx * 3, y + 1.2 - p * 1.5 + cmy * 1.5, z - 30);
    camera.lookAt(look);
    lamp.position.set(x, y + 2, z - 6);
    ground.material.uniforms.uCam.value.copy(camera.position);
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = w < h ? 68 : 55; camera.updateProjectionMatrix();
    if (still) frame(0);
  }

  const t0 = performance.now();
  function frame() {
    if (!alive) return;
    const t = (performance.now() - t0) / 1000;
    if (!still) {
      current += (target - current) * 0.075;
      cmx += (mx - cmx) * 0.05; cmy += (my - cmy) * 0.05;
      dust.material.uniforms.uTime.value = t;
      screens.children.forEach((s, i) => { s.material.opacity = 0.75 + Math.sin(t * 1.3 + i) * 0.15; });
    }
    placeCamera(current);
    renderer.render(scene, camera);
    if (!still && visible) raf = requestAnimationFrame(frame);
  }

  function onMove(e) { mx = (e.clientX / window.innerWidth - 0.5); my = -(e.clientY / window.innerHeight - 0.5); }
  function onVis() { visible = !document.hidden; if (visible && !still) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); } }
  if (!still && !mobile) window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('resize', resize);
  resize(); frame();

  return {
    setProgress(p) { target = Math.min(1, Math.max(0, p)); if (still) { current = 0.12 + target * 0.5; frame(); } },
    destroy() { alive = false; cancelAnimationFrame(raf); window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove); document.removeEventListener('visibilitychange', onVis); renderer.dispose(); }
  };
}

window.TSCWorld = { init };
