import * as THREE from 'three';
import {
  createMetalArmorMaterial,
  createFabricMaterial,
  createDragonScaleMaterial,
  createGlowSprite,
} from '../world/materials.js';
import { cloneRiggedHuman, findBone } from './modelLoader.js';

function pickHeroModel(heroId) {
  if (heroId === 'seraphina') {
    return cloneRiggedHuman('michelle') || cloneRiggedHuman('soldier') || cloneRiggedHuman('xbot');
  }
  return cloneRiggedHuman('soldier') || cloneRiggedHuman('xbot');
}

function createSelectionRing(color) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.88, 36),
    new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  return ring;
}

function attachToBone(model, boneName, childMesh, pos = [0, 0, 0], rot = [0, 0, 0]) {
  const short = boneName.replace(/^mixamorig:?/, '');
  const bone = findBone(model, short) || model.getObjectByName(boneName);
  if (!bone) return null;
  const ws = new THREE.Vector3();
  bone.getWorldScale(ws);
  const inv = ws.x > 0.0001 ? 1 / ws.x : 1;

  const holder = new THREE.Group();
  holder.scale.setScalar(inv);
  holder.position.set(pos[0] * inv, pos[1] * inv, pos[2] * inv);
  holder.rotation.set(rot[0], rot[1], rot[2]);
  holder.add(childMesh);
  bone.add(holder);
  return holder;
}

function setupRigAnimations(model, animations) {
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const sourceClip of animations) {
    const clip = sourceClip.clone();
    clip.name = sourceClip.name;
    const key = clip.name.toLowerCase();
    if (key === 'tpose') continue;
    const action = mixer.clipAction(clip);
    action.enabled = true;
    action.setEffectiveWeight(0);
    actions[key] = action;
  }

  const idle = actions.idle || Object.values(actions)[0] || null;
  const walk = actions.walk || idle;
  const run = actions.run || walk || idle;
  if (idle) {
    idle.play();
    idle.setEffectiveWeight(1);
  }
  if (walk && walk !== idle) walk.play();
  if (run && run !== walk && run !== idle) run.play();
  mixer.update(0.016);

  const weights = { idle: 1, walk: 0, run: 0 };
  const targets = { idle: 1, walk: 0, run: 0 };
  const spineBone = findBone(model, 'Spine2');
  const rightArmBone = findBone(model, 'RightArm');
  const rightForeArmBone = findBone(model, 'RightForeArm');
  const leftArmBone = findBone(model, 'LeftArm');
  const leftForeArmBone = findBone(model, 'LeftForeArm');

  function applyWeights() {
    if (idle) idle.setEffectiveWeight(weights.idle);
    if (walk) walk.setEffectiveWeight(weights.walk);
    if (run) run.setEffectiveWeight(weights.run);
  }

  return {
    mixer,
    actions,
    fadeTo(name) {
      this.setLocomotion(name === 'run' ? 5.6 : name === 'walk' ? 2.4 : 0);
    },
    setLocomotion(speed) {
      let idleW = 0;
      let walkW = 0;
      let runW = 0;
      if (speed < 0.18) {
        idleW = 1;
      } else if (speed < 2.7) {
        walkW = THREE.MathUtils.clamp((speed - 0.18) / 2.15, 0, 1);
        idleW = 1 - walkW;
      } else if (speed < 5.05) {
        runW = THREE.MathUtils.clamp((speed - 2.7) / 2.2, 0, 1);
        walkW = 1 - runW;
      } else {
        runW = 1;
      }
      targets.idle = idleW;
      targets.walk = walkW;
      targets.run = runW;
      if (walk) walk.setEffectiveTimeScale(THREE.MathUtils.clamp(Math.max(speed, 1.6) / 2.35, 0.78, 1.22));
      if (run) run.setEffectiveTimeScale(THREE.MathUtils.clamp(Math.max(speed, 4.2) / 5.5, 0.86, 1.18));
      if (idle) idle.setEffectiveTimeScale(1);
      if (runW > 0.55) return 'run';
      if (walkW > 0.4) return 'walk';
      return 'idle';
    },
    update(dt, stateName, swingProgress = 0, blocking = false) {
      const blend = 1 - Math.exp(-10 * dt);
      weights.idle += (targets.idle - weights.idle) * blend;
      weights.walk += (targets.walk - weights.walk) * blend;
      weights.run += (targets.run - weights.run) * blend;
      applyWeights();
      mixer.update(dt);
      if (blocking) {
        if (leftArmBone) {
          leftArmBone.rotation.x -= 0.95;
          leftArmBone.rotation.z -= 0.52;
        }
        if (leftForeArmBone) leftForeArmBone.rotation.x -= 0.58;
        if (spineBone) spineBone.rotation.x += 0.12;
      } else if (swingProgress > 0) {
        const strike = Math.sin(Math.min(1, swingProgress) * Math.PI);
        if (rightArmBone) {
          rightArmBone.rotation.x -= strike * 1.15;
          rightArmBone.rotation.y += strike * 0.48;
          rightArmBone.rotation.z -= strike * 0.22;
        }
        if (rightForeArmBone) {
          rightForeArmBone.rotation.x -= strike * 0.55;
        }
        if (spineBone) {
          spineBone.rotation.y += strike * 0.38;
          spineBone.rotation.x += strike * 0.12;
        }
      }
    },
  };
}

