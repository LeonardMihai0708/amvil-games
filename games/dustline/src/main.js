import * as THREE from "three";
import {
  TEAM,
  SITES,
  SPAWNS,
  WAYPOINTS,
  buildWorld,
  resolveCircle,
  segmentHitsSolid,
  inSite,
  makeFighterMesh,
} from "./map.js";
import { audio } from "./audio.js";
import { reportDustlineProgress } from "./hubBridge.js";

const canvas = document.getElementById("game-canvas");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.08, 140);
scene.add(camera);
const world = buildWorld(scene);

const WEAPONS = {
  knife: { id: "knife", name: "Cuțit", slot: 1, damage: 45, rpm: 90, mag: 1, reserve: 0, spread: 0.01, recoil: 0.01, range: 2.2, auto: false, price: 0 },
  glock: { id: "glock", name: "Glock", slot: 2, damage: 24, rpm: 360, mag: 20, reserve: 80, spread: 0.018, recoil: 0.018, range: 80, auto: false, price: 200 },
  usp: { id: "usp", name: "USP", slot: 2, damage: 26, rpm: 340, mag: 12, reserve: 72, spread: 0.014, recoil: 0.016, range: 85, auto: false, price: 200 },
  ak: { id: "ak", name: "AK-47", slot: 3, damage: 33, rpm: 600, mag: 30, reserve: 90, spread: 0.02, recoil: 0.028, range: 110, auto: true, price: 2700 },
  m4: { id: "m4", name: "M4A1", slot: 3, damage: 30, rpm: 630, mag: 30, reserve: 90, spread: 0.016, recoil: 0.022, range: 110, auto: true, price: 3100 },
  awp: { id: "awp", name: "AWP", slot: 3, damage: 110, rpm: 41, mag: 5, reserve: 20, spread: 0.004, recoil: 0.06, range: 160, auto: false, price: 4750 },
};

const BUY_LIST = [
  { id: "vest", name: "Vestă", price: 650, desc: "Armor 100" },
  { id: "ak", name: "AK-47", price: 2700, desc: "T rifle", team: TEAM.T },
  { id: "m4", name: "M4A1", price: 3100, desc: "CT rifle", team: TEAM.CT },
  { id: "awp", name: "AWP", price: 4750, desc: "Sniper" },
];

const keys = {};
const mouse = { down: false, dx: 0, dy: 0 };
const state = {
  started: false,
  team: TEAM.T,
  phase: "menu",
  round: 1,
  scoreT: 0,
  scoreCT: 0,
  timer: 0,
  freeze: 12,
  roundTime: 115,
  bombTime: 32,
  money: { T: 800, CT: 800 },
  planted: null,
  bombCarrier: null,
  winner: null,
  buyOpen: false,
  matchOver: false,
};

const player = {
  team: TEAM.T,
  x: 0,
  y: 0,
  z: 33,
  vx: 0,
  vz: 0,
  yaw: Math.PI,
  pitch: 0,
  hp: 100,
  armor: 0,
  alive: true,
  crouch: false,
  onGround: true,
  vy: 0,
  weapons: {},
  slot: 2,
  fireCd: 0,
  reloadT: 0,
  useT: 0,
  name: "Tu",
};

let fighters = [];
let tracers = [];
let lastTime = performance.now();
const viewGun = makeViewGun();
camera.add(viewGun);

function makeViewGun() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.1, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.45, roughness: 0.35 })
  );
  body.position.set(0.22, -0.18, -0.42);
  const barrel = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.04, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.5, roughness: 0.3 })
  );
  barrel.position.set(0.22, -0.16, -0.78);
  g.add(body, barrel);
  g.visible = false;
  return g;
}

function currentWeapon() {
  if (player.slot === 4) return { id: "c4", name: "C4", mag: 0, ammo: 0, reserve: 0 };
  return player.weapons[player.slot] || player.weapons[2];
}

