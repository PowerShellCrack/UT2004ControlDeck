import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { createDashboardServer } from '../controldeck/server.mjs';
import { compatibleProfile, createCustomProfile, getProfile, modServerName, normalizeProfileTitle, profiles, readCustomProfiles, removeServerProfile, serverProfileState, servers } from '../controldeck/profiles.mjs';
import { conflicts, getDefaultMutators, getOverride, parseMutators, supportedMutators, validateMutators } from '../controldeck/mutators.mjs';
import { parsePlayers, parseStats } from '../controldeck/webadmin.mjs';
import { clientDownloadUrl, mutatorGroups, presetMatches, profileGroups, renderClientInfo, renderMutatorCatalog, renderServerCard, requiresClient } from '../controldeck/public/server-card.mjs';
import { defaultBranding, loadConfig } from '../controldeck/config.mjs';
import { discoverMods, inventoryProfiles, mergeDiscovery, taskInfo } from '../controldeck/discovery.mjs';
import { botName, botSetting, botSupport } from '../controldeck/bots.mjs';
import { stockCatalog, stockSupported, validateStock } from '../controldeck/stock.mjs';
import { gameBotsPaths } from '../controldeck/gamebots.mjs';

async function fixture(t, run, extraProfiles = [], gameBotLauncher) {
  const system = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-dashboard-'));
  t.after(() => fs.rm(system, { recursive: true, force: true }));
  await fs.writeFile(path.join(system, 'Set-UT2004ModProfile.ps1'), '');
  await fs.writeFile(path.join(system, 'Set-UT2004Bots.ps1'), '');
  await fs.writeFile(path.join(system, 'Set-UT2004StockMode.ps1'), '');
  await fs.writeFile(path.join(system, 'Set-UT2004Mutators.ps1'), '');
  const config = { host: '127.0.0.1', port: 8877, configPath: path.join(system, 'config.json'), setupComplete: true, systemDir: system, imageDir: path.join(system, 'images', 'maps'), profileScript: 'Set-UT2004ModProfile.ps1', profileStateFile: 'UT2004-ModProfile.txt', modTaskLog: 'UT2004-Mod-task.log', modRestartMarker: 'UT2004-ModRestart.flag', modTask: 'UT2004 Mod Server', mutatorScript: 'Set-UT2004Mutators.ps1', branding: defaultBranding, servers: [...servers,{ id:'public',task:'UT2004 Public Server',title:'Public Stock',port:7783,query:7784,mod:'' }], profiles: [...profiles, ...extraProfiles] };
  const server = createDashboardServer({ run, config, gameBotLauncher });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { system, base: `http://127.0.0.1:${server.address().port}` };
}

test('all profile IDs are unique and known', () => {
  assert.equal(new Set(profiles.map((profile) => profile.id)).size, profiles.length);
  assert.equal(getProfile('Chaos').title, 'Chaos');
  assert.equal(getProfile('Stock').title, 'Stock Deathmatch');
  assert.equal(getProfile('RPG').title, 'UT2004 RPG');
  assert.equal(getProfile('RPG').standalone, false);
  assert.equal(getProfile('Matrix').title, 'Monkey Matrix Moves');
  assert.equal(getProfile('Matrix').standalone, false);
  assert.equal(getProfile('SpecialUnit').standalone, true);
  assert.equal(getProfile('TOCrossfire').standalone, true);
  assert.equal(getProfile('UETF').standalone, true);
  assert.equal(getProfile('Unknown'), undefined);
});

test('dashboard mod titles use mod names and normalize legacy nicknames without changing server names', async (t) => {
  assert.deepEqual(profiles.map((profile) => profile.title), ['Stock Deathmatch','Chaos','UC2','Ballistic','UT2004 RPG','Monkey Matrix Moves','Jailbreak','Carball','Deathball','FragOps','Alien Swarm','Killing Floor','ChaosUT2','Special Unit','TO: Crossfire','UETF Chronicles']);
  assert.equal(normalizeProfileTitle({ id: 'TOCrossfire', title: "Tricky's Crossfire" }).title, 'TO: Crossfire');
  assert.equal(normalizeProfileTitle({ id: 'Custom', title: "Tricky's Example" }).title, 'Example');
  assert.equal(normalizeProfileTitle({ id: 'Chaos', title: 'My Custom Label' }).title, 'My Custom Label');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-mod-titles-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const config = path.join(root, 'config.json');
  await fs.writeFile(config, JSON.stringify({ setupComplete: true, profiles: [{ id: 'TOCrossfire', title: "Tricky's Crossfire", discovered: true }], servers: [{ id: 'mod', title: "Tricky's Motor Pool" }] }));
  const loaded = await loadConfig(config);
  assert.equal(loaded.profiles.find((profile) => profile.id === 'TOCrossfire').title, 'TO: Crossfire');
  assert.equal(loaded.servers[0].title, "Tricky's Motor Pool");
});

test('mod server names retain the stable prefix and identify the selected mod', () => {
  assert.equal(modServerName("Tricky's Motor Pool", getProfile('TOCrossfire'), true), "Tricky's Motor Pool | Crossfire mod (with bots)");
  assert.equal(modServerName("Tricky's Motor Pool", getProfile('SpecialUnit')), "Tricky's Motor Pool | Special Unit mod");
  assert.equal(modServerName("Tricky's Motor Pool", getProfile('RPG')), "Tricky's Motor Pool | RPG mod");
  assert.equal(modServerName("Tricky's Motor Pool", getProfile('Matrix')), "Tricky's Motor Pool | Monkey Matrix mod");
  assert.equal(modServerName("Tricky's Motor Pool", getProfile('Stock')), "Tricky's Motor Pool | Stock Deathmatch");
  assert.equal(modServerName('UT2004 Mod Server | Old mod', { id: 'Custom', title: 'Custom Arena' }), 'UT2004 Mod Server | Custom Arena mod');
});