function createGreatsword(steelMat, goldMat) {
  const sword = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.055, 0);
  shape.lineTo(0.055, 0);
  shape.lineTo(0.042, 0.96);
  shape.lineTo(0, 1.15);
  shape.lineTo(-0.042, 0.96);
  shape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  bladeGeo.center();
  const blade = new THREE.Mesh(bladeGeo, steelMat);
  blade.position.y = 0.6;
  blade.castShadow = true;
  sword.add(blade);

  const rune = new THREE.Mesh(
    new THREE.BoxGeometry(0.016, 0.72, 0.044),
    new THREE.MeshStandardMaterial({ color: 0x6ce2ff, emissive: 0x2bbfff, emissiveIntensity: 1.5 })
  );
  rune.position.y = 0.54;
  sword.add(rune);

  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.055, 0.07), goldMat);
  guard.position.y = 0.04;
  sword.add(guard);

  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.03, 0.24, 8),
    new THREE.MeshStandardMaterial({ color: 0x382115, roughness: 0.85 })
  );
  grip.position.y = -0.1;
  sword.add(grip);

  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), goldMat);
  pommel.position.y = -0.24;
  sword.add(pommel);

  return sword;
}

function createKiteShield(steelMat, goldMat, emblemMat) {
  const shield = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.28, 0.36);
  shape.lineTo(0.28, 0.36);
  shape.lineTo(0.26, -0.05);
  shape.lineTo(0, -0.42);
  shape.lineTo(-0.26, -0.05);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  geo.center();

  const body = new THREE.Mesh(geo, steelMat);
  body.castShadow = true;
  shield.add(body);

  const trim = new THREE.Mesh(geo, goldMat);
  trim.scale.set(1.06, 1.05, 0.65);
  trim.position.z = -0.008;
  shield.add(trim);

  const boss = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), emblemMat);
  boss.scale.set(1, 1.35, 0.5);
  boss.position.z = 0.036;
  shield.add(boss);

  return shield;
}

function createCurvedDagger(bladeMat, goldMat) {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.042, 0.12);
  shape.quadraticCurveTo(0.052, 0.34, -0.015, 0.52);
  shape.quadraticCurveTo(-0.03, 0.25, -0.025, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 1,
  });
  geo.center();
  const blade = new THREE.Mesh(geo, bladeMat);
  blade.position.y = 0.25;
  blade.castShadow = true;
  group.add(blade);

  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.028, 0.04), goldMat);
  group.add(guard);

  return group;
}

function createFlowingCape(fabricMat, width = 0.68, length = 1.12) {
  const geo = new THREE.PlaneGeometry(width, length, 10, 16);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = (length / 2 - y) / length;
    const nx = width > 0.001 ? x / (width * 0.5) : 0;
    const flare = 0.62 + t * 0.46;
    pos.setX(i, x * flare);
    const wrap = -Math.pow(Math.abs(nx), 1.55) * (0.05 + t * 0.07);
    const drape = -Math.pow(t, 1.15) * 0.14;
    const fold = Math.sin(nx * Math.PI * 2.4) * 0.028 * (0.25 + t);
    pos.setZ(i, wrap + drape + fold);
  }
  geo.computeVertexNormals();
  geo.userData.rest = Float32Array.from(pos.array);
  geo.userData.length = length;

  const mat = fabricMat.clone();
  mat.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -length / 2;
  mesh.castShadow = true;
  mesh.userData.waveCape = true;
  return mesh;
}

const _capeWorld = new THREE.Vector3();

export function mountCapeOnRig(rig, model, cape) {
  cape.userData.anchorBone = findBone(model, 'Spine2') || findBone(model, 'Spine1') || findBone(model, 'Spine');
  rig.add(cape);
  syncCapeToAnchor(cape, rig);
  return cape;
}

export function syncCapeToAnchor(cape, rig) {
  if (!cape || !rig) return;
  const bone = cape.userData.anchorBone;
  if (bone) {
    bone.getWorldPosition(_capeWorld);
    rig.worldToLocal(_capeWorld);
    cape.position.set(_capeWorld.x, _capeWorld.y + 0.02, _capeWorld.z - 0.24);
  }
  cape.rotation.set(0.12, 0, 0);
}