function giveLoadout(fighter, team, keepPrimary = false) {
  const pistolId = team === TEAM.T ? "glock" : "usp";
  fighter.weapons = {
    1: makeGun("knife"),
    2: makeGun(pistolId),
  };
  if (keepPrimary && fighter.primaryId) fighter.weapons[3] = makeGun(fighter.primaryId);
  fighter.slot = fighter.weapons[3] ? 3 : 2;
}

function makeGun(id) {
  const def = WEAPONS[id];
  return { ...def, ammo: def.mag, reserve: def.reserve };
}

function spawnFighters() {
  for (const f of fighters) scene.remove(f.mesh);
  fighters = [];
  const playerSpawn = SPAWNS[state.team][2];
  player.team = state.team;
  player.x = playerSpawn.x;
  player.z = playerSpawn.z;
  player.y = 0;
  player.yaw = state.team === TEAM.T ? 0 : Math.PI;
  player.pitch = 0;
  player.hp = 100;
  player.alive = true;
  player.vy = 0;
  player.useT = 0;
  player.reloadT = 0;
  giveLoadout(player, state.team, true);
  if (state.team === TEAM.T) player.slot = 2;

  const makeBot = (team, spawn, idx) => {
    const mesh = makeFighterMesh(team);
    scene.add(mesh);
    const bot = {
      id: `${team}-${idx}`,
      name: team === TEAM.T ? `T-${idx + 1}` : `CT-${idx + 1}`,
      team,
      x: spawn.x,
      z: spawn.z,
      y: 0,
      yaw: team === TEAM.T ? 0 : Math.PI,
      hp: 100,
      armor: 40,
      alive: true,
      mesh,
      weapons: {},
      slot: 2,
      fireCd: 0,
      goal: null,
      think: Math.random() * 0.4,
      isPlayer: false,
    };
    giveLoadout(bot, team, false);
    bot.reactT = 0;
    if (state.round > 1 && Math.random() > 0.4) {
      bot.primaryId = team === TEAM.T ? "ak" : "m4";
      bot.weapons[3] = makeGun(bot.primaryId);
      bot.slot = 3;
    }
    fighters.push(bot);
    return bot;
  };

  SPAWNS.T.forEach((spawn, idx) => {
    if (state.team === TEAM.T && idx === 2) return;
    makeBot(TEAM.T, spawn, idx);
  });
  SPAWNS.CT.forEach((spawn, idx) => {
    if (state.team === TEAM.CT && idx === 2) return;
    makeBot(TEAM.CT, spawn, idx);
  });

  const tSide = living(TEAM.T);
  state.bombCarrier = state.team === TEAM.T ? player : tSide[0] || null;
  state.planted = null;
}

function living(team) {
  const list = fighters.filter((f) => f.alive && f.team === team);
  if (player.alive && player.team === team) list.push(player);
  return list;
}

function allActors() {
  return player.alive ? [...fighters, player] : [...fighters];
}

function startMatch(team) {
  audio.ensure();
  state.started = true;
  state.team = team;
  state.round = 1;
  state.scoreT = 0;
  state.scoreCT = 0;
  state.money = { T: 800, CT: 800 };
  state.matchOver = false;
  player.armor = 0;
  player.primaryId = null;
  document.getElementById("title-screen").classList.add("hidden");
  document.getElementById("end-screen").classList.add("hidden");
  document.getElementById("hud").classList.remove("hidden");
  beginRound();
  reportDustlineProgress({
    status: "playing",
    summary: `Meci Dustline început pe ${team}.`,
    payload: { team, scoreT: 0, scoreCT: 0 },
  });
}

function beginRound() {
  state.phase = "freeze";
  state.timer = state.freeze;
  state.planted = null;
  if (!player.alive) player.armor = 0;
  spawnFighters();
  showBanner(`Runda ${state.round} — Freeze time`);
  openBuy(true);
  lockPointer(false);
}

