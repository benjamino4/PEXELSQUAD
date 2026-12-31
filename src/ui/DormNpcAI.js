/**
 * DormNpcAI.js — Diverse autonomous 16-bit NPC roster, personality archetypes,
 * aisle patrol waypoints, 2–3 person huddle circles near the Golden Piggy Bank,
 * tailored ambient chatter, direct [E]/tap dialogue, and emote reactions.
 */

export const NPC_ARCHETYPES = {
  Rookie: {
    id: 'Rookie',
    label: 'ROOKIE',
    accent: '#67E8F9',
    bg: '#0B1D28',
    speed: 30,
  },
  Veteran: {
    id: 'Veteran',
    label: 'VETERAN',
    accent: '#00E887',
    bg: '#0A2018',
    speed: 35,
  },
  Strategist: {
    id: 'Strategist',
    label: 'STRATEGIST',
    accent: '#FFB800',
    bg: '#211807',
    speed: 33,
  },
  Hothead: {
    id: 'Hothead',
    label: 'HOTHEAD',
    accent: '#FF4D6D',
    bg: '#260C16',
    speed: 40,
  },
};

const ARCHETYPE_LIST = ['Rookie', 'Veteran', 'Strategist', 'Hothead'];

const HAIR_STYLES = ['short', 'spiky', 'bob', 'afro', 'long', 'bald', 'ponytail', 'buzz'];
const HAIR_COLORS = ['#1F2937', '#2B1B0E', '#4A2C1D', '#713F12', '#111827', '#9A3412', '#475569'];
const SKIN_TONES = ['#F5C6A0', '#E8B088', '#D1936B', '#B9784E', '#8D5524', '#FCE0C6'];
const SUIT_SHADES = ['#00B86B', '#059669', '#0D9488', '#047857', '#10B981', '#0F766E'];
const SHOE_COLORS = ['#FFFFFF', '#E2E8F0', '#CBD5E1', '#1E293B'];
const OPTIONAL_JACKETS = ['none', 'none', 'none', 'none', 'bomber', 'hoodie', 'vest'];
const OPTIONAL_ACCESSORIES = ['none', 'none', 'none', 'none', 'none', 'backpack', 'glasses'];
const PLATE_STYLES = ['plain', 'plain', 'striped', 'outlined'];

// 3 natural 2-3 person conversation circles near the Golden Piggy Bank spotlight
export const DORM_HUDDLES = [
  {
    id: 'huddle_west_gold',
    cx: 694,
    cy: 556,
    seats: [
      { x: 670, y: 556 },
      { x: 716, y: 540 },
      { x: 712, y: 576 },
    ],
  },
  {
    id: 'huddle_east_gold',
    cx: 906,
    cy: 556,
    seats: [
      { x: 930, y: 556 },
      { x: 884, y: 540 },
      { x: 888, y: 576 },
    ],
  },
  {
    id: 'huddle_north_gold',
    cx: 800,
    cy: 472,
    seats: [
      { x: 774, y: 476 },
      { x: 826, y: 476 },
      { x: 800, y: 448 },
    ],
  },
];

// Curated patrol & pause points lining bunk beds, main hall aisles, lounge & doors
export const DORM_PATROL_POINTS = [
  { x: 256, y: 344 }, { x: 256, y: 520 }, { x: 256, y: 632 }, { x: 256, y: 786 }, { x: 256, y: 944 },
  { x: 400, y: 468 }, { x: 390, y: 728 }, { x: 468, y: 896 }, { x: 372, y: 1036 },
  { x: 562, y: 292 }, { x: 564, y: 492 }, { x: 582, y: 682 }, { x: 618, y: 848 },
  { x: 800, y: 320 }, { x: 726, y: 332 }, { x: 874, y: 332 },
  { x: 800, y: 678 }, { x: 734, y: 668 }, { x: 866, y: 668 },
  { x: 800, y: 896 }, { x: 690, y: 930 }, { x: 910, y: 930 },
  { x: 1024, y: 292 }, { x: 1036, y: 492 }, { x: 1018, y: 682 }, { x: 992, y: 848 },
  { x: 1210, y: 468 }, { x: 1210, y: 716 }, { x: 1220, y: 1024 },
  { x: 1344, y: 344 }, { x: 1344, y: 520 }, { x: 1344, y: 632 }, { x: 1344, y: 786 }, { x: 1344, y: 944 },
];

