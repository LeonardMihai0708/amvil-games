import { state } from '../core/state.js';

export const DIALOGUES = {
  knight: {
    speaker: 'Ser Gareth — Ultimul Gardian al Podului',
    subtitle: 'Act I • Poarta Exterioară',
    crest: '🛡️',
    body: `
      Cavalerul se sprijină greu de coloana crăpată, armura lui fiind pătată de cenușă și sânge întunecat.
      <div class="dialogue-quote">„Sigiliul de sub curte a cedat... Malakor se trezește. Am cheia mecanică a porții, dar venele îmi ard de la otravă. Dacă îmi dați ultima fiolă de Lyrium, pot trage pârghiile pasajului și vă pot da și rezerva noastră ascunsă.”</div>
      <div class="dialogue-quote"><strong>Kaelen:</strong> „Un gardian merită o moarte cu onoare, nu să fie stors de magie.”<br/><strong>Seraphina:</strong> „Dacă nu deschidem mecanismul rapid, Corupția ne va copleși înainte de sanctuar.”</div>
    `,
    choices: [
      {
        id: 'honor',
        tag: '[Onoare • Kaelen +10]',
        text: '„Odihnește-te în pace, Ser Gareth. Îți luăm blazonul și deschidem singuri poarta.” (+45 HP maxim pentru toată echipa)',
        effect: (heroes) => {
          state.choices.knight = 'honor';
          state.approval.kaelen += 10;
          state.approval.seraphina -= 2;
          for (const h of heroes) {
            h.maxHp += 45;
            h.hp = Math.min(h.maxHp, h.hp + 45);
          }
        },
        toast: '🛡️ Banner of Resolve: +45 HP maxim pentru echipă! (Kaelen +10)',
      },
      {
        id: 'lyrium',
        tag: '[Pragmatic • Seraphina +10, Vex +6, Kaelen -8]',
        text: '„Iartă-mă, cavalere. Bea fiola de Lyrium și eliberează-ne drumul acum.” (+15% viteză de recuperare la abilități)',
        effect: () => {
          state.choices.knight = 'lyrium';
          state.approval.seraphina += 10;
          state.approval.vex += 6;
          state.approval.kaelen -= 8;
        },
        toast: '🔮 Flux de Lyrium: Cooldown-uri cu 15% mai rapide! (Seraphina +10)',
      },
    ],
  },

  altar: {
    speaker: 'Altarul Sângelui Antic',
    subtitle: 'Act III • Sanctuarul înainte de Dragon',
    crest: '🩸',
    body: `
      Un obelisc de obsidian pulsează cu rune purpurii în fața Porții Dragonului. Magia veche a ordinului încă vibrează în piatră.
      <div class="dialogue-quote"><strong>Seraphina:</strong> „Acest altar canalizează sângele Vălului. Dacă îi absorb energia, vrăjile mele vor arde chiar și solzii de cenușă ai lui Malakor!”<br/><strong>Kaelen:</strong> „Este magie interzisă! Putem purifica piatra în numele Luminii și să ne întărim armurile.”<br/><strong>Vex:</strong> „Sau, știți voi, pot să leg firele runice de poarta din față și să-i aruncăm dragonului o surpriză în cap înainte să înceapă lupta.”</div>
    `,
    choices: [
      {
        id: 'purify',
        tag: '[Kaelen +15, Seraphina -5]',
        text: 'Purifică Altarul prin jurământul Luminii (+14% Armură și +25% Vindecare pentru echipă)',
        effect: () => {
          state.choices.altar = 'purify';
          state.approval.kaelen += 15;
          state.approval.seraphina -= 5;
        },
        toast: '✨ Binecuvântarea Luminii: +14% Armură & +25% Vindecare! (Kaelen +15)',
      },
      {
        id: 'blood',
        tag: '[Seraphina +15, Kaelen -15, Vex +3]',
        text: 'Absoarbe Puterea Sângelui (Fireball devine Blood Boil: +35% damage, rază mai mare & lifesteal)',
        effect: () => {
          state.choices.altar = 'blood';
          state.approval.seraphina += 15;
          state.approval.kaelen -= 15;
          state.approval.vex += 3;
        },
        toast: '🩸 Blood Boil deblocat pentru Seraphina! (Seraphina +15, Kaelen -15)',
      },
      {
        id: 'sabotage',
        tag: '[Vex +15, Kaelen +2, Seraphina -3]',
        text: 'Sabotează sigiliul din umbră (Malakor începe bătălia rănit și cu status SUNDERED permanent!)',
        effect: () => {
          state.choices.altar = 'sabotage';
          state.approval.vex += 15;
          state.approval.kaelen += 2;
          state.approval.seraphina -= 3;
        },
        toast: '🗡️ Capcana lui Vex e pregătită! Malakor va începe bătălia slăbit! (Vex +15)',
      },
    ],
  },
};

