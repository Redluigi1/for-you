import * as THREE from 'three';

/* ---------- tiny noise helpers (CPU side) ---------- */
const fract = (x) => x - Math.floor(x);
const h3 = (x, y, z) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123);
export function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  return L(
    L(L(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), L(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u), v),
    L(L(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), L(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u), v),
    w
  );
}
export function fbm(x, y, z) {
  let s = 0, a = 0.5;
  for (let i = 0; i < 4; i++) { s += a * vnoise(x, y, z); x *= 2.02; y *= 2.02; z *= 2.02; a *= 0.5; }
  return s;
}

export const ISLAND_R = 4.4;
export function islandHeight(x, z) {
  const d = Math.hypot(x, z) / ISLAND_R;
  const base = 1.05 * Math.exp(-d * d * 2.4) - 0.3;
  const n = (fbm(x * 0.55 + 10, 0.0, z * 0.55 - 3) - 0.5) * 0.55;
  return base + n * Math.max(0, 1 - d * 0.6);
}

/* ---------- shared GLSL ---------- */
const NOISE_GLSL = /* glsl */ `
float hash3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise3(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash3(i+vec3(0,0,0)),hash3(i+vec3(1,0,0)),f.x),
                 mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),
                 mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm3(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*noise3(p); p*=2.03; a*=0.5; } return s; }
`;

export const COLORS = {
  nightZen: new THREE.Color('#03050b'),
  nightHor: new THREE.Color('#121a2c'),
  dawnZen: new THREE.Color('#0f1630'),
  dawnHor: new THREE.Color('#d9826b'),
  sun: new THREE.Color('#ffc996'),
  moon: new THREE.Color('#f3e8cf'),
  deep: new THREE.Color('#020308'),
  glow: new THREE.Color('#ffae5c'),
  rain: new THREE.Color('#9fb3d9'),
  firefly: new THREE.Color('#ffd27a'),
};

