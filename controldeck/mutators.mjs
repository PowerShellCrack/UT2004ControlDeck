import fs from 'node:fs/promises';
import path from 'node:path';

export const presets = [
  { id: 'stock', name: 'Stock Deathmatch', description: 'No mutators. Clean and familiar.', mutators: [] },
  { id: 'firepit', name: 'Firepit Chaos', description: 'The current private-server mix: UC2, gore, jumps, big heads and low gravity.', mutators: ['UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses','XGame.MutQuadJump','UnrealGame.MutBigHead','UnrealGame.MutLowGrav','UnrealGame.MutGameSpeed'] },
  { id: 'chaos', name: 'Chaos Garage', description: 'Chaos weapons plus UC2, gore and extra jumps.', mutators: ['ChaosGames.ChaosUT','UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses','XGame.MutQuadJump'] },
  { id: 'uc2', name: 'UC2 Arena', description: 'UC2 weapons, Ultra Violent UT and QuadJump.', mutators: ['UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses','XGame.MutQuadJump'] },
  { id: 'lowgrav', name: 'Moon Jump', description: 'Low gravity, QuadJump and BigHead. No weapon replacements.', mutators: ['UnrealGame.MutLowGrav','XGame.MutQuadJump','UnrealGame.MutBigHead'] },
  { id: 'mayhem', name: 'Last Patrol Mayhem', description: 'Low gravity, QuadJump, BigHead and Vampire: frantic stock-client fun.', mutators: ['UnrealGame.MutLowGrav','XGame.MutQuadJump','UnrealGame.MutBigHead','XGame.MutVampire'] },
  { id: 'mayhemzoom', name: 'Mayhem Zoom InstaGib', description: 'One-shot sniper zoom, low gravity, QuadJump, gore, fast firing, regeneration and Vampire.', mutators: ['XGame.MutZoomInstagib','UnrealGame.MutLowGrav','XGame.MutQuadJump','UnrealGame.MutBigHead','GibableCorpsesVSE.MutGibCorpses','UnrealGame.MutGameSpeed','UnrealGame.MutBerserk','XGame.MutRegen','XGame.MutVampire'] },
  { id: 'mayhemchaos', name: 'Mayhem Chaos Weapons', description: 'Chaos weapons including its sniper, low gravity, QuadJump, gore, fast firing, regeneration and Vampire.', mutators: ['ChaosGames.ChaosUT','UnrealGame.MutLowGrav','XGame.MutQuadJump','UnrealGame.MutBigHead','GibableCorpsesVSE.MutGibCorpses','UnrealGame.MutGameSpeed','UnrealGame.MutBerserk','XGame.MutRegen','XGame.MutVampire','XGame.MutFastWeapSwitch'] },
  { id: 'elite', name: 'Elite & Gore', description: 'Elite Weapons with Ultra Violent UT.', mutators: ['EliteWeapons2K4.MutEliteWeapons','GibableCorpsesVSE.MutGibCorpses'] },
  { id: 'ballistic', name: 'Ballistic Pro', description: 'Ballistic Weapons Pro style; keep other weapon replacements off.', mutators: ['BallisticProV55.Mut_BallisticPro'] },
  { id: 'rpg', name: 'UT2004 RPG', description: 'Persistent XP, levels, abilities, magic weapons and artifacts.', mutators: ['UT2004RPG.MutUT2004RPG'] },
  { id: 'matrix', name: 'Monkey Matrix Moves', description: 'Bullet time and aerial stunts; set the Bullet Time key in client Controls.', mutators: ['Matrix2004_v130.MutMonkeyMatrixMoves'] }
];

