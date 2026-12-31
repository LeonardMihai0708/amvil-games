import * as THREE from 'three';
import { createEnemyMesh } from './characterMesh.js';
import { state } from '../core/state.js';

const ENEMY_STATS = {
  thrall: { name: 'Blight Thrall', maxHp: 130, speed: 4.1, range: 2.2, dmg: 14, cd: 1.3, aggro: 13 },
  stalker: { name: 'Shadow Stalker', maxHp: 115, speed: 5.5, range: 2.1, dmg: 18, cd: 1.0, aggro: 14 },
  caster: { name: 'Blight Caster', maxHp: 110, speed: 3.4, range: 11.5, dmg: 17, cd: 1.8, aggro: 15 },
  brute: { name: 'Armored Brute', maxHp: 260, speed: 3.2, range: 2.5, dmg: 24, cd: 1.6, aggro: 13 },
  dragon: { name: 'Malakor, Wyrm-ul de Cenușă', maxHp: 1350, speed: 3.8, range: 4.6, dmg: 34, cd: 1.7, aggro: 19 },
};

export class Enemy {
  constructor(kind, encounterId, scene, spawnPos) {
    this.kind = kind;
    this.encounterId = encounterId;
    this.scene = scene;
    this.cfg = ENEMY_STATS[kind];

    this.name = this.cfg.name;
    this.maxHp = this.cfg.maxHp;
    this.hp = this.maxHp;
    this.shield = 0;
    this.maxShield = 360;
    this.dead = false;
    this.aggroed = false;

    this.position = spawnPos.clone();
    this.yaw = 0;
    this.desiredYaw = 0;
    this.animTime = Math.random() * 5;
    this.attackTimer = 0.4;
    this.specialTimer = kind === 'caster' ? 3.5 : 4.5;
    this.roarTimer = 0;
    this.tauntSource = null;

    this.statuses = {
      frozen: 0,
      oiled: 0,
      sundered: 0,
      stunned: 0,
      taunted: 0,
    };

    const parts = createEnemyMesh(kind);
    this.mesh = parts.root;
    this.rig = parts.rig;
    this.animCtrl = parts.animCtrl || null;
    this.leftLeg = parts.leftLeg || null;
    this.rightLeg = parts.rightLeg || null;
    this.backLeftLeg = parts.backLeftLeg || null;
    this.backRightLeg = parts.backRightLeg || null;
    this.leftWing = parts.leftWing || null;
    this.rightWing = parts.rightWing || null;
    this.neckGroup = parts.neckGroup || null;
    this.jawGroup = parts.jawGroup || null;
    this.tailGroup = parts.tailGroup || null;
    this.selectionRing = parts.selectionRing;
    this.bodyMat = parts.bodyMat;
    this.extraTintMats = parts.extraTintMats || [];
    this.baseColor = parts.baseColor;

    this.mesh.position.copy(this.position);
    scene.add(this.mesh);
    this._restoreTint();
  }

  _tintMats(colorHex, emissiveHex) {
    const mats = [this.bodyMat, ...(this.extraTintMats || [])].filter(Boolean);
    for (const mat of mats) {
      if (mat.color) mat.color.setHex(colorHex);
      if (mat.emissive) mat.emissive.setHex(emissiveHex);
    }
  }

  _applyStatusTint() {
    if (this.statuses.frozen > 0) {
      this._tintMats(0x63c8ff, 0x114466);
    } else if (this.statuses.oiled > 0) {
      this._tintMats(0x5e3a18, 0x201005);
    } else if (this.shield > 0) {
      this._tintMats(0x6e4a2b, 0x552208);
    } else {
      this._restoreTint();
    }
  }

  _restoreTint() {
    const mats = [this.bodyMat, ...(this.extraTintMats || [])].filter(Boolean);
    for (const mat of mats) {
      if (mat.userData.baseColor == null && mat.color) mat.userData.baseColor = mat.color.getHex();
      if (mat.userData.baseEmissive == null && mat.emissive) mat.userData.baseEmissive = mat.emissive.getHex();
      if (mat.color && mat.userData.baseColor != null) mat.color.setHex(mat.userData.baseColor);
      if (mat.emissive) mat.emissive.setHex(mat.userData.baseEmissive || 0x000000);
    }
  }