export function waveCape(cape, time, moving) {
  if (!cape || !cape.geometry?.userData?.rest) return;
  const pos = cape.geometry.attributes.position;
  const rest = cape.geometry.userData.rest;
  const length = cape.geometry.userData.length || 1;
  const amp = moving ? 0.07 : 0.022;
  for (let i = 0; i < pos.count; i++) {
    const ix = i * 3;
    const y = rest[ix + 1];
    const t = (length / 2 - y) / length;
    const sway = Math.sin(time * (moving ? 6.6 : 2.0) + t * 3.8 + rest[ix] * 2.6) * amp * t;
    const lift = moving ? Math.sin(time * 5.2 + t * 2.4) * 0.03 * t : 0;
    pos.setXYZ(i, rest[ix], rest[ix + 1] + lift * 0.15, rest[ix + 2] + sway);
  }
  pos.needsUpdate = true;
  cape.geometry.computeVertexNormals();
}

function createArcaneStaff(goldMat, color = 0x5ee6ff) {
  const staff = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.65, 0),
    new THREE.Vector3(0.03, 0.1, 0.02),
    new THREE.Vector3(-0.03, 0.75, -0.02),
    new THREE.Vector3(0, 1.15, 0),
  ]);
  const shaft = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 14, 0.028, 7, false),
    new THREE.MeshStandardMaterial({ color: 0x452b1a, roughness: 0.75 })
  );
  shaft.castShadow = true;
  staff.add(shaft);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 6, 16), goldMat);
  ring.position.set(0, 1.28, 0);
  staff.add(ring);

  const orb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.1, 0),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.8 })
  );
  orb.position.set(0, 1.28, 0);
  staff.add(orb);

  const glow = createGlowSprite(
    `#${new THREE.Color(color).getHexString()}`,
    0.85,
    0.45
  );
  glow.position.copy(orb.position);
  staff.add(glow);

  return { staff, orb };
}

function skinXbotModel(model, surfaceMat, jointsMat) {
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    obj.frustumCulled = false;
    if (obj.name.toLowerCase().includes('joint')) {
      obj.material = jointsMat;
    } else {
      obj.material = surfaceMat;
    }
  });
}

function keepOriginalMaterials(model) {
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    obj.frustumCulled = false;
    const polish = (mat) => {
      const cloned = mat.clone();
      if (cloned.isMeshStandardMaterial) {
        cloned.envMapIntensity = 1.18;
        if (cloned.roughness !== undefined) cloned.roughness = Math.min(cloned.roughness, 0.68);
      }
      return cloned;
    };
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(polish);
    } else if (obj.material) {
      obj.material = polish(obj.material);
    }
  });
}

function tintModelMaterials(model, colorHex, roughness = 0.58, metalness = 0.28) {
  const tint = new THREE.Color(colorHex);
  const mats = [];
  model.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of list) {
      if (mat.color) mat.color.multiply(tint);
      if ('roughness' in mat) mat.roughness = Math.max(mat.roughness ?? roughness, roughness * 0.7);
      if ('metalness' in mat) mat.metalness = Math.min(0.72, (mat.metalness ?? metalness) + metalness * 0.25);
      mats.push(mat);
    }
  });
  return mats;
}

function collectCloneMaterials(model) {
  const mats = [];
  model.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    if (Array.isArray(obj.material)) mats.push(...obj.material);
    else mats.push(obj.material);
  });
  return mats;
}

function addPauldron(boneParentModel, boneName, mat, side = 1) {
  const pad = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), mat);
  plate.scale.set(1.15, 0.72, 1.05);
  plate.rotation.z = side * 0.35;
  pad.add(plate);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.016, 8, 16), mat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.02;
  pad.add(rim);
  attachToBone(boneParentModel, boneName, pad, [side * 0.02, 0.02, 0]);
}

function addBracer(model, boneName, mat) {
  const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.22, 10), mat);
  bracer.rotation.x = Math.PI / 2;
  attachToBone(model, boneName, bracer, [0, 0.08, 0]);
}

function addTassets(model, mat, trimMat) {
  const belt = new THREE.Group();
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 8, 16), trimMat);
  band.rotation.x = Math.PI / 2;
  belt.add(band);
  for (const sx of [-0.1, 0, 0.1]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.04), mat);
    plate.position.set(sx, -0.14, 0.12);
    belt.add(plate);
  }
  attachToBone(model, 'mixamorigHips', belt, [0, 0.02, 0]);
}

function addGreave(model, boneName, mat) {
  const greave = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.062, 0.34, 10, 1, true), mat);
  plate.position.y = -0.16;
  greave.add(plate);
  const knee = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), mat);
  knee.scale.set(1.05, 0.72, 1.1);
  greave.add(knee);
  attachToBone(model, boneName, greave, [0, 0, 0.02]);
}

function addChestPlate(model, mat, trimMat) {
  const plate = new THREE.Group();
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), mat);
  chest.scale.set(1.15, 1.05, 0.72);
  chest.rotation.x = 0.35;
  plate.add(chest);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.28, 0.04), trimMat);
  ridge.position.set(0, -0.02, 0.14);
  plate.add(ridge);
  attachToBone(model, 'mixamorigSpine2', plate, [0, 0.02, 0.1]);
}