function endRound(winner, reason) {
  if (state.phase === "end" || state.matchOver) return;
  state.phase = "end";
  state.timer = 4;
  if (winner === TEAM.T) state.scoreT += 1;
  else state.scoreCT += 1;
  state.money[TEAM.T] += winner === TEAM.T ? 3250 : 1900;
  state.money[TEAM.CT] += winner === TEAM.CT ? 3250 : 1900;
  if (state.team === winner) audio.win();
  else audio.lose();
  showBanner(`${winner} câștigă runda — ${reason}`);
  openBuy(false);
  if (state.scoreT >= 6 || state.scoreCT >= 6) {
    state.matchOver = true;
    const won = (state.team === TEAM.T && state.scoreT >= 6) || (state.team === TEAM.CT && state.scoreCT >= 6);
    document.getElementById("end-title").textContent = won ? "Victorie" : "Înfrângere";
    document.getElementById("end-copy").textContent = `Scor final T ${state.scoreT} — ${state.scoreCT} CT`;
    document.getElementById("end-screen").classList.remove("hidden");
    reportDustlineProgress({
      status: won ? "completed" : "failed",
      summary: `Dustline ${state.scoreT}-${state.scoreCT} pe ${state.team}.`,
      payload: { team: state.team, scoreT: state.scoreT, scoreCT: state.scoreCT },
    });
  }
}

function nextRound() {
  if (state.matchOver) return;
  state.round += 1;
  beginRound();
}

function showBanner(text) {
  const el = document.getElementById("banner");
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(() => el.classList.add("hidden"), 2200);
}

function pushKill(text) {
  const feed = document.getElementById("killfeed");
  const row = document.createElement("div");
  row.className = "kill-row";
  row.textContent = text;
  feed.prepend(row);
  setTimeout(() => row.remove(), 3500);
}

function openBuy(open) {
  state.buyOpen = open && state.phase === "freeze" && player.alive;
  document.getElementById("buy-menu").classList.toggle("hidden", !state.buyOpen);
  if (state.buyOpen) {
    lockPointer(false);
    renderBuy();
  }
}

function renderBuy() {
  document.getElementById("buy-money").textContent = String(state.money[state.team]);
  const grid = document.getElementById("buy-grid");
  grid.innerHTML = "";
  for (const item of BUY_LIST) {
    if (item.team && item.team !== state.team) continue;
    const btn = document.createElement("button");
    btn.className = "buy-item";
    btn.type = "button";
    btn.disabled = Boolean(item.disabled) || state.money[state.team] < item.price;
    btn.innerHTML = `<strong>${item.name}</strong><small>$${item.price} · ${item.desc}</small>`;
    btn.addEventListener("click", () => buyItem(item));
    grid.appendChild(btn);
  }
}

function buyItem(item) {
  if (state.phase !== "freeze" || state.money[state.team] < item.price || item.disabled) return;
  if (item.id === "vest") {
    player.armor = 100;
  } else if (WEAPONS[item.id]) {
    player.weapons[3] = makeGun(item.id);
    player.primaryId = item.id;
    player.slot = 3;
  } else {
    return;
  }
  state.money[state.team] -= item.price;
  audio.buy();
  renderBuy();
}

function lockPointer(request) {
  if (request) canvas.requestPointerLock?.();
  else if (document.pointerLockElement) document.exitPointerLock();
}

function eyeHeight() {
  return player.crouch ? 1.12 : 1.62;
}

function applyDamage(target, amount, attacker, weaponName, head) {
  if (!target.alive) return;
  let dmg = amount * (head ? 2.4 : 1);
  if (target.armor > 0) {
    const absorbed = Math.min(target.armor, dmg * 0.45);
    target.armor -= absorbed;
    dmg -= absorbed * 0.5;
  }
  target.hp -= dmg;
  if (target === player) audio.hit();
  if (target.hp <= 0) {
    target.alive = false;
    target.hp = 0;
    if (target.mesh) target.mesh.visible = false;
    const killer = attacker?.name || "Lumea";
    const victim = target.name || "Tu";
    pushKill(`${killer}  [${weaponName}${head ? " HS" : ""}]  ${victim}`);
    if (attacker && attacker !== target) {
      const killerTeam = attacker.team;
      state.money[killerTeam] += 300;
    }
    if (state.bombCarrier === target) {
      state.bombCarrier = living(TEAM.T)[0] || null;
    }
    checkElimination();
  }
}