function getGameKey(gameId = '', title = '') {
  const txt = `${gameId} ${title}`.toLowerCase();
  if (txt.includes('rhythm') || txt.includes('sprint')) return 'rhythm_sprint';
  if (txt.includes('tug')) return 'tug_of_war';
  if (txt.includes('red') || txt.includes('light') || txt.includes('doll')) return 'red_light';
  return 'default';
}

const AMBIENT_LINES = {
  Rookie: {
    red_light: [
      "My hands won't stop shaking...",
      'Is that doll really that fast?',
      'Stay calm... stay calm...',
      'Wait, what if I sneeze?!',
    ],
    rhythm_sprint: [
      'My timing is terrible...',
      'Does the beat speed up?',
      'Deep breaths before start...',
    ],
    tug_of_war: [
      'My arms feel like jelly...',
      'Hope our team is strong!',
      'Don\'t drop the rope!',
    ],
    default: [
      'Look at that prize pool!',
      'Is it too late to leave?',
      'Those guards creep me out.',
      'I just want one win...',
    ],
  },
  Veteran: {
    red_light: [
      'Freeze BEFORE the turn.',
      'Watch the shoulders, not eyes.',
      'Short steps win Round 1.',
      'I survived this last season.',
    ],
    rhythm_sprint: [
      'Lock on the center beat.',
      'Rhythm beats raw speed.',
      'Don\'t panic on a miss.',
    ],
    tug_of_war: [
      'Pull on the green surge.',
      'Save stamina for the end.',
      'Sync up with the anchor.',
    ],
    default: [
      'Keep your eyes on the doors.',
      'Conserve your nerves.',
      'Crowds panic when sirens hit.',
      'I know how this hall works.',
    ],
  },
  Strategist: {
    red_light: [
      'Stay behind someone tall!',
      'Hug the lane with fewer bots.',
      'Stop a half-second early.',
      'Count the song tempo first.',
    ],
    rhythm_sprint: [
      'Streaks multiply your pace.',
      'Early taps kill momentum.',
      'Watch two tiles ahead.',
    ],
    tug_of_war: [
      'Odds favor steady tension.',
      'Avoid red-zone overpulls.',
      'Pace matters more than haste.',
    ],
    default: [
      'Look at that prize pool!',
      'Piggy bank looks heavy today.',
      '100 in, only a few leave.',
      'Smart plays beat luck.',
    ],
  },
  Hothead: {
    red_light: [
      'Easy win for me.',
      'Try keeping up with me!',
      "I'm sprinting straight through!",
      'Don\'t trip in my lane!',
    ],
    rhythm_sprint: [
      'Perfect combo incoming!',
      'Watch me smoke this track!',
      'Zero misses, watch!',
    ],
    tug_of_war: [
      'I could pull ten of you!',
      'Give me the front spot!',
      'No chance we lose!',
    ],
    default: [
      'Easy win for me.',
      'That gold is ALL mine!',
      'Move out of my way!',
      'Who wants a piece of me?',
    ],
  },
};

const INTERACT_LINES = {
  Rookie: [
    'Hey! Think we can survive?',
    'Those bunks are way too tall...',
    'I heard #455 snuck snacks in.',
    'Do the doors shock you? Nope.',
    'Stay close—safety in numbers!',
  ],
  Veteran: [
    'Tip: brake BEFORE red flashes.',
    'Ignore the noise, watch cues.',
    'Last game ended at the buzzer.',
    'That triangle guard never blinks.',
    'Breathe out when you stop.',
  ],
  Strategist: [
    'Prize grows every elimination.',
    'Check the NE wall for leaders.',
    'Intel terminal has live hints.',
    'Most rush early and get caught.',
    'I estimate 40% pass Round 1.',
  ],
  Hothead: [
    'What? Wanna race to the line?',
    'Stop staring, rookie!',
    "I'm taking the whole piggy bank!",
    'Clear out before the horn!',
    'Don\'t slow me down out there!',
  ],
};

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function padThreeDigit(num) {
  const n = Math.max(1, Math.min(455, Math.round(Number(num) || 1)));
  return String(n).padStart(3, '0');
}

