import { hasHeartbeat, hasCurrentMap } from './supabase/functions/igso-api/BD heartbeat.js';
import {mount} from './FD controls.js?v=gp2-review2'; // # Load the owner controls with the receipt display.
import {currentForecast} from './FD live-checks.js'; // # Use the sample clock even during a slow network request.
import {crashPanel,playersPanel,exportWaypoint,drawTerrain} from './FD live-monitor.js?v=connector-243';
import { pairWorld } from './FD pairing.js?v=connector-243';
import { manageInvites, bindShared, sharedPage } from './FD sharing.js?v=gp2-export1';
import { agentConfig, loaderField } from './FD monitoring.js?v=connector-243';
import { showAccountSecurity } from './FD account-security.js?v=accounts-live-22';
import { api, openApp, escapeHtml as safe, download } from './FD api.js?v=accounts-live-22';
import { hasSavedSession, readEmailAction, sendPasswordReset, changePassword, resendConfirmation, verifyAuthenticator, clearSession } from './FD session.js?v=accounts-live-22';
import { landing, authPage, gameSelection, verificationPage, passwordChangePage } from './FD pages.js?v=connector-22';
import { forecastPanel, versionField, dashboardShell, updateOverviewAge, overview, history, predictions, remediation, agentSetup, settingsPage, livePlayers } from './FD dashboard.js?v=gp2-export1';

// Only navigation and current UI state live here. Server records come from the API.
let user = null;
let pendingLogin = null;
let recoveringPassword = false;
let emailLinkMessage = '';
let dashboard = { servers: [], telemetry: [], audit: [] };
let serverId = '';
let loadedServerId = '';
let activeTab = 'Overview';
let includeClearedAudit = false;
let dashboardRequest = 0;
let chartMetric = 'cpu';
let requestInProgress = false;
let routeVersion = 0;
let sectionObserver = null;
let refreshShared = null;
const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
// [Sync] Find the selected server in the latest dashboard response.
const selectedServer = () => dashboard.servers.find(server => server.id === serverId);

// [Sync] Show a status message and reset the timer that hides it.
function toast(message) {
  const element = document.querySelector('#toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove('show'), 4000);
}

// [Sync] Fill the shared dialog and bind its close action.
function showModal(html) {
  document.querySelector('#modal-content').innerHTML = html;
  modal.showModal();
  modal.querySelector('[data-close]')?.addEventListener('click', () => modal.close());
}

// [Sync] Observe sections and animate them as they enter the viewport.
function animateSections() {
  if (!('IntersectionObserver' in window)) return;
  document.body.classList.add('js-motion');
  sectionObserver?.disconnect();
  sectionObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      entry.target.classList.toggle('offscreen-motion', !entry.isIntersecting);
      if (entry.isIntersecting && entry.target.classList.contains('reveal')) {
        entry.target.classList.add('visible');
        // Keep observing decorative motion so it pauses outside the viewport.
      }
    });
  }, { threshold: 0.08 });
  document.querySelectorAll('.reveal, .world, .mc-panorama').forEach(element => sectionObserver.observe(element));
}

// [Async] Fetch the selected server and discard replies from older requests or sessions.
async function loadDashboard() {
  const query = serverId ? '?server=' + encodeURIComponent(serverId) : '';
  const owner = user;
  const requestedServer = serverId;
  const request = ++dashboardRequest;
  const data = await api('/dashboard' + query);
  if (owner !== user || requestedServer !== serverId || request !== dashboardRequest) return;
  for (const server of data.servers) {
    const previous = dashboard.servers.find(entry => entry.id === server.id);
    // A rising capture time proves uploads are still arriving while a queue drains.
    if (previous?.lastSeen && Date.parse(server.lastSeen) > Date.parse(previous.lastSeen)) {
      server.lastProgressAt = Date.now();
    } else {
      server.lastProgressAt = previous?.lastProgressAt;
    }
    if (!server.online && server.lastSeen) server.online = hasHeartbeat(server.lastSeen, server.intervalSeconds || 1);
  }
  dashboard = data;
  if (!dashboard.servers.some(server => server.id === serverId)) serverId = dashboard.servers[0]?.id || '';
  loadedServerId = serverId;
  notifyEpisode(serverId,data.warning);
}

// [Sync] Notify the owner about a new warning when browser alerts are enabled.
function notifyEpisode(id,warning){
  if(!id||!warning||!Number.isSafeInteger(warning.id)||document.hidden)return;
  try{
    const k='igso-notices-'+id;
    if(localStorage.getItem(k)==='yes' && Number(localStorage.getItem(k+'-seen')||0)<warning.id){
      localStorage.setItem(k+'-seen',String(warning.id));toast('New five-minute slowdown warning. Open Remediation to review it.');
    }
  }catch{ /* Alert history is available when browser storage is disabled. */ }
}

