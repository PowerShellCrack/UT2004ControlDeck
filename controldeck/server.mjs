import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig, saveConfig } from './config.mjs';
import { conflicts, getDefaultMutators, getOverride, presets, readCatalog, supportedMutators, validateMutators } from './mutators.mjs';
import { readWebAdmin } from './webadmin.mjs';
import { discover, exists, mergeDiscovery } from './discovery.mjs';
import { botSetting, botSupport } from './bots.mjs';
import { mapImageName, mapImages, stockCatalog, stockSetting, stockSupported, validateStock } from './stock.mjs';
import { assignServerProfile, compatibleProfile, createCustomProfile, CustomProfileError, mergeCustomProfiles, modServerName, readCustomProfiles, readServerProfiles, removeServerProfile, renameCustomProfile, serverProfileState, writeServerProfiles } from './profiles.mjs';
import { controlGameBots, gameBotsStatus } from './gamebots.mjs';

const dashboardDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(dashboardDir, 'public');
const powershell = 'powershell.exe';

function imageDirectory(config) {
  return config.imageDir ? path.resolve(config.imageDir) : path.join(publicDir, 'images', 'maps');
}

function powershellCommand(command) {
  return new Promise((resolve, reject) => {
    execFile(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command], {
      windowsHide: true,
      timeout: 30000,
      maxBuffer: 1024 * 1024
    }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr.trim() || error.message));
        return;
      }
      resolve(stdout.trim());
    });
  });
}

function quote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

