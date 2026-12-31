import * as THREE from 'three';
import { createMetalArmorMaterial, createFabricMaterial, createGlowSprite } from './materials.js';
import { cloneRiggedHuman } from '../entities/modelLoader.js';

export function createInteractiveProps(scene, lighting) {
  const interactables = [];

  // 1. Dying Knight (Ser Gareth) at Bridge End
  const knightGroup = new THREE.Group();
  knightGroup.position.set(3.8, 0, 12.2);

  const knightSteel = createMetalArmorMaterial({
    base: '#647082',
    highlight: '#a6b3c7',
    crevice: '#222833',
    metalness: 0.8,
    roughness: 0.3,
  });
  const knightCloth = createFabricMaterial({ base: '#6e2028', fold: '#3a0d12', trim: '#e4bf74' });

  const riggedKnight = cloneRiggedHuman();
  if (riggedKnight) {
    const kModel = riggedKnight.model;
    kModel.scale.setScalar(1.04);
    kModel.rotation.set(0.38, -0.5, 0);
    kModel.position.set(0, -0.22, 0);
    kModel.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.material = o.name.toLowerCase().includes('joint') ? knightCloth : knightSteel;
    });
    knightGroup.add(kModel);
  } else {
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.7, 6, 10), knightSteel);
    torso.position.y = 0.55;
    torso.rotation.z = -0.35;
    knightGroup.add(torso);
  }

  // Planted sword beside Gareth
  const plantedBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.15, 0.12), knightSteel);
  plantedBlade.position.set(-0.62, 0.55, 0.15);
  plantedBlade.rotation.z = 0.12;
  knightGroup.add(plantedBlade);

  const knightBeacon = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.02, 28),
    new THREE.MeshBasicMaterial({ color: 0xf2ca6b, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  knightBeacon.rotation.x = -Math.PI / 2;
  knightBeacon.position.y = 0.05;
  knightGroup.add(knightBeacon);

  scene.add(knightGroup);
  interactables.push({
    id: 'knight',
    type: 'npc',
    label: 'Ser Gareth (Cavaler Rănit)',
    position: knightGroup.position,
    radius: 2.8,
    used: false,
    mesh: knightGroup,
    beacon: knightBeacon,
  });

  // 2. Campfire in Act III
  const campGroup = new THREE.Group();
  campGroup.position.set(-7.5, 0, -58);

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3b3e47, roughness: 0.9 });
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), stoneMat);
    stone.position.set(Math.cos(ang) * 0.85, 0.16, Math.sin(ang) * 0.85);
    stone.castShadow = true;
    campGroup.add(stone);
  }

  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xff7722,
    emissive: 0xff5500,
    emissiveIntensity: 2.5,
    roughness: 0.3,
  });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.15, 7), flameMat);
  flame.position.y = 0.65;
  campGroup.add(flame);

  const campGlow = createGlowSprite('#ff8c33', 1.85, 0.42);
  campGlow.position.set(0, 0.95, 0);
  campGroup.add(campGlow);

  const campBeacon = new THREE.Mesh(
    new THREE.RingGeometry(1.4, 1.6, 28),
    new THREE.MeshBasicMaterial({ color: 0xffa84d, side: THREE.DoubleSide, transparent: true, opacity: 0.6 })
  );
  campBeacon.rotation.x = -Math.PI / 2;
  campBeacon.position.y = 0.04;
  campGroup.add(campBeacon);

  lighting.addFlickerLight(-7.5, 1.4, -58, 0xff7d29, 5.2, 18);
  scene.add(campGroup);
  interactables.push({
    id: 'campfire',
    type: 'camp',
    label: 'Focul de Tabără (Odihnă & Talente)',
    position: campGroup.position,
    radius: 3.4,
    used: false,
    mesh: campGroup,
    flame,
    beacon: campBeacon,
  });

  // 3. Forbidden Blood Altar in Act III
  const altarGroup = new THREE.Group();
  altarGroup.position.set(0, 0, -75);

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.8, 0.5, 6),
    new THREE.MeshStandardMaterial({ color: 0x1c1821, roughness: 0.7 })
  );
  plinth.position.y = 0.25;
  plinth.receiveShadow = true;
  altarGroup.add(plinth);

  const obelisk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.75, 2.3, 6),
    new THREE.MeshStandardMaterial({ color: 0x221b26, roughness: 0.55 })
  );
  obelisk.position.y = 1.6;
  obelisk.castShadow = true;
  altarGroup.add(obelisk);

  const bloodShard = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.48, 0),
    new THREE.MeshStandardMaterial({
      color: 0xff1e3d,
      emissive: 0xd90b2c,
      emissiveIntensity: 2.6,
      roughness: 0.2,
    })
  );
  bloodShard.position.y = 3.25;
  altarGroup.add(bloodShard);

  const bloodGlow = createGlowSprite('#ff2244', 1.75, 0.45);
  bloodGlow.position.y = 3.25;
  altarGroup.add(bloodGlow);

  const altarRing = new THREE.Mesh(
    new THREE.RingGeometry(2.1, 2.35, 32),
    new THREE.MeshBasicMaterial({ color: 0xff3050, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  altarRing.rotation.x = -Math.PI / 2;
  altarRing.position.y = 0.05;
  altarGroup.add(altarRing);

  const altarLight = lighting.addFlickerLight(0, 3.3, -75, 0xff2244, 4.5, 16);
  scene.add(altarGroup);
  interactables.push({
    id: 'altar',
    type: 'altar',
    label: 'Altarul Sângelui',
    position: altarGroup.position,
    radius: 3.6,
    used: false,
    mesh: altarGroup,
    shard: bloodShard,
    beacon: altarRing,
    light: altarLight,
  });

  // 4. Volatile Lyrium Crystals (Combat Interactive Explosives!)
  const crystalPositions = [
    new THREE.Vector3(-8.5, 0, -10),
    new THREE.Vector3(9.0, 0, -31),
    new THREE.Vector3(-11.0, 0, -108),
    new THREE.Vector3(11.0, 0, -118),
  ];

  const crystals = crystalPositions.map((pos, idx) => {
    const group = new THREE.Group();
    group.position.copy(pos);

    const base = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.9, 0),
      new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.9 })
    );
    base.scale.set(1.2, 0.55, 1.2);
    base.position.y = 0.25;
    group.add(base);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x5be3ff,
      emissive: 0x1eb8ff,
      emissiveIntensity: 2.3,
      roughness: 0.15,
      metalness: 0.2,
    });

    for (let k = 0; k < 3; k++) {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.28 + k * 0.05, 1.6 - k * 0.25, 5), crystalMat);
      shard.position.set((k - 1) * 0.3, 0.95, (k % 2 === 0 ? 0.15 : -0.15));
      shard.rotation.z = (k - 1) * 0.28;
      shard.rotation.x = (k === 1 ? 0.15 : -0.18);
      shard.castShadow = true;
      group.add(shard);
    }

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.28, 24),
      new THREE.MeshBasicMaterial({ color: 0x4ee2ff, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    group.add(ring);

    const crystalGlow = createGlowSprite('#4ee2ff', 1.8, 0.42);
    crystalGlow.position.y = 1.25;
    group.add(crystalGlow);

    const light = lighting.addFlickerLight(pos.x, 1.5, pos.z, 0x3bd4ff, 3.4, 12);
    scene.add(group);

    return {
      id: `lyrium_${idx}`,
      type: 'lyrium',
      label: 'Cristal Instabil de Lyrium (Click: Detonează)',
      position: group.position,
      radius: 1.5,
      detonated: false,
      mesh: group,
      light,
    };
  });

  return { interactables, crystals };
}
