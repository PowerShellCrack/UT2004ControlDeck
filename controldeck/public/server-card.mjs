export function escape(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

export function presetMatches(selection, preset) {
  const ids = selection instanceof Set ? selection : new Set(selection || []);
  return ids.size === preset.mutators.length && preset.mutators.every((id) => ids.has(id));
}

export function mutatorGroups(items) {
  const order = ['Weapons','Gore & corpses','Life & death','Movement','Player appearance','Game rules','Map rotation','Progression','Vehicles','HUD & interface','External bots','Other'];
  const groups = new Map();
  for (const item of items) {
    const type = item.type || item.group || 'Other';
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push(item);
  }
  return [...groups.entries()].sort(([a],[b]) => (order.includes(a) ? order.indexOf(a) : order.length) - (order.includes(b) ? order.indexOf(b) : order.length) || a.localeCompare(b)).map(([name, entries]) => ({ name, items: entries.sort((a,b) => a.name.localeCompare(b.name)) }));
}

export function renderMutatorCatalog(items, selection, supported, conflicts = [], view = 'type', catalog = items) {
  if (!items.length) return '<p class="manage-note">No mutators match this search.</p>';
  const render = (item) => {
    const selected = selection.has(item.id);
    const conflict = conflicts.find((group) => group.ids.includes(item.id) && (!group.requires || group.requires.some((id) => selection.has(id))) && group.ids.some((id) => id !== item.id && selection.has(id)));
    const names = conflict?.ids.filter((id) => id !== item.id && selection.has(id)).map((id) => catalog.find((entry) => entry.id === id)?.name || id).join(', ');
    return `<label class="mutator-row${conflict ? ' conflict' : ''}"><input type="checkbox" value="${escape(item.id)}" ${selected ? 'checked' : ''} ${supported && !item.external && (!conflict || selected) ? '' : 'disabled'}><span><strong>${escape(item.name)}</strong><small>${escape(item.group)} · ${escape(item.id)}</small><em>${escape(item.description || 'No description provided.')}</em>${item.external ? '<em class="mutator-conflict">Use the External Bots panel below instead.</em>' : ''}${conflict ? `<em class="mutator-conflict">Conflicts with ${escape(names)}.</em>` : ''}</span></label>`;
  };
  if (view === 'list') return [...items].sort((a,b) => a.name.localeCompare(b.name)).map(render).join('');
  return mutatorGroups(items).map((group) => `<section class="mutator-group"><h3>${escape(group.name)} <small>${group.items.length}</small></h3>${group.items.map(render).join('')}</section>`).join('');
}

export function requiresClient(profile) {
  return Boolean(profile?.clientRequired ?? profile?.standalone);
}

export function profileGroups(items) {
  return [
    { id: 'stock', title: 'STOCK CLIENT / AUTO-DOWNLOAD', items: items.filter((item) => !requiresClient(item)) },
    { id: 'client', title: 'MOD CLIENT REQUIRED', items: items.filter(requiresClient) }
  ];
}

function webAdminUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url : null;
  } catch { return null; }
}

export function clientDownloadUrl(value) {
  return webAdminUrl(value)?.href || '';
}

export function renderClientInfo(profile, port) {
  if (!profile?.standalone) return '';
  const client = profile.client || {};
  const download = webAdminUrl(client.downloadUrl);
  const patch = webAdminUrl(client.patchUrl);
  const alternate = webAdminUrl(client.alternateUrl);
  const launch = client.launchCommand || (profile.mod ? `UT2004.exe -mod=${profile.mod}` : '');
  const connect = client.connectCommand && Number.isInteger(port) && port > 0 ? client.connectCommand.replace('<port>', String(port)) : '';
  return `<div class="client-links">${download ? `<a href="${escape(download.href)}" target="_blank" rel="noopener noreferrer">${escape(client.downloadLabel || 'Client download')} ↗</a>` : ''}${patch ? `<a href="${escape(patch.href)}" target="_blank" rel="noopener noreferrer">${escape(client.patchLabel || 'Patch')} ↗</a>` : ''}${alternate ? `<a href="${escape(alternate.href)}" target="_blank" rel="noopener noreferrer">${escape(client.alternateLabel || 'Alternate download')} ↗</a>` : ''}${launch ? `<span>${escape(client.launchLabel || (requiresClient(profile) ? 'Launch' : 'Optional launch'))}: <code>${escape(launch)}</code></span>` : ''}${connect ? `<span>Console: <code>${escape(connect)}</code></span>` : ''}</div>${client.notes ? `<p class="client-note">${escape(client.notes)}</p>` : ''}`;
}

export function renderServerCard(server, selected = false) {
  const running = server.state === 'Running';
  const status = running ? (server.listening ? 'ONLINE' : 'STARTING') : server.state.toUpperCase();
  const admin = webAdminUrl(server.webAdminUrl);
  const port = admin ? admin.port || (admin.protocol === 'https:' ? '443' : '80') : '';
  const players = admin ? admin.href.replace(/\/ServerAdmin\/?$/i, '/ServerAdmin/current_players') : '';
  const bots = server.bots;
  return `<article class="server-card ${escape(server.id)}${selected ? ' selected' : ''}" data-server-card="${escape(server.id)}"><div class="server-top"><button class="server-title server-select" type="button" data-select-server="${escape(server.id)}" aria-pressed="${selected}">${escape(server.advertisedName || server.title)}</button><span class="status ${running ? '' : 'stopped'}">${escape(status)}</span></div><p class="server-desc">${escape(server.description)}</p><div class="server-ports"><span title="Game port (UDP)">GAME <b>${escape(server.port)}</b></span><span title="Server browser query port (UDP)">QUERY <b>${escape(server.query)}</b></span>${port ? `<span class="webadmin-port" title="Local WebAdmin port (TCP)">WebAdmin: <b>${escape(port)}</b></span>` : ''}</div><div class="webadmin-links"><button class="webadmin-link" type="button" data-manage="${escape(server.id)}">MANAGE ↗</button>${server.stockSupported ? `<button class="webadmin-link" type="button" data-stock="${escape(server.id)}">GAME / MAP ↗</button>` : ''}${admin ? `<a class="webadmin-link" href="${escape(admin.href)}" target="_blank" rel="noopener noreferrer">WEB ADMIN ↗</a><a class="webadmin-link" href="${escape(players)}" target="_blank" rel="noopener noreferrer">PLAYERS &amp; STATS ↗</a>` : ''}${bots ? `<span class="webadmin-link bot-status ${bots.supported && bots.enabled ? 'on' : ''}">${bots.supported ? `BOTS ${bots.enabled ? 'ON' : 'OFF'}` : 'BOTS N/A'}</span>` : ''}</div></article>`;
}