test('custom profiles are named, deployable stock-client mutator mixes', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return ''; });
  const ids = ['UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses'];
  await fs.writeFile(path.join(system, 'Mutators.ucl'), `Mutator=(ClassName=${ids[0]},GroupName=Arena,FallbackName="UC2 Weapons")\nMutator=(ClassName=${ids[1]},GroupName=VSE,FallbackName="Gibable Corpses")\nMutator=(ClassName=EliteWeapons2K4.MutEliteWeapons,GroupName=EliteWeapons,FallbackName="Elite Weapons")`);
  let response = await fetch(`${base}/api/custom-profiles`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Friday Mix', mutators: ids }) });
  assert.equal(response.status, 200);
  const saved = (await response.json()).profile;
  assert.equal(saved.id, 'Custom-friday-mix');
  assert.equal(saved.custom, true);
  assert.deepEqual(saved.mutators, ids);
  assert.deepEqual((await readCustomProfiles(system)).map((item) => item.id), [saved.id]);
  assert.equal(calls.length, 0);
  response = await fetch(`${base}/api/profiles`);
  assert.equal((await response.json()).profiles.find((profile) => profile.id === saved.id).title, 'Friday Mix');
  response = await fetch(`${base}/api/servers/mod/mutators?profile=${saved.id}`);
  const mutators = await response.json();
  assert.equal(mutators.supported, true);
  assert.deepEqual(mutators.active, ids);
  assert.equal(botSupport('mod', saved.id), true);
  response = await fetch(`${base}/api/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: saved.id }) });
  assert.equal(response.status, 200);
  assert.match(calls[0], /-Profile 'Custom-friday-mix'/);
  response = await fetch(`${base}/api/custom-profiles`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Friday Mix', mutators: ids }) });
  assert.equal(response.status, 400);
  response = await fetch(`${base}/api/custom-profiles`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Conflict', mutators: [ids[0], 'EliteWeapons2K4.MutEliteWeapons'] }) });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Conflicting mutators/);
  assert.throws(() => createCustomProfile('Bad|Name', ids, []), /mod name/);
});

test('renaming a custom mod keeps its ID and mutators and advertises it on a stock host', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return JSON.stringify({ tasks: [], ports: [] }); });
  const ids = ['UnrealGame.MutLowGrav'];
  await fs.writeFile(path.join(system, 'Mutators.ucl'), `Mutator=(ClassName=${ids[0]},FallbackName="Low Gravity")`);
  let response = await fetch(`${base}/api/custom-profiles`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ server: 'public', title: 'Last Patrol Mayhem', mutators: ids }) });
  assert.equal(response.status, 200);
  const profile = (await response.json()).profile;
  await fs.writeFile(path.join(system, 'UT2004-ServerProfiles.json'), JSON.stringify({ public: { saved: [profile.id], active: profile.id } }));
  response = await fetch(`${base}/api/custom-profiles/${profile.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Mayhem', server: 'public', restart: false }) });
  assert.equal(response.status, 200);
  const renamed = (await response.json()).profile;
  assert.equal(renamed.id, profile.id);
  assert.equal(renamed.title, 'Mayhem');
  assert.deepEqual(renamed.mutators, ids);
  assert.deepEqual((await readCustomProfiles(system)).map((item) => item.title), ['Mayhem']);
  response = await fetch(`${base}/api/status`);
  const status = await response.json();
  assert.equal(status.servers.find((server) => server.id === 'public').advertisedName, 'Public Stock | Mayhem mod');
  assert.equal(calls.length, 1);
  response = await fetch(`${base}/api/custom-profiles/${profile.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Mayhem', server: 'public', restart: true }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).restarted, true);
  assert.match(calls.at(-1), /UT2004 Public Server/);
});

test('server selection scopes saved mods and deploys stock mixes to the selected host', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return JSON.stringify({ tasks: [], ports: [] }); });
  const id = 'UC2Weapons.MutUC2Weapons';
  await fs.writeFile(path.join(system, 'Mutators.ucl'), `Mutator=(ClassName=${id},GroupName=Arena,FallbackName="UC2 Weapons")`);
  let response = await fetch(`${base}/api/status`);
  let status = await response.json();
  assert.ok(status.servers.find((server) => server.id === 'mod').profileState.saved.includes('Chaos'));
  assert.deepEqual(status.servers.find((server) => server.id === 'private').profileState.saved, []);
  assert.equal(compatibleProfile({ id: 'private', mod: '' }, getProfile('TOCrossfire')), false);
  assert.equal(compatibleProfile({ id: 'private', mod: '' }, getProfile('UC2')), true);
  response = await fetch(`${base}/api/custom-profiles`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ server: 'private', title: 'Private Mix', mutators: [id] }) });
  assert.equal(response.status, 200);
  const custom = (await response.json()).profile;
  response = await fetch(`${base}/api/status`);
  status = await response.json();
  assert.deepEqual(status.servers.find((server) => server.id === 'private').profileState.saved, [custom.id]);
  assert.equal(status.servers.find((server) => server.id === 'mod').profileState.saved.includes(custom.id), false);
  response = await fetch(`${base}/api/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ server: 'private', profile: custom.id }) });
  assert.equal(response.status, 200);
  assert.match(calls.at(-1), /-Server 'private'/);
  assert.match(calls.at(-1), /UC2Weapons\.MutUC2Weapons/);
  response = await fetch(`${base}/api/status`);
  status = await response.json();
  assert.equal(status.servers.find((server) => server.id === 'private').profileState.active, custom.id);
  response = await fetch(`${base}/api/servers/public/profiles`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: custom.id }) });
  assert.equal(response.status, 200);
  response = await fetch(`${base}/api/status`);
  status = await response.json();
  assert.deepEqual(status.servers.find((server) => server.id === 'public').profileState.saved, [custom.id]);
  assert.deepEqual(serverProfileState({ id: 'fragops', mod: 'FragOps' }, {}, profiles).saved, ['FragOps']);
});

test('removing a saved mod only affects that server and cannot remove a running or fixed mod', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return ''; });
  await fs.writeFile(path.join(system, 'UT2004-ModProfile.txt'), 'Chaos');
  let response = await fetch(`${base}/api/servers/mod/profiles/Chaos`, { method: 'DELETE' });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /running mod cannot be removed/);
  response = await fetch(`${base}/api/servers/mod/profiles/UC2`, { method: 'DELETE', headers: { Origin: 'https://example.com' } });
  assert.equal(response.status, 403);
  response = await fetch(`${base}/api/servers/mod/profiles/UC2`, { method: 'DELETE' });
  assert.equal(response.status, 200);
  const state = JSON.parse(await fs.readFile(path.join(system, 'UT2004-ServerProfiles.json'), 'utf8'));
  assert.equal(state.mod.saved.includes('UC2'), false);
  assert.ok(state.mod.saved.includes('Chaos'));
  assert.ok(serverProfileState({ id: 'mod', mod: '' }, state, profiles).available.includes('UC2'));
  response = await fetch(`${base}/api/servers/mod/profiles/UC2`, { method: 'DELETE' });
  assert.equal(response.status, 400);
  response = await fetch(`${base}/api/servers/mod/profiles`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'UC2' }) });
  assert.equal(response.status, 200);
  assert.equal(calls.length, 0);
  assert.throws(() => removeServerProfile({}, { id: 'fragops', mod: 'FragOps' }, 'FragOps', profiles), /running mod|fixed/);
  assert.deepEqual(removeServerProfile({ private: { saved: ['UC2','Chaos'], active: 'Chaos' } }, { id: 'private', mod: '' }, 'UC2', profiles).private.saved, ['Chaos']);
});

test('Last Patrol converts to a stock host while FragOps remains a mod-client option on Mod', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return JSON.stringify({ tasks: [], ports: [] }); });
  const ids = ['UnrealGame.MutLowGrav','XGame.MutQuadJump','UnrealGame.MutBigHead','XGame.MutVampire'];
  await fs.writeFile(path.join(system, 'Stock.ucl'), ids.map((id) => `Mutator=(ClassName=${id},FallbackName="${id}")`).join('\n'));
  const fragops = getProfile('FragOps');
  assert.equal(fragops.clientRequired, true);
  assert.equal(fragops.mod, 'FragOps');
  assert.equal(compatibleProfile({ id: 'mod', mod: '' }, fragops), true);
  assert.equal(compatibleProfile({ id: 'fragops', mod: '' }, fragops), false);
  assert.equal(compatibleProfile({ id: 'fragops', mod: '' }, { id: 'Custom-mayhem', custom: true }), true);
  assert.equal(stockSupported({ id: 'fragops', mod: '' }), true);
  assert.equal(serverProfileState({ id: 'fragops', mod: '' }, {}, profiles).deployable, true);
  assert.equal(serverProfileState({ id: 'fragops', mod: 'FragOps' }, {}, profiles).deployable, false);
  assert.deepEqual(getDefaultMutators('fragops', ''), ids);
  assert.deepEqual(getDefaultMutators('fragops', 'Stock'), []);
  assert.equal(botSupport('mod', 'FragOps'), true);
  const response = await fetch(`${base}/api/profiles`);
  assert.equal((await response.json()).profiles.find((profile) => profile.id === 'FragOps').clientRequired, true);
  assert.equal(calls.length, 0);
});

