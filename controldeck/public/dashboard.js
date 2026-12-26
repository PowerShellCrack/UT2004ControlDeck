import { clientDownloadUrl, escape, mutatorGroups, presetMatches, profileGroups, renderClientInfo, renderMutatorCatalog, renderServerCard, requiresClient } from './server-card.mjs';

const profilesElement = document.querySelector('#profiles');
const serversElement = document.querySelector('#servers');
const notice = document.querySelector('#notice');
const deploy = document.querySelector('#deploy');
const restart = document.querySelector('#restart');
const confirm = document.querySelector('#confirm');
const stockConfirm = document.querySelector('#stock-confirm');
const botConfirm = document.querySelector('#bot-confirm');
const customDialog = document.querySelector('#custom-dialog');
const addProfileDialog = document.querySelector('#add-profile-dialog');
const setup = document.querySelector('#setup');
let profiles = [];
let state = null;
let selected = null;
let selectedServer = null;
const selectedByServer = new Map();
let busy = false;
let managedServer = null;
let managedTab = 'mutators';
let mutatorData = null;
let mutatorSelection = new Set();
let mutatorRequest = 0;
let freshCustom = false;
let customMutators = [];
let stockData = null;
let stockRequest = 0;
const stockBotChoices = new Map();
let stockPending = null;
let botPending = null;
const webCredentials = new Map();
let setupOpened = false;
let discovery = null;
const botChoices = new Map();

const icons = {
  bolt: '<path d="M13 2 4 14h7l-1 8 10-13h-7z"/>',
  car: '<path d="M4 11 6 5h12l2 6v8h-2v-2H6v2H4zM4 11h16M7 14h2m6 0h2"/>',
  crosshair: '<circle cx="12" cy="12" r="7"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/><circle cx="12" cy="12" r="1"/>',
  shield: '<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6z"/><path d="m8 12 3 3 5-6"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M7 4c4 3 6 7 10 8M3 13c4 0 8 3 9 8M13 3c0 5 3 8 8 8"/>',
  alien: '<path d="M12 2C4 2 2 9 5 15c2 4 5 6 7 7 2-1 5-3 7-7 3-6 1-13-7-13Z"/><path d="m6 10 4 3-1 2-3-2m12-3-4 3 1 2 3-2"/>',
  skull: '<path d="M5 16a9 9 0 1 1 14 0v4h-4v2H9v-2H5z"/><circle cx="8" cy="11" r="1.5"/><circle cx="16" cy="11" r="1.5"/><path d="m11 16 1-2 1 2"/>',
  flame: '<path d="M12 2c1 5-3 6-3 10 0 2 1 3 2 4-1-4 2-5 3-7 3 3 5 5 5 8a7 7 0 0 1-14 0c0-4 2-6 4-8 0 3 1 3 1 3 2-3 2-6 2-10Z"/>'
};

function setNotice(message, error = false) {
  notice.textContent = message;
  notice.classList.toggle('error', error);
}

function renderBranding(branding) {
  if (!branding) return;
  document.title = branding.title;
  document.querySelector('.brand').setAttribute('aria-label', branding.title);
  document.querySelector('.brand strong').textContent = branding.name;
  if (branding.suffix) {
    const suffix = document.createElement('span');
    suffix.textContent = branding.suffix;
    document.querySelector('.brand strong').append(suffix);
  }
  document.querySelector('.brand small').textContent = branding.subtitle;
  document.querySelector('.hero .eyebrow').textContent = branding.eyebrow;
  const heading = document.querySelector('h1');
  heading.textContent = '';
  if (branding.headingPrefix) {
    const prefix = document.createElement('span');
    prefix.className = 'hero-prefix';
    prefix.textContent = branding.headingPrefix;
    heading.append(prefix, ' ');
  }
  heading.append(branding.heading + ' ');
  const accent = document.createElement('span');
  accent.textContent = branding.headingAccent;
  heading.append(accent);
  document.querySelector('.hero p').textContent = branding.tagline;
  document.querySelector('footer span').textContent = branding.footer;
}

function renderServers() {
  if (!state) return;
  serversElement.innerHTML = state.servers.map((server) => renderServerCard(server, server.id === selectedServer)).join('');
  document.querySelector('#online-count').textContent = String(state.servers.filter((server) => server.state === 'Running').length).padStart(2, '0');
  renderManageBots();
}

function renderManageBots() {
  const server = state?.servers.find((item) => item.id === managedServer);
  const supported = Boolean(server?.bots?.supported && (server.id === 'mod' || (server.id === 'fragops' && server.mod)));
  document.querySelector('#manage-bot-actions').hidden = !supported;
  if (!supported) return;
  document.querySelector('#manage-bot-status').textContent = `BOTS ${server.bots.enabled ? 'ON' : 'OFF'} / 6 total players`;
  document.querySelector('#manage-bots').textContent = `TURN BOTS ${server.bots.enabled ? 'OFF' : 'ON'}`;
}