// [Sync] Render the active tab and reconnect its controls after replacing the markup.
function drawDashboard() {
  const server = selectedServer();
  const renderTab = {
    'Live players': () => livePlayers(dashboard, server),
    'Overview': () => overview(dashboard, server),
    'Telemetry history': () => history(dashboard, server, chartMetric),
    'Predictions': () => predictions(dashboard, server),
    'Remediation': () => remediation(dashboard, server, includeClearedAudit),
    'Agent setup': () => agentSetup(dashboard, server),
    'Settings': () => settingsPage(dashboard, server),
  };
  const version = server?.minecraftVersion || '';
  document.body.dataset.minecraftVersion = version;
  const label = app.querySelector('#banner-version');
  if (label) label.textContent = [server?.loader, version].filter(Boolean).join(' ');
  const content = renderTab[activeTab]();
  const main = app.querySelector('.workspace-main');
  if (!main) {
    app.innerHTML = dashboardShell(user, activeTab, content, [server?.loader, version].filter(Boolean).join(' '));
    drawTerrain(app);
    updateOverviewAge(app);
    animateSections();
    bindControls();
    return;
  }

  // Keep the scenery and navigation in place when fresh readings arrive.
  const switched = main.dataset.view !== activeTab;
  main.dataset.view = activeTab;
  main.innerHTML = content;
  updateOverviewAge(main);
  drawTerrain(main);
  if (switched) {
    for (const button of app.querySelectorAll('.workspace-sidebar [data-tab]')) {
      const current = button.dataset.tab === activeTab;
      button.classList.toggle('active', current);
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      main.animate([{ opacity: .7, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 160 });
    }
  }
  bindControls(main);
}

// [Async] Resolve the URL fragment and load the screen allowed by the current session.
async function renderRoute() {
  const route = location.hash.slice(1) || 'home';
  document.body.classList.toggle('minecraft-theme', route === 'minecraft');
  const version = ++routeVersion;
  refreshShared = null;
  if (pendingLogin && route !== 'verify-login') {
    location.hash = 'verify-login';
    return;
  }
  if (route === 'verify-login') {
    if (!pendingLogin) { location.hash = 'login'; return; }
    app.innerHTML = verificationPage(pendingLogin.account.authenticators);
    document.querySelector('#verify-login').onsubmit = submitLoginCode;
    document.querySelector('#cancel-login').onclick = cancelLogin;
    return;
  }
  if (recoveringPassword && route !== 'reset-password') { location.hash = 'reset-password'; return; }
  if (route === 'content') {
    const content = document.getElementById('content');
    if (content) { content.tabIndex = -1; content.focus(); content.scrollIntoView(); }
    return;
  }
  // Section links scroll within the public presentation instead of rebuilding it.
  if (['capabilities', 'how-it-works', 'development', 'project', 'games'].includes(route) && route !== 'games') {
    if (!document.querySelector('.hero')) app.innerHTML = landing(user);
    bindControls();
    animateSections();
    document.getElementById(route)?.scrollIntoView();
    return;
  }
  if (['games', 'minecraft', 'shared'].includes(route) && !user) {
    location.hash = 'login';
    return;
  }
  if (route === 'reset-password') {
    if (!recoveringPassword || !user) { location.hash = 'login'; return; }
    app.innerHTML = passwordChangePage();
    document.querySelector('#new-password-form').onsubmit = submitNewPassword;
    window.scrollTo(0, 0);
    return;
  }
  if (route === 'login' || route === 'signup') {
    if (user) { location.hash = 'games'; return; }
    app.innerHTML = authPage(route === 'signup');
    if (route === 'login') document.querySelector('#form-error').textContent = emailLinkMessage;
  } else if (route === 'games') {
    app.innerHTML = gameSelection(user);
    animateSections();
  } else if (route === 'shared') {
    app.innerHTML = sharedPage();
    refreshShared = bindShared();
  } else if (route === 'minecraft') {
    app.innerHTML = '<main class="loading" id="content"><div><div class="spinner"></div>Loading your Minecraft workspace…</div></main>';
    try {
      await loadDashboard();
      if (version !== routeVersion) return;
      drawDashboard();
    } catch (error) { if (version === routeVersion) showWorkspaceError(error); }
    return;
  } else {
    app.innerHTML = landing(user);
    animateSections();
  }
  bindControls();
  window.scrollTo(0, 0);
}

// [Sync] Display recovery options for a failed workspace request.
function showWorkspaceError(error) {
  if (error.status === 401 || error.code === 'mfa_required') {
    clearSession();
    includeClearedAudit = false;
    serverId = '';
    user = null;
    dashboard = { servers: [], telemetry: [], audit: [] };
    location.hash = 'login';
    toast(error.code === 'mfa_required' ? 'Sign in again to verify your authenticator.' : 'Your session expired. Please log in again.');
  } else {
    const detail = error.status >= 500
      ? `The server returned HTTP ${error.status}. Try again in a moment.`
      : error.message;
    const content = `<section class="empty-state"><h2>Could not load your workspace</h2><p>${safe(detail)}</p><button class="button primary" id="retry">Try again</button></section>`;
    const main = app.querySelector('.workspace-main');
    if (main) {
      main.innerHTML = content;
      bindControls(main);
    } else {
      app.innerHTML = dashboardShell(user, activeTab, content, selectedServer()?.minecraftVersion);
      animateSections();
      bindControls();
    }
  }
}

// [Async] Submit the login or registration form and handle the next sign-in step.
async function submitAuth(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const errorBox = document.querySelector('#form-error');
  errorBox.textContent = '';
  form.querySelectorAll('[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
  if (!form.checkValidity()) {
    form.querySelector(':invalid')?.setAttribute('aria-invalid', 'true');
    form.reportValidity();
    return;
  }
  if (form.dataset.mode === 'signup' && form.elements.password.value !== form.elements.confirmPassword.value) {
    errorBox.textContent = 'The passwords do not match.';
    form.elements.confirmPassword.setAttribute('aria-invalid', 'true');
    form.elements.confirmPassword.focus();
    return;
  }
  button.disabled = true;
  button.textContent = 'Please wait…';
  try {
    const fields = { email: form.elements.email.value, password: form.elements.password.value };
    if (form.elements.name) fields.name = form.elements.name.value;
    const result = await api('/auth/' + form.dataset.mode, { method: 'POST', body: JSON.stringify(fields) });
    form.reset();
    if (result.confirmationRequired) {
      document.querySelector('.auth-form').innerHTML = '<div class="eyebrow">CHECK YOUR EMAIL</div><h2>Confirm your address.</h2><p class="auth-status">If this address can be registered, a confirmation link will arrive in your inbox. Open it to finish setting up your account.</p><a class="button primary full" href="#login">Back to login</a>';
      return;
    }
    finishLogin(result.user);
  } catch (error) {
    errorBox.textContent = error.message;
    button.disabled = false;
    button.textContent = form.dataset.mode === 'signup' ? 'Create account' : 'Log in';
  }
}

// A password or recovery link is only the first step for enrolled accounts.
// [Sync] Store the signed-in account in UI state and choose the next screen.
function finishLogin(account, recovery = false) {
  emailLinkMessage = '';
  if (account.authenticators?.length) {
    pendingLogin = { account, recovery };
    location.hash = 'verify-login';
    return;
  }
  user = account;
  recoveringPassword = recovery;
  location.hash = recovery ? 'reset-password' : 'games';
}

// [Async] End the pending sign-in and return to the login screen.
async function cancelLogin() {
  pendingLogin = null;
  const revocation = api('/auth/logout', { method: 'POST' });
  location.hash = 'login';
  try { await revocation; } catch { toast('Signed out on this page.'); }
}

// [Async] Verify the second factor before entering the workspace.
async function submitLoginCode(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const pending = pendingLogin;
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  try {
    const account = await verifyAuthenticator(form.elements.factor.value, form.elements.code.value);
    if (pending !== pendingLogin) return;
    user = account;
    pendingLogin = null;
    recoveringPassword = pending.recovery;
    location.hash = recoveringPassword ? 'reset-password' : 'games';
  } catch (error) {
    form.querySelector('[data-code-error]').textContent = error.message;
    form.elements.code.select();
    button.disabled = false;
  }
}

// [Async] Save the replacement password through the recovery session.
async function submitNewPassword(event) {
  event.preventDefault();
  const password = document.querySelector('#new-password').value;
  const confirmation = document.querySelector('#confirm-new-password').value;
  const errorBox = document.querySelector('#form-error');
  if (password.length < 12 || password.length > 128) { errorBox.textContent = 'Use between 12 and 128 characters.'; return; }
  if (password !== confirmation) { errorBox.textContent = 'The passwords do not match.'; return; }
  const button = event.currentTarget.querySelector('[type=submit]');
  button.disabled = true;
  try {
    await changePassword(password);
    recoveringPassword = false;
    user = null;
    location.hash = 'login';
    toast('Password updated. Please log in again.');
  } catch (error) { errorBox.textContent = error.message; button.disabled = false; }
}

// [Sync] Open the reset form and register its asynchronous submission handler.
function passwordResetDialog() {
  showModal('<h2>Reset your password.</h2><p>Enter your account email. If it is registered, you will receive a reset link.</p><form id="reset-form"><label for="reset-email">Email address</label><input id="reset-email" type="email" required autocomplete="email"><div id="reset-status" class="form-error" role="status"></div><div class="actions"><button class="button" type="button" data-close>Cancel</button><button class="button primary" type="submit">Send reset link</button></div></form>');
  // [Async] Request a password reset email for the submitted address.
  document.querySelector('#reset-form').onsubmit = async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('[type=submit]');
    button.disabled = true;
    try {
      await sendPasswordReset(document.querySelector('#reset-email').value);
      document.querySelector('#reset-status').textContent = 'If this account exists, a reset link will arrive shortly.';
    } catch (error) { document.querySelector('#reset-status').textContent = error.message; }
    finally { button.disabled = false; }
  };
}

// [Sync] Present the connector settings for private download.
function showAgentConfig(server, key) {
  const config = agentConfig(server, key);
  showModal(`<h2>Save your agent configuration</h2>
    <p>Download <strong>${safe(config.name)}</strong> and place it in <code>${safe(config.folder)}</code> on your Minecraft server. This file contains the private key for ${safe(server.name)}.</p>
    <div class="actions"><button class="button" data-close>Close</button>
    <button class="button primary" id="download-config">Download ${safe(config.name)}</button></div>`);
  modal.querySelector('#download-config').onclick = () => {
    download(config.name, config.text, 'text/plain');
    modal.close();
  };
}

// [Sync] Start pairing a new world without an existing server selection.
function connectServer() {
  openWorldPairing(null);
}

// [Sync] Open the pairing form and register the callback that reloads the linked world.
function openWorldPairing(server) {
  // [Async callback] Load the linked world when the pairing callback receives its server ID.
  pairWorld({server, showModal, manual:server ? null : manualServer, connected:async id => {
    serverId = id;
    activeTab = 'Overview';
    await loadDashboard();
    drawDashboard();
    toast('World connected.');
  }});
}

// [Sync] Display the manual registration form and bind its submit handler.
function manualServer() {
  showModal(`<h2>Connect a Minecraft server</h2>
    <p>Choose the software and Minecraft version already running on your server.</p>
    <form id="new-server-form">
      <label for="connection-name">Server name</label>
      <input id="connection-name" name="name" maxlength="60" minlength="2" required placeholder="Our survival world">
      ${loaderField()}${versionField()}<div class="form-error" id="connection-error" role="alert"></div>
      <div class="actions"><button type="button" class="button" data-close>Cancel</button>
      <button class="button primary" type="submit">Create connection</button></div>
    </form>`);
  // [Async] Register a server and load its connector settings.
  document.querySelector('#new-server-form').onsubmit = async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const fields = new FormData(event.target);
      const result = await api('/servers', { method: 'POST', body: JSON.stringify({
        name: fields.get('name'), minecraftVersion: fields.get('minecraftVersion'), loader: fields.get('loader'),
      }) });
      serverId = result.server.id;
      showAgentConfig(result.server, result.agentKey);
      await loadDashboard();
      activeTab = 'Agent setup';
      drawDashboard();
    } catch (error) {
      const errorBox = document.querySelector('#connection-error');
      if (errorBox) errorBox.textContent = error.message;
      button.disabled = false;
    }
  };
}

