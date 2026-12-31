import * as THREE from 'three';
import { getGlowTexture } from '../world/materials.js';

export class VFXManager {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.particles = [];
    this.meshes = [];
    this.projectiles = [];
    this.telegraphs = [];
    this.floats = [];
    this.floatContainer = document.getElementById('floating-layer');

    // Ground AoE cursor indicator
    this.aoeIndicator = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.0, 36),
      new THREE.MeshBasicMaterial({
        color: 0x5ee6ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.aoeIndicator.rotation.x = -Math.PI / 2;
    this.aoeIndicator.position.y = 0.08;
    this.aoeIndicator.visible = false;
    this.scene.add(this.aoeIndicator);

    this.aoeFill = new THREE.Mesh(
      new THREE.CircleGeometry(0.85, 36),
      new THREE.MeshBasicMaterial({
        color: 0x5ee6ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.22,
      })
    );
    this.aoeFill.rotation.x = -Math.PI / 2;
    this.aoeFill.position.y = 0.06;
    this.aoeFill.visible = false;
    this.scene.add(this.aoeFill);

    // Tactical Order Lines (one per hero)
    this.orderLines = {};
  }

  setAoEPreview(visible, pos = null, radius = 4, color = 0x5ee6ff) {
    this.aoeIndicator.visible = visible;
    this.aoeFill.visible = visible;
    if (visible && pos) {
      this.aoeIndicator.position.set(pos.x, 0.09, pos.z);
      this.aoeIndicator.scale.setScalar(radius);
      this.aoeIndicator.material.color.setHex(color);

      this.aoeFill.position.set(pos.x, 0.07, pos.z);
      this.aoeFill.scale.setScalar(radius);
      this.aoeFill.material.color.setHex(color);
    }
  }

  updateOrderLine(heroId, startPos, endPos, color, visible) {
    let line = this.orderLines[heroId];
    if (!line) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 });
      line = new THREE.Line(geo, mat);
      this.scene.add(line);
      this.orderLines[heroId] = line;
    }
    line.visible = visible;
    if (visible && startPos && endPos) {
      const posAttr = line.geometry.attributes.position;
      posAttr.setXYZ(0, startPos.x, 0.16, startPos.z);
      posAttr.setXYZ(1, endPos.x, 0.16, endPos.z);
      posAttr.needsUpdate = true;
    }
  }

  spawnBurst(origin, color, count = 16, speed = 5.5, size = 0.16, life = 0.5) {
    const hex = `#${new THREE.Color(color).getHexString()}`;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: getGlowTexture(hex),
          color,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const scale = size * (1.6 + Math.random() * 1.8);
      m.scale.set(scale, scale, 1);
      m.position.copy(origin);
      m.position.y += 0.55 + Math.random() * 0.55;
      const angle = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        1.4 + Math.random() * speed * 0.7,
        Math.sin(angle) * spd
      );
      this.scene.add(m);
      this.particles.push({ mesh: m, vel, life, maxLife: life, gravity: 9, sprite: true });
    }
  }

  spawnAoERing(pos, radius, color, life = 0.45) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.95, 36),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.12, pos.z);
    this.scene.add(mesh);
    this.meshes.push({ mesh, life, maxLife: life, targetScale: radius });
  }

  spawnSlashArc(pos, yaw, color = 0xe4bf74) {
    const group = new THREE.Group();
    group.position.set(pos.x, 1.0, pos.z);
    group.rotation.y = yaw;

    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.55, 16, 1, Math.PI * 0.1, Math.PI * 0.8),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);
    this.scene.add(group);
    this.meshes.push({ mesh: group, mat: mesh.material, life: 0.2, maxLife: 0.2, targetScale: 1.35 });
  }

  spawnProjectile(startPos, targetPosOrEntity, color, speed, radius, onImpact) {
    const hex = `#${new THREE.Color(color).getHexString()}`;
    const mesh = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowTexture(hex),
        color,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    mesh.scale.setScalar(radius * 4.2);
    mesh.position.copy(startPos);
    mesh.position.y = Math.max(0.9, mesh.position.y);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      target: targetPosOrEntity,
      speed,
      onImpact,
      color,
    });
  }

  spawnCircleTelegraph(center, radius, duration, color = 0xff2a38, onComplete) {
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.14, radius, 36),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.set(center.x, 0.08, center.z);
    this.scene.add(outer);

    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 36),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.28 })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(center.x, 0.06, center.z);
    fill.scale.setScalar(0.05);
    this.scene.add(fill);

    this.telegraphs.push({
      type: 'circle',
      outer,
      fill,
      elapsed: 0,
      duration,
      onComplete,
    });
  }

  spawnConeTelegraph(origin, yaw, length, halfAngle, duration, color = 0xff421a, onComplete) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    const segments = 18;
    for (let i = 0; i <= segments; i++) {
      const a = -halfAngle + (i / segments) * (halfAngle * 2);
      shape.lineTo(Math.sin(a) * length, Math.cos(a) * length);
    }
    shape.lineTo(0, 0);

    const group = new THREE.Group();
    group.position.set(origin.x, 0.08, origin.z);
    group.rotation.y = yaw;

    const geo = new THREE.ShapeGeometry(shape);
    const fill = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.34 })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.scale.setScalar(0.05);
    group.add(fill);

    const outlineGeo = new THREE.EdgesGeometry(geo);
    const outer = new THREE.LineSegments(
      outlineGeo,
      new THREE.LineBasicMaterial({ color: 0xff9466, transparent: true, opacity: 0.9 })
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = 0.02;
    group.add(outer);

    this.scene.add(group);

    this.telegraphs.push({
      type: 'cone',
      group,
      outer,
      fill,
      elapsed: 0,
      duration,
      onComplete,
    });
  }

  spawnFloatingText(worldPos, text, color = '#ffffff', isCombo = false) {
    const el = document.createElement('div');
    el.className = isCombo ? 'float-text float-combo' : 'float-text';
    el.textContent = text;
    el.style.color = color;
    el.style.fontSize = isCombo ? '16px' : '13px';
    this.floatContainer.appendChild(el);

    this.floats.push({
      el,
      worldPos: worldPos.clone(),
      life: isCombo ? 1.35 : 0.95,
      maxLife: isCombo ? 1.35 : 0.95,
      offsetY: 0,
    });
  }

  update(dt, paused) {
    // Update floating text screen projections even when paused so existing text doesn't freeze weirdly
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      if (!paused) {
        f.life -= dt;
        f.offsetY += dt * 1.45;
      }
      const p = f.worldPos.clone();
      p.y += f.offsetY;
      p.project(this.camera);

      if (p.z > 1 || f.life <= 0) {
        f.el.remove();
        this.floats.splice(i, 1);
        continue;
      }
      const sx = (p.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-p.y * 0.5 + 0.5) * window.innerHeight;
      f.el.style.left = `${sx}px`;
      f.el.style.top = `${sy}px`;
      f.el.style.opacity = Math.min(1, f.life / 0.35).toFixed(2);
    }

    if (paused) return;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08;
        p.vel.y *= -0.35;
      }
      const s = Math.max(0.05, p.life / p.maxLife);
      if (p.sprite) {
        p.mesh.material.opacity = 0.9 * s;
      } else {
        p.mesh.scale.setScalar(s);
      }
    }

    for (let i = this.meshes.length - 1; i >= 0; i--) {
      const m = this.meshes[i];
      m.life -= dt;
      if (m.life <= 0) {
        this.scene.remove(m.mesh);
        this.meshes.splice(i, 1);
        continue;
      }
      const t = 1 - m.life / m.maxLife;
      const s = 0.4 + t * m.targetScale;
      m.mesh.scale.setScalar(s);
      const mat = m.mat || m.mesh.material;
      if (mat) mat.opacity = (1 - t) * 0.9;
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const dest = pr.target.position ? pr.target.position.clone().setY(1.0) : pr.target.clone().setY(0.8);
      const dir = dest.clone().sub(pr.mesh.position);
      const dist = dir.length();
      if (dist <= pr.speed * dt + 0.35) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
        if (pr.onImpact) pr.onImpact(dest);
        continue;
      }
      dir.normalize();
      pr.mesh.position.addScaledVector(dir, pr.speed * dt);
    }

    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
      tg.elapsed += dt;
      const progress = Math.min(1, tg.elapsed / tg.duration);
      tg.fill.scale.setScalar(Math.max(0.05, progress));
      if (progress >= 1) {
        if (tg.group) {
          this.scene.remove(tg.group);
        } else {
          this.scene.remove(tg.outer);
          this.scene.remove(tg.fill);
        }
        this.telegraphs.splice(i, 1);
        if (tg.onComplete) tg.onComplete();
      }
    }
  }

  clearDynamic() {
    for (const p of this.particles) this.scene.remove(p.mesh);
    for (const m of this.meshes) this.scene.remove(m.mesh);
    for (const pr of this.projectiles) this.scene.remove(pr.mesh);
    for (const tg of this.telegraphs) {
      if (tg.group) {
        this.scene.remove(tg.group);
      } else {
        this.scene.remove(tg.outer);
        this.scene.remove(tg.fill);
      }
    }
    for (const f of this.floats) f.el.remove();
    this.particles = [];
    this.meshes = [];
    this.projectiles = [];
    this.telegraphs = [];
    this.floats = [];
    this.setAoEPreview(false);
    for (const line of Object.values(this.orderLines)) {
      line.visible = false;
    }
  }
}
