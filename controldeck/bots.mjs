export const botProfiles = new Set(['Stock','Chaos','UC2','Ballistic','RPG','Matrix','Jailbreak','Deathball','FragOps','ChaosStandalone','TOCrossfire']);

export function botSupport(server, profile = '') {
  if (server === 'private' || server === 'fragops') return true;
  return server === 'mod' && (botProfiles.has(profile) || /^Custom-[a-z0-9-]+$/.test(profile));
}

export function botSetting(state, server, profile = '') {
  const key = server === 'mod' ? profile : server;
  const entry = server === 'mod' ? state?.mod?.[key] : state?.[key];
  const enabled = typeof entry?.enabled === 'boolean' ? entry.enabled : server === 'private' || (server === 'mod' && profile === 'TOCrossfire');
  return { supported: botSupport(server, profile), enabled, total: 6 };
}

export function botName(name, enabled) {
  const base = String(name || '').replace(/\s*\(with bots\)\s*$/i, '').trim();
  return enabled ? `${base} (with bots)` : base;
}
