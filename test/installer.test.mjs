import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const windows = process.platform === 'win32';
const modulePath = path.resolve('installer', 'InstallerEngine.psm1');

function powershell(command) {
  return spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8', timeout: 120000 });
}

test('installer task XML escapes paths and keeps credentials out of XML', { skip: !windows }, () => {
  const command = `Import-Module '${modulePath.replaceAll("'", "''")}' -Force -DisableNameChecking; $x=New-UTTaskXml -Name 'UT2004 & Test' -Command 'C:\\Program Files\\Node\\node.exe' -Arguments '\"server.mjs\" --open' -WorkingDirectory 'D:\\Games\\UT2004 & Mods' -User 'DOMAIN\\User' -LogonType Password; [Console]::Write($x)`;
  const result = powershell(command);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /UT2004 &amp; Test/);
  assert.match(result.stdout, /D:\\Games\\UT2004 &amp; Mods/);
  assert.match(result.stdout, /<LogonType>Password<\/LogonType>/);
  assert.doesNotMatch(result.stdout, /<Password>/);
});

test('installer WPF controls load without opening a window', { skip: !windows }, () => {
  const script = path.resolve('installer', 'Install.ps1');
  const result = powershell(`& '${script.replaceAll("'", "''")}' -NoElevate -ValidateOnly`);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Installer XAML controls and prerequisite scan validated/);
});

test('installer exposes optional verified map screenshot generation', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-map-installer-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = path.join(root, 'Game');
  const dashboard = path.join(root, 'Dashboard');
  const tools = path.join(dashboard, 'Tools');
  await fs.mkdir(path.join(game, 'System'), { recursive: true });
  await fs.mkdir(path.join(game, 'Maps'));
  await fs.mkdir(tools, { recursive: true });
  await fs.writeFile(path.join(game, 'System', 'UCC.exe'), '');
  await fs.writeFile(path.join(tools, 'umodel.exe'), '');
  const command = `Import-Module '${modulePath.replaceAll("'", "''")}' -Force -DisableNameChecking; $r=Install-UTControlDeck -GameRoot '${game.replaceAll("'", "''")}' -DashboardPath '${dashboard.replaceAll("'", "''")}' -Servers @() -MapImages; [Console]::Write(($r.MapImages|ConvertTo-Json -Compress))`;
  const result = powershell(command);
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  assert.equal(data.Enabled, true);
  assert.equal(data.Error, '');
  assert.match(data.Tool, /Tools\\umodel\.exe$/);
  assert.equal(await fs.stat(path.join(dashboard, 'scripts', 'Export-UT2004MapImages.ps1')).then(() => true), true);
  assert.equal(await fs.stat(path.join(dashboard, 'public', 'images', 'maps')).then(() => true), true);
  const xaml = await fs.readFile(path.resolve('installer', 'Installer.xaml'), 'utf8');
  assert.match(xaml, /x:Name="MapImages"[^>]*IsChecked="True"/);
  assert.match(xaml, /x:Name="MapImagesArchive"/);
});

test('installer launcher hides the console and the wizard is borderless', async () => {
  const batch = await fs.readFile(path.resolve('Install-UT2004ControlDeck.cmd'), 'utf8');
  const xaml = await fs.readFile(path.resolve('installer', 'Installer.xaml'), 'utf8');
  assert.match(batch, /-WindowStyle Hidden/);
  assert.match(batch, /-Verb RunAs/);
  assert.match(batch, /UT2004_INSTALLER_ARGS=%\*/);
  assert.match(xaml, /WindowStyle="None"/);
  assert.match(xaml, /x:Name="BtnClose"/);
  assert.match(xaml, /x:Name="BtnMinimize"/);
  assert.match(xaml, /Content="&#x2014;"/);
  assert.match(xaml, /x:Name="BtnReinstall"/);
  assert.match(xaml, /x:Name="BtnGitHub"/);
});

test('installer scans in a runspace and remembers its draggable window position', async () => {
  const script = await fs.readFile(path.resolve('installer', 'Install.ps1'), 'utf8');
  assert.match(script, /RunspaceFactory|runspacefactory/);
  assert.match(script, /BeginInvoke/);
  assert.match(script, /DispatcherTimer/);
  assert.match(script, /DragMove/);
  assert.match(script, /Restore-WindowPosition/);
  assert.match(script, /Save-WindowPosition/);
});

