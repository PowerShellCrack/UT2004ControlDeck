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
const mutatorConfirm = document.querySelector('#mutator-confirm');
const removeConfirm = document.querySelector('#remove-confirm');
const renameDialog = document.querySelector('#rename-dialog');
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
let wizardStep = 1;
let wizardServer = '';
let wizardData = null;
let wizardSelection = new Set();
let wizardLoading = false;
let wizardBusy = false;
let wizardSavedProfile = null;
let wizardRequest = 0;
let mutatorPending = null;
let removePending = null;
let renamePending = null;
let stockData = null;
let stockRequest = 0;
const stockBotChoices = new Map();
let stockPending = null;
let botPending = null;
const webCredentials = new Map();
let setupOpened = false;
let discovery = null;
const botChoices = new Map();
let gameBotsData = null;
let gameBotsBusy = false;
let gameBotsLoading = false;
let gameBotsError = '';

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
  document.querySelector('#deploy-title').textContent = profile ? profile.title : 'SELECT A MOD';
  document.querySelector('#deploy-detail').textContent = profile ? `${profile.detail}${target ? `  /  Target: ${target.title}.` : ''}${target?.profileState?.active === profile.id ? '  /  Currently running.' : ''}` : target ? `Choose a saved mod for ${target.title}.` : 'Choose a server above to see its saved mods.';
  document.querySelector('#deploy-client').innerHTML = renderClientInfo(profile, target?.port);
  const botChanged = Boolean(bots?.supported && checkbox.checked !== Boolean(bots.enabled));
  const saved = target?.profileState?.saved.includes(profile?.id);
  document.querySelector('#edit-selected').disabled = !profile || profile.standalone || !target?.profileState?.deployable;
  document.querySelector('#rename-profile').disabled = !profile?.custom || busy;
  const removable = Boolean(profile && saved && target?.profileState?.active !== profile.id && target?.profileState?.deployable);
  document.querySelector('#remove-profile').disabled = busy || !removable;
  document.querySelector('#remove-profile').title = profile && target?.profileState?.active === profile.id ? 'A running mod cannot be removed. Start another mod first.' : 'Remove this mod from this server’s list only; installed files are kept.';
  deploy.disabled = busy || !target?.profileState?.deployable || !profile || !saved || profile.switchable === false || (selectedServer === 'mod' && state?.switchingAvailable === false) || (target?.profileState?.active === profile.id && !botChanged);
  deploy.innerHTML = profile && target?.profileState?.active === profile.id && botChanged ? 'APPLY BOT SETTING <span aria-hidden="true">➜</span>' : 'START SELECTED MOD <span aria-hidden="true">➜</span>';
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

