import * as THREE from 'three';

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UP = new THREE.Vector3(0, 1, 0);
const MAX_DEPTH = 6;

/* Recursive 3D tree with a leader, golden-angle spread and a bit of mess. */
export function buildTree(seed, base) {
  const R = mulberry32(seed);
  const branches = [];

  function basis(d) {
    const a = Math.abs(d.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(d, a).normalize();
    const w = new THREE.Vector3().crossVectors(d, u).normalize();
    return [u, w];
  }

  function grow(start, dir, len, rad, depth, t0) {
    const end = start.clone().addScaledVector(dir, len);
    const dur = 0.75 + len * 0.35;
    const b = { start, end, dir, len, rad, depth, t0, t1: t0 + dur };
    branches.push(b);
    if (depth >= MAX_DEPTH) return;

    let n = depth === 0 ? 3 : R() < 0.42 ? 3 : 2;
    if (depth >= 4 && R() < 0.18) n = 1;
    const [u, w] = basis(dir);
    const phi0 = R() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const leader = i === 0 && depth < 3;
      const theta = leader ? 0.12 + R() * 0.2 : 0.62 + R() * 0.5 + depth * 0.03;
      const phi = phi0 + i * 2.39996 + (R() - 0.5) * 0.7;
      const side = u.clone().multiplyScalar(Math.cos(phi)).addScaledVector(w, Math.sin(phi));
      const cd = dir.clone().multiplyScalar(Math.cos(theta)).addScaledVector(side, Math.sin(theta));
      cd.y += depth < 2 ? 0.12 : depth < 4 ? 0.04 : -0.08;
      cd.normalize();
      const cl = len * (leader ? 0.84 : 0.74) * (0.8 + R() * 0.38);
      const cr = rad * (leader ? 0.76 : 0.6);
      grow(end, cd, cl, cr, depth + 1, b.t1);
    }
  }

  const trunkDir = new THREE.Vector3((R() - 0.5) * 0.16, 1, (R() - 0.5) * 0.16).normalize();
  grow(base.clone(), trunkDir, 1.45, 0.27, 0, 0);

  const maxT = Math.max(...branches.map((b) => b.t1));
  for (const b of branches) { b.t0 /= maxT; b.t1 /= maxT; }
  return branches;
}

export function createTreeMesh(branches) {
  const geo = new THREE.CylinderGeometry(0.62, 1, 1, 9, 1, false);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: '#3a2a20', roughness: 0.85, metalness: 0 });
  const mesh = new THREE.InstancedMesh(geo, mat, branches.length + 1);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;

  // root flare: a squat cone at the base
  const flare = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.5, 9, 1, true), mat);
  flare.position.copy(branches[0].start).add(new THREE.Vector3(0, 0.12, 0));

  const quats = branches.map((b) => new THREE.Quaternion().setFromUnitVectors(UP, b.dir));
  const m = new THREE.Matrix4(), s = new THREE.Vector3();
  let last = -1;

  function update(g) {
    if (Math.abs(g - last) < 1e-5) return;
    last = g;
    for (let i = 0; i < branches.length; i++) {
      const b = branches[i];
      let p = (g - b.t0) / (b.t1 - b.t0);
      p = p < 0 ? 0 : p > 1 ? 1 : p;
      p = 1 - Math.pow(1 - p, 2.2);
      if (p <= 0) s.set(0, 0, 0);
      else { const r = b.rad * (0.3 + 0.7 * p); s.set(r, b.len * p, r); }
      m.compose(b.start, quats[i], s);
      mesh.setMatrixAt(i, m);
    }
    mesh.count = branches.length;
    mesh.instanceMatrix.needsUpdate = true;
    const fp = Math.min(1, g / 0.12);
    flare.scale.set(0.3 + fp * 0.7, fp, 0.3 + fp * 0.7);
  }

  const group = new THREE.Group();
  group.add(mesh, flare);
  return { group, update };
}

/* Where the words hang. Sorted so the earliest-born slot gets the first language. */
export function leafSlots(branches, N, seed) {
  const R = mulberry32(seed);
  const d3 = branches.filter((b) => b.depth === 3);
  const d4 = branches.filter((b) => b.depth === 4);
  const tips = branches.filter((b) => b.depth >= 5);
  const slots = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const r = R();
    const pool = r < 0.1 ? d3 : r < 0.3 ? d4 : tips;
    const b = pool[Math.floor(R() * pool.length)];
    const p = b.start.clone().lerp(b.end, 0.5 + R() * 0.5);
    do { v.set(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1); } while (v.lengthSq() > 1);
    p.addScaledVector(v, 0.85).addScaledVector(b.dir, 0.25);
    p.y += 0.08;
    const birth = Math.min(0.995, b.t1 * 0.97 + R() * 0.05);
    slots.push({ p, birth, seed: R() });
  }
  slots.sort((a, b) => a.birth - b.birth);
  return slots;
}