test('installer starts the dashboard silently and opens it only from the button', async () => {
  const script = await fs.readFile(path.resolve('installer', 'Install.ps1'), 'utf8');
  const engine = await fs.readFile(modulePath, 'utf8');
  const xaml = await fs.readFile(path.resolve('installer', 'Installer.xaml'), 'utf8');
  assert.match(script, /Start-UTDashboard -DashboardPath \$ui\.DashboardPath\.Text -Open/);
  assert.match(engine, /if\(\$StartDashboard\)\{Start-UTDashboard -DashboardPath \$DashboardPath\}/);
  assert.doesNotMatch(engine, /server\.mjs['"]?,['"]?--open|Start-Process 'http:\/\/127\.0\.0\.1:8877'/);
  assert.match(xaml, /Start the dashboard service after installation \(do not open a browser\)/);
});

test('dashboard start reuses a running service and opens exactly one browser on request', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-dashboard-open-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, 'server.mjs'), '');
  await fs.writeFile(path.join(root, 'config.json'), '{"port":8899}');
  const command = `$env:PORT=$null; Import-Module '${modulePath.replaceAll("'", "''")}' -Force -DisableNameChecking; $m=Get-Module InstallerEngine; & $m {
    $script:Opened=@()
    function script:Test-UTDashboard { param($Url) return $true }
    function script:Start-Process { param($FilePath,$ArgumentList,$WorkingDirectory,$WindowStyle) $script:Opened += @($FilePath) }
  }; Start-UTDashboard -DashboardPath '${root.replaceAll("'", "''")}'; $silent=& $m { @($script:Opened).Count }; Start-UTDashboard -DashboardPath '${root.replaceAll("'", "''")}' -Open; $opened=& $m { @($script:Opened) }; [Console]::Write((@{silent=$silent;opened=$opened}|ConvertTo-Json -Compress))`;
  const result = powershell(command);
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  assert.equal(data.silent, 0);
  assert.deepEqual(data.opened, 'http://127.0.0.1:8899');
});

test('dashboard readiness checks the fast homepage instead of the slow status API', { skip: !windows }, () => {
  const command = `Import-Module '${modulePath.replaceAll("'", "''")}' -Force -DisableNameChecking; $m=Get-Module InstallerEngine; & $m {
    function script:Invoke-WebRequest { param($Uri,[switch]$UseBasicParsing,$TimeoutSec,$ErrorAction) $script:Probe=$Uri; [pscustomobject]@{StatusCode=200;Content='<div id="servers"></div><div id="profiles"></div>'} }
    function script:Invoke-RestMethod { throw 'The slow status API must not be used for readiness.' }
  }; $ready=& $m { Test-UTDashboard 'http://127.0.0.1:8877' }; $uri=& $m { $script:Probe }; [Console]::Write((@{ready=$ready;uri=$uri}|ConvertTo-Json -Compress))`;
  const result = powershell(command);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { ready: true, uri: 'http://127.0.0.1:8877/' });
});

