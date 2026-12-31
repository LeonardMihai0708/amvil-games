import * as THREE from 'three';
import { createHeroMesh, waveCape, syncCapeToAnchor } from './characterMesh.js';
import { ABILITIES } from '../combat/abilities.js';
import { resolveCombo } from '../combat/combos.js';
import { state } from '../core/state.js';

const HERO_BASE = {
  kaelen: {
    name: 'Kaelen',
    role: 'Vanguard • Sabie & Scut',
    icon: '🛡️',
    colorHex: 0xe4bf74,
    maxHp: 300,
    maxMana: 85,
    speed: 5.8,
    range: 2.5,
    dmg: 26,
    attackCd: 1.0,
    armor: 0.22,
    formOffset: new THREE.Vector3(0, 0, 0),
  },
  seraphina: {
    name: 'Seraphina',
    role: 'Arcanist • Magie & Vindecare',
    icon: '🔮',
    colorHex: 0x5ee6ff,
    maxHp: 185,
    maxMana: 135,
    speed: 5.5,
    range: 11.5,
    dmg: 20,
    attackCd: 1.15,
    armor: 0.05,
    formOffset: new THREE.Vector3(-1.72, 0, -0.55),
  },
  vex: {
    name: 'Vex',
    role: 'Shadow • Pumnale & Capcane',
    icon: '🗡️',
    colorHex: 0x62e3a8,
    maxHp: 205,
    maxMana: 105,
    speed: 6.5,
    range: 2.4,
    dmg: 28,
    attackCd: 0.8,
    armor: 0.1,
    formOffset: new THREE.Vector3(1.62, 0, -0.38),
  },
};

export class Hero {
  constructor(id, scene, spawnPos) {
    this.id = id;
    this.cfg = HERO_BASE[id];
    this.scene = scene;

    this.maxHp = this.cfg.maxHp;
    this.hp = this.maxHp;
    this.maxMana = this.cfg.maxMana;
    this.mana = this.maxMana;
    this.guard = 0; // Temporary damage shield
    this.downed = false;

    this.position = spawnPos.clone();
    this.yaw = 0;
    this.desiredYaw = 0;
    this.velocity = new THREE.Vector3();
    this.moveSpeed = 0;
    this.isMoving = false;
    this.animTime = Math.random() * 6;
    this.swingTimer = 0;
    this.blocking = false;
    this._attackFace = null;

    this.cooldowns = {};
    for (const ab of ABILITIES[id]) {
      this.cooldowns[ab.id] = 0;
    }
    this.attackTimer = 0;
    this._movedThisFrame = false;

    // Orders
    this.moveTarget = null;     // THREE.Vector3
    this.attackTarget = null;   // Enemy or Crystal
    this.queuedOrder = null;    // { ability, targetPos, targetUnit }

    const parts = createHeroMesh(id);
    this.mesh = parts.root;
    this.rig = parts.rig;
    this.animCtrl = parts.animCtrl || null;
    this.cape = parts.cape || null;
    this.staffOrb = parts.staffOrb || null;
    this.leftLeg = parts.leftLeg || null;
    this.rightLeg = parts.rightLeg || null;
    this.selectionRing = parts.selectionRing;

    this.mesh.position.copy(this.position);
    scene.add(this.mesh);
  }

  reset(spawnPos) {
    this.maxHp = this.cfg.maxHp;
    this.hp = this.maxHp;
    this.maxMana = this.cfg.maxMana;
    this.mana = this.maxMana;
    this.guard = 0;
    this.downed = false;
    this.position.copy(spawnPos);
    this.yaw = 0;
    this.desiredYaw = 0;
    this.velocity.set(0, 0, 0);
    this.moveSpeed = 0;
    this.isMoving = false;
    this.moveTarget = null;
    this.attackTarget = null;
    this.queuedOrder = null;
    this.attackTimer = 0;
    this.blocking = false;
    this._attackFace = null;
    for (const k of Object.keys(this.cooldowns)) this.cooldowns[k] = 0;
    this.rig.rotation.set(0, 0, 0);
    this.rig.position.y = 0;
    this.mesh.position.copy(this.position);
  }

  getCdRate() {
    let rate = state.choices.knight === 'lyrium' ? 1.15 : 1.0;
    if (this.id === 'seraphina' && state.choices.talents.seraphina === 'archmage') {
      rate += 0.2;
    }
    return rate;
  }