function checkElimination() {
  if (state.phase !== "live" && state.phase !== "bomb") return;
  if (living(TEAM.T).length === 0 && !state.planted) endRound(TEAM.CT, "T eliminați");
  else if (living(TEAM.CT).length === 0) endRound(TEAM.T, "CT eliminați");
}

function fireWeapon(actor, origin, dir) {
  const gun = actor.weapons[actor.slot] || actor.weapons[2];
  if (!gun || actor.reloadT > 0) return;
  if (gun.id !== "knife" && gun.ammo <= 0) {
    startReload(actor);
    return;
  }
  if (gun.id !== "knife") gun.ammo -= 1;
  actor.fireCd = 60 / gun.rpm;
  if (actor === player) {
    audio.shoot(gun.id === "awp" ? "awp" : gun.slot === 3 ? "rifle" : gun.slot === 2 ? "pistol" : "knife");
    player.pitch = Math.min(1.2, player.pitch + gun.recoil);
    viewGun.position.z = 0.04;
  }

  const spread = gun.spread * (actor === player && player.crouch ? 0.55 : 1) * (actor === player ? 1 : 4.6);
  const shot = dir.clone();
  shot.x += (Math.random() - 0.5) * spread;
  shot.y += (Math.random() - 0.5) * spread;
  shot.z += (Math.random() - 0.5) * spread;
  shot.normalize();

  const ray = new THREE.Raycaster(origin, shot, 0, gun.range);
  const hits = ray.intersectObjects(world.blockers, false);
  const wallDist = hits[0] ? hits[0].distance : gun.range;

  let best = null;
  let bestDist = wallDist;
  let head = false;
  for (const other of allActors()) {
    if (!other.alive || other === actor || other.team === actor.team) continue;
    const hx = other.x;
    const hy = (other === player ? eyeHeight() : 1.58);
    const hz = other.z;
    const bodyDist = rayToSphere(origin, shot, hx, 1.0, hz, 0.38);
    const headDist = rayToSphere(origin, shot, hx, hy, hz, 0.2);
    if (headDist !== null && headDist < bestDist) {
      best = other;
      bestDist = headDist;
      head = true;
    } else if (bodyDist !== null && bodyDist < bestDist) {
      best = other;
      bestDist = bodyDist;
      head = false;
    }
  }

  spawnTracer(origin, shot, bestDist);
  if (best) applyDamage(best, gun.damage, actor, gun.name, head);
}

function rayToSphere(origin, dir, x, y, z, r) {
  const ox = origin.x - x;
  const oy = origin.y - y;
  const oz = origin.z - z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}

function spawnTracer(origin, dir, dist) {
  const geo = new THREE.BufferGeometry().setFromPoints([
    origin.clone(),
    origin.clone().addScaledVector(dir, dist),
  ]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.7 }));
  scene.add(line);
  tracers.push({ line, life: 0.06 });
}

function startReload(actor) {
  const gun = actor.weapons[actor.slot];
  if (!gun || gun.id === "knife" || gun.ammo === gun.mag || gun.reserve <= 0 || actor.reloadT > 0) return;
  actor.reloadT = gun.id === "awp" ? 2.4 : 1.7;
  if (actor === player) audio.reload();
}

function finishReload(actor) {
  const gun = actor.weapons[actor.slot];
  if (!gun) return;
  const need = gun.mag - gun.ammo;
  const take = Math.min(need, gun.reserve);
  gun.ammo += take;
  gun.reserve -= take;
}