export function createWorld(scene, { mobile }) {
  const env = { rain: 1, cloud: 1, dawn: 0, fire: 0, glow: 0, bloomFlowers: 0 };
  const moonDir = new THREE.Vector3(0.34, 0.17, -1).normalize();
  const sunDir = new THREE.Vector3(-0.95, 0.05, -1).normalize();
  const tmpHor = new THREE.Color();

  /* ----- sky ----- */
  const skyU = {
    uTime: { value: 0 }, uCloud: { value: 1 }, uDawn: { value: 0 },
    uMoonDir: { value: moonDir }, uSunDir: { value: sunDir },
    uNightZen: { value: COLORS.nightZen }, uNightHor: { value: COLORS.nightHor },
    uDawnZen: { value: COLORS.dawnZen }, uDawnHor: { value: COLORS.dawnHor },
    uSunCol: { value: COLORS.sun }, uMoonCol: { value: COLORS.moon },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 48, 24),
    new THREE.ShaderMaterial({
      uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uCloud, uDawn;
        uniform vec3 uMoonDir, uSunDir, uNightZen, uNightHor, uDawnZen, uDawnHor, uSunCol, uMoonCol;
        varying vec3 vDir;
        ${NOISE_GLSL}
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 zen = mix(uNightZen, uDawnZen, uDawn);
          vec3 hor = mix(uNightHor, uDawnHor, uDawn);
          // dawn colour only hugs the horizon on the sun side
          float sunSide = 0.55 + 0.45*dot(normalize(vec2(d.x, d.z)+1e-4), normalize(uSunDir.xz));
          hor = mix(uNightHor, hor, mix(1.0, sunSide, uDawn));
          vec3 col = mix(zen, hor, pow(1.0 - h, mix(3.2, 5.0, uDawn)));
          if(d.y < 0.0) col = hor;

          float sd = max(dot(d, uSunDir), 0.0);
          col += uSunCol * (pow(sd, 10.0)*0.16 + pow(sd, 200.0)*0.9) * uDawn;

          // stars
          vec3 g = d * 160.0; vec3 id = floor(g); vec3 f = fract(g) - 0.5;
          float rnd = hash3(id);
          vec3 off = vec3(hash3(id+1.7), hash3(id+3.1), hash3(id+5.3)) - 0.5;
          float sdist = length(f - off*0.6);
          float tw = 0.55 + 0.45*sin(uTime*(1.0+rnd*3.0) + rnd*60.0);
          float star = step(0.93, rnd) * smoothstep(0.14, 0.0, sdist) * tw * smoothstep(0.0, 0.25, d.y);
          star *= (1.0 - uDawn*0.85);

          // moon
          float md = max(dot(d, uMoonDir), 0.0);
          float disc = smoothstep(0.99955, 0.99975, md);
          float halo = pow(md, 500.0)*0.35 + pow(md, 60.0)*0.05;
          vec3 moon = uMoonCol * (disc*2.2 + halo) * (1.0 - uDawn*0.6) * (1.0 - smoothstep(0.3, 0.85, uCloud)*0.93);

          // clouds
          vec2 cuv = d.xz / (d.y + 0.18);
          float n = fbm3(vec3(cuv*0.9 + vec2(uTime*0.012, uTime*0.004), uTime*0.015));
          float cov = smoothstep(0.62 - uCloud*0.42, 0.78, n) * smoothstep(-0.02, 0.22, d.y);
          cov *= mix(0.18, 1.0, uCloud);
          vec3 cloudCol = mix(vec3(0.012,0.014,0.022), hor*0.7, 0.35 + 0.4*uDawn);
          cloudCol += uSunCol * pow(sd, 4.0) * 0.4 * uDawn;

          col += star * vec3(0.95, 0.92, 1.0) * (1.0 - cov);
          col += moon * (1.0 - cov*0.92);
          col = mix(col, cloudCol, cov*0.92);
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  sky.frustumCulled = false;
  scene.add(sky);

  scene.fog = new THREE.FogExp2(COLORS.nightHor.clone(), 0.028);

  /* ----- lights ----- */
  const hemi = new THREE.HemisphereLight('#3a4a74', '#07080c', 0.55);
  scene.add(hemi);
  const moonLight = new THREE.DirectionalLight('#b9c6ff', 1.1);
  moonLight.position.copy(moonDir).multiplyScalar(30);
  scene.add(moonLight);
  const sunLight = new THREE.DirectionalLight('#ffb98a', 0);
  sunLight.position.copy(sunDir).multiplyScalar(30);
  scene.add(sunLight);
  const treeLight = new THREE.PointLight(COLORS.glow, 0, 14, 1.6);
  treeLight.position.set(0, 3.6, 0.3);
  scene.add(treeLight);

  /* ----- water ----- */
  const waterU = {
    uTime: { value: 0 }, uDawn: { value: 0 }, uCloud: { value: 1 }, uRain: { value: 1 }, uGlow: { value: 0 },
    uDeep: { value: COLORS.deep }, uSky: { value: new THREE.Color() }, uMoonCol: { value: COLORS.moon },
    uMoonDir: { value: moonDir }, uSunDir: { value: sunDir }, uSunCol: { value: COLORS.sun },
    uFog: { value: scene.fog.color }, uFogDensity: { value: 0.028 }, uGlowCol: { value: COLORS.glow },
    uIslandR: { value: ISLAND_R },
  };
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600, 1, 1),
    new THREE.ShaderMaterial({
      uniforms: waterU,
      vertexShader: /* glsl */ `
        varying vec3 vW;
        void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uDawn, uCloud, uRain, uGlow, uFogDensity, uIslandR;
        uniform vec3 uDeep, uSky, uMoonCol, uMoonDir, uSunDir, uSunCol, uFog, uGlowCol;
        varying vec3 vW;
        ${NOISE_GLSL}
        vec2 wave(vec2 p, vec2 dir, float fr, float amp, float sp){
          float ph = dot(p, dir)*fr + uTime*sp; return dir * cos(ph) * fr * amp;
        }
        void main(){
          vec2 p = vW.xz;
          vec2 g = vec2(0.0);
          g += wave(p, normalize(vec2(1.0, 0.3)), 0.8, 0.05, 0.9);
          g += wave(p, normalize(vec2(-0.4, 1.0)), 1.6, 0.025, 1.5);
          g += wave(p, normalize(vec2(0.7, -0.8)), 3.1, 0.012, 2.1);
          g += wave(p, normalize(vec2(-1.0, -0.2)), 5.7, 0.006, 2.9);
          // rain roughens the surface
          float rn = noise3(vec3(p*7.0, uTime*6.0)) - 0.5;
          float rn2 = noise3(vec3(p*7.0 + 31.0, uTime*6.0)) - 0.5;
          g += vec2(rn, rn2) * 0.35 * uRain;
          vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 v = normalize(cameraPosition - vW);
          float fres = 0.03 + 0.97*pow(1.0 - max(dot(n, v), 0.0), 5.0);
          vec3 r = reflect(-v, n);
          vec3 col = mix(uDeep, uSky, fres);
          float mo = max(dot(r, uMoonDir), 0.0);
          col += uMoonCol * (pow(mo, 700.0)*1.1 + pow(mo, 90.0)*0.03) * (1.0 - uDawn*0.7) * (1.0 - uCloud*0.96);
          float so = max(dot(r, uSunDir), 0.0);
          col += uSunCol * (pow(so, 90.0)*2.0 + pow(so, 12.0)*0.15) * uDawn;
          float dl = length(p);
          col += uGlowCol * uGlow * 0.5 * exp(-max(dl - uIslandR*0.55, 0.0)*0.55) * (0.25 + fres);
          col += vec3(0.01, 0.03, 0.035) * smoothstep(uIslandR*1.05, uIslandR*0.6, dl);
          float dist = length(cameraPosition - vW);
          float f = 1.0 - exp(-pow(dist*uFogDensity, 2.0));
          col = mix(col, uFog, clamp(f, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  water.rotation.x = -Math.PI / 2;
  scene.add(water);

  /* ----- island ----- */
  const seg = mobile ? 90 : 130;
  const iGeo = new THREE.PlaneGeometry(ISLAND_R * 2.3, ISLAND_R * 2.3, seg, seg);
  iGeo.rotateX(-Math.PI / 2);
  const pos = iGeo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color('#1c3829'), cGrass2 = new THREE.Color('#2a4a2f'), cSand = new THREE.Color('#4b4436'), cRock = new THREE.Color('#25252a');
  const tc = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = islandHeight(x, z);
    pos.setY(i, y);
    const nn = fbm(x * 1.7, 4.0, z * 1.7);
    if (y > 0.16) tc.copy(cGrass).lerp(cGrass2, nn);
    else if (y > 0.02) tc.copy(cSand).lerp(cGrass, (y - 0.02) / 0.14);
    else tc.copy(cRock).lerp(cSand, Math.max(0, (y + 0.15) / 0.17));
    cols.set([tc.r, tc.g, tc.b], i * 3);
  }
  iGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  iGeo.computeVertexNormals();
  const island = new THREE.Mesh(iGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  scene.add(island);

  /* ----- grass (instanced, swaying) ----- */
  const grassU = { uTime: { value: 0 } };
  const bladeGeo = new THREE.ConeGeometry(0.018, 0.26, 3, 1);
  bladeGeo.translate(0, 0.13, 0);
  const grassMat = new THREE.MeshStandardMaterial({ color: '#2d5236', roughness: 0.9 });
  grassMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = grassU.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vec4 ip = instanceMatrix * vec4(0.,0.,0.,1.);
       float sw = sin(uTime*1.8 + ip.x*2.1 + ip.z*1.3) * 0.5 + sin(uTime*3.1 + ip.z*4.0)*0.2;
       transformed.x += sw * position.y * 0.35;
       transformed.z += sw * position.y * 0.18;`
    );
  };
  const GN = mobile ? 900 : 1700;
  const grass = new THREE.InstancedMesh(bladeGeo, grassMat, GN);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
  let gi = 0, guard = 0;
  while (gi < GN && guard++ < GN * 20) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * ISLAND_R * 0.68;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const y = islandHeight(x, z);
    if (y < 0.14 || Math.hypot(x, z) < 0.35) continue;
    e.set((Math.random() - 0.5) * 0.5, Math.random() * Math.PI, (Math.random() - 0.5) * 0.5);
    q.setFromEuler(e);
    const s = 0.6 + Math.random() * 0.9;
    sc.set(s, s * (0.7 + Math.random() * 0.8), s);
    m4.compose(pv.set(x, y - 0.02, z), q, sc);
    grass.setMatrixAt(gi++, m4);
  }
  grass.count = gi;
  grass.frustumCulled = false;
  scene.add(grass);

  /* ----- little flowers that only open at dawn ----- */
  const FN = mobile ? 70 : 130;
  const flowerGeo = new THREE.IcosahedronGeometry(0.045, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ color: '#ffd6e0', emissive: '#ff8fa8', emissiveIntensity: 0.9, roughness: 0.6 });
  const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, FN);
  const flowerBase = [];
  for (let i = 0; i < FN; i++) {
    let x, z, y, g = 0;
    do { const a = Math.random() * Math.PI * 2, r = 0.5 + Math.sqrt(Math.random()) * ISLAND_R * 0.6; x = Math.cos(a) * r; z = Math.sin(a) * r; y = islandHeight(x, z); } while (y < 0.18 && g++ < 30);
    flowerBase.push({ p: new THREE.Vector3(x, y + 0.2 + Math.random() * 0.08, z), d: Math.random() });
  }
  flowers.frustumCulled = false;
  scene.add(flowers);

  /* ----- rocks ----- */
  const rockMat = new THREE.MeshStandardMaterial({ color: '#2c2c33', roughness: 1, flatShading: true });
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * Math.PI * 2, r = ISLAND_R * (0.62 + Math.random() * 0.2);
    const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 + Math.random() * 0.28, 0), rockMat);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    rk.position.set(x, Math.max(islandHeight(x, z), -0.05), z);
    rk.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    rk.scale.y = 0.6;
    scene.add(rk);
  }

  /* ----- rain ----- */
  const RN = mobile ? 1600 : 3200;
  const rPos = new Float32Array(RN * 2 * 3), rEnd = new Float32Array(RN * 2), rRnd = new Float32Array(RN * 2);
  for (let i = 0; i < RN; i++) {
    const x = (Math.random() - 0.5) * 34, y = Math.random() * 16, z = (Math.random() - 0.5) * 34 + 2, rr = Math.random();
    for (let k = 0; k < 2; k++) { rPos.set([x, y, z], (i * 2 + k) * 3); rEnd[i * 2 + k] = k; rRnd[i * 2 + k] = rr; }
  }
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
  rGeo.setAttribute('aEnd', new THREE.BufferAttribute(rEnd, 1));
  rGeo.setAttribute('aRnd', new THREE.BufferAttribute(rRnd, 1));
  const rainU = { uTime: { value: 0 }, uRain: { value: 1 }, uCol: { value: COLORS.rain } };
  const rain = new THREE.LineSegments(rGeo, new THREE.ShaderMaterial({
    uniforms: rainU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime; attribute float aEnd; attribute float aRnd; varying float vA;
      void main(){
        vec3 p = position;
        float sp = 11.0 + aRnd*5.0;
        p.y = mod(p.y - uTime*sp, 16.0) - 0.6;
        p.x += p.y * 0.07;
        p += aEnd * vec3(0.025, -0.32 - aRnd*0.2, 0.0);
        vA = 1.0 - aEnd*0.9;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uRain; uniform vec3 uCol; varying float vA;
      void main(){ gl_FragColor = vec4(uCol, vA * uRain * 0.16); }`,
  }));
  rain.frustumCulled = false;
  scene.add(rain);

  /* ----- fireflies ----- */
  const FFN = mobile ? 60 : 110;
  const ffPos = new Float32Array(FFN * 3), ffRnd = new Float32Array(FFN);
  for (let i = 0; i < FFN; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.8 + Math.random() * 4.2;
    ffPos.set([Math.cos(a) * r, 0.6 + Math.random() * 5.5, Math.sin(a) * r], i * 3);
    ffRnd[i] = Math.random();
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  ffGeo.setAttribute('aRnd', new THREE.BufferAttribute(ffRnd, 1));
  const ffU = { uTime: { value: 0 }, uFire: { value: 0 }, uPx: { value: 600 }, uCol: { value: COLORS.firefly } };
  const fireflies = new THREE.Points(ffGeo, new THREE.ShaderMaterial({
    uniforms: ffU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime, uFire, uPx; attribute float aRnd; varying float vA;
      void main(){
        vec3 p = position;
        p.x += sin(uTime*0.35 + aRnd*30.0)*0.6;
        p.y += sin(uTime*0.5 + aRnd*20.0)*0.35;
        p.z += cos(uTime*0.3 + aRnd*10.0)*0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(0.09 * uPx / -mv.z, 1.0, 40.0);
        vA = uFire * pow(0.5 + 0.5*sin(uTime*(1.5 + aRnd*2.0) + aRnd*40.0), 2.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCol; varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(uCol*1.6, a*a*vA); }`,
  }));
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  /* ----- the bottle ----- */
  const bottle = new THREE.Group();
  const prof = [[0, 0], [0.15, 0], [0.175, 0.03], [0.178, 0.4], [0.15, 0.5], [0.075, 0.58], [0.062, 0.72], [0.072, 0.745], [0.0, 0.745]].map(([x, y]) => new THREE.Vector2(x, y));
  const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), new THREE.MeshPhysicalMaterial({
    color: '#cfeee6', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false,
    emissive: '#3f7a72', emissiveIntensity: 0.35, clearcoat: 1,
  }));
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.34, 16), new THREE.MeshStandardMaterial({ color: '#f3e3c3', emissive: '#ffb565', emissiveIntensity: 1.6 }));
  paper.position.y = 0.22;
  const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.083, 0.008, 6, 24), new THREE.MeshStandardMaterial({ color: '#a8323a', emissive: '#5a0f16', emissiveIntensity: 0.6 }));
  ribbon.rotation.x = Math.PI / 2; ribbon.position.y = 0.22;
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.08, 12), new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 1 }));
  cork.position.y = 0.76;
  const inner = new THREE.Group();
  inner.add(glass, paper, ribbon, cork);
  inner.rotation.z = Math.PI / 2 - 0.25;
  inner.position.y = 0.0;
  inner.scale.setScalar(1.5);
  bottle.add(inner);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.6, 48), new THREE.MeshBasicMaterial({ color: '#ffd9a8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
  bottle.add(ring);
  const bottleLight = new THREE.PointLight('#ffb565', 0, 3, 2);
  bottleLight.position.y = 0.25;
  bottle.add(bottleLight);
  bottle.visible = false;
  bottle.userData = { from: new THREE.Vector3(9, 0, 12), to: new THREE.Vector3(3.6, 0, 3.9), drift: 0, beacon: 0 };
  scene.add(bottle);

  /* ----- per-frame ----- */
  function resize(px) { ffU.uPx.value = px; }

  function update(t, dt) {
    skyU.uTime.value = t; skyU.uCloud.value = env.cloud; skyU.uDawn.value = env.dawn;
    waterU.uTime.value = t; waterU.uDawn.value = env.dawn; waterU.uCloud.value = env.cloud; waterU.uRain.value = env.rain; waterU.uGlow.value = env.glow;
    rainU.uTime.value = t; rainU.uRain.value = env.rain;
    rain.visible = env.rain > 0.01;
    grassU.uTime.value = t;
    ffU.uTime.value = t; ffU.uFire.value = env.fire;

    tmpHor.copy(COLORS.nightHor).lerp(COLORS.dawnHor, env.dawn * 0.32);
    scene.fog.color.copy(tmpHor);
    scene.fog.density = 0.028 - env.dawn * 0.01;
    waterU.uFogDensity.value = scene.fog.density;
    waterU.uSky.value.copy(COLORS.nightHor).lerp(COLORS.dawnHor, env.dawn * 0.7).multiplyScalar(0.85);

    hemi.intensity = 0.45 + env.dawn * 0.3 + (1 - env.cloud) * 0.15;
    hemi.color.set('#3a4a74').lerp(new THREE.Color('#ffc7a8'), env.dawn * 0.5);
    moonLight.intensity = (0.5 + (1 - env.cloud) * 0.8) * (1 - env.dawn * 0.6);
    sunLight.intensity = env.dawn * 1.8;
    treeLight.intensity = env.glow * 9;

    // flowers
    for (let i = 0; i < flowerBase.length; i++) {
      const f = flowerBase[i];
      const k = THREE.MathUtils.clamp(env.bloomFlowers * 1.6 - f.d * 0.6, 0, 1);
      const s = k <= 0 ? 0 : (1 - Math.pow(1 - k, 3)) * (0.8 + 0.4 * Math.sin(t * 2 + f.d * 9) * 0.1);
      m4.compose(f.p, q.identity(), sc.set(s, s * 0.6, s));
      flowers.setMatrixAt(i, m4);
    }
    flowers.instanceMatrix.needsUpdate = true;

    // bottle bob + drift
    if (bottle.visible) {
      const u = bottle.userData;
      const k = 1 - Math.pow(1 - u.drift, 3);
      bottle.position.lerpVectors(u.from, u.to, k);
      bottle.position.y = 0.04 + Math.sin(t * 1.6) * 0.05;
      inner.rotation.x = Math.sin(t * 1.1) * 0.18;
      inner.rotation.y = t * 0.15;
      const pulse = (t * 0.7) % 1;
      ring.scale.setScalar(0.6 + pulse * 1.6);
      ring.material.opacity = u.beacon * (1 - pulse) * 0.7;
      bottleLight.intensity = 0.6 + u.beacon * 1.2;
    }
  }

  return { env, update, resize, bottle, island, water, sky, moonDir, sunDir };
}