  getDamageMultiplier() {
    let mult = 1.0;
    if (this.id === 'kaelen' && state.choices.talents.kaelen === 'juggernaut') mult += 0.2;
    if (this.id === 'vex' && state.choices.talents.vex === 'assassin') mult += 0.25;
    return mult;
  }

  takeDamage(amount) {
    if (this.downed) return 0;
    let armor = this.cfg.armor;
    if (state.choices.altar === 'purify') armor += 0.14;
    if (this.id === 'kaelen' && state.choices.talents.kaelen === 'bulwark') armor += 0.15;

    let dmg = Math.max(1, amount * (1 - Math.min(0.65, armor)));
    if (this.blocking) {
      dmg *= this.id === 'kaelen' ? 0.34 : 0.52;
    }
    if (this.guard > 0) {
      const absorbed = Math.min(this.guard, dmg);
      this.guard -= absorbed;
      dmg -= absorbed;
    }
    this.hp = Math.max(0, this.hp - dmg);
    if (this.hp <= 0) {
      this.downed = true;
      this.moveTarget = null;
      this.attackTarget = null;
      this.queuedOrder = null;
      this.blocking = false;
    }
    return dmg;
  }

  heal(amount, revive = false) {
    if (this.downed && !revive) return 0;
    if (this.downed && revive) {
      this.downed = false;
      this.hp = Math.round(this.maxHp * 0.35);
      return this.hp;
    }
    const prev = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    return this.hp - prev;
  }

  canCast(ability) {
    if (this.downed) return false;
    return (this.cooldowns[ability.id] || 0) <= 0.01 && this.mana >= ability.mana;
  }

  issueOrder(order) {
    if (this.downed) return;
    this.queuedOrder = order;
    if (order.targetPos) {
      this.moveTarget = order.targetPos.clone();
    }
    if (order.targetUnit) {
      this.attackTarget = order.targetUnit;
    }
  }

  update(dt, ctx) {
    const {
      isActive,
      moveInput,
      enemies,
      heroes,
      crystals,
      map,
      vfx,
      audio,
      camera,
      hud,
    } = ctx;

    // Selection ring visibility & pulse
    this.selectionRing.visible = isActive || state.tacticalPause;
    if (isActive) {
      const pulse = 1 + Math.sin(performance.now() * 0.006) * 0.06;
      this.selectionRing.scale.setScalar(this.blocking ? pulse * 1.18 : pulse);
      this.selectionRing.material.opacity = this.blocking ? 0.95 : 0.75;
    } else {
      this.selectionRing.scale.setScalar(0.85);
      this.selectionRing.material.opacity = 0.75;
    }

    // Downed pose
    if (this.downed) {
      this.rig.rotation.x = 0.85;
      this.rig.position.y = -0.35;
      vfx.updateOrderLine(this.id, null, null, this.cfg.colorHex, false);
      return;
    }
    this.rig.rotation.x = 0;
    this.rig.position.y = 0;

    // Passive Mana regen & cooldown ticks
    this.mana = Math.min(this.maxMana, this.mana + dt * (this.id === 'seraphina' ? 5.2 : 3.6));
    const cdRate = this.getCdRate();
    for (const k of Object.keys(this.cooldowns)) {
      if (this.cooldowns[k] > 0) {
        this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt * cdRate);
      }
    }
    if (this.attackTimer > 0) this.attackTimer = Math.max(0, this.attackTimer - dt);
    if (this.swingTimer > 0) this.swingTimer = Math.max(0, this.swingTimer - dt);
    this._movedThisFrame = false;
    this.blocking = Boolean(isActive && ctx.blockHeld && !this.downed);

    // 1. Direct WASD movement for the active hero
    let movedByWASD = false;
    if (isActive && moveInput && moveInput.lengthSq() > 0.01) {
      this.moveTarget = null;
      this.attackTarget = null;
      this._stepTowardDir(moveInput, dt, map);
      movedByWASD = true;
    }

    // Manual attack / defend for the active hero
    if (isActive && ctx.attackHeld && !this.blocking) {
      this._tryManualAttack(ctx, ctx.aimDir);
    }