export function pickRandom(arr, rng = Math.random) {
  return arr[Math.floor(rng() * arr.length)];
}

export function faceToward(actor, targetX, targetY) {
  const dx = targetX - actor.x;
  const dy = targetY - actor.y;
  if (Math.abs(dx) > Math.abs(dy)) {
    actor.facing = dx < 0 ? 'left' : 'right';
  } else {
    actor.facing = dy < 0 ? 'up' : 'down';
  }
}

export function getAmbientLine(archetype = 'Rookie', gameId = '', title = '', rng = Math.random) {
  const arch = AMBIENT_LINES[archetype] || AMBIENT_LINES.Rookie;
  const key = getGameKey(gameId, title);
  const pool = arch[key] || arch.default;
  return pickRandom(Math.random() < 0.7 ? pool : arch.default, rng);
}

export function getInteractLine(archetype = 'Rookie', lineIdx = 0) {
  const pool = INTERACT_LINES[archetype] || INTERACT_LINES.Rookie;
  return pool[Math.abs(lineIdx) % pool.length];
}

export function getEmoteReactionLine(archetype = 'Rookie', contextSlot = 'emote_waiting', localNumLabel = '042', rng = Math.random) {
  const p = `#${localNumLabel}`;
  if (contextSlot === 'emote_taunt') {
    const map = {
      Rookie: [`Hey, ${p}! Don't scare me!`, 'Whoa, easy there!', 'Please go easy on me...'],
      Veteran: ['Talk is cheap, kid.', 'Save that energy for Red!', `Careful, ${p}. Pride trips.`],
      Strategist: ['Bold... bad odds though.', 'Confidence ≠ survival.', `Focus on the rules, ${p}.`],
      Hothead: ["You're going down first!", `Bring it on, ${p}!`, 'Big mouth! Race me!'],
    };
    return pickRandom(map[archetype] || map.Hothead, rng);
  }
  if (contextSlot === 'emote_gg') {
    const map = {
      Rookie: [`Thanks ${p}! Good luck!`, 'Hope we both make it!', 'GG! My heart is racing!'],
      Veteran: [`Respect, ${p}.`, 'May the steady win.', 'GG. Watch the buzzer.'],
      Strategist: [`Fair odds, ${p}.`, 'GG! Smart play wins.', 'See you past the line!'],
      Hothead: ['GG... for now!', `Not bad, ${p}!`, 'Winner buys snacks!'],
    };
    return pickRandom(map[archetype] || map.Veteran, rng);
  }
  // WAVE / greeting
  const map = {
    Rookie: [`Hey ${localNumLabel}!`, 'H-hi! Good luck!', 'Oh! Hey there!'],
    Veteran: [`Hey ${localNumLabel}. Stay sharp.`, 'Yo. Ready up.', `Nod to ${p}.`],
    Strategist: [`Hey ${localNumLabel}! Nice suit.`, 'Team up? Maybe.', 'Watch the doors!'],
    Hothead: [`Yo ${localNumLabel}! Ready?`, 'Hey! Eat my dust!', 'Game on!'],
  };
  return pickRandom(map[archetype] || map.Rookie, rng);
}

/**
 * Generates `count` (18–25) diverse NPC definitions with unique 3-digit numbers
 * in `001`–`455`, varied hairstyles, skin tones, personalities, and starting
 * positions across bunk aisles and central Piggy Bank conversation circles.
 */