export const conflicts = [
  { name: 'Weapon replacement', ids: ['UC2Weapons.MutUC2Weapons','EliteWeapons2K4.MutEliteWeapons','BallisticProV55.Mut_BallisticPro','BallisticProV55.Mut_BallisticClassic','BallisticProV55.Mut_BallisticRealism','BallisticProV55.Mut_BallisticTactical'] },
  { name: 'InstaGib replaces normal weapons', ids: ['XGame.MutInstaGib','XGame.MutZoomInstagib','ChaosGames.ChaosUT','ChaosGames.MutChaosArena','UC2Weapons.MutUC2Weapons','EliteWeapons2K4.MutEliteWeapons','BallisticProV55.Mut_BallisticPro','BallisticProV55.Mut_BallisticClassic','BallisticProV55.Mut_BallisticRealism','BallisticProV55.Mut_BallisticTactical'], requires: ['XGame.MutInstaGib','XGame.MutZoomInstagib'] },
  { name: 'InstaGib variants', ids: ['AWInstaGib.AWInstaGibMut','XGame.MutInstaGib','XGame.MutZoomInstagib'] },
  { name: 'Life After Death variants', ids: ['LAD.LADMut','LAD.LADZombieFestMut'] },
  { name: 'Gore replacement', ids: ['GibableCorpsesVSE.MutGibCorpses','BallisticProV55.Mut_BallisticPro','BallisticProV55.Mut_BallisticClassic','BallisticProV55.Mut_BallisticRealism','BallisticProV55.Mut_BallisticTactical'] },
  { name: 'Game speed (Matrix forces 100%)', ids: ['Matrix2004_v130.MutMonkeyMatrixMoves','UnrealGame.MutGameSpeed'] }
];

export function mutatorType(item) {
  const id = item.id || '';
  const group = item.group || '';
  const name = item.name || '';
  if (/Gibable|Corpse|Blood|VSE/i.test(`${id} ${group} ${name}`)) return 'Gore & corpses';
  if (/^LAD\./i.test(id)) return 'Life & death';
  if (/^RandomMapMutator\./i.test(id)) return 'Map rotation';
  if (/^FullAmmo\./i.test(id)) return 'Weapons';
  if (/^GameBots2004\./i.test(id)) return 'External bots';
  if (/^Matrix2004_v130\./i.test(id)) return 'Movement';
  if (/RewindCollision/i.test(id)) return 'Game rules';
  if (/Jump|Gravity|Movement|Air Control/i.test(`${id} ${group} ${name}`)) return 'Movement';
  if (/Vehicle|Wheels|Stunt/i.test(`${id} ${group} ${name}`)) return 'Vehicles';
  if (/HUD/i.test(`${id} ${group} ${name}`)) return 'HUD & interface';
  if (/^UT2004RPG\./i.test(id)) return 'Progression';
  if (/^(UC2Weapons|EliteWeapons2K4|BallisticProV55|ChaosGames)\./i.test(id) || /weapon|arena|ballistic|weapswitch/i.test(`${group} ${name}`)) return 'Weapons';
  if (/BigHead|Species/i.test(`${id} ${group} ${name}`)) return 'Player appearance';
  if (/Adrenaline|Berserk|DoubleDamage|GameSpeed|Regen|Vampire|SuperWeapon/i.test(`${id} ${group} ${name}`)) return 'Game rules';
  return group && group !== 'Other' ? group : 'Other';
}

function field(line, name) {
  const match = line.match(new RegExp(`(?:^|[,\\(])${name}=("(?:[^"]|"")*"|[^,]*)`, 'i'));
  if (!match) return '';
  return match[1].replace(/^"|"$/g, '').replaceAll('""', '"').trim();
}

export function parseMutators(text) {
  const found = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!/^\s*Mutator=\(/i.test(line)) continue;
    const id = field(line, 'ClassName');
    if (!id || !id.includes('.')) continue;
    const fallback = field(line, 'FallbackName') || id.split('.').at(-1);
    const name = id === 'ChaosGames.ChaosUT' ? 'Chaos Weapons (ChaosUT2: Evolution)' : fallback;
    const fallbackDescription = field(line, 'FallbackDesc').replaceAll('||', ' ');
    const description = id.startsWith('GameBots2004.') ? `External GameBots support; not a stock bot toggle. Use a separate GameBots server and Java bot. ${fallbackDescription}` : fallbackDescription;
    const group = field(line, 'GroupName') || 'Other';
    const previous = found.get(id);
    if (!previous || (!previous.description && description)) {
      const item = { id, name, group, description, configurable: Boolean(field(line, 'ConfigMenuClassName')), ...(id.startsWith('GameBots2004.') ? { external: true } : {}) };
      found.set(id, { ...item, type: mutatorType(item) });
    }
  }
  return [...found.values()];
}