    // 2. Queued ability execution (self abilities fire even while strafing with WASD)
    if (this.queuedOrder) {
      const { ability, targetPos, targetUnit } = this.queuedOrder;
      if (!this.canCast(ability)) {
        this.queuedOrder = null;
      } else if (ability.type === 'self') {
        this._executeAbility(ability, this.position, null, ctx);
        this.queuedOrder = null;
      } else if (ability.type === 'ground' && targetPos) {
        const dist = this.position.distanceTo(targetPos);
        if (dist <= ability.range) {
          this._facePoint(targetPos);
          this._executeAbility(ability, targetPos, null, ctx);
          this.queuedOrder = null;
          this.moveTarget = null;
        } else if (!movedByWASD && state.tacticalPause) {
          this._moveTowardPoint(targetPos, dt, map);
        } else if (movedByWASD) {
          this.queuedOrder = null;
        } else {
          this.queuedOrder = null;
        }
      } else if (ability.type === 'unit' && targetUnit && !targetUnit.dead) {
        const dist = this.position.distanceTo(targetUnit.position);
        if (dist <= ability.range) {
          this._facePoint(targetUnit.position);
          this._executeAbility(ability, targetUnit.position, targetUnit, ctx);
          this.queuedOrder = null;
          this.moveTarget = null;
        } else if (!movedByWASD && state.tacticalPause) {
          this._moveTowardPoint(targetUnit.position, dt, map);
        } else {
          this.queuedOrder = null;
        }
      } else {
        this.queuedOrder = null;
      }
    } else if (!movedByWASD && this.attackTarget) {
      // Crystal detonation or enemy attack
      const tgt = this.attackTarget;
      const isGone = tgt.dead || tgt.detonated;
      if (isGone) {
        this.attackTarget = null;
      } else {
        const dist = this.position.distanceTo(tgt.position);
        const desiredRange = tgt.type === 'lyrium' && this.id !== 'seraphina' ? 3.2 : this.cfg.range;
        if (dist > desiredRange) {
          this._moveTowardPoint(tgt.position, dt, map);
        } else {
          this.moveTarget = null;
          this._facePoint(tgt.position);
          if (tgt.type === 'lyrium') {
            ctx.detonateCrystal(tgt, this);
            this.attackTarget = null;
          } else {
            this._performBasicAttack(tgt, ctx);
          }
        }
      }
    } else if (!movedByWASD && this.moveTarget) {
      const dist = this.position.distanceTo(this.moveTarget);
      if (dist < 0.35) {
        this.moveTarget = null;
      } else {
        this._moveTowardPoint(this.moveTarget, dt, map);
      }
    } else if (!isActive && state.aiAggressive) {
      // 3. Companion Autonomous AI
      this._runCompanionAI(dt, ctx);
    }

    // Update order line preview in Tactical Pause
    const orderDest = this.queuedOrder
      ? (this.queuedOrder.targetUnit ? this.queuedOrder.targetUnit.position : this.queuedOrder.targetPos)
      : (this.attackTarget ? this.attackTarget.position : this.moveTarget);
    vfx.updateOrderLine(
      this.id,
      this.position,
      orderDest,
      this.cfg.colorHex,
      state.tacticalPause && Boolean(orderDest)
    );

    if (!this._movedThisFrame) {
      const stop = 1 - Math.exp(-18 * dt);
      this.velocity.x += (0 - this.velocity.x) * stop;
      this.velocity.z += (0 - this.velocity.z) * stop;
      if (this.velocity.lengthSq() < 0.0004) this.velocity.set(0, 0, 0);
    }

    this.moveSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.isMoving = this.moveSpeed > 0.32;
    if (this.swingTimer > 0 && this._attackFace !== null) {
      this.desiredYaw = this._attackFace;
    }
    this.yaw = this._dampAngle(this.yaw, this.desiredYaw, 16, dt);