async function readText(file) {
  try {
    return await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

async function readBotState(config) {
  if (!config.systemDir) return {};
  const text = await readText(path.join(config.systemDir, 'UT2004-Bots.json'));
  if (!text) return {};
  try { return JSON.parse(text); } catch (error) { if (error instanceof SyntaxError) throw new Error('The bot settings file is invalid.'); throw error; }
}

async function readStockState(config) {
  if (!config.systemDir) return {};
  const text = await readText(path.join(config.systemDir, 'UT2004-StockModes.json'));
  if (!text) return {};
  try { return JSON.parse(text); } catch (error) { if (error instanceof SyntaxError) throw new Error('The stock game settings file is invalid.'); throw error; }
}

async function queryTasks(run, config) {
  if (!config.servers.length) return { tasks: [], ports: [] };
  const taskNames = config.servers.map((server) => quote(server.task)).join(',');
  const ports = config.servers.flatMap((server) => [server.port, server.query]).filter(Number.isInteger).join(',');
  const command = `$tasks = @(Get-ScheduledTask | Where-Object { $_.TaskName -in @(${taskNames}) } | ForEach-Object { [pscustomobject]@{name=$_.TaskName;state=[string]$_.State} }); $ports = @(Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(${ports}) } | ForEach-Object { $_.LocalPort } | Sort-Object -Unique); [pscustomobject]@{tasks=$tasks;ports=$ports} | ConvertTo-Json -Compress`;
  const raw = await run(command);
  const data = JSON.parse(raw);
  return { tasks: Array.isArray(data.tasks) ? data.tasks : [], ports: Array.isArray(data.ports) ? data.ports : [] };
}

function activeModProfile(selected, log) {
  return [...log.matchAll(/Started UT2004 mod server profile ([A-Za-z0-9_-]+) \(PID/g)].at(-1)?.[1] || selected.trim() || 'Chaos';
}

async function getStatus(run, config) {
  const [query, selected, log, botState, stockState, serverProfiles] = await Promise.all([
    queryTasks(run, config),
    config.systemDir ? readText(path.join(config.systemDir, config.profileStateFile)) : '',
    config.systemDir ? readText(path.join(config.systemDir, config.modTaskLog)) : '',
    readBotState(config),
    readStockState(config),
    readServerProfiles(config.systemDir)
  ]);
  const selectedProfile = selected.trim() || 'Chaos';
  const activeProfile = activeModProfile(selected, log);
  const profileScript = config.profileScript && config.systemDir ? (path.isAbsolute(config.profileScript) ? config.profileScript : path.join(config.systemDir, config.profileScript)) : '';
  const modProfile = config.profiles.find((profile) => profile.id === activeProfile);
  const standalone = (server) => {
    const profile = config.profiles.find((item) => item.id === (server.id === 'mod' ? activeProfile : serverProfiles[server.id]?.active));
    return Boolean(profile?.standalone);
  };
  return {
    dashboard: true,
    setupComplete: config.setupComplete,
    systemDir: config.systemDir,
    switchingAvailable: Boolean(config.modTask && profileScript && await exists(profileScript)),
    selectedProfile,
    activeProfile,
    switching: selectedProfile !== activeProfile,
    customProfiles: config.profiles.filter((profile) => profile.custom),
    bots: {
      private: botSetting(botState, 'private'),
      fragops: botSetting(botState, 'fragops'),
      mod: Object.fromEntries(config.profiles.map((profile) => [profile.id, botSetting(botState, 'mod', profile.id)]))
    },
    updatedAt: new Date().toISOString(),
    branding: config.branding,
    servers: config.servers.map((server) => {
      const profile = server.id === 'mod' ? modProfile : !server.mod ? config.profiles.find((item) => item.id === serverProfiles[server.id]?.active) : null;
      const bots = botSetting(botState, server.id, server.id === 'mod' ? activeProfile : '');
      return {
      ...server,
      ...(profile ? { advertisedName: modServerName(server.title, profile, bots.supported && bots.enabled) } : {}),
      state: query.tasks.find((task) => task.name === server.task)?.state || 'Unknown',
      listening: query.ports.includes(server.port),
      queryListening: query.ports.includes(server.query),
      bots: ['private','mod','fragops'].includes(server.id) ? botSetting(botState, server.id, server.id === 'mod' ? activeProfile : '') : null,
      stockSupported: stockSupported(server) && !standalone(server),
      stock: stockSupported(server) ? stockSetting(stockState, server.id) : null,
      profileState: serverProfileState(server, serverProfiles, config.profiles, activeProfile)
      };
    })
  };
}

async function getMutators(config, server, profile, wizard = false) {
  const selected = profile || '';
  const target = config.servers.find((item) => item.id === server);
  const stock = stockSupported(target);
  const catalog = await readCatalog(config.systemDir, Boolean(server === 'fragops' && target?.mod));
  let state = {};
  try { state = JSON.parse(await readText(path.join(config.systemDir, 'UT2004-Mutators.json')) || '{}'); } catch (error) { if (error instanceof SyntaxError) throw new Error('The mutator state file is invalid.'); throw error; }
  const override = getOverride(state, server, selected);
  const assignments = await readServerProfiles(config.systemDir);
  const custom = config.profiles.find((profile) => profile.id === selected && profile.custom);
  const activeProfile = assignments[server]?.active;
  const activeStandalone = config.profiles.find((item) => item.id === activeProfile)?.standalone;
  const preview = stock && profile && activeProfile !== profile;
  const active = preview ? (custom?.mutators || getDefaultMutators('mod', profile)) : override ?? (custom?.mutators || getDefaultMutators(server, selected));
  const supported = supportedMutators(server, selected, stock) && !(stock && activeStandalone && (!profile || profile === activeProfile));
  const availablePresets = !supported ? [] : wizard || custom || (stock && server !== 'private') ? presets.filter((preset) => preset.mutators.every((id) => catalog.some((item) => item.id === id))) : selected === 'Stock' ? presets.filter((item) => ['stock','lowgrav'].includes(item.id)) : selected === 'Ballistic' ? presets.filter((item) => ['stock','ballistic'].includes(item.id)) : selected === 'RPG' ? presets.filter((item) => ['stock','rpg'].includes(item.id)) : selected === 'Matrix' ? presets.filter((item) => ['stock','matrix'].includes(item.id)) : presets.filter((item) => !['ballistic','rpg','matrix'].includes(item.id));
  return { server, profile: selected, catalog, conflicts, presets: availablePresets, active, override: override !== undefined, supported };
}

async function saveCustomProfile(config, title, mutators, server = 'mod') {
  if (!config.systemDir) throw new Error('Complete setup before saving a custom mod.');
  const target = config.servers.find((item) => item.id === server);
  if (!target || !compatibleProfile(target, { id: 'Custom-new', custom: true })) throw new CustomProfileError('Choose a stock-compatible server for this custom mod.');
  const profile = createCustomProfile(title, mutators, config.profiles);
  const catalog = await readCatalog(config.systemDir);
  let selectedConflicts;
  try { selectedConflicts = validateMutators(mutators, catalog); } catch (error) { throw new CustomProfileError(error.message); }
  if (selectedConflicts.length) throw new CustomProfileError(`Conflicting mutators: ${selectedConflicts.map((item) => item.group).join(', ')}`);
  const custom = await readCustomProfiles(config.systemDir);
  if (custom.some((item) => item.id === profile.id || item.title.toLowerCase() === profile.title.toLowerCase())) throw new CustomProfileError('A profile with that name already exists. Choose a different name.');
  await fs.writeFile(path.join(config.systemDir, 'UT2004-CustomProfiles.json'), `${JSON.stringify([...custom, profile], null, 2)}\n`, 'utf8');
  const assignments = await readServerProfiles(config.systemDir);
  await writeServerProfiles(config.systemDir, assignServerProfile(assignments, target, profile.id, config.profiles));
  return profile;
}

async function renameSavedCustomProfile(config, run, id, title, server, restart) {
  const existing = await readCustomProfiles(config.systemDir);
  const previous = existing.find((item) => item.id === id);
  if (!previous) throw new CustomProfileError('This custom mod could not be found.');
  const profile = renameCustomProfile(previous, title, [...config.profiles, ...existing]);
  const target = restart ? config.servers.find((item) => item.id === server) : null;
  if (restart && !target) throw new CustomProfileError('Choose a valid server to restart.');
  await fs.writeFile(path.join(config.systemDir, 'UT2004-CustomProfiles.json'), `${JSON.stringify(existing.map((item) => item.id === id ? profile : item), null, 2)}\n`, 'utf8');
  let restarted = false;
  if (restart) {
    const assignments = await readServerProfiles(config.systemDir);
    let active = assignments[server]?.active;
    if (server === 'mod') {
      const [selected, log] = await Promise.all([readText(path.join(config.systemDir, config.profileStateFile)), readText(path.join(config.systemDir, config.modTaskLog))]);
      active = activeModProfile(selected, log);
    }
    if (active === id) { await setManagedName(config, run, server, profile); await restartServer(config, run, server); restarted = true; }
  }
  return { profile, restarted };
}

async function addServerProfile(config, server, profileId) {
  const target = config.servers.find((item) => item.id === server);
  const profile = config.profiles.find((item) => item.id === profileId);
  if (!target || !profile || !compatibleProfile(target, profile)) throw new CustomProfileError('This mod is not compatible with the selected server.');
  const assignments = await readServerProfiles(config.systemDir);
  const current = serverProfileState(target, assignments, config.profiles);
  if (current.saved.includes(profileId)) throw new CustomProfileError('This mod is already saved to that server.');
  await writeServerProfiles(config.systemDir, assignServerProfile(assignments, target, profileId, config.profiles));
  return profile;
}

async function deleteServerProfile(config, server, profileId) {
  const target = config.servers.find((item) => item.id === server);
  const profile = config.profiles.find((item) => item.id === profileId);
  if (!target || !profile) throw new CustomProfileError('Choose a valid server and mod.');
  const assignments = await readServerProfiles(config.systemDir);
  let active = '';
  if (server === 'mod') {
    const [selected, log] = await Promise.all([
      readText(path.join(config.systemDir, config.profileStateFile)),
      readText(path.join(config.systemDir, config.modTaskLog))
    ]);
    active = activeModProfile(selected, log);
  }
  await writeServerProfiles(config.systemDir, removeServerProfile(assignments, target, profileId, config.profiles, active));
  return profile;
}

async function deployServerProfile(config, run, server, profileId, bots) {
  const target = config.servers.find((item) => item.id === server);
  const profile = config.profiles.find((item) => item.id === profileId);
  if (!target || !profile || !compatibleProfile(target, profile)) throw new CustomProfileError('This mod is not compatible with the selected server.');
  const assignments = await readServerProfiles(config.systemDir);
  if (!serverProfileState(target, assignments, config.profiles).saved.includes(profileId)) throw new CustomProfileError('Save this mod to the selected server before deploying it.');
  if (server === 'mod') { await switchProfile(profileId, run, config, bots); return; }
  if (server === 'fragops' && target.mod) throw new CustomProfileError('FragOps is a dedicated server; its installed mod is fixed.');
  if (profile.standalone || ['Jailbreak','Carball'].includes(profileId)) {
    const script = path.join(config.systemDir, 'Set-UT2004ServerProfile.ps1');
    if (!await exists(script)) throw new Error('Server profile generation is unavailable. Update the management scripts in the game System folder.');
    let ini = target.ini || (server === 'private' ? 'UT2004.ini' : '');
    if (!ini) {
      const definitions = JSON.parse(await readText(path.join(config.systemDir, 'UT2004-ControlDeck-Servers.json')) || '[]');
      const definition = (Array.isArray(definitions) ? definitions : [definitions]).find((item) => item.id === server);
      ini = definition?.ini || '';
    }
    if (!ini) throw new Error('The selected server has no base INI configured.');
    const web = target.webAdminUrl ? Number(new URL(target.webAdminUrl).port || (target.webAdminUrl.startsWith('https:') ? 443 : 80)) : 0;
    const map = profile.defaultMap || profile.map || '';
    const game = profile.defaultGame || profile.game || '';
    if (!map || !game) throw new CustomProfileError('This installed mod has no playable map or game type. Rescan it first.');
    const packages = profile.packages || [];
    await run(`& ${quote(script)} -ServerId ${quote(server)} -ProfileId ${quote(profileId)} -IniPath ${quote(ini)}${profile.mod ? ` -Mod ${quote(profile.mod)}` : ''} -Map ${quote(map)} -Game ${quote(game)} -Name ${quote(modServerName(target.title, profile))}${target.port ? ` -Port ${target.port}` : ''}${target.query ? ` -Query ${target.query}` : ''} -Web ${web}${packages.length ? ` -Packages @(${packages.map(quote).join(',')})` : ''} | Out-Null`);
    const previous = assignments[server];
    assignments[server] = { ...(previous || { saved: [] }), active: profileId };
    await writeServerProfiles(config.systemDir, assignments);
    try { await restartServer(config, run, server); }
    catch (error) { if (previous) assignments[server] = previous; else delete assignments[server]; await writeServerProfiles(config.systemDir, assignments); throw error; }
    return;
  }
  if (typeof bots === 'boolean') await setBots(config, run, server, '', bots);
  const ids = profile.custom ? profile.mutators : getDefaultMutators('mod', profileId);
  await setManagedName(config, run, server, profile);
  await setMutators(config, run, server, profileId, ids);
  assignments[server] = { ...(assignments[server] || { saved: [] }), active: profileId };
  await writeServerProfiles(config.systemDir, assignments);
}

async function setManagedName(config, run, server, profile) {
  const target = config.servers.find((item) => item.id === server);
  if (!target || ['mod','private'].includes(server) || target.mod || !stockSupported(target)) return;
  const script = path.join(config.systemDir, 'Set-UT2004ManagedServerName.ps1');
  if (!await exists(script)) return;
  let ini = target.ini || '';
  if (!ini) {
    const definitions = JSON.parse(await readText(path.join(config.systemDir, 'UT2004-ControlDeck-Servers.json')) || '[]');
    const definition = (Array.isArray(definitions) ? definitions : [definitions]).find((item) => item.id === server);
    ini = definition?.ini || '';
  }
  if (!ini) throw new Error('The selected server has no INI configured for its advertised name.');
  if (!path.isAbsolute(ini)) ini = path.join(config.systemDir, ini);
  const bots = botSetting(await readBotState(config), server);
  await run(`& ${quote(script)} -IniPath ${quote(ini)} -BaseName ${quote(target.title || '')} -ProfileName ${quote(profile.serverLabel || profile.title || profile.id)} -Bots $${bots.supported && bots.enabled} | Out-Null`);
}

async function setMutators(config, run, server, profile, ids) {
  const target = config.servers.find((item) => item.id === server);
  if (!target) throw new Error('Unknown server.');
  const stock = stockSupported(target);
  if (server === 'fragops' && target.mod) throw new Error('FragOps uses its own FOMutator system; stock mutators are not compatible.');
  if (!supportedMutators(server, profile, stock)) throw new Error('This server or profile does not support stock mutators.');
  const catalog = await readCatalog(config.systemDir);
  const conflicts = validateMutators(ids, catalog);
  if (conflicts.length) throw new Error(`Conflicting mutators: ${conflicts.map((item) => item.group).join(', ')}`);
  const script = path.isAbsolute(config.mutatorScript) ? config.mutatorScript : path.join(config.systemDir, config.mutatorScript);
  let ini = target.ini || '';
  if (!ini && stock && server !== 'private') {
    try {
      const definitions = JSON.parse(await readText(path.join(config.systemDir, 'UT2004-ControlDeck-Servers.json')) || '[]');
      const definition = (Array.isArray(definitions) ? definitions : [definitions]).find((item) => item.id === server);
      if (definition?.ini) ini = path.isAbsolute(definition.ini) ? definition.ini : path.join(config.systemDir, definition.ini);
    } catch (error) { if (error instanceof SyntaxError) throw new Error('The managed server definitions file is invalid.'); throw error; }
  }
  await run(`& ${quote(script)} -Server ${quote(server)} -Profile ${quote(profile || '')} -MutatorsJson ${quote(JSON.stringify(ids))}${stock && server !== 'private' ? ` -TaskName ${quote(target.task)}${ini ? ` -IniPath ${quote(ini)}` : ''}` : ''}`);
}

async function setBots(config, run, server, profile, enabled, restart = false) {
  if (typeof enabled !== 'boolean') throw new Error('Choose whether bots should be enabled.');
  if (!botSupport(server, profile)) throw new Error('This mode does not support player bots.');
  if (!config.systemDir) throw new Error('Complete setup before changing bot settings.');
  const script = path.join(config.systemDir, 'Set-UT2004Bots.ps1');
  if (!await exists(script)) throw new Error('Bot management is unavailable. Install the included management scripts in the game System folder.');
  const task = config.servers.find((item) => item.id === server)?.task || '';
  await run(`& ${quote(script)} -Server ${quote(server)} -Profile ${quote(profile || '')} -Enabled $${enabled} -TaskName ${quote(task)}${restart ? ' -Restart' : ''} | Out-Null`);
}

async function setStock(config, run, server, mode, map, minutes, bots) {
  const target = config.servers.find((item) => item.id === server);
  if (!target || !stockSupported(target)) throw new Error('Stock game selection is only available for non-mod stock servers.');
  if (!config.systemDir) throw new Error('Complete setup before changing stock game settings.');
  const catalog = await stockCatalog(config.systemDir, server);
  const selection = validateStock(mode, map, minutes, catalog);
  if (bots !== undefined && !botSupport(server)) throw new Error('This server does not support player bots.');
  const script = path.join(config.systemDir, 'Set-UT2004StockMode.ps1');
  if (!await exists(script)) throw new Error('Stock game management is unavailable. Install the included management scripts in the game System folder.');
  if (typeof bots === 'boolean') await setBots(config, run, server, '', bots);
  await run(`& ${quote(script)} -Server ${quote(server)} -Mode ${quote(selection.mode)} -Map ${quote(selection.map)} -Minutes ${selection.minutes} -TaskName ${quote(target.task)} -Restart | Out-Null`);
  return { ...selection, ...(typeof bots === 'boolean' ? { bots } : {}) };
}

async function switchProfile(profile, run, config, bots) {
  const selected = config.profiles.find((item) => item.id === profile);
  if (!selected) throw new Error('Unknown profile');
  if (selected.discovered && selected.switchable === false) throw new Error('This mod was detected, but a playable map and game type could not be identified.');
  if (!config.systemDir) throw new Error('Complete setup before switching profiles.');
  if (!config.modTask) throw new Error('No Mod Server task is configured.');
  if (!config.profileScript) throw new Error('Profile switching is not configured.');
  const script = path.isAbsolute(config.profileScript) ? config.profileScript : path.join(config.systemDir, config.profileScript);
  if (!await exists(script)) throw new Error('Profile switching is unavailable. Install the included management scripts in the game System folder.');
  if (typeof bots === 'boolean') await setBots(config, run, 'mod', profile, bots);
  await run(`& ${quote(script)} -Profile ${quote(profile)} | Out-Null`);
}

async function restartMod(run, config) {
  if (!config.modTask) throw new Error('No Mod Server task is configured.');
  const marker = path.join(config.systemDir, config.modRestartMarker);
  await fs.writeFile(marker, 'restart', 'utf8');
  try {
    const task = quote(config.modTask);
    await run(`Stop-ScheduledTask -TaskName ${task} -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2; Start-ScheduledTask -TaskName ${task}`);
  } catch (error) {
    await fs.rm(marker, { force: true });
    throw error;
  }
}

async function restartServer(config, run, server) {
  if (server === 'mod') return restartMod(run, config);
  const target = config.servers.find((item) => item.id === server);
  if (!target) throw new Error('Unknown server.');
  const marker = server === 'private' ? path.join(config.systemDir, 'UT2004-PrivateRestart.flag') : server === 'fragops' && target.mod ? path.resolve(config.systemDir, '..', 'FragOps', 'restart-server.flag') : path.join(config.systemDir, `UT2004-${server}-restart.flag`);
  await fs.writeFile(marker, 'restart', 'utf8');
  try { await run(`Stop-ScheduledTask -TaskName ${quote(target.task)} -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2; Start-ScheduledTask -TaskName ${quote(target.task)}`); }
  catch (error) { await fs.rm(marker, { force: true }); throw error; }
}

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readBody(req, limit = 4096) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > limit) throw new Error('Request too large');
  }
  return body ? JSON.parse(body) : {};
}