function createDetailedFallbackRig(kind = 'hero') {
  const rig = new THREE.Group();
  const palettes = {
    kaelen: { body: 0x546073, cloth: 0x7d1c22, accent: 0xc9a04e },
    seraphina: { body: 0x213f75, cloth: 0x182c52, accent: 0x5ee6ff },
    vex: { body: 0x252c33, cloth: 0x1b6152, accent: 0x62e3a8 },
    thrall: { body: 0x3e4738, cloth: 0x20261d, accent: 0x6dff57 },
    caster: { body: 0x4a1b2a, cloth: 0x210a12, accent: 0xff3b58 },
    brute: { body: 0x3b2b26, cloth: 0x1f1715, accent: 0xff7b29 },
    hero: { body: 0x5a6578, cloth: 0x2a3140, accent: 0xe4bf74 },
  };
  const pal = palettes[kind] || palettes.hero;
  const armor = createMetalArmorMaterial({
    base: `#${pal.body.toString(16).padStart(6, '0')}`,
    highlight: '#9aa6b8',
    crevice: '#151920',
    metalness: 0.7,
    roughness: 0.38,
  });
  const cloth = createFabricMaterial({
    base: `#${pal.cloth.toString(16).padStart(6, '0')}`,
    fold: '#10141c',
    trim: `#${pal.accent.toString(16).padStart(6, '0')}`,
  });
  const skin = new THREE.MeshStandardMaterial({ color: 0xc4a484, roughness: 0.62 });

  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), cloth);
  hips.position.y = 0.92;
  hips.scale.set(1.15, 0.7, 0.9);
  rig.add(hips);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.46, 12), armor);
  torso.position.y = 1.22;
  torso.castShadow = true;
  rig.add(torso);

  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), armor);
  chest.position.set(0, 1.34, 0.04);
  chest.scale.set(1.15, 0.7, 0.75);
  rig.add(chest);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 10), skin);
  neck.position.y = 1.5;
  rig.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), skin);
  head.position.y = 1.64;
  head.castShadow = true;
  rig.add(head);

  const helm = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    armor
  );
  helm.position.y = 1.68;
  rig.add(helm);

  for (const sx of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), armor);
    pauldron.position.set(sx * 0.26, 1.4, 0);
    pauldron.scale.set(1.1, 0.7, 1);
    rig.add(pauldron);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.42, 8), armor);
    arm.position.set(sx * 0.3, 1.12, 0);
    arm.rotation.z = sx * 0.18;
    rig.add(arm);

    const leg = new THREE.Group();
    leg.position.set(sx * 0.1, 0.9, 0);
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, 0.82, 8), armor);
    limb.position.y = -0.41;
    limb.castShadow = true;
    leg.add(limb);
    rig.add(leg);
    if (sx < 0) rig.userData.leftLeg = leg;
    else rig.userData.rightLeg = leg;
  }

  const cape = createFlowingCape(cloth, 0.48, 0.64);
  cape.position.set(0, 1.28, -0.26);
  cape.rotation.x = 0.08;
  rig.add(cape);

  return rig;
}