  damageShield(amount) {
    if (this.shield <= 0) return;
    this.shield = Math.max(0, this.shield - amount);
  }

  takeDamage(rawAmount, attacker = null) {
    if (this.dead) return 0;
    this.aggroed = true;
    let mult = 1.0;
    if (this.statuses.sundered > 0) mult += 0.28;
    if (this.shield > 0) mult *= 0.42; // Ashen Scales shield mitigates direct damage

    const dmg = Math.max(1, rawAmount * mult);
    if (this.shield > 0) {
      this.damageShield(rawAmount * 0.65);
    }

    this.hp = Math.max(0, this.hp - dmg);
    state.stats.damageDealt += dmg;

    if (this.hp <= 0) {
      this.die();
    }
    return dmg;
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    state.stats.enemiesDefeated += 1;
    this.selectionRing.visible = false;
    // Tip over gently or hide
    this.rig.rotation.x = Math.PI / 2;
    this.rig.position.y = 0.25;
    setTimeout(() => {
      if (this.mesh.parent) {
        this.mesh.visible = false;
      }
    }, 900);
  }

  destroy() {
    this.scene.remove(this.mesh);
  }

  update(dt, ctx) {
    if (this.dead) return;
    const { heroes, map, vfx, audio, camera, spawnAdds } = ctx;
    const focus = heroes.find((h) => h.id === state.activeHeroId) || heroes[0];
    this._farFromParty = Boolean(focus && this.position.distanceTo(focus.position) > 30);

    this.selectionRing.visible = state.selectedTarget === this;

    // Tick statuses
    for (const k of Object.keys(this.statuses)) {
      if (this.statuses[k] > 0) {
        this.statuses[k] = Math.max(0, this.statuses[k] - dt);
      }
    }

    this._applyStatusTint();

    const livingHeroes = heroes.filter((h) => !h.downed);
    if (livingHeroes.length === 0) return;

    // Check aggro trigger
    if (!this.aggroed) {
      const closestDist = Math.min(...livingHeroes.map((h) => h.position.distanceTo(this.position)));
      if (closestDist <= this.cfg.aggro) {
        this.aggroed = true;
        if (this.kind === 'dragon' && !state.flags.bossStarted) {
          state.flags.bossStarted = true;
          audio.playDragonRoar();
          camera.addShake(0.6);
          ctx.hud.pushToast('🐉 Malakor s-a trezit! Folosește PAUZA TACTICĂ [Space] la atacurile lui!');
        }
      } else {
        this._animate(dt, false);
        this.mesh.position.copy(this.position);
        this.mesh.rotation.y = this.yaw;
        return;
      }
    }

    // Stunned: skip actions
    if (this.statuses.stunned > 0) {
      this._animate(dt, false);
      this.mesh.position.copy(this.position);
      this.mesh.rotation.y = this.yaw;
      return;
    }

    const speedFactor = this.statuses.frozen > 0 ? 0.35 : this.statuses.oiled > 0 ? 0.65 : 1.0;
    this.attackTimer = Math.max(0, this.attackTimer - dt * speedFactor);
    this.specialTimer = Math.max(0, this.specialTimer - dt * speedFactor);
    if (this.roarTimer > 0) this.roarTimer = Math.max(0, this.roarTimer - dt);

    // Choose target hero (Taunt overrides!)
    let target = null;
    if (this.statuses.taunted > 0 && this.tauntSource && !this.tauntSource.downed) {
      target = this.tauntSource;
    } else {
      target = livingHeroes.reduce((best, h) =>
        h.position.distanceTo(this.position) < best.position.distanceTo(this.position) ? h : best
      );
    }

    // Dragon Phase 2 trigger (< 55% HP)
    if (this.kind === 'dragon' && !state.flags.bossPhase2 && this.hp <= this.maxHp * 0.55) {
      state.flags.bossPhase2 = true;
      this.shield = this.maxShield;
      this.roarTimer = 1.8;
      audio.playDragonRoar();
      camera.addShake(0.8);
      vfx.spawnAoERing(this.position, 10, 0xff4411, 0.7);
      vfx.spawnFloatingText(this.position.clone().setY(4.5), 'SCUT DE CENUȘĂ! Sparge cu Combo!', '#ff8844', true);
      ctx.hud.pushToast('🔥 Faza 2! Malakor a ridicat Scutul de Cenușă și cheamă ajutoare!');
      if (spawnAdds) spawnAdds();
    }

    // Special attacks (Caster Curse Ring / Dragon Breath & Meteors)
    if (this.kind === 'caster' && this.specialTimer <= 0) {
      this.specialTimer = 7.2;
      const cursePos = target.position.clone();
      vfx.spawnCircleTelegraph(cursePos, 3.2, 1.7, 0xdd2244, () => {
        if (this.dead) return;
        vfx.spawnBurst(cursePos, 0xff2244, 18, 5, 0.16, 0.5);
        for (const h of heroes) {
          if (!h.downed && h.position.distanceTo(cursePos) <= 3.2) {
            const dealt = h.takeDamage(28);
            vfx.spawnFloatingText(h.position.clone().setY(2.0), `-${Math.round(dealt)}`, '#ff5e6d');
          }
        }
      });
    } else if (this.kind === 'dragon' && this.specialTimer <= 0) {
      this.specialTimer = this.hp < this.maxHp * 0.35 ? 5.2 : 6.8;
      this._facePoint(target.position);

      if (this.hp < this.maxHp * 0.45 && Math.random() < 0.45) {
        // Meteor Rings under heroes!
        audio.playDragonRoar();
        for (const h of livingHeroes.slice(0, 2)) {
          const dropPos = h.position.clone();
          vfx.spawnCircleTelegraph(dropPos, 3.8, 1.85, 0xff3b18, () => {
            if (this.dead) return;
            audio.playFireball();
            camera.addShake(0.45);
            vfx.spawnBurst(dropPos, 0xff5a1a, 24, 7, 0.22, 0.6);
            for (const ally of heroes) {
              if (!ally.downed && ally.position.distanceTo(dropPos) <= 3.8) {
                const dealt = ally.takeDamage(46);
                vfx.spawnFloatingText(ally.position.clone().setY(2.1), `-${Math.round(dealt)}`, '#ff6644');
              }
            }
          });
        }
      } else {
        // Ash Breath Cone Telegraph!
        const origin = this.position.clone();
        const breathYaw = this.yaw;
        const length = 14;
        const halfAngle = 0.48;
        this.roarTimer = 2.0;
        audio.playDragonRoar();
        vfx.spawnConeTelegraph(origin, breathYaw, length, halfAngle, 2.0, 0xff4518, () => {
          if (this.dead) return;
          audio.playFireball();
          camera.addShake(0.5);
          const fwd = new THREE.Vector3(-Math.sin(breathYaw), 0, -Math.cos(breathYaw));
          vfx.spawnBurst(origin.clone().addScaledVector(fwd, 5), 0xff5a1a, 26, 8, 0.25, 0.6);

          for (const h of heroes) {
            if (h.downed) continue;
            const toHero = h.position.clone().sub(origin);
            toHero.y = 0;
            const d = toHero.length();
            if (d <= length && d > 0.1) {
              const dot = toHero.normalize().dot(fwd);
              if (dot >= Math.cos(halfAngle)) {
                const dealt = h.takeDamage(54);
                vfx.spawnFloatingText(h.position.clone().setY(2.1), `Suflare -${Math.round(dealt)}`, '#ff5233');
              }
            }
          }
        });
      }
    }

    // Move or Basic Attack
    const dist = this.position.distanceTo(target.position);
    this._facePoint(target.position);

    if (dist > this.cfg.range) {
      const dir = target.position.clone().sub(this.position);
      dir.y = 0;
      dir.normalize();
      const nx = this.position.x + dir.x * this.cfg.speed * speedFactor * dt;
      const nz = this.position.z + dir.z * this.cfg.speed * speedFactor * dt;
      const radius = this.kind === 'dragon' ? 2.1 : 0.6;
      const clamped = map.clampPosition(nx, nz, radius, state);
      this.position.set(clamped.x, 0, clamped.z);
      this._animate(dt, true);
    } else {
      this._animate(dt, false);
      if (this.attackTimer <= 0) {
        this.attackTimer = this.cfg.cd;
        if (this.kind === 'caster') {
          audio.playBolt();
          vfx.spawnProjectile(this.position, target, 0xff3b58, 16, 0.2, () => {
            if (!target.downed) {
              const dealt = target.takeDamage(this.cfg.dmg);
              vfx.spawnFloatingText(target.position.clone().setY(1.9), `-${Math.round(dealt)}`, '#ff7a7a');
            }
          });
        } else {
          audio.playSwordHit();
          const dealt = target.takeDamage(this.cfg.dmg);
          vfx.spawnBurst(target.position, 0xff4444, 6, 3.5, 0.11, 0.3);
          vfx.spawnFloatingText(target.position.clone().setY(1.9), `-${Math.round(dealt)}`, '#ff7a7a');
        }
      }
    }

    this.yaw = this._dampAngle(this.yaw, this.desiredYaw, 10, dt);
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;
  }

