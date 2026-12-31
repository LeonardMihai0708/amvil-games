export const state = {
  started: false,
  introPlaying: false,
  tacticalPause: false,
  dialogueOpen: false,
  campOpen: false,
  helpOpen: false,
  ended: false,

  aiAggressive: true,
  activeHeroId: 'kaelen',
  selectedTarget: null,
  pendingAbility: null, // { heroId, abilityId }

  potions: 5,
  maxPotions: 5,

  act: 1,
  checkpointAct: 1,
  gate1Open: false,
  gate2Open: false,

  flags: {
    enc1Cleared: false,
    knightResolved: false,
    enc2aCleared: false,
    enc2bCleared: false,
    campVisited: false,
    altarResolved: false,
    bossStarted: false,
    bossPhase2: false,
    bossDead: false,
  },

  choices: {
    knight: null, // 'honor' | 'lyrium'
    altar: null,  // 'purify' | 'blood' | 'sabotage'
    talents: {
      kaelen: null,
      seraphina: null,
      vex: null,
    },
  },

  approval: {
    kaelen: 0,
    seraphina: 0,
    vex: 0,
  },

  stats: {
    damageDealt: 0,
    combosTriggered: 0,
    enemiesDefeated: 0,
    timeElapsed: 0,
  },
};

export function resetRunState() {
  state.introPlaying = false;
  state.tacticalPause = false;
  state.dialogueOpen = false;
  state.campOpen = false;
  state.helpOpen = false;
  state.ended = false;
  state.aiAggressive = true;
  state.activeHeroId = 'kaelen';
  state.selectedTarget = null;
  state.pendingAbility = null;
  state.potions = 5;
  state.act = 1;
  state.checkpointAct = 1;
  state.gate1Open = false;
  state.gate2Open = false;

  for (const k of Object.keys(state.flags)) {
    state.flags[k] = false;
  }

  state.choices.knight = null;
  state.choices.altar = null;
  state.choices.talents = { kaelen: null, seraphina: null, vex: null };

  state.approval.kaelen = 0;
  state.approval.seraphina = 0;
  state.approval.vex = 0;

  state.stats.damageDealt = 0;
  state.stats.combosTriggered = 0;
  state.stats.enemiesDefeated = 0;
  state.stats.timeElapsed = 0;
}

export function isSimulationFrozen() {
  return !state.started || state.introPlaying || state.tacticalPause || state.dialogueOpen || state.campOpen || state.helpOpen || state.ended;
}