// [Sync] Build a filename for a server export.
function exportName(kind, id, extension) {
  const time = new Date().toISOString().replace(/:/g, '-');
  return `minecraft-${kind}-${id}-${time}.${extension}`;
}

// [Sync] Download the available telemetry in the selected format.
function exportTelemetry(format) {
  if (!dashboard.telemetry.length) return toast('No recorded telemetry is available to export.');
  // Use the server that supplied the displayed rows, even during a server switch.
  const rows = dashboard.telemetry.map(row => ({ ...row, serverId: loadedServerId }));
  const name = exportName('telemetry', loadedServerId, format);
  if (format === 'json') return download(name, JSON.stringify(rows, null, 2));

  const columns = ['serverId', 'timestamp', 'cpu', 'memory', 'tps', 'mspt', 'entities', 'players'];
  // [Sync] Quote a CSV value and escape embedded quotation marks.
  const cell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  const csv = [columns.join(','), ...rows.map(row => columns.map(key => cell(row[key])).join(','))].join('\r\n');
  download(name, csv, 'text/csv;charset=utf-8');
}

// Capture the last visible action before asking for confirmation.
// [Sync] Ask for confirmation before changing the visible audit history.
function confirmClearAudit() {
  const latest = dashboard.audit.find(row => row.id && !row.cleared);
  if (!latest) return;
  const owner = user;
  showModal(`<h2>Clear account history?</h2>
    <p>This hides the actions currently in your log. You can review retained actions with “Show cleared entries”. New actions will still appear.</p>
    <p role="alert"></p><div class="actions"><button class="button" data-close autofocus>Cancel</button>
    <button class="button primary" id="confirm-clear-audit">Clear history</button></div>`);
  const confirm = modal.querySelector('#confirm-clear-audit');
  // [Async] Clear the visible audit list after the owner confirms.
  confirm.onclick = async () => {
    confirm.disabled = true;
    try {
      await api('/audit/clear', { method: 'POST', body: JSON.stringify({ throughId: latest.id }) });
      if (user !== owner) return;
      ++dashboardRequest;
      for (const row of dashboard.audit) {
        if (row.id && BigInt(row.id) <= BigInt(latest.id)) row.cleared = true;
      }
      includeClearedAudit = false;
      if (confirm.isConnected && modal.open) modal.close();
      if (location.hash === '#minecraft') {
        drawDashboard();
        app.querySelector('#toggle-audit')?.focus();
      }
      toast('Account history cleared.');
    } catch (error) {
      if (confirm.isConnected && modal.open) {
        modal.querySelector('[role="alert"]').textContent = error.message;
        confirm.disabled = false;
      }
    }
  };
}