export function createHeroMesh(heroId) {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  const goldMat = createMetalArmorMaterial({
    base: '#c9a04e',
    highlight: '#ffe296',
    crevice: '#594216',
    metalness: 0.84,
    roughness: 0.28,
  });

  const cloned = pickHeroModel(heroId);
  if (cloned) {
    const { model, animations, source } = cloned;
    // Soldier already faces the gameplay forward axis; Mixamo Xbot/Michelle need a 180 flip.
    model.rotation.y = source === 'soldier' ? 0 : Math.PI;
    rig.add(model);
    model.updateMatrixWorld(true);

    let staffOrb = null;
    let cape = null;

    if (heroId === 'kaelen') {
      model.scale.setScalar(source === 'soldier' ? 1.04 : 1.14);
      model.updateMatrixWorld(true);

      const steelMat = createMetalArmorMaterial({
        base: '#6d788a',
        highlight: '#c5d0e0',
        crevice: '#2a313c',
        metalness: 0.78,
        roughness: 0.34,
      });
      const crimsonCloth = createFabricMaterial({ base: '#7d1c22', fold: '#450c10', trim: '#e4bf74' });

      if (source === 'soldier') {
        keepOriginalMaterials(model);
      } else {
        skinXbotModel(model, steelMat, goldMat);
        addChestPlate(model, steelMat, goldMat);
        addPauldron(model, 'mixamorigLeftArm', steelMat, -1);
        addPauldron(model, 'mixamorigRightArm', steelMat, 1);
        addGreave(model, 'mixamorigLeftLeg', steelMat);
        addGreave(model, 'mixamorigRightLeg', steelMat);
        addBracer(model, 'mixamorigLeftForeArm', steelMat);
        addBracer(model, 'mixamorigRightForeArm', steelMat);
        addTassets(model, steelMat, goldMat);

        const helm = new THREE.Group();
        const crest = new THREE.Mesh(
          new THREE.CylinderGeometry(0.125, 0.135, 0.18, 16, 1, false, -Math.PI * 0.72, Math.PI * 1.44),
          steelMat
        );
        crest.position.set(0, 0.12, -0.01);
        helm.add(crest);
        const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.22), goldMat);
        ridge.position.set(0, 0.2, 0.01);
        helm.add(ridge);
        attachToBone(model, 'mixamorigHead', helm);
      }

      cape = createFlowingCape(crimsonCloth, 0.52, 0.82);
      mountCapeOnRig(rig, model, cape);

      attachToBone(model, 'mixamorigRightHand', createGreatsword(steelMat, goldMat), [0, 0.08, 0], [Math.PI / 2, 0, 0]);
      attachToBone(model, 'mixamorigLeftForeArm', createKiteShield(steelMat, goldMat, crimsonCloth), [-0.04, 0.16, 0.02], [Math.PI / 2, 0.2, Math.PI / 2]);
    } else if (heroId === 'seraphina') {
      model.scale.setScalar(1.06);
      model.updateMatrixWorld(true);

      const robeMat = createFabricMaterial({ base: '#213f75', fold: '#112242', trim: '#e4bf74', roughness: 0.62 });
      const mantleMat = createFabricMaterial({ base: '#182c52', fold: '#0c172e', trim: '#5ee6ff' });
      if (source === 'michelle') {
        keepOriginalMaterials(model);
      } else {
        skinXbotModel(model, robeMat, goldMat);
      }

      // Circlet + Flowing Hair
      const headGear = new THREE.Group();
      const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.014, 6, 18), goldMat);
      circlet.rotation.x = Math.PI / 2 - 0.15;
      circlet.position.set(0, 0.15, 0);
      headGear.add(circlet);
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.03, 0),
        new THREE.MeshStandardMaterial({ color: 0x6be8ff, emissive: 0x2bbfff, emissiveIntensity: 1.8 })
      );
      gem.position.set(0, 0.16, 0.12);
      headGear.add(gem);
      if (source !== 'michelle') {
        const hair = new THREE.Mesh(
          new THREE.SphereGeometry(0.13, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0x6e2724, roughness: 0.7 })
        );
        hair.position.set(0, 0.04, -0.06);
        hair.scale.set(1.05, 1.15, 1.2);
        headGear.add(hair);
      }
      attachToBone(model, 'mixamorigHead', headGear);

      // Flared battle skirt anchored to Hips
      const skirtGeo = new THREE.CylinderGeometry(0.19, 0.42, 0.78, 14, 1, true, Math.PI * 0.25, Math.PI * 1.5);
      const skirtMat = robeMat.clone();
      skirtMat.side = THREE.DoubleSide;
      const skirt = new THREE.Mesh(skirtGeo, skirtMat);
      skirt.position.y = -0.38;
      skirt.rotation.y = Math.PI;
      attachToBone(model, 'mixamorigHips', skirt);

      cape = createFlowingCape(mantleMat, 0.42, 0.64);
      mountCapeOnRig(rig, model, cape);

      const { staff, orb } = createArcaneStaff(goldMat, 0x5ee6ff);
      staffOrb = orb;
      attachToBone(model, 'mixamorigRightHand', staff, [0, 0.05, 0.04], [Math.PI / 2, 0, 0]);
    } else {
      // Vex
      model.scale.setScalar(source === 'soldier' ? 1.0 : 1.1);
      model.updateMatrixWorld(true);

      const leatherMat = createMetalArmorMaterial({
        base: '#3a4450',
        highlight: '#6a7a88',
        crevice: '#1a2026',
        metalness: 0.28,
        roughness: 0.56,
      });
      const tealCloth = createFabricMaterial({ base: '#1b6152', fold: '#0e3029', trim: '#62e3a8' });
      if (source === 'soldier') {
        keepOriginalMaterials(model);
        tintModelMaterials(model, 0x7d9a90, 0.62, 0.18);
      } else {
        skinXbotModel(model, leatherMat, tealCloth);
      }

      const hood = new THREE.Group();
      const cowl = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.34, 10), tealCloth);
      cowl.position.set(0, 0.16, -0.02);
      cowl.rotation.x = 0.25;
      hood.add(cowl);
      attachToBone(model, 'mixamorigHead', hood);

      cape = createFlowingCape(tealCloth, 0.4, 0.58);
      mountCapeOnRig(rig, model, cape);

      const daggerMat = createMetalArmorMaterial({
        base: '#9cd9cc',
        highlight: '#d6fff6',
        crevice: '#1a3830',
        metalness: 0.88,
        roughness: 0.22,
        emissive: 0x165242,
        emissiveIntensity: 0.6,
      });
      attachToBone(model, 'mixamorigRightHand', createCurvedDagger(daggerMat, goldMat), [0, 0.06, 0], [Math.PI / 2, 0, 0]);
      attachToBone(model, 'mixamorigLeftHand', createCurvedDagger(daggerMat, goldMat), [0, 0.06, 0], [Math.PI / 2, 0, 0]);
    }

    const animCtrl = setupRigAnimations(model, animations);
    const ringColor = heroId === 'kaelen' ? 0xe4bf74 : heroId === 'seraphina' ? 0x5ee6ff : 0x62e3a8;
    const selectionRing = createSelectionRing(ringColor);
    root.add(selectionRing);

    return { root, rig, animCtrl, staffOrb, cape, selectionRing };
  }

  const fallback = createDetailedFallbackRig(heroId);
  rig.add(fallback);
  const selectionRing = createSelectionRing(heroId === 'kaelen' ? 0xe4bf74 : heroId === 'seraphina' ? 0x5ee6ff : 0x62e3a8);
  root.add(selectionRing);
  return {
    root,
    rig,
    animCtrl: null,
    selectionRing,
    leftLeg: fallback.userData.leftLeg,
    rightLeg: fallback.userData.rightLeg,
  };
}

