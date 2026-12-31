import * as THREE from 'three';
import { createStonePBRTextures, createFabricMaterial, createGlowSprite } from './materials.js';

export class WorldMap {
  constructor(scene, lighting) {
    this.scene = scene;
    this.lighting = lighting;
    this.obstacles = []; // { x, z, radius }
    this.gates = {};
    this.walkableMeshes = [];
    this.cameraBlockers = [];

    this._buildZones();
    this._buildDecorations();
  }

  _blockCamera(mesh) {
    this.cameraBlockers.push(mesh);
    return mesh;
  }

  _addBoxFloor(x, z, w, d, color, texRepeat = [4, 4], stoneTint = '#262b36', accentTint = '#424b5e') {
    const tex = createStonePBRTextures(stoneTint, '#1a1612', accentTint, texRepeat);
    const geo = new THREE.BoxGeometry(w, 1.2, d);
    const mat = new THREE.MeshPhysicalMaterial({
      map: tex.map,
      normalMap: tex.normalMap,
      roughnessMap: tex.roughnessMap,
      color,
      roughness: 0.78,
      metalness: 0.08,
      clearcoat: 0.22,
      clearcoatRoughness: 0.48,
      envMapIntensity: 0.95,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, -0.6, z);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.walkableMeshes.push(mesh);
    this._scatterGroundDetail(x, z, w, d, accentTint);
    return mesh;
  }

  _scatterGroundDetail(x, z, w, d, tint = '#424b5e') {
    const rubbleMat = new THREE.MeshStandardMaterial({
      color: tint,
      roughness: 0.94,
      metalness: 0.04,
    });
    const mossMat = new THREE.MeshStandardMaterial({
      color: 0x2a3328,
      roughness: 0.96,
      metalness: 0.02,
    });
    const count = Math.max(8, Math.floor((w * d) / 72));
    for (let i = 0; i < count; i++) {
      const px = x + (Math.random() - 0.5) * (w - 1.6);
      const pz = z + (Math.random() - 0.5) * (d - 1.6);
      const useMoss = Math.random() < 0.28;
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.07 + Math.random() * 0.12, 0),
        useMoss ? mossMat : rubbleMat
      );
      rock.position.set(px, 0.04, pz);
      rock.rotation.set(Math.random(), Math.random() * Math.PI, Math.random() * 0.4);
      rock.scale.set(0.9 + Math.random() * 0.5, 0.28 + Math.random() * 0.22, 0.8 + Math.random() * 0.45);
      rock.receiveShadow = true;
      rock.castShadow = false;
      this.scene.add(rock);
    }
  }

  _addSupplyCrates(x, z) {
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3b24, roughness: 0.86 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.55, roughness: 0.45 });
    const offsets = [
      [0, 0, 0.72, 0.1],
      [0.78, 0.08, 0.58, -0.2],
      [0.28, 0.7, 0.5, 0.35],
    ];
    for (const [ox, oy, size, rot] of offsets) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), wood);
      crate.position.set(x + ox, size / 2 + oy, z);
      crate.rotation.y = rot;
      crate.castShadow = true;
      crate.receiveShadow = true;
      this.scene.add(crate);
      const band = new THREE.Mesh(new THREE.BoxGeometry(size + 0.02, 0.06, size + 0.02), iron);
      band.position.copy(crate.position);
      band.rotation.y = rot;
      this.scene.add(band);
    }
    this.obstacles.push({ x, z, radius: 1.15 });
  }

  _addBrokenColumn(x, z) {
    const tex = createStonePBRTextures('#4a453c', '#1b1814', '#6a6256', [1, 2]);
    const stone = new THREE.MeshStandardMaterial({
      map: tex.map,
      normalMap: tex.normalMap,
      roughnessMap: tex.roughnessMap,
      roughness: 0.86,
      envMapIntensity: 0.8,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.84, 0.42, 12), stone);
    base.position.set(x, 0.21, z);
    base.castShadow = true;
    this.scene.add(base);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 1.55, 12), stone);
    shaft.position.set(x + 0.15, 0.95, z - 0.08);
    shaft.rotation.z = 0.18;
    shaft.castShadow = true;
    this.scene.add(shaft);
    const fallen = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 1.8, 10), stone);
    fallen.rotation.z = Math.PI / 2.15;
    fallen.position.set(x + 1.15, 0.38, z + 0.35);
    fallen.castShadow = true;
    this.scene.add(fallen);
    this.obstacles.push({ x, z, radius: 0.95 });
  }

  _addMerlon(x, y, z, mat) {
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.38), mat);
    merlon.position.set(x, y, z);
    merlon.castShadow = true;
    this.scene.add(merlon);
  }

  _addBrazier(x, z, color = 0xff7722) {
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2d36, roughness: 0.65, metalness: 0.55 });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 1.1, 8), ironMat);
    pedestal.position.set(x, 0.55, z);
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    this.scene.add(pedestal);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.38, 0.35, 8), ironMat);
    bowl.position.set(x, 1.22, z);
    bowl.castShadow = true;
    this.scene.add(bowl);

    const flameMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 3.6,
      roughness: 0.2,
    });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 6), flameMat);
    flame.position.set(x, 1.62, z);
    this.scene.add(flame);

    const hex = `#${new THREE.Color(color).getHexString()}`;
    const halo = createGlowSprite(hex, 1.55, 0.38);
    halo.position.set(x, 1.72, z);
    this.scene.add(halo);

    this.lighting.addFlickerLight(x, 2.2, z, color, 4.2, 18);
    this.obstacles.push({ x, z, radius: 0.68 });
  }

  _addPillar(x, z, height = 5.5, radius = 0.95) {
    const tex = createStonePBRTextures('#373b47', '#13151b', '#525869', [2, 3]);
    const stoneMat = new THREE.MeshStandardMaterial({
      map: tex.map,
      normalMap: tex.normalMap,
      roughnessMap: tex.roughnessMap,
      roughness: 0.82,
      metalness: 0.08,
      envMapIntensity: 0.85,
    });

    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.86, radius, height, 18), stoneMat);
    mesh.position.set(x, height / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this._blockCamera(mesh);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.25, radius * 1.35, 0.55, 16), stoneMat);
    plinth.position.set(x, 0.3, z);
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    const capital = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.2, radius * 1.05, 0.42, 16), stoneMat);
    capital.position.set(x, height - 0.25, z);
    capital.castShadow = true;
    this.scene.add(capital);

    this.obstacles.push({ x, z, radius: radius + 0.25 });
  }

  _addTwistedTree(x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const barkMat = new THREE.MeshStandardMaterial({ color: 0x2a221e, roughness: 0.95 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.58, 3.9, 7), barkMat);
    trunk.position.y = 1.95;
    trunk.rotation.z = (Math.random() - 0.5) * 0.16;
    trunk.castShadow = true;
    group.add(trunk);

    const crownMat = new THREE.MeshStandardMaterial({ color: 0x1a2e33, roughness: 0.88 });
    const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 1), crownMat);
    c1.position.set(0, 4.3, 0);
    c1.castShadow = true;
    group.add(c1);

    const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.25, 0), crownMat);
    c2.position.set(0.95, 3.45, -0.5);
    c2.castShadow = true;
    group.add(c2);

    const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), crownMat);
    c3.position.set(-0.85, 3.6, 0.55);
    c3.castShadow = true;
    group.add(c3);

    this.scene.add(group);
    this.obstacles.push({ x, z, radius: 0.85 });
  }

  _addWardenBanner(x, z, color = '#7d1c22') {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a2d24, roughness: 0.7 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 4.2, 6), poleMat);
    pole.position.set(x, 2.1, z);
    this.scene.add(pole);

    const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 6), poleMat);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(x, 3.9, z);
    this.scene.add(cross);

    const clothMat = createFabricMaterial({ base: color, fold: '#1b080b', trim: '#e4bf74' });
    clothMat.side = THREE.DoubleSide;
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.5), clothMat);
    banner.position.set(x, 2.6, z + 0.05);
    banner.castShadow = true;
    this.scene.add(banner);
  }

  _addGate(id, z, width = 9.5) {
    const archGroup = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2b2e37, roughness: 0.88 });

    const leftTower = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.55, 6.4, 14), wallMat);
    leftTower.position.set(-width / 2 - 1.4, 3.2, z);
    leftTower.castShadow = true;
    archGroup.add(leftTower);
    this._blockCamera(leftTower);

    const rightTower = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.55, 6.4, 14), wallMat);
    rightTower.position.set(width / 2 + 1.4, 3.2, z);
    rightTower.castShadow = true;
    archGroup.add(rightTower);
    this._blockCamera(rightTower);

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(width + 3.2, 1.15, 1.8), wallMat);
    lintel.position.set(0, 5.85, z);
    lintel.castShadow = true;
    archGroup.add(lintel);
    this._blockCamera(lintel);

    const arch = new THREE.Mesh(new THREE.TorusGeometry(width * 0.42, 0.28, 8, 18, Math.PI), wallMat);
    arch.position.set(0, 4.55, z);
    arch.rotation.z = Math.PI;
    archGroup.add(arch);

    for (const sx of [-width / 2 - 1.4, width / 2 + 1.4]) {
      for (let a = 0; a < 6; a++) {
        const ang = (a / 6) * Math.PI * 2;
        this._addMerlon(sx + Math.cos(ang) * 1.15, 6.55, z + Math.sin(ang) * 1.15, wallMat);
      }
    }

    const barsGroup = new THREE.Group();
    barsGroup.position.set(0, 0, z);
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x1a1c22,
      metalness: 0.7,
      roughness: 0.4,
    });
    for (let bx = -width / 2 + 0.6; bx <= width / 2 - 0.6; bx += 0.9) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.0, 6), ironMat);
      bar.position.set(bx, 2.5, 0);
      barsGroup.add(bar);
    }
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.25, 0.25), ironMat);
    crossBar.position.set(0, 2.2, 0);
    barsGroup.add(crossBar);

    archGroup.add(barsGroup);
    this.scene.add(archGroup);

    this.gates[id] = {
      z,
      bars: barsGroup,
      open: false,
      progress: 0,
    };
  }

  _buildZones() {
    const abyss = new THREE.Mesh(
      new THREE.CircleGeometry(92, 40),
      new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.96, metalness: 0.04 })
    );
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.set(0, -1.35, -46);
    abyss.receiveShadow = true;
    this.scene.add(abyss);

    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.94 });
    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(38, 46, 8, 28, 1, true), cliffMat);
    cliff.position.set(0, -5.2, -46);
    this.scene.add(cliff);

    // Act I: Outer Courtyard (x: -16..16, z: 24..46)
    this._addBoxFloor(0, 35, 32, 22, 0xc8c0b4, [7, 5], '#4a453c', '#6a6256');

    // Act I: Ruined Bridge (x: -5.2..5.2, z: 8..24)
    this._addBoxFloor(0, 16, 10.4, 16, 0xcfc6ba, [3, 4], '#4c463e', '#6d6458');

    // Act II: Lyrium Crystal Glade (x: -22..22, z: -48..8)
    this._addBoxFloor(0, -20, 44, 56, 0xb7c4b8, [10, 12], '#2c3832', '#46564c');

    // Act III: Sanctum & Camp (x: -18..18, z: -88..-48)
    this._addBoxFloor(0, -68, 36, 40, 0xc4b6c0, [8, 9], '#3a3140', '#56485c');

    // Act IV: Dragon Courtyard Arena (x: -24..24, z: -138..-88)
    this._addBoxFloor(0, -113, 48, 50, 0xc9b3a8, [10, 10], '#43332e', '#5e4740');

    // Arena center scorched ritual ring
    const ritualRing = new THREE.Mesh(
      new THREE.RingGeometry(11.5, 12.4, 48),
      new THREE.MeshBasicMaterial({ color: 0x6b2218, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
    );
    ritualRing.rotation.x = -Math.PI / 2;
    ritualRing.position.set(0, 0.03, -114);
    this.scene.add(ritualRing);

    // Gates separating Acts
    this._addGate('gate1', 8, 9.6);
    this._addGate('gate2', -88, 11);
  }

  _buildDecorations() {
    // Courtyard curtain walls
    const wallTex = createStonePBRTextures('#3d3a34', '#1b1814', '#5a5348', [2, 6]);
    const curtainMat = new THREE.MeshStandardMaterial({
      map: wallTex.map,
      normalMap: wallTex.normalMap,
      roughnessMap: wallTex.roughnessMap,
      color: 0xb7b0a4,
      roughness: 0.86,
      envMapIntensity: 0.8,
    });
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.35, 4.1, 20.4), curtainMat);
      wall.position.set(side * 15.4, 2.05, 35);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);
      this._blockCamera(wall);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 20.6), curtainMat);
      cap.position.set(side * 15.4, 4.18, 35);
      cap.castShadow = true;
      this.scene.add(cap);
      for (let z = 26; z <= 44; z += 2.2) {
        this._addMerlon(side * 15.4, 4.42, z, curtainMat);
      }
      for (const bz of [28.5, 35, 41.5]) {
        const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.4, 1.15), curtainMat);
        buttress.position.set(side * 14.55, 1.7, bz);
        buttress.castShadow = true;
        this.scene.add(buttress);
      }
    }

    // Act I Braziers, Banners & Walls
    this._addBrazier(-6.5, 38);
    this._addBrazier(6.5, 38);
    this._addWardenBanner(-10.5, 32, '#7d1c22');
    this._addWardenBanner(10.5, 32, '#7d1c22');
    this._addSupplyCrates(-12.2, 41.2);
    this._addSupplyCrates(12.4, 28.6);
    this._addBrokenColumn(-13.1, 29.4);
    this._addBrokenColumn(13.0, 42.2);
    this._addBrazier(-4.2, 22);
    this._addBrazier(4.2, 22);
    this._addBrazier(-4.2, 10);
    this._addBrazier(4.2, 10);
    this._addWardenBanner(-7.2, 9.5, '#1f3a6d');
    this._addWardenBanner(7.2, 9.5, '#1f3a6d');

    // Glowing Lyrium fissure lines in Act II floor
    const veinMat = new THREE.MeshBasicMaterial({ color: 0x3bd4ff, transparent: true, opacity: 0.55 });
    for (const [vx, vz, len, rot] of [
      [-5, -14, 14, 0.35],
      [6, -24, 16, -0.4],
      [-4, -36, 12, 0.25],
    ]) {
      const vein = new THREE.Mesh(new THREE.PlaneGeometry(0.26, len), veinMat);
      vein.rotation.x = -Math.PI / 2;
      vein.rotation.z = rot;
      vein.position.set(vx, 0.02, vz);
      this.scene.add(vein);
    }

    // Sanctum & Arena Banners
    this._addWardenBanner(-8.5, -86.5, '#6b1220');
    this._addWardenBanner(8.5, -86.5, '#6b1220');

    // Low battlements along bridge edges
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2c2f38, roughness: 0.9 });
    for (const side of [-1, 1]) {
      for (let z = 11; z <= 23; z += 4) {
        const block = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.05, 2.2), wallMat);
        this._addMerlon(side * 5.0, 1.28, z, wallMat);
        block.position.set(side * 5.0, 0.57, z);
        block.castShadow = true;
        this.scene.add(block);
      }
    }

    // Act II Trees, Pillars & Lyrium ambience
    const trees = [
      [-15, -4], [15, -6], [-17, -22], [17, -24],
      [-15, -38], [16, -40], [-10, -44], [11, -43],
    ];
    for (const [tx, tz] of trees) {
      this._addTwistedTree(tx, tz);
    }
    this._addBrazier(-6.5, -2, 0x3bd4ff);
    this._addBrazier(6.5, -2, 0x3bd4ff);
    this._addBrazier(-6.5, -42, 0x3bd4ff);
    this._addBrazier(6.5, -42, 0x3bd4ff);

    // Act III Sanctum Pillars & Braziers
    this._addPillar(-11, -56, 5.8, 0.95);
    this._addPillar(11, -56, 5.8, 0.95);
    this._addPillar(-11, -74, 5.8, 0.95);
    this._addPillar(11, -74, 5.8, 0.95);
    this._addBrazier(-5.5, -66, 0xff5a2c);
    this._addBrazier(5.5, -66, 0xff5a2c);
    this._addBrazier(-6.5, -86, 0xff3b3b);
    this._addBrazier(6.5, -86, 0xff3b3b);

    // Act IV Boss Arena Pillars & Perimeter Braziers
    this._addPillar(-11, -104, 6.8, 1.15);
    this._addPillar(11, -104, 6.8, 1.15);
    this._addPillar(-11, -124, 6.8, 1.15);
    this._addPillar(11, -124, 6.8, 1.15);
    this._addBrazier(-19, -98, 0xff551a);
    this._addBrazier(19, -98, 0xff551a);
    this._addBrazier(-19, -128, 0xff551a);
    this._addBrazier(19, -128, 0xff551a);

    this._addPuddles();
  }

  _addPuddles() {
    const puddleMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c1016,
      metalness: 0.7,
      roughness: 0.18,
      clearcoat: 0.4,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.85,
      transparent: true,
      opacity: 0.48,
    });
    const spots = [
      [-4.2, 36.4, 1.5],
      [5.6, 33.1, 1.15],
      [-1.4, 18.2, 0.95],
      [3.8, -12.5, 1.35],
      [-6.2, -28.4, 1.2],
      [2.2, -64.5, 1.4],
      [-3.5, -110.2, 1.7],
    ];
    for (const [x, z, r] of spots) {
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(r, 20), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(x, 0.035, z);
      puddle.receiveShadow = true;
      this.scene.add(puddle);
    }
  }

  openGate(id) {
    const g = this.gates[id];
    if (g) g.open = true;
  }

  resetGates() {
    for (const g of Object.values(this.gates)) {
      g.open = false;
      g.progress = 0;
      g.bars.position.y = 0;
    }
  }

  update(dt) {
    for (const g of Object.values(this.gates)) {
      if (g.open && g.progress < 1) {
        g.progress = Math.min(1, g.progress + dt * 0.9);
        g.bars.position.y = g.progress * 4.7;
      }
    }
  }

  clampPosition(x, z, radius = 0.55, stateFlags = null) {
    const gate1Open = stateFlags ? stateFlags.gate1Open : false;
    const gate2Open = stateFlags ? stateFlags.gate2Open : false;

    const zones = [
      { xMin: -14.8, xMax: 14.8, zMin: 24.0, zMax: 44.5 },   // Act I Courtyard
      { xMin: -4.2, xMax: 4.2, zMin: 8.8, zMax: 24.5 },      // Act I Bridge
    ];
    if (gate1Open) {
      zones.push({ xMin: -20.5, xMax: 20.5, zMin: -48.0, zMax: 9.0 });   // Act II Glade
      zones.push({ xMin: -16.5, xMax: 16.5, zMin: -87.2, zMax: -47.5 }); // Act III Sanctum
    }
    if (gate2Open) {
      zones.push({ xMin: -22.5, xMax: 22.5, zMin: -136.5, zMax: -87.0 }); // Act IV Arena
    }

    // Closest point across the union of unlocked rectangular zones (prevents doorway snapping)
    let nx = x;
    let nz = z;
    let bestDistSq = Infinity;
    for (const r of zones) {
      const cx = THREE.MathUtils.clamp(x, r.xMin, r.xMax);
      const cz = THREE.MathUtils.clamp(z, r.zMin, r.zMax);
      const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        nx = cx;
        nz = cz;
        if (dSq === 0) break;
      }
    }

    // Push out of circular pillars / braziers
    for (const obs of this.obstacles) {
      const dx = nx - obs.x;
      const dz = nz - obs.z;
      const minDist = obs.radius + radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const push = (minDist - dist) / dist;
        nx += dx * push;
        nz += dz * push;
      }
    }

    return { x: nx, z: nz };
  }
}