function renderProfiles() {
  const target = state?.servers.find((server) => server.id === selectedServer);
  const saved = profiles.filter((profile) => target?.profileState?.saved.includes(profile.id));
  const card = (profile) => {
    const required = requiresClient(profile);
    const download = clientDownloadUrl(profile.client?.downloadUrl);
    return `<div class="profile-item"><button class="profile-card ${selected === profile.id ? 'selected' : ''} ${target?.profileState?.active === profile.id ? 'active' : ''}" type="button" data-profile="${escape(profile.id)}" aria-pressed="${selected === profile.id}"><span class="profile-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[profile.icon]}</svg></span><span class="profile-copy"><span class="profile-kind">${escape(profile.kind)}</span><span class="profile-name" style="display:block">${escape(profile.title)}</span><span class="profile-desc">${escape(profile.description)}</span><span class="profile-note">${profile.switchable === false ? 'DISCOVERY ONLY / NOT SWITCHABLE' : required ? 'MOD CLIENT REQUIRED' : 'STOCK CLIENT / ASSETS MAY DOWNLOAD'}</span></span></button>${download && profile.standalone ? `<a class="profile-download" href="${escape(download)}" target="_blank" rel="noopener noreferrer">${escape(required ? profile.client.downloadLabel || 'Client download' : 'Optional client download')} ↗</a>` : ''}</div>`;
  };
  profilesElement.innerHTML = saved.length ? profileGroups(saved).filter((group) => group.items.length).map((group) => `<section class="profile-group"><h3>${escape(group.title)} <small>${group.items.length}</small></h3><div class="profile-grid">${group.items.map(card).join('')}</div></section>`).join('') : `<p class="manage-note">${target ? 'No mods are saved to this server yet. Add an existing mod or create a custom mutator mix.' : 'Select a server above to see its saved mods.'}</p>`;
  document.querySelector('#profile-count').textContent = String(saved.length).padStart(2, '0');
  document.querySelector('#profiles-server').textContent = target ? `SAVED TO ${target.title.toUpperCase()}` : 'SELECT A SERVER ABOVE';
  document.querySelector('#add-profile').disabled = !target?.profileState?.available.length;
  document.querySelector('#new-custom').disabled = !target?.profileState?.deployable;
}

function botKey(server, profile) {
  return server === 'mod' ? profile : server;
}

function selectServer(id) {
  const target = state?.servers.find((server) => server.id === id);
  if (!target) return;
  if (selectedServer !== id && managedServer && managedServer !== id) {
    document.querySelector('#manage').hidden = true;
    managedServer = null;
  }
  selectedServer = id;
  const saved = target.profileState?.saved || [];
  selected = selectedByServer.get(id) || (saved.includes(target.profileState?.active) ? target.profileState.active : saved[0] || null);
  if (selected && !saved.includes(selected)) selected = saved[0] || null;
  updateSelection();
  renderServers();
}

function updateSelection() {
  const profile = profiles.find((item) => item.id === selected);
  const target = state?.servers.find((server) => server.id === selectedServer);
  const bots = selectedServer === 'mod' ? state?.bots?.mod?.[selected] : target?.bots;
  const checkbox = document.querySelector('#deploy-bots');
  checkbox.disabled = !bots?.supported || !profile;
  const key = botKey(selectedServer, selected);
  checkbox.checked = botChoices.has(key) ? botChoices.get(key) : Boolean(bots?.enabled);
  document.querySelector('#deploy-bots-hint').textContent = bots?.supported ? '6 total players' : 'Not supported for this mode';
  document.querySelector('#deploy-title').textContent = profile ? profile.title : 'SELECT A PROFILE';
  document.querySelector('#deploy-detail').textContent = profile ? `${profile.detail}${target ? `  /  Target: ${target.title}.` : ''}${target?.profileState?.active === profile.id ? '  /  Currently running.' : ''}` : target ? `Choose a saved mod for ${target.title}.` : 'Choose a server above to see its saved mods.';
  document.querySelector('#deploy-client').innerHTML = renderClientInfo(profile, target?.port);
  const botChanged = Boolean(bots?.supported && checkbox.checked !== Boolean(bots.enabled));
  const saved = target?.profileState?.saved.includes(profile?.id);
  deploy.disabled = busy || !target?.profileState?.deployable || !profile || !saved || profile.switchable === false || (selectedServer === 'mod' && state?.switchingAvailable === false) || (target?.profileState?.active === profile.id && !botChanged);
  deploy.innerHTML = profile && target?.profileState?.active === profile.id && botChanged ? 'APPLY BOT SETTING <span aria-hidden="true">➜</span>' : 'DEPLOY PROFILE <span aria-hidden="true">➜</span>';
  restart.disabled = busy || !target;
  renderProfiles();
}