test('RPG is available as a stock-client profile and a single-mutator preset without deploying it', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return JSON.stringify({ tasks: [], ports: [] }); });
  const id = 'UT2004RPG.MutUT2004RPG';
  const rpg = getProfile('RPG');
  await fs.writeFile(path.join(system, 'UT2004RPG.ucl'), `Mutator=(ClassName=${id},GroupName=RPG,FallbackName="UT2004 RPG")`);
  assert.deepEqual(rpg.mutators, [id]);
  assert.deepEqual(rpg.packages, ['UT2004RPG','UTRPGTextures','UTRPGTextures2','UTRPGStatics','UTRPGStatics2']);
  assert.deepEqual(getDefaultMutators('private', 'RPG'), [id]);
  assert.equal(compatibleProfile({ id: 'private', mod: '' }, rpg), true);
  assert.equal(compatibleProfile({ id: 'fragops', mod: 'FragOps' }, rpg), false);
  assert.equal(requiresClient(rpg), false);
  assert.equal(botSupport('mod', 'RPG'), true);
  let response = await fetch(`${base}/api/status`);
  const status = await response.json();
  assert.ok(status.servers.find((server) => server.id === 'mod').profileState.saved.includes('RPG'));
  assert.ok(status.servers.find((server) => server.id === 'private').profileState.available.includes('RPG'));
  response = await fetch(`${base}/api/servers/mod/mutators?profile=RPG`);
  const mutators = await response.json();
  assert.equal(mutators.supported, true);
  assert.deepEqual(mutators.active, [id]);
  assert.equal(mutators.catalog[0].type, 'Progression');
  assert.ok(mutators.presets.some((preset) => preset.id === 'rpg' && presetMatches(mutators.active, preset)));
  assert.equal(calls.length, 1);
  response = await fetch(`${base}/api/servers/private/profiles`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'RPG' }) });
  assert.equal(response.status, 200);
  response = await fetch(`${base}/api/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ server: 'private', profile: 'RPG' }) });
  assert.equal(response.status, 200);
  assert.match(calls.at(-1), /-Server 'private'/);
  assert.match(calls.at(-1), /UT2004RPG\.MutUT2004RPG/);
});

test('Monkey Matrix Moves is a stock-client mod with a game-speed conflict and separate preset', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return JSON.stringify({ tasks: [], ports: [] }); });
  const id = 'Matrix2004_v130.MutMonkeyMatrixMoves';
  const matrix = getProfile('Matrix');
  await fs.writeFile(path.join(system, 'Matrix2004_v130.ucl'), `Mutator=(ClassName=${id},GroupName=GameSpeed,FallbackName="MonkeyMatrixMoves 2004")\nMutator=(ClassName=UnrealGame.MutGameSpeed,GroupName=GameSpeed,FallbackName="Game Speed")`);
  assert.deepEqual(matrix.mutators, [id]);
  assert.deepEqual(matrix.packages, ['Matrix2004_v130','MonkeyMatrixInterface','matrixrings']);
  assert.deepEqual(getDefaultMutators('private', 'Matrix'), [id]);
  assert.equal(compatibleProfile({ id: 'private', mod: '' }, matrix), true);
  assert.equal(compatibleProfile({ id: 'fragops', mod: 'FragOps' }, matrix), false);
  assert.equal(requiresClient(matrix), false);
  assert.equal(botSupport('mod', 'Matrix'), true);
  let response = await fetch(`${base}/api/status`);
  const status = await response.json();
  assert.ok(status.servers.find((server) => server.id === 'mod').profileState.saved.includes('Matrix'));
  assert.ok(status.servers.find((server) => server.id === 'private').profileState.available.includes('Matrix'));
  response = await fetch(`${base}/api/servers/mod/mutators?profile=Matrix`);
  const mutators = await response.json();
  assert.equal(mutators.supported, true);
  assert.deepEqual(mutators.active, [id]);
  assert.equal(mutators.catalog.find((item) => item.id === id).type, 'Movement');
  assert.ok(mutators.presets.some((preset) => preset.id === 'matrix' && presetMatches(mutators.active, preset)));
  assert.match(validateMutators([id,'UnrealGame.MutGameSpeed'], mutators.catalog)[0].group, /Matrix forces 100%/);
  assert.equal(calls.length, 1);
  response = await fetch(`${base}/api/servers/private/profiles`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'Matrix' }) });
  assert.equal(response.status, 200);
  response = await fetch(`${base}/api/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ server: 'private', profile: 'Matrix' }) });
  assert.equal(response.status, 200);
  assert.match(calls.at(-1), /Matrix2004_v130\.MutMonkeyMatrixMoves/);
});

test('installed standalone mods are inventoried and deploy to a private host with an isolated INI', async (t) => {
  const calls = [];
  const installed = { id: 'Example', title: 'Example Mod', mod: 'ExampleMod', standalone: true, discovered: true, installed: true, defaultMap: 'DM-Example', defaultGame: 'Example.Game' };
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return JSON.stringify({ tasks: [], ports: [] }); }, [installed]);
  await fs.writeFile(path.join(system, 'Set-UT2004ServerProfile.ps1'), '');
  assert.equal(compatibleProfile({ id: 'private', mod: '' }, installed), true);
  let response = await fetch(`${base}/api/servers/private/profiles`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'Example' }) });
  assert.equal(response.status, 200);
  response = await fetch(`${base}/api/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ server: 'private', profile: 'Example' }) });
  assert.equal(response.status, 200);
  assert.match(calls[0], /Set-UT2004ServerProfile\.ps1/);
  assert.match(calls[0], /-ServerId 'private'/);
  assert.match(calls[0], /-Mod 'ExampleMod'/);
  assert.match(calls[0], /-Port 7777 -Query 7778 -Web 8080/);
  assert.match(calls[1], /UT2004 Private Server/);
  const state = JSON.parse(await fs.readFile(path.join(system, 'UT2004-ServerProfiles.json'), 'utf8'));
  assert.equal(state.private.active, 'Example');
});

test('startup inventories installed standalone mods and writes reusable definitions', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-inventory-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const system = path.join(root, 'System');
  await fs.mkdir(system);
  await fs.writeFile(path.join(system, 'UCC.exe'), '');
  await fs.mkdir(path.join(root, 'ExampleMod', 'System'), { recursive: true });
  await fs.mkdir(path.join(root, 'ExampleMod', 'Maps'));
  await fs.writeFile(path.join(root, 'ExampleMod', 'UT2K4Mod.ini'), '[Mod]\nModTitle=Example Mod');
  await fs.writeFile(path.join(root, 'ExampleMod', 'System', 'default.ini'), '[Engine.Engine]\nDefaultGame=Example.Game');
  await fs.writeFile(path.join(root, 'ExampleMod', 'Maps', 'DM-Example.ut2'), '');
  const config = path.join(root, 'config.json');
  await fs.writeFile(config, JSON.stringify({ systemDir: system, setupComplete: true, profiles: [], servers: [] }));
  const loaded = await loadConfig(config);
  assert.equal(loaded.profiles.find((profile) => profile.id === 'ExampleMod').installed, true);
  const definitions = JSON.parse(await fs.readFile(path.join(system, 'UT2004-ModInventory.json'), 'utf8'));
  assert.equal(definitions[0].game, 'Example.Game');
  assert.equal(definitions[0].map, 'DM-Example.ut2');
});

test('mutator catalog groups types and disables conflicting alternatives', () => {
  const catalog = parseMutators('Mutator=(ClassName=UC2Weapons.MutUC2Weapons,GroupName=Arena,FallbackName="UC2 Weapons")\nMutator=(ClassName=EliteWeapons2K4.MutEliteWeapons,GroupName=EliteWeapons,FallbackName="Elite Weapons")\nMutator=(ClassName=GibableCorpsesVSE.MutGibCorpses,GroupName=VSE,FallbackName="Gibable Corpses")');
  assert.deepEqual(mutatorGroups(catalog).map((group) => group.name), ['Weapons','Gore & corpses']);
  const html = renderMutatorCatalog(catalog, new Set([catalog[0].id]), true, conflicts);
  assert.match(html, /<h3>Weapons <small>2<\/small>/);
  assert.match(html, /<h3>Gore &amp; corpses <small>1<\/small>/);
  assert.match(html, /value="EliteWeapons2K4.MutEliteWeapons"  disabled/);
  assert.match(html, /Conflicts with UC2 Weapons/);
  assert.doesNotMatch(renderMutatorCatalog(catalog, new Set(), true, conflicts, 'list'), /<h3>/);
});

test('standalone profiles expose shareable client links and direct connection guidance', () => {
  const crossfire = getProfile('TOCrossfire');
  const html = renderClientInfo(crossfire, 7779);
  assert.match(html, /https:\/\/www\.moddb\.com\/mods\/tocrossfire\/downloads\/tocrossfire-195a-released/);
  assert.match(html, /https:\/\/www\.moddb\.com\/mods\/tocrossfire\/downloads\/tocrossfire-195b/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /UT2004\.exe -mod=TOCrossfire/);
  assert.match(html, /open &lt;server-IP&gt;:7779/);
  assert.match(html, /stale previous profile/);
  assert.doesNotMatch(renderClientInfo(crossfire, null), /Console: <code>open/);
  assert.equal(renderClientInfo(getProfile('Chaos'), 7779), '');
  assert.match(renderClientInfo({ standalone: true, mod: 'Custom' }, 7783), /UT2004\.exe -mod=Custom/);
  assert.doesNotMatch(renderClientInfo({ standalone: true, client: { downloadUrl: 'javascript:alert(1)' } }, 7779), /href=/);
});

test('saved mods separate required clients from stock auto-downloads and expose exact launch guidance', () => {
  const alien = getProfile('AlienSwarm');
  const killing = getProfile('KillingFloor');
  const crossfire = getProfile('TOCrossfire');
  const deathball = getProfile('Deathball');
  assert.equal(requiresClient(alien), false);
  assert.equal(requiresClient(killing), true);
  assert.equal(requiresClient(deathball), true);
  assert.deepEqual(profileGroups([alien, killing, crossfire]).map((group) => group.items.map((item) => item.id)), [['AlienSwarm'], ['KillingFloor','TOCrossfire']]);
  const deathballHtml = renderClientInfo(deathball, 7779);
  assert.match(deathballHtml, /deathball1\/downloads\/deathball-24w-exe/);
  assert.match(deathballHtml, /deathball1\/downloads\/deathball-24w-zip/);
  assert.match(deathballHtml, /Play Deathball\.cmd/);
  assert.match(deathballHtml, /not the separate UT2003/);
  const killingHtml = renderClientInfo(killing, 7779);
  assert.match(killingHtml, /kfmod-version-253/);
  assert.match(killingHtml, /killing-floor-20-client/);
  assert.match(killingHtml, /Launch Killing Floor\.bat/);
  assert.match(killingHtml, /cInterfaceContent/);
  assert.match(killingHtml, /2\.53/);
  assert.match(renderClientInfo(alien, 7779), /Optional launch/);
  assert.match(renderClientInfo(alien, 7779), /auto-download/);
  assert.match(renderClientInfo(crossfire, 7779), /No client batch file is bundled/);
  assert.equal(clientDownloadUrl('javascript:alert(1)'), '');
});

test('discovery preserves curated client links and launch guidance for standalone mods', () => {
  const result = mergeDiscovery({ servers: [], branding: defaultBranding }, {
    gameRoot: 'D:\\UT2004', systemDir: 'D:\\UT2004\\System', tasks: [],
    mods: [{ id: 'TOCrossfire', mod: 'TOCrossfire', title: 'TO Crossfire', defaultMap: 'OBJ-Anvil.to2', defaultGame: 'TO2_Objective.TO2_ObjectiveGame', switchable: true }]
  }, []);
  assert.deepEqual(result.profiles[0].client, getProfile('TOCrossfire').client);
  assert.equal(result.profiles[0].title, 'TO: Crossfire');
  assert.match(renderClientInfo(result.profiles[0], 7780), /open &lt;server-IP&gt;:7780/);
});

test('bot settings preserve defaults and append the server-name suffix only when enabled', () => {
  assert.equal(botSupport('mod', 'Stock'), true);
  assert.equal(botSupport('mod', 'Deathball'), true);
  assert.equal(botSupport('mod', 'Carball'), false);
  assert.equal(botSupport('mod', 'AlienSwarm'), false);
  assert.equal(botSetting({}, 'private').enabled, true);
  assert.equal(botSetting({}, 'fragops').enabled, false);
  assert.equal(botSetting({}, 'mod', 'TOCrossfire').enabled, true);
  assert.equal(botSetting({ mod: { Stock: { enabled: true } } }, 'mod', 'Stock').enabled, true);
  assert.equal(botName("Tricky's Firepit", true), "Tricky's Firepit (with bots)");
  assert.equal(botName("Tricky's Firepit (with bots)", false), "Tricky's Firepit");
});

test('bot API toggles supported servers and rejects unsupported modes', async (t) => {
  const calls = [];
  const { base } = await fixture(t, async (command) => { calls.push(command); return ''; });
  let response = await fetch(`${base}/api/servers/private/bots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: false }) });
  assert.equal(response.status, 200);
  assert.match(calls[0], /Set-UT2004Bots\.ps1/);
  assert.match(calls[0], /-Server 'private'/);
  assert.match(calls[0], /-Enabled \$false/);
  assert.match(calls[0], /-Restart/);
  response = await fetch(`${base}/api/servers/mod/bots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'AlienSwarm', enabled: true }) });
  assert.equal(response.status, 400);
  assert.equal(calls.length, 1);
});

test('deploy saves bot choice before switching a supported Mod profile', async (t) => {
  const calls = [];
  const { base } = await fixture(t, async (command) => { calls.push(command); return ''; });
  const response = await fetch(`${base}/api/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'Stock', bots: true }) });
  assert.equal(response.status, 200);
  assert.match(calls[0], /Set-UT2004Bots\.ps1/);
  assert.match(calls[0], /-Profile 'Stock'/);
  assert.match(calls[0], /-Enabled \$true/);
  assert.match(calls[1], /Set-UT2004ModProfile\.ps1/);
});