// [Sync] Attach event handlers to the newly rendered controls in this part of the page.
function bindControls(scope = document) {
  const notices=scope.querySelector('#slowdown-notices');
  if(notices){
    const k='igso-notices-'+selectedServer()?.id;
    try{notices.checked=localStorage.getItem(k)==='yes';}catch{notices.disabled=true;}
    notices.onchange=()=>{try{localStorage.setItem(k,notices.checked?'yes':'no');}catch{toast('This browser could not save the preference.');}};
  }
  const controls=scope.querySelector("#owner-controls");
  if(controls&&selectedServer()){
    if(dashboard.controlVersion===1) mount(controls,selectedServer().id);
    else controls.innerHTML='<p class="notice">The live service is running its previous version. Distance controls and slowdown alerts will appear after the service update.</p>';
  }
  scope.querySelectorAll('[data-open]').forEach(button => button.onclick = event => { event.preventDefault(); openApp(button.dataset.open); });
  scope.querySelector('[data-game="minecraft"]')?.addEventListener('click', () => { activeTab = 'Overview'; location.hash = 'minecraft'; });
  scope.querySelector('#auth-form')?.addEventListener('submit', submitAuth);
  scope.querySelector('#account-security')?.addEventListener('click', () => {
    showAccountSecurity(user, { showModal, toast, onUpdate: account => { user = account; } });
  });
  // [Async] Resend the account confirmation email.
  scope.querySelector('#resend-confirmation')?.addEventListener('click', async event => {
    const email = document.querySelector('#email');
    if (!email.reportValidity()) return;
    const button = event.currentTarget;
    button.disabled = true;
    try { await resendConfirmation(email.value); toast('If confirmation is needed, a new link will arrive. Open the latest email.'); }
    catch (error) { toast(error.message); }
    finally { button.disabled = false; }
  });
  scope.querySelector('#forgot-password')?.addEventListener('click', passwordResetDialog);
  scope.querySelector('#password')?.addEventListener('input', event => {
    const guide = document.querySelector('#password-guide');
    if (!guide) return;
    const length = event.target.value.length;
    guide.textContent = length >= 12 ? 'Length requirement met. Use a unique password for this account.' : 'Use at least 12 characters. A unique passphrase is easier to remember.';
    guide.classList.toggle('good', length >= 12);
  });
  scope.querySelector('#show-password')?.addEventListener('click', event => {
    const input = document.querySelector('#password');
    input.type = input.type === 'password' ? 'text' : 'password';
    event.currentTarget.textContent = input.type === 'password' ? 'Show' : 'Hide';
  });
  // [Async] Sign out and reset the workspace.
  scope.querySelector('#logout')?.addEventListener('click', async () => {
    try { await api('/auth/logout', { method: 'POST' }); }
    catch { toast('Signed out on this page. The service could not confirm session revocation.'); }
    finally {
      user = null; includeClearedAudit = false; dashboard = { servers: [], telemetry: [], audit: [] }; serverId = '';
      if (modal.open) modal.close();
      location.hash = 'login';
    }
  });
  // [Sync] Switch to the chosen tab and render its content on click.
  scope.querySelectorAll('[data-tab]').forEach(button => button.onclick = () => { activeTab = button.dataset.tab; drawDashboard(); });
  // [Async] Load the selected server before drawing its dashboard.
  scope.querySelector('#server-select')?.addEventListener('change', async event => {
    serverId = event.target.value;
    try { await loadDashboard(); drawDashboard(); } catch (error) { showWorkspaceError(error); }
  });
  scope.querySelector('#manage-invites')?.addEventListener('click', () => manageInvites(selectedServer(), showModal, toast));
  scope.querySelector('#connect-server')?.addEventListener('click', connectServer);
  scope.querySelector('#first-server')?.addEventListener('click', connectServer);
  // [Async] Retry loading the workspace after a failed request.
  scope.querySelector('#retry')?.addEventListener('click', async () => {
    const version = routeVersion;
    try {
      await loadDashboard();
      if (version === routeVersion) drawDashboard();
    } catch (error) { if (version === routeVersion) showWorkspaceError(error); }
  });
  scope.querySelectorAll('[data-metric]').forEach(button => button.onclick = () => { chartMetric = button.dataset.metric; drawDashboard(); });
  scope.querySelectorAll('[data-export]').forEach(button => button.onclick = () => exportTelemetry(button.dataset.export));
  scope.querySelector('#clear-audit')?.addEventListener('click', confirmClearAudit);
  scope.querySelector('#toggle-audit')?.addEventListener('click', () => {
    includeClearedAudit = !includeClearedAudit;
    drawDashboard();
    app.querySelector('#toggle-audit')?.focus();
  });
  // [Async] Save the manual override and refresh the server state.
  scope.querySelector('#override')?.addEventListener('click', async () => {
    try {
      await api('/servers/' + serverId, { method: 'PATCH', body: JSON.stringify({ manualOverride: !selectedServer().manualOverride }) });
      await loadDashboard(); drawDashboard(); toast('Manual override policy saved.');
    } catch (error) { toast(error.message); }
  });
  scope.querySelector('#pair-existing')?.addEventListener('click', () => openWorldPairing(selectedServer()));
  scope.querySelector('#rotate-key')?.addEventListener('click', () => {
    showModal('<h2>Replace the agent key?</h2><p>The current key will stop working immediately. Download the new configuration and replace it on your server to reconnect.</p><div class="actions"><button class="button" data-close>Cancel</button><button class="button danger" id="confirm-rotation">Replace key</button></div>');
    // [Async] Rotate the connector credential and show the replacement configuration.
    document.querySelector('#confirm-rotation').onclick = async event => {
      event.currentTarget.disabled = true;
      try {
        const result = await api('/servers/' + serverId + '/key', { method: 'POST' });
        showAgentConfig(result.server, result.agentKey);
        await loadDashboard(); drawDashboard();
      } catch (error) { toast(error.message); modal.close(); }
    };
  });
  // [Async] Request the selected server’s training export.
  scope.querySelector('#export-training')?.addEventListener('click',async()=>{
    try {
      const data = await api('/servers/' + serverId + '/training');
      download(exportName('training', data.serverId, 'json'), JSON.stringify(data, null, 2));
    } catch (error) { toast(error.message); }
  });
  scope.querySelector('#label-incident')?.addEventListener('click',()=>{
    showModal('<h2>Label a confirmed server incident</h2><p>Record the observed failure time. Do not label client crashes as server crashes.</p><form id="incident-form"><label for="incident-kind">Incident</label><select id="incident-kind"><option value="severe_lag">Severe server lag</option><option value="crash">Server crash</option></select><label for="incident-time">Observed time (your local time)</label><input id="incident-time" type="datetime-local" required><div class="actions"><button class="button" type="button" data-close>Cancel</button><button class="button primary" type="submit">Save incident label</button></div></form>');
    // [Async] Save the reported incident time and category.
    document.querySelector('#incident-form').onsubmit=async event=>{
      event.preventDefault();event.currentTarget.querySelector('[type=submit]').disabled=true;
      try{await api('/servers/'+serverId+'/incidents',{method:'POST',body:JSON.stringify({kind:document.querySelector('#incident-kind').value,occurredAt:new Date(document.querySelector('#incident-time').value).toISOString()})});modal.close();toast('Incident label saved.');}
      catch(error){toast(error.message);event.currentTarget.querySelector('[type=submit]').disabled=false;}
    };
  });
  scope.querySelector('#delete-server')?.addEventListener('click', () => {
    const server=selectedServer();
    showModal(`<h2>Delete ${safe(server.name)}?</h2><p>Permanently removes its saved telemetry, player access and agent key. Your Minecraft world remains on your server.</p><form id="delete-form"><label for="delete-name">Type the exact server name</label><input id="delete-name" autocomplete="off" required><div class="actions"><button class="button" type="button" data-close>Cancel</button><button class="button danger" type="submit">Permanently delete connection</button></div></form>`);
    // [Async] Remove the confirmed server link and reload the remaining servers.
    document.querySelector('#delete-form').onsubmit=async event=>{
      event.preventDefault();const name=document.querySelector('#delete-name').value;
      if(name!==server.name)return toast('The server name does not match.');
      event.currentTarget.querySelector('[type=submit]').disabled=true;
      try{await api('/servers/'+server.id,{method:'DELETE',body:JSON.stringify({confirmName:name})});modal.close();serverId='';await loadDashboard();activeTab='Overview';drawDashboard();toast('Server connection deleted.');}
      catch(error){toast(error.message);modal.close();}
    };
  });
  // [Async] Save the policy fields and reload the server settings.
  scope.querySelector('#policy-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      await api('/servers/' + serverId, { method: 'PATCH', body: JSON.stringify({ name: fields.get('name'), threshold: Number(fields.get('threshold')), riskEmail:fields.has('riskEmail'), minecraftVersion: fields.get('minecraftVersion'), loader: fields.get('loader') }) });
      await loadDashboard(); drawDashboard(); toast('Server policy saved.');
    } catch (error) { toast(error.message); }
  });
}

