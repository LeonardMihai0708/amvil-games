import { DIALOGUES, CAMP_TALENTS } from './storyData.js';
import { state } from '../core/state.js';
import { audio } from '../core/audio.js';

export class DialogueUI {
  constructor(hud) {
    this.hud = hud;
    this.dialogueModal = document.getElementById('dialogue-modal');
    this.speakerEl = document.getElementById('dialogue-speaker');
    this.subtitleEl = document.getElementById('dialogue-subtitle');
    this.portraitEl = document.getElementById('dialogue-portrait');
    this.bodyEl = document.getElementById('dialogue-body');
    this.choicesEl = document.getElementById('dialogue-choices');

    this.campModal = document.getElementById('camp-modal');
    this.campGrid = document.getElementById('camp-talents-grid');
    this.campConfirmBtn = document.getElementById('btn-camp-confirm');
  }

  openDialogue(id, heroes, onComplete) {
    const data = DIALOGUES[id];
    if (!data) return;

    state.dialogueOpen = true;
    this.speakerEl.textContent = data.speaker;
    this.subtitleEl.textContent = data.subtitle;
    this.portraitEl.textContent = data.crest;
    this.bodyEl.innerHTML = data.body;
    this.choicesEl.innerHTML = '';

    for (const ch of data.choices) {
      const btn = document.createElement('button');
      btn.className = 'choice-btn';
      btn.innerHTML = `<span class="choice-tag">${ch.tag}</span> ${ch.text}`;
      btn.addEventListener('click', () => {
        audio.playClick();
        ch.effect(heroes);
        this.dialogueModal.classList.add('hidden');
        state.dialogueOpen = false;
        if (ch.toast) this.hud.pushToast(ch.toast);
        if (onComplete) onComplete(ch.id);
      });
      this.choicesEl.appendChild(btn);
    }

    this.dialogueModal.classList.remove('hidden');
  }

  openCampfire(heroes, onComplete) {
    state.campOpen = true;

    // Rest & refill team immediately
    for (const h of heroes) {
      h.downed = false;
      h.hp = h.maxHp;
      h.mana = h.maxMana;
    }
    state.potions = state.maxPotions;

    const selected = {
      kaelen: state.choices.talents.kaelen || CAMP_TALENTS.kaelen[0].id,
      seraphina: state.choices.talents.seraphina || CAMP_TALENTS.seraphina[0].id,
      vex: state.choices.talents.vex || CAMP_TALENTS.vex[0].id,
    };

    this.campGrid.innerHTML = '';
    for (const hero of heroes) {
      const col = document.createElement('div');
      col.className = 'talent-column';
      col.innerHTML = `<h3>${hero.cfg.icon} ${hero.cfg.name}</h3>`;

      for (const tal of CAMP_TALENTS[hero.id]) {
        const opt = document.createElement('button');
        opt.className = `talent-option ${selected[hero.id] === tal.id ? 'selected' : ''}`;
        opt.innerHTML = `<strong>${tal.name}</strong><span>${tal.desc}</span>`;
        opt.addEventListener('click', () => {
          audio.playClick();
          selected[hero.id] = tal.id;
          for (const sibling of col.querySelectorAll('.talent-option')) {
            sibling.classList.remove('selected');
          }
          opt.classList.add('selected');
        });
        col.appendChild(opt);
      }

      this.campGrid.appendChild(col);
    }

    this.campConfirmBtn.onclick = () => {
      audio.playHeal();
      state.choices.talents = { ...selected };
      const kaelen = heroes.find((h) => h.id === 'kaelen');
      const seraphina = heroes.find((h) => h.id === 'seraphina');
      if (kaelen && selected.kaelen === 'juggernaut') {
        kaelen.maxHp += 40;
        kaelen.hp = kaelen.maxHp;
      }
      if (seraphina && selected.seraphina === 'spirit') {
        seraphina.maxMana += 30;
        seraphina.mana = seraphina.maxMana;
      }
      this.campModal.classList.add('hidden');
      state.campOpen = false;
      this.hud.pushToast('🔥 Echipa s-a odihnit! Specializările sunt active.');
      if (onComplete) onComplete();
    };
    this.campModal.classList.remove('hidden');
  }
}
