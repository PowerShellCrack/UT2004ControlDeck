import fs from 'node:fs/promises';
import path from 'node:path';

export const presets = [
  { id: 'stock', name: 'Stock Deathmatch', description: 'No mutators. Clean and familiar.', mutators: [] },
  { id: 'firepit', name: 'Firepit Chaos', description: 'The current private-server mix: UC2, gore, jumps, big heads and low gravity.', mutators: ['UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses','XGame.MutQuadJump','UnrealGame.MutBigHead','UnrealGame.MutLowGrav','UnrealGame.MutGameSpeed'] },
  { id: 'chaos', name: 'Chaos Garage', description: 'Chaos weapons plus UC2, gore and extra jumps.', mutators: ['ChaosGames.ChaosUT','UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses','XGame.MutQuadJump'] },
  { id: 'uc2', name: 'UC2 Arena', description: 'UC2 weapons, Ultra Violent UT and QuadJump.', mutators: ['UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses','XGame.MutQuadJump'] },
  { id: 'lowgrav', name: 'Moon Jump', description: 'Low gravity, QuadJump and BigHead. No weapon replacements.', mutators: ['UnrealGame.MutLowGrav','XGame.MutQuadJump','UnrealGame.MutBigHead'] },
  { id: 'mayhem', name: 'Last Patrol Mayhem', description: 'Low gravity, QuadJump, BigHead and Vampire: frantic stock-client fun.', mutators: ['UnrealGame.MutLowGrav','XGame.MutQuadJump','UnrealGame.MutBigHead','XGame.MutVampire'] },
  { id: 'elite', name: 'Elite & Gore', description: 'Elite Weapons with Ultra Violent UT.', mutators: ['EliteWeapons2K4.MutEliteWeapons','GibableCorpsesVSE.MutGibCorpses'] },
  { id: 'ballistic', name: 'Ballistic Pro', description: 'Ballistic Weapons Pro style; keep other weapon replacements off.', mutators: ['BallisticProV55.Mut_BallisticPro'] },
  { id: 'rpg', name: 'UT2004 RPG', description: 'Persistent XP, levels, abilities, magic weapons and artifacts.', mutators: ['UT2004RPG.MutUT2004RPG'] },
  { id: 'matrix', name: 'Monkey Matrix Moves', description: 'Bullet time and aerial stunts; set the Bullet Time key in client Controls.', mutators: ['Matrix2004_v130.MutMonkeyMatrixMoves'] }
];

export const conflicts = [
  { name: 'Weapon replacement', ids: ['UC2Weapons.MutUC2Weapons','EliteWeapons2K4.MutEliteWeapons','BallisticProV55.Mut_BallisticPro','BallisticProV55.Mut_BallisticClassic','BallisticProV55.Mut_BallisticRealism','BallisticProV55.Mut_BallisticTactical'] },
  { name: 'Gore replacement', ids: ['GibableCorpsesVSE.MutGibCorpses','BallisticProV55.Mut_BallisticPro','BallisticProV55.Mut_BallisticClassic','BallisticProV55.Mut_BallisticRealism','BallisticProV55.Mut_BallisticTactical'] },
  { name: 'Game speed (Matrix forces 100%)', ids: ['Matrix2004_v130.MutMonkeyMatrixMoves','UnrealGame.MutGameSpeed'] }
];

export function mutatorType(item) {
  const id = item.id || '';
  const group = item.group || '';
  const name = item.name || '';
  if (/Gibable|Corpse|Blood|VSE/i.test(`${id} ${group} ${name}`)) return 'Gore & corpses';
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
    const name = field(line, 'FallbackName') || id.split('.').at(-1);
    const description = field(line, 'FallbackDesc').replaceAll('||', ' ');
    const group = field(line, 'GroupName') || 'Other';
    const previous = found.get(id);
    if (!previous || (!previous.description && description)) {
      const item = { id, name, group, description, configurable: Boolean(field(line, 'ConfigMenuClassName')) };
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
  return [...all.values()].sort((a,b) => a.name.localeCompare(b.name));
}

export function validateMutators(ids, catalog) {
  if (!Array.isArray(ids) || ids.length > 64 || new Set(ids).size !== ids.length) throw new Error('Choose a valid, unique mutator list.');
  const known = new Set(catalog.map((item) => item.id));
  for (const id of ids) if (typeof id !== 'string' || !known.has(id)) throw new Error(`Unknown or unavailable mutator: ${id}`);
  return conflicts.flatMap((group) => {
    const selected = group.ids.filter((id) => ids.includes(id));
    return selected.length > 1 ? [{ group: group.name, ids: selected }] : [];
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
  if (server === 'private') return state?.private?.mutators;
  if (server === 'mod') return state?.mod?.[profile];
  return state?.[server]?.mutators;
}

export function supportedMutators(server, profile, stock = false) {
  return server === 'private' || stock || (server === 'mod' && (['Stock','Chaos','UC2','Ballistic','RPG','Matrix'].includes(profile) || /^Custom-[a-z0-9-]+$/.test(profile)));
}