    this._separateFromUnits(enemies, heroes, map);
    this.updateVisuals(dt);
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;
  }

  _separateFromUnits(enemies, heroes, map) {
    if (this.downed) return;
    const pushAway = (other, minDist) => {
      if (!other || other === this || other.dead || other.downed || other.detonated) return;
      const dx = this.position.x - other.position.x;
      const dz = this.position.z - other.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist >= minDist) return;
      const nx = dist > 0.0001 ? dx / dist : 1;
      const nz = dist > 0.0001 ? dz / dist : 0;
      const push = (minDist - Math.max(dist, 0.0001)) * 0.72;
      this.position.x += nx * push;
      this.position.z += nz * push;
    };

    for (const enemy of enemies) {
      const minDist = enemy.kind === 'dragon' ? 3.15 : enemy.kind === 'brute' ? 1.7 : 1.38;
      pushAway(enemy, minDist);
    }
    for (const ally of heroes) {
      pushAway(ally, 0.92);
    }

    const clamped = map.clampPosition(this.position.x, this.position.z, 0.55, state);
    this.position.set(clamped.x, 0, clamped.z);
  }

  updateVisuals(dt, paused = false) {
    if (this.downed) return;
    this._animateRig(dt, paused ? false : this.isMoving);
  }

  _dampAngle(current, target, lambda, dt) {
    let delta = target - current;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return current + delta * (1 - Math.exp(-lambda * dt));
  }

  _runCompanionAI(dt, ctx) {
    const { heroes, enemies, map } = ctx;
    const activeHero = heroes.find((h) => h.id === state.activeHeroId) || heroes[0];

    // Check nearby aggroed enemies
    const nearbyEnemies = enemies.filter(
      (e) => !e.dead && (e.aggroed || e.position.distanceTo(activeHero.position) < 12)
    );

    if (nearbyEnemies.length === 0) {
      // Follow active hero in formation
      const offset = this.cfg.formOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), activeHero.yaw);
      const desired = activeHero.position.clone().add(offset);
      const clamped = map.clampPosition(desired.x, desired.z, 0.55, state);
      const targetPt = new THREE.Vector3(clamped.x, 0, clamped.z);
      if (this.position.distanceTo(targetPt) > 1.1) {
        this._moveTowardPoint(targetPt, dt, map);
      }
      return;
    }

    // Pick smart combat action
    const abilities = ABILITIES[this.id];
    const nearest = nearbyEnemies.reduce((best, e) =>
      e.position.distanceTo(this.position) < best.position.distanceTo(this.position) ? e : best
    );

    if (this.id === 'seraphina') {
      // Heal hurt or downed allies first
      const hurtAlly = heroes.find((h) => h.downed || h.hp / h.maxHp < 0.62);
      const mend = abilities[2];
      if (hurtAlly && this.canCast(mend)) {
        if (this.position.distanceTo(hurtAlly.position) <= mend.range) {
          this._executeAbility(mend, hurtAlly.position, null, ctx);
          return;
        }
      }
      // Detonate oiled enemy with Fireball
      const oiled = nearbyEnemies.find((e) => e.statuses.oiled > 0);
      const fireball = abilities[1];
      if (oiled && this.canCast(fireball) && this.position.distanceTo(oiled.position) <= fireball.range) {
        this._executeAbility(fireball, oiled.position, null, ctx);
        return;
      }
      // Freeze target with Winter's Grasp
      const winters = abilities[0];
      if (!nearest.statuses.frozen && this.canCast(winters) && this.position.distanceTo(nearest.position) <= winters.range) {
        this._executeAbility(winters, nearest.position, nearest, ctx);
        return;
      }
      // Keep safe mid-range
      const dist = this.position.distanceTo(nearest.position);
      if (dist > this.cfg.range - 1) {
        this._moveTowardPoint(nearest.position, dt, map);
      } else {
        this._facePoint(nearest.position);
        this._performBasicAttack(nearest, ctx);
      }
      return;
    }

    if (this.id === 'kaelen') {
      const bash = abilities[0];
      const warCry = abilities[1];
      const frozenTarget = nearbyEnemies.find((e) => e.statuses.frozen > 0);
      const target = frozenTarget || nearest;

      if (nearbyEnemies.length >= 2 && this.canCast(warCry)) {
        const closeCount = nearbyEnemies.filter((e) => e.position.distanceTo(this.position) <= warCry.radius).length;
        if (closeCount >= 2) {
          this._executeAbility(warCry, this.position, null, ctx);
          return;
        }
      }

      const dist = this.position.distanceTo(target.position);
      if (this.canCast(bash) && dist <= bash.range) {
        this._facePoint(target.position);
        this._executeAbility(bash, target.position, target, ctx);
        return;
      }
      if (dist > this.cfg.range) {
        this._moveTowardPoint(target.position, dt, map);
      } else {
        this._facePoint(target.position);
        this._performBasicAttack(target, ctx);
      }
      return;
    }

    if (this.id === 'vex') {
      const shadowStep = abilities[0];
      const oilTrap = abilities[1];
      const primedTarget = nearbyEnemies.find((e) => e.statuses.frozen > 0 || e.statuses.sundered > 0);
      const target = primedTarget || nearest;

      if (this.canCast(oilTrap) && nearbyEnemies.length >= 2 && !nearest.statuses.oiled) {
        if (this.position.distanceTo(nearest.position) <= oilTrap.range) {
          this._executeAbility(oilTrap, nearest.position, null, ctx);
          return;
        }
      }
      if (this.canCast(shadowStep) && primedTarget && this.position.distanceTo(primedTarget.position) <= shadowStep.range) {
        this._executeAbility(shadowStep, primedTarget.position, primedTarget, ctx);
        return;
      }
      const dist = this.position.distanceTo(target.position);
      if (dist > this.cfg.range) {
        this._moveTowardPoint(target.position, dt, map);
      } else {
        this._facePoint(target.position);
        this._performBasicAttack(target, ctx);
      }
    }
  }

  _stepTowardDir(dir, dt, map) {
    this._movedThisFrame = true;
    const len = Math.hypot(dir.x, dir.z) || 1;
    const speed = this.cfg.speed * (this.blocking ? 0.46 : 1);
    const tx = (dir.x / len) * speed;
    const tz = (dir.z / len) * speed;
    const accel = 1 - Math.exp(-18 * dt);
    this.velocity.x += (tx - this.velocity.x) * accel;
    this.velocity.z += (tz - this.velocity.z) * accel;
    const nextX = this.position.x + this.velocity.x * dt;
    const nextZ = this.position.z + this.velocity.z * dt;
    const clamped = map.clampPosition(nextX, nextZ, 0.55, state);
    this.position.set(clamped.x, 0, clamped.z);
    this.desiredYaw = Math.atan2(-dir.x, -dir.z);
  }

  pickAimTarget(enemies, crystals, aimDir, extraRange = 0) {
    const range = this.cfg.range + extraRange;
    let best = null;
    let bestScore = Infinity;
    const consider = (unit, bonus = 0) => {
      if (!unit || unit.dead || unit.detonated) return;
      const dx = unit.position.x - this.position.x;
      const dz = unit.position.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      const maxR = unit.type === 'lyrium' ? Math.max(range, 4.2) : range + 1.6;
      if (dist > maxR) return;
      const inv = dist > 0.001 ? 1 / dist : 1;
      const facing = aimDir ? (dx * aimDir.x + dz * aimDir.z) * inv : 1;
      if (facing < -0.2 && dist > 1.8) return;
      const score = dist - facing * 2.6 - bonus;
      if (score < bestScore) {
        bestScore = score;
        best = unit;
      }
    };
    if (enemies) {
      for (const e of enemies) consider(e, 0.25);
    }
    if (crystals) {
      for (const c of crystals) consider(c, 0);
    }
    return best;
  }

  _tryManualAttack(ctx, aimDir) {
    if (this.attackTimer > 0 || this.downed || this.blocking) return;
    const look = aimDir || { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) };
    const target = this.pickAimTarget(ctx.enemies, ctx.crystals, look);
    if (target) {
      this._facePoint(target.position);
      state.selectedTarget = target.type === 'lyrium' ? null : target;
    } else {
      this.desiredYaw = Math.atan2(-look.x, -look.z);
    }
    this._attackFace = this.desiredYaw;

    if (target && target.type === 'lyrium') {
      const dist = this.position.distanceTo(target.position);
      const reach = this.id === 'seraphina' ? this.cfg.range : 3.5;
      this.swingTimer = 0.28;
      this.attackTimer = 0.36;
      if (dist <= reach) ctx.detonateCrystal(target, this);
      else ctx.vfx.spawnSlashArc(this.position, this.yaw, this.cfg.colorHex);
      return;
    }

    if (target) {
      const dist = this.position.distanceTo(target.position);
      const reach = this.cfg.range + (this.id === 'seraphina' ? 0.4 : 0.55);
      if (dist <= reach) {
        this._performBasicAttack(target, ctx);
        return;
      }
    }

    this.attackTimer = Math.min(this.cfg.attackCd, 0.34);
    this.swingTimer = 0.28;
    if (this.id === 'seraphina') ctx.audio.playBolt();
    else if (this.id === 'kaelen') ctx.audio.playSwordHit();
    else ctx.audio.playDagger();
    ctx.vfx.spawnSlashArc(this.position, this.yaw, this.cfg.colorHex);
  }

  _moveTowardPoint(pt, dt, map) {
    const dir = pt.clone().sub(this.position);
    dir.y = 0;
    if (dir.lengthSq() < 0.001) return;
    this._stepTowardDir(dir, dt, map);
  }

  _facePoint(pt) {
    const dx = pt.x - this.position.x;
    const dz = pt.z - this.position.z;
    if (dx * dx + dz * dz > 0.0001) {
      this.desiredYaw = Math.atan2(-dx, -dz);
    }
  }

  _performBasicAttack(target, ctx) {
    if (this.attackTimer > 0 || target.dead) return;
    this.attackTimer = this.cfg.attackCd;
    this.swingTimer = 0.34;

    const dmg = Math.round(this.cfg.dmg * this.getDamageMultiplier());
    if (this.id === 'seraphina') {
      ctx.audio.playBolt();
      ctx.vfx.spawnProjectile(this.position, target, 0x5ee6ff, 20, 0.2, () => {
        if (!target.dead) {
          const dealt = target.takeDamage(dmg, this);
          ctx.vfx.spawnBurst(target.position, 0x5ee6ff, 8, 4, 0.12, 0.35);
          ctx.vfx.spawnFloatingText(target.position.clone().setY(1.9), `${Math.round(dealt)}`, '#9be7ff');
        }
      });
    } else if (this.id === 'kaelen') {
      ctx.audio.playSwordHit();
      ctx.vfx.spawnSlashArc(this.position, this.yaw, 0xe4bf74);
      const dealt = target.takeDamage(dmg, this);
      ctx.vfx.spawnBurst(target.position, 0xf2ca6b, 6, 3.5, 0.12, 0.3);
      ctx.vfx.spawnFloatingText(target.position.clone().setY(1.9), `${Math.round(dealt)}`, '#ffe8a8');
    } else {
      ctx.audio.playDagger();
      ctx.vfx.spawnSlashArc(this.position, this.yaw, 0x62e3a8);
      const dealt = target.takeDamage(dmg, this);
      ctx.vfx.spawnBurst(target.position, 0x62e3a8, 7, 4, 0.11, 0.3);
      ctx.vfx.spawnFloatingText(target.position.clone().setY(1.9), `${Math.round(dealt)}`, '#a3ffd4');
    }
  }

  _executeAbility(ability, targetPos, targetUnit, ctx) {
    if (!this.canCast(ability)) return;
    this.mana -= ability.mana;
    this.cooldowns[ability.id] = ability.cooldown;
    this.swingTimer = 0.38;

    const { enemies, heroes, vfx, audio, camera, hud, map } = ctx;
    const mult = this.getDamageMultiplier();

    if (ability.id === 'shield_bash' && targetUnit && !targetUnit.dead) {
      audio.playHeavyBash();
      vfx.spawnSlashArc(this.position, this.yaw, 0xf7cf6d);
      const dealt = targetUnit.takeDamage(Math.round(42 * mult), this);
      targetUnit.statuses.stunned = Math.max(targetUnit.statuses.stunned, 1.8);
      targetUnit.statuses.sundered = Math.max(targetUnit.statuses.sundered, 6.0);
      vfx.spawnFloatingText(targetUnit.position.clone().setY(2.1), `Bash ${Math.round(dealt)}`, '#ffd97a');
      resolveCombo({
        attacker: this,
        target: targetUnit,
        comboRole: ability.comboRole,
        allEnemies: enemies,
        vfx,
        camera,
        audio,
        hud,
      });
      return;
    }

    if (ability.id === 'war_cry') {
      audio.playHeavyBash();
      this.guard += state.choices.talents.kaelen === 'bulwark' ? 110 : 75;
      vfx.spawnAoERing(this.position, ability.radius, 0xe4bf74, 0.55);
      vfx.spawnFloatingText(this.position.clone().setY(2.2), 'TAUNT + GUARD!', '#ffe285');
      for (const e of enemies) {
        if (!e.dead && e.position.distanceTo(this.position) <= ability.radius) {
          e.aggroed = true;
          e.statuses.taunted = 5.0;
          e.tauntSource = this;
        }
      }
      return;
    }

    if (ability.id === 'whirlwind') {
      audio.playSwordHit();
      vfx.spawnAoERing(this.position, ability.radius, 0xf2ca6b, 0.4);
      vfx.spawnBurst(this.position, 0xf2ca6b, 18, 6.5, 0.14, 0.45);
      for (const e of enemies) {
        if (!e.dead && e.position.distanceTo(this.position) <= ability.radius) {
          const dealt = e.takeDamage(Math.round(52 * mult), this);
          vfx.spawnFloatingText(e.position.clone().setY(2.0), `${Math.round(dealt)}`, '#ffe8a8');
          resolveCombo({
            attacker: this,
            target: e,
            comboRole: ability.comboRole,
            allEnemies: enemies,
            vfx,
            camera,
            audio,
            hud,
          });
        }
      }
      return;
    }

    if (ability.id === 'winters_grasp' && targetUnit && !targetUnit.dead) {
      audio.playFrost();
      vfx.spawnProjectile(this.position, targetUnit, 0x70e4ff, 22, 0.25, () => {
        if (targetUnit.dead) return;
        const dealt = targetUnit.takeDamage(Math.round(36 * mult), this);
        targetUnit.statuses.frozen = Math.max(targetUnit.statuses.frozen, 6.0);
        vfx.spawnBurst(targetUnit.position, 0x70e4ff, 18, 5, 0.16, 0.55);
        vfx.spawnFloatingText(targetUnit.position.clone().setY(2.1), `FROZEN ${Math.round(dealt)}`, '#8ee2ff');
      });
      return;
    }

    if (ability.id === 'fireball') {
      audio.playBolt();
      const dest = targetPos.clone();
      const hasBlood = state.choices.altar === 'blood';
      const hasArchmage = state.choices.talents.seraphina === 'archmage';
      const radius = ability.radius + (hasBlood ? 1.0 : 0);

      vfx.spawnProjectile(this.position, dest, 0xff6622, 18, 0.34, () => {
        audio.playFireball();
        camera.addShake(0.32);
        vfx.spawnAoERing(dest, radius, hasBlood ? 0xff2244 : 0xff6e24, 0.5);
        vfx.spawnBurst(dest, hasBlood ? 0xff2244 : 0xff6e24, 30, 7.5, 0.22, 0.65);

        const baseDmg = Math.round(64 * mult * (hasBlood ? 1.35 : 1) * (hasArchmage ? 1.2 : 1));
        for (const e of enemies) {
          if (!e.dead && e.position.distanceTo(dest) <= radius) {
            const dealt = e.takeDamage(baseDmg, this);
            vfx.spawnFloatingText(e.position.clone().setY(2.1), `${Math.round(dealt)}`, '#ff9c59');
            resolveCombo({
              attacker: this,
              target: e,
              comboRole: ability.comboRole,
              allEnemies: enemies,
              vfx,
              camera,
              audio,
              hud,
            });
          }
        }
        if (hasBlood) {
          this.heal(25, false);
          vfx.spawnFloatingText(this.position.clone().setY(2.2), '+25 Blood Heal', '#ff5e78');
        }
      });
      return;
    }

    if (ability.id === 'spirit_mend') {
      audio.playHeal();
      const dest = targetPos.clone();
      const healMult =
        (state.choices.altar === 'purify' ? 1.25 : 1) *
        (state.choices.talents.seraphina === 'spirit' ? 1.35 : 1);
      vfx.spawnAoERing(dest, ability.radius, 0x5effa3, 0.7);
      vfx.spawnBurst(dest, 0x74ffba, 22, 4.5, 0.16, 0.7);
      for (const h of heroes) {
        if (h.position.distanceTo(dest) <= ability.radius) {
          const gained = h.heal(Math.round(85 * healMult), true);
          vfx.spawnFloatingText(h.position.clone().setY(2.2), `+${Math.round(gained)} HP`, '#74ee96');
        }
      }
      return;
    }

    if (ability.id === 'shadow_step' && targetUnit && !targetUnit.dead) {
      audio.playShadowStep();
      vfx.spawnBurst(this.position, 0x4be3b8, 12, 4, 0.14, 0.4);
      // Teleport behind enemy facing direction
      const backDir = new THREE.Vector3(Math.sin(targetUnit.yaw), 0, Math.cos(targetUnit.yaw));
      const tp = targetUnit.position.clone().addScaledVector(backDir, 1.8);
      const clamped = map.clampPosition(tp.x, tp.z, 0.55, state);
      this.position.set(clamped.x, 0, clamped.z);
      this._facePoint(targetUnit.position);

      const dealt = targetUnit.takeDamage(Math.round(62 * mult), this);
      vfx.spawnSlashArc(this.position, this.yaw, 0x62e3a8);
      vfx.spawnFloatingText(targetUnit.position.clone().setY(2.1), `Backstab ${Math.round(dealt)}`, '#7effcb');
      resolveCombo({
        attacker: this,
        target: targetUnit,
        comboRole: ability.comboRole,
        allEnemies: enemies,
        vfx,
        camera,
        audio,
        hud,
      });
      return;
    }

    if (ability.id === 'oil_trap') {
      audio.playFrost();
      const dest = targetPos.clone();
      vfx.spawnAoERing(dest, ability.radius, 0xc97f3b, 0.65);
      vfx.spawnBurst(dest, 0xb8702e, 18, 4.5, 0.16, 0.55);
      for (const e of enemies) {
        if (!e.dead && e.position.distanceTo(dest) <= ability.radius) {
          e.statuses.oiled = Math.max(e.statuses.oiled, 7.0);
          e.aggroed = true;
          vfx.spawnFloatingText(e.position.clone().setY(2.1), 'OILED!', '#f4b778');
        }
      }
      return;
    }

    if (ability.id === 'fan_daggers') {
      audio.playDagger();
      vfx.spawnAoERing(this.position, ability.radius, 0x62e3a8, 0.4);
      vfx.spawnBurst(this.position, 0x99ffdc, 22, 7.5, 0.14, 0.45);
      const dmg = Math.round(48 * mult);
      for (const e of enemies) {
        if (!e.dead && e.position.distanceTo(this.position) <= ability.radius) {
          const dealt = e.takeDamage(dmg, this);
          if (state.choices.talents.vex === 'saboteur') {
            e.statuses.sundered = Math.max(e.statuses.sundered, 4.5);
          }
          vfx.spawnFloatingText(e.position.clone().setY(2.0), `${Math.round(dealt)}`, '#9effd9');
          resolveCombo({
            attacker: this,
            target: e,
            comboRole: ability.comboRole,
            allEnemies: enemies,
            vfx,
            camera,
            audio,
            hud,
          });
        }
      }
    }
  }

  _animateRig(dt, isMoving) {
    this.animTime += dt * (isMoving ? 9.5 : 2.6);
    const locoSpeed = isMoving ? this.moveSpeed : 0;

    if (this.animCtrl) {
      const clip = this.animCtrl.setLocomotion
        ? this.animCtrl.setLocomotion(locoSpeed)
        : (isMoving ? 'run' : 'idle');
      if (!this.animCtrl.setLocomotion) this.animCtrl.fadeTo(clip, 0.18);
      const swingProgress = this.swingTimer > 0 ? this.swingTimer / 0.38 : 0;
      this.animCtrl.update(dt, clip, swingProgress, this.blocking);
    } else if (this.leftLeg && this.rightLeg) {
      const stride = isMoving ? Math.sin(this.animTime) : 0;
      this.leftLeg.rotation.x = stride * 0.45;
      this.rightLeg.rotation.x = -stride * 0.45;
      this.rig.position.y = isMoving ? Math.abs(stride) * 0.05 : 0;
    }

    if (this.cape) {
      syncCapeToAnchor(this.cape, this.rig);
      waveCape(this.cape, this.animTime, isMoving);
    }

    if (this.staffOrb) {
      this.staffOrb.rotation.y += dt * 2.2;
      this.staffOrb.rotation.x += dt * 1.1;
    }
  }
}
