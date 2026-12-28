import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeProfileTitle, profiles as curatedProfiles, servers as defaultServers } from './profiles.mjs';

const knownMods = { deathball: 'Deathball', AlienSwarm: 'AlienSwarm', KFMod253: 'KillingFloor', ChaosUT2: 'ChaosStandalone', SpecialUnit: 'SpecialUnit', TOCrossfire: 'TOCrossfire', UETFComplete: 'UETF', FragOps: 'FragOps' };
const knownGames = { deathball: 'Deathball.DB_DeathBall', AlienSwarm: 'AoPrototype.AoGameInfo', KFMod253: 'KFMod.KFGameType', ChaosUT2: 'ChaosGames.ChaosxDeathMatch', SpecialUnit: 'SpecialUnit.SUGameInfo', TOCrossfire: 'TO2_Objective.TO2_ObjectiveGame', UETFComplete: 'UETFComplete.UETFBaseInvasion', FragOps: 'FragOps.FragOpsMission' };
const knownMaps = { deathball: 'DB-Cube', AlienSwarm: 'AO-Aspirant', KFMod253: 'KF-Offices', ChaosUT2: 'DM-CE-Bloodlust', SpecialUnit: 'SU-Asgard[Medium]', TOCrossfire: 'OBJ-Anvil.to2', UETFComplete: 'UETF-HighOrbit', FragOps: 'MIS-Undertake' };

export const discoveryCommand = `$roots = @(); foreach ($key in @('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')) { $roots += @(Get-ItemProperty -Path $key -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'Unreal Tournament 2004|UT2004' } | ForEach-Object { $_.InstallLocation; $_.InstallDir }) }; $tasks = @(Get-ScheduledTask -ErrorAction SilentlyContinue | ForEach-Object { $t=$_; $actions=@($t.Actions | ForEach-Object { [pscustomobject]@{execute=$_.Execute;arguments=$_.Arguments;directory=$_.WorkingDirectory} }); [pscustomobject]@{name=$t.TaskName;state=[string]$t.State;actions=$actions} }); [pscustomobject]@{roots=@($roots | Where-Object { $_ });tasks=$tasks} | ConvertTo-Json -Depth 6 -Compress`;

export async function exists(file) {
  try { await fs.access(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

export async function normalizeGameRoot(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const candidate = path.resolve(value.trim());
  if (await exists(path.join(candidate, 'UCC.exe'))) return path.dirname(candidate);
  if (await exists(path.join(candidate, 'System', 'UCC.exe'))) return candidate;
  if (/\.(exe|ps1|bat|cmd)$/i.test(candidate)) {
    const parent = path.dirname(candidate);
    if (path.basename(parent).toLowerCase() === 'system' && await exists(path.join(parent, 'UCC.exe'))) return path.dirname(parent);
  }
  return '';
}

export function parseIni(text) {
  const sections = {};
  let section = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    const header = line.match(/^\[([^\]]+)\]$/);
    if (header) { section = header[1].toLowerCase(); sections[section] ||= {}; continue; }
    const entry = line.match(/^([^=]+)=(.*)$/);
    if (entry && section) sections[section][entry[1].trim().toLowerCase()] = entry[2].trim();
  }
  return sections;
}

function iniValue(ini, section, key) {
  return ini?.[section.toLowerCase()]?.[key.toLowerCase()] || '';
}

async function readIni(file) {
  try { return parseIni(await fs.readFile(file, 'latin1')); } catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
}

async function namedFile(dir, name) {
  try {
    const files = await fs.readdir(dir);
    return files.find((file) => file.toLowerCase() === name.toLowerCase()) ? path.join(dir, files.find((file) => file.toLowerCase() === name.toLowerCase())) : '';
  } catch (error) { if (error.code === 'ENOENT') return ''; throw error; }
}

function port(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 && number <= 65535 ? number : null;
}

function quoted(value) {
  return value?.replace(/^"|"$/g, '') || '';
}

function pathsIn(value) {
  return [...String(value || '').matchAll(/(?:[A-Za-z]:[\\/]|\\\\)[^"\r\n]*?\.(?:exe|ps1|bat|cmd)(?=["\s]|$)/gi)].map((match) => match[0]);
}

function commandValue(command, key) {
  const match = command.match(new RegExp(`(?:^|[\\s?])-?${key}=(?:"([^"]+)"|'([^']+)'|([^\\s?]+))`, 'i'));
  return match?.[1] || match?.[2] || match?.[3] || '';
}

function taskId(name) {
  if (/^UT2004 (?:FragOps|Last Patrol) Server$/i.test(name)) return 'fragops';
  return defaultServers.find((server) => server.task.toLowerCase() === name.toLowerCase())?.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'server';
}

