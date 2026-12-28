import fs from 'node:fs/promises';
import path from 'node:path';

export const profiles = [
  { id: 'Stock', title: 'Stock Deathmatch', serverLabel: 'Stock Deathmatch', kind: 'ARENA', icon: 'crosshair', description: 'Clean stock UT2004 deathmatch. No third-party mods required.', detail: 'Default installer profile. Stock UT2004 client.', standalone: false },
  { id: 'Chaos', title: 'Chaos', serverLabel: 'Chaos mod', kind: 'ARENA', icon: 'bolt', description: 'Chaos weapons, UC2, Ultra Violent UT and QuadJump.', detail: 'Default public profile. Stock UT2004 client.', standalone: false },
  { id: 'UC2', title: 'UC2', serverLabel: 'UC2 mod', kind: 'ARENA', icon: 'car', description: 'UC2 weapons, Ultra Violent UT and QuadJump.', detail: 'Stock UT2004 client.', standalone: false },
  { id: 'Ballistic', title: 'Ballistic', serverLabel: 'Ballistic mod', kind: 'ARENA', icon: 'crosshair', description: 'Ballistic Weapons Definitive Edition: Pro style.', detail: 'Stock UT2004 client; Ballistic assets required.', standalone: false },
  { id: 'RPG', title: 'UT2004 RPG', serverLabel: 'RPG mod', kind: 'ARENA', icon: 'bolt', description: 'Persistent XP, levels, abilities, magic weapons and artifacts.', detail: 'UT2004RPG v2.2; stock UT2004 client with auto-download. CTF, Double Domination and Bombing Run do not award objective XP.', standalone: false, clientRequired: false, mutators: ['UT2004RPG.MutUT2004RPG'], packages: ['UT2004RPG','UTRPGTextures','UTRPGTextures2','UTRPGStatics','UTRPGStatics2'], map: 'DM-Rankin', game: 'XGame.xDeathMatch' },
  { id: 'Matrix', title: 'Monkey Matrix Moves', serverLabel: 'Monkey Matrix mod', kind: 'ARENA', icon: 'bolt', description: 'Bullet time, double jumps, wall runs, air dodges and hover.', detail: 'MonkeyMatrixMoves 2004 v1.30; stock client with auto-download. Set the Bullet Time key in UT2004 Controls. Standard modes only: not Onslaught or Assault.', standalone: false, clientRequired: false, mutators: ['Matrix2004_v130.MutMonkeyMatrixMoves'], packages: ['Matrix2004_v130','MonkeyMatrixInterface','matrixrings'], map: 'DM-Rankin', game: 'XGame.xDeathMatch' },
  { id: 'Jailbreak', title: 'Jailbreak', serverLabel: 'Jailbreak mod', kind: 'TEAM', icon: 'shield', description: 'Frag opponents, raid their jail and free your crew.', detail: 'Stock UT2004 client; Jailbreak assets required.', standalone: false, map: 'JB-CastleBreak-Gold', game: 'Jailbreak.Jailbreak', packages: ['Jailbreak','JBAddonAvenger','JBAddonCelebration','JBAddonJailFightTally','JBAddonLlama','JBAddonProtection','JBAddonTeleport','JBScreen','JBToolbox','JBToolbox2'] },
  { id: 'Carball', title: 'Carball', serverLabel: 'Carball mod', kind: 'SPORT', icon: 'car', description: 'Vehicle soccer, giant ball, power-ups and chaos.', detail: 'Stock UT2004 client; Carball assets required.', standalone: false, map: 'CB-CarballStadium', game: 'CBall.CB_Game', packages: ['CBall'] },
  { id: 'Deathball', title: 'Deathball', serverLabel: 'Deathball mod', kind: 'SPORT', icon: 'ball', description: 'First-person sports with passing, volleys and goalkeepers.', detail: 'Install the Deathball 24w UT2004 client and run Play Deathball.cmd from the Deathball folder.', standalone: true, clientRequired: true, client: { downloadUrl: 'https://www.moddb.com/mods/deathball1/downloads/deathball-24w-exe', downloadLabel: 'Deathball 24w client (Windows installer)', alternateUrl: 'https://www.moddb.com/mods/deathball1/downloads/deathball-24w-zip', alternateLabel: 'Deathball 24w ZIP (manual install)', launchCommand: 'Play Deathball.cmd', launchLabel: 'Run from the Deathball folder', notes: 'This is the UT2004 release, not the separate UT2003 Deathball mod. Install 24w, then run Play Deathball.cmd from the Deathball folder; UT2004.exe -mod=deathball is also supported.' } },
  { id: 'FragOps', title: 'FragOps', serverLabel: 'FragOps mod', kind: 'TACTICAL', icon: 'crosshair', description: 'Tactical missions with an assault class system and objectives.', detail: 'Install the FragOps client and launch UT2004.exe -mod=FragOps. The Mod Server uses an isolated copy; its own FOMutator system is separate from stock mutators.', standalone: true, clientRequired: true, mod: 'FragOps', defaultMap: 'MIS-Undertake', defaultGame: 'FragOps.FragOpsMission', client: { downloadUrl: 'https://www.moddb.com/mods/fragops/downloads', downloadLabel: 'FragOps client', launchCommand: 'UT2004.exe -mod=FragOps' } },
  { id: 'AlienSwarm', title: 'Alien Swarm', serverLabel: 'Alien Swarm mod', kind: 'CO-OP', icon: 'alien', description: 'Tactical squad combat against the Alien Swarm.', detail: 'Stock UT2004 client can connect and auto-download; a separate client is optional.', standalone: true, clientRequired: false, client: { downloadUrl: 'https://www.moddb.com/mods/alien-swarm/downloads', patchUrl: 'https://www.moddb.com/mods/alien-swarm/downloads/alienswarm-13-to-134-patch-zip', patchLabel: '1.34 patch', launchCommand: 'UT2004.exe -mod=AlienSwarm', notes: 'A stock UT2004 client can connect and auto-download the required assets. Installing the separate client is optional, for example for offline play.' } },
  { id: 'KillingFloor', title: 'Killing Floor', serverLabel: 'Killing Floor mod', kind: 'CO-OP', icon: 'skull', description: 'Co-op survival horror with escalating specimen waves.', detail: 'Install Killing Floor 2.53 and run Launch Killing Floor.bat from KFMod253.', standalone: true, clientRequired: true, client: { downloadUrl: 'https://www.moddb.com/mods/killing-floor/downloads/kfmod-version-253', downloadLabel: 'Killing Floor 2.53 client', alternateUrl: 'https://www.moddb.com/mods/killing-floor/downloads/killing-floor-20-client', alternateLabel: 'Legacy 2.0 client (KFMod20)', launchCommand: 'Launch Killing Floor.bat', launchLabel: 'Run from KFMod253', notes: 'Extract KFMod253 into the UT2004 game folder, not System, then run Launch Killing Floor.bat. The 2.53 download includes the full client. If cInterfaceContent reports a version mismatch, use 2.53 to match this server; the legacy 2.0/KFMod20 client is not the same version.' } },
  { id: 'ChaosStandalone', title: 'ChaosUT2', serverLabel: 'ChaosUT2 mod', kind: 'ARENA', icon: 'flame', description: 'Full ChaosUT2 mode with its own maps and interface.', detail: 'Install and launch ChaosUT2 with -mod=ChaosUT2.', standalone: true, client: { launchCommand: 'UT2004.exe -mod=ChaosUT2' } },
  { id: 'SpecialUnit', title: 'Special Unit', serverLabel: 'Special Unit mod', kind: 'CO-OP', icon: 'shield', description: 'Stargate co-op: rescue Thor from Replicators aboard the Asgard ship.', detail: 'Install and launch Special Unit with -mod=SpecialUnit. Default: SU-Asgard[Medium].', standalone: true, client: { downloadUrl: 'https://www.moddb.com/mods/special-unit/downloads', launchCommand: 'UT2004.exe -mod=SpecialUnit' } },
  { id: 'TOCrossfire', title: 'TO: Crossfire', serverLabel: 'Crossfire mod', kind: 'TACTICAL', icon: 'crosshair', description: 'Round-based tactical objectives: Special Forces versus terrorists.', detail: 'Install and launch TO: Crossfire with -mod=TOCrossfire. Default: OBJ-Anvil.', standalone: true, clientRequired: true, client: { downloadUrl: 'https://www.moddb.com/mods/tocrossfire/downloads/tocrossfire-195a-released', downloadLabel: 'Full 1.95a client', patchUrl: 'https://www.moddb.com/mods/tocrossfire/downloads/tocrossfire-195b', patchLabel: '1.95b patch (install after 1.95a)', launchCommand: 'UT2004.exe -mod=TOCrossfire', connectCommand: 'open <server-IP>:<port>', notes: 'Install 1.95a, then 1.95b to match the server. No client batch file is bundled; launch UT2004 with -mod=TOCrossfire. Opening the mod menu does not connect to a server; enter the console command above with the server IP and game port. The stock server browser may show a stale previous profile.' } },
  { id: 'UETF', title: 'UETF Chronicles', serverLabel: 'UETF Chronicles mod', kind: 'CO-OP', icon: 'bolt', description: 'First-person robot co-op with classes, gear and progression.', detail: 'Install and launch UETF Chronicles with -mod=UETFComplete. Default: UETF-HighOrbit.', standalone: true, client: { downloadUrl: 'https://www.moddb.com/mods/uetf-chronicles/downloads', launchCommand: 'UT2004.exe -mod=UETFComplete' } }
];

