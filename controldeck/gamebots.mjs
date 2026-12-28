import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const gamePort = 7783;
const queryPort = 7784;
const botPorts = [3000, 3001, 3002];

export function gameBotsPaths(systemDir) {
  if (!systemDir) return null;
  const base = path.resolve(systemDir);
  const root = path.join(path.basename(base).toLowerCase() === 'system' ? path.dirname(base) : base, 'UT2-Botprize2012');
  return {
    root,
    server: path.join(root, 'Start-GameBotsServer.cmd'),
    bot: path.join(root, 'Start-UT2HumanBot.cmd'),
    ini: path.join(systemDir, 'UT2004-GameBots.ini'),
    package: path.join(systemDir, 'GameBots2004.u'),
    jar: path.join(root, 'UT2Bot_2012-1.0-SNAPSHOT.one-jar.jar'),
    java: path.join(root, 'runtime', 'bin', 'java.exe'),
    log: path.join(root, 'gamebots-bot.log')
  };
}

async function exists(file) {
  try { await fs.access(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

export async function gameBotsInstallation(systemDir) {
  const paths = gameBotsPaths(systemDir);
  if (!paths) return { server: false, bot: false, java: false };
  const [server, ini, pkg, bot, jar, java] = await Promise.all([exists(paths.server), exists(paths.ini), exists(paths.package), exists(paths.bot), exists(paths.jar), exists(paths.java)]);
  return { server: server && ini && pkg, bot: bot && jar, java };
}

function quote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function gameBotsCommand(systemDir) {
  const paths = gameBotsPaths(systemDir);
  const game = path.join(systemDir, 'UCC.exe');
  const jar = paths.jar;
  return `$game=${quote(game)}; $jar=${quote(jar)}; $gameProcesses=@(Get-CimInstance Win32_Process -Filter "Name='UCC.exe'" -ErrorAction Stop | Where-Object { $_.CommandLine -match 'ini=UT2004-GameBots\\.ini' -and $_.CommandLine -match 'GameBots2004\\.BotDeathMatch' -and (!$_.ExecutablePath -or $_.ExecutablePath -ieq $game) } | ForEach-Object { $_.ProcessId }); $botProcesses=@(Get-CimInstance Win32_Process -Filter "Name='java.exe' OR Name='javaw.exe'" -ErrorAction Stop | Where-Object { $_.CommandLine -like "*$jar*" -and $_.CommandLine -match '\\-jar' } | ForEach-Object { $_.ProcessId }); $tcp=@(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(3000,3001,3002) } | ForEach-Object { $_.LocalPort } | Sort-Object -Unique); $udp=@(Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(7783,7784) } | ForEach-Object { $_.LocalPort } | Sort-Object -Unique); [pscustomobject]@{server=$gameProcesses;bot=$botProcesses;tcp=$tcp;udp=$udp} | ConvertTo-Json -Compress`;
}

export async function gameBotsStatus(config, run) {
  const installed = await gameBotsInstallation(config.systemDir);
  const empty = { server: [], bot: [], tcp: [], udp: [] };
  let data = empty;
  if (installed.server || installed.bot) {
    const raw = await run(gameBotsCommand(config.systemDir));
    if (!raw) throw new Error('Could not read the GameBots process status.');
    const result = JSON.parse(raw);
    for (const key of Object.keys(empty)) data[key] = Array.isArray(result[key]) ? result[key] : result[key] == null ? [] : [result[key]];
  }
  return {
    installed,
    server: data.server.length > 0,
    bot: data.bot.length > 0,
    ready: installed.server && data.server.length > 0 && botPorts.every((port) => data.tcp.includes(port)) && [gamePort, queryPort].every((port) => data.udp.includes(port)),
    ports: { game: gamePort, query: queryPort, bot: botPorts },
    pids: { server: data.server, bot: data.bot },
    log: installed.bot ? 'UT2-Botprize2012\\gamebots-bot.log' : ''
  };
}

export async function launchGameBotProcess(command, log) {
  const handle = log ? await fs.open(log, 'a') : null;
  try {
    const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `""${command}""`], {
      cwd: path.dirname(command), detached: true, windowsHide: true, windowsVerbatimArguments: true, stdio: ['ignore', handle ? handle.fd : 'ignore', handle ? handle.fd : 'ignore']
    });
    await new Promise((resolve, reject) => { child.once('error', reject); child.once('spawn', resolve); });
    child.unref();
  } finally { if (handle) await handle.close(); }
}

export async function controlGameBots(config, run, action, target, launch = launchGameBotProcess) {
  if (!['start', 'stop'].includes(action) || !['server', 'bot'].includes(target)) throw new Error('Choose a GameBots server or bot action.');
  const state = await gameBotsStatus(config, run);
  if (action === 'start') {
    if (target === 'server' && !state.installed.server) throw new Error('The separate GameBots server is not installed. Install GameBots2004 and its dedicated launcher/INI first.');
    if (target === 'bot' && (!state.installed.bot || !state.installed.java)) throw new Error('Install the UT2 bot launcher, JAR and bundled Java 8 before starting the bot.');
    if (target === 'bot' && !state.ready) throw new Error('Start the GameBots server and wait for its game and bot ports to be ready first.');
    if (state[target]) return state;
    const paths = gameBotsPaths(config.systemDir);
    await launch(paths[target], target === 'bot' ? paths.log : '');
    return state;
  }
  if (target === 'server' && state.bot) throw new Error('Stop the Java bot before stopping its GameBots server.');
  const pids = state.pids[target].filter((id) => Number.isInteger(id) && id > 0);
  if (pids.length) await run(`$ids=@(${pids.join(',')}); foreach($id in $ids){ Stop-Process -Id $id -ErrorAction SilentlyContinue }`);
  return state;
}