test('mod profile script advertises a stable server prefix and selected mod suffix', { skip: !windows }, () => {
  const script = path.resolve('controldeck', 'scripts', 'Set-UT2004ModProfile.ps1');
  const result = powershell(`& '${script.replaceAll("'", "''")}' -List`);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /TOCrossfire: Tricky's Motor Pool \| Crossfire mod/);
  assert.match(result.stdout, /SpecialUnit: Tricky's Motor Pool \| Special Unit mod/);
  assert.match(result.stdout, /RPG: Tricky's Motor Pool \| RPG mod/);
  assert.match(result.stdout, /Matrix: Tricky's Motor Pool \| Monkey Matrix mod/);
  assert.match(result.stdout, /FragOps: Tricky's Motor Pool \| FragOps mod/);
  assert.match(result.stdout, /Stock: Tricky's Motor Pool \| Stock Deathmatch/);
});

test('FragOps Mod profile uses an isolated mod folder and managed Last Patrol honors bot settings', async () => {
  const profile = await fs.readFile(path.resolve('controldeck', 'scripts', 'Set-UT2004ModProfile.ps1'), 'utf8');
  const runner = await fs.readFile(path.resolve('controldeck', 'scripts', 'Run-UT2004ModProfile.ps1'), 'utf8');
  const managed = await fs.readFile(path.resolve('controldeck', 'scripts', 'Start-UT2004ManagedServer.ps1'), 'utf8');
  const legacy = await fs.readFile(path.resolve('controldeck', 'scripts', 'Start-UT2004FragOpsServer.ps1'), 'utf8');
  assert.match(profile, /FragOps = @\{ Mod='FragOps'; Shim='FragOps-mod'; Ini='FragOps-mod\\System\\FragOps-mod\.ini'/);
  assert.match(profile, /-ServerId 'mod' -ProfileId \$current -IniPath \$baseFile -Mod \$p\.Mod/);
  assert.match(runner, /FragOps = @\{ Mod='FragOps'; Shim='FragOps-mod'/);
  assert.match(runner, /if\(\$p\.Shim\)\{\$p\.Shim\}else\{\$p\.Mod\}/);
  assert.match(managed, /if\(\$ServerId -eq 'fragops' -and -not \$server\.mod/);
  assert.match(managed, /\?MinPlayers=/);
  assert.match(managed, /\$url = '\{0\}\?game=\{1\}\?TimeLimit=\{2\}' -f \$map,\$game,\$minutes/);
  assert.match(managed, /& \$packageHelper -IniPath \$ini -MutatorsJson \(ConvertTo-Json -InputObject \$mutators\.mutators -Compress\)/);
  assert.match(legacy, /if\(\$definition -and -not \$definition\.mod\)/);
  assert.match(legacy, /Start-UT2004ManagedServer\.ps1'\) -ServerId 'fragops'/);
});

test('managed server names use the active custom mod suffix without duplicating it', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-managed-name-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const ini = path.join(root, 'server.ini');
  await fs.writeFile(ini, '[Engine.GameReplicationInfo]\nServerName=Tricky\'s Last Patrol\n[Engine.AccessControl]\nGamePassword=\n');
  const helper = path.resolve('controldeck', 'scripts', 'Set-UT2004ManagedServerName.ps1');
  const command = `& '${helper.replaceAll("'", "''")}' -IniPath '${ini.replaceAll("'", "''")}' -BaseName 'Tricky''s Last Patrol' -ProfileName 'Mayhem' -Bots $true`;
  const result = powershell(command);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Tricky's Last Patrol \| Mayhem mod \(with bots\)/);
  assert.match(await fs.readFile(ini, 'utf8'), /ServerName=Tricky's Last Patrol \| Mayhem mod \(with bots\)/);
});

test('embedded map TGA screenshots convert to PNG with their dimensions', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-map-tga-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'map.tga');
  const destination = path.join(root, 'map.png');
  const tga = Buffer.alloc(24);
  tga[2] = 2;
  tga.writeUInt16LE(2, 12);
  tga.writeUInt16LE(1, 14);
  tga[16] = 24;
  tga[17] = 32;
  Buffer.from([255,0,0,0,0,255]).copy(tga, 18);
  await fs.writeFile(source, tga);
  const script = path.resolve('controldeck', 'scripts', 'Convert-UT2004TgaToPng.ps1');
  const result = powershell(`& '${script.replaceAll("'", "''")}' -Source '${source.replaceAll("'", "''")}' -Destination '${destination.replaceAll("'", "''")}'`);
  assert.equal(result.status, 0, result.stderr);
  const png = await fs.readFile(destination);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 2);
  assert.equal(png.readUInt32BE(20), 1);
});

test('extra server packages can be registered without a mutator', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-extra-packages-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const ini = path.join(root, 'server.ini');
  await fs.writeFile(ini, '[Engine.GameEngine]\nServerPackages=Core\n[Engine.AccessControl]\nGamePassword=\n');
  const helper = path.resolve('controldeck', 'scripts', 'Ensure-UT2004MutatorPackages.ps1');
  const result = powershell(`& '${helper.replaceAll("'", "''")}' -IniPath '${ini.replaceAll("'", "''")}' -ExtraPackages GoW2HumanMaleA,GoW2PlayerSkins,MKG-Goro_anim,HaloMasterChief-xtra`);
  assert.equal(result.status, 0, result.stderr);
  const contents = await fs.readFile(ini, 'utf8');
  assert.match(contents, /^ServerPackages=GoW2HumanMaleA$/m);
  assert.match(contents, /^ServerPackages=GoW2PlayerSkins$/m);
  assert.match(contents, /^ServerPackages=MKG-Goro_anim$/m);
  assert.match(contents, /^ServerPackages=HaloMasterChief-xtra$/m);
});

test('Halo Invasion stock mode saves only on Private when its package is installed', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-halo-stock-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const system = path.join(root, 'System');
  await fs.mkdir(system);
  await fs.mkdir(path.join(root, 'Maps'));
  await fs.writeFile(path.join(root, 'Maps', 'DM-Rankin.ut2'), '');
  await fs.writeFile(path.join(system, 'Haloscript.u'), '');
  const helper = path.join(system, 'Set-UT2004StockMode.ps1');
  await fs.copyFile(path.resolve('controldeck', 'scripts', 'Set-UT2004StockMode.ps1'), helper);
  const escaped = helper.replaceAll("'", "''");
  let result = powershell(`& '${escaped}' -Server private -Mode halo -Map DM-Rankin -Minutes 10`);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(system, 'UT2004-StockModes.json'), 'utf8')).private, { mode: 'halo', game: 'Haloscript.HaloInvasion', map: 'DM-Rankin', minutes: 10 });
  result = powershell(`& '${escaped}' -Server public -Mode halo -Map DM-Rankin -Minutes 10`);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /only available on the Private Server/);
});