export async function taskInfo(task, gameRoot) {
  const actions = Array.isArray(task.actions) ? task.actions : [];
  const actionCommand = actions.map((action) => `${action.execute || ''} ${action.arguments || ''}`).join(' ');
  let command = actionCommand;
  const candidates = actions.flatMap((action) => [action.directory || '', ...pathsIn(action.execute), ...pathsIn(action.arguments)]).filter(Boolean);
  const known = defaultServers.find((server) => server.task.toLowerCase() === task.name?.toLowerCase()) || defaultServers.find((server) => server.id === 'fragops' && /^UT2004 FragOps Server$/i.test(task.name || ''));
  const related = known || /UCC\.exe/i.test(command) || (/server/i.test(task.name || '') && candidates.some((candidate) => /(?:UT2004|Unreal Tournament 2004|UCC\.exe)/i.test(candidate)));
  if (!related) return null;
  const system = path.join(gameRoot, 'System');
  for (const candidate of candidates.filter((item) => /\.ps1$/i.test(item))) {
    if (path.dirname(candidate).toLowerCase() !== system.toLowerCase()) continue;
    try { command += ` ${await fs.readFile(candidate, 'utf8')}`; } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  let ini = commandValue(actionCommand, 'ini');
  let mod = commandValue(actionCommand, '-mod');
  let convertedFragOps = false;
  if (/Start-UT2004FragOpsServer\.ps1/i.test(actionCommand)) {
    try {
      const definitions = JSON.parse(await fs.readFile(path.join(system, 'UT2004-ControlDeck-Servers.json'), 'utf8'));
      const definition = (Array.isArray(definitions) ? definitions : [definitions]).find((item) => item.id === 'fragops');
      convertedFragOps = Boolean(definition && !definition.mod);
      if (convertedFragOps) ini = definition.ini || 'UT2004-fragops.ini';
    } catch (error) { if (error.code !== 'ENOENT') { if (error instanceof SyntaxError) throw new Error('The managed server definitions file is invalid.'); throw error; } }
    if (!convertedFragOps) mod = 'FragOps';
  }
  if (mod) ini = path.join(gameRoot, mod, 'System', `${mod}.ini`);
  else if (ini) ini = path.isAbsolute(ini) ? ini : path.join(system, ini);
  else if (/Start-UT2004FragOpsServer\.ps1/i.test(command)) ini = path.join(gameRoot, 'FragOps', 'System', 'FragOps.ini');
  else if (/Start-UT2004ManagedServer\.ps1/i.test(command) && /-ServerId\s+['"]?fragops/i.test(actionCommand)) ini = path.join(system, 'UT2004-fragops.ini');
  else if (/private/i.test(task.name || '') && await exists(path.join(system, 'UT2004.ini'))) ini = path.join(system, 'UT2004.ini');
  else if (/mod/i.test(task.name || '') && await exists(path.join(system, 'UT2004-Mod.ini'))) ini = path.join(system, 'UT2004-Mod.ini');
  else if (/UCC\.exe/i.test(command) && await exists(path.join(system, 'UT2004.ini'))) ini = path.join(system, 'UT2004.ini');
  const data = ini ? await readIni(ini) : {};
  const gamePort = port(iniValue(data, 'URL', 'Port')) || port(commandValue(command, 'port'));
  const queryPort = port(iniValue(data, 'URL', 'QueryPort')) || (gamePort ? gamePort + 1 : null);
  const webPort = port(iniValue(data, 'UWeb.WebServer', 'ListenPort'));
  const webEnabled = /^true$/i.test(iniValue(data, 'UWeb.WebServer', 'bEnabled'));
  return {
    id: taskId(task.name || ''), task: task.name, title: iniValue(data, 'Engine.GameReplicationInfo', 'ServerName') || known?.title || task.name,
    state: task.state || 'Unknown', port: gamePort, query: queryPort, mod: mod || '',
    webAdminUrl: webEnabled && webPort ? `http://127.0.0.1:${webPort}/ServerAdmin/` : null,
    description: known?.description || (mod ? `Standalone mod: ${mod}` : 'Discovered scheduled server'),
    manageable: /Set-UT2004ModProfile|Run-UT2004ModProfile|Start-UT2004ModServer/i.test(command) || (await exists(path.join(system, 'Set-UT2004ModProfile.ps1')) && /mod/i.test(task.name || ''))
  };
}

async function modInfo(gameRoot, folder) {
  const modRoot = path.join(gameRoot, folder);
  const system = path.join(modRoot, 'System');
  const descriptor = await namedFile(modRoot, 'UT2K4Mod.ini');
  const defaults = await namedFile(system, 'default.ini');
  if (!descriptor && !defaults) return null;
  const data = await readIni(descriptor || defaults);
  const defaultsData = defaults ? await readIni(defaults) : {};
  const ownIni = await namedFile(system, `${folder}.ini`);
  const ownData = ownIni ? await readIni(ownIni) : {};
  const title = quoted(iniValue(data, 'Mod', 'ModTitle')) || folder;
  const description = quoted(iniValue(data, 'Mod', 'ModDesc'));
  const gameTypes = new Map();
  for (const [key, value] of Object.entries({ ...defaultsData, ...ownData })) {
    if (key === 'engine.engine') {
      for (const field of ['defaultgame', 'defaultservergame']) {
        const game = value[field];
        if (game && !/^XGame\./i.test(game)) gameTypes.set(game, game);
      }
      if (key === 'engine.maplistmanager') {
        for (const field of Object.values(value)) {
          const game = field.match(/GameType="([^"]+)"/i)?.[1];
          if (game) gameTypes.set(game, game);
        }
      }
    }
    if (knownGames[folder]) gameTypes.set(knownGames[folder], knownGames[folder]);
  }
  let files = [];
  try { files = await fs.readdir(system); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const file of files.filter((item) => /\.int$/i.test(item))) {
    const text = await fs.readFile(path.join(system, file), 'latin1');
    for (const line of text.split(/\r?\n/)) {
      if (!/MetaClass=Engine\.GameInfo/i.test(line)) continue;
      const name = line.match(/(?:^|,)Name=([^,]+)/i)?.[1];
      if (name) gameTypes.set(name, line.match(/Description="([^"]+)"/i)?.[1] || name);
    }
  }
  let maps = [];
  try { maps = (await fs.readdir(path.join(modRoot, 'Maps'))).filter((file) => /\.(ut2|to2)$/i.test(file) && !/^(entry|intro|nointro|checksound)\./i.test(file)).sort(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const preferred = knownMaps[folder]?.replace(/\.(ut2|to2)$/i, '').toLowerCase();
  const defaultMap = maps.find((map) => map.replace(/\.(ut2|to2)$/i, '').toLowerCase() === preferred) || maps[0] || '';
  const defaultGame = knownGames[folder] || [...gameTypes.keys()][0] || '';
  const id = knownMods[folder] || folder.replace(/[^a-z0-9_-]/gi, '');
  return { id, mod: folder, title, description, standalone: true, discovered: true, ini: path.join(folder, 'System', `${folder}.ini`), maps, gameTypes: [...gameTypes].map(([id, title]) => ({ id, title })), defaultMap, defaultGame, switchable: Boolean(defaultMap && defaultGame) };
}

export async function discoverMods(gameRoot) {
  let folders = [];
  try { folders = await fs.readdir(gameRoot, { withFileTypes: true }); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const mods = [];
  for (const folder of folders.filter((item) => item.isDirectory() && !/^(system|dashboard|mods|help|maps|textures|sounds|animations|staticmeshes|cache|web|music|speech|karmaData|benchmark|installer|manual|forcefeedback)$/i.test(item.name) && !/^FragOps-[A-Za-z0-9_-]+$/i.test(item.name))) {
    const mod = await modInfo(gameRoot, folder.name);
    if (mod) mods.push(mod);
  }
  return mods.sort((a, b) => a.title.localeCompare(b.title));
}

export async function inventoryProfiles(systemDir, servers = []) {
  if (!systemDir || !await exists(path.join(systemDir, 'UCC.exe'))) return [];
  const root = path.dirname(systemDir);
  const mods = await discoverMods(root);
  const inventory = mods.map((mod) => {
    const curated = curatedProfiles.find((profile) => profile.id === mod.id);
    const dedicated = servers.find((server) => server.mod?.toLowerCase() === mod.mod.toLowerCase() && server.id !== 'mod');
    return normalizeProfileTitle({ ...mod, installed: true, ...(curated ? { title: curated.title, description: curated.description, kind: curated.kind, icon: curated.icon, serverLabel: curated.serverLabel, client: curated.client, detail: curated.detail, ...(curated.clientRequired !== undefined ? { clientRequired: curated.clientRequired } : {}) } : { title: mod.id === 'FragOps' ? 'FragOps' : mod.title, kind: 'MOD', icon: 'bolt', ...(mod.id === 'FragOps' ? { serverLabel: 'FragOps mod', clientRequired: true, detail: 'Install and launch Frag.Ops with -mod=FragOps.', client: { downloadUrl: 'https://www.moddb.com/mods/fragops/downloads', launchCommand: 'UT2004.exe -mod=FragOps' } } : {}) }), ...(dedicated ? { managedSeparately: true, dedicatedServer: dedicated.id } : {}) });
  });
  const file = path.join(systemDir, 'UT2004-ModInventory.json');
  const definitions = inventory.map((profile) => ({ id: profile.id, mod: profile.mod, ini: profile.ini, map: profile.defaultMap, game: profile.defaultGame, name: profile.title, maps: profile.maps, gameTypes: profile.gameTypes, switchable: profile.switchable }));
  let previous = '';
  try { previous = await fs.readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const text = `${JSON.stringify(definitions, null, 2)}\n`;
  if (previous !== text) await fs.writeFile(file, text, 'utf8');
  return inventory;
}

export async function discover({ root = '', run = async () => '{}' } = {}) {
  if (root && !await normalizeGameRoot(root)) throw new Error('That folder does not contain UT2004. Choose the game folder or its System folder containing UCC.exe.');
  const raw = await run(discoveryCommand);
  let windows = {};
  try { windows = raw ? JSON.parse(raw) : {}; } catch (error) { if (error instanceof SyntaxError) throw new Error('Windows discovery returned invalid data.'); throw error; }
  const tasks = Array.isArray(windows.tasks) ? windows.tasks : [];
  const candidates = [
    root,
    ...(Array.isArray(windows.roots) ? windows.roots : []),
    ...tasks.flatMap((task) => (task.actions || []).flatMap((action) => [action.directory || '', ...pathsIn(action.execute), ...pathsIn(action.arguments)])),
    'D:\\UnrealTournament2004', 'C:\\UT2004', 'C:\\Games\\UT2004', 'D:\\Games\\UT2004',
    'C:\\Program Files (x86)\\Unreal Tournament 2004', 'C:\\Program Files\\Unreal Tournament 2004'
  ].filter(Boolean);
  const roots = [];
  for (const candidate of candidates) {
    const normalized = await normalizeGameRoot(candidate);
    if (normalized && !roots.some((item) => item.toLowerCase() === normalized.toLowerCase())) roots.push(normalized);
  }
  const gameRoot = roots[0] || '';
  const systemDir = gameRoot ? path.join(gameRoot, 'System') : '';
  const discoveredTasks = [];
  if (gameRoot) {
    for (const task of tasks) {
      const info = await taskInfo(task, gameRoot);
      if (info) discoveredTasks.push(info);
    }
  }
  const mods = gameRoot ? await discoverMods(gameRoot) : [];
  for (const mod of mods) {
    if (discoveredTasks.some((task) => task.id !== 'mod' && task.mod?.toLowerCase() === mod.mod.toLowerCase())) {
      mod.managedSeparately = true;
    }
  }
  return { gameRoot, systemDir, candidates: roots, tasks: discoveredTasks.sort((a,b) => a.task.localeCompare(b.task)), mods };
}

export function mergeDiscovery(config, discovery, selectedTasks, selectedProfiles = {}) {
  const existing = Array.isArray(config.servers) ? config.servers : [];
  const tasks = discovery.tasks.filter((task) => selectedTasks.includes(task.task));
  const servers = tasks.map((task) => {
    const previous = existing.find((item) => item.task === task.task);
    return { ...task, id: previous?.id || task.id, title: previous?.title || task.title, description: previous?.description || task.description, port: task.port || previous?.port || null, query: task.query || previous?.query || null, webAdminUrl: task.webAdminUrl || previous?.webAdminUrl || null };
  });
  const modTask = servers.find((server) => server.id === 'mod') || servers.find((server) => /mod/i.test(server.task)) || null;
  const profiles = discovery.mods.map((mod) => {
    const curated = curatedProfiles.find((profile) => profile.id === mod.id);
    const preserve = config.branding?.name === 'TRICKY' || existing.some((server) => defaultServers.some((item) => item.task === server.task));
    const selection = selectedProfiles[mod.id] || {};
    return normalizeProfileTitle({ ...mod, standalone: mod.standalone ?? Boolean(curated?.standalone), defaultMap: selection.map || mod.defaultMap, defaultGame: selection.game || mod.defaultGame, kind: curated?.kind || 'MOD', icon: curated?.icon || 'bolt', detail: mod.switchable ? (curated?.detail || `Install and launch ${mod.title} with -mod=${mod.mod}.`) : 'Detected, but a playable map and game type could not be identified.', ...(curated?.client ? { client: curated.client } : {}), ...(curated?.clientRequired !== undefined ? { clientRequired: curated.clientRequired } : {}), ...(curated?.serverLabel ? { serverLabel: curated.serverLabel } : {}), ...(curated ? { title: curated.title } : {}), ...(curated && preserve ? { description: curated.description } : {}) });
  });
  return { systemDir: discovery.systemDir, servers, modTask: modTask?.task || '', profiles, setupComplete: true };
}
