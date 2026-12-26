import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeCustomProfiles, normalizeProfileTitle, profiles, readCustomProfiles } from './profiles.mjs';
import { inventoryProfiles } from './discovery.mjs';

const projectDir = path.dirname(fileURLToPath(import.meta.url));

export const defaultBranding = {
  title: 'UT2004 Control Deck', name: 'UT2004', suffix: '', subtitle: 'UT2004 / CONTROL DECK',
  eyebrow: 'SERVER OPERATIONS // LIANDRI NETWORK', headingPrefix: 'UT2004', heading: 'CONTROL', headingAccent: 'DECK',
  tagline: 'Manage your UT2004 servers from one place.', footer: 'UT2004 // CONTROL DECK'
};

async function exists(file) {
  try { await fs.access(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

export async function loadConfig(configPathOverride) {
  const configPath = configPathOverride || (process.env.UT2004_CONFIG
    ? path.resolve(process.env.UT2004_CONFIG)
    : path.join(projectDir, 'config.json'));
  let file = {};
  try {
    file = JSON.parse(await fs.readFile(configPath, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const fallback = path.resolve(projectDir, '..', 'System');
  const systemDir = process.env.UT2004_SYSTEM_DIR || file.systemDir || (await exists(path.join(fallback, 'UCC.exe')) ? fallback : '');
  const custom = Array.isArray(file.profiles) ? file.profiles : [];
  const discoveredOnly = file.setupComplete === true && Array.isArray(file.profiles);
  const allProfiles = profiles.filter((profile) => !discoveredOnly || !profile.standalone || custom.some((item) => item.id === profile.id)).map((profile) => {
    const saved = custom.find((item) => item.id === profile.id);
    return normalizeProfileTitle({ ...profile, ...saved, ...(profile.client ? { client: { ...saved?.client, ...profile.client }, detail: profile.detail } : {}), ...(profile.clientRequired !== undefined ? { clientRequired: profile.clientRequired } : {}) });
  });
  for (const profile of custom.filter((item) => item.discovered && !allProfiles.some((known) => known.id === item.id))) allProfiles.push(normalizeProfileTitle(profile));
  const inventory = await inventoryProfiles(systemDir, file.servers || []);
  for (const profile of inventory) {
    const index = allProfiles.findIndex((item) => item.id === profile.id);
    const previous = index >= 0 ? allProfiles[index] : {};
    const merged = { ...profile, ...previous, mod: profile.mod, ini: profile.ini, maps: profile.maps, gameTypes: profile.gameTypes, defaultMap: previous.defaultMap || profile.defaultMap, defaultGame: previous.defaultGame || profile.defaultGame, managedSeparately: profile.managedSeparately || previous.managedSeparately, ...(profile.client ? { client: { ...previous.client, ...profile.client }, detail: profile.detail || previous.detail } : {}), ...(profile.clientRequired !== undefined ? { clientRequired: profile.clientRequired } : {}) };
    if (index >= 0) allProfiles[index] = merged; else allProfiles.push(merged);
  }
  return {
    host: '127.0.0.1',
    port: Number(process.env.PORT || file.port || 8877),
    configPath,
    setupComplete: file.setupComplete ?? Boolean(file.systemDir && Array.isArray(file.servers) && file.servers.length),
    systemDir: systemDir ? path.resolve(systemDir) : '',
    profileScript: file.profileScript || 'Set-UT2004ModProfile.ps1',
    profileStateFile: file.profileStateFile || 'UT2004-ModProfile.txt',
    modTaskLog: file.modTaskLog || 'UT2004-Mod-task.log',
    modRestartMarker: file.modRestartMarker || 'UT2004-ModRestart.flag',
    modTask: file.modTask || (file.systemDir && Array.isArray(file.servers) ? 'UT2004 Mod Server' : ''),
    mutatorScript: file.mutatorScript || 'Set-UT2004Mutators.ps1',
    branding: { ...defaultBranding, ...file.branding },
    servers: (Array.isArray(file.servers) ? file.servers : []).map((server) => ({
      ...server,
      webAdminUrl: server.webAdminUrl || null
    })),
    profiles: mergeCustomProfiles(allProfiles, await readCustomProfiles(systemDir))
  };
}

export async function saveConfig(configPath, updates) {
  let file = {};
  try { file = JSON.parse(await fs.readFile(configPath, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const profiles = Array.isArray(file.profiles) ? file.profiles : [];
  const merged = (updates.profiles || []).map((profile) => {
    const previous = profiles.find((item) => item.id === profile.id);
    return normalizeProfileTitle(previous && !previous.discovered ? { ...profile, ...previous, discovered: true } : profile);
  });
  const saved = { ...file, ...updates, ...(updates.profiles ? { profiles: merged } : {}) };
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, `${JSON.stringify(saved, null, 2)}\n`, 'utf8');
  return saved;
}