async function request(endpoint, body, method = 'POST') {
  const response = await fetch(endpoint, { method, headers: { 'Content-Type': 'application/json' }, ...(method === 'DELETE' ? {} : { body: JSON.stringify(body || {}) }) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

function renderGameBots() {
  const data = gameBotsData;
  document.querySelector('#gamebots-server-status').textContent = data ? (data.ready ? 'READY' : data.server ? 'STARTING / WAIT FOR PORTS' : 'STOPPED') : 'CHECKING';
  document.querySelector('#gamebots-bot-status').textContent = data ? (data.bot ? 'RUNNING / JAVA PROCESS' : 'STOPPED') : 'CHECKING';
  document.querySelector('#gamebots-start-server').disabled = gameBotsBusy || !data?.installed.server || data.server;
  document.querySelector('#gamebots-stop-server').disabled = gameBotsBusy || !data?.server || data.bot;
  document.querySelector('#gamebots-start-bot').disabled = gameBotsBusy || !data?.installed.bot || !data.installed.java || !data.ready || data.bot;
  document.querySelector('#gamebots-stop-bot').disabled = gameBotsBusy || !data?.bot;
  document.querySelector('#gamebots-refresh').disabled = gameBotsBusy || gameBotsLoading;
  if (gameBotsError) document.querySelector('#gamebots-message').textContent = gameBotsError;
  else if (data) document.querySelector('#gamebots-message').textContent = !data.installed.server ? 'Separate GameBots server files are missing. Install GameBots2004 and its dedicated launcher/INI first.' : !data.installed.bot || !data.installed.java ? 'The Java bot files or bundled Java 8 are missing. The separate server can still be started.' : data.bot ? `Java bot process running. If it does not join, check ${data.log}. Stop the bot before stopping its server.` : data.ready ? 'Server ready. Click START BOT to launch the UT2 Human-like bot.' : data.server ? 'Server process found; waiting for the game and bot ports to open.' : 'Start the separate server first; your other servers will not restart.';
}

async function refreshGameBots() {
  if (gameBotsLoading) return;
  gameBotsLoading = true;
  renderGameBots();
  try {
    const response = await fetch('/api/gamebots', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not read GameBots status.');
    gameBotsData = data;
    gameBotsError = '';
  } catch (error) { gameBotsError = error.message; }
  finally { gameBotsLoading = false; renderGameBots(); }
}

async function controlGameBots(action, target) {
  if (gameBotsBusy) return;
  gameBotsBusy = true;
  renderGameBots();
  try {
    await request('/api/gamebots', { action, target });
    setNotice(`${target === 'server' ? 'GameBots server' : 'UT2 Human-like bot'} ${action === 'start' ? 'start' : 'stop'} requested. Your other servers were not changed.`);
    await refreshGameBots();
    setTimeout(refreshGameBots, 1200);
  } catch (error) { setNotice(error.message, true); }
  finally { gameBotsBusy = false; renderGameBots(); }
}

document.querySelector('#gamebots-refresh').addEventListener('click', refreshGameBots);
document.querySelector('#gamebots-start-server').addEventListener('click', () => controlGameBots('start', 'server'));
document.querySelector('#gamebots-stop-server').addEventListener('click', () => controlGameBots('stop', 'server'));
document.querySelector('#gamebots-start-bot').addEventListener('click', () => controlGameBots('start', 'bot'));
document.querySelector('#gamebots-stop-bot').addEventListener('click', () => controlGameBots('stop', 'bot'));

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
  const profile = managedServer === 'mod' ? (selected || state?.selectedProfile || state?.activeProfile || 'Chaos') : selected || '';
  const response = await fetch(`/api/servers/${managedServer}/mutators?profile=${encodeURIComponent(profile)}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load mutators.');
  if (requestId !== mutatorRequest) return;
  mutatorData = data;
  mutatorSelection = new Set(data.active || []);
  const preview = managedServer === 'mod' && selected && state?.activeProfile && selected !== state.activeProfile;
  const stockPreview = managedServer !== 'mod' && selected && profile && profile !== state?.servers.find((server) => server.id === managedServer)?.profileState?.active;
  document.querySelector('#mutator-message').textContent = data.supported ? (preview || stockPreview ? `Previewing ${profile}. Click START SELECTED MOD before applying changes; the running server is unchanged.` : 'Check mutators to add them; uncheck to remove them. APPLY & RESTART SERVER changes only this server.') : 'This mod has its own rules. Stock mutators cannot be changed here.';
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

function renderWizard() {
  for (const step of [1,2,3]) {
    document.querySelector(`#wizard-step-${step}`).hidden = wizardStep !== step;
    document.querySelector(`[data-wizard-step="${step}"]`).classList.toggle('active', wizardStep === step);
  }
  document.querySelector('#wizard-back').hidden = wizardStep === 1;
  document.querySelector('#wizard-next').hidden = wizardStep === 3;
  document.querySelector('#wizard-next').textContent = wizardStep === 1 ? 'NEXT: CHOOSE MUTATORS' : 'NEXT: REVIEW';
  document.querySelector('#wizard-next').disabled = wizardBusy || (wizardStep === 1 && (!document.querySelector('#custom-name').value.trim() || wizardLoading)) || (wizardStep === 2 && !wizardSelection.size);
  document.querySelector('#custom-save').hidden = wizardStep !== 3;
  document.querySelector('#wizard-save-start').hidden = wizardStep !== 3;
  document.querySelector('#custom-save').disabled = wizardBusy || !wizardSelection.size;
  document.querySelector('#wizard-save-start').disabled = wizardBusy || !wizardSelection.size;
  const catalog = wizardData?.catalog || [];
  const search = document.querySelector('#wizard-search').value.toLowerCase();
  const items = catalog.filter((item) => `${item.name} ${item.id} ${item.description}`.toLowerCase().includes(search));
  document.querySelector('#wizard-count').textContent = `${wizardSelection.size} selected`;
  document.querySelector('#wizard-mutators').innerHTML = wizardLoading ? '<p class="manage-note">Loading installed mutators...</p>' : renderMutatorCatalog(items, wizardSelection, Boolean(wizardData?.supported), wizardData?.conflicts || [], 'type', catalog);
  document.querySelector('#wizard-presets').innerHTML = (wizardData?.presets || []).map((preset) => `<button class="preset ${presetMatches(wizardSelection, preset) ? 'active' : ''}" type="button" data-wizard-preset="${escape(preset.id)}"><strong>${escape(preset.name)}</strong><small>${escape(preset.description)}</small></button>`).join('');
  document.querySelector('#wizard-review-title').textContent = document.querySelector('#custom-name').value.trim() || 'Your custom mod';
  document.querySelector('#wizard-review').innerHTML = [...wizardSelection].map((id) => `<li>${escape(catalog.find((item) => item.id === id)?.name || id)}</li>`).join('');
}

async function openWizard(initial = []) {
  const target = state?.servers.find((server) => server.id === selectedServer);
  if (!target?.profileState?.deployable) { setNotice('Select a stock-compatible server before creating a custom mod.', true); return; }
  wizardServer = selectedServer;
  wizardStep = 1;
  wizardData = null;
  wizardSelection = new Set(initial);
  wizardSavedProfile = null;
  wizardLoading = true;
  const requestId = ++wizardRequest;
  document.querySelector('#custom-name').value = '';
  document.querySelector('#wizard-search').value = '';
  document.querySelector('#custom-error').textContent = '';
  document.querySelector('#wizard-server').textContent = `For ${target.title}. Saving does not restart it.`;
  renderWizard();
  customDialog.showModal();
  document.querySelector('#custom-name').focus();
  try {
    const response = await fetch(`/api/servers/${wizardServer}/mutators?profile=Stock&wizard=1`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load installed mutators.');
    if (requestId !== wizardRequest) return;
    wizardData = data;
    if (!data.supported) throw new Error('This server does not support stock mutators. Choose a stock-compatible server.');
  } catch (error) {
    if (requestId === wizardRequest) document.querySelector('#custom-error').textContent = error.message;
  } finally {
    if (requestId === wizardRequest) { wizardLoading = false; renderWizard(); }
  }
}

async function saveWizard(start = false) {
  if (wizardBusy || !wizardSelection.size) return;
  const name = document.querySelector('#custom-name').value.trim();
  if (!name) { wizardStep = 1; renderWizard(); document.querySelector('#custom-name').focus(); return; }
  wizardBusy = true;
  renderWizard();
  try {
    if (!wizardSavedProfile) {
      const data = await request('/api/custom-profiles', { title: name, mutators: [...wizardSelection], server: wizardServer });
      wizardSavedProfile = data.profile;
      profiles = [...profiles.filter((profile) => profile.id !== data.profile.id), data.profile];
    }
    if (start) await request('/api/switch', { server: wizardServer, profile: wizardSavedProfile.id });
    selectedServer = wizardServer;
    selected = wizardSavedProfile.id;
    selectedByServer.set(selectedServer, selected);
    customDialog.close();
    setNotice(start ? `Saved and started ${wizardSavedProfile.title} on ${state?.servers.find((server) => server.id === wizardServer)?.title || wizardServer}.` : `Saved ${wizardSavedProfile.title}. It is in this server's list; click START SELECTED MOD when ready.`);
    await refresh();
  } catch (error) {
    document.querySelector('#custom-error').textContent = wizardSavedProfile && start ? `Saved, but could not start: ${error.message}` : error.message;
  } finally { wizardBusy = false; renderWizard(); }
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
  renderMapPreview(select.value);
  document.querySelector('#apply-stock').disabled = !mode?.maps.length;
  const hint = document.querySelector('#stock-map-hint');
  const link = document.querySelector('#stock-map-link');
  if (mode?.botUpgrade) {
    hint.textContent = upgraded.size ? `${upgraded.size} Bot Upgrade maps installed; originals remain available.${mode.botUpgrade.warning ? ` ${mode.botUpgrade.warning}` : ''}` : `Bot Upgrade ${mode.botUpgrade.version} is available for this game type but is not installed.`;
    link.href = mode.botUpgrade.url;
    link.hidden = false;
  } else {
    hint.textContent = mode?.note || (mode ? 'No Bot Upgrade pack is published for this game type.' : '');
    link.hidden = true;
  }
}

function renderMapPreview(map) {
  const image = document.querySelector('#map-preview-image');
  const caption = document.querySelector('#map-preview-caption');
  const url = stockData?.images?.[map?.toLowerCase()];
  image.hidden = !url;
  if (url) { image.src = `${url}?v=${Date.now()}`; image.alt = `${map} map preview`; }
  else { image.removeAttribute('src'); image.alt = ''; }
  caption.textContent = url ? map : 'No preview yet. Export a PNG from MapIQ, then import it for this map.';
  document.querySelector('#import-map-image').disabled = !map;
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
document.querySelector('#stock-map').addEventListener('change', (event) => renderMapPreview(event.target.value));
document.querySelector('#import-map-image').addEventListener('click', () => document.querySelector('#map-image-file').click());
document.querySelector('#map-image-file').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  const map = document.querySelector('#stock-map').value;
  event.target.value = '';
  if (!file || !map) return;
  if (file.size > 2 * 1024 * 1024) { setNotice('Map images must be 2 MB or smaller.', true); return; }
  try {
    const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('Could not read the image.')); reader.readAsDataURL(file); });
    const result = await request(`/api/maps/${encodeURIComponent(map)}/image`, { data });
    stockData.images ||= {};
    stockData.images[map.toLowerCase()] = result.image;
    renderMapPreview(map);
    setNotice(`Preview saved for ${map}.`);
  } catch (error) { setNotice(error.message, true); }
});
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
  mutatorPending = { server: managedServer, profile: mutatorData.profile, ids: [...mutatorSelection] };
  const title = state?.servers.find((server) => server.id === managedServer)?.title || managedServer;
  document.querySelector('#mutator-confirm-text').textContent = `Apply ${mutatorPending.ids.length} mutator(s) to ${title}? This restarts only that server and disconnects its current players.`;
  mutatorConfirm.returnValue = '';
  mutatorConfirm.showModal();
});
mutatorConfirm.addEventListener('close', async () => {
  if (mutatorConfirm.returnValue !== 'confirm' || !mutatorPending) return;
  const pending = mutatorPending;
  mutatorPending = null;
  busy = true; renderMutators();
  try {
    await request(`/api/servers/${pending.server}/mutators`, { profile: pending.profile, mutators: pending.ids });
    setNotice('Mutators saved. The selected server is restarting.');
    await loadMutators();
  } catch (error) { setNotice(error.message, true); }
  finally { busy = false; renderMutators(); }
});
document.querySelector('#new-custom').addEventListener('click', () => openWizard());
document.querySelector('#save-custom').addEventListener('click', () => { if (mutatorData?.supported && mutatorSelection.size) openWizard([...mutatorSelection]); });
document.querySelector('#custom-cancel').addEventListener('click', () => customDialog.close());
document.querySelector('#custom-name').addEventListener('input', renderWizard);
document.querySelector('#wizard-search').addEventListener('input', renderWizard);
document.querySelector('#wizard-next').addEventListener('click', () => {
  if (wizardStep === 1) {
    if (!document.querySelector('#custom-name').reportValidity()) return;
    if (wizardLoading) return;
    if (!wizardData?.supported) { document.querySelector('#custom-error').textContent = 'Installed mutators could not be loaded. Close and reopen the wizard to retry.'; return; }
  }
  if (wizardStep === 2 && !wizardSelection.size) return;
  wizardStep = Math.min(3, wizardStep + 1);
  renderWizard();
});
document.querySelector('#wizard-back').addEventListener('click', () => { wizardStep = Math.max(1, wizardStep - 1); renderWizard(); });
document.querySelector('#wizard-presets').addEventListener('click', (event) => {
  const button = event.target.closest('[data-wizard-preset]');
  const preset = wizardData?.presets.find((item) => item.id === button?.dataset.wizardPreset);
  if (preset) { wizardSelection = new Set(preset.mutators); renderWizard(); }
});
document.querySelector('#wizard-mutators').addEventListener('change', (event) => {
  if (event.target.type !== 'checkbox') return;
  const scroll = document.querySelector('#wizard-mutators').scrollTop;
  if (event.target.checked) wizardSelection.add(event.target.value); else wizardSelection.delete(event.target.value);
  renderWizard();
  document.querySelector('#wizard-mutators').scrollTop = scroll;
});
document.querySelector('#wizard-save-start').addEventListener('click', () => saveWizard(true));
document.querySelector('#custom-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (wizardStep < 3) { document.querySelector('#wizard-next').click(); return; }
  await saveWizard(false);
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
    setNotice('Added to this server’s list. Click START SELECTED MOD when ready.');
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
document.querySelector('#edit-selected').addEventListener('click', () => { if (selectedServer) openManage(selectedServer, 'mutators').catch((error) => setNotice(error.message, true)); });
document.querySelector('#rename-profile').addEventListener('click', () => {
  const profile = profiles.find((item) => item.id === selected);
  const target = state?.servers.find((server) => server.id === selectedServer);
  if (!profile?.custom || !target) return;
  renamePending = { server: target.id, profile: profile.id, active: target.profileState?.active === profile.id };
  document.querySelector('#rename-name').value = profile.title;
  document.querySelector('#rename-error').textContent = '';
  document.querySelector('#rename-restart-choice').hidden = !renamePending.active;
  document.querySelector('#rename-restart').checked = false;
  renameDialog.showModal();
  document.querySelector('#rename-name').focus();
  document.querySelector('#rename-name').select();
});
document.querySelector('#rename-cancel').addEventListener('click', () => renameDialog.close());
document.querySelector('#rename-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!renamePending) return;
  const pending = renamePending;
  const button = document.querySelector('#rename-save');
  button.disabled = true;
  try {
    const data = await request(`/api/custom-profiles/${pending.profile}`, { title: document.querySelector('#rename-name').value, server: pending.server, restart: document.querySelector('#rename-restart').checked }, 'PATCH');
    profiles = profiles.map((profile) => profile.id === data.profile.id ? data.profile : profile);
    renameDialog.close();
    setNotice(`Renamed to ${data.profile.title}.${data.restarted ? ' The selected server is restarting.' : pending.active ? ' Restart this server to update its in-game name.' : ''}`);
    await refresh();
  } catch (error) { document.querySelector('#rename-error').textContent = error.message; }
  finally { button.disabled = false; }
});
document.querySelector('#remove-profile').addEventListener('click', () => {
  const profile = profiles.find((item) => item.id === selected);
  const target = state?.servers.find((server) => server.id === selectedServer);
  if (!profile || !target || target.profileState?.active === profile.id || !target.profileState?.saved.includes(profile.id)) return;
  removePending = { server: target.id, profile: profile.id, title: profile.title, serverTitle: target.title };
  document.querySelector('#remove-confirm-text').textContent = `Remove ${profile.title} from ${target.title}'s Saved Mods list? This does not restart the server or delete installed files. You can add it again from ADD AVAILABLE MOD.`;
  removeConfirm.returnValue = '';
  removeConfirm.showModal();
});
removeConfirm.addEventListener('close', async () => {
  if (removeConfirm.returnValue !== 'confirm' || !removePending) return;
  const pending = removePending;
  removePending = null;
  busy = true;
  updateSelection();
  try {
    await request(`/api/servers/${pending.server}/profiles/${pending.profile}`, {}, 'DELETE');
    if (selectedServer === pending.server && selected === pending.profile) {
      selected = null;
      selectedByServer.delete(pending.server);
    }
    setNotice(`Removed ${pending.title} from ${pending.serverTitle}. Installed files were kept.`);
    await refresh();
  } catch (error) { setNotice(error.message, true); }
  finally { busy = false; updateSelection(); }
});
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
  document.querySelector('#confirm-title').textContent = target?.profileState?.active === selected ? 'UPDATE BOT SETTING?' : `START ${profile.title.toUpperCase()}?`;
  document.querySelector('#confirm-text').textContent = `Start this mod on ${target?.title || selectedServer}. This restarts only that server and disconnects its current players. ${bots?.supported ? `Bots: ${enabled ? 'ON (6 total players)' : 'OFF'}. ` : ''}${profile.standalone ? 'Players will need this mod installed and launched separately.' : 'Other servers stay running.'}`;
  confirm.returnValue = '';
  confirm.showModal();
});

confirm.addEventListener('close', async () => {
  if (confirm.returnValue !== 'confirm') return;
  const server = selectedServer;
  busy = true;
  updateSelection();
  setNotice(`Starting selected mod on ${state?.servers.find((item) => item.id === server)?.title || server}...`);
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
refreshGameBots();
setInterval(refreshGameBots, 7000);