function updatePlayer(dt) {
  if (!player.alive) {
    camera.position.set(player.x, 8, player.z + 6);
    camera.lookAt(player.x, 1, player.z);
    viewGun.visible = false;
    return;
  }

  if (document.pointerLockElement === canvas) {
    player.yaw -= mouse.dx * 0.0022;
    player.pitch -= mouse.dy * 0.0022;
    player.pitch = Math.max(-1.25, Math.min(1.25, player.pitch));
  }
  mouse.dx = 0;
  mouse.dy = 0;

  player.crouch = Boolean(keys.ControlLeft || keys.ControlRight);
  const walking = Boolean(keys.ShiftLeft || keys.ShiftRight);
  let speed = player.crouch ? 2.3 : walking ? 2.7 : 5.15;
  if (state.phase === "freeze") speed = 0;

  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const wish = new THREE.Vector3();
  if (keys.KeyW) wish.add(forward);
  if (keys.KeyS) wish.sub(forward);
  if (keys.KeyD) wish.add(right);
  if (keys.KeyA) wish.sub(right);
  if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);

  player.x += wish.x * dt;
  player.z += wish.z * dt;
  const resolved = resolveCircle(player.x, player.z, 0.38);
  player.x = resolved.x;
  player.z = resolved.z;

  if ((keys.Space || keys.Spacebar) && player.onGround && state.phase !== "freeze") {
    player.vy = 6.2;
    player.onGround = false;
  }
  player.vy -= 18 * dt;
  player.y += player.vy * dt;
  if (player.y <= 0) {
    player.y = 0;
    player.vy = 0;
    player.onGround = true;
  }

  camera.position.set(player.x, player.y + eyeHeight(), player.z);
  camera.rotation.order = "YXZ";
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
  viewGun.visible = true;
  viewGun.position.z = THREE.MathUtils.lerp(viewGun.position.z, 0, 1 - Math.exp(-14 * dt));
  viewGun.rotation.x = Math.sin(performance.now() * 0.008) * (wish.lengthSq() ? 0.02 : 0.006);

  player.fireCd = Math.max(0, player.fireCd - dt);
  if (player.reloadT > 0) {
    player.reloadT -= dt;
    if (player.reloadT <= 0) finishReload(player);
  }

  const gun = currentWeapon();
  const canFire = state.phase === "live" || state.phase === "bomb";
  if (canFire && mouse.down && player.slot !== 4 && player.fireCd <= 0) {
    const origin = camera.position.clone();
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    fireWeapon(player, origin, dir);
    if (!gun.auto) mouse.down = false;
  }

  updateUse(dt);
}

function updateUse(dt) {
  const prompt = document.getElementById("use-prompt");
  prompt.classList.add("hidden");
  if (!player.alive || (state.phase !== "live" && state.phase !== "bomb")) {
    player.useT = 0;
    return;
  }
  const site = inSite(player.x, player.z);
  if (state.team === TEAM.T && state.bombCarrier === player && site && !state.planted && keys.KeyE) {
    player.useT += dt;
    prompt.textContent = `Plantezi ${site.id} ${(Math.min(1, player.useT / 3.2) * 100).toFixed(0)}%`;
    prompt.classList.remove("hidden");
    if (player.useT >= 3.2) plantBomb(site, player);
  } else if (state.team === TEAM.CT && state.planted && site && site.id === state.planted.site && keys.KeyE) {
    const dx = player.x - state.planted.x;
    const dz = player.z - state.planted.z;
    if (dx * dx + dz * dz < 6) {
      player.useT += dt;
      prompt.textContent = `Dezamorsezi ${(Math.min(1, player.useT / 5) * 100).toFixed(0)}%`;
      prompt.classList.remove("hidden");
      if (player.useT >= 5) {
        endRound(TEAM.CT, "bomba dezamorsată");
      }
    } else player.useT = 0;
  } else {
    player.useT = 0;
    if (state.team === TEAM.T && state.bombCarrier === player && site && !state.planted) {
      prompt.textContent = `Ține E pentru a planta ${site.id}`;
      prompt.classList.remove("hidden");
    } else if (state.team === TEAM.CT && state.planted) {
      prompt.textContent = "Mergi la C4 și ține E pentru defuse";
      prompt.classList.remove("hidden");
    }
  }
}

