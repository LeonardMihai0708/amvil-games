import * as THREE from 'three';

import { state, resetRunState, isSimulationFrozen } from './core/state.js';
import { audio } from './core/audio.js';
import { TacticalCamera } from './core/camera.js';
import { WorldLighting } from './world/lighting.js';
import { WorldMap } from './world/mapBuilder.js';
import { createInteractiveProps } from './world/props.js';
import { createEnvironmentMap } from './world/materials.js';
import { createPostFX } from './core/postfx.js';
import { preloadCharacterAssets } from './entities/modelLoader.js';
import { Hero } from './entities/hero.js';
import { Enemy } from './entities/enemy.js';
import { VFXManager } from './entities/vfx.js';
import { ABILITIES } from './combat/abilities.js';
import { resolveCombo } from './combat/combos.js';
import { DialogueUI } from './narrative/dialogueUI.js';
import { HUD } from './ui/hud.js';
import { reportAshenProgress, snapshotFromState } from './core/hubBridge.js';
import { IntroCinematic } from './cinematic/intro.js';

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.28;

const scene = new THREE.Scene();
scene.environment = createEnvironmentMap(renderer);
scene.environmentIntensity = 1.05;
const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.12, 240);
const postfx = createPostFX(renderer, scene, camera);

const tacCamera = new TacticalCamera(camera, canvas);
const lighting = new WorldLighting(scene);
const worldMap = new WorldMap(scene, lighting);
const vfx = new VFXManager(scene, camera);
const hud = new HUD();
const dialogueUI = new DialogueUI(hud);
const intro = new IntroCinematic(camera);

let interactables = [];
let crystals = [];

// Spawn 3 party heroes after GLB preload
const HERO_SPAWNS = {
  kaelen: new THREE.Vector3(0, 0, 38),
  seraphina: new THREE.Vector3(-1.72, 0, 37.45),
  vex: new THREE.Vector3(1.62, 0, 37.62),
};
let heroes = [];

let enemies = [];
const combatCuesPlayed = new Set();

const ENCOUNTER_DEFS = {
  enc1: [
    ['thrall', -2.2, 20],
    ['thrall', 2.2, 18.5],
    ['caster', 0, 14],
  ],
  enc2a: [
    ['stalker', -7, -6],
    ['stalker', 7, -8],
    ['brute', 0, -11],
    ['caster', -3, -15],
  ],
  enc2b: [
    ['thrall', -5, -28],
    ['thrall', 5, -28],
    ['brute', 0, -32],
    ['caster', -6, -37],
    ['caster', 6, -37],
  ],
  boss: [
    ['dragon', 0, -118],
  ],
};

function spawnEncounter(encId) {
  const defs = ENCOUNTER_DEFS[encId] || [];
  for (const [kind, x, z] of defs) {
    const e = new Enemy(kind, encId, scene, new THREE.Vector3(x, 0, z));
    if (kind === 'dragon' && state.choices.altar === 'sabotage') {
      e.hp = Math.round(e.maxHp * 0.82);
      e.statuses.sundered = 999;
    }
    enemies.push(e);
  }
}

function clearEnemies() {
  for (const e of enemies) e.destroy();
  enemies = [];
}

function resetAllProps() {
  for (const item of interactables) {
    item.used = false;
    if (item.beacon) item.beacon.visible = true;
  }
  for (const cr of crystals) {
    cr.detonated = false;
    cr.mesh.visible = true;
    cr.light.intensity = 3.4;
  }
  worldMap.resetGates();
}

function startNewExpedition() {
  resetRunState();
  clearEnemies();
  vfx.clearDynamic();
  resetAllProps();

  for (const h of heroes) h.reset(HERO_SPAWNS[h.id]);
  tacCamera.resetToHero(heroes[0].position, heroes[0].yaw);

  spawnEncounter('enc1');
  spawnEncounter('enc2a');
  spawnEncounter('enc2b');
  spawnEncounter('boss');
  combatCuesPlayed.clear();

  state.started = true;
  hud.showHUD(true);
  hud.hideEndScreen();
  hud.setQuest('ACT I — POARTA EXTERIOARĂ', 'Traversează podul și curăță avangarda Corupției');
  audio.playSceneCue('intro');
  reportAshenProgress({
    status: 'playing',
    summary: 'Expediția în Osthold a început.',
    payload: snapshotFromState(state),
  });
}

