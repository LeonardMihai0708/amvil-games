import * as THREE from 'three';
import { createGlowSprite } from './materials.js';

function createNightSkyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#05070e');
  grad.addColorStop(0.38, '#0d1526');
  grad.addColorStop(0.68, '#1a2438');
  grad.addColorStop(0.86, '#2a241c');
  grad.addColorStop(1, '#3a2a20');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  const nebula = ctx.createRadialGradient(720, 120, 20, 720, 120, 220);
  nebula.addColorStop(0, 'rgba(90,120,190,0.18)');
  nebula.addColorStop(1, 'rgba(90,120,190,0)');
  ctx.fillStyle = nebula;
  ctx.fillRect(0, 0, 1024, 512);

  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 340;
    const r = Math.random() < 0.08 ? 1.6 : 0.7;
    const a = 0.35 + Math.random() * 0.65;
    ctx.fillStyle = `rgba(220,230,255,${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class WorldLighting {
  constructor(scene) {
    this.scene = scene;
    this.flickerLights = [];
    this.time = 0;

    scene.background = new THREE.Color(0x070910);
    scene.fog = new THREE.FogExp2(0x10151e, 0.0105);

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(190, 32, 20),
      new THREE.MeshBasicMaterial({
        map: createNightSkyTexture(),
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      })
    );
    scene.add(this.sky);

    this.moon = new THREE.Mesh(
      new THREE.SphereGeometry(5.4, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0xeaf2ff, fog: false })
    );
    this.moon.position.set(-46, 58, -20);
    scene.add(this.moon);

    this.moonGlow = createGlowSprite('#cfe0ff', 28, 0.42);
    this.moonGlow.position.copy(this.moon.position);
    scene.add(this.moonGlow);

    this.hemi = new THREE.HemisphereLight(0x9eb4d8, 0x3a281c, 1.12);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xd7e6ff, 2.35);
    this.sun.position.set(-18, 34, -12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 4;
    this.sun.shadow.camera.far = 95;
    const d = 28;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.00055;
    this.sun.shadow.normalBias = 0.028;
    this.sun.shadow.radius = 2.4;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.partyFill = new THREE.PointLight(0xffd2a4, 2.1, 11, 1.5);
    this.partyFill.position.set(0, 3.2, 38);
    scene.add(this.partyFill);
    this.partyRim = new THREE.DirectionalLight(0x9ec4ff, 0.78);
    this.partyRim.position.set(-10, 8, 28);
    scene.add(this.partyRim);

    this.motes = this._createAtmosphericMotes(scene);
  }

  _createAtmosphericMotes(scene) {
    const count = 140;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 60;
      positions[i * 3 + 1] = 0.4 + Math.random() * 10;
      positions[i * 3 + 2] = 44 - Math.random() * 185;
      const isEmber = Math.random() < 0.35;
      colors[i * 3] = isEmber ? 1.0 : 0.45;
      colors[i * 3 + 1] = isEmber ? 0.5 : 0.85;
      colors[i * 3 + 2] = isEmber ? 0.2 : 1.0;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    scene.add(pts);
    return pts;
  }

  addFlickerLight(x, y, z, color = 0xff7b2e, intensity = 3.2, distance = 16) {
    const light = new THREE.PointLight(color, intensity * 1.12, distance, 1.7);
    light.position.set(x, y, z);
    this.scene.add(light);
    this.flickerLights.push({
      light,
      baseIntensity: intensity * 1.12,
      phase: Math.random() * Math.PI * 2,
      speed: 5 + Math.random() * 4,
    });
    return light;
  }

  update(dt, focusPos, act = 1) {
    this.time += dt;

    if (focusPos) {
      const snapX = Math.round(focusPos.x);
      const snapZ = Math.round(focusPos.z);
      this.sun.target.position.set(snapX, 0, snapZ);
      this.sun.position.set(snapX - 18, 34, snapZ - 14);
      this.partyFill.position.set(focusPos.x, 3.05, focusPos.z + 1.1);
      this.partyRim.position.set(focusPos.x - 7, 6.8, focusPos.z + 5);
      this.sky.position.set(focusPos.x, 0, focusPos.z);
      this.moon.position.set(focusPos.x - 46, 58, focusPos.z - 20);
      this.moonGlow.position.copy(this.moon.position);
    }

    if (!this._fogColors) {
      this._fogColors = {
        1: new THREE.Color(0x10141c),
        2: new THREE.Color(0x0c161c),
        3: new THREE.Color(0x181016),
        4: new THREE.Color(0x1a100e),
      };
    }
    const targetFogColor = this._fogColors[act] || this._fogColors[1];
    this.scene.fog.color.lerp(targetFogColor, Math.min(1, dt * 1.5));
    this.scene.background.copy(this.scene.fog.color);

    for (const item of this.flickerLights) {
      const n =
        Math.sin(this.time * item.speed + item.phase) * 0.14 +
        Math.sin(this.time * (item.speed * 2.3) + item.phase * 2) * 0.07;
      item.light.intensity = Math.max(0.4, item.baseIntensity * (1 + n));
      if (focusPos) {
        const dx = item.light.position.x - focusPos.x;
        const dz = item.light.position.z - focusPos.z;
        item.light.visible = dx * dx + dz * dz < 46 * 46;
      }
    }

    const pos = this.motes.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) + dt * 0.42;
      let x = pos.getX(i) + Math.sin(this.time + i) * dt * 0.12;
      if (y > 11) y = 0.3;
      pos.setXY(i, x, y);
    }
    pos.needsUpdate = true;
  }
}
