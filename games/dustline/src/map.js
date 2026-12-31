import * as THREE from "three";

export const TEAM = { T: "T", CT: "CT" };

export const SITES = {
  A: { id: "A", x: -22, z: -8, r: 5.4 },
  B: { id: "B", x: 22, z: -8, r: 5.4 },
};

export const SPAWNS = {
  T: [
    { x: -6, z: 33 },
    { x: -3, z: 34.2 },
    { x: 0, z: 33.4 },
    { x: 3, z: 34.2 },
    { x: 6, z: 33 },
  ],
  CT: [
    { x: -6, z: -33 },
    { x: -3, z: -34.2 },
    { x: 0, z: -33.4 },
    { x: 3, z: -34.2 },
    { x: 6, z: -33 },
  ],
};

export const WAYPOINTS = {
  T: [
    { x: 0, z: 24 },
    { x: 0, z: 12 },
    { x: -12, z: 8 },
    { x: 12, z: 8 },
    { x: -22, z: 2 },
    { x: 22, z: 2 },
    { x: -22, z: -8 },
    { x: 22, z: -8 },
    { x: 0, z: -4 },
  ],
  CT: [
    { x: 0, z: -24 },
    { x: 0, z: -14 },
    { x: -12, z: -16 },
    { x: 12, z: -16 },
    { x: -22, z: -8 },
    { x: 22, z: -8 },
    { x: 0, z: -4 },
    { x: -10, z: -2 },
    { x: 10, z: -2 },
  ],
};

function solid(x, z, w, d, h, color, y = 0) {
  return { x, z, w, d, h, color, y };
}

export const SOLIDS = [
  solid(0, 38.6, 78, 1.4, 5.2, 0x8d7350),
  solid(0, -38.6, 78, 1.4, 5.2, 0x8d7350),
  solid(38.6, 0, 1.4, 78, 5.2, 0x8d7350),
  solid(-38.6, 0, 1.4, 78, 5.2, 0x8d7350),

  solid(-16.5, 26.6, 15, 1.3, 3.6, 0x9a7d55),
  solid(16.5, 26.6, 15, 1.3, 3.6, 0x9a7d55),
  solid(-16.5, -26.6, 15, 1.3, 3.6, 0x9a7d55),
  solid(16.5, -26.6, 15, 1.3, 3.6, 0x9a7d55),

  solid(-18, 20, 14, 1.3, 4.4, 0x9a7d55),
  solid(18, 20, 14, 1.3, 4.4, 0x9a7d55),
  solid(-18, -20, 14, 1.3, 4.4, 0x9a7d55),
  solid(18, -20, 14, 1.3, 4.4, 0x9a7d55),

  solid(-28, 6, 1.3, 22, 4.6, 0x93764f),
  solid(28, 6, 1.3, 22, 4.6, 0x93764f),
  solid(-28, -18, 1.3, 16, 4.6, 0x93764f),
  solid(28, -18, 1.3, 16, 4.6, 0x93764f),

  solid(-22, 4.5, 12, 1.2, 3.8, 0xa48458),
  solid(22, 4.5, 12, 1.2, 3.8, 0xa48458),
  solid(-16.4, -8, 1.2, 12, 3.8, 0xa48458),
  solid(16.4, -8, 1.2, 12, 3.8, 0xa48458),

  solid(-10.4, 8, 1.2, 10, 3.4, 0x7d6848),
  solid(10.4, 8, 1.2, 10, 3.4, 0x7d6848),
  solid(-10.4, -10, 1.2, 10, 3.4, 0x7d6848),
  solid(10.4, -10, 1.2, 10, 3.4, 0x7d6848),

  solid(-4.5, 14, 2.2, 2.2, 1.5, 0x6b5436),
  solid(4.5, 14, 2.2, 2.2, 1.5, 0x6b5436),
  solid(-22, -4, 2.4, 2.4, 1.6, 0x6b5436),
  solid(22, -4, 2.4, 2.4, 1.6, 0x6b5436),
  solid(-20, -12, 2.1, 2.1, 1.4, 0x5e4a30),
  solid(20, -12, 2.1, 2.1, 1.4, 0x5e4a30),
  solid(0, 2, 2.6, 2.6, 1.7, 0x6b5436),
  solid(-3, -16, 2.2, 2.2, 1.35, 0x5e4a30),
  solid(3, -16, 2.2, 2.2, 1.35, 0x5e4a30),
];