async function refresh() {
  try {
    const response = await fetch('/api/status', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not read server status.');
    state = data;
    if (Array.isArray(data.customProfiles)) {
      const current = profiles.filter((profile) => profile.custom);
      if (JSON.stringify(current) !== JSON.stringify(data.customProfiles)) profiles = [...profiles.filter((profile) => !profile.custom), ...data.customProfiles];
    }
    renderBranding(data.branding);
    if (!selectedServer || !data.servers.some((server) => server.id === selectedServer)) {
      selectedServer = data.servers.find((server) => server.id === 'mod')?.id || data.servers[0]?.id || null;
    }
    const target = data.servers.find((server) => server.id === selectedServer);
    if (target && !selected) selected = selectedByServer.get(selectedServer) || (target.profileState?.saved.includes(target.profileState.active) ? target.profileState.active : target.profileState?.saved[0] || null);
    renderServers();
    updateSelection();
    renderMutators();
    if (!data.setupComplete && !setupOpened) { setupOpened = true; openSetup(); }
    document.querySelector('#connection').textContent = 'CONNECTED';
    document.querySelector('.live-dot').classList.remove('offline');
    document.querySelector('#updated').textContent = `LAST UPDATE: ${new Date(data.updatedAt).toLocaleTimeString()}`;
  } catch (error) {
    document.querySelector('#connection').textContent = 'OFFLINE';
    document.querySelector('.live-dot').classList.add('offline');
    setNotice(error.message, true);
  }
}

async function request(endpoint, body) {
  const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

async function openSetup() {
  document.querySelector('#setup-root').value = state?.systemDir || '';
  setup.showModal();
  await scanSetup();
}

async function scanSetup() {
  const root = document.querySelector('#setup-root').value.trim();
  const message = document.querySelector('#setup-message');
  const save = document.querySelector('#setup-save');
  message.textContent = 'Scanning installation, scheduled tasks and mods...';
  save.disabled = true;
  document.querySelector('#setup-results').innerHTML = '';
  try {
    const response = await fetch(`/api/discovery${root ? `?root=${encodeURIComponent(root)}` : ''}`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Discovery failed.');
    discovery = data;
    if (!data.gameRoot) {
      message.textContent = 'No UT2004 installation found. Enter the game folder or its System folder and scan again.';
      return;
    }
    message.textContent = `Found ${data.tasks.length} server task(s), ${data.mods.length} standalone mod(s), and ${data.mutators || 0} mutator(s).`;
    const existing = new Set((state?.servers || []).map((server) => server.task));
    const mods = data.mods.map((mod) => {
      const previous = profiles.find((profile) => profile.id === mod.id);
      return { ...mod, defaultMap: previous?.defaultMap && mod.maps.includes(previous.defaultMap) ? previous.defaultMap : mod.defaultMap, defaultGame: previous?.defaultGame && mod.gameTypes.some((game) => game.id === previous.defaultGame) ? previous.defaultGame : mod.defaultGame };
    });
    document.querySelector('#setup-results').innerHTML = `<h3>INSTALLATION</h3><p>${escape(data.gameRoot)}</p><h3>SCHEDULED SERVERS</h3>${data.tasks.map((task) => `<label class="setup-row"><input type="checkbox" name="setup-task" value="${escape(task.task)}" ${!existing.size || existing.has(task.task) ? 'checked' : ''}><span><strong>${escape(task.title)}</strong><small>${escape(task.task)} · game ${escape(task.port || 'not found')} · query ${escape(task.query || 'not found')}${task.webAdminUrl ? ' · WebAdmin configured' : ''}${task.manageable ? ' · profile switching available' : ''}</small></span></label>`).join('') || '<p>No matching scheduled tasks found. Existing tasks are required for monitoring.</p>'}<h3>INSTALLED MODS</h3>${mods.map((mod) => `<div class="setup-row"><span><strong>${escape(mod.title)}</strong><small>${escape(mod.mod)} · ${mod.maps.length} map(s) · ${mod.gameTypes.length} game type(s)${mod.switchable ? '' : ' · discovery only'}</small>${mod.maps.length ? `<select class="setup-choice" data-mod-map="${escape(mod.id)}" aria-label="${escape(mod.title)} map">${mod.maps.map((map) => `<option value="${escape(map)}" ${map === mod.defaultMap ? 'selected' : ''}>${escape(map)}</option>`).join('')}</select>` : ''}${mod.gameTypes.length ? `<select class="setup-choice" data-mod-game="${escape(mod.id)}" aria-label="${escape(mod.title)} game type">${mod.gameTypes.map((game) => `<option value="${escape(game.id)}" ${game.id === mod.defaultGame ? 'selected' : ''}>${escape(game.title)}</option>`).join('')}</select>` : ''}</span></div>`).join('') || '<p>No standalone mod folders found.</p>'}`;
    save.disabled = !data.tasks.length;
  } catch (error) { discovery = null; message.textContent = error.message; }
}

document.querySelector('#setup-open').addEventListener('click', () => openSetup().catch((error) => setNotice(error.message, true)));
document.querySelector('#setup-scan').addEventListener('click', () => scanSetup());
document.querySelector('#setup-close').addEventListener('click', () => setup.close());
document.querySelector('#setup-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!discovery) return;
  const tasks = [...document.querySelectorAll('[name="setup-task"]:checked')].map((input) => input.value);
  const selections = {};
  for (const input of document.querySelectorAll('[data-mod-map]')) { selections[input.dataset.modMap] ||= {}; selections[input.dataset.modMap].map = input.value; }
  for (const input of document.querySelectorAll('[data-mod-game]')) { selections[input.dataset.modGame] ||= {}; selections[input.dataset.modGame].game = input.value; }
  if (!tasks.length) { document.querySelector('#setup-message').textContent = 'Choose at least one server task.'; return; }
  const button = document.querySelector('#setup-save');
  button.disabled = true;
  try {
    await request('/api/setup', { root: discovery.gameRoot, tasks, profiles: selections });
    const response = await fetch('/api/profiles');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not reload profiles.');
    profiles = data.profiles;
    setup.close();
    setNotice('Setup saved. Discovery is complete; no servers were restarted.');
    await refresh();
  } catch (error) { document.querySelector('#setup-message').textContent = error.message; button.disabled = false; }
});

function renderMutators() {
  if (!mutatorData) return;
  const search = document.querySelector('#mutator-search').value.toLowerCase();
  const group = document.querySelector('#mutator-group').value;
  const filtered = mutatorData.catalog.filter((item) => (!group || (item.type || item.group) === group) && `${item.name} ${item.id} ${item.description}`.toLowerCase().includes(search));
  document.querySelector('#mutator-count').textContent = `${filtered.length} / ${mutatorData.catalog.length}`;
  document.querySelector('#mutator-list').innerHTML = renderMutatorCatalog(filtered, mutatorSelection, mutatorData.supported, mutatorData.conflicts || [], document.querySelector('#mutator-view').value, mutatorData.catalog);
  document.querySelector('#mutator-selection').textContent = `${mutatorSelection.size} selected`;
  const preview = managedServer === 'mod' && selected && state?.activeProfile && selected !== state.activeProfile;
  const stockPreview = managedServer !== 'mod' && selected && mutatorData.profile && mutatorData.profile !== state?.servers.find((server) => server.id === managedServer)?.profileState?.active;
  document.querySelector('#apply-mutators').disabled = !mutatorData.supported || busy || preview || stockPreview;
  document.querySelector('#save-custom').disabled = !mutatorData.supported || !mutatorSelection.size || busy;
  document.querySelectorAll('[data-preset]').forEach((button) => {
    const preset = mutatorData.presets.find((item) => item.id === button.dataset.preset);
    const active = Boolean(preset && presetMatches(mutatorSelection, preset));
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

async function loadMutators() {
  if (!managedServer) return;
  const requestId = ++mutatorRequest;
  const profile = managedServer === 'mod' ? (selected || state?.selectedProfile || state?.activeProfile || 'Chaos') : freshCustom ? 'Stock' : selected || '';
  const response = await fetch(`/api/servers/${managedServer}/mutators?profile=${encodeURIComponent(profile)}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load mutators.');
  if (requestId !== mutatorRequest) return;
  mutatorData = data;
  mutatorSelection = new Set(freshCustom ? [] : data.active || []);
  if (freshCustom) freshCustom = false;
  const preview = managedServer === 'mod' && selected && state?.activeProfile && selected !== state.activeProfile;
  const stockPreview = managedServer !== 'mod' && selected && profile && profile !== state?.servers.find((server) => server.id === managedServer)?.profileState?.active;
  document.querySelector('#mutator-message').textContent = data.supported ? (preview || stockPreview ? `Previewing ${profile}. Deploy this profile before applying mutator changes; the running server is unchanged.` : 'Choose a tested preset, or search and select individual mutators. Applying restarts only this server.') : 'This server uses a standalone mod or its own mutator system. Stock mutator overrides are not available here.';
  const groups = mutatorGroups(data.catalog).map((group) => group.name);
  document.querySelector('#mutator-group').innerHTML = '<option value="">All types</option>' + groups.map((group) => `<option value="${escape(group)}">${escape(group)}</option>`).join('');
  document.querySelector('#preset-list').innerHTML = data.presets.map((preset) => `<button class="preset" type="button" data-preset="${escape(preset.id)}"><strong>${escape(preset.name)}</strong><small>${escape(preset.description)}</small></button>`).join('');
  renderMutators();
}

function renderStats(data) {
  const rows = new Map();
  for (const player of data.players || []) rows.set(player.name, { ...player });
  for (const stat of data.stats || []) rows.set(stat.name, { ...(rows.get(stat.name) || {}), ...stat });
  document.querySelector('#stats-rows').innerHTML = [...rows.values()].map((row) => `<tr><td>${escape(row.name)}</td><td>${row.ping ?? '—'}</td><td>${row.score ?? '—'}</td><td>${row.kills ?? '—'}</td><td>${row.deaths ?? '—'}</td><td>${row.suicides ?? '—'}</td><td>${row.sprees ?? '—'}</td><td>${row.multiKills ?? '—'}</td></tr>`).join('') || '<tr><td colspan="8">No players or stats are currently available.</td></tr>';
}

async function loadStats() {
  if (!managedServer) return;
  const headers = {};
  if (webCredentials.has(managedServer)) headers.Authorization = webCredentials.get(managedServer);
  const response = await fetch(`/api/servers/${managedServer}/stats`, { headers });
  const data = await response.json();
  if (response.status === 401) {
    document.querySelector('#stats-message').textContent = 'Connect with your WebAdmin username and password to see live players and stats.';
    return;
  }
  if (!response.ok) throw new Error(data.error || 'Could not load stats.');
  document.querySelector('#stats-message').textContent = 'Live data from UT2004 WebAdmin. Credentials are held in memory only.';
  renderStats(data);
}

function showManageTab(tab) {
  managedTab = tab;
  document.querySelectorAll('[data-tab]').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
  document.querySelector('#mutator-panel').hidden = tab !== 'mutators';
  document.querySelector('#stats-panel').hidden = tab !== 'stats';
  document.querySelector('#stock-panel').hidden = tab !== 'stock';
  if (managedServer) {
    if (tab === 'mutators') loadMutators().catch((error) => setNotice(error.message, true));
    else if (tab === 'stats') loadStats().catch((error) => setNotice(error.message, true));
    else loadStock().catch((error) => setNotice(error.message, true));
  }
}

function renderStockMaps(preferred = '') {
  const mode = stockData?.modes.find((item) => item.id === document.querySelector('#stock-mode').value);
  const select = document.querySelector('#stock-map');
  const upgraded = new Set(mode?.botUpgradeMaps || []);
  const original = (mode?.maps || []).filter((map) => !upgraded.has(map));
  const option = (map) => `<option value="${escape(map)}">${escape(map)}</option>`;
  select.innerHTML = upgraded.size ? `<optgroup label="Bot Upgrade (BU)">${[...upgraded].map(option).join('')}</optgroup>${original.length ? `<optgroup label="Original maps">${original.map(option).join('')}</optgroup>` : ''}` : original.map(option).join('');
  if (preferred && mode?.maps.includes(preferred)) select.value = preferred;
  else if (mode?.defaultMap) select.value = mode.defaultMap;
  document.querySelector('#apply-stock').disabled = !mode?.maps.length;
  const hint = document.querySelector('#stock-map-hint');
  const link = document.querySelector('#stock-map-link');
  if (mode?.botUpgrade) {
    hint.textContent = upgraded.size ? `${upgraded.size} Bot Upgrade maps installed; originals remain available.${mode.botUpgrade.warning ? ` ${mode.botUpgrade.warning}` : ''}` : `Bot Upgrade ${mode.botUpgrade.version} is available for this game type but is not installed.`;
    link.href = mode.botUpgrade.url;
    link.hidden = false;
  } else {
    hint.textContent = mode ? 'No Bot Upgrade pack is published for this game type.' : '';
    link.hidden = true;
  }
}

async function loadStock() {
  if (!managedServer) return;
  const requestId = ++stockRequest;
  const response = await fetch(`/api/servers/${managedServer}/stock`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load stock games.');
  if (requestId !== stockRequest) return;
  stockData = data;
  document.querySelector('#stock-mode').innerHTML = data.modes.map((mode) => `<option value="${escape(mode.id)}">${escape(mode.title)}</option>`).join('');
  document.querySelector('#stock-mode').value = data.current?.mode || 'deathmatch';
  document.querySelector('#stock-minutes').value = data.current?.minutes || 10;
  document.querySelector('#stock-bot-choice').hidden = !data.bots?.supported;
  document.querySelector('#stock-bots').disabled = !data.bots?.supported;
  document.querySelector('#stock-bots').checked = stockBotChoices.has(managedServer) ? stockBotChoices.get(managedServer) : Boolean(data.bots?.enabled);
  document.querySelector('#apply-stock-bots').hidden = !data.bots?.supported;
  renderStockBotButton();
  renderStockMaps(data.current?.map || '');
  document.querySelector('#stock-message').textContent = data.bots?.supported ? 'Select an installed stock game and map. Bot changes are applied when you start the game; the default match time is 10 minutes.' : 'Select an installed stock game and map. The default match time is 10 minutes.';
}

function renderStockBotButton() {
  const enabled = stockBotChoices.has(managedServer) ? stockBotChoices.get(managedServer) : stockData?.bots?.enabled;
  document.querySelector('#apply-stock-bots').disabled = !stockData?.bots?.supported || enabled === stockData.bots.enabled;
}

async function openManage(server, tab) {
  if (selectedServer !== server) selectServer(server);
  managedServer = server;
  stockBotChoices.delete(server);
  const target = state?.servers.find((item) => item.id === server);
  const name = target?.title || server;
  document.querySelector('#stock-tab').hidden = !target?.stockSupported;
  if (tab) managedTab = tab;
  if (managedTab === 'stock' && !target?.stockSupported) managedTab = 'mutators';
  document.querySelector('#manage-title').textContent = `01B  ${name.toUpperCase()} / MANAGEMENT`;
  document.querySelector('#manage').hidden = false;
  document.querySelector('#manage').scrollIntoView({ behavior: 'smooth', block: 'start' });
  renderManageBots();
  showManageTab(managedTab);
}

function confirmBots(server, enabled, source) {
  const data = state?.servers.find((item) => item.id === server);
  if (!data?.bots?.supported) return;
  botPending = { server, enabled, source, profile: server === 'mod' ? state?.activeProfile : '' };
  document.querySelector('#bot-confirm-title').textContent = `TURN BOTS ${enabled ? 'ON' : 'OFF'}?`;
  document.querySelector('#bot-confirm-text').textContent = `Turn bots ${enabled ? 'ON (6 total players)' : 'OFF'} for ${data.title}. This restarts only this server and disconnects its current players.`;
  botConfirm.returnValue = '';
  botConfirm.showModal();
}

serversElement.addEventListener('click', (event) => {
  const select = event.target.closest('[data-select-server]');
  const card = event.target.closest('[data-server-card]');
  if (select) { selectServer(select.dataset.selectServer); return; }
  if (card && !event.target.closest('button,a')) { selectServer(card.dataset.serverCard); return; }
  const button = event.target.closest('[data-manage]');
  if (button) { selectServer(button.dataset.manage); openManage(button.dataset.manage).catch((error) => setNotice(error.message, true)); }
  const stockButton = event.target.closest('[data-stock]');
  if (stockButton) { selectServer(stockButton.dataset.stock); openManage(stockButton.dataset.stock, 'stock').catch((error) => setNotice(error.message, true)); }
});

document.querySelector('#close-manage').addEventListener('click', () => { document.querySelector('#manage').hidden = true; managedServer = null; });
document.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => {
  showManageTab(button.dataset.tab);
}));
document.querySelector('#stock-mode').addEventListener('change', () => renderStockMaps());
document.querySelector('#stock-bots').addEventListener('change', (event) => {
  if (managedServer) stockBotChoices.set(managedServer, event.target.checked);
  renderStockBotButton();
});
document.querySelector('#apply-stock-bots').addEventListener('click', () => {
  if (managedServer && stockData?.bots?.supported) confirmBots(managedServer, document.querySelector('#stock-bots').checked, 'stock');
});
document.querySelector('#manage-bots').addEventListener('click', () => {
  const server = state?.servers.find((item) => item.id === managedServer);
  if (server?.bots?.supported) confirmBots(server.id, !server.bots.enabled, 'manage');
});
botConfirm.addEventListener('close', async () => {
  if (!botPending) return;
  const pending = botPending;
  botPending = null;
  if (botConfirm.returnValue !== 'confirm') {
    if (pending.source === 'stock' && managedServer === pending.server) {
      stockBotChoices.delete(pending.server);
      if (stockData?.bots) { document.querySelector('#stock-bots').checked = stockData.bots.enabled; renderStockBotButton(); }
    }
    return;
  }
  const { server, enabled, profile } = pending;
  try {
    await request(`/api/servers/${server}/bots`, { enabled, profile });
    if (server === 'mod') botChoices.set(profile, enabled);
    if (server === 'private') stockBotChoices.delete(server);
    setNotice(`Bots ${enabled ? 'enabled' : 'disabled'} for ${state?.servers.find((item) => item.id === server)?.title || server}.`);
    await refresh();
    if (managedServer === server && managedTab === 'stock') await loadStock();
  } catch (error) { setNotice(error.message, true); }
});
document.querySelector('#apply-stock').addEventListener('click', () => {
  if (!managedServer || !stockData) return;
  const mode = document.querySelector('#stock-mode').value;
  const map = document.querySelector('#stock-map').value;
  const minutes = Number(document.querySelector('#stock-minutes').value);
  const server = managedServer;
  const bots = stockData.bots?.supported && stockBotChoices.has(server) ? stockBotChoices.get(server) : undefined;
  if (!mode || !map || !Number.isInteger(minutes) || minutes < 1 || minutes > 120) { setNotice('Choose a mode, map, and match time from 1 to 120 minutes.', true); return; }
  const title = state?.servers.find((item) => item.id === server)?.title || server;
  const modeTitle = stockData.modes.find((item) => item.id === mode)?.title || mode;
  stockPending = { server, mode, map, minutes, bots };
  document.querySelector('#stock-confirm-title').textContent = `START ${modeTitle.toUpperCase()}?`;
  document.querySelector('#stock-confirm-text').textContent = `Start ${modeTitle} on ${map} for ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} on ${title}. ${stockData.bots?.supported ? `Bots: ${bots ?? stockData.bots.enabled ? 'ON (6 total players)' : 'OFF'}. ` : ''}This restarts only this server and disconnects its current players.`;
  stockConfirm.returnValue = '';
  stockConfirm.showModal();
});
stockConfirm.addEventListener('close', async () => {
  if (stockConfirm.returnValue !== 'confirm' || !stockPending) return;
  const { server, mode, map, minutes, bots } = stockPending;
  stockPending = null;
  try {
    await request(`/api/servers/${server}/stock`, { mode, map, minutes, ...(bots === undefined ? {} : { bots }) });
    stockBotChoices.delete(server);
    setNotice('Stock game saved. The selected server is restarting.');
    await refresh();
    if (managedServer === server && managedTab === 'stock') await loadStock();
  } catch (error) { setNotice(error.message, true); }
});
document.querySelector('#mutator-search').addEventListener('input', renderMutators);
document.querySelector('#mutator-group').addEventListener('change', renderMutators);
document.querySelector('#mutator-view').addEventListener('change', renderMutators);
document.querySelector('#mutator-list').addEventListener('change', (event) => {
  if (event.target.type !== 'checkbox') return;
  if (event.target.checked) mutatorSelection.add(event.target.value); else mutatorSelection.delete(event.target.value);
  renderMutators();
});
document.querySelector('#preset-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-preset]');
  if (!button) return;
  const preset = mutatorData.presets.find((item) => item.id === button.dataset.preset);
  if (preset) { mutatorSelection = new Set(preset.mutators); renderMutators(); }
});
document.querySelector('#apply-mutators').addEventListener('click', async () => {
  if (!managedServer || !mutatorData?.supported || busy) return;
  if (!window.confirm(`Apply ${mutatorSelection.size} mutator(s) to ${managedServer}? This restarts only that server.`)) return;
  busy = true; renderMutators();
  try {
    await request(`/api/servers/${managedServer}/mutators`, { profile: mutatorData.profile, mutators: [...mutatorSelection] });
    setNotice('Mutators saved. The selected server is restarting.');
    await loadMutators();
  } catch (error) { setNotice(error.message, true); }
  finally { busy = false; renderMutators(); }
});
document.querySelector('#new-custom').addEventListener('click', () => {
  const target = state?.servers.find((server) => server.id === selectedServer);
  if (!target?.profileState?.deployable) { setNotice('Select a stock-compatible server before creating a custom mod.', true); return; }
  if (selectedServer === 'mod') selected = 'Stock';
  freshCustom = true;
  updateSelection();
  openManage(selectedServer, 'mutators').catch((error) => setNotice(error.message, true));
});
document.querySelector('#save-custom').addEventListener('click', () => {
  if (!mutatorData?.supported || !mutatorSelection.size) return;
  customMutators = [...mutatorSelection];
  document.querySelector('#custom-name').value = '';
  document.querySelector('#custom-summary').textContent = `Save ${customMutators.length} selected mutator(s) as a stock-client mod. Saving does not restart any server.`;
  document.querySelector('#custom-error').textContent = '';
  customDialog.showModal();
});
document.querySelector('#custom-cancel').addEventListener('click', () => customDialog.close());
document.querySelector('#custom-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = document.querySelector('#custom-save');
  button.disabled = true;
  try {
    const data = await request('/api/custom-profiles', { title: document.querySelector('#custom-name').value, mutators: customMutators, server: selectedServer });
    profiles = [...profiles.filter((profile) => profile.id !== data.profile.id), data.profile];
    selected = data.profile.id;
    selectedByServer.set(selectedServer, selected);
    customDialog.close();
    setNotice(`Saved ${data.profile.title} to ${state?.servers.find((server) => server.id === selectedServer)?.title || selectedServer}. Click DEPLOY PROFILE to start it.`);
    await refresh();
    if (managedServer && managedTab === 'mutators') await loadMutators();
  } catch (error) { document.querySelector('#custom-error').textContent = error.message; }
  finally { button.disabled = false; }
});
document.querySelector('#add-profile').addEventListener('click', () => {
  const target = state?.servers.find((server) => server.id === selectedServer);
  const available = profiles.filter((profile) => target?.profileState?.available.includes(profile.id));
  if (!available.length) return;
  document.querySelector('#available-profile').innerHTML = available.map((profile) => `<option value="${escape(profile.id)}">${escape(profile.title)}</option>`).join('');
  document.querySelector('#add-profile-error').textContent = '';
  addProfileDialog.showModal();
});
document.querySelector('#add-profile-cancel').addEventListener('click', () => addProfileDialog.close());
document.querySelector('#add-profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const server = selectedServer;
  const profile = document.querySelector('#available-profile').value;
  try {
    await request(`/api/servers/${server}/profiles`, { profile });
    selectedByServer.set(server, profile);
    selected = profile;
    addProfileDialog.close();
    setNotice('Mod saved to the selected server. Deploy it when ready.');
    await refresh();
  } catch (error) { document.querySelector('#add-profile-error').textContent = error.message; }
});
document.querySelector('#connect-webadmin').addEventListener('click', () => document.querySelector('#webadmin-login').showModal());
document.querySelector('#webadmin-cancel').addEventListener('click', () => document.querySelector('#webadmin-login').close());
document.querySelector('#webadmin-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = document.querySelector('#webadmin-user').value;
  const password = document.querySelector('#webadmin-password').value;
  webCredentials.set(managedServer, `Basic ${btoa(`${username}:${password}`)}`);
  document.querySelector('#webadmin-password').value = '';
  document.querySelector('#webadmin-login').close();
  try { await loadStats(); } catch (error) { setNotice(error.message, true); }
});
document.querySelector('#refresh-stats').addEventListener('click', () => loadStats().catch((error) => setNotice(error.message, true)));

profilesElement.addEventListener('click', (event) => {
  const button = event.target.closest('[data-profile]');
  if (!button) return;
  selected = button.dataset.profile;
  selectedByServer.set(selectedServer, selected);
  updateSelection();
  if (managedServer && managedTab === 'mutators') loadMutators().catch((error) => setNotice(error.message, true));
});

document.querySelector('#refresh').addEventListener('click', refresh);
document.querySelector('#deploy-bots').addEventListener('change', (event) => {
  if (selected) botChoices.set(botKey(selectedServer, selected), event.target.checked);
  updateSelection();
});

deploy.addEventListener('click', async () => {
  const profile = profiles.find((item) => item.id === selected);
  if (!profile || busy) return;
  const target = state?.servers.find((server) => server.id === selectedServer);
  const bots = selectedServer === 'mod' ? state?.bots?.mod?.[selected] : target?.bots;
  const enabled = Boolean(document.querySelector('#deploy-bots').checked);
  document.querySelector('#confirm-title').textContent = target?.profileState?.active === selected ? 'UPDATE BOT SETTING?' : `DEPLOY ${profile.title.toUpperCase()}?`;
  document.querySelector('#confirm-text').textContent = `Deploy to ${target?.title || selectedServer}. This restarts only that server and disconnects its current players. ${bots?.supported ? `Bots: ${enabled ? 'ON (6 total players)' : 'OFF'}. ` : ''}${profile.standalone ? 'Players will need this mod installed and launched separately.' : 'Other servers stay running.'}`;
  confirm.returnValue = '';
  confirm.showModal();
});

confirm.addEventListener('close', async () => {
  if (confirm.returnValue !== 'confirm') return;
  const server = selectedServer;
  busy = true;
  updateSelection();
  setNotice(`Deploying profile to ${state?.servers.find((item) => item.id === server)?.title || server}...`);
  try {
    const bots = server === 'mod' ? state?.bots?.mod?.[selected] : state?.servers.find((item) => item.id === server)?.bots;
    const body = { server, profile: selected };
    if (bots?.supported) body.bots = Boolean(document.querySelector('#deploy-bots').checked);
    await request('/api/switch', body);
    selectedByServer.set(server, selected);
    setNotice(`Requested ${profiles.find((item) => item.id === selected).title}. Waiting for the server to come online...`);
    await refresh();
  } catch (error) { setNotice(error.message, true); }
  finally { busy = false; updateSelection(); }
});

restart.addEventListener('click', async () => {
  if (busy || !selectedServer) return;
  const server = selectedServer;
  busy = true;
  updateSelection();
  setNotice(`Restarting only ${state?.servers.find((item) => item.id === server)?.title || server}...`);
  try { await request('/api/restart', { server }); setNotice('Selected server restart requested.'); await refresh(); }
  catch (error) { setNotice(error.message, true); }
  finally { busy = false; updateSelection(); }
});

try {
  const response = await fetch('/api/profiles');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load profiles.');
  profiles = data.profiles;
  await refresh();
} catch (error) { setNotice(error.message, true); }
setInterval(refresh, 3000);
