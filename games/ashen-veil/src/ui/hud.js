import { state } from '../core/state.js';
import { ABILITIES } from '../combat/abilities.js';
import { buildEpilogue } from '../narrative/storyData.js';

export class HUD {
  constructor() {
    this.hudEl = document.getElementById('hud');
    this.partyPanel = document.getElementById('party-panel');
    this.abilitiesRow = document.getElementById('abilities-row');
    this.activeNameEl = document.getElementById('active-hero-name');
    this.activeRoleEl = document.getElementById('active-hero-role');
    this.potionCountEl = document.getElementById('potion-count');
    this.btnPotion = document.getElementById('btn-potion');

    this.actLabelEl = document.getElementById('act-label');
    this.questTextEl = document.getElementById('quest-text');

    this.targetBar = document.getElementById('target-bar');
    this.targetNameEl = document.getElementById('target-name');
    this.targetBadgesEl = document.getElementById('target-badges');
    this.targetHpFill = document.getElementById('target-hp-fill');
    this.targetHpText = document.getElementById('target-hp-text');
    this.bossShieldRow = document.getElementById('boss-shield-row');
    this.bossShieldFill = document.getElementById('boss-shield-fill');

    this.pauseOverlay = document.getElementById('pause-overlay');
    this.btnPause = document.getElementById('btn-pause');
    this.btnAi = document.getElementById('btn-ai');
    this.btnCamera = document.getElementById('btn-camera');
    this.btnMute = document.getElementById('btn-mute');
    this.btnHelp = document.getElementById('btn-help');

    this.interactPrompt = document.getElementById('interact-prompt');
    this.interactText = document.getElementById('interact-text');
    this.toastFeed = document.getElementById('toast-feed');

    this.endModal = document.getElementById('end-modal');
    this.endTitle = document.getElementById('end-title');
    this.endCrest = document.getElementById('end-crest');
    this.endSummary = document.getElementById('end-summary');
    this.endStats = document.getElementById('end-stats');
    this.btnRetryCheckpoint = document.getElementById('btn-retry-checkpoint');

    this.heroCards = {};
    this.abilityBtns = [];
    this.lastActiveHeroId = null;
  }

  init({ heroes, onSelectHero, onTriggerAbility, onUsePotion, onTogglePause, onToggleAI, onToggleCamera, onToggleMute, onToggleHelp }) {
    this.partyPanel.innerHTML = '';
    this.heroCards = {};

    heroes.forEach((hero, index) => {
      const card = document.createElement('div');
      card.className = 'hero-card';
      card.innerHTML = `
        <div class="hero-avatar">
          <span class="hero-key">${index + 1}</span>
          <span>${hero.cfg.icon}</span>
        </div>
        <div class="hero-meta">
          <div class="hero-title-row">
            <span class="hero-name">${hero.cfg.name}</span>
            <span class="hero-approval">0</span>
          </div>
          <div class="mini-bar"><div class="mini-fill-hp" style="width:100%"></div></div>
          <div class="mini-bar mana"><div class="mini-fill-mana" style="width:100%"></div></div>
        </div>
      `;
      card.addEventListener('click', () => onSelectHero(hero.id));
      this.partyPanel.appendChild(card);

      this.heroCards[hero.id] = {
        card,
        hpFill: card.querySelector('.mini-fill-hp'),
        manaFill: card.querySelector('.mini-fill-mana'),
        approval: card.querySelector('.hero-approval'),
      };
    });

    this.btnPotion.addEventListener('click', onUsePotion);
    this.btnPause.addEventListener('click', onTogglePause);
    this.btnAi.addEventListener('click', onToggleAI);
    if (this.btnCamera && onToggleCamera) this.btnCamera.addEventListener('click', onToggleCamera);
    this.btnMute.addEventListener('click', onToggleMute);
    this.btnHelp.addEventListener('click', onToggleHelp);

    this._onTriggerAbility = onTriggerAbility;
    this.lastActiveHeroId = null;
  }

  showHUD(visible) {
    this.hudEl.classList.toggle('hidden', !visible);
  }

  setQuest(actTitle, objectiveText) {
    this.actLabelEl.textContent = actTitle;
    this.questTextEl.textContent = objectiveText;
  }