test('status shows selected profile, active profile, task state and UDP ports', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => {
    calls.push(command);
    return JSON.stringify({ tasks: [{ name: 'UT2004 Mod Server', state: 'Running' }], ports: [7779, 7780] });
  });
  await fs.writeFile(path.join(system, 'UT2004-ModProfile.txt'), 'UC2');
  await fs.writeFile(path.join(system, 'UT2004-Mod-task.log'), 'Started UT2004 mod server profile Chaos (PID 123).');
  const response = await fetch(`${base}/api/status`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.dashboard, true);
  assert.equal(data.selectedProfile, 'UC2');
  assert.equal(data.activeProfile, 'Chaos');
  assert.equal(data.switching, true);
  assert.equal(data.servers.find((server) => server.id === 'mod').listening, true);
  assert.equal(data.servers.find((server) => server.id === 'mod').queryListening, true);
  assert.equal(data.servers.find((server) => server.id === 'mod').advertisedName, "Tricky's Motor Pool | Chaos mod");
  assert.equal(calls.length, 1);
});

test('switch rejects unknown profiles and cross-origin requests', async (t) => {
  let calls = 0;
  const { base } = await fixture(t, async () => { calls++; return ''; });
  let response = await fetch(`${base}/api/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'Unknown' }) });
  assert.equal(response.status, 400);
  response = await fetch(`${base}/api/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://example.com' }, body: JSON.stringify({ profile: 'Chaos' }) });
  assert.equal(response.status, 403);
  assert.equal(calls, 0);
});

test('switch invokes the existing profile script and reports failures', async (t) => {
  const calls = [];
  const { base } = await fixture(t, async (command) => {
    calls.push(command);
    if (command.includes("'Jailbreak'")) throw new Error('Task unavailable');
    return '';
  });
  let response = await fetch(`${base}/api/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'Chaos' }) });
  assert.equal(response.status, 200);
  assert.match(calls[0], /Set-UT2004ModProfile\.ps1/);
  assert.match(calls[0], /-Profile 'Chaos'/);
  response = await fetch(`${base}/api/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'Jailbreak' }) });
  assert.equal(response.status, 500);
  assert.equal((await response.json()).error, 'Task unavailable');
});

test('restart writes the existing mod restart marker and starts the task', async (t) => {
  let marker = '';
  const { system, base } = await fixture(t, async (command) => {
    marker = await fs.readFile(path.join(system, 'UT2004-ModRestart.flag'), 'utf8');
    assert.match(command, /Stop-ScheduledTask/);
    assert.match(command, /Start-ScheduledTask/);
    return '';
  });
  const response = await fetch(`${base}/api/restart`, { method: 'POST' });
  assert.equal(response.status, 200);
  assert.equal(marker, 'restart');
});