async function importMapImage(config, map, data) {
  const key = mapImageName(map);
  if (!key) throw new Error('Choose a valid map name.');
  const catalog = await stockCatalog(config.systemDir);
  if (!catalog.some((mode) => mode.maps.some((item) => item.toLowerCase() === key))) throw new Error('Choose an installed stock map before importing its image.');
  if (typeof data !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Error('Choose a PNG image exported from MapIQ.');
  const encoded = data.slice(data.indexOf(',') + 1);
  if (encoded.length > 2_800_000) throw new Error('Map images must be 2 MB or smaller.');
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length < 33 || bytes.length > 2 * 1024 * 1024 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.subarray(12, 16).toString() !== 'IHDR') throw new Error('Choose a valid PNG image of 2 MB or smaller.');
  const dir = imageDirectory(config);
  await fs.mkdir(dir, { recursive: true });
  const file = `${key}.png`;
  await fs.writeFile(path.join(dir, file), bytes);
  return `/images/maps/${encodeURIComponent(file)}`;
}

function allowedOrigin(req, port) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return ['127.0.0.1', 'localhost'].includes(url.hostname) && Number(url.port) === port;
  } catch {
    return false;
  }
}

export function createDashboardServer({ run = powershellCommand, system, config, gameBotLauncher } = {}) {
  let settings = config ? Promise.resolve(config) : loadConfig().then((value) => system ? { ...value, systemDir: system } : value);
  let configStamp;
  async function currentSettings() {
    let current = await settings;
    if (!current.configPath) return current;
    let stamp = '';
    try { const stat = await fs.stat(current.configPath); stamp = `${stat.mtimeMs}:${stat.size}`; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (configStamp === undefined) configStamp = stamp;
    else if (stamp !== configStamp) {
      current = await loadConfig(current.configPath);
      if (system) current.systemDir = system;
      settings = Promise.resolve(current);
      configStamp = stamp;
    }
    return current;
  }
  return http.createServer(async (req, res) => {
    try {
      const current = await currentSettings();
      const url = new URL(req.url, `http://${current.host}`);
      if (url.pathname === '/api/status' && req.method === 'GET') {
        return send(res, 200, await getStatus(run, current));
      }
      if (url.pathname === '/api/profiles' && req.method === 'GET') {
        return send(res, 200, { profiles: current.profiles });
      }
      if (url.pathname === '/api/gamebots' && req.method === 'GET') {
        return send(res, 200, await gameBotsStatus(current, run));
      }
      if (url.pathname === '/api/gamebots' && req.method === 'POST') {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const body = await readBody(req);
        if (!['start', 'stop'].includes(body.action) || !['server', 'bot'].includes(body.target)) return send(res, 400, { error: 'Choose a GameBots server or bot action.' });
        const result = await controlGameBots(current, run, body.action, body.target, gameBotLauncher);
        return send(res, 200, { ok: true, ...result });
      }
      if (url.pathname.startsWith('/api/maps/') && url.pathname.endsWith('/image') && req.method === 'POST') {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const map = decodeURIComponent(url.pathname.split('/')[3] || '');
        const body = await readBody(req, 3 * 1024 * 1024);
        const image = await importMapImage(current, map, body.data);
        return send(res, 200, { ok: true, map, image });
      }
      if (url.pathname.startsWith('/images/maps/') && req.method === 'GET') {
        const file = decodeURIComponent(url.pathname.slice('/images/maps/'.length));
        if (!/^[A-Za-z0-9_.\[\]-]+\.(png|jpe?g|webp)$/i.test(file) || !mapImageName(file.replace(/\.(png|jpe?g|webp)$/i, ''))) return send(res, 404, { error: 'Not found.' });
        const dir = imageDirectory(current);
        const files = await fs.readdir(dir, { withFileTypes: true }).catch((error) => { if (error.code === 'ENOENT') return []; throw error; });
        const match = files.find((item) => item.isFile() && item.name.toLowerCase() === file.toLowerCase())?.name;
        if (!match) return send(res, 404, { error: 'Not found.' });
        const content = await fs.readFile(path.join(dir, match));
        const type = match.toLowerCase().endsWith('.png') ? 'image/png' : match.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/jpeg';
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
        res.end(content);
        return;
      }
      if (url.pathname === '/api/custom-profiles' && req.method === 'POST') {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const body = await readBody(req);
        const profile = await saveCustomProfile(current, body.title, body.mutators, body.server || 'mod');
        settings = Promise.resolve({ ...current, profiles: mergeCustomProfiles(current.profiles, [...current.profiles.filter((item) => item.custom), profile]) });
        return send(res, 200, { ok: true, profile });
      }
      if (url.pathname.startsWith('/api/custom-profiles/') && req.method === 'PATCH') {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const body = await readBody(req);
        const id = url.pathname.split('/')[3];
        const result = await renameSavedCustomProfile(current, run, id, body.title, body.server, body.restart === true);
        settings = Promise.resolve({ ...current, profiles: current.profiles.map((profile) => profile.id === id ? result.profile : profile) });
        return send(res, 200, { ok: true, ...result });
      }
      if (url.pathname === '/api/discovery' && req.method === 'GET') {
        const root = url.searchParams.get('root') || current.systemDir;
        const result = await discover({ root, run });
        return send(res, 200, { ...result, mutators: result.systemDir ? (await readCatalog(result.systemDir)).length : 0 });
      }
      if (url.pathname === '/api/setup' && req.method === 'POST') {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const body = await readBody(req);
        if (!Array.isArray(body.tasks) || body.tasks.some((task) => typeof task !== 'string')) return send(res, 400, { error: 'Choose valid scheduled tasks.' });
        const result = await discover({ root: body.root || current.systemDir, run });
        if (!result.systemDir) return send(res, 400, { error: 'No UT2004 installation was found. Choose the folder containing UCC.exe.' });
        if (!body.tasks.length) return send(res, 400, { error: 'Choose at least one discovered server task.' });
        if (body.tasks.some((task) => !result.tasks.some((item) => item.task === task))) return send(res, 400, { error: 'A selected task was not found. Rescan and try again.' });
        const selections = body.profiles && typeof body.profiles === 'object' && !Array.isArray(body.profiles) ? body.profiles : {};
        for (const [id, selection] of Object.entries(selections)) {
          const mod = result.mods.find((item) => item.id === id);
          if (!mod || !selection || typeof selection !== 'object' || Array.isArray(selection) || (selection.map && !mod.maps.includes(selection.map)) || (selection.game && !mod.gameTypes.some((game) => game.id === selection.game))) return send(res, 400, { error: `Invalid discovered map or game type for ${id}.` });
        }
        const updates = mergeDiscovery(current, result, body.tasks, selections);
        const dynamic = updates.profiles.filter((profile) => profile.discovered && !profile.managedSeparately).map((profile) => ({ id: profile.id, mod: profile.mod, ini: `${profile.mod}\\System\\${profile.mod}.ini`, map: profile.defaultMap, game: profile.defaultGame, name: profile.title, switchable: profile.switchable }));
        if (current.configPath) {
          await fs.writeFile(path.join(result.systemDir, 'UT2004-DiscoveredProfiles.json'), `${JSON.stringify(dynamic, null, 2)}\n`, 'utf8');
          await saveConfig(current.configPath, updates);
        }
        const next = { ...current, ...updates, profiles: [...current.profiles.filter((item) => (!item.standalone || updates.profiles.some((found) => found.id === item.id)) && !updates.profiles.some((found) => found.id === item.id)), ...updates.profiles] };
        settings = Promise.resolve(next);
        return send(res, 200, { ok: true, ...updates });
      }
      if (url.pathname.startsWith('/api/servers/') && req.method === 'GET') {
        const parts = url.pathname.split('/');
        const server = parts[3];
        if (!current.servers.some((item) => item.id === server)) return send(res, 404, { error: 'Unknown server.' });
        if (parts[4] === 'mutators') {
          const profile = url.searchParams.get('profile') || (server === 'mod' ? (await readText(path.join(current.systemDir, current.profileStateFile))).trim() || 'Chaos' : '');
          return send(res, 200, await getMutators(current, server, profile, url.searchParams.get('wizard') === '1'));
        }
        if (parts[4] === 'stats') {
          const target = current.servers.find((item) => item.id === server);
          if (!target.webAdminUrl) return send(res, 400, { error: 'WebAdmin is not configured for this server. Enable it on a unique local port first.' });
          const data = await readWebAdmin(target.webAdminUrl, req.headers.authorization);
          return send(res, data.authRequired ? 401 : 200, data);
        }
        if (parts[4] === 'stock') {
          const target = current.servers.find((item) => item.id === server);
          if (!stockSupported(target)) return send(res, 400, { error: 'Stock game selection is not available for this server.' });
          const modes = await stockCatalog(current.systemDir, server);
          const stockState = await readStockState(current);
          const currentMode = stockState[server] ? stockSetting(stockState, server) : { mode: 'deathmatch', map: modes[0]?.defaultMap || '', minutes: 10 };
          const bots = botSetting(await readBotState(current), server);
          return send(res, 200, { server, modes, current: currentMode, bots, images: await mapImages(imageDirectory(current)) });
        }
      }
      if (url.pathname.startsWith('/api/servers/') && req.method === 'POST' && url.pathname.endsWith('/profiles')) {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const server = url.pathname.split('/')[3];
        const body = await readBody(req);
        const profile = await addServerProfile(current, server, body.profile);
        return send(res, 200, { ok: true, server, profile });
      }
      if (url.pathname.startsWith('/api/servers/') && req.method === 'DELETE' && url.pathname.split('/')[4] === 'profiles') {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const parts = url.pathname.split('/');
        const server = parts[3];
        const profile = await deleteServerProfile(current, server, parts[5]);
        return send(res, 200, { ok: true, server, profile });
      }
      if (url.pathname.startsWith('/api/servers/') && req.method === 'POST' && url.pathname.endsWith('/stock')) {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const server = url.pathname.split('/')[3];
        const body = await readBody(req);
        if (!current.servers.some((item) => item.id === server)) return send(res, 404, { error: 'Unknown server.' });
        const target = current.servers.find((item) => item.id === server);
        if (!stockSupported(target)) return send(res, 400, { error: 'Stock game selection is not available for this server.' });
        if (body.bots !== undefined && typeof body.bots !== 'boolean') return send(res, 400, { error: 'Bot setting must be true or false.' });
        if (body.bots !== undefined && !botSupport(server)) return send(res, 400, { error: 'This server does not support player bots.' });
        const selection = await setStock(current, run, server, body.mode, body.map, body.minutes ?? 10, body.bots);
        return send(res, 200, { ok: true, server, ...selection });
      }
      if (url.pathname.startsWith('/api/servers/') && req.method === 'POST' && url.pathname.endsWith('/mutators')) {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const server = url.pathname.split('/')[3];
        const body = await readBody(req);
        const profile = body.profile || (server === 'mod' ? (await readText(path.join(current.systemDir, current.profileStateFile))).trim() || 'Chaos' : '');
        await setMutators(current, run, server, profile, body.mutators);
        return send(res, 200, { ok: true, server, profile });
      }
      if (url.pathname.startsWith('/api/servers/') && req.method === 'POST' && url.pathname.endsWith('/bots')) {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const server = url.pathname.split('/')[3];
        if (!current.servers.some((item) => item.id === server)) return send(res, 404, { error: 'Unknown server.' });
        const body = await readBody(req);
        const profile = body.profile || (await readText(path.join(current.systemDir, current.profileStateFile))).trim() || 'Chaos';
        if (typeof body.enabled !== 'boolean') return send(res, 400, { error: 'Choose whether bots should be enabled.' });
        if (!botSupport(server, profile)) return send(res, 400, { error: 'This mode does not support player bots.' });
        await setBots(current, run, server, profile, body.enabled, true);
        return send(res, 200, { ok: true, server, profile, enabled: body.enabled });
      }
      if (url.pathname === '/api/switch' && req.method === 'POST') {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const body = await readBody(req);
        if (!current.profiles.some((profile) => profile.id === body.profile)) return send(res, 400, { error: 'Choose a valid profile.' });
        if (body.bots !== undefined && typeof body.bots !== 'boolean') return send(res, 400, { error: 'Bot setting must be true or false.' });
        const server = body.server || 'mod';
        if (typeof body.bots === 'boolean' && !botSupport(server, body.profile)) return send(res, 400, { error: 'This mode does not support player bots.' });
        await deployServerProfile(current, run, server, body.profile, body.bots);
        return send(res, 200, { ok: true, server, profile: body.profile });
      }
      if (url.pathname === '/api/restart' && req.method === 'POST') {
        if (!allowedOrigin(req, current.port)) return send(res, 403, { error: 'Request origin is not allowed.' });
        const body = await readBody(req);
        await restartServer(current, run, body.server || 'mod');
        return send(res, 200, { ok: true });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed.' });
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!['index.html', 'dashboard.css', 'dashboard.js', 'server-card.mjs'].includes(file)) return send(res, 404, { error: 'Not found.' });
      const content = await fs.readFile(path.join(publicDir, file));
      const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8' };
      res.writeHead(200, { 'Content-Type': types[path.extname(file)], 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch (error) {
      send(res, error.status || 500, { error: error.message || 'Dashboard request failed.' });
    }
  });
}

function openBrowser(host, port) {
  const url = `http://${host}:${port}`;
  const child = spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = await loadConfig();
  const { host, port } = config;
  const server = createDashboardServer({ config });
  server.on('error', async (error) => {
    if (error.code === 'EADDRINUSE') {
      try {
        const response = await fetch(`http://${host}:${port}/api/status`);
        if (response.ok && (await response.json()).dashboard) {
          if (process.argv.includes('--open')) openBrowser(host, port);
          console.log(`Dashboard already running at http://${host}:${port}`);
          return;
        }
      } catch {}
    }
    console.error(error.message);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log(`${config.branding.title}: http://${host}:${port}`);
    if (process.argv.includes('--open')) openBrowser(host, port);
  });
}