function beginGameplayAfterIntro() {
  state.introPlaying = false;
  hud.showHUD(true);
  hud.pushToast('⚔️ Expediția a început! Apasă [SPACE] oricând pentru Pauză Tactică.');
  tacCamera.resetToHero(heroes[0].position, heroes[0].yaw);
  syncPointerLock(true);
}

function startExpeditionWithIntro() {
  startNewExpedition();
  hud.showHUD(false);
  state.introPlaying = true;
  intro.start(() => beginGameplayAfterIntro());
}

function isDescendantOf(obj, ancestor) {
  let cur = obj;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

function retryFromCheckpoint() {
  state.ended = false;
  state.tacticalPause = false;
  state.pendingAbility = null;
  state.selectedTarget = null;
  state.potions = state.maxPotions;
  vfx.clearDynamic();
  hud.hideEndScreen();

  const cpZ =
    state.checkpointAct === 1 ? 38 :
    state.checkpointAct === 2 ? (state.flags.enc2aCleared ? -18 : 3) :
    state.checkpointAct === 3 ? -54 : -92;

  heroes.forEach((h, i) => {
    const pos = new THREE.Vector3((i - 1) * 2.4, 0, cpZ + (i === 0 ? 0 : 2.2));
    h.downed = false;
    h.hp = h.maxHp;
    h.mana = h.maxMana;
    h.guard = 0;
    h.position.copy(pos);
    h.moveTarget = null;
    h.attackTarget = null;
    h.queuedOrder = null;
  });
  tacCamera.resetToHero(heroes[0].position, heroes[0].yaw);

  const candidateEncounters =
    state.checkpointAct === 1 ? ['enc1', 'enc2a', 'enc2b', 'boss'] :
    state.checkpointAct === 2 ? ['enc2a', 'enc2b', 'boss'] : ['boss'];

  for (const encId of candidateEncounters) {
    if (encId !== 'boss' && state.flags[`${encId}Cleared`]) continue;
    enemies = enemies.filter((e) => {
      if (e.encounterId === encId) {
        e.destroy();
        return false;
      }
      return true;
    });
    spawnEncounter(encId);
  }
  state.flags.bossStarted = false;
  state.flags.bossPhase2 = false;
  combatCuesPlayed.clear();
  audio.stopAmbient();
}

function detonateCrystal(crystal, attacker) {
  if (!crystal || crystal.detonated) return;
  crystal.detonated = true;
  crystal.mesh.visible = false;
  crystal.light.intensity = 0;

  audio.playLyriumBoom();
  tacCamera.addShake(0.55);
  vfx.spawnAoERing(crystal.position, 6.8, 0x5ee6ff, 0.6);
  vfx.spawnBurst(crystal.position, 0x5ee6ff, 34, 9.5, 0.24, 0.7);
  vfx.spawnFloatingText(crystal.position.clone().setY(2.2), 'EXPLOSIE LYRIUM!', '#8ee2ff', true);

  for (const e of enemies) {
    if (!e.dead && e.position.distanceTo(crystal.position) <= 6.8) {
      e.statuses.frozen = Math.max(e.statuses.frozen, 6.5);
      e.damageShield(150);
      const dealt = e.takeDamage(95, attacker);
      vfx.spawnFloatingText(e.position.clone().setY(2.1), `FROZEN ${Math.round(dealt)}`, '#7ce8ff');
    }
  }
}

// Helper: active hero getter
function getActiveHero() {
  return heroes.find((h) => h.id === state.activeHeroId) || heroes[0];
}

function selectHero(heroId) {
  const target = heroes.find((h) => h.id === heroId);
  if (!target) return;
  state.activeHeroId = heroId;
  state.pendingAbility = null;
  audio.playClick();
  if (tacCamera.isFirstPerson() && !state.tacticalPause) {
    tacCamera.snapToHero(target.position);
  }
}

function syncCameraModeUi() {
  const first = tacCamera.isFirstPerson();
  const liveFirst = first && !state.tacticalPause;
  if (hud.btnCamera) {
    const label = first ? 'Cameră: 1P' : 'Cameră: 3P';
    if (hud.btnCamera.textContent !== label) hud.btnCamera.textContent = label;
    hud.btnCamera.classList.toggle('active', first);
  }
  const reticle = document.getElementById('aim-reticle');
  if (reticle) reticle.classList.toggle('first-person', liveFirst);
  document.body.classList.toggle('fp-view', liveFirst && state.started && !state.introPlaying);
  if (postfx.setLook) {
    postfx.setLook(liveFirst && state.started && !state.introPlaying
      ? { vignette: 0.22, bloomStrength: 0.28 }
      : { vignette: 0.34, bloomStrength: 0.42 });
  }
}

function toggleCameraMode() {
  if (!state.started || state.introPlaying || state.dialogueOpen || state.campOpen || state.helpOpen || state.ended) return;
  const mode = tacCamera.toggleMode();
  const hero = getActiveHero();
  tacCamera.resetToHero(hero.position, tacCamera.yaw);
  syncCameraModeUi();
  audio.playClick();
  if (state.tacticalPause) {
    hud.pushToast(mode === 'first' ? 'La reluare: Prima persoană' : 'La reluare: Treia persoană');
  } else {
    hud.pushToast(mode === 'first' ? 'Vizualizare: Prima persoană' : 'Vizualizare: Treia persoană');
  }
}

function syncLocalHeroVisibility() {
  const hideLocal = tacCamera.isFirstPerson() && state.started && !state.tacticalPause && !state.introPlaying;
  for (const h of heroes) {
    const hide = hideLocal && h.id === state.activeHeroId && !h.downed;
    h.mesh.visible = !hide;
  }
}

function triggerAbility(ability) {
  const hero = getActiveHero();
  if (!hero.canCast(ability)) return;

  if (ability.type === 'self') {
    state.pendingAbility = null;
    hero.issueOrder({ ability });
    if (state.tacticalPause) {
      hud.pushToast(`⚡ Comandă pregătită: ${hero.cfg.name} → ${ability.name}`);
    }
    return;
  }

  if (!state.tacticalPause) {
    const aim = tacCamera.getForwardXZ();
    if (ability.type === 'unit') {
      const target = hero.pickAimTarget(enemies, null, aim, Math.max(0, ability.range - hero.cfg.range));
      if (!target || target.type === 'lyrium') {
        hud.pushToast('Niciun inamic în față!');
        return;
      }
      if (hero.position.distanceTo(target.position) > ability.range) {
        hud.pushToast('Ținta e prea departe!');
        return;
      }
      state.selectedTarget = target;
      hero.issueOrder({ ability, targetUnit: target });
      audio.playClick();
      return;
    }

    let dest;
    if (ability.id === 'spirit_mend') {
      dest = hero.position.clone();
    } else {
      const target = hero.pickAimTarget(enemies, null, aim, Math.max(0, ability.range - hero.cfg.range));
      dest = target
        ? target.position.clone()
        : hero.position.clone().addScaledVector(aim, Math.min(ability.range, 6.5));
    }
    const clamped = worldMap.clampPosition(dest.x, dest.z, 0.4, state);
    hero.issueOrder({ ability, targetPos: new THREE.Vector3(clamped.x, 0, clamped.z) });
    audio.playClick();
    return;
  }

  // Unit or Ground ability enters aiming mode during tactical pause
  state.pendingAbility = { heroId: hero.id, ability };
  audio.playClick();
}

function usePotion() {
  const hero = getActiveHero();
  if (state.potions <= 0 || hero.downed) return;
  state.potions -= 1;
  audio.playHeal();
  const mainHeal = hero.heal(Math.round(hero.maxHp * 0.55), false);
  vfx.spawnBurst(hero.position, 0x5effa3, 14, 4, 0.14, 0.5);
  vfx.spawnFloatingText(hero.position.clone().setY(2.1), `+${Math.round(mainHeal)} HP`, '#74ee96');
  // Small party splash heal
  for (const h of heroes) {
    if (h !== hero && !h.downed) {
      h.heal(Math.round(h.maxHp * 0.2), false);
    }
  }
}

function wantsPointerLock() {
  return (
    state.started &&
    !state.tacticalPause &&
    !state.dialogueOpen &&
    !state.campOpen &&
    !state.helpOpen &&
    !state.ended &&
    !state.introPlaying
  );
}

function syncPointerLock(requestIfPossible = false) {
  const reticle = document.getElementById('aim-reticle');
  if (!wantsPointerLock()) {
    tacCamera.exitPointerLock();
    canvas.style.cursor = 'default';
    if (reticle) reticle.classList.add('hidden');
    return;
  }
  if (requestIfPossible) tacCamera.requestPointerLock();
  const locked = document.pointerLockElement === canvas;
  canvas.style.cursor = locked ? 'none' : 'default';
  if (reticle) reticle.classList.toggle('hidden', !locked);
}

function togglePause() {
  if (!state.started || state.introPlaying || state.dialogueOpen || state.campOpen || state.ended) return;
  state.tacticalPause = !state.tacticalPause;
  state.pendingAbility = null;
  tacCamera.snap = true;
  audio.playPause(state.tacticalPause);
  syncPointerLock(false);
}

function interactWithProp(prop) {
  if (!prop || prop.used) return;
  if (prop.id === 'knight') {
    audio.playSceneCue('story');
    dialogueUI.openDialogue('knight', heroes, () => {
      prop.used = true;
      if (prop.beacon) prop.beacon.visible = false;
      state.flags.knightResolved = true;
      tryUnlockGate1();
    });
  } else if (prop.id === 'campfire') {
    audio.playSceneCue('camp');
    dialogueUI.openCampfire(heroes, () => {
      prop.used = true;
      if (prop.beacon) prop.beacon.visible = false;
      state.flags.campVisited = true;
      state.checkpointAct = Math.max(state.checkpointAct, 3);
    });
  } else if (prop.id === 'altar') {
    audio.playSceneCue('story');
    dialogueUI.openDialogue('altar', heroes, () => {
      prop.used = true;
      if (prop.beacon) prop.beacon.visible = false;
      state.flags.altarResolved = true;
      state.gate2Open = true;
      worldMap.openGate('gate2');
      state.checkpointAct = 4;
      state.act = 4;
      hud.setQuest('ACT IV — CURTEA DRAGONULUI', 'Înfruntă-l pe Malakor, Wyrm-ul de Cenușă');
      hud.pushToast('🚪 Poarta Dragonului s-a deschis!');
      audio.playSceneCue('gate');
      audio.playDragonRoar();
    });
  }
}

function tryUnlockGate1() {
  if (state.flags.enc1Cleared && state.flags.knightResolved && !state.gate1Open) {
    state.gate1Open = true;
    worldMap.openGate('gate1');
    state.checkpointAct = 2;
    state.act = 2;
    hud.setQuest('ACT II — PĂDUREA DE CRISTALE', 'Curăță vena de Lyrium (Click stânga pe cristalele albastre pentru a le detona!)');
    hud.pushToast('🚪 Poarta podului s-a deschis spre Pădurea de Cristale!');
    audio.playSceneCue('gate');
  }
}

// UI Buttons & Async Rigged Model Preload
const btnStartGame = document.getElementById('btn-start-game');
btnStartGame.disabled = true;
btnStartGame.textContent = 'Se încarcă eroii 3D...';

async function initAssetsAndActors() {
  await preloadCharacterAssets();
  const props = createInteractiveProps(scene, lighting);
  interactables = props.interactables;
  crystals = props.crystals;
  heroes = [
    new Hero('kaelen', scene, HERO_SPAWNS.kaelen),
    new Hero('seraphina', scene, HERO_SPAWNS.seraphina),
    new Hero('vex', scene, HERO_SPAWNS.vex),
  ];

  hud.init({
    heroes,
    onSelectHero: selectHero,
    onTriggerAbility: triggerAbility,
    onUsePotion: usePotion,
    onTogglePause: togglePause,
    onToggleAI: () => {
      state.aiAggressive = !state.aiAggressive;
      audio.playClick();
    },
    onToggleCamera: toggleCameraMode,
    onToggleMute: () => {
      audio.setMuted(!audio.muted);
      hud.btnMute.textContent = audio.muted ? '🔇 Mut' : '🔊 Sunet';
    },
    onToggleHelp: () => {
      state.helpOpen = !state.helpOpen;
      document.getElementById('help-modal').classList.toggle('hidden', !state.helpOpen);
      syncPointerLock(false);
    },
  });

  btnStartGame.disabled = false;
  btnStartGame.textContent = 'ÎNCEPE EXPEDIȚIA';
  syncCameraModeUi();
}

initAssetsAndActors();

btnStartGame.addEventListener('click', () => {
  if (heroes.length === 0) return;
  document.getElementById('title-screen').classList.add('hidden');
  startExpeditionWithIntro();
});

document.getElementById('btn-close-help').addEventListener('click', () => {
  state.helpOpen = false;
  document.getElementById('help-modal').classList.add('hidden');
  syncPointerLock(false);
});

document.getElementById('btn-restart-game').addEventListener('click', () => {
  startNewExpedition();
  hud.pushToast('⚔️ Expediția a început! Apasă [SPACE] oricând pentru Pauză Tactică.');
  syncPointerLock(true);
});

document.getElementById('btn-retry-checkpoint').addEventListener('click', () => {
  retryFromCheckpoint();
  syncPointerLock(true);
});

document.getElementById('interact-prompt').addEventListener('click', () => {
  const active = getActiveHero();
  const near = findNearestInteractable(active.position);
  if (near) interactWithProp(near);
});

// Input state
const keys = {};
const mouseNDC = new THREE.Vector2();
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const mouseButtons = { attack: false, block: false };

window.addEventListener('keydown', (e) => {
  if (state.introPlaying) {
    if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      intro.skip();
    }
    return;
  }
  if (!state.started) {
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && heroes.length > 0) {
      document.getElementById('title-screen').classList.add('hidden');
      startExpeditionWithIntro();
    }
    return;
  }
  const code = e.code;
  keys[code] = true;

  if (code === 'Space') {
    e.preventDefault();
    togglePause();
  } else if (code === 'Digit1') {
    selectHero('kaelen');
  } else if (code === 'Digit2') {
    selectHero('seraphina');
  } else if (code === 'Digit3') {
    selectHero('vex');
  } else if (code === 'Tab') {
    e.preventDefault();
    const idx = heroes.findIndex((h) => h.id === state.activeHeroId);
    const next = heroes[(idx + 1) % heroes.length];
    selectHero(next.id);
  } else if (code === 'KeyQ') {
    triggerAbility(ABILITIES[state.activeHeroId][0]);
  } else if (code === 'KeyE') {
    triggerAbility(ABILITIES[state.activeHeroId][1]);
  } else if (code === 'KeyR') {
    triggerAbility(ABILITIES[state.activeHeroId][2]);
  } else if (code === 'KeyH') {
    usePotion();
  } else if (code === 'KeyC') {
    toggleCameraMode();
  } else if (code === 'KeyG') {
    state.aiAggressive = !state.aiAggressive;
  } else if (code === 'KeyF') {
    const near = findNearestInteractable(getActiveHero().position);
    if (near) interactWithProp(near);
  } else if (code === 'Escape') {
    if (state.pendingAbility) {
      state.pendingAbility = null;
    } else if (state.helpOpen) {
      state.helpOpen = false;
      document.getElementById('help-modal').classList.add('hidden');
      syncPointerLock(false);
    } else if (document.pointerLockElement === canvas) {
      syncPointerLock(false);
    } else {
      togglePause();
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

function getFloorHit(clientX, clientY) {
  const locked = document.pointerLockElement === canvas;
  const x = locked ? window.innerWidth * 0.5 : clientX;
  const y = locked ? window.innerHeight * 0.5 : clientY;
  mouseNDC.x = (x / window.innerWidth) * 2 - 1;
  mouseNDC.y = -(y / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouseNDC, camera);
  const pt = new THREE.Vector3();
  raycaster.ray.intersectPlane(groundPlane, pt);
  return pt;
}

window.addEventListener('mousemove', (e) => {
  if (!state.started || !state.pendingAbility) {
    vfx.setAoEPreview(false);
    return;
  }
  const hit = getFloorHit(e.clientX, e.clientY);
  const ab = state.pendingAbility.ability;
  const color =
    ab.id === 'fireball' ? 0xff6e24 :
    ab.id === 'spirit_mend' ? 0x5effa3 :
    ab.id === 'oil_trap' ? 0xc97f3b : 0x5ee6ff;
  vfx.setAoEPreview(true, hit, ab.radius || 1.6, color);
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseButtons.attack = false;
  if (e.button === 2) mouseButtons.block = false;
});

canvas.addEventListener('mousedown', (e) => {
  if (!state.started || state.introPlaying || state.dialogueOpen || state.campOpen || state.helpOpen || state.ended) return;
  if (wantsPointerLock() && document.pointerLockElement !== canvas) {
    syncPointerLock(true);
  }

  if (!state.tacticalPause) {
    if (e.button === 2) {
      mouseButtons.block = true;
      mouseButtons.attack = false;
      return;
    }
    if (e.button !== 0) return;
    mouseButtons.attack = true;
    const activeHero = getActiveHero();
    const near = findNearestInteractable(activeHero.position);
    const enemyClose = enemies.some((en) => !en.dead && en.position.distanceTo(activeHero.position) < 9);
    if (near && !enemyClose) {
      interactWithProp(near);
      mouseButtons.attack = false;
    }
    return;
  }

  if (e.button === 2) {
    // Cancel pending ability on right click during tactical pause
    state.pendingAbility = null;
    vfx.setAoEPreview(false);
    return;
  }
  if (e.button !== 0) return;

  const hitPt = getFloorHit(e.clientX, e.clientY);
  const activeHero = getActiveHero();

  // Check if clicked on an enemy (via proximity to raycast floor point or mesh raycast)
  let clickedEnemy = null;
  const enemyHits = raycaster.intersectObjects(
    enemies.filter((en) => !en.dead).map((en) => en.mesh),
    true
  );
  if (enemyHits.length > 0) {
    const hitRoot = enemyHits[0].object;
    clickedEnemy = enemies.find((en) => isDescendantOf(hitRoot, en.mesh));
  }
  if (!clickedEnemy && hitPt) {
    // Forgiving radius check on ground plane
    let bestDist = 2.4;
    for (const en of enemies) {
      if (en.dead) continue;
      const r = en.kind === 'dragon' ? 3.8 : 1.7;
      const d = en.position.distanceTo(hitPt);
      if (d < r && d < bestDist) {
        bestDist = d;
        clickedEnemy = en;
      }
    }
  }

  // 1. Handle Pending Ability Cast!
  if (state.pendingAbility) {
    const { ability } = state.pendingAbility;
    if (ability.type === 'ground' && hitPt) {
      const clamped = worldMap.clampPosition(hitPt.x, hitPt.z, 0.4, state);
      activeHero.issueOrder({ ability, targetPos: new THREE.Vector3(clamped.x, 0, clamped.z) });
      state.pendingAbility = null;
      vfx.setAoEPreview(false);
      audio.playClick();
    } else if (ability.type === 'unit' && clickedEnemy) {
      state.selectedTarget = clickedEnemy;
      activeHero.issueOrder({ ability, targetUnit: clickedEnemy });
      state.pendingAbility = null;
      vfx.setAoEPreview(false);
      audio.playClick();
    } else {
      hud.pushToast('Alege o țintă inamică validă!');
    }
    return;
  }

  // 2. Check clicking on party hero in world
  const heroHits = raycaster.intersectObjects(heroes.map((h) => h.mesh), true);
  if (heroHits.length > 0) {
    const obj = heroHits[0].object;
    const hFound = heroes.find((h) => isDescendantOf(obj, h.mesh));
    if (hFound) {
      selectHero(hFound.id);
      return;
    }
  }

  // 3. Check clicking on Enemy
  if (clickedEnemy) {
    state.selectedTarget = clickedEnemy;
    activeHero.queuedOrder = null;
    activeHero.attackTarget = clickedEnemy;
    activeHero.moveTarget = null;
    audio.playClick();
    return;
  }

  // 4. Check clicking on Volatile Lyrium Crystal
  if (hitPt) {
    for (const cr of crystals) {
      if (!cr.detonated && cr.position.distanceTo(hitPt) <= 2.3) {
        activeHero.queuedOrder = null;
        activeHero.attackTarget = cr;
        activeHero.moveTarget = null;
        audio.playClick();
        return;
      }
    }
  }

  // 5. Check clicking on Interactive NPC / Camp / Altar
  if (hitPt) {
    for (const prop of interactables) {
      if (!prop.used && prop.position.distanceTo(hitPt) <= prop.radius + 0.8) {
        if (activeHero.position.distanceTo(prop.position) <= prop.radius + 1.5) {
          interactWithProp(prop);
        } else {
          activeHero.moveTarget = prop.position.clone();
          activeHero.attackTarget = null;
        }
        return;
      }
    }
  }

  // 6. Move active hero to clicked ground point
  if (hitPt) {
    const clamped = worldMap.clampPosition(hitPt.x, hitPt.z, 0.55, state);
    const dest = new THREE.Vector3(clamped.x, 0, clamped.z);
    activeHero.queuedOrder = null;
    activeHero.attackTarget = null;
    activeHero.moveTarget = dest;
    vfx.spawnAoERing(dest, 0.9, 0xe4bf74, 0.35);
  }
});

function findNearestInteractable(pos) {
  for (const prop of interactables) {
    if (!prop.used && prop.position.distanceTo(pos) <= prop.radius + 1.2) {
      return prop;
    }
  }
  return null;
}

function checkProgression() {
  const isCleared = (encId) => enemies.filter((e) => e.encounterId === encId && !e.dead).length === 0;

  if (!state.flags.enc1Cleared && isCleared('enc1')) {
    state.flags.enc1Cleared = true;
    reviveDownedAtRest();
    if (!state.flags.knightResolved) {
      hud.setQuest('ACT I — PODUL RUINAT', 'Vorbește cu Ser Gareth lângă coloana din dreapta');
      hud.pushToast('💬 Vorbește cu cavalerul rănit Ser Gareth pentru a deschide poarta!');
    } else {
      tryUnlockGate1();
    }
  }

  if (!state.flags.enc2aCleared && isCleared('enc2a')) {
    state.flags.enc2aCleared = true;
    reviveDownedAtRest();
  }

  if (!state.flags.enc2bCleared && isCleared('enc2b')) {
    state.flags.enc2bCleared = true;
    reviveDownedAtRest();
    state.act = 3;
    state.checkpointAct = Math.max(state.checkpointAct, 3);
    hud.setQuest('ACT III — SANCTUARUL SÂNGELUI', 'Odihnește-te la Focul de Tabără și rezolvă Altarul Sângelui');
    hud.pushToast('🔥 Drumul spre Sanctuar e liber! Odihnește-te la Focul de Tabără.');
  }

  if (!state.flags.bossDead && state.flags.altarResolved && isCleared('boss')) {
    state.flags.bossDead = true;
    audio.playCombo('INFERNO');
    audio.playSceneCue('victory');
    setTimeout(() => {
      hud.showEndScreen(true);
      reportAshenProgress({
        status: 'completed',
        summary: 'Malakor a căzut. Vălul de deasupra Osthold s-a închis.',
        payload: snapshotFromState(state),
      });
    }, 1100);
  }
}

function reviveDownedAtRest() {
  const anyDowned = heroes.some((h) => h.downed);
  if (!anyDowned) return;
  for (const h of heroes) {
    if (h.downed) {
      h.heal(0, true);
      vfx.spawnFloatingText(h.position.clone().setY(2.2), 'Ridicat!', '#74ee96');
    }
  }
}

// Resize handling
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  postfx.setSize(window.innerWidth, window.innerHeight);
});

// Main Animation Loop
let lastTime = performance.now();
const fallbackFocus = new THREE.Vector3(0, 0, 38);

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (heroes.length === 0) {
    lighting.update(rawDt, fallbackFocus, 1);
    tacCamera.update(fallbackFocus, false, rawDt);
    postfx.render();
    return;
  }

  if (!state.started) {
    for (const h of heroes) h.updateVisuals(rawDt, true);
    lighting.update(rawDt, fallbackFocus, 1);
    intro.updateTitleCamera(now);
    scene.traverse((obj) => {
      if (obj.isSkinnedMesh && obj.skeleton) obj.skeleton.update();
    });
    postfx.render();
    return;
  }

  const presentationPaused = !state.started || state.tacticalPause || state.introPlaying;

  const frozen = isSimulationFrozen();
  const activeHero = getActiveHero();

  // Compute WASD vector relative to camera
  let inX = 0;
  let inZ = 0;
  if (keys['KeyA'] || keys['ArrowLeft']) inX -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) inX += 1;
  if (keys['KeyW'] || keys['ArrowUp']) inZ -= 1;
  if (keys['KeyS'] || keys['ArrowDown']) inZ += 1;

  let worldMoveDir = null;
  if (inX !== 0 || inZ !== 0) {
    if (state.tacticalPause) {
      tacCamera.panByInput(inX, inZ, rawDt);
    } else if (!frozen) {
      const fwd = tacCamera.getForwardXZ();
      const right = tacCamera.getRightXZ();
      worldMoveDir = new THREE.Vector3()
        .addScaledVector(right, inX)
        .addScaledVector(fwd, -inZ);
    }
  }

  // Animate world props (flame, blood shard, beacons)
  const pulseT = now * 0.003;
  for (const prop of interactables) {
    if (prop.flame) {
      prop.flame.scale.y = 0.85 + Math.sin(pulseT * 3.5) * 0.22;
    }
    if (prop.shard) {
      prop.shard.rotation.y += rawDt * 1.4;
      prop.shard.position.y = 3.25 + Math.sin(pulseT) * 0.16;
    }
    if (prop.beacon && !prop.used) {
      prop.beacon.scale.setScalar(1 + Math.sin(pulseT * 1.8) * 0.07);
    }
  }

  if (state.started && !frozen) {
    state.stats.timeElapsed += rawDt;

    const ctx = {
      heroes,
      enemies,
      crystals,
      map: worldMap,
      vfx,
      audio,
      camera: tacCamera,
      hud,
      attackHeld: mouseButtons.attack && !state.tacticalPause,
      blockHeld: mouseButtons.block && !state.tacticalPause,
      aimDir: tacCamera.getForwardXZ(),
      detonateCrystal,
      spawnAdds: () => {
        enemies.push(new Enemy('thrall', 'boss', scene, new THREE.Vector3(-12, 0, -110)));
        enemies.push(new Enemy('thrall', 'boss', scene, new THREE.Vector3(12, 0, -110)));
        enemies.push(new Enemy('caster', 'boss', scene, new THREE.Vector3(0, 0, -128)));
      },
    };

    for (const h of heroes) {
      h.update(rawDt, {
        ...ctx,
        isActive: h.id === state.activeHeroId,
        moveInput: h.id === state.activeHeroId ? worldMoveDir : null,
      });
    }

    for (const e of enemies) {
      e.update(rawDt, ctx);
    }

    for (const e of enemies) {
      if (!e.dead && e.aggroed && !combatCuesPlayed.has(e.encounterId)) {
        combatCuesPlayed.add(e.encounterId);
        if (e.encounterId !== 'boss') audio.playSceneCue('combat');
      }
    }

    worldMap.update(rawDt);
    checkProgression();

    // Check party wipe
    if (heroes.every((h) => h.downed) && !state.ended) {
      audio.playSceneCue('defeat');
      hud.showEndScreen(false);
      reportAshenProgress({
        status: 'failed',
        summary: `Echipa a căzut în Actul ${state.act}.`,
        payload: snapshotFromState(state),
      });
    }
  } else {
    mouseButtons.attack = false;
    mouseButtons.block = false;
    for (const h of heroes) {
      h.blocking = false;
      if (h.selectionRing) h.selectionRing.visible = !state.introPlaying && (h.id === state.activeHeroId || state.tacticalPause);
      h.updateVisuals(rawDt, presentationPaused);
    }
    for (const e of enemies) e.updateVisuals(rawDt, false);
    if (state.started && state.tacticalPause) {
      for (const h of heroes) {
        const dest = h.queuedOrder
          ? (h.queuedOrder.targetUnit ? h.queuedOrder.targetUnit.position : h.queuedOrder.targetPos)
          : (h.attackTarget ? h.attackTarget.position : h.moveTarget);
        vfx.updateOrderLine(h.id, h.position, dest, h.cfg.colorHex, Boolean(dest));
      }
    }
  }

  // Interactable nearby prompt
  if (state.started && !state.introPlaying && !state.dialogueOpen && !state.campOpen && !state.ended) {
    const near = findNearestInteractable(activeHero.position);
    hud.setInteractPrompt(Boolean(near), near ? `[F / Click stânga] ${near.label}` : '');
  } else {
    hud.setInteractPrompt(false);
  }

  vfx.update(rawDt, frozen);
  lighting.update(rawDt, activeHero.position, state.act);
  if (state.introPlaying) {
    intro.update(rawDt);
  } else {
    tacCamera.update(activeHero.position, state.tacticalPause, rawDt, {
      yaw: activeHero.yaw,
      moving: Boolean(activeHero.isMoving),
      blockers: worldMap.cameraBlockers,
      eyeHeight: activeHero.id === 'seraphina' ? 1.56 : 1.62,
    });
  }
  syncLocalHeroVisibility();
  syncCameraModeUi();

  if (state.started && !state.introPlaying) {
    const locked = document.pointerLockElement === canvas;
    canvas.style.cursor = locked ? 'none' : state.pendingAbility ? 'crosshair' : 'default';
    const reticle = document.getElementById('aim-reticle');
    if (reticle) reticle.classList.toggle('blocking', Boolean(getActiveHero().blocking));
    hud.update(heroes, enemies);
    syncPointerLock(false);
  }

  scene.traverse((obj) => {
    if (obj.isSkinnedMesh && obj.skeleton) obj.skeleton.update();
  });
  postfx.render();
}

requestAnimationFrame(animate);