let bombMesh = null;
function plantBomb(site, actor) {
  state.planted = { site: site.id, x: actor.x, z: actor.z, timer: state.bombTime };
  state.phase = "bomb";
  state.bombCarrier = null;
  player.useT = 0;
  if (!bombMesh) {
    bombMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.18, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xaa2200, emissiveIntensity: 0.6 })
    );
    scene.add(bombMesh);
  }
  bombMesh.visible = true;
  bombMesh.position.set(actor.x, 0.12, actor.z);
  audio.bomb();
  showBanner(`Bomba plantată pe ${site.id}`);
  state.money.T += 300;
}

function updateBots(dt) {
  for (const bot of fighters) {
    if (!bot.alive) continue;
    bot.fireCd = Math.max(0, bot.fireCd - dt);
    if (bot.reloadT > 0) {
      bot.reloadT -= dt;
      if (bot.reloadT <= 0) finishReload(bot);
    }
    bot.think -= dt;
    if (bot.think <= 0) {
      bot.think = 0.25 + Math.random() * 0.3;
      bot.goal = pickGoal(bot);
    }
    const frozen = state.phase === "freeze" || state.phase === "end";
    if (!frozen && bot.goal) {
      const step = nextPathPoint(bot, bot.goal);
      const dx = step.x - bot.x;
      const dz = step.z - bot.z;
      const dist = Math.hypot(dx, dz) || 1;
      const speed = 4.3;
      const prevX = bot.x;
      const prevZ = bot.z;
      bot.x += (dx / dist) * speed * dt;
      bot.z += (dz / dist) * speed * dt;
      const resolved = resolveCircle(bot.x, bot.z, 0.38);
      bot.x = resolved.x;
      bot.z = resolved.z;
      if (Math.hypot(bot.x - prevX, bot.z - prevZ) < 0.01) {
        bot.stuckT = (bot.stuckT || 0) + dt;
        if (bot.stuckT > 0.45) {
          bot.x += (Math.random() - 0.5) * 1.6;
          bot.z += (Math.random() - 0.5) * 1.6;
          const freed = resolveCircle(bot.x, bot.z, 0.38);
          bot.x = freed.x;
          bot.z = freed.z;
          bot.stuckT = 0;
        }
      } else bot.stuckT = 0;
      bot.yaw = Math.atan2(-dx, -dz);
    }

    const enemy = nearestVisibleEnemy(bot);
    if (!frozen && enemy) bot.reactT = (bot.reactT || 0) + dt;
    else bot.reactT = 0;
    if (!frozen && enemy && bot.reactT > 0.55 && bot.fireCd <= 0) {
      bot.yaw = Math.atan2(-(enemy.x - bot.x), -(enemy.z - bot.z));
      const origin = new THREE.Vector3(bot.x, 1.5, bot.z);
      const targetY = enemy === player ? eyeHeight() : 1.35;
      const dir = new THREE.Vector3(enemy.x - bot.x, targetY - 1.5, enemy.z - bot.z).normalize();
      fireWeapon(bot, origin, dir);
    }

    if (!frozen && bot.team === TEAM.T && state.bombCarrier === bot && !state.planted) {
      const site = inSite(bot.x, bot.z);
      if (site) {
        bot.plantT = (bot.plantT || 0) + dt;
        if (bot.plantT > 3.2) plantBomb(site, bot);
      } else bot.plantT = 0;
    }
    if (!frozen && bot.team === TEAM.CT && state.planted) {
      const dx = bot.x - state.planted.x;
      const dz = bot.z - state.planted.z;
      if (dx * dx + dz * dz < 4) {
        bot.defuseT = (bot.defuseT || 0) + dt;
        if (bot.defuseT > 5.2) endRound(TEAM.CT, "bomba dezamorsată");
      } else bot.defuseT = 0;
    }

    bot.mesh.position.set(bot.x, 0, bot.z);
    bot.mesh.rotation.y = bot.yaw;
    bot.mesh.visible = bot.alive;
  }
}

