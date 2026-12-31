import { state } from '../core/state.js';

export function resolveCombo({ attacker, target, comboRole, allEnemies, vfx, camera, audio, hud }) {
  if (!target || target.dead || !comboRole) return 0;

  let triggered = null;
  let bonusDmg = 0;

  if (comboRole === 'detonate_shatter' && target.statuses.frozen > 0) {
    triggered = 'SHATTER';
    target.statuses.frozen = 0;
    bonusDmg = 95;
    vfx.spawnBurst(target.position, 0x6be8ff, 28, 8.5, 0.24, 0.65);
    vfx.spawnAoERing(target.position, 4.6, 0x5ee6ff, 0.45);
    // Splash ice damage to nearby enemies
    for (const e of allEnemies) {
      if (e !== target && !e.dead && e.position.distanceTo(target.position) <= 4.6) {
        e.takeDamage(42, attacker);
      }
    }
  } else if (comboRole === 'detonate_fire' && target.statuses.oiled > 0) {
    triggered = 'INFERNO';
    target.statuses.oiled = 0;
    bonusDmg = 110;
    vfx.spawnBurst(target.position, 0xff6e24, 34, 9.5, 0.28, 0.75);
    vfx.spawnAoERing(target.position, 5.2, 0xff5a1a, 0.5);
    for (const e of allEnemies) {
      if (e !== target && !e.dead && e.position.distanceTo(target.position) <= 5.2) {
        e.takeDamage(48, attacker);
      }
    }
  } else if (
    comboRole === 'detonate_assassinate' &&
    (target.statuses.frozen > 0 || target.statuses.sundered > 0)
  ) {
    triggered = 'ASSASSINATE';
    target.statuses.frozen = 0;
    target.statuses.sundered = 0;
    bonusDmg = 125;
    vfx.spawnBurst(target.position, 0xd84bff, 26, 8.0, 0.22, 0.6);
    vfx.spawnAoERing(target.position, 3.2, 0xd93848, 0.35);
  }

  if (!triggered) return 0;

  state.stats.combosTriggered += 1;
  audio.playCombo(triggered);
  camera.addShake(0.45);

  const colorMap = {
    SHATTER: '#7ce8ff',
    INFERNO: '#ff9044',
    ASSASSINATE: '#eb78ff',
  };

  // Extra shield shatter bonus against Boss shield
  if (target.shield > 0) {
    target.damageShield(bonusDmg * 1.8);
  }

  const dmgDealt = target.takeDamage(bonusDmg, attacker);
  vfx.spawnFloatingText(
    target.position.clone().setY(2.6),
    `${triggered}! +${Math.round(dmgDealt)}`,
    colorMap[triggered],
    true
  );
  hud.pushToast(`⚡ COMBO ${triggered}!`);
  return dmgDealt;
}