test('dashboard serves HTML, CSS and JavaScript but not arbitrary files', async (t) => {
  const { base } = await fixture(t, async () => '');
  let response = await fetch(`${base}/`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /CONTROL DECK/);
  assert.match(html, /<dialog id="stock-confirm" aria-labelledby="stock-confirm-title" aria-describedby="stock-confirm-text"><form method="dialog">/);
  assert.match(html, /id="stock-bots" type="checkbox"/);
  response = await fetch(`${base}/`);
  assert.match(await response.text(), /SETUP \/ RESCAN/);
  response = await fetch(`${base}/dashboard.css`);
  assert.equal(response.status, 200);
  response = await fetch(`${base}/dashboard.js`);
  assert.equal(response.status, 200);
  const js = await response.text();
  assert.match(js, /stockConfirm\.showModal\(\)/);
  assert.match(js, /stockConfirm\.returnValue !== 'confirm'/);
  assert.match(js, /botConfirm\.showModal\(\)/);
  assert.doesNotMatch(js, /window\.confirm\(`Turn bots/);
  assert.match(js, /profile && target\?\.profileState\?\.active === profile\.id/);
  response = await fetch(`${base}/server-card.mjs`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /javascript/);
  response = await fetch(`${base}/server.mjs`);
  assert.equal(response.status, 404);
});

test('server cards show WebAdmin ports without the UDP readiness label', () => {
  const server = { id: 'private', title: "Tricky's Firepit", description: 'Private crew', state: 'Running', listening: true, queryListening: true, port: 7777, query: 7778, webAdminUrl: 'http://127.0.0.1:8080/ServerAdmin/' };
  for (const port of ['8080', '8081', '8082']) {
    const html = renderServerCard({ ...server, webAdminUrl: `http://127.0.0.1:${port}/ServerAdmin/` });
    assert.match(html, new RegExp(`WebAdmin: <b>${port}</b>`));
    assert.match(html, /GAME <b>7777<\/b>/);
    assert.match(html, /QUERY <b>7778<\/b>/);
    assert.doesNotMatch(html, /UDP READY|UDP WAITING/);
  }
  assert.match(renderServerCard({ ...server, webAdminUrl: 'https://127.0.0.1/ServerAdmin/' }), /WebAdmin: <b>443<\/b>/);
  assert.match(renderServerCard({ ...server, webAdminUrl: 'http://127.0.0.1/ServerAdmin/' }), /WebAdmin: <b>80<\/b>/);
  assert.doesNotMatch(renderServerCard({ ...server, webAdminUrl: null }), /WebAdmin:/);
  assert.doesNotMatch(renderServerCard({ ...server, webAdminUrl: 'invalid' }), /WebAdmin:/);
  assert.match(renderServerCard({ ...server, bots: { supported: true, enabled: true } }), /<span class="webadmin-link bot-status on">BOTS ON<\/span>/);
  assert.match(renderServerCard({ ...server, bots: { supported: true, enabled: false } }), /<span class="webadmin-link bot-status ">BOTS OFF<\/span>/);
  assert.match(renderServerCard({ ...server, bots: { supported: false, enabled: false } }), /BOTS N\/A/);
  assert.doesNotMatch(renderServerCard({ ...server, bots: { supported: true, enabled: true } }), /data-bots/);
  assert.match(renderServerCard({ ...server, advertisedName: "Tricky's Motor Pool | Crossfire mod" }), /Tricky&#39;s Motor Pool \| Crossfire mod/);
});

test('WebAdmin links are optional and never include credentials', async (t) => {
  const { system, base } = await fixture(t, async () => JSON.stringify({ tasks: [], ports: [] }));
  const response = await fetch(`${base}/api/status`);
  const data = await response.json();
  assert.equal(data.servers.every((server) => !server.webAdminUrl || /^https?:\/\//.test(server.webAdminUrl)), true);
  assert.equal(data.servers.every((server) => !server.webAdminUrl || !server.webAdminUrl.includes('@')), true);
  assert.equal(await fs.stat(system).then(() => true), true);
});

test('mutator catalog parses UCL fields and detects incompatible weapon replacements', () => {
  const text = 'Mutator=(ClassName=UC2Weapons.MutUC2Weapons,GroupName=Arena,FallbackName="UC2 Weapons",FallbackDesc="Replaces stock weapons.")\nMutator=(ClassName=EliteWeapons2K4.MutEliteWeapons,GroupName=EliteWeapons,FallbackName="Elite Weapons")';
  const catalog = parseMutators(text);
  assert.equal(catalog.length, 2);
  assert.equal(catalog[0].name, 'UC2 Weapons');
  assert.equal(catalog[0].group, 'Arena');
  assert.equal(validateMutators(['UC2Weapons.MutUC2Weapons','EliteWeapons2K4.MutEliteWeapons'], catalog)[0].group, 'Weapon replacement');
  assert.throws(() => validateMutators(['Missing.Mutator'], catalog), /Unknown/);
  assert.throws(() => validateMutators([{ value: ['Missing.Mutator'] }], catalog), /Invalid mutator selection/);
});

test('Chaos Weapons are discoverable from the installed mod and conflict with InstaGib, not UC2', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-chaos-catalog-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const system = path.join(root, 'System');
  await fs.mkdir(system);
  await fs.mkdir(path.join(root, 'ChaosUT2', 'System'), { recursive: true });
  await fs.writeFile(path.join(root, 'ChaosUT2', 'System', 'ChaosGames.u'), '');
  await fs.writeFile(path.join(root, 'ChaosUT2', 'System', 'ChaosUT.u'), '');
  await fs.writeFile(path.join(system, 'Stock.ucl'), 'Mutator=(ClassName=UC2Weapons.MutUC2Weapons,FallbackName="UC2")\nMutator=(ClassName=XGame.MutInstaGib,FallbackName="InstaGib")');
  const { readCatalog } = await import('../controldeck/mutators.mjs');
  const catalog = await readCatalog(system);
  assert.equal(catalog.find((item) => item.id === 'ChaosGames.ChaosUT').name, 'Chaos Weapons (ChaosUT2: Evolution)');
  assert.deepEqual(validateMutators(['ChaosGames.ChaosUT','UC2Weapons.MutUC2Weapons'], catalog), []);
  assert.match(validateMutators(['ChaosGames.ChaosUT','XGame.MutInstaGib'], catalog)[0].group, /InstaGib replaces normal weapons/);
  const html = renderMutatorCatalog(catalog, new Set(['UC2Weapons.MutUC2Weapons']), true, conflicts);
  assert.doesNotMatch(html, /value="ChaosGames.ChaosUT"  disabled/);
});

test('All Weapons InstaGib keeps Chaos weapons and Life After Death variants are selectable separately', () => {
  const catalog = parseMutators('Mutator=(ClassName=AWInstaGib.AWInstaGibMut,GroupName=AWInstaGib,FallbackName="All Weapons InstaGib")\nMutator=(ClassName=LAD.LADMut,GroupName=LADZOMBIE,FallbackName="Life After Death")\nMutator=(ClassName=LAD.LADZombieFestMut,GroupName=LADZOMBIE,FallbackName="Life After Death - Zombie Fest")\nMutator=(ClassName=ChaosGames.ChaosUT,FallbackName="Chaos Weapons")\nMutator=(ClassName=XGame.MutInstaGib,FallbackName="InstaGib")');
  assert.equal(catalog.find((item) => item.id === 'LAD.LADMut').type, 'Life & death');
  assert.deepEqual(validateMutators(['AWInstaGib.AWInstaGibMut','ChaosGames.ChaosUT'], catalog), []);
  assert.match(validateMutators(['LAD.LADMut','LAD.LADZombieFestMut'], catalog)[0].group, /Life After Death variants/);
  assert.match(validateMutators(['AWInstaGib.AWInstaGibMut','XGame.MutInstaGib'], catalog)[0].group, /InstaGib variants/);
});

test('Random Map and Full Ammo are grouped clearly and can join All Weapons InstaGib with Chaos', () => {
  const catalog = parseMutators('Mutator=(ClassName=RandomMapMutator.MutRandomMap,GroupName=MapRandomizer,FallbackName="True Random Map")\nMutator=(ClassName=FullAmmo.MutFullAmmo,FallbackName="Full Ammo")\nMutator=(ClassName=AWInstaGib.AWInstaGibMut,FallbackName="All Weapons InstaGib")\nMutator=(ClassName=ChaosGames.ChaosUT,FallbackName="Chaos Weapons")');
  assert.equal(catalog.find((item) => item.id === 'RandomMapMutator.MutRandomMap').type, 'Map rotation');
  assert.equal(catalog.find((item) => item.id === 'FullAmmo.MutFullAmmo').type, 'Weapons');
  assert.deepEqual(validateMutators(catalog.map((item) => item.id), catalog), []);
});

test('GameBots entries clearly identify external bot requirements', () => {
  const catalog = parseMutators('Mutator=(ClassName=GameBots2004.BotPrizeMutator,FallbackName="BotPrize 2010",FallbackDesc="Changes for BotPrize")');
  assert.equal(catalog[0].type, 'External bots');
  assert.match(catalog[0].description, /separate GameBots server and Java bot/);
  assert.equal(catalog[0].external, true);
  assert.match(renderMutatorCatalog(catalog, new Set(), true), /disabled.*Use the External Bots panel/s);
  assert.throws(() => validateMutators([catalog[0].id], catalog), /external bot system/);
});

test('external GameBots controls launch separate processes and never change a live server', async (t) => {
  const calls = [];
  const launched = [];
  let data = { server: [], bot: [], tcp: [], udp: [] };
  const { system, base } = await fixture(t, async (command) => {
    calls.push(command);
    if (command.includes('Stop-Process')) return '';
    return JSON.stringify(data);
  }, [], async (command, log) => { launched.push({ command, log }); });
  const paths = gameBotsPaths(system);
  assert.equal(path.dirname(paths.root), system);
  for (const file of [paths.server, paths.bot, paths.ini, paths.package, paths.jar, paths.java]) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '');
  }
  let response = await fetch(`${base}/api/gamebots`);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).installed, { server: true, bot: true, java: true });
  assert.match(calls.at(-1), /UT2004-GameBots/);
  assert.match(calls.at(-1), /3000,3001,3002/);
  assert.match(calls.at(-1), /7783,7784/);
  response = await fetch(`${base}/api/gamebots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start', target: 'bot' }) });
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /wait for its game and bot ports/);
  assert.equal(launched.length, 0);
  response = await fetch(`${base}/api/gamebots`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://example.com' }, body: JSON.stringify({ action: 'start', target: 'server' }) });
  assert.equal(response.status, 403);
  response = await fetch(`${base}/api/gamebots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start', target: 'server' }) });
  assert.equal(response.status, 200);
  assert.deepEqual(launched, [{ command: paths.server, log: '' }]);
  data = { server: 101, bot: [], tcp: [3000, 3001, 3002], udp: [7783, 7784] };
  response = await fetch(`${base}/api/gamebots`);
  assert.equal((await response.json()).ready, true);
  response = await fetch(`${base}/api/gamebots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start', target: 'bot' }) });
  assert.equal(response.status, 200);
  assert.deepEqual(launched[1], { command: paths.bot, log: paths.log });
  data.bot = 202;
  response = await fetch(`${base}/api/gamebots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'stop', target: 'server' }) });
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /Stop the Java bot/);
  response = await fetch(`${base}/api/gamebots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'stop', target: 'bot' }) });
  assert.equal(response.status, 200);
  assert.match(calls.at(-1), /Stop-Process -Id \$id/);
  assert.match(calls.at(-1), /202/);
  assert.equal(calls.some((command) => /Start-ScheduledTask|Set-UT2004/.test(command)), false);
  response = await fetch(`${base}/api/gamebots`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'other', target: 'bot' }) });
  assert.equal(response.status, 400);
});

test('external GameBots panel is distinct from stock mutators and reports missing installation', async (t) => {
  const { base } = await fixture(t, async () => '');
  let response = await fetch(`${base}/`);
  const html = await response.text();
  assert.match(html, /EXTERNAL BOTS \/ UT2 HUMAN-LIKE/);
  assert.match(html, /id="gamebots-start-server"/);
  assert.match(html, /id="gamebots-start-bot"/);
  assert.match(html, /Marcus \/ Dom/);
  response = await fetch(`${base}/api/gamebots`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.installed, { server: false, bot: false, java: false });
  assert.equal(data.ready, false);
});

test('mutator overrides flatten legacy PowerShell arrays and support Ballistic Realism', async (t) => {
  const ids = ['BallisticProV55.Mut_BallisticRealism','XGame.MutQuadJump'];
  assert.deepEqual(getOverride({ mod: { Ballistic: { mutators: ids } } }, 'mod', 'Ballistic'), ids);
  assert.deepEqual(getOverride({ mod: { Ballistic: ids } }, 'mod', 'Ballistic'), ids);
  assert.deepEqual(getOverride({ fragops: { mutators: [{ value: ids, Count: ids.length }] } }, 'fragops'), ids);
  assert.deepEqual(getOverride({ mod: { Ballistic: { mutators: [] } } }, 'mod', 'Ballistic'), []);
  assert.equal(getOverride({}, 'mod', 'Ballistic'), undefined);
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return ''; });
  await fs.writeFile(path.join(system, 'BallisticProV55.ucl'), 'Mutator=(ClassName=BallisticProV55.Mut_BallisticRealism,FallbackName="Ballistic Weapons: Realism Style")\nMutator=(ClassName=XGame.MutQuadJump,FallbackName="QuadJump")');
  await fs.writeFile(path.join(system, 'UT2004-Mutators.json'), JSON.stringify({ mod: { Ballistic: { mutators: [{ value: ids, Count: ids.length }] } } }));
  let response = await fetch(`${base}/api/servers/mod/mutators?profile=Ballistic`);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).active, ids);
  response = await fetch(`${base}/api/servers/mod/mutators`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: 'Ballistic', mutators: ids }) });
  assert.equal(response.status, 200);
  assert.match(calls[0], /BallisticProV55\.Mut_BallisticRealism/);
});

test('custom mod wizard exposes installed presets and explains save versus start', async (t) => {
  const { system, base } = await fixture(t, async () => '');
  await fs.writeFile(path.join(system, 'BallisticProV55.ucl'), 'Mutator=(ClassName=BallisticProV55.Mut_BallisticPro,FallbackName="Ballistic Pro")');
  const response = await fetch(`${base}/api/servers/mod/mutators?profile=Stock&wizard=1`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.ok(data.presets.some((preset) => preset.id === 'ballistic'));
  const html = await (await fetch(`${base}/`)).text();
  assert.match(html, /CREATE CUSTOM MOD/);
  assert.match(html, /1\. Name/);
  assert.match(html, /2\. Mutators/);
  assert.match(html, /3\. Review/);
  assert.match(html, /SAVE ONLY/);
  assert.match(html, /SAVE &amp; START/);
  assert.match(html, /ADD AVAILABLE MOD/);
  assert.match(html, /START SELECTED MOD/);
  assert.match(html, /EDIT MUTATORS/);
  assert.match(html, /REMOVE FROM SERVER/);
  assert.match(html, /REMOVE FROM LIST/);
  const js = await (await fetch(`${base}/dashboard.js`)).text();
  assert.match(js, /openWizard\(\)/);
  assert.match(js, /wizardStep = 1/);
  assert.match(js, /Save &amp; Start|SAVE &amp; START|saveWizard\(true\)/);
});

test('preset matching is order independent and distinguishes empty selections', () => {
  const preset = { mutators: ['UC2Weapons.MutUC2Weapons','XGame.MutQuadJump'] };
  assert.equal(presetMatches(new Set(['XGame.MutQuadJump','UC2Weapons.MutUC2Weapons']), preset), true);
  assert.equal(presetMatches(new Set(['UC2Weapons.MutUC2Weapons']), preset), false);
  assert.equal(presetMatches(new Set(), { mutators: [] }), true);
});

test('selected UC2 profile previews its default mutators and matching preset', async (t) => {
  const { base } = await fixture(t, async () => '');
  const response = await fetch(`${base}/api/servers/mod/mutators?profile=UC2`);
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(data.active, ['UC2Weapons.MutUC2Weapons','GibableCorpsesVSE.MutGibCorpses','XGame.MutQuadJump']);
  assert.ok(data.presets.some((preset) => preset.id === 'uc2' && presetMatches(data.active, preset)));
});

test('stock game catalog filters installed maps and validates mode, map and time', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-stock-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'Maps'));
  for (const map of ['DM-Rankin.ut2','CTF-Face3.ut2','ONS-Torlan.ut2']) await fs.writeFile(path.join(root, 'Maps', map), '');
  const modes = await stockCatalog(root);
  assert.deepEqual(modes.find((mode) => mode.id === 'ctf').maps, ['CTF-Face3']);
  assert.deepEqual(validateStock('ctf', 'ctf-face3', 15, modes), { mode: 'ctf', game: 'XGame.xCTFGame', map: 'CTF-Face3', minutes: 15 });
  assert.throws(() => validateStock('ctf', 'DM-Rankin', 10, modes), /installed map/);
  assert.throws(() => validateStock('ctf', 'CTF-Face3', 0, modes), /1 to 120/);
  assert.equal(stockSupported({ id: 'private', mod: '' }), true);
  assert.equal(stockSupported({ id: 'public', mod: '' }), true);
  assert.equal(stockSupported({ id: 'mod', mod: '' }), false);
  assert.equal(stockSupported({ id: 'fragops', mod: 'FragOps' }), false);
});

test('Bot Upgrade maps are grouped by game type and preferred without replacing originals', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-bot-upgrade-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'Maps'));
  for (const map of ['DM-Rankin.ut2','DM-Rankin-BU.ut2','CTF-Face3.ut2','CTF-Face3-BU.ut2','DOM-Renascent-BU.ut2','BR-TwinTombs-BU.ut2','ONS-Torlan.ut2']) await fs.writeFile(path.join(root, 'Maps', map), '');
  const modes = await stockCatalog(root);
  assert.equal(modes.find((mode) => mode.id === 'deathmatch').defaultMap, 'DM-Rankin-BU');
  assert.equal(modes.find((mode) => mode.id === 'team').defaultMap, 'DM-Rankin-BU');
  assert.deepEqual(modes.find((mode) => mode.id === 'ctf').botUpgradeMaps, ['CTF-Face3-BU']);
  assert.equal(modes.find((mode) => mode.id === 'domination').defaultMap, 'DOM-Renascent-BU');
  assert.equal(modes.find((mode) => mode.id === 'bombing').defaultMap, 'BR-TwinTombs-BU');
  assert.deepEqual(modes.find((mode) => mode.id === 'onslaught').botUpgradeMaps, []);
  assert.equal(modes.find((mode) => mode.id === 'ctf').botUpgrade.version, '1.01');
  assert.deepEqual(validateStock('ctf', 'CTF-Face3', 10, modes), { mode: 'ctf', game: 'XGame.xCTFGame', map: 'CTF-Face3', minutes: 10 });
});

test('Halo Invasion is private-only and uses installed stock maps without BU variants', async (t) => {
  const { system, base } = await fixture(t, async () => '');
  await fs.mkdir(path.join(system, 'Maps'));
  for (const map of ['DM-Rankin.ut2','DM-Rankin-BU.ut2','DM-MK2-LivingForest.ut2']) await fs.writeFile(path.join(system, 'Maps', map), '');
  assert.equal((await stockCatalog(system, 'private')).some((mode) => mode.id === 'halo'), false);
  await fs.writeFile(path.join(system, 'Haloscript.u'), '');
  assert.equal((await stockCatalog(system, 'public')).some((mode) => mode.id === 'halo'), false);
  const mode = (await stockCatalog(system, 'private')).find((item) => item.id === 'halo');
  assert.equal(mode.title, 'Halo Invasion (Flood)');
  assert.equal(mode.defaultMap, 'DM-Rankin');
  assert.deepEqual(mode.maps, ['DM-MK2-LivingForest','DM-Rankin']);
  assert.deepEqual(validateStock('halo', 'DM-Rankin', 10, [mode]), { mode: 'halo', game: 'Haloscript.HaloInvasion', map: 'DM-Rankin', minutes: 10 });
  let response = await fetch(`${base}/api/servers/private/stock`);
  assert.ok((await response.json()).modes.some((item) => item.id === 'halo'));
  response = await fetch(`${base}/api/servers/public/stock`);
  assert.equal((await response.json()).modes.some((item) => item.id === 'halo'), false);
  response = await fetch(`${base}/api/servers/public/stock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'halo', map: 'DM-Rankin', minutes: 10 }) });
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /stock game type/);
});

