import * as THREE from 'three';

const CW = 512, CH = 64, COLS = 8, AW = CW * COLS, ROWS_PER_CHUNK = 16;
const RTL = /[\u0590-\u08FF\uFB1D-\uFEFC]/;

/* Every phrase is drawn once into a single-channel atlas, then rendered as camera-facing quads. */
export function createWords(list, slots, { font, goldIdx = new Set() }) {
  const N = slots.length;
  const rows = Math.ceil(N / COLS);
  const AH = rows * CH;
  const data = new Uint8Array(AW * AH);

  const cv = document.createElement('canvas');
  cv.width = AW; cv.height = CH * ROWS_PER_CHUNK;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const aspects = new Float32Array(N), uvs = new Float32Array(N * 4);

  for (let chunk = 0; chunk * COLS * ROWS_PER_CHUNK < N; chunk++) {
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let k = 0; k < COLS * ROWS_PER_CHUNK; k++) {
      const i = chunk * COLS * ROWS_PER_CHUNK + k;
      if (i >= N) break;
      const txt = list[i][1];
      let fs = 40;
      ctx.font = `${fs}px ${font}`;
      ctx.direction = RTL.test(txt) ? 'rtl' : 'ltr';
      let w = ctx.measureText(txt).width;
      if (w > CW - 20) { fs *= (CW - 20) / w; ctx.font = `${fs}px ${font}`; w = ctx.measureText(txt).width; }
      const col = i % COLS, row = Math.floor(i / COLS), lr = row - chunk * ROWS_PER_CHUNK;
      const cx = col * CW + CW / 2, cy = lr * CH + CH / 2;
      ctx.fillText(txt, cx, cy + 2);
      const gy = row * CH;
      uvs.set([(cx - w / 2 - 6) / AW, gy / AH, (cx + w / 2 + 6) / AW, (gy + CH) / AH], i * 4);
      aspects[i] = (w + 12) / CH;
    }
    const rowsHere = Math.min(ROWS_PER_CHUNK, rows - chunk * ROWS_PER_CHUNK);
    const img = ctx.getImageData(0, 0, AW, rowsHere * CH).data;
    const base = chunk * ROWS_PER_CHUNK * CH * AW;
    for (let j = 0, n = rowsHere * CH * AW; j < n; j++) data[base + j] = img[j * 4 + 3];
  }

  const tex = new THREE.DataTexture(data, AW, AH, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  const plane = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = plane.index;
  geo.setAttribute('position', plane.getAttribute('position'));

  const offsets = new Float32Array(N * 3), births = new Float32Array(N), seeds = new Float32Array(N);
  const idx = new Float32Array(N), gold = new Float32Array(N), targets = new Float32Array(N * 3);
  slots.forEach((s, i) => {
    offsets.set([s.p.x, s.p.y, s.p.z], i * 3);
    targets.set([s.p.x, s.p.y, s.p.z], i * 3);
    births[i] = s.birth; seeds[i] = s.seed; idx[i] = i; gold[i] = goldIdx.has(i) ? 1 : 0;
  });
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
  geo.setAttribute('aUv', new THREE.InstancedBufferAttribute(uvs, 4));
  geo.setAttribute('aAspect', new THREE.InstancedBufferAttribute(aspects, 1));
  geo.setAttribute('aBirth', new THREE.InstancedBufferAttribute(births, 1));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  geo.setAttribute('aIndex', new THREE.InstancedBufferAttribute(idx, 1));
  geo.setAttribute('aGold', new THREE.InstancedBufferAttribute(gold, 1));
  const targetAttr = new THREE.InstancedBufferAttribute(targets, 3);
  geo.setAttribute('aTarget', targetAttr);
  geo.instanceCount = N;

  const uniforms = {
    uAtlas: { value: tex }, uTime: { value: 0 }, uGrow: { value: 0 }, uMorph: { value: 0 },
    uSize: { value: 0.135 }, uHover: { value: -10 }, uSel: { value: -10 }, uDim: { value: 0 },
    uBright: { value: 0.5 },
    uWarm: { value: new THREE.Color('#ffc58a') }, uGoldC: { value: new THREE.Color('#ffe9a8') }, uHiC: { value: new THREE.Color('#fff4e2') },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aOffset; attribute vec4 aUv; attribute float aAspect, aBirth, aSeed, aIndex, aGold; attribute vec3 aTarget;
      uniform float uTime, uGrow, uMorph, uSize, uHover, uSel, uDim;
      varying vec2 vUv; varying float vA, vGold, vHi;
      void main(){
        float b = smoothstep(aBirth, aBirth + 0.03, uGrow);
        float pop = b + sin(b * 3.14159) * 0.45;
        vec3 p = aOffset;
        float sway = max(p.y - 1.2, 0.0) * 0.028;
        p.x += sin(uTime*0.9 + aSeed*6.283 + p.y*0.7) * sway;
        p.z += cos(uTime*0.7 + aSeed*9.0) * sway * 0.7;
        p.y += sin(uTime*1.3 + aSeed*20.0) * 0.018;

        float m = clamp(uMorph*1.6 - aSeed*0.6, 0.0, 1.0);
        m = m*m*(3.0 - 2.0*m);
        vec3 tgt = aTarget + vec3(sin(uTime*0.6 + aSeed*30.0), cos(uTime*0.5 + aSeed*17.0), 0.0) * 0.025;
        vec3 q = mix(p, tgt, m);
        q += vec3(sin(aSeed*40.0)*1.6, 1.4 + aSeed*1.5, cos(aSeed*23.0)*1.4) * sin(m * 3.14159);

        float isH = 1.0 - step(0.5, abs(aIndex - uHover));
        float isS = 1.0 - step(0.5, abs(aIndex - uSel));
        vHi = max(isH, isS);

        vec4 mv = modelViewMatrix * vec4(q, 1.0);
        float s = uSize * pop * (1.0 + vHi*0.9) * mix(1.0, 0.85, m);
        mv.xy += position.xy * vec2(aAspect, 1.0) * s;
        gl_Position = projectionMatrix * mv;
        vUv = vec2(mix(aUv.x, aUv.z, position.x + 0.5), mix(aUv.w, aUv.y, position.y + 0.5));
        vA = b * mix(1.0, 0.18 + vHi*0.82, uDim);
        vGold = aGold;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas; uniform vec3 uWarm, uGoldC, uHiC; uniform float uBright;
      varying vec2 vUv; varying float vA, vGold, vHi;
      void main(){
        float a = texture2D(uAtlas, vUv).r;
        vec3 c = mix(uWarm, uGoldC, vGold);
        c = mix(c, uHiC, vHi*0.6);
        c *= uBright * (1.0 + vHi*1.6 + vGold*0.8);
        gl_FragColor = vec4(c, a * vA);
      }`,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  function setTargets(pts) {
    targetAttr.array.set(pts);
    targetAttr.needsUpdate = true;
  }

  return { mesh, uniforms, offsets, births, N, setTargets };
}