  pushToast(message) {
    const el = document.createElement('div');
    el.className = 'toast-msg';
    el.textContent = message;
    this.toastFeed.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  setInteractPrompt(visible, text = '') {
    this.interactPrompt.classList.toggle('hidden', !visible);
    if (visible) this.interactText.textContent = text;
  }

  showEndScreen(victory) {
    state.ended = true;
    this.endModal.classList.remove('hidden');
    this.endTitle.textContent = victory ? 'VICTORIE — VĂLUL ÎNCHIS' : 'ECHIPA A FOST ÎNVINSĂ';
    this.endCrest.textContent = victory ? '👑' : '💀';
    this.endSummary.innerHTML = buildEpilogue(victory);

    const mins = Math.floor(state.stats.timeElapsed / 60);
    const secs = Math.floor(state.stats.timeElapsed % 60).toString().padStart(2, '0');
    this.endStats.innerHTML = `
      <div class="stat-card"><strong>${Math.round(state.stats.damageDealt)}</strong><span>Damage Total</span></div>
      <div class="stat-card"><strong>${state.stats.combosTriggered}</strong><span>Combo-uri Declanșate</span></div>
      <div class="stat-card"><strong>${mins}:${secs}</strong><span>Timp Expediție</span></div>
    `;
    this.btnRetryCheckpoint.classList.toggle('hidden', victory);
  }

  hideEndScreen() {
    this.endModal.classList.add('hidden');
  }

  _rebuildHotbar(activeHero) {
    this.abilitiesRow.innerHTML = '';
    this.abilityBtns = [];
    this.activeNameEl.textContent = activeHero.cfg.name;
    this.activeRoleEl.textContent = activeHero.cfg.role;

    for (const ab of ABILITIES[activeHero.id]) {
      const btn = document.createElement('button');
      btn.className = 'ability-btn';
      btn.title = `${ab.name} (${ab.mana} Mana, CD ${ab.cooldown}s): ${ab.desc}`;
      btn.innerHTML = `
        <span class="hotkey">${ab.key}</span>
        <span class="mana-cost">${ab.mana}</span>
        <span class="ability-icon">${ab.icon}</span>
        <span class="ability-label">${ab.name}</span>
        <div class="cd-overlay hidden"></div>
      `;
      btn.addEventListener('click', () => this._onTriggerAbility(ab));
      this.abilitiesRow.appendChild(btn);
      this.abilityBtns.push({
        ab,
        btn,
        cdOverlay: btn.querySelector('.cd-overlay'),
      });
    }
  }

  update(heroes, enemies) {
    // Pause overlay & buttons
    this.pauseOverlay.classList.toggle('hidden', !state.tacticalPause);
    this.btnPause.classList.toggle('active', state.tacticalPause);
    this.btnPause.textContent = state.tacticalPause ? '▶ Continuă [Space]' : '⏸ Pauză [Space]';
    this.btnAi.textContent = state.aiAggressive ? '⚔ AI: Agresiv' : '🛡 AI: Pasiv';

    // Party Cards
    for (const hero of heroes) {
      const cardRef = this.heroCards[hero.id];
      if (!cardRef) continue;
      cardRef.card.classList.toggle('active', hero.id === state.activeHeroId);
      cardRef.card.classList.toggle('downed', hero.downed);
      cardRef.hpFill.style.width = `${(hero.hp / hero.maxHp) * 100}%`;
      cardRef.manaFill.style.width = `${(hero.mana / hero.maxMana) * 100}%`;
      const ap = state.approval[hero.id];
      cardRef.approval.textContent = `${ap >= 0 ? '+' : ''}${ap}`;
    }

    // Active Hero Hotbar
    const activeHero = heroes.find((h) => h.id === state.activeHeroId) || heroes[0];
    if (this.lastActiveHeroId !== activeHero.id) {
      this.lastActiveHeroId = activeHero.id;
      this._rebuildHotbar(activeHero);
    }

    for (const item of this.abilityBtns) {
      const cd = activeHero.cooldowns[item.ab.id] || 0;
      const enoughMana = activeHero.mana >= item.ab.mana;
      const isPrimed =
        state.pendingAbility &&
        state.pendingAbility.heroId === activeHero.id &&
        state.pendingAbility.ability.id === item.ab.id;

      item.btn.classList.toggle('primed', Boolean(isPrimed));
      item.btn.disabled = activeHero.downed || cd > 0.05 || !enoughMana;

      if (cd > 0.05) {
        item.cdOverlay.classList.remove('hidden');
        item.cdOverlay.textContent = cd.toFixed(1);
      } else {
        item.cdOverlay.classList.add('hidden');
      }
    }

    this.potionCountEl.textContent = state.potions;
    this.btnPotion.disabled = state.potions <= 0 || activeHero.downed;

    // Target / Boss Bar
    const boss = enemies.find((e) => e.kind === 'dragon' && !e.dead && e.aggroed);
    const target = state.selectedTarget && !state.selectedTarget.dead ? state.selectedTarget : boss;

    if (target) {
      this.targetBar.classList.remove('hidden');
      this.targetNameEl.textContent = target.name;
      this.targetHpFill.style.width = `${(target.hp / target.maxHp) * 100}%`;
      this.targetHpText.textContent = `${Math.ceil(target.hp)} / ${target.maxHp}`;

      const badges = [];
      if (target.statuses.frozen > 0) badges.push('<span class="status-pill status-frozen">FROZEN</span>');
      if (target.statuses.oiled > 0) badges.push('<span class="status-pill status-oiled">OILED</span>');
      if (target.statuses.sundered > 0) badges.push('<span class="status-pill status-sundered">SUNDERED</span>');
      if (target.statuses.taunted > 0) badges.push('<span class="status-pill status-taunted">TAUNTED</span>');
      const badgeHtml = badges.join('');
      if (this._lastBadgeHtml !== badgeHtml) {
        this.targetBadgesEl.innerHTML = badgeHtml;
        this._lastBadgeHtml = badgeHtml;
      }

      if (target.shield > 0) {
        this.bossShieldRow.classList.remove('hidden');
        this.bossShieldFill.style.width = `${(target.shield / target.maxShield) * 100}%`;
      } else {
        this.bossShieldRow.classList.add('hidden');
      }
    } else {
      this.targetBar.classList.add('hidden');
    }
  }
}