test('stock game API applies only to a selected stock server', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return ''; });
  await fs.mkdir(path.join(system, 'Maps'));
  await fs.writeFile(path.join(system, 'Maps', 'CTF-Face3.ut2'), '');
  let response = await fetch(`${base}/api/servers/private/stock`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).current.minutes, 10);
  response = await fetch(`${base}/api/servers/private/stock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'ctf', map: 'CTF-Face3', minutes: 15 }) });
  assert.equal(response.status, 200);
  assert.match(calls[0], /Set-UT2004StockMode\.ps1/);
  assert.match(calls[0], /-Mode 'ctf'/);
  assert.match(calls[0], /-Minutes 15/);
  assert.match(calls[0], /-TaskName 'UT2004 Private Server'/);
  response = await fetch(`${base}/api/servers/mod/stock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'ctf', map: 'CTF-Face3', minutes: 10 }) });
  assert.equal(response.status, 400);
});

test('map previews import PNGs for installed maps and serve them safely', async (t) => {
  const { system, base } = await fixture(t, async () => '');
  await fs.mkdir(path.join(system, 'Maps'));
  await fs.writeFile(path.join(system, 'Maps', 'DM-Rankin.ut2'), '');
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3ioAAAAASUVORK5CYII=';
  let response = await fetch(`${base}/api/maps/DM-Rankin/image`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: `data:image/png;base64,${png}` }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).image, '/images/maps/dm-rankin.png');
  response = await fetch(`${base}/images/maps/dm-rankin.png`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal((await response.arrayBuffer()).byteLength, Buffer.from(png, 'base64').length);
  response = await fetch(`${base}/api/servers/private/stock`);
  assert.equal((await response.json()).images['dm-rankin'], '/images/maps/dm-rankin.png');
  response = await fetch(`${base}/api/maps/DM-Missing/image`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: `data:image/png;base64,${png}` }) });
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /installed stock map/);
  response = await fetch(`${base}/api/maps/DM-Rankin/image`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: 'data:image/svg+xml;base64,PHN2Zz4=' }) });
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /PNG image/);
  response = await fetch(`${base}/images/maps/../../config.json`);
  assert.equal(response.status, 404);
});