  _dampAngle(current, target, lambda, dt) {
    let delta = target - current;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return current + delta * (1 - Math.exp(-lambda * dt));
  }

  _facePoint(pt) {
    const dx = pt.x - this.position.x;
    const dz = pt.z - this.position.z;
    if (dx * dx + dz * dz > 0.0001) {
      this.desiredYaw = Math.atan2(-dx, -dz);
    }
  }

  updateVisuals(dt, moving = false) {
    if (this.dead) return;
    this._animate(dt, moving);
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;
  }

  _animate(dt, moving) {
    this.animTime += dt * (moving ? 8.2 : 2.8);
    if (this.kind === 'dragon') {
      const flap = Math.sin(this.animTime * 1.4) * 0.28;
      if (this.leftWing) this.leftWing.rotation.z = flap;
      if (this.rightWing) this.rightWing.rotation.z = -flap;
      if (this.tailGroup) this.tailGroup.rotation.y = Math.sin(this.animTime * 0.9) * 0.22;
      if (this.neckGroup) {
        this.neckGroup.rotation.x = this.roarTimer > 0 ? -0.22 : Math.sin(this.animTime * 0.8) * 0.08;
      }
      if (this.jawGroup) {
        this.jawGroup.rotation.x = this.roarTimer > 0 ? 0.52 : 0.06 + Math.sin(this.animTime) * 0.04;
      }
      this.rig.position.y = Math.sin(this.animTime) * 0.12;
      return;
    }

    const stride = moving ? Math.sin(this.animTime) : 0;
    this.rig.position.y = moving ? Math.abs(stride) * 0.08 : Math.sin(this.animTime) * 0.025;

    if (this.kind === 'stalker') {
      const gallop = moving ? stride * 0.65 : 0;
      if (this.leftLeg) this.leftLeg.rotation.x = gallop;
      if (this.rightLeg) this.rightLeg.rotation.x = gallop * 0.85;
      if (this.backLeftLeg) this.backLeftLeg.rotation.x = -gallop;
      if (this.backRightLeg) this.backRightLeg.rotation.x = -gallop * 0.85;
      return;
    }

    if (this.animCtrl) {
      const speed = moving ? this.cfg.speed : 0;
      const clip = this.animCtrl.setLocomotion
        ? this.animCtrl.setLocomotion(speed)
        : (moving ? 'run' : 'idle');
      if (!this.animCtrl.setLocomotion) this.animCtrl.fadeTo(clip, 0.2);
      this._animSkip = (this._animSkip || 0) + 1;
      const far = this._farFromParty;
      if (far && this._animSkip % 3 !== 0) return;
      this.animCtrl.update(far ? dt * 3 : dt, clip, 0);
      return;
    }

    if (this.leftLeg && this.rightLeg) {
      this.leftLeg.rotation.x = moving ? stride * 0.48 : 0;
      this.rightLeg.rotation.x = moving ? -stride * 0.48 : 0;
    }
  }
}