// Refresh only the live workspace. Do not erase forms or let an API failure leave stale live readings.
// [Async] Refresh the visible workspace without overlapping an earlier request.
setInterval(async () => {
  if (['Predictions','Live players'].includes(activeTab) && location.hash==='#minecraft') return;
  if (refreshShared && !document.hidden) return refreshShared();
  if (location.hash !== '#minecraft' || !user || document.hidden || requestInProgress || modal.open || ['Settings', 'Agent setup','Remediation'].includes(activeTab)) return;
  if (document.activeElement?.closest('.workspace-main button:focus-visible, input, select, textarea')) return;
  requestInProgress = true;
  const tab = activeTab;
  // [Sync] Check that a refresh still belongs to the visible tab.
  const stillViewing = () => location.hash === '#minecraft' && activeTab === tab && !modal.open;
  try { await loadDashboard(); if (stillViewing()) drawDashboard(); }
  catch (error) { if (stillViewing()) showWorkspaceError(error); }
  finally { requestInProgress = false; }
}, 5000);

app.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-xaero-waypoint]');
  if (!button) return;
  const picker=document.createElement('input');
  picker.type='file'; picker.accept='.txt';
  toast('Choose a waypoints.txt from this Xaero installation to match its format.');
  exportWaypoint(JSON.parse(button.dataset.xaeroWaypoint),picker,download,toast);
});
// Store the last markup outside the DOM so coordinates are never duplicated in HTML attributes.
const renderedPanels = new WeakMap();
// Count prediction polls to avoid fetching crash history every second.
let monitorTick = 0;
// Allow at most one live request at a time on slow connections.
let monitorBusy = false;