test('Private stock game and bot changes use one restart and preserve the bot default', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return ''; });
  await fs.mkdir(path.join(system, 'Maps'));
  await fs.writeFile(path.join(system, 'Maps', 'CTF-Face3.ut2'), '');
  let response = await fetch(`${base}/api/servers/private/stock`);
  assert.deepEqual((await response.json()).bots, { supported: true, enabled: true, total: 6 });
  await fs.writeFile(path.join(system, 'UT2004-Bots.json'), JSON.stringify({ private: { enabled: false, total: 6 } }));
  response = await fetch(`${base}/api/servers/private/stock`);
  assert.deepEqual((await response.json()).bots, { supported: true, enabled: false, total: 6 });
  response = await fetch(`${base}/api/servers/private/stock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'ctf', map: 'CTF-Face3', minutes: 15, bots: true }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).bots, true);
  assert.equal(calls.length, 2);
  assert.match(calls[0], /Set-UT2004Bots\.ps1' -Server 'private'.*-Enabled \$true/);
  assert.doesNotMatch(calls[0], /-Restart/);
  assert.match(calls[1], /Set-UT2004StockMode\.ps1.*-Mode 'ctf'.*-Restart/);
  response = await fetch(`${base}/api/servers/private/stock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'ctf', map: 'CTF-Face3', minutes: 10 }) });
  assert.equal(response.status, 200);
  assert.equal(calls.length, 3);
  assert.match(calls[2], /Set-UT2004StockMode\.ps1/);
});