test('RPG registers all client packages and is supported by the PowerShell bot and launch scripts', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-rpg-packages-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const ini = path.join(root, 'test.ini');
  await fs.writeFile(ini, '[Engine.GameEngine]\nServerPackages=Core\n[Engine.AccessControl]\nGamePassword=\n');
  const helper = path.resolve('controldeck', 'scripts', 'Ensure-UT2004MutatorPackages.ps1');
  const botHelper = path.resolve('controldeck', 'scripts', 'Get-UT2004Bots.ps1');
  const result = powershell(`& '${helper.replaceAll("'", "''")}' -IniPath '${ini.replaceAll("'", "''")}' -MutatorsJson '["UT2004RPG.MutUT2004RPG"]'; & '${botHelper.replaceAll("'", "''")}' -Server mod -Profile RPG | ConvertTo-Json -Compress`);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).supported, true);
  const contents = await fs.readFile(ini, 'utf8');
  for (const name of ['UT2004RPG','UTRPGTextures','UTRPGTextures2','UTRPGStatics','UTRPGStatics2']) assert.match(contents, new RegExp(`^ServerPackages=${name}$`, 'm'));
  const runner = await fs.readFile(path.resolve('controldeck', 'scripts', 'Run-UT2004ModProfile.ps1'), 'utf8');
  assert.match(runner, /RPG = @\{ Map='DM-Rankin'; Game='XGame\.xDeathMatch'; Mutators='UT2004RPG\.MutUT2004RPG' \}/);
});

test('Monkey Matrix Moves registers its client textures and is supported by the PowerShell bot and launch scripts', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-matrix-packages-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const ini = path.join(root, 'test.ini');
  await fs.writeFile(ini, '[Engine.GameEngine]\nServerPackages=Core\n[Engine.AccessControl]\nGamePassword=\n');
  const helper = path.resolve('controldeck', 'scripts', 'Ensure-UT2004MutatorPackages.ps1');
  const botHelper = path.resolve('controldeck', 'scripts', 'Get-UT2004Bots.ps1');
  const result = powershell(`& '${helper.replaceAll("'", "''")}' -IniPath '${ini.replaceAll("'", "''")}' -MutatorsJson '["Matrix2004_v130.MutMonkeyMatrixMoves"]'; & '${botHelper.replaceAll("'", "''")}' -Server mod -Profile Matrix | ConvertTo-Json -Compress`);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).supported, true);
  const contents = await fs.readFile(ini, 'utf8');
  for (const name of ['Matrix2004_v130','MonkeyMatrixInterface','matrixrings']) assert.match(contents, new RegExp(`^ServerPackages=${name}$`, 'm'));
  const runner = await fs.readFile(path.resolve('controldeck', 'scripts', 'Run-UT2004ModProfile.ps1'), 'utf8');
  assert.match(runner, /Matrix = @\{ Map='DM-Rankin'; Game='XGame\.xDeathMatch'; Mutators='Matrix2004_v130\.MutMonkeyMatrixMoves' \}/);
});