export function createEnemyMesh(kind) {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  if (kind === 'dragon') {
    return createDragonMesh(root, rig);
  }
  if (kind === 'stalker') {
    return createStalkerQuadruped(root, rig);
  }

  const cloned = cloneRiggedHuman('soldier') || cloneRiggedHuman('xbot');
  const configs = {
    thrall: { scale: 0.98, body: '#3e4738', accent: '#20261d', eye: 0x6dff57, tint: 0x8aa07a },
    caster: { scale: 1.02, body: '#4a1b2a', accent: '#210a12', eye: 0xff3b58, tint: 0xb56a78 },
    brute: { scale: 1.28, body: '#3b2b26', accent: '#1f1715', eye: 0xff7b29, tint: 0xa07862 },
  };
  const cfg = configs[kind] || configs.thrall;

  const bodyMat = createMetalArmorMaterial({
    base: cfg.body,
    highlight: '#6b6562',
    crevice: cfg.accent,
    metalness: kind === 'brute' ? 0.65 : 0.3,
    roughness: 0.58,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: cfg.eye,
    emissive: cfg.eye,
    emissiveIntensity: 0.75,
    roughness: 0.4,
  });

  if (cloned) {
    const { model, animations, source } = cloned;
    model.rotation.y = source === 'soldier' ? 0 : Math.PI;
    model.scale.setScalar(cfg.scale);
    rig.add(model);
    model.updateMatrixWorld(true);
    let extraTintMats = [];
    if (source === 'soldier') {
      keepOriginalMaterials(model);
      extraTintMats = tintModelMaterials(model, cfg.tint, 0.64, 0.22);
    } else {
      skinXbotModel(model, bodyMat, jointMat);
      addPauldron(model, 'mixamorigLeftArm', bodyMat, -1);
      addPauldron(model, 'mixamorigRightArm', bodyMat, 1);
    }

    if (kind === 'caster') {
      const robeMat = createFabricMaterial({ base: '#4a192a', fold: '#240913', trim: '#b8324c' });
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.38, 8), robeMat);
      hood.position.set(0, 0.16, -0.02);
      hood.rotation.x = 0.25;
      attachToBone(model, 'mixamorigHead', hood);

      const { staff } = createArcaneStaff(jointMat, cfg.eye);
      attachToBone(model, 'mixamorigRightHand', staff, [0, 0.05, 0.04], [Math.PI / 2, 0, 0]);
    } else if (kind === 'brute') {
      const hornHelm = new THREE.Group();
      for (const sx of [-0.11, 0.11]) {
        const horn = new THREE.Mesh(
          new THREE.ConeGeometry(0.045, 0.28, 6),
          new THREE.MeshStandardMaterial({ color: 0x1a1516, roughness: 0.5 })
        );
        horn.position.set(sx, 0.2, 0);
        horn.rotation.z = -sx * 2.2;
        hornHelm.add(horn);
      }
      attachToBone(model, 'mixamorigHead', hornHelm);

      const axe = new THREE.Group();
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 1.35, 6),
        new THREE.MeshStandardMaterial({ color: 0x2b1d17 })
      );
      shaft.position.y = 0.45;
      axe.add(shaft);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.32), bodyMat);
      head.position.set(0, 0.96, 0.1);
      axe.add(head);
      attachToBone(model, 'mixamorigRightHand', axe, [0, 0.06, 0], [Math.PI / 2, 0, 0]);
    } else {
      const cleaver = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.16), bodyMat);
      cleaver.position.y = 0.36;
      attachToBone(model, 'mixamorigRightHand', cleaver, [0, 0.06, 0], [Math.PI / 2, 0, 0]);
    }

    const animCtrl = setupRigAnimations(model, animations);
    const selectionRing = createSelectionRing(0xd93848);
    selectionRing.visible = false;
    root.add(selectionRing);
    const tintMats = extraTintMats.length ? extraTintMats : collectCloneMaterials(model);
    return {
      root,
      rig,
      animCtrl,
      selectionRing,
      bodyMat: tintMats[0] || bodyMat,
      extraTintMats: tintMats.slice(1),
      baseColor: 0xffffff,
    };
  }

  const fallback = createDetailedFallbackRig(kind);
  fallback.scale.setScalar(kind === 'brute' ? 1.28 : 1);
  rig.add(fallback);
  const selectionRing = createSelectionRing(0xd93848);
  selectionRing.visible = false;
  root.add(selectionRing);
  return {
    root,
    rig,
    animCtrl: null,
    leftLeg: fallback.userData.leftLeg,
    rightLeg: fallback.userData.rightLeg,
    selectionRing,
    bodyMat,
    baseColor: 0xffffff,
  };
}