test('stock bot changes reject invalid inputs before changing either setting', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return ''; });
  await fs.mkdir(path.join(system, 'Maps'));
  await fs.writeFile(path.join(system, 'Maps', 'CTF-Face3.ut2'), '');
  let response = await fetch(`${base}/api/servers/public/stock`);
  assert.equal((await response.json()).bots.supported, false);
  for (const [server, body] of [
    ['private', { mode: 'ctf', map: 'CTF-Face3', minutes: 10, bots: 'false' }],
    ['private', { mode: 'ctf', map: 'DM-Rankin', minutes: 10, bots: false }],
    ['public', { mode: 'ctf', map: 'CTF-Face3', minutes: 10, bots: true }]
  ]) {
    response = await fetch(`${base}/api/servers/${server}/stock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(response.status, server === 'private' && typeof body.bots === 'boolean' ? 500 : 400);
  }
  assert.equal(calls.length, 0);
});

test('WebAdmin HTML parser reads player ping, score and match stats', () => {
  const players = '<table><tr><th>Kick</th><th><a>Name</a></th><th>Ping</th><th>Score</th><th>IP</th></tr><tr><td><input></td><td>Tricky</td><td>24</td><td>12</td><td>127.0.0.1</td></tr></table>';
  const stats = '<table><tr><th>Player Name</th><th>Kills</th><th>Deaths</th><th>Suicides</th><th>Sprees</th><th>Multi Kills</th></tr><tr><td>Tricky</td><td>12</td><td>3</td><td>1</td><td>2</td><td>4</td></tr></table>';
  assert.deepEqual(parsePlayers(players), [{ name: 'Tricky', team: '', ping: 24, score: 12 }]);
  assert.deepEqual(parseStats(stats), [{ name: 'Tricky', kills: 12, deaths: 3, suicides: 1, sprees: 2, multiKills: 4 }]);
});

test('mutator API exposes catalog and presets per server', async (t) => {
  const { system, base } = await fixture(t, async () => '');
  await fs.writeFile(path.join(system, 'Custom.ucl'), 'Mutator=(ClassName=UC2Weapons.MutUC2Weapons,GroupName=Arena,FallbackName="UC2 Weapons")');
  const response = await fetch(`${base}/api/servers/private/mutators`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.supported, true);
  assert.equal(data.catalog[0].id, 'UC2Weapons.MutUC2Weapons');
  assert.ok(data.presets.some((preset) => preset.id === 'firepit'));
});

test('installer-created stock servers expose and save mutators', async (t) => {
  const calls = [];
  const { system, base } = await fixture(t, async (command) => { calls.push(command); return ''; });
  await fs.writeFile(path.join(system, 'Custom.ucl'), 'Mutator=(ClassName=UnrealGame.MutLowGrav,FallbackName="Low Gravity")');
  await fs.writeFile(path.join(system, 'UT2004-ControlDeck-Servers.json'), JSON.stringify([{ id: 'public', name: 'UT2004 Public Server', ini: 'UT2004-public.ini' }]));
  assert.equal(supportedMutators('public', '', true), true);
  assert.deepEqual(getOverride({ public: { mutators: ['UnrealGame.MutLowGrav'] } }, 'public'), ['UnrealGame.MutLowGrav']);
  let response = await fetch(`${base}/api/servers/public/mutators`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).supported, true);
  response = await fetch(`${base}/api/servers/public/mutators`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mutators: ['UnrealGame.MutLowGrav'] }) });
  assert.equal(response.status, 200);
  assert.match(calls[0], /-Server 'public'/);
  assert.match(calls[0], /-TaskName 'UT2004 Public Server'/);
  assert.match(calls[0], /UT2004-public\.ini/);
});

test('dashboard reloads installer config changes without restarting Node', async (t) => {
  const { system, base } = await fixture(t, async () => JSON.stringify({ tasks: [], ports: [] }));
  let response = await fetch(`${base}/api/status`);
  assert.equal(response.status, 200);
  await fs.writeFile(path.join(system, 'config.json'), JSON.stringify({ systemDir: system, setupComplete: true, servers: [{ id: 'public', task: 'UT2004 Public Server', title: 'Public Stock', port: 7783, query: 7784, mod: '' }] }));
  response = await fetch(`${base}/api/status`);
  const data = await response.json();
  assert.equal(data.servers.some((server) => server.id === 'public'), true);
});

test('mutator API rejects conflicting replacements before changing a server', async (t) => {
  let calls = 0;
  const { system, base } = await fixture(t, async () => { calls++; return ''; });
  await fs.writeFile(path.join(system, 'Custom.ucl'), 'Mutator=(ClassName=UC2Weapons.MutUC2Weapons,FallbackName="UC2")\nMutator=(ClassName=EliteWeapons2K4.MutEliteWeapons,FallbackName="Elite")');
  const response = await fetch(`${base}/api/servers/private/mutators`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mutators: ['UC2Weapons.MutUC2Weapons','EliteWeapons2K4.MutEliteWeapons'] }) });
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /Conflicting mutators/);
  assert.equal(calls, 0);
});

test('discovery finds standalone mods, maps and game types without secrets', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-discovery-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const mod = path.join(root, 'ExampleMod');
  await fs.mkdir(path.join(mod, 'System'), { recursive: true });
  await fs.mkdir(path.join(mod, 'Maps'), { recursive: true });
  await fs.writeFile(path.join(mod, 'UT2K4Mod.ini'), '[Mod]\nModTitle="Example Mod"\nModDesc="A test mod"');
  await fs.writeFile(path.join(mod, 'System', 'default.ini'), '[Engine.Engine]\nDefaultGame=Example.Game\n[Engine.AccessControl]\nAdminPassword=do-not-return');
  await fs.writeFile(path.join(mod, 'Maps', 'EX-First.ut2'), '');
  await fs.writeFile(path.join(mod, 'Maps', 'Entry.ut2'), '');
  const mods = await discoverMods(root);
  assert.equal(mods.length, 1);
  assert.equal(mods[0].id, 'ExampleMod');
  assert.equal(mods[0].title, 'Example Mod');
  assert.deepEqual(mods[0].maps, ['EX-First.ut2']);
  assert.equal(mods[0].defaultGame, 'Example.Game');
  assert.equal(mods[0].switchable, true);
  assert.doesNotMatch(JSON.stringify(mods), /do-not-return/);
});

test('FragOps server shims are not discovered as separate mods', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-fragops-discovery-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const folder of ['FragOps','FragOps-mod','FragOps-private']) {
    const mod = path.join(root, folder);
    await fs.mkdir(path.join(mod, 'System'), { recursive: true });
    await fs.writeFile(path.join(mod, 'UT2K4Mod.ini'), '[Mod]\nModTitle=FragOps');
  }
  assert.deepEqual((await discoverMods(root)).map((item) => item.id), ['FragOps']);
  await fs.mkdir(path.join(root, 'System'));
  await fs.writeFile(path.join(root, 'System', 'UCC.exe'), '');
  const inventory = await inventoryProfiles(path.join(root, 'System'));
  assert.equal(inventory.find((item) => item.id === 'FragOps').description, getProfile('FragOps').description);
});

test('discovery reads scheduled task INI ports and never exposes credentials', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-task-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const system = path.join(root, 'System');
  await fs.mkdir(system);
  await fs.writeFile(path.join(system, 'UCC.exe'), '');
  await fs.writeFile(path.join(system, 'Server.ini'), '[URL]\nPort=7791\nQueryPort=7792\n[Engine.GameReplicationInfo]\nServerName=Example Server\n[UWeb.WebServer]\nbEnabled=True\nListenPort=8091\n[Engine.AccessControl]\nAdminPassword=do-not-return');
  const task = { name: 'My Server', state: 'Running', actions: [{ execute: path.join(system, 'UCC.exe'), arguments: 'server EX-First?game=Example.Game ini=Server.ini', directory: system }] };
  const info = await taskInfo(task, root);
  assert.equal(info.task, 'My Server');
  assert.equal(info.port, 7791);
  assert.equal(info.query, 7792);
  assert.equal(info.webAdminUrl, 'http://127.0.0.1:8091/ServerAdmin/');
  assert.doesNotMatch(JSON.stringify(info), /do-not-return|arguments/);
});

test('setup discovery and save persist selected tasks and dynamic profiles without restarting', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-setup-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const system = path.join(root, 'System');
  const mod = path.join(root, 'ExampleMod');
  await fs.mkdir(system);
  await fs.mkdir(path.join(mod, 'System'), { recursive: true });
  await fs.mkdir(path.join(mod, 'Maps'), { recursive: true });
  await fs.writeFile(path.join(system, 'UCC.exe'), '');
  await fs.writeFile(path.join(mod, 'UT2K4Mod.ini'), '[Mod]\nModTitle="Example Mod"');
  await fs.writeFile(path.join(mod, 'System', 'default.ini'), '[Engine.Engine]\nDefaultGame=Example.Game');
  await fs.writeFile(path.join(mod, 'Maps', 'EX-First.ut2'), '');
  await fs.writeFile(path.join(mod, 'Maps', 'EX-Second.ut2'), '');
  const configPath = path.join(root, 'config.json');
  const config = { host: '127.0.0.1', port: 8877, configPath, setupComplete: false, systemDir: '', servers: [], profiles, branding: defaultBranding };
  const calls = [];
  const run = async (command) => { calls.push(command); return JSON.stringify({ roots: [root], tasks: [{ name: 'UT2004 Mod Server', state: 'Running', actions: [{ execute: path.join(system, 'UCC.exe'), arguments: 'server EX-First?game=Example.Game', directory: system }] }] }); };
  const server = createDashboardServer({ run, config });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  let response = await fetch(`${base}/api/discovery?root=${encodeURIComponent(root)}`);
  assert.equal(response.status, 200);
  const discovery = await response.json();
  assert.equal(discovery.mods[0].id, 'ExampleMod');
  assert.equal(discovery.mods[0].switchable, true);
  response = await fetch(`${base}/api/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ root, tasks: ['UT2004 Mod Server'], profiles: { ExampleMod: { map: 'EX-Second.ut2', game: 'Example.Game' } } }) });
  assert.equal(response.status, 200);
  const saved = JSON.parse(await fs.readFile(configPath, 'utf8'));
  assert.equal(saved.setupComplete, true);
  assert.equal(saved.servers[0].task, 'UT2004 Mod Server');
  const dynamic = JSON.parse(await fs.readFile(path.join(system, 'UT2004-DiscoveredProfiles.json'), 'utf8'));
  assert.equal(dynamic[0].id, 'ExampleMod');
  assert.equal(dynamic[0].game, 'Example.Game');
  assert.equal(dynamic[0].map, 'EX-Second.ut2');
  assert.equal(calls.some((command) => /Stop-ScheduledTask|Start-ScheduledTask/.test(command)), false);
});