test('mutator state writes flat arrays for zero, one and many selections and reads legacy nested arrays', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-mutator-state-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const setter = path.join(root, 'Set-UT2004Mutators.ps1');
  const getter = path.join(root, 'Get-UT2004Mutators.ps1');
  const ensure = path.join(root, 'Ensure-UT2004MutatorPackages.ps1');
  await fs.copyFile(path.resolve('controldeck', 'scripts', 'Set-UT2004Mutators.ps1'), setter);
  await fs.copyFile(path.resolve('controldeck', 'scripts', 'Get-UT2004Mutators.ps1'), getter);
  await fs.copyFile(path.resolve('controldeck', 'scripts', 'Ensure-UT2004MutatorPackages.ps1'), ensure);
  await fs.writeFile(path.join(root, 'UT2004-Mod-Ballistic.ini'), '[Engine.GameEngine]\nServerPackages=Core\n[Engine.AccessControl]\nGamePassword=\n');
  const mocks = 'function Stop-ScheduledTask { [CmdletBinding()] param($TaskName) }; function Start-ScheduledTask { param($TaskName) }; function Start-Sleep { param($Seconds) };';
  const state = path.join(root, 'UT2004-Mutators.json');
  for (const ids of [['BallisticProV55.Mut_BallisticRealism','XGame.MutQuadJump'],['BallisticProV55.Mut_BallisticRealism'],[]]) {
    const command = `${mocks} & '${setter.replaceAll("'", "''")}' -Server mod -Profile Ballistic -MutatorsJson '${JSON.stringify(ids)}'`;
    const result = powershell(command);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(await fs.readFile(state, 'utf8')).mod.Ballistic.mutators, ids);
  }
  const ids = ['UnrealGame.MutLowGrav','XGame.MutQuadJump'];
  await fs.writeFile(state, JSON.stringify({ fragops: { mutators: [{ value: ids, Count: ids.length }] } }));
  const result = powershell(`$data=& '${getter.replaceAll("'", "''")}' -Server fragops; [Console]::Write(($data|ConvertTo-Json -Compress))`);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).mutators, ids);
});

test('Special Unit disables the query-port restart assertion', async () => {
  const script = await fs.readFile(path.resolve('controldeck', 'scripts', 'Set-UT2004ModProfile.ps1'), 'utf8');
  assert.match(script, /if \(\$current -in @\('SpecialUnit','UETF'\)\)[\s\S]*?bRestartServerOnPortSwap' 'False'/);
});

test('custom mod definitions are readable by the PowerShell runtime', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-custom-profile-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const helper = path.join(root, 'Get-UT2004CustomProfiles.ps1');
  await fs.copyFile(path.resolve('controldeck', 'scripts', 'Get-UT2004CustomProfiles.ps1'), helper);
  await fs.writeFile(path.join(root, 'UT2004-CustomProfiles.json'), JSON.stringify([{ id: 'Custom-friday-mix', title: 'Friday Mix', mutators: ['UC2Weapons.MutUC2Weapons'] }, { id: 'Custom-mayhem', title: 'Mayhem', mutators: ['UnrealGame.MutLowGrav'] }]));
  const result = powershell(`$p=& '${helper.replaceAll("'", "''")}'; [Console]::Write((@{first=$p['Custom-friday-mix'];second=$p['Custom-mayhem']}|ConvertTo-Json -Compress))`);
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  const profile = data.first;
  assert.equal(profile.Name, 'Friday Mix');
  assert.equal(profile.Ini, 'UT2004-Mod-Custom-friday-mix.ini');
  assert.equal(profile.Game, 'XGame.xDeathMatch');
  assert.equal(profile.Custom, true);
  assert.deepEqual([].concat(profile.Mutators), ['UC2Weapons.MutUC2Weapons']);
  assert.equal(data.second.Name, 'Mayhem');
});

test('server mod generation isolates INIs and links installed mod assets', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-server-mod-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const system = path.join(root, 'System');
  const mod = path.join(root, 'ExampleMod');
  await fs.mkdir(system);
  await fs.mkdir(path.join(mod, 'System'), { recursive: true });
  await fs.mkdir(path.join(mod, 'Maps'));
  await fs.writeFile(path.join(mod, 'Maps', 'DM-Example.ut2'), '');
  await fs.writeFile(path.join(mod, 'System', 'Example.u'), 'package');
  await fs.writeFile(path.join(mod, 'System', 'ExampleMod.ini'), '[URL]\nPort=7779\n[Engine.GameReplicationInfo]\nServerName=Old\n[Engine.GameEngine]\nServerPackages=Example\n[Engine.AccessControl]\nGamePassword=\n');
  await fs.writeFile(path.join(system, 'UT2004.ini'), '[Engine.AccessControl]\nGamePassword=private-test\n[Engine.GameEngine]\nServerPackages=Core\n');
  const script = path.join(system, 'Set-UT2004ServerProfile.ps1');
  await fs.copyFile(path.resolve('controldeck', 'scripts', 'Set-UT2004ServerProfile.ps1'), script);
  const result = powershell(`& '${script.replaceAll("'", "''")}' -ServerId private -ProfileId Example -IniPath UT2004.ini -Mod ExampleMod -Map DM-Example -Game Example.Game -Name 'Private | Example mod' -Port 7777 -Query 7778 -Web 8080 | Out-Null`);
  assert.equal(result.status, 0, result.stderr);
  const shim = path.join(root, 'ExampleMod-private');
  const ini = await fs.readFile(path.join(shim, 'System', 'ExampleMod-private.ini'), 'utf8');
  assert.match(ini, /ServerName=Private \| Example mod/);
  assert.match(ini, /Port=7777/);
  assert.match(ini, /QueryPort=7778/);
  assert.match(ini, /GamePassword=private-test/);
  assert.equal(await fs.readFile(path.join(shim, 'System', 'Example.u'), 'utf8'), 'package');
  assert.equal(await fs.stat(path.join(shim, 'Maps', 'DM-Example.ut2')).then(() => true), true);
});