function createStalkerQuadruped(root, rig) {
  const bodyMat = createMetalArmorMaterial({
    base: '#31233d',
    highlight: '#5a3d6e',
    crevice: '#140c1a',
    metalness: 0.25,
    roughness: 0.52,
  });

  // Tapered organic hound torso via LatheGeometry
  const torsoPts = [
    new THREE.Vector2(0.01, -0.62),
    new THREE.Vector2(0.28, -0.35),
    new THREE.Vector2(0.22, 0.08),
    new THREE.Vector2(0.32, 0.42),
    new THREE.Vector2(0.18, 0.68),
    new THREE.Vector2(0.01, 0.75),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 10), bodyMat);
  torso.rotation.x = -Math.PI / 2;
  torso.position.set(0, 0.68, 0);
  torso.castShadow = true;
  rig.add(torso);

  const spineMat = new THREE.MeshStandardMaterial({ color: 0xff3b6e, emissive: 0xb51845, emissiveIntensity: 1.4 });
  for (let i = 0; i < 4; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.24 - i * 0.025, 5), spineMat);
    spike.position.set(0, 0.95, -0.28 + i * 0.22);
    spike.rotation.x = 0.35;
    rig.add(spike);
  }

  // Sculpted hound skull + tapered snout
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), bodyMat);
  skull.scale.set(0.85, 0.8, 1.35);
  skull.position.set(0, 0.84, -0.72);
  skull.castShadow = true;
  rig.add(skull);

  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 7), bodyMat);
  snout.rotation.x = -Math.PI / 2;
  snout.position.set(0, 0.8, -0.96);
  rig.add(snout);

  for (const sx of [-0.085, 0.085]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), spineMat);
    eye.position.set(sx, 0.9, -0.88);
    rig.add(eye);
  }

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.9, 6), bodyMat);
  tail.rotation.x = Math.PI / 2 + 0.32;
  tail.position.set(0, 0.72, 0.85);
  rig.add(tail);

  const makePawLeg = (x, z) => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.58, z);
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.045, 0.58, 7), bodyMat);
    limb.position.y = -0.28;
    limb.castShadow = true;
    leg.add(limb);
    return leg;
  };
  const leftLeg = makePawLeg(-0.22, -0.36);
  const rightLeg = makePawLeg(0.22, -0.36);
  const backLeftLeg = makePawLeg(-0.22, 0.36);
  const backRightLeg = makePawLeg(0.22, 0.36);
  rig.add(leftLeg, rightLeg, backLeftLeg, backRightLeg);

  const selectionRing = createSelectionRing(0xd93848);
  selectionRing.visible = false;
  root.add(selectionRing);

  return {
    root,
    rig,
    leftLeg,
    rightLeg,
    backLeftLeg,
    backRightLeg,
    selectionRing,
    bodyMat,
    baseColor: 0xffffff,
  };
}