export function createDormNpcRoster(count = 22, excludeNumber = 42, seed = 20261231) {
  const safeCount = Math.max(18, Math.min(25, count));
  const rng = makeRng(seed);
  const usedNumbers = new Set([Math.max(1, Math.min(455, Number(excludeNumber) || 42))]);
  const roster = [];

  // Pre-seed iconic-feeling distinct numbers first, then random unique 001..455
  const seedFavs = [1, 7, 19, 67, 101, 128, 199, 212, 218, 240, 276, 303, 324, 388, 411, 455];
  const pickUniqueNum = (idx) => {
    if (idx < seedFavs.length && !usedNumbers.has(seedFavs[idx])) {
      usedNumbers.add(seedFavs[idx]);
      return seedFavs[idx];
    }
    for (let tries = 0; tries < 200; tries++) {
      const n = 1 + Math.floor(rng() * 455);
      if (!usedNumbers.has(n)) {
        usedNumbers.add(n);
        return n;
      }
    }
    return 100 + idx;
  };

  // Assign the first 8 NPCs into the 3 Golden Piggy Bank conversation circles!
  let huddleCursor = 0;
  const huddleAssignments = [];
  for (let h = 0; h < DORM_HUDDLES.length; h++) {
    const circle = DORM_HUDDLES[h];
    const groupSize = h < 2 ? 3 : 2;
    for (let s = 0; s < groupSize; s++) {
      huddleAssignments.push({ huddleId: circle.id, cx: circle.cx, cy: circle.cy, seat: circle.seats[s] });
    }
  }

  for (let i = 0; i < safeCount; i++) {
    const num = pickUniqueNum(i);
    const numCode = padThreeDigit(num);
    const archetype = ARCHETYPE_LIST[i % ARCHETYPE_LIST.length];
    const hair = HAIR_STYLES[i % HAIR_STYLES.length];
    const hairColor = pickRandom(HAIR_COLORS, rng);
    const skinTone = pickRandom(SKIN_TONES, rng);
    const bodyColor = pickRandom(SUIT_SHADES, rng);
    const shoes = pickRandom(SHOE_COLORS, rng);
    const jacket = pickRandom(OPTIONAL_JACKETS, rng);
    const acc = pickRandom(OPTIONAL_ACCESSORIES, rng);
    const plateStyle = pickRandom(PLATE_STYLES, rng);

    const isHuddler = huddleCursor < huddleAssignments.length;
    let x;
    let y;
    let aiMode;
    let huddleRef = null;
    if (isHuddler) {
      const ha = huddleAssignments[huddleCursor++];
      x = ha.seat.x;
      y = ha.seat.y;
      aiMode = 'huddle';
      huddleRef = { id: ha.huddleId, cx: ha.cx, cy: ha.cy, seatX: ha.seat.x, seatY: ha.seat.y };
    } else {
      const pt = DORM_PATROL_POINTS[(i * 3) % DORM_PATROL_POINTS.length];
      x = pt.x + Math.round((rng() - 0.5) * 18);
      y = pt.y + Math.round((rng() - 0.5) * 14);
      aiMode = 'patrol';
    }

    roster.push({
      id: `dorm_npc_${numCode}`,
      name: `PLAYER ${numCode}`,
      isNpc: true,
      archetype,
      number: num,
      numberCode: numCode,
      x,
      y,
      aiMode,
      huddleRef,
      interactIdx: i,
      waitTimer: isHuddler ? (2.5 + rng() * 5.0) : (0.6 + rng() * 2.4),
      config: {
        number: num,
        numberCode: numCode,
        bodyColor,
        skinTone,
        hair,
        hairColor,
        shoes,
        jacket,
        accessory: acc,
        mask: 'none',
        plateStyle,
      },
    });
  }

  return roster;
}

/**
 * Lightweight actor-to-actor soft separation so NPCs never stack or clip
 * inside one another or the local player.
 */
export function separateDormActors(actors, resolveFn, minDist = 20) {
  const minDistSq = minDist * minDist;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i];
    for (let j = i + 1; j < actors.length; j++) {
      const b = actors[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dSq = dx * dx + dy * dy;
      if (dSq > 0.0001 && dSq < minDistSq) {
        const d = Math.sqrt(dSq);
        const push = (minDist - d) * 0.5;
        const nx = dx / d;
        const ny = dy / d;
        if (a.isLocal) {
          // Local player gently nudges NPCs aside instead of getting shoved
          const rb = resolveFn(b.x + nx * push * 1.8, b.y + ny * push * 1.8);
          b.x = rb.x;
          b.y = rb.y;
        } else if (b.isLocal) {
          const ra = resolveFn(a.x - nx * push * 1.8, a.y - ny * push * 1.8);
          a.x = ra.x;
          a.y = ra.y;
        } else {
          const ra = resolveFn(a.x - nx * push, a.y - ny * push);
          const rb = resolveFn(b.x + nx * push, b.y + ny * push);
          a.x = ra.x;
          a.y = ra.y;
          b.x = rb.x;
          b.y = rb.y;
        }
      }
    }
  }
}