export const servers = [
  { id: 'private', task: 'UT2004 Private Server', title: "Tricky's Firepit", port: 7777, query: 7778, description: 'Private crew / password protected', webAdminUrl: 'http://127.0.0.1:8080/ServerAdmin/' },
  { id: 'mod', task: 'UT2004 Mod Server', title: "Tricky's Motor Pool", port: 7779, query: 7780, description: 'Public / switchable profiles', webAdminUrl: 'http://127.0.0.1:8081/ServerAdmin/' },
  { id: 'fragops', task: 'UT2004 Last Patrol Server', title: "Tricky's Last Patrol", port: 7781, query: 7782, description: 'Public / stock mutator arena', webAdminUrl: 'http://127.0.0.1:8082/ServerAdmin/' }
];

export function getProfile(id) {
  return profiles.find((profile) => profile.id === id);
}

export function normalizeProfileTitle(profile) {
  const title = String(profile.title || profile.mod || profile.id || '');
  if (!/^Tricky['\u2019]s(?:\s+|$)/i.test(title)) return { ...profile, title };
  const curated = getProfile(profile.id);
  return { ...profile, title: curated?.title || title.replace(/^Tricky['\u2019]s\s*/i, '') };
}

export function modServerName(base, profile, bots = false) {
  if (!profile) return base;
  base = String(base).split(' | ')[0];
  let label = String(profile.serverLabel || profile.title || profile.id).replace(/\s*\(with bots\)\s*$/i, '').trim();
  if (profile.id !== 'Stock' && !/\bmod$/i.test(label)) label += ' mod';
  const name = `${base} | ${label}`;
  return bots ? `${name} (with bots)` : name;
}

export function isCustomProfile(id) {
  return /^Custom-[a-z0-9-]+$/.test(String(id || ''));
}

export async function readCustomProfiles(systemDir) {
  if (!systemDir) return [];
  let text;
  try { text = await fs.readFile(path.join(systemDir, 'UT2004-CustomProfiles.json'), 'utf8'); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  let data;
  try { data = JSON.parse(text); } catch (error) { if (error instanceof SyntaxError) throw new Error('The custom mod profiles file is invalid.'); throw error; }
  if (!Array.isArray(data) || data.some((item) => !item || !isCustomProfile(item.id) || typeof item.title !== 'string' || !item.title.trim() || !Array.isArray(item.mutators) || item.mutators.some((id) => typeof id !== 'string'))) throw new Error('The custom mod profiles file contains invalid profiles.');
  return data.map((item) => customProfile(item.id, item.title, item.mutators));
}

export function customProfile(id, title, mutators) {
  return { id, title, serverLabel: title, kind: 'CUSTOM', icon: 'crosshair', description: 'Custom stock-client mutator mix.', detail: 'Stock UT2004 client; selected mutator assets may download.', standalone: false, custom: true, mutators, map: 'DM-Rankin', game: 'XGame.xDeathMatch' };
}

export function mergeCustomProfiles(base, custom) {
  return [...base.filter((profile) => !profile.custom && !custom.some((item) => item.id === profile.id)), ...custom];
}

export async function readServerProfiles(systemDir) {
  if (!systemDir) return {};
  try {
    const data = JSON.parse(await fs.readFile(path.join(systemDir, 'UT2004-ServerProfiles.json'), 'utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The server mod assignments file is invalid.');
    for (const entry of Object.values(data)) if (!entry || !Array.isArray(entry.saved) || entry.saved.some((id) => typeof id !== 'string') || (entry.active != null && typeof entry.active !== 'string')) throw new Error('The server mod assignments file contains invalid assignments.');
    return data;
  } catch (error) { if (error.code === 'ENOENT') return {}; if (error instanceof SyntaxError) throw new Error('The server mod assignments file is invalid.'); throw error; }
}

export async function writeServerProfiles(systemDir, state) {
  await fs.writeFile(path.join(systemDir, 'UT2004-ServerProfiles.json'), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

export function compatibleProfile(server, profile) {
  if (!server || !profile || profile.switchable === false) return false;
  if (server.id === 'mod') return !profile.managedSeparately;
  if (server.id === 'fragops' && server.mod) return Boolean(profile.mod && profile.mod.toLowerCase() === server.mod.toLowerCase());
  if (server.mod) return Boolean(profile.standalone && profile.mod && profile.defaultMap && profile.defaultGame);
  return profile.custom || ['Stock','Chaos','UC2','Ballistic','RPG','Matrix','Jailbreak','Carball'].includes(profile.id) || Boolean(profile.standalone && (profile.discovered || profile.installed) && profile.mod && profile.defaultMap && profile.defaultGame);
}

export function serverProfileState(server, state, profiles, activeMod = '') {
  const compatible = profiles.filter((profile) => compatibleProfile(server, profile));
  const fixed = server.mod ? compatible.find((profile) => profile.mod?.toLowerCase() === server.mod.toLowerCase()) : null;
  const defaults = server.id === 'mod' ? compatible.map((profile) => profile.id) : fixed ? [fixed.id] : [];
  const saved = state[server.id]?.saved || defaults;
  const valid = saved.filter((id) => compatible.some((profile) => profile.id === id));
  return { saved: valid, available: compatible.filter((profile) => !valid.includes(profile.id)).map((profile) => profile.id), active: server.id === 'mod' ? activeMod : state[server.id]?.active || fixed?.id || null, deployable: server.id !== 'fragops' || !server.mod };
}

export function assignServerProfile(state, server, profileId, profiles) {
  const next = { ...state };
  if (!next.mod && server.id !== 'mod') {
    const mod = { id: 'mod', mod: '' };
    next.mod = { saved: serverProfileState(mod, {}, profiles).saved, active: null };
  }
  const previous = next[server.id] || { saved: serverProfileState(server, {}, profiles).saved, active: null };
  next[server.id] = { ...previous, saved: [...new Set([...previous.saved, profileId])] };
  return next;
}

export function removeServerProfile(state, server, profileId, profiles, activeMod = '') {
  const current = serverProfileState(server, state, profiles, activeMod);
  if (!current.saved.includes(profileId)) throw new CustomProfileError('This mod is not saved to the selected server.');
  if (current.active === profileId) throw new CustomProfileError('A running mod cannot be removed. Start another mod first.');
  if (server.mod && profiles.some((profile) => profile.id === profileId && profile.mod?.toLowerCase() === server.mod.toLowerCase())) throw new CustomProfileError('This mod is fixed on its dedicated server and cannot be removed.');
  const previous = state[server.id] || {};
  return { ...state, [server.id]: { ...previous, saved: current.saved.filter((id) => id !== profileId), active: previous.active ?? null } };
}

export class CustomProfileError extends Error {
  constructor(message) { super(message); this.status = 400; }
}

function customTitle(title, existing, currentId = '') {
  if (typeof title !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 _'-]{0,39}$/.test(title.trim())) throw new CustomProfileError('Enter a mod name from 1 to 40 letters, numbers, spaces, hyphens, apostrophes or underscores.');
  title = title.trim();
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) throw new CustomProfileError('The mod name must contain a letter or number.');
  const id = `Custom-${slug}`;
  if (existing.some((profile) => profile.id !== currentId && (profile.id.toLowerCase() === id.toLowerCase() || profile.title.toLowerCase() === title.toLowerCase()))) throw new CustomProfileError('A profile with that name already exists. Choose a different name.');
  return { id, title };
}

export function createCustomProfile(title, mutators, existing) {
  const named = customTitle(title, existing);
  if (!Array.isArray(mutators) || !mutators.length) throw new CustomProfileError('Choose at least one mutator for the custom mod.');
  return customProfile(named.id, named.title, mutators);
}

export function renameCustomProfile(profile, title, existing) {
  if (!profile?.custom) throw new CustomProfileError('Only custom mods can be renamed.');
  return customProfile(profile.id, customTitle(title, existing, profile.id).title, profile.mutators);
}