function pickGoal(bot) {
  if (state.planted) {
    if (bot.team === TEAM.CT) return { x: state.planted.x, z: state.planted.z };
    return { x: state.planted.x + (Math.random() - 0.5) * 6, z: state.planted.z + 3 };
  }
  if (bot.team === TEAM.T) {
    const site = state.round % 2 === 0 ? SITES.B : SITES.A;
    if (state.bombCarrier === bot) return { x: site.x, z: site.z };
    return { x: site.x + (bot.id.charCodeAt(2) % 5) - 2, z: site.z + 2 };
  }
  const hold = state.round % 2 === 0 ? SITES.B : SITES.A;
  if (bot.id.endsWith("1") || bot.id.endsWith("2")) return { x: hold.x, z: hold.z };
  const other = hold.id === "A" ? SITES.B : SITES.A;
  return { x: other.x * 0.4, z: other.z };
}

function nextPathPoint(bot, dest) {
  const distDest = Math.hypot(dest.x - bot.x, dest.z - bot.z);
  if (distDest < 5.5) return dest;
  const wps = WAYPOINTS[bot.team] || [];
  let best = dest;
  let bestScore = distDest;
  for (const wp of wps) {
    const dBot = Math.hypot(wp.x - bot.x, wp.z - bot.z);
    const dDest = Math.hypot(wp.x - dest.x, wp.z - dest.z);
    if (dDest + 1.5 >= distDest || dBot < 1.2) continue;
    const score = dBot * 0.85 + dDest;
    if (score < bestScore) {
      bestScore = score;
      best = wp;
    }
  }
  return best;
}

function nearestVisibleEnemy(bot) {
  let best = null;
  let bestD = 24;
  for (const other of allActors()) {
    if (!other.alive || other.team === bot.team) continue;
    const d = Math.hypot(other.x - bot.x, other.z - bot.z);
    if (d > bestD) continue;
    const eye = 1.5;
    const ty = other === player ? eyeHeight() : 1.4;
    if (segmentHitsSolid(bot.x, eye, bot.z, other.x, ty, other.z)) continue;
    best = other;
    bestD = d;
  }
  return best;
}

function updateRound(dt) {
  if (!state.started || state.matchOver) return;
  if (state.phase === "freeze" || state.phase === "live" || state.phase === "bomb" || state.phase === "end") {
    state.timer -= dt;
  }
  if (state.phase === "bomb" && state.planted) {
    state.planted.timer -= dt;
    if (Math.floor(state.planted.timer * 2) !== Math.floor((state.planted.timer + dt) * 2)) audio.bomb();
    if (state.planted.timer <= 0) endRound(TEAM.T, "bomba a explodat");
  }
  if (state.phase === "freeze" && state.timer <= 0) {
    state.phase = "live";
    state.timer = state.roundTime;
    openBuy(false);
    showBanner("Runda a început");
  } else if (state.phase === "live" && state.timer <= 0 && !state.planted) {
    endRound(TEAM.CT, "timpul a expirat");
  } else if (state.phase === "end" && state.timer <= 0) {
    nextRound();
  }
}

