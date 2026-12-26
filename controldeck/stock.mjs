import fs from 'node:fs/promises';
import path from 'node:path';

export const stockModes = [
  { id: 'deathmatch', title: 'Deathmatch', game: 'XGame.xDeathMatch', prefixes: ['DM-'], preferred: 'DM-Rankin', botUpgrade: { version: '1.1', url: 'https://www.moddb.com/mods/bot-upgrade-bu-map-pack/addons/bot-upgrade-deathmatch-map-pack-11' } },
  { id: 'team', title: 'Team Deathmatch', game: 'XGame.xTeamGame', prefixes: ['DM-'], preferred: 'DM-Rankin', botUpgrade: { version: '1.1', url: 'https://www.moddb.com/mods/bot-upgrade-bu-map-pack/addons/bot-upgrade-deathmatch-map-pack-11' } },
  { id: 'ctf', title: 'Capture the Flag', game: 'XGame.xCTFGame', prefixes: ['CTF-'], preferred: 'CTF-Face3', botUpgrade: { version: '1.01', url: 'https://www.moddb.com/mods/bot-upgrade-bu-map-pack/addons/bot-upgrade-ctf-map-pack-10', warning: 'These maps target vanilla gameplay. Ballistic Pro/Tactical double-jump behavior can still cause bot path issues.' } },
  { id: 'onslaught', title: 'Onslaught', game: 'Onslaught.ONSOnslaughtGame', prefixes: ['ONS-'], preferred: 'ONS-Torlan' },
  { id: 'bombing', title: 'Bombing Run', game: 'XGame.xBombingRun', prefixes: ['BR-'], preferred: 'BR-TwinTombs', botUpgrade: { version: '1.0', url: 'https://www.moddb.com/mods/bot-upgrade-bu-map-pack/addons/bot-upgrade-br-map-pack-10', warning: 'These maps target vanilla gameplay. Ballistic Pro/Tactical double-jump behavior can still cause bot path issues.' } },
  { id: 'domination', title: 'Double Domination', game: 'XGame.xDoubleDom', prefixes: ['DOM-'], preferred: 'DOM-Renascent', botUpgrade: { version: '1.0', url: 'https://www.moddb.com/mods/bot-upgrade-bu-map-pack/addons/bot-upgrade-dom-map-pack-10', warning: 'These maps target vanilla gameplay. Ballistic Pro/Tactical double-jump behavior can still cause bot path issues.' } },
  { id: 'assault', title: 'Assault', game: 'UT2k4Assault.ASGameInfo', prefixes: ['AS-'], preferred: 'AS-Convoy' }
];

export function stockSupported(server) {
  return Boolean(server && server.id !== 'mod' && !server.mod);
}

export function stockSetting(state, server) {
  const saved = state?.[server];
  if (saved) return { ...saved };
  return server === 'private' ? { mode: 'deathmatch', map: 'DM-Rankin', minutes: 10 } : null;
}

export async function stockCatalog(systemDir) {
  if (!systemDir) return stockModes.map((mode) => ({ ...mode, maps: [], botUpgradeMaps: [], defaultMap: '' }));
  const candidates = [path.join(systemDir, 'Maps'), path.resolve(systemDir, '..', 'Maps')];
  let files = [];
  for (const candidate of candidates) {
    try { files = await fs.readdir(candidate); break; } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const maps = files.filter((file) => /\.ut2$/i.test(file)).map((file) => file.replace(/\.ut2$/i, '')).sort((a,b) => a.localeCompare(b));
  return stockModes.map((mode) => {
    const available = maps.filter((map) => mode.prefixes.some((prefix) => map.toLowerCase().startsWith(prefix.toLowerCase())));
    const upgraded = available.filter((map) => /-BU$/i.test(map));
    const preferred = available.find((map) => map.toLowerCase() === `${mode.preferred}-BU`.toLowerCase()) || available.find((map) => map.toLowerCase() === mode.preferred.toLowerCase()) || upgraded[0] || available[0] || '';
    return { ...mode, maps: available, botUpgradeMaps: upgraded, defaultMap: preferred };
  });
}

export function validateStock(mode, map, minutes, catalog) {
  const selected = catalog.find((item) => item.id === mode);
  if (!selected) throw new Error('Choose a stock game type.');
  const actualMap = selected.maps.find((item) => item.toLowerCase() === String(map).toLowerCase());
  if (!actualMap) throw new Error('Choose an installed map for that game type.');
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) throw new Error('Match time must be from 1 to 120 minutes.');
  return { mode, game: selected.game, map: actualMap, minutes };
}