function createDragonMesh(root, rig) {
  const scaleMat = createDragonScaleMaterial();
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x171012, roughness: 0.45, metalness: 0.35 });
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xff6b24,
    emissive: 0xff420a,
    emissiveIntensity: 1.9,
  });

  // Tapered organic dragon body via LatheGeometry
  const bodyPts = [
    new THREE.Vector2(0.01, -2.1),
    new THREE.Vector2(0.95, -1.5),
    new THREE.Vector2(1.45, -0.2),
    new THREE.Vector2(1.15, 1.3),
    new THREE.Vector2(0.68, 2.2),
    new THREE.Vector2(0.01, 2.45),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 12), scaleMat);
  body.rotation.x = -Math.PI / 2;
  body.scale.set(1.05, 1.0, 0.85);
  body.position.set(0, 2.05, 0.1);
  body.castShadow = true;
  rig.add(body);

  // Glowing Molten Heart Core
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), emberMat);
  core.position.set(0, 1.85, -1.65);
  rig.add(core);
  const coreGlow = createGlowSprite('#ff551a', 2.1, 0.55);
  coreGlow.position.copy(core.position);
  rig.add(coreGlow);

  // Articulated S-Curved Neck
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 2.65, -1.8);
  rig.add(neckGroup);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.9, -0.65),
    new THREE.Vector3(0, 1.95, -1.45),
  ]);
  const neckMesh = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 12, 0.55, 8, false), scaleMat);
  neckMesh.castShadow = true;
  neckGroup.add(neckMesh);

  for (let i = 0; i < 4; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.52, 5), hornMat);
    spike.position.set(0, 0.55 + i * 0.45, -0.05 - i * 0.34);
    spike.rotation.x = -0.3;
    neckGroup.add(spike);
  }

  // Sculpted Angular Dragon Head + Hinged Lower Jaw
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 2.05, -1.6);
  neckGroup.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.68, 10, 8), scaleMat);
  cranium.scale.set(0.85, 0.65, 1.25);
  cranium.position.set(0, 0.2, -0.2);
  cranium.castShadow = true;
  headGroup.add(cranium);

  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.4, 7), scaleMat);
  snout.rotation.x = -Math.PI / 2;
  snout.position.set(0, 0.14, -1.1);
  snout.castShadow = true;
  headGroup.add(snout);

  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.08, -0.35);
  const jawMesh = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.25, 6), scaleMat);
  jawMesh.rotation.x = -Math.PI / 2;
  jawMesh.scale.set(1, 0.45, 1);
  jawMesh.position.set(0, -0.08, -0.65);
  jawGroup.add(jawMesh);
  headGroup.add(jawGroup);

  for (const sx of [-1, 1]) {
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.38, 0.45, -0.15),
      new THREE.Vector3(sx * 0.72, 1.0, 0.45),
      new THREE.Vector3(sx * 0.95, 1.35, 1.15),
    ]);
    const horn = new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 10, 0.1, 6, false), hornMat);
    horn.castShadow = true;
    headGroup.add(horn);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), emberMat);
    eye.position.set(sx * 0.4, 0.28, -0.78);
    headGroup.add(eye);
  }

  for (const sx of [-1.2, 1.2]) {
    const fLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 1.9, 8), scaleMat);
    fLeg.position.set(sx, 0.95, -0.8);
    fLeg.castShadow = true;
    rig.add(fLeg);

    const hLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.26, 1.9, 8), scaleMat);
    hLeg.position.set(sx * 0.92, 0.95, 1.45);
    hLeg.castShadow = true;
    rig.add(hLeg);
  }

  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 1.75, 2.2);
  const tailSeg1 = new THREE.Mesh(new THREE.ConeGeometry(0.68, 4.4, 8), scaleMat);
  tailSeg1.rotation.x = Math.PI / 2 + 0.16;
  tailSeg1.position.set(0, -0.25, 2.0);
  tailSeg1.castShadow = true;
  tailGroup.add(tailSeg1);
  const tailSpade = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), hornMat);
  tailSpade.scale.set(1.2, 0.25, 1.6);
  tailSpade.position.set(0, -0.58, 4.15);
  tailGroup.add(tailSpade);
  rig.add(tailGroup);

  const membraneMat = new THREE.MeshStandardMaterial({
    color: 0x451b1e,
    emissive: 0x3b0c06,
    emissiveIntensity: 0.55,
    roughness: 0.68,
    side: THREE.DoubleSide,
  });

  function makeWing(side) {
    const wing = new THREE.Group();
    wing.position.set(side * 1.15, 2.95, -0.45);

    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.lineTo(side * 2.4, 1.45);
    wingShape.lineTo(side * 5.1, 0.85);
    wingShape.quadraticCurveTo(side * 4.2, -0.45, side * 3.8, -1.55);
    wingShape.quadraticCurveTo(side * 2.6, -0.85, side * 2.2, -1.65);
    wingShape.quadraticCurveTo(side * 1.1, -0.95, 0.0, -1.35);
    wingShape.closePath();

    const web = new THREE.Mesh(new THREE.ShapeGeometry(wingShape), membraneMat);
    web.rotation.x = -Math.PI / 2 + 0.35;
    web.castShadow = true;
    wing.add(web);

    const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.07, 5.2, 7), hornMat);
    spar.rotation.z = -side * (Math.PI / 2 - 0.18);
    spar.position.set(side * 2.5, 0.55, -0.4);
    wing.add(spar);

    return wing;
  }

  const leftWing = makeWing(-1);
  const rightWing = makeWing(1);
  rig.add(leftWing, rightWing);

  const selectionRing = createSelectionRing(0xff5522);
  selectionRing.scale.setScalar(3.4);
  selectionRing.visible = false;
  root.add(selectionRing);

  return {
    root,
    rig,
    leftWing,
    rightWing,
    neckGroup,
    jawGroup,
    tailGroup,
    selectionRing,
    bodyMat: scaleMat,
    baseColor: 0xffffff,
  };
}