// Preserve expanded reports and terrain canvases when the returned content is unchanged.
// [Sync] Replace the panel only when its rendered content changes.
function updatePanel(panel, html) {
  // A tab switch can remove the panel before its response arrives.
  if (!panel || renderedPanels.get(panel) === html) return;
  // Insert markup produced by the dashboard's display functions.
  const tiles=new Map(Array.from(panel.querySelectorAll('canvas[data-xaero-pixels]'), tile=>[tile.dataset.xaeroPixels,tile]));
  panel.innerHTML = html;
  // Movement updates the marker even while the underlying Xaero tile stays the same.
  for (const tile of panel.querySelectorAll('canvas[data-xaero-pixels]')) {
    const previous=tiles.get(tile.dataset.xaeroPixels);
    if (previous) {
      tile.replaceWith(previous);
      tiles.delete(tile.dataset.xaeroPixels);
    }
  }
  // Cache this version for the next comparison.
  renderedPanels.set(panel, html);
  // Paint any new terrain canvases after adding them to the page.
  drawTerrain(panel);
}

// Fetch only the selected owner's active live view.
// [Async] Refresh live predictions or maps without applying a late response to another view.
async function refreshMonitor() {
  // Record who requested this update and which server it belongs to.
  const owner = user, id = serverId;
  // Map cards and predictions are the two views that need one-second updates.
  const predicting = activeTab === 'Predictions';
  // Stop if the user is signed out, navigating or outside the live views.
  if (!owner || !id || location.hash !== '#minecraft' || (!predicting && activeTab !== 'Live players')) return;
  // Hold the exact element to detect a view that was replaced during the request.
  const panel = document.querySelector(predicting ? '#live-risk' : '#live-player-map');
  // Ignore a view that has not finished rendering for this server.
  if (!panel || loadedServerId !== id) return;
  if(predicting && dashboard.prediction){ // # Check the cached data before waiting for the network.
    const checked=currentForecast(dashboard.prediction,selectedServer()?.intervalSeconds); // # Use the world's sampling period.
    if(checked!==dashboard.prediction){ // # Redraw only when a score has just expired.
      dashboard.prediction=checked; // # Prevent navigation from restoring a stale value.
      updatePanel(panel,forecastPanel(checked,selectedServer())); // # Show the waiting card until fresh data arrives.
    } // # End the expiry update.
  } // # Finish checking the predictions tab.
  // Expire private cards even if a previous fetch is taking too long.
  // Use the last accepted sample time to decide whether coordinates are current.
  if (!predicting && dashboard.playerMap && !hasCurrentMap(dashboard.observedAt)) {
    // Prevent a tab change from restoring an expired snapshot.
    dashboard.playerMap = null;
    // Replace coordinates with a waiting message.
    updatePanel(panel, playersPanel(null, selectedServer(), null));
  }
  // Wait for the active request, a visible page and a closed dialog.
  if (monitorBusy || document.hidden || modal.open) return;
  // Include crash history every fifth prediction poll.
  const reports = predicting && monitorTick++ % 5 === 0;
  // Discard results after navigation, account changes or a new server selection.
  // [Sync] Check that the original panel, server and user are still active.
  const current = () => owner === user && id === serverId && location.hash === '#minecraft' && panel.isConnected;
  // Lock the poll until its request finishes.
  monitorBusy = true;
  try {
    // The API verifies ownership on this route before reading the private map.
    const live = await api('/servers/' + encodeURIComponent(id) + '/monitor' + (reports ? '?reports=1' : ''));
    // Never place a previous world's response into a new view.
    if (!current()) return;
    dashboard.prediction=currentForecast(live.prediction,selectedServer()?.intervalSeconds); // # Reject responses delayed in transit.
    if(dashboard.prediction?.slowdown?.state==='ready') notifyEpisode(id,live.warning); // # Avoid notifying the owner about a stale forecast.
    // Predictions display the score computed at ingestion time.
    if (predicting) {
      // Replace the forecast card only when the reading changes.
      updatePanel(panel, forecastPanel(dashboard.prediction, selectedServer())); // # Render only the checked response.
      // Preserve the previous history between report requests.
      if (reports) updatePanel(document.querySelector('#crash-reports'), crashPanel(live));
    } else {
      // Capture the source time for later freshness checks.
      dashboard.observedAt = live.observedAt;
      // Drop delayed or undated responses before drawing any positions.
      dashboard.playerMap = hasCurrentMap(live.observedAt) ? live.playerMap : null;
      // Show only the current owner's map and online count.
      updatePanel(panel, playersPanel(dashboard.playerMap, selectedServer(), live.playerCount));
    }
  } catch (error) {
    // An error from a replaced view should not affect the new one.
    if (!current()) return;
    // Clear cached positions immediately when the request fails.
    dashboard.playerMap = null;
    dashboard.prediction={state:'offline'}; // # Clear cached scores on failure as well as map positions.
    // Return to the access screen when sign-in or verification is required.
    if (error.status === 401 || error.code === 'mfa_required') return showWorkspaceError(error);
    // Remove stale content while the next poll retries.
    updatePanel(panel, 'Live updates temporarily unavailable. Reconnecting…');
  } finally {
    // Release the lock even after an error or navigation.
    monitorBusy = false;
  }
}
// Match the connector's default sampling interval.
// [Sync] Update reading age and start an asynchronous live-panel refresh.
setInterval(() => {
  if (!document.hidden) updateOverviewAge(app);
  refreshMonitor();
}, 1000);
window.addEventListener('igso-signed-out',()=>{user=null;serverId='';loadedServerId='';dashboard={servers:[],telemetry:[],audit:[]};modal.close();location.hash='login';renderRoute();});
window.addEventListener('hashchange', renderRoute);
document.addEventListener('visibilitychange', () => {
  document.body.classList.toggle('motion-paused', document.hidden);
  if (document.hidden) {
    const input = document.querySelector('#password');
    if (input) input.type = 'password';
    const control = document.querySelector('#show-password');
    if (control) control.textContent = 'Show';
  }
});
modal.addEventListener('close', () => document.querySelector('#modal-content').replaceChildren());
// [Async] Restore the account or handle an email link before routing the first page.
async function start() {
  const emailAction = await readEmailAction();
  if (emailAction?.user) {
    finishLogin(emailAction.user, emailAction.recovery);
  } else {
    try { user = (await api('/auth/me')).user; }
    catch {
      user=null;
      if (hasSavedSession() && ['#games','#minecraft','#shared','#login'].includes(location.hash)) {
        app.innerHTML='<section class="empty-state"><h2>Reconnecting to your account</h2><p>Your sign-in is saved on this browser.</p><button class="button primary" id="resume-session">Try again</button></section>';
        document.querySelector('#resume-session').onclick=start;
        return;
      }
    }
  }
  if (user && !emailAction && location.hash==='#login') location.hash='games';
  emailLinkMessage = emailAction?.linkError || '';
  await renderRoute();
}
start();
// ★ Core | Route screens, load dashboard data and bind clicks after each render.