export async function readCatalog(systemDir, fragOps = false) {
  const dirs = fragOps ? [path.resolve(systemDir, '..', 'FragOps', 'System')] : [systemDir];
  const all = new Map();
  for (const dir of dirs) {
    let files = [];
    try { files = await fs.readdir(dir, { withFileTypes: true }); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    for (const file of files.filter((item) => item.isFile() && item.name.toLowerCase().endsWith('.ucl'))) {
      const text = await fs.readFile(path.join(dir, file.name), 'latin1');
      for (const mutator of parseMutators(text)) if (!all.has(mutator.id)) all.set(mutator.id, mutator);
    }
  }
  if (!fragOps && systemDir && !all.has('ChaosGames.ChaosUT')) {
    const chaosSystem = path.resolve(systemDir, '..', 'ChaosUT2', 'System');
    try {
      await Promise.all([fs.access(path.join(chaosSystem, 'ChaosGames.u')), fs.access(path.join(chaosSystem, 'ChaosUT.u'))]);
      const item = { id: 'ChaosGames.ChaosUT', name: 'Chaos Weapons (ChaosUT2: Evolution)', group: 'ChaosUT', description: 'Adds the ChaosUT2 weapon set, including the Chaos Pulse Pistol, Claw, Cutter, crossbow and more.', configurable: true };
      all.set(item.id, { ...item, type: mutatorType(item) });
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return [...all.values()].sort((a,b) => a.name.localeCompare(b.name));
}

export function validateMutators(ids, catalog) {
  if (!Array.isArray(ids) || ids.length > 64 || new Set(ids).size !== ids.length) throw new Error('Choose a valid, unique mutator list.');
  const known = new Set(catalog.map((item) => item.id));
  for (const id of ids) {
    if (typeof id !== 'string') throw new Error('Invalid mutator selection. Refresh the dashboard and select mutators again.');
    if (!known.has(id)) throw new Error(`Unknown or unavailable mutator: ${id}`);
    if (catalog.find((item) => item.id === id)?.external) throw new Error('GameBots is an external bot system. Use the External Bots panel, not a stock mutator.');
  }
  return conflicts.flatMap((group) => {
    const selected = group.ids.filter((id) => ids.includes(id));
    return selected.length > 1 && (!group.requires || group.requires.some((id) => ids.includes(id))) ? [{ group: group.name, ids: selected }] : [];
  });
}

export function getDefaultMutators(server, profile) {
  if (profile === 'RPG') return ['UT2004RPG.MutUT2004RPG'];
  if (profile === 'Matrix') return ['Matrix2004_v130.MutMonkeyMatrixMoves'];
  if (server === 'fragops' && !profile) return ['UnrealGame.MutLowGrav','XGame.MutQuadJump','UnrealGame.MutBigHead','XGame.MutVampire'];
  if (server === 'private') return ['UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses','XGame.MutQuadJump','UnrealGame.MutBigHead','UnrealGame.MutLowGrav','UnrealGame.MutGameSpeed'];
  if (server === 'mod' && profile === 'Chaos') return ['ChaosGames.ChaosUT','UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses','XGame.MutQuadJump'];
  if (server === 'mod' && profile === 'UC2') return ['UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses','XGame.MutQuadJump'];
  if (server === 'mod' && profile === 'Ballistic') return ['BallisticProV55.Mut_BallisticPro'];
  return [];
}

export function getOverride(state, server, profile) {
  const entry = server === 'mod' ? state?.mod?.[profile] : state?.[server];
  if (entry == null) return undefined;
  const value = Array.isArray(entry) ? entry : entry.mutators;
  if (value == null) return undefined;
  return normalizeMutatorIds(value);
}

function normalizeMutatorIds(value) {
  if (Array.isArray(value)) return value.flatMap(normalizeMutatorIds);
  if (value && typeof value === 'object' && Array.isArray(value.value) && (value.Count === undefined || value.Count === value.value.length)) return normalizeMutatorIds(value.value);
  return [value];
}

export function supportedMutators(server, profile, stock = false) {
  return server === 'private' || stock || (server === 'mod' && (['Stock','Chaos','UC2','Ballistic','RPG','Matrix'].includes(profile) || /^Custom-[a-z0-9-]+$/.test(profile)));
}