function formatTime(t) {
  const s = Math.max(0, Math.ceil(t));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function updateHud() {
  document.getElementById("score-t").textContent = String(state.scoreT);
  document.getElementById("score-ct").textContent = String(state.scoreCT);
  document.getElementById("round-label").textContent = `RUNDA ${state.round}`;
  const shown = state.phase === "bomb" && state.planted ? state.planted.timer : state.timer;
  document.getElementById("round-timer").textContent = formatTime(shown);
  document.getElementById("phase-label").textContent =
    state.phase === "freeze" ? "FREEZE" : state.phase === "bomb" ? "BOMBĂ" : state.phase === "end" ? "FINAL" : "LIVE";
  document.getElementById("hp-val").textContent = String(Math.max(0, Math.round(player.hp)));
  document.getElementById("armor-val").textContent = String(Math.round(player.armor));
  document.getElementById("money-val").textContent = String(state.money[state.team]);
  const gun = currentWeapon();
  document.getElementById("weapon-name").textContent = gun.name || "C4";
  document.getElementById("ammo-val").textContent = gun.id === "c4" || gun.id === "knife" ? "—" : `${gun.ammo} / ${gun.reserve}`;
  document.getElementById("crosshair").classList.toggle("hidden", document.pointerLockElement !== canvas);
  drawRadar();
}

function drawRadar() {
  const c = document.getElementById("radar");
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 148, 148);
  ctx.fillStyle = "rgba(20,24,18,0.9)";
  ctx.fillRect(0, 0, 148, 148);
  const map = (x, z) => [74 + x * 1.7, 74 + z * 1.7];
  ctx.strokeStyle = "rgba(232,196,122,0.35)";
  ctx.strokeRect(8, 8, 132, 132);
  for (const site of Object.values(SITES)) {
    const [sx, sz] = map(site.x, site.z);
    ctx.fillStyle = site.id === "A" ? "#d59a3a" : "#5aa0d6";
    ctx.fillRect(sx - 4, sz - 4, 8, 8);
  }
  const drawDot = (ent, color) => {
    if (!ent.alive) return;
    const [x, z] = map(ent.x, ent.z);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, z, ent === player ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const f of fighters) drawDot(f, f.team === player.team ? "#9ad18a" : "#e07060");
  drawDot(player, "#f4e2b8");
}

function updateTracers(dt) {
  for (const t of tracers) t.life -= dt;
  tracers = tracers.filter((t) => {
    if (t.life > 0) return true;
    scene.remove(t.line);
    t.line.geometry.dispose();
    return false;
  });
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!state.started) {
    camera.position.set(Math.sin(now * 0.00015) * 18, 10, 28);
    camera.lookAt(0, 1.2, 0);
  } else {
    updateRound(dt);
    updatePlayer(dt);
    updateBots(dt);
    updateHud();
  }
  updateTracers(dt);
  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.addEventListener("keydown", (e) => {
  keys[e.code] = true;
  if (!state.started) return;
  if (e.code === "KeyB") openBuy(!state.buyOpen);
  if (e.code === "KeyR") startReload(player);
  if (e.code === "Digit1") player.slot = 1;
  if (e.code === "Digit2") player.slot = 2;
  if (e.code === "Digit3" && player.weapons[3]) player.slot = 3;
  if (e.code === "Digit4" && state.bombCarrier === player) player.slot = 4;
  if (e.code === "Escape") {
    openBuy(false);
    lockPointer(false);
  }
});
window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
});
window.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== canvas) return;
  mouse.dx += e.movementX || 0;
  mouse.dy += e.movementY || 0;
});
canvas.addEventListener("mousedown", (e) => {
  if (!state.started || state.buyOpen) return;
  if (document.pointerLockElement !== canvas) lockPointer(true);
  if (e.button === 0) mouse.down = true;
});
window.addEventListener("mouseup", (e) => {
  if (e.button === 0) mouse.down = false;
});

document.getElementById("btn-join-t").addEventListener("click", () => startMatch(TEAM.T));
document.getElementById("btn-join-ct").addEventListener("click", () => startMatch(TEAM.CT));
window.addEventListener("keydown", (e) => {
  if (state.started) return;
  if (e.code === "Enter" || e.code === "Digit1") startMatch(TEAM.T);
  if (e.code === "Digit2") startMatch(TEAM.CT);
});
document.getElementById("btn-close-buy").addEventListener("click", () => openBuy(false));
document.getElementById("btn-rematch").addEventListener("click", () => {
  document.getElementById("end-screen").classList.add("hidden");
  document.getElementById("title-screen").classList.remove("hidden");
  document.getElementById("hud").classList.add("hidden");
  state.started = false;
  state.matchOver = false;
});

requestAnimationFrame(animate);