export const CAMP_TALENTS = {
  kaelen: [
    {
      id: 'bulwark',
      name: 'Bastion de Fier',
      desc: '+15% Armură și scut mai mare la War Cry.',
    },
    {
      id: 'juggernaut',
      name: 'Forță Neclintită',
      desc: '+20% Damage la toate loviturile și +40 HP maxim.',
    },
  ],
  seraphina: [
    {
      id: 'archmage',
      name: 'Arhimag al Vălului',
      desc: '+20% Fireball Damage și cooldown-uri cu 20% mai rapide.',
    },
    {
      id: 'spirit',
      name: 'Glasul Spiritelor',
      desc: '+35% putere de vindecare pe Spirit Mend și +30 Mana maximă.',
    },
  ],
  vex: [
    {
      id: 'assassin',
      name: 'Lama Tăcută',
      desc: '+25% Damage la atacuri și la Shadow Step.',
    },
    {
      id: 'saboteur',
      name: 'Maestrul Capcanelor',
      desc: 'Fan of Daggers aplică SUNDERED tuturor inamicilor loviți.',
    },
  ],
};

function stanceLabel(score) {
  if (score >= 12) return 'Devotat';
  if (score >= 3) return 'Loial';
  if (score <= -8) return 'Îndoielnic';
  return 'Neutru';
}

export function buildEpilogue(victory) {
  if (!victory) {
    return `
      <p>Întunericul din Osthold a înghițit echipa înainte ca sigiliul lui Malakor să fie refăcut.
      Totuși, ecoul bătăliei tale încă răsună între zidurile ruinate.</p>
      <p><strong>Sfat tactic:</strong> Folosește <strong>Pauza Tactică [SPACE]</strong> când Dragonul desenează conul roșu pe podea și combină <em>Winter's Grasp</em> sau <em>Cristalele de Lyrium</em> cu <em>Shield Bash</em> pentru combo-ul <strong>SHATTER!</strong></p>
    `;
  }

  const knightLine =
    state.choices.knight === 'honor'
      ? 'Blazonul lui Ser Gareth a fost așezat pe mormântul eroilor din Osthold, inspirând o nouă generație de gardieni.'
      : 'Secretul pasajului de Lyrium a salvat timp prețios, dar ordinul încă șoptește despre prețul plătit la pod.';

  const altarLine =
    state.choices.altar === 'purify'
      ? 'Prin purificarea Altarului, Vălul deasupra fortăreței s-a limpezit, iar lumina a alungat ultimele umbre ale Corupției.'
      : state.choices.altar === 'blood'
      ? 'Puterea Sângelui absorbită de Seraphina a topit solzii Wyrm-ului, lăsând în urmă o cicatrice purpurie pe cerul Osthold-ului.'
      : 'Capcana genială a lui Vex a frânt aripile lui Malakor încă din primele secunde, transformând o luptă imposibilă într-un triumf tactic.';

  return `
    <p><strong>Malakor, Wyrm-ul de Cenușă</strong> s-a prăbușit în curtea fortăreței, iar Vălul s-a închis deasupra venei de Lyrium.</p>
    <p>${knightLine} ${altarLine}</p>
    <p><strong>Relația cu Companionii:</strong>
      Kaelen (<em>${stanceLabel(state.approval.kaelen)}, ${state.approval.kaelen >= 0 ? '+' : ''}${state.approval.kaelen}</em>) •
      Seraphina (<em>${stanceLabel(state.approval.seraphina)}, ${state.approval.seraphina >= 0 ? '+' : ''}${state.approval.seraphina}</em>) •
      Vex (<em>${stanceLabel(state.approval.vex)}, ${state.approval.vex >= 0 ? '+' : ''}${state.approval.vex}</em>)
    </p>
  `;
}