export function resolveCircle(x, z, radius) {
  let nx = x;
  let nz = z;
  for (const box of SOLIDS) {
    const minX = box.x - box.w / 2;
    const maxX = box.x + box.w / 2;
    const minZ = box.z - box.d / 2;
    const maxZ = box.z + box.d / 2;
    const cx = Math.max(minX, Math.min(nx, maxX));
    const cz = Math.max(minZ, Math.min(nz, maxZ));
    const dx = nx - cx;
    const dz = nz - cz;
    const distSq = dx * dx + dz * dz;
    if (distSq >= radius * radius) continue;
    if (distSq < 1e-8) {
      const left = nx - minX;
      const right = maxX - nx;
      const near = nz - minZ;
      const far = maxZ - nz;
      const m = Math.min(left, right, near, far);
      if (m === left) nx = minX - radius;
      else if (m === right) nx = maxX + radius;
      else if (m === near) nz = minZ - radius;
      else nz = maxZ + radius;
    } else {
      const dist = Math.sqrt(distSq);
      const push = (radius - dist) / dist;
      nx += dx * push;
      nz += dz * push;
    }
  }
  const limit = 37.2;
  nx = Math.max(-limit, Math.min(limit, nx));
  nz = Math.max(-limit, Math.min(limit, nz));
  return { x: nx, z: nz };
}

export function segmentHitsSolid(ax, ay, az, bx, by, bz) {
  const steps = 18;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    const z = az + (bz - az) * t;
    for (const box of SOLIDS) {
      if (
        x > box.x - box.w / 2 &&
        x < box.x + box.w / 2 &&
        z > box.z - box.d / 2 &&
        z < box.z + box.d / 2 &&
        y > box.y &&
        y < box.y + box.h
      ) {
        return true;
      }
    }
  }
  return false;
}

export function inSite(x, z) {
  for (const site of Object.values(SITES)) {
    const dx = x - site.x;
    const dz = z - site.z;
    if (dx * dx + dz * dz <= site.r * site.r) return site;
  }
  return null;
}

function addBox(scene, box, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(box.w, box.h, box.d), material);
  mesh.position.set(box.x, box.y + box.h / 2, box.z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

export function buildWorld(scene) {
  scene.background = new THREE.Color(0x87a0b8);
  scene.fog = new THREE.Fog(0x87a0b8, 42, 92);

  const hemi = new THREE.HemisphereLight(0xf2e2c4, 0x5a4630, 1.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b0, 1.7);
  sun.position.set(18, 32, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -46;
  sun.shadow.camera.right = 46;
  sun.shadow.camera.top = 46;
  sun.shadow.camera.bottom = -46;
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 90),
    new THREE.MeshStandardMaterial({ color: 0xb08958, roughness: 0.92, metalness: 0.02 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const mats = new Map();
  const blockers = [];
  for (const box of SOLIDS) {
    if (!mats.has(box.color)) {
      mats.set(
        box.color,
        new THREE.MeshStandardMaterial({ color: box.color, roughness: 0.84, metalness: 0.04 })
      );
    }
    blockers.push(addBox(scene, box, mats.get(box.color)));
  }

  const siteMatA = new THREE.MeshStandardMaterial({ color: 0xc45a2a, roughness: 0.7 });
  const siteMatB = new THREE.MeshStandardMaterial({ color: 0x2f6f9a, roughness: 0.7 });
  for (const site of [SITES.A, SITES.B]) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(site.r, site.r, 0.06, 28), site.id === "A" ? siteMatA : siteMatB);
    pad.position.set(site.x, 0.03, site.z);
    pad.receiveShadow = true;
    scene.add(pad);

    const label = makeSiteSprite(site.id);
    label.position.set(site.x, 3.4, site.z);
    scene.add(label);
  }

  return { blockers, sun };
}

function makeSiteSprite(text) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(12,10,8,0.55)";
  ctx.beginPath();
  ctx.arc(64, 64, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f4e2b8";
  ctx.font = "bold 72px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 64, 70);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 2.4, 1);
  return sprite;
}

export function makeFighterMesh(team) {
  const group = new THREE.Group();
  const bodyColor = team === TEAM.T ? 0xb08948 : 0x3d6f96;
  const vestColor = team === TEAM.T ? 0x6a4a22 : 0x234864;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.32, 0.78, 4, 8),
    new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.7 })
  );
  body.position.y = 0.92;
  body.castShadow = true;
  const vest = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.42, 0.34),
    new THREE.MeshStandardMaterial({ color: vestColor, roughness: 0.62 })
  );
  vest.position.y = 1.12;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xd2b08a, roughness: 0.65 })
  );
  head.position.y = 1.58;
  head.castShadow = true;
  const gun = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.08, 0.62),
    new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.4, metalness: 0.4 })
  );
  gun.position.set(0.22, 1.12, -0.28);
  group.add(body, vest, head, gun);
  group.userData.head = head;
  group.userData.body = body;
  return group;
}