test('installer creates arbitrary server definitions and copies the reusable wrapper', { skip: !windows }, async () => {
  const command = `Import-Module '${modulePath.replaceAll("'", "''")}' -Force -DisableNameChecking; $s=New-UTServerDefinition -Name 'Crew Arena 4' -Port 7791 -Query 7792 -Web 8091; [Console]::Write(($s|ConvertTo-Json -Compress))`;
  const result = powershell(command);
  assert.equal(result.status, 0, result.stderr);
  const server = JSON.parse(result.stdout);
  assert.equal(server.Id, 'crew-arena-4');
  assert.equal(server.Name, 'Crew Arena 4');
  assert.equal(server.Ini, 'UT2004-crew-arena-4.ini');
  assert.equal(server.CreateTask, true);
  assert.equal(await fs.stat(path.resolve('controldeck', 'scripts', 'Start-UT2004ManagedServer.ps1')).then(() => true), true);
});

test('installer packages the runtime and creates a stock setup without registering tasks', { skip: !windows }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ut2004-installer-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const game = path.join(root, 'Game');
  const dashboard = path.join(root, 'Output');
  await fs.mkdir(path.join(game, 'System'), { recursive: true });
  await fs.writeFile(path.join(game, 'System', 'UCC.exe'), '');
  const command = `Import-Module '${modulePath.replaceAll("'", "''")}' -Force -DisableNameChecking; Install-UTControlDeck -GameRoot '${game.replaceAll("'", "''")}' -DashboardPath '${dashboard.replaceAll("'", "''")}' -Servers @() | Out-Null`;
  const result = powershell(command);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await fs.stat(path.join(dashboard, 'server.mjs')).then(() => true), true);
  assert.equal(await fs.stat(path.join(dashboard, 'public', 'index.html')).then(() => true), true);
  assert.equal(await fs.stat(path.join(dashboard, 'bots.mjs')).then(() => true), true);
  assert.equal(await fs.stat(path.join(dashboard, 'stock.mjs')).then(() => true), true);
  assert.equal(await fs.stat(path.join(dashboard, 'runtime', 'node.exe')).then(() => true), true);
  assert.equal(await fs.stat(path.join(game, 'System', 'Run-UT2004ModProfile.ps1')).then(() => true), true);
  assert.equal(await fs.stat(path.join(game, 'System', 'Get-UT2004CustomProfiles.ps1')).then(() => true), true);
  const manifest = JSON.parse(await fs.readFile(path.join(dashboard, 'package.json'), 'utf8'));
  assert.equal(manifest.scripts.start, 'node server.mjs');
  const config = JSON.parse(await fs.readFile(path.join(dashboard, 'config.json'), 'utf8'));
  assert.equal(config.setupComplete, false);
  assert.equal(config.branding.headingPrefix, 'UT2004');
  const configPath = path.join(dashboard, 'config.json');
  const sentinel = '{"sentinel":"keep-this-config"}';
  await fs.writeFile(configPath, sentinel);
  const scriptPath = path.join(game, 'System', 'Run-UT2004ModProfile.ps1');
  await fs.writeFile(scriptPath, 'keep-this-script');
  const repair = `Import-Module '${modulePath.replaceAll("'", "''")}' -Force -DisableNameChecking; Install-UTControlDeck -GameRoot '${game.replaceAll("'", "''")}' -DashboardPath '${dashboard.replaceAll("'", "''")}' -Servers @() -ReinstallDashboard | Out-Null`;
  const repaired = powershell(repair);
  assert.equal(repaired.status, 0, repaired.stderr);
  assert.equal(await fs.readFile(configPath, 'utf8'), sentinel);
  assert.equal(await fs.readFile(scriptPath, 'utf8'), 'keep-this-script');
});
