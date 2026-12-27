// Import hasHeartbeat, hasCurrentMap from BD heartbeat.js.
import { hasHeartbeat, hasCurrentMap } from './supabase/functions/igso-api/BD heartbeat.js';
import {mount} from './FD controls.js?v=gp2-review2'; // # Load the owner controls with the receipt display.
import {currentForecast} from './FD live-checks.js'; // # Use the sample clock even during a slow network request.
// Import crashPanel,playersPanel,exportWaypoint,drawTerrain from FD live-monitor.js.
import {crashPanel,playersPanel,exportWaypoint,drawTerrain} from './FD live-monitor.js?v=connector-243';
import { pairWorld } from './FD pairing.js?v=connector-243';  // Import pairWorld from FD pairing.js.
// Import manageInvites, bindShared, sharedPage from FD sharing.js.
import { manageInvites, bindShared, sharedPage } from './FD sharing.js?v=gp2-export1';
import { agentConfig, loaderField } from './FD monitoring.js?v=connector-243';  // Import agentConfig, loaderField from FD monitoring.js.
import { showAccountSecurity } from './FD account-security.js?v=accounts-live-22';  // Import showAccountSecurity from FD account-security.js.
// Import api, openApp, escapeHtml as safe, download from FD api.js.
import { api, openApp, escapeHtml as safe, download } from './FD api.js?v=accounts-live-22';
// Import hasSavedSession, readEmailAction, sendPasswordReset, changePassword, resendConfirmation, verifyAuthenticator, clearSession from FD session.js.
import { hasSavedSession, readEmailAction, sendPasswordReset, changePassword, resendConfirmation, verifyAuthenticator, clearSession } from './FD session.js?v=accounts-live-22';
// Import landing, authPage, gameSelection, verificationPage, passwordChangePage from FD pages.js.
import { landing, authPage, gameSelection, verificationPage, passwordChangePage } from './FD pages.js?v=connector-22';
// Import forecastPanel, versionField, dashboardShell, updateOverviewAge, overview, history, predictions, remediation, agentSetup, settingsPage, livePlayers from FD dashboard.js.
import { forecastPanel, versionField, dashboardShell, updateOverviewAge, overview, history, predictions, remediation, agentSetup, settingsPage, livePlayers } from './FD dashboard.js?v=gp2-export1';

// Only navigation and current UI state live here. Server records come from the API.
let user = null;  // Set user to null.
let pendingLogin = null;  // Set pendingLogin to null.
let recoveringPassword = false;  // Set recoveringPassword to false.
let emailLinkMessage = '';  // Set emailLinkMessage to “”.
let dashboard = { servers: [], telemetry: [], audit: [] };  // Set dashboard to an object with servers, telemetry, audit.
let serverId = '';  // Set serverId to “”.
let loadedServerId = '';  // Set loadedServerId to “”.
let activeTab = 'Overview';  // Set activeTab to “Overview”.
let includeClearedAudit = false;  // Set includeClearedAudit to false.
let dashboardRequest = 0;  // Set dashboardRequest to 0.
let chartMetric = 'cpu';  // Set chartMetric to “cpu”.
let requestInProgress = false;  // Set requestInProgress to false.
let routeVersion = 0;  // Set routeVersion to 0.
let sectionObserver = null;  // Set sectionObserver to null.
let refreshShared = null;  // Set refreshShared to null.
// Set app to document.querySelector(“#app”). Find the first DOM element matching on document using “#app”.
const app = document.querySelector('#app');
// Set modal to document.querySelector(“#modal”). Find the first DOM element matching on document using “#modal”.
const modal = document.querySelector('#modal');
// [Sync] Find the selected server in the latest dashboard response.
const selectedServer = () => dashboard.servers.find(server => server.id === serverId);

// [Sync] Show a status message and reset the timer that hides it.
function toast(message) {
  const element = document.querySelector('#toast');  // Finds the #toast element defined in index.html.
  element.textContent = message;  // Inserts the message as plain text so HTML in the message cannot become markup.
  element.classList.add('show');  // Applies the show class to make the notification visible.
  clearTimeout(toast.timer);  // Cancels the older timeout so it cannot hide a newer message.
  // Stores a timer that removes show after 4,000 milliseconds. The callback runs later.
  toast.timer = setTimeout(() => element.classList.remove('show'), 4000);
}  // Ends toast(). The timer can still run after the function returns.

// [Sync] Fill the shared dialog and bind its close action.
function showModal(html) {
  document.querySelector('#modal-content').innerHTML = html;  // Set document.querySelector(…).innerHTML to html.
  modal.showModal();  // Open the dialog modally on modal.
  // If the optional target exists, continue. Register an event listener on modal.querySelector(…) using “click”, a callback.
  modal.querySelector('[data-close]')?.addEventListener('click', () => modal.close());
}  // End this block in showModal().

// [Sync] Observe sections and animate them as they enter the viewport.
function animateSections() {
  // Run this branch if the negation of “IntersectionObserver” is a property of window. Exit this function immediately without a result.
  if (!('IntersectionObserver' in window)) return;
  document.body.classList.add('js-motion');  // Call document.body.classList.add with “js-motion”.
  sectionObserver?.disconnect();  // If the optional target exists, continue. Call sectionObserver.disconnect without arguments.
  // Set sectionObserver to a new IntersectionObserver instance initialized with a callback receiving entries, an object with threshold.
  sectionObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {  // Visit every entry on entries using a callback receiving entry.
      // Call entry.target.classList.toggle with “offscreen-motion”, the negation of entry.isIntersecting.
      entry.target.classList.toggle('offscreen-motion', !entry.isIntersecting);
      // Run this branch if entry.isIntersecting and entry.target.classList.contains(“reveal”).
      if (entry.isIntersecting && entry.target.classList.contains('reveal')) {
        entry.target.classList.add('visible');  // Call entry.target.classList.add with “visible”.
        // Keep observing decorative motion so it pauses outside the viewport.
      }  // End this block in animateSections().
    });  // End the callback in animateSections().
  }, { threshold: 0.08 });  // Set the threshold field to 0.08.
  // Visit every entry on document.querySelectorAll(…) using a callback receiving element.
  document.querySelectorAll('.reveal, .world, .mc-panorama').forEach(element => sectionObserver.observe(element));
}  // End this block in animateSections().

// [Async] Fetch the selected server and discard replies from older requests or sessions.
async function loadDashboard() {
  const query = serverId ? '?server=' + encodeURIComponent(serverId) : '';  // Adds a URL-encoded server ID to the query when one is selected.
  const owner = user;  // Remembers which user requested the data.
  const requestedServer = serverId;  // Saves the current choice before waiting for the network.
  const request = ++dashboardRequest;  // Increments the request counter so two requests for the same server can be distinguished.
  const data = await api('/dashboard' + query);  // Waits for FD api.js to retrieve /dashboard from the backend.
  // Discards a response if the user, selection or latest request has changed.
  if (owner !== user || requestedServer !== serverId || request !== dashboardRequest) return;
  for (const server of data.servers) {  // Processes each server returned in this account’s list.
    // Set previous to dashboard.servers.find(a callback receiving entry). Take the first matching entry on dashboard.servers using a callback receiving entry.
    const previous = dashboard.servers.find(entry => entry.id === server.id);
    // A rising capture time proves uploads are still arriving while a queue drains.
    // Run this branch if previous.lastSeen and Date.parse(server.lastSeen) is above Date.parse(previous.lastSeen).
    if (previous?.lastSeen && Date.parse(server.lastSeen) > Date.parse(previous.lastSeen)) {
      server.lastProgressAt = Date.now();  // Set server.lastProgressAt to Date.now().
    } else {  // Handle the alternative when the preceding condition is false.
      server.lastProgressAt = previous?.lastProgressAt;  // Set server.lastProgressAt to previous.lastProgressAt.
    }  // End this block in loadDashboard().
    // Run this branch if the negation of server.online and server.lastSeen. Set server.online to hasHeartbeat(server.lastSeen, server.intervalSeconds or 1).
    if (!server.online && server.lastSeen) server.online = hasHeartbeat(server.lastSeen, server.intervalSeconds || 1);
  }  // End this block in loadDashboard().
  dashboard = data;  // Set dashboard to data.
  // Run this branch if the negation of dashboard.servers.some(a callback receiving server). Set serverId to dashboard.servers[0].id or “”.
  if (!dashboard.servers.some(server => server.id === serverId)) serverId = dashboard.servers[0]?.id || '';
  loadedServerId = serverId;  // Set loadedServerId to serverId.
  notifyEpisode(serverId,data.warning);  // Call notifyEpisode with serverId, data.warning.
}  // End this block in loadDashboard().

// [Sync] Notify the owner about a new warning when browser alerts are enabled.
function notifyEpisode(id,warning){
  if(!id||!warning||!Number.isSafeInteger(warning.id)||document.hidden)return;  // Skip notifications without an active server and a valid warning.
  try{  // Attempt to read this browser’s notification preferences.
    const k='igso-notices-'+id;  // Build a separate storage key for the selected server.
    // Require opt-in and a warning newer than the last one displayed.
    if(localStorage.getItem(k)==='yes' && Number(localStorage.getItem(k+'-seen')||0)<warning.id){
      // Record the warning ID and show the owner a notification.
      localStorage.setItem(k+'-seen',String(warning.id));toast('New five-minute slowdown warning. Open Remediation to review it.');
    }  // End the new-warning branch.
  }catch{ /* Alert history is available when browser storage is disabled. */ }  // Keep the dashboard usable when local storage is unavailable.
}  // End this block in notifyEpisode().

// [Sync] Render the active tab and reconnect its controls after replacing the markup.
function drawDashboard() {
  const server = selectedServer();  // Look up the currently selected server in dashboard state.
  const renderTab = {  // Associate each tab name with the function that builds its contents.
    'Live players': () => livePlayers(dashboard, server),  // Show the private player view for the selected server.
    'Overview': () => overview(dashboard, server),  // Render the current server metrics and forecast.
    'Telemetry history': () => history(dashboard, server, chartMetric),  // Use the selected metric when drawing historical data.
    'Predictions': () => predictions(dashboard, server),  // Load the forecasting panel for the current world.
    // Include the selected audit visibility when rendering owner controls.
    'Remediation': () => remediation(dashboard, server, includeClearedAudit),
    'Agent setup': () => agentSetup(dashboard, server),  // Show the configuration steps for the selected server.
    'Settings': () => settingsPage(dashboard, server),  // Build the policy form from stored settings.
  };  // Finish the tab-to-renderer lookup.
  const version = server?.minecraftVersion || '';  // Set version to server.minecraftVersion or “”.
  document.body.dataset.minecraftVersion = version;  // Set document.body.dataset.minecraftVersion to version.
  // Set label to app.querySelector(“#banner-version”). Find the first DOM element matching on app using “#banner-version”.
  const label = app.querySelector('#banner-version');
  // Run this branch if label. Set label.textContent to list.filter(…).join(“”).
  if (label) label.textContent = [server?.loader, version].filter(Boolean).join(' ');
  const content = renderTab[activeTab]();  // Calls the renderer stored under the active tab name and saves its HTML.
  const main = app.querySelector('.workspace-main');  // Looks for the existing workspace panel to avoid rebuilding navigation.
  if (!main) {  // Handles first render when no workspace panel exists.
    // Inserts the full shell with the active content, owner identity and version label.
    app.innerHTML = dashboardShell(user, activeTab, content, [server?.loader, version].filter(Boolean).join(' '));
    drawTerrain(app);  // Call drawTerrain with app.
    updateOverviewAge(app);  // Call updateOverviewAge with app.
    animateSections();  // Call animateSections without arguments.
    bindControls();  // Call bindControls without arguments.
    return;  // Exit drawDashboard() without returning a value.
  }  // End this block in drawDashboard().

  // Keep the scenery and navigation in place when fresh readings arrive.
  const switched = main.dataset.view !== activeTab;  // Set switched to main.dataset.view differs in type or value from activeTab.
  main.dataset.view = activeTab;  // Set main.dataset.view to activeTab.
  main.innerHTML = content;  // Replace only the view content so the sidebar stays mounted.
  updateOverviewAge(main);  // Refresh sample age and hide expired data in the new panel.
  drawTerrain(main);  // Draw terrain after its canvas elements exist.
  if (switched) {  // Run this branch if switched.
    // Iterate over app.querySelectorAll(“.workspace-sidebar [data-tab]”), binding each element to button. Declare button for later assignment.
    for (const button of app.querySelectorAll('.workspace-sidebar [data-tab]')) {
      const current = button.dataset.tab === activeTab;  // Set current to button.dataset.tab equals (same type and value) activeTab.
      button.classList.toggle('active', current);  // Call button.classList.toggle with “active”, current.
      if (current) button.setAttribute('aria-current', 'page');  // Run this branch if current. Call button.setAttribute with “aria-current”, “page”.
      else button.removeAttribute('aria-current');  // Call button.removeAttribute with “aria-current”.
    }  // End this block in drawDashboard().
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {  // Run this branch if the negation of matchMedia(…).matches.
      // Call main.animate with a list containing an object with opacity, transform, an object with duration.
      main.animate([{ opacity: .7, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 160 });
    }  // End this block in drawDashboard().
  }  // End this block in drawDashboard().
  bindControls(main);  // Bind click and form handlers to the newly inserted controls.
}  // End the dashboard render.

// [Async] Resolve the URL fragment and load the screen allowed by the current session.
async function renderRoute() {
  const route = location.hash.slice(1) || 'home';  // Set route to location.hash.slice(1) or “home”.
  // Call document.body.classList.toggle with “minecraft-theme”, route equals (same type and value) “minecraft”.
  document.body.classList.toggle('minecraft-theme', route === 'minecraft');
  const version = ++routeVersion;  // Set version to update expression.
  refreshShared = null;  // Set refreshShared to null.
  if (pendingLogin && route !== 'verify-login') {  // Run this branch if pendingLogin and route differs in type or value from “verify-login”.
    location.hash = 'verify-login';  // Set location.hash to “verify-login”.
    return;  // Exit renderRoute() without returning a value.
  }  // End this block in renderRoute().
  if (route === 'verify-login') {  // Run this branch if route equals (same type and value) “verify-login”.
    // Run this branch if the negation of pendingLogin. Set location.hash to “login”. Exit this function immediately without a result.
    if (!pendingLogin) { location.hash = 'login'; return; }
    // Set app.innerHTML to verificationPage(pendingLogin.account.authenticators).
    app.innerHTML = verificationPage(pendingLogin.account.authenticators);
    document.querySelector('#verify-login').onsubmit = submitLoginCode;  // Set document.querySelector(…).onsubmit to submitLoginCode.
    document.querySelector('#cancel-login').onclick = cancelLogin;  // Set document.querySelector(…).onclick to cancelLogin.
    return;  // Exit renderRoute() without returning a value.
  }  // End this block in renderRoute().
  // Run this branch if recoveringPassword and route differs in type or value from “reset-password”.
  if (recoveringPassword && route !== 'reset-password') { location.hash = 'reset-password'; return; }
  if (route === 'content') {  // Run this branch if route equals (same type and value) “content”.
    // Set content to document.getElementById(“content”). Look up the DOM element by ID on document using “content”.
    const content = document.getElementById('content');
    // Run this branch if content. Set content.tabIndex to the negative of 1. Call content.focus without arguments. Call content.scrollIntoView without arguments.
    if (content) { content.tabIndex = -1; content.focus(); content.scrollIntoView(); }
    return;  // Exit renderRoute() without returning a value.
  }  // End this block in renderRoute().
  // Section links scroll within the public presentation instead of rebuilding it.
  // Run this branch if list.includes(route) and route differs in type or value from “games”.
  if (['capabilities', 'how-it-works', 'development', 'project', 'games'].includes(route) && route !== 'games') {
    // Run this branch if the negation of document.querySelector(“.hero”). Set app.innerHTML to landing(user).
    if (!document.querySelector('.hero')) app.innerHTML = landing(user);
    bindControls();  // Call bindControls without arguments.
    animateSections();  // Call animateSections without arguments.
    // If the optional target exists, continue. Call document.getElementById(…).scrollIntoView without arguments.
    document.getElementById(route)?.scrollIntoView();
    return;  // Exit renderRoute() without returning a value.
  }  // End this block in renderRoute().
  if (['games', 'minecraft', 'shared'].includes(route) && !user) {  // Run this branch if list.includes(route) and the negation of user.
    location.hash = 'login';  // Set location.hash to “login”.
    return;  // Exit renderRoute() without returning a value.
  }  // End this block in renderRoute().
  if (route === 'reset-password') {  // Run this branch if route equals (same type and value) “reset-password”.
    // Run this branch if the negation of recoveringPassword or the negation of user. Set location.hash to “login”. Exit this function immediately without a result.
    if (!recoveringPassword || !user) { location.hash = 'login'; return; }
    app.innerHTML = passwordChangePage();  // Set app.innerHTML to passwordChangePage().
    document.querySelector('#new-password-form').onsubmit = submitNewPassword;  // Set document.querySelector(…).onsubmit to submitNewPassword.
    window.scrollTo(0, 0);  // Call window.scrollTo with 0.
    return;  // Exit renderRoute() without returning a value.
  }  // End this block in renderRoute().
  // Run this branch if route equals (same type and value) “login” or route equals (same type and value) “signup”.
  if (route === 'login' || route === 'signup') {
    // Run this branch if user. Set location.hash to “games”. Exit this function immediately without a result.
    if (user) { location.hash = 'games'; return; }
    app.innerHTML = authPage(route === 'signup');  // Set app.innerHTML to authPage(route equals (same type and value) “signup”).
    // Run this branch if route equals (same type and value) “login”. Set document.querySelector(…).textContent to emailLinkMessage.
    if (route === 'login') document.querySelector('#form-error').textContent = emailLinkMessage;
  } else if (route === 'games') {  // Run this branch if route equals (same type and value) “games”.
    app.innerHTML = gameSelection(user);  // Set app.innerHTML to gameSelection(user).
    animateSections();  // Call animateSections without arguments.
  } else if (route === 'shared') {  // Run this branch if route equals (same type and value) “shared”.
    app.innerHTML = sharedPage();  // Set app.innerHTML to sharedPage().
    refreshShared = bindShared();  // Set refreshShared to bindShared().
  } else if (route === 'minecraft') {  // Run this branch if route equals (same type and value) “minecraft”.
    // Replace the element’s HTML. Builds main landmark, container. DOM hooks: content. visible text includes “Loading your Minecraft workspace…”.
    app.innerHTML = '<main class="loading" id="content"><div><div class="spinner"></div>Loading your Minecraft workspace…</div></main>';
    try {  // Start the operation whose errors are handled below.
      await loadDashboard();  // Wait for the operation to finish. Call loadDashboard without arguments.
      // Run this branch if version differs in type or value from routeVersion. Exit this function immediately without a result.
      if (version !== routeVersion) return;
      drawDashboard();  // Call drawDashboard without arguments.
    // Handle the preceding failure as error. Run this branch if version equals (same type and value) routeVersion. Call showWorkspaceError with error.
    } catch (error) { if (version === routeVersion) showWorkspaceError(error); }
    return;  // Exit renderRoute() without returning a value.
  } else {  // Handle the alternative when the preceding condition is false.
    app.innerHTML = landing(user);  // Set app.innerHTML to landing(user).
    animateSections();  // Call animateSections without arguments.
  }  // End this block in renderRoute().
  bindControls();  // Call bindControls without arguments.
  window.scrollTo(0, 0);  // Call window.scrollTo with 0.
}  // End this block in renderRoute().

// [Sync] Display recovery options for a failed workspace request.
function showWorkspaceError(error) {
  // Run this branch if error.status equals (same type and value) 401 or error.code equals (same type and value) “mfa_required”.
  if (error.status === 401 || error.code === 'mfa_required') {
    clearSession();  // Call clearSession without arguments.
    includeClearedAudit = false;  // Set includeClearedAudit to false.
    serverId = '';  // Set serverId to “”.
    user = null;  // Set user to null.
    dashboard = { servers: [], telemetry: [], audit: [] };  // Set dashboard to an object with servers, telemetry, audit.
    location.hash = 'login';  // Set location.hash to “login”.
    // Call toast with “Sign in again to verify your authenticator.” when error.code equals (same….
    toast(error.code === 'mfa_required' ? 'Sign in again to verify your authenticator.' : 'Your session expired. Please log in again.');
  } else {  // Handle the alternative when the preceding condition is false.
    // Set detail to formatted text populated from error.status when error.status is at least 500, otherwise error.message.
    const detail = error.status >= 500
      // Supply ? `The server returned HTTP ${error.status}. Try again in a moment.` as part of showWorkspaceError.
      ? `The server returned HTTP ${error.status}. Try again in a moment.`
      : error.message;  // Supply : error.message as part of showWorkspaceError.
    // Builds section, section heading, paragraph, button.
    const content = `<section class="empty-state"><h2>Could not load your workspace</h2><p>${safe(detail)}</p><button class="button primary" id="retry">Try again</button></section>`;
    // Set main to app.querySelector(“.workspace-main”). Find the first DOM element matching on app using “.workspace-main”.
    const main = app.querySelector('.workspace-main');
    if (main) {  // Run this branch if main.
      main.innerHTML = content;  // Set main.innerHTML to content.
      bindControls(main);  // Call bindControls with main.
    } else {  // Handle the alternative when the preceding condition is false.
      // Set app.innerHTML to dashboardShell(user, activeTab, content and 1 more).
      app.innerHTML = dashboardShell(user, activeTab, content, selectedServer()?.minecraftVersion);
      animateSections();  // Call animateSections without arguments.
      bindControls();  // Call bindControls without arguments.
    }  // End this block in showWorkspaceError().
  }  // End this block in showWorkspaceError().
}  // End this block in showWorkspaceError().

// [Async] Submit the login or registration form and handle the next sign-in step.
async function submitAuth(event) {
  event.preventDefault();  // Cancel the browser’s built-in action on event.
  const form = event.currentTarget;  // Set form to event.currentTarget.
  // Set button to form.querySelector(“button[type="submit"]”). Find the first DOM element matching on form using “button[type="submit"]”.
  const button = form.querySelector('button[type="submit"]');
  // Set errorBox to document.querySelector(“#form-error”). Find the first DOM element matching on document using “#form-error”.
  const errorBox = document.querySelector('#form-error');
  errorBox.textContent = '';  // Set errorBox.textContent to “”.
  // Visit every entry on form.querySelectorAll(…) using a callback receiving input.
  form.querySelectorAll('[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
  if (!form.checkValidity()) {  // Run this branch if the negation of form.checkValidity().
    // If the optional target exists, continue. Call form.querySelector(…).setAttribute with “aria-invalid”, “true”.
    form.querySelector(':invalid')?.setAttribute('aria-invalid', 'true');
    form.reportValidity();  // Call form.reportValidity without arguments.
    return;  // Exit submitAuth() without returning a value.
  }  // End this block in submitAuth().
  // Run this branch if form.dataset.mode equals (same type and value) “signup” and form.elements.password.value differs in type or value from form.elements.confirmPassword.….
  if (form.dataset.mode === 'signup' && form.elements.password.value !== form.elements.confirmPassword.value) {
    errorBox.textContent = 'The passwords do not match.';  // Set errorBox.textContent to “The passwords do not match.”.
    // Call form.elements.confirmPassword.setAttribute with “aria-invalid”, “true”.
    form.elements.confirmPassword.setAttribute('aria-invalid', 'true');
    form.elements.confirmPassword.focus();  // Call form.elements.confirmPassword.focus without arguments.
    return;  // Exit submitAuth() without returning a value.
  }  // End this block in submitAuth().
  button.disabled = true;  // Set button.disabled to true.
  button.textContent = 'Please wait…';  // Set button.textContent to “Please wait…”.
  try {  // Start the operation whose errors are handled below.
    const fields = { email: form.elements.email.value, password: form.elements.password.value };  // Set fields to an object with email, password.
    // Run this branch if form.elements.name. Set fields.name to form.elements.name.value.
    if (form.elements.name) fields.name = form.elements.name.value;
    // Wait for the API response and store the result in result.
    const result = await api('/auth/' + form.dataset.mode, { method: 'POST', body: JSON.stringify(fields) });
    form.reset();  // Call form.reset without arguments.
    if (result.confirmationRequired) {  // Run this branch if result.confirmationRequired.
      // Replace the element’s HTML.
      document.querySelector('.auth-form').innerHTML = '<div class="eyebrow">CHECK YOUR EMAIL</div><h2>Confirm your address.</h2><p class="auth-status">If this address can be registered, a confirmation link will arrive in your inbox. Open it to finish setting up your account.</p><a class="button primary full" href="#login">Back to login</a>';
      return;  // Exit submitAuth() without returning a value.
    }  // End this block in submitAuth().
    finishLogin(result.user);  // Call finishLogin with result.user.
  } catch (error) {  // Handle the preceding failure as error.
    errorBox.textContent = error.message;  // Set errorBox.textContent to error.message.
    button.disabled = false;  // Set button.disabled to false.
    // Set button.textContent to “Create account” when form.dataset.mode equals (same type and value) “signup”, otherwise “Log in”.
    button.textContent = form.dataset.mode === 'signup' ? 'Create account' : 'Log in';
  }  // End this block in submitAuth().
}  // End this block in submitAuth().

// A password or recovery link is only the first step for enrolled accounts.
// [Sync] Store the signed-in account in UI state and choose the next screen.
function finishLogin(account, recovery = false) {
  emailLinkMessage = '';  // Set emailLinkMessage to “”.
  if (account.authenticators?.length) {  // Run this branch if account.authenticators.length.
    pendingLogin = { account, recovery };  // Set pendingLogin to an object with account, recovery.
    location.hash = 'verify-login';  // Set location.hash to “verify-login”.
    return;  // Exit finishLogin() without returning a value.
  }  // End this block in finishLogin().
  user = account;  // Set user to account.
  recoveringPassword = recovery;  // Set recoveringPassword to recovery.
  location.hash = recovery ? 'reset-password' : 'games';  // Set location.hash to “reset-password” when recovery, otherwise “games”.
}  // End this block in finishLogin().

// [Async] End the pending sign-in and return to the login screen.
async function cancelLogin() {
  pendingLogin = null;  // Set pendingLogin to null.
  const revocation = api('/auth/logout', { method: 'POST' });  // Set revocation to api(“/auth/logout”, an object with method).
  location.hash = 'login';  // Set location.hash to “login”.
  // Begin an operation whose failures can be handled by the accompanying catch or finally block.
  try { await revocation; } catch { toast('Signed out on this page.'); }
}  // End this block in cancelLogin().

// [Async] Verify the second factor before entering the workspace.
async function submitLoginCode(event) {
  event.preventDefault();  // Cancel the browser’s built-in action on event.
  const form = event.currentTarget;  // Set form to event.currentTarget.
  const pending = pendingLogin;  // Set pending to pendingLogin.
  // Set button to form.querySelector(“[type=submit]”). Find the first DOM element matching on form using “[type=submit]”.
  const button = form.querySelector('[type=submit]');
  button.disabled = true;  // Set button.disabled to true.
  try {  // Start the operation whose errors are handled below.
    // Set account to the result of verifyAuthenticator(form.elements.factor.value, form.elements.code.value).
    const account = await verifyAuthenticator(form.elements.factor.value, form.elements.code.value);
    // Run this branch if pending differs in type or value from pendingLogin. Exit this function immediately without a result.
    if (pending !== pendingLogin) return;
    user = account;  // Set user to account.
    pendingLogin = null;  // Set pendingLogin to null.
    recoveringPassword = pending.recovery;  // Set recoveringPassword to pending.recovery.
    // Set location.hash to “reset-password” when recoveringPassword, otherwise “games”.
    location.hash = recoveringPassword ? 'reset-password' : 'games';
  } catch (error) {  // Handle the preceding failure as error.
    form.querySelector('[data-code-error]').textContent = error.message;  // Set form.querySelector(…).textContent to error.message.
    form.elements.code.select();  // Request the specified columns on form.elements.code.
    button.disabled = false;  // Set button.disabled to false.
  }  // End this block in submitLoginCode().
}  // End this block in submitLoginCode().

// [Async] Save the replacement password through the recovery session.
async function submitNewPassword(event) {
  event.preventDefault();  // Cancel the browser’s built-in action on event.
  const password = document.querySelector('#new-password').value;  // Set password to document.querySelector(…).value.
  const confirmation = document.querySelector('#confirm-new-password').value;  // Set confirmation to document.querySelector(…).value.
  // Set errorBox to document.querySelector(“#form-error”). Find the first DOM element matching on document using “#form-error”.
  const errorBox = document.querySelector('#form-error');
  // Run this branch if password.length is below 12 or password.length is above 128.
  if (password.length < 12 || password.length > 128) { errorBox.textContent = 'Use between 12 and 128 characters.'; return; }
  // Run this branch if password differs in type or value from confirmation.
  if (password !== confirmation) { errorBox.textContent = 'The passwords do not match.'; return; }
  // Set button to event.currentTarget.querySelector(“[type=submit]”). Find the first DOM element matching on event.currentTarget using “[type=submit]”.
  const button = event.currentTarget.querySelector('[type=submit]');
  button.disabled = true;  // Set button.disabled to true.
  try {  // Start the operation whose errors are handled below.
    await changePassword(password);  // Wait for the operation to finish. Call changePassword with password.
    recoveringPassword = false;  // Set recoveringPassword to false.
    user = null;  // Set user to null.
    location.hash = 'login';  // Set location.hash to “login”.
    toast('Password updated. Please log in again.');  // Call toast with “Password updated. Please log in again.”.
  // Handle the preceding failure as error. Set errorBox.textContent to error.message. Set button.disabled to false.
  } catch (error) { errorBox.textContent = error.message; button.disabled = false; }
}  // End this block in submitNewPassword().

// [Sync] Open the reset form and register its asynchronous submission handler.
function passwordResetDialog() {
  // Builds section heading, paragraph, form, form label, input field, container, button.
  showModal('<h2>Reset your password.</h2><p>Enter your account email. If it is registered, you will receive a reset link.</p><form id="reset-form"><label for="reset-email">Email address</label><input id="reset-email" type="email" required autocomplete="email"><div id="reset-status" class="form-error" role="status"></div><div class="actions"><button class="button" type="button" data-close>Cancel</button><button class="button primary" type="submit">Send reset link</button></div></form>');
  // [Async] Request a password reset email for the submitted address.
  document.querySelector('#reset-form').onsubmit = async event => {
    event.preventDefault();  // Cancel the browser’s built-in action on event.
    // Set button to event.currentTarget.querySelector(“[type=submit]”). Find the first DOM element matching on event.currentTarget using “[type=submit]”.
    const button = event.currentTarget.querySelector('[type=submit]');
    button.disabled = true;  // Set button.disabled to true.
    try {  // Start the operation whose errors are handled below.
      // Wait for the operation to finish. Call sendPasswordReset with document.querySelector(…).value.
      await sendPasswordReset(document.querySelector('#reset-email').value);
      // Set document.querySelector(…).textContent to “If this account exists, a reset link will arrive shortly.”.
      document.querySelector('#reset-status').textContent = 'If this account exists, a reset link will arrive shortly.';
    // Handle the preceding failure as error. Set document.querySelector(…).textContent to error.message.
    } catch (error) { document.querySelector('#reset-status').textContent = error.message; }
    finally { button.disabled = false; }  // Set button.disabled to false.
  };  // End this block in passwordResetDialog().
}  // End this block in passwordResetDialog().

// [Sync] Present the connector settings for private download.
function showAgentConfig(server, key) {
  const config = agentConfig(server, key);  // Set config to agentConfig(server, key).
  // Row 2 · Builds section heading. visible text includes “Save your agent configuration”.
  // Row 3 · Builds paragraph, emphasis, code text.
  // Row 4 · Builds container, button. visible text includes “Close”. styled by .actions, .button.
  // Row 5 · Builds button. DOM hooks: download-config. visible text includes “Download”. inserts current values from safe.
  showModal(`<h2>Save your agent configuration</h2>
    <p>Download <strong>${safe(config.name)}</strong> and place it in <code>${safe(config.folder)}</code> on your Minecraft server. This file contains the private key for ${safe(server.name)}.</p>
    <div class="actions"><button class="button" data-close>Close</button>
    <button class="button primary" id="download-config">Download ${safe(config.name)}</button></div>`);
  modal.querySelector('#download-config').onclick = () => {  // Set modal.querySelector(…).onclick to a callback.
    download(config.name, config.text, 'text/plain');  // Call download with config.name, config.text, “text/plain”.
    modal.close();  // Call modal.close without arguments.
  };  // End this block in showAgentConfig().
}  // End this block in showAgentConfig().

// [Sync] Start pairing a new world without an existing server selection.
function connectServer() {
  openWorldPairing(null);  // Call openWorldPairing with null.
}  // End this block in connectServer().

// [Sync] Open the pairing form and register the callback that reloads the linked world.
function openWorldPairing(server) {
  // [Async callback] Load the linked world when the pairing callback receives its server ID.
  pairWorld({server, showModal, manual:server ? null : manualServer, connected:async id => {
    serverId = id;  // Set serverId to id.
    activeTab = 'Overview';  // Set activeTab to “Overview”.
    await loadDashboard();  // Wait for the operation to finish. Call loadDashboard without arguments.
    drawDashboard();  // Call drawDashboard without arguments.
    toast('World connected.');  // Call toast with “World connected.”.
  }});  // End the callback in openWorldPairing().
}  // End this block in openWorldPairing().

// [Sync] Display the manual registration form and bind its submit handler.
function manualServer() {
  // Row 2 · Builds section heading. visible text includes “Connect a Minecraft server”.
  // Row 3 · Builds paragraph. visible text includes “Choose the software and Minecraft version already running on…”.
  // Row 4 · Builds form. DOM hooks: new-server-form.
  // Row 5 · Builds form label. control attributes: for=connection-name. visible text includes “Server name”.
  // Row 6 · Builds input field. DOM hooks: connection-name. control attributes: name=name. state: required.
  // Row 7 · Builds container. DOM hooks: connection-error. control attributes: role=alert. inserts current values from loaderField, versionField.
  // Row 8 · Builds container, button. control attributes: type=button. visible text includes “Cancel”.
  // Row 9 · Builds button. control attributes: type=submit. visible text includes “Create connection”.
  // Row 10 · Closes form markup.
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
    event.preventDefault();  // Cancel the browser’s built-in action on event.
    // Set button to event.currentTarget.querySelector(“[type="submit"]”). Find the first DOM element matching on event.currentTarget using “[type="submit"]”.
    const button = event.currentTarget.querySelector('[type="submit"]');
    button.disabled = true;  // Set button.disabled to true.
    try {  // Start the operation whose errors are handled below.
      const fields = new FormData(event.target);  // Set fields to a new FormData instance initialized with event.target.
      const result = await api('/servers', { method: 'POST', body: JSON.stringify({  // Wait for the API response and store the result in result.
        // Set the name field to fields.get(“name”).
        name: fields.get('name'), minecraftVersion: fields.get('minecraftVersion'), loader: fields.get('loader'),
      }) });  // Finish the request body and the server registration call.
      serverId = result.server.id;  // Set serverId to result.server.id.
      showAgentConfig(result.server, result.agentKey);  // Call showAgentConfig with result.server, result.agentKey.
      await loadDashboard();  // Wait for the operation to finish. Call loadDashboard without arguments.
      activeTab = 'Agent setup';  // Set activeTab to “Agent setup”.
      drawDashboard();  // Call drawDashboard without arguments.
    } catch (error) {  // Handle the preceding failure as error.
      // Set errorBox to document.querySelector(“#connection-error”). Find the first DOM element matching on document using “#connection-error”.
      const errorBox = document.querySelector('#connection-error');
      if (errorBox) errorBox.textContent = error.message;  // Run this branch if errorBox. Set errorBox.textContent to error.message.
      button.disabled = false;  // Set button.disabled to false.
    }  // End this block in manualServer().
  };  // End this block in manualServer().
}  // End this block in manualServer().

// [Sync] Build a filename for a server export.
function exportName(kind, id, extension) {
  const time = new Date().toISOString().replace(/:/g, '-');  // Set time to new expression.toISOString(…).replace(“/:/g”, “-”).
  return `minecraft-${kind}-${id}-${time}.${extension}`;  // Return formatted text populated from kind, id, time, extension to the caller.
}  // End this block in exportName().

// [Sync] Download the available telemetry in the selected format.
function exportTelemetry(format) {
  // Run this branch if the negation of dashboard.telemetry.length. Return toast(“No recorded telemetry is available to export.”) to the caller.
  if (!dashboard.telemetry.length) return toast('No recorded telemetry is available to export.');
  // Use the server that supplied the displayed rows, even during a server switch.
  // Set rows to dashboard.telemetry.map(a callback receiving row). Transform each entry on dashboard.telemetry using a callback receiving row.
  const rows = dashboard.telemetry.map(row => ({ ...row, serverId: loadedServerId }));
  const name = exportName('telemetry', loadedServerId, format);  // Set name to exportName(“telemetry”, loadedServerId, format).
  // Run this branch if format equals (same type and value) “json”. Return download(name, JSON.stringify(rows, null, 2)) to the caller.
  if (format === 'json') return download(name, JSON.stringify(rows, null, 2));

  // Set columns to a list containing “serverId”, “timestamp”, “cpu”, “memory” and 4 more.
  const columns = ['serverId', 'timestamp', 'cpu', 'memory', 'tps', 'mspt', 'entities', 'players'];
  // [Sync] Quote a CSV value and escape embedded quotation marks.
  const cell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  // Set csv to list.join(“”). Join entries into text on list using “”.
  const csv = [columns.join(','), ...rows.map(row => columns.map(key => cell(row[key])).join(','))].join('\r\n');
  download(name, csv, 'text/csv;charset=utf-8');  // Call download with name, csv, “text/csv;charset=utf-8”.
}  // End this block in exportTelemetry().

// Capture the last visible action before asking for confirmation.
// [Sync] Ask for confirmation before changing the visible audit history.
function confirmClearAudit() {
  // Set latest to dashboard.audit.find(a callback receiving row). Take the first matching entry on dashboard.audit using a callback receiving row.
  const latest = dashboard.audit.find(row => row.id && !row.cleared);
  if (!latest) return;  // Run this branch if the negation of latest. Exit this function immediately without a result.
  const owner = user;  // Set owner to user.
  // Row 2 · Builds section heading. visible text includes “Clear account history?”.
  // Row 3 · Builds paragraph. visible text includes “This hides the actions currently in your log. You can review…”.
  // Row 4 · Builds paragraph, container, button. control attributes: role=alert. visible text includes “Cancel”.
  // Row 5 · Builds button. DOM hooks: confirm-clear-audit. visible text includes “Clear history”.
  showModal(`<h2>Clear account history?</h2>
    <p>This hides the actions currently in your log. You can review retained actions with “Show cleared entries”. New actions will still appear.</p>
    <p role="alert"></p><div class="actions"><button class="button" data-close autofocus>Cancel</button>
    <button class="button primary" id="confirm-clear-audit">Clear history</button></div>`);
  // Set confirm to modal.querySelector(“#confirm-clear-audit”). Find the first DOM element matching on modal using “#confirm-clear-audit”.
  const confirm = modal.querySelector('#confirm-clear-audit');
  // [Async] Clear the visible audit list after the owner confirms.
  confirm.onclick = async () => {
    confirm.disabled = true;  // Set confirm.disabled to true.
    try {  // Start the operation whose errors are handled below.
      // Wait for the operation to finish. Call the workspace API at “/audit/clear”.
      await api('/audit/clear', { method: 'POST', body: JSON.stringify({ throughId: latest.id }) });
      if (user !== owner) return;  // Run this branch if user differs in type or value from owner. Exit this function immediately without a result.
      ++dashboardRequest;  // Increase dashboardRequest by one.
      for (const row of dashboard.audit) {  // Iterate over dashboard.audit, binding each element to row. Declare row for later assignment.
        // Run this branch if row.id and BigInt(row.id) is at most BigInt(latest.id). Set row.cleared to true.
        if (row.id && BigInt(row.id) <= BigInt(latest.id)) row.cleared = true;
      }  // End this block in confirmClearAudit().
      includeClearedAudit = false;  // Set includeClearedAudit to false.
      // Run this branch if confirm.isConnected and modal.open. Call modal.close without arguments.
      if (confirm.isConnected && modal.open) modal.close();
      if (location.hash === '#minecraft') {  // Run this branch if location.hash equals (same type and value) “#minecraft”.
        drawDashboard();  // Call drawDashboard without arguments.
        app.querySelector('#toggle-audit')?.focus();  // If the optional target exists, continue. Call app.querySelector(…).focus without arguments.
      }  // End this block in confirmClearAudit().
      toast('Account history cleared.');  // Call toast with “Account history cleared.”.
    } catch (error) {  // Handle the preceding failure as error.
      if (confirm.isConnected && modal.open) {  // Run this branch if confirm.isConnected and modal.open.
        modal.querySelector('[role="alert"]').textContent = error.message;  // Set modal.querySelector(…).textContent to error.message.
        confirm.disabled = false;  // Set confirm.disabled to false.
      }  // End this block in confirmClearAudit().
    }  // End this block in confirmClearAudit().
  };  // End this block in confirmClearAudit().
}  // End this block in confirmClearAudit().

// [Sync] Attach event handlers to the newly rendered controls in this part of the page.
function bindControls(scope = document) {
  // Set notices to scope.querySelector(“#slowdown-notices”). Find the first DOM element matching on scope using “#slowdown-notices”.
  const notices=scope.querySelector('#slowdown-notices');
  if(notices){  // Run this branch if notices.
    const k='igso-notices-'+selectedServer()?.id;  // Set k to “igso-notices-” plus selectedServer(…).id.
    // Begin an operation whose failures can be handled by the accompanying catch or finally block.
    try{notices.checked=localStorage.getItem(k)==='yes';}catch{notices.disabled=true;}
    // Set notices.onchange to a callback.
    notices.onchange=()=>{try{localStorage.setItem(k,notices.checked?'yes':'no');}catch{toast('This browser could not save the preference.');}};
  }  // End this block in bindControls().
  // Set controls to scope.querySelector(“#owner-controls”). Find the first DOM element matching on scope using “#owner-controls”.
  const controls=scope.querySelector("#owner-controls");
  if(controls&&selectedServer()){  // Run this branch if controls and selectedServer().
    // Run this branch if dashboard.controlVersion equals (same type and value) 1. Call mount with controls, selectedServer(…).id.
    if(dashboard.controlVersion===1) mount(controls,selectedServer().id);
    // Replace the element’s HTML. Builds paragraph. visible text includes “The live service is running its previous version. Distance co…”. styled by .notice.
    else controls.innerHTML='<p class="notice">The live service is running its previous version. Distance controls and slowdown alerts will appear after the service update.</p>';
  }  // End this block in bindControls().
  // Visit every entry on scope.querySelectorAll(…) using a callback receiving button.
  scope.querySelectorAll('[data-open]').forEach(button => button.onclick = event => { event.preventDefault(); openApp(button.dataset.open); });
  // Bind the handler to [data-game= when this control is present in the rendered view.
  scope.querySelector('[data-game="minecraft"]')?.addEventListener('click', () => { activeTab = 'Overview'; location.hash = 'minecraft'; });
  // Bind the handler to #auth-form when this control is present in the rendered view.
  scope.querySelector('#auth-form')?.addEventListener('submit', submitAuth);
  // Bind the handler to #account-security when this control is present in the rendered view.
  scope.querySelector('#account-security')?.addEventListener('click', () => {
    // Call showAccountSecurity with user, an object with showModal, toast, onUpdate. Set user to account.
    showAccountSecurity(user, { showModal, toast, onUpdate: account => { user = account; } });
  });  // End the callback in bindControls().
  // [Async] Resend the account confirmation email.
  scope.querySelector('#resend-confirmation')?.addEventListener('click', async event => {
    // Set email to document.querySelector(“#email”). Find the first DOM element matching on document using “#email”.
    const email = document.querySelector('#email');
    // Run this branch if the negation of email.reportValidity(). Exit this function immediately without a result.
    if (!email.reportValidity()) return;
    const button = event.currentTarget;  // Set button to event.currentTarget.
    button.disabled = true;  // Set button.disabled to true.
    // Begin an operation whose failures can be handled by the accompanying catch or finally block.
    try { await resendConfirmation(email.value); toast('If confirmation is needed, a new link will arrive. Open the latest email.'); }
    catch (error) { toast(error.message); }  // Handle the preceding failure as error. Call toast with error.message.
    finally { button.disabled = false; }  // Set button.disabled to false.
  });  // End the callback in bindControls().
  // Bind the handler to #forgot-password when this control is present in the rendered view.
  scope.querySelector('#forgot-password')?.addEventListener('click', passwordResetDialog);
  // Bind the handler to #password when this control is present in the rendered view.
  scope.querySelector('#password')?.addEventListener('input', event => {
    // Set guide to document.querySelector(“#password-guide”). Find the first DOM element matching on document using “#password-guide”.
    const guide = document.querySelector('#password-guide');
    if (!guide) return;  // Run this branch if the negation of guide. Exit this function immediately without a result.
    const length = event.target.value.length;  // Set length to event.target.value.length.
    // Set guide.textContent to “Length requirement met.
    guide.textContent = length >= 12 ? 'Length requirement met. Use a unique password for this account.' : 'Use at least 12 characters. A unique passphrase is easier to remember.';
    guide.classList.toggle('good', length >= 12);  // Call guide.classList.toggle with “good”, length is at least 12.
  });  // End the callback in bindControls().
  // Bind the handler to #show-password when this control is present in the rendered view.
  scope.querySelector('#show-password')?.addEventListener('click', event => {
    // Set input to document.querySelector(“#password”). Find the first DOM element matching on document using “#password”.
    const input = document.querySelector('#password');
    // Set input.type to “text” when input.type equals (same type and value) “password”, otherwise “password”.
    input.type = input.type === 'password' ? 'text' : 'password';
    // Set event.currentTarget.textContent to “Show” when input.type equals (same type and value) “password”, otherwise “Hide”.
    event.currentTarget.textContent = input.type === 'password' ? 'Show' : 'Hide';
  });  // End the callback in bindControls().
  // [Async] Sign out and reset the workspace.
  scope.querySelector('#logout')?.addEventListener('click', async () => {
    // Begin an operation whose failures can be handled by the accompanying catch or finally block.
    try { await api('/auth/logout', { method: 'POST' }); }
    // Handle the preceding failure. Call toast with “Signed out on this page. The service could not confirm session revocation.”.
    catch { toast('Signed out on this page. The service could not confirm session revocation.'); }
    finally {  // Run cleanup when the preceding operation finishes or raises an error.
      // Set user to null. Set includeClearedAudit to false. Set dashboard to an object with servers, telemetry, audit. Set serverId to “”.
      user = null; includeClearedAudit = false; dashboard = { servers: [], telemetry: [], audit: [] }; serverId = '';
      if (modal.open) modal.close();  // Run this branch if modal.open. Call modal.close without arguments.
      location.hash = 'login';  // Set location.hash to “login”.
    }  // End this block in bindControls().
  });  // End the callback in bindControls().
  // [Sync] Switch to the chosen tab and render its content on click.
  scope.querySelectorAll('[data-tab]').forEach(button => button.onclick = () => { activeTab = button.dataset.tab; drawDashboard(); });
  // [Async] Load the selected server before drawing its dashboard.
  scope.querySelector('#server-select')?.addEventListener('change', async event => {
    serverId = event.target.value;  // Copy the new selection before asking for its readings.
    // Reload the selected world and render it, or show the request failure.
    try { await loadDashboard(); drawDashboard(); } catch (error) { showWorkspaceError(error); }
  });  // Finish attaching the server selection handler.
  // Bind the handler to #manage-invites when this control is present in the rendered view.
  scope.querySelector('#manage-invites')?.addEventListener('click', () => manageInvites(selectedServer(), showModal, toast));
  // Bind the handler to #connect-server when this control is present in the rendered view.
  scope.querySelector('#connect-server')?.addEventListener('click', connectServer);
  // Bind the handler to #first-server when this control is present in the rendered view.
  scope.querySelector('#first-server')?.addEventListener('click', connectServer);
  // [Async] Retry loading the workspace after a failed request.
  scope.querySelector('#retry')?.addEventListener('click', async () => {
    const version = routeVersion;  // Set version to routeVersion.
    try {  // Start the operation whose errors are handled below.
      await loadDashboard();  // Wait for the operation to finish. Call loadDashboard without arguments.
      // Run this branch if version equals (same type and value) routeVersion. Call drawDashboard without arguments.
      if (version === routeVersion) drawDashboard();
    // Handle the preceding failure as error. Run this branch if version equals (same type and value) routeVersion. Call showWorkspaceError with error.
    } catch (error) { if (version === routeVersion) showWorkspaceError(error); }
  });  // End the callback in bindControls().
  // Visit every entry on scope.querySelectorAll(…) using a callback receiving button. Set chartMetric to button.dataset.metric. Call drawDashboard without arguments.
  scope.querySelectorAll('[data-metric]').forEach(button => button.onclick = () => { chartMetric = button.dataset.metric; drawDashboard(); });
  // Visit every entry on scope.querySelectorAll(…) using a callback receiving button.
  scope.querySelectorAll('[data-export]').forEach(button => button.onclick = () => exportTelemetry(button.dataset.export));
  // Bind the handler to #clear-audit when this control is present in the rendered view.
  scope.querySelector('#clear-audit')?.addEventListener('click', confirmClearAudit);
  // Bind the handler to #toggle-audit when this control is present in the rendered view.
  scope.querySelector('#toggle-audit')?.addEventListener('click', () => {
    includeClearedAudit = !includeClearedAudit;  // Set includeClearedAudit to the negation of includeClearedAudit.
    drawDashboard();  // Call drawDashboard without arguments.
    app.querySelector('#toggle-audit')?.focus();  // If the optional target exists, continue. Call app.querySelector(…).focus without arguments.
  });  // End the callback in bindControls().
  // [Async] Save the manual override and refresh the server state.
  scope.querySelector('#override')?.addEventListener('click', async () => {
    try {  // Start the operation whose errors are handled below.
      // Wait for the operation to finish. Call the workspace API at “/servers/” plus serverId.
      await api('/servers/' + serverId, { method: 'PATCH', body: JSON.stringify({ manualOverride: !selectedServer().manualOverride }) });
      // Wait for the operation to finish. Call loadDashboard without arguments. Call drawDashboard without arguments. Call toast with “Manual override policy saved.”.
      await loadDashboard(); drawDashboard(); toast('Manual override policy saved.');
    } catch (error) { toast(error.message); }  // Handle the preceding failure as error. Call toast with error.message.
  });  // End the callback in bindControls().
  // Bind the handler to #pair-existing when this control is present in the rendered view.
  scope.querySelector('#pair-existing')?.addEventListener('click', () => openWorldPairing(selectedServer()));
  // Bind the handler to #rotate-key when this control is present in the rendered view.
  scope.querySelector('#rotate-key')?.addEventListener('click', () => {
    // Builds section heading, paragraph, container, button.
    showModal('<h2>Replace the agent key?</h2><p>The current key will stop working immediately. Download the new configuration and replace it on your server to reconnect.</p><div class="actions"><button class="button" data-close>Cancel</button><button class="button danger" id="confirm-rotation">Replace key</button></div>');
    // [Async] Rotate the connector credential and show the replacement configuration.
    document.querySelector('#confirm-rotation').onclick = async event => {
      event.currentTarget.disabled = true;  // Set event.currentTarget.disabled to true.
      try {  // Start the operation whose errors are handled below.
        const result = await api('/servers/' + serverId + '/key', { method: 'POST' });  // Wait for the API response and store the result in result.
        showAgentConfig(result.server, result.agentKey);  // Call showAgentConfig with result.server, result.agentKey.
        // Wait for the operation to finish. Call loadDashboard without arguments. Call drawDashboard without arguments.
        await loadDashboard(); drawDashboard();
      // Handle the preceding failure as error. Call toast with error.message. Call modal.close without arguments.
      } catch (error) { toast(error.message); modal.close(); }
    };  // End this block in bindControls().
  });  // End the callback in bindControls().
  // [Async] Request the selected server’s training export.
  scope.querySelector('#export-training')?.addEventListener('click',async()=>{
    try {  // Start the operation whose errors are handled below.
      const data = await api('/servers/' + serverId + '/training');  // Wait for the API response and store the result in data.
      // Call download with exportName(“training”, data.serverId, “json”), JSON.stringify(data, null, 2).
      download(exportName('training', data.serverId, 'json'), JSON.stringify(data, null, 2));
    } catch (error) { toast(error.message); }  // Handle the preceding failure as error. Call toast with error.message.
  });  // End the callback in bindControls().
  // Bind the handler to #label-incident when this control is present in the rendered view.
  scope.querySelector('#label-incident')?.addEventListener('click',()=>{
    // Builds section heading, paragraph, form, form label, choice list, choice, input field and 2 more.
    showModal('<h2>Label a confirmed server incident</h2><p>Record the observed failure time. Do not label client crashes as server crashes.</p><form id="incident-form"><label for="incident-kind">Incident</label><select id="incident-kind"><option value="severe_lag">Severe server lag</option><option value="crash">Server crash</option></select><label for="incident-time">Observed time (your local time)</label><input id="incident-time" type="datetime-local" required><div class="actions"><button class="button" type="button" data-close>Cancel</button><button class="button primary" type="submit">Save incident label</button></div></form>');
    // [Async] Save the reported incident time and category.
    document.querySelector('#incident-form').onsubmit=async event=>{
      // Cancel the browser’s built-in action on event. Set event.currentTarget.querySelector(…).disabled to true.
      event.preventDefault();event.currentTarget.querySelector('[type=submit]').disabled=true;
      // Begin an operation whose failures can be handled by the accompanying catch or finally block.
      try{await api('/servers/'+serverId+'/incidents',{method:'POST',body:JSON.stringify({kind:document.querySelector('#incident-kind').value,occurredAt:new Date(document.querySelector('#incident-time').value).toISOString()})});modal.close();toast('Incident label saved.');}
      // Handle the preceding failure as error. Call toast with error.message. Set event.currentTarget.querySelector(…).disabled to false.
      catch(error){toast(error.message);event.currentTarget.querySelector('[type=submit]').disabled=false;}
    };  // End this block in bindControls().
  });  // End the callback in bindControls().
  // Bind the handler to #delete-server when this control is present in the rendered view.
  scope.querySelector('#delete-server')?.addEventListener('click', () => {
    const server=selectedServer();  // Set server to selectedServer().
    // Builds section heading, paragraph, form, form label, input field, container, button.
    showModal(`<h2>Delete ${safe(server.name)}?</h2><p>Permanently removes its saved telemetry, player access and agent key. Your Minecraft world remains on your server.</p><form id="delete-form"><label for="delete-name">Type the exact server name</label><input id="delete-name" autocomplete="off" required><div class="actions"><button class="button" type="button" data-close>Cancel</button><button class="button danger" type="submit">Permanently delete connection</button></div></form>`);
    // [Async] Remove the confirmed server link and reload the remaining servers.
    document.querySelector('#delete-form').onsubmit=async event=>{
      // Cancel the browser’s built-in action on event. Set name to document.querySelector(…).value.
      event.preventDefault();const name=document.querySelector('#delete-name').value;
      // Run this branch if name differs in type or value from server.name. Return toast(“The server name does not match.”) to the caller.
      if(name!==server.name)return toast('The server name does not match.');
      event.currentTarget.querySelector('[type=submit]').disabled=true;  // Set event.currentTarget.querySelector(…).disabled to true.
      // Begin an operation whose failures can be handled by the accompanying catch or finally block.
      try{await api('/servers/'+server.id,{method:'DELETE',body:JSON.stringify({confirmName:name})});modal.close();serverId='';await loadDashboard();activeTab='Overview';drawDashboard();toast('Server connection deleted.');}
      // Handle the preceding failure as error. Call toast with error.message. Call modal.close without arguments.
      catch(error){toast(error.message);modal.close();}
    };  // End this block in bindControls().
  });  // End the callback in bindControls().
  // [Async] Save the policy fields and reload the server settings.
  scope.querySelector('#policy-form')?.addEventListener('submit', async event => {
    event.preventDefault();  // Cancel the browser’s built-in action on event.
    const fields = new FormData(event.currentTarget);  // Set fields to a new FormData instance initialized with event.currentTarget.
    try {  // Start the operation whose errors are handled below.
      // Wait for the operation to finish. Call the workspace API at “/servers/” plus serverId.
      await api('/servers/' + serverId, { method: 'PATCH', body: JSON.stringify({ name: fields.get('name'), threshold: Number(fields.get('threshold')), riskEmail:fields.has('riskEmail'), minecraftVersion: fields.get('minecraftVersion'), loader: fields.get('loader') }) });
      // Wait for the operation to finish. Call loadDashboard without arguments. Call drawDashboard without arguments. Call toast with “Server policy saved.”.
      await loadDashboard(); drawDashboard(); toast('Server policy saved.');
    } catch (error) { toast(error.message); }  // Handle the preceding failure as error. Call toast with error.message.
  });  // End the callback in bindControls().
}  // End this block in bindControls().

// Refresh only the live workspace. Do not erase forms or let an API failure leave stale live readings.
// [Async] Refresh the visible workspace without overlapping an earlier request.
setInterval(async () => {
  // Run this branch if list.includes(activeTab) and location.hash equals (same type and value) “#minecraft”. Exit this function immediately without a result.
  if (['Predictions','Live players'].includes(activeTab) && location.hash==='#minecraft') return;
  // Run this branch if refreshShared and the negation of document.hidden. Return refreshShared() to the caller.
  if (refreshShared && !document.hidden) return refreshShared();
  // Run this branch if logical expression or document.hidden or requestInProgress or modal.open or list.includes(activeTab).
  if (location.hash !== '#minecraft' || !user || document.hidden || requestInProgress || modal.open || ['Settings', 'Agent setup','Remediation'].includes(activeTab)) return;
  // Run this branch if document.activeElement.closest(“.workspace-main button:focus-visible, input, select, textarea”). Exit this function immediately without a result.
  if (document.activeElement?.closest('.workspace-main button:focus-visible, input, select, textarea')) return;
  requestInProgress = true;  // Set requestInProgress to true.
  const tab = activeTab;  // Set tab to activeTab.
  // [Sync] Check that a refresh still belongs to the visible tab.
  const stillViewing = () => location.hash === '#minecraft' && activeTab === tab && !modal.open;
  // Begin an operation whose failures can be handled by the accompanying catch or finally block.
  try { await loadDashboard(); if (stillViewing()) drawDashboard(); }
  // Handle the preceding failure as error. Run this branch if stillViewing(). Call showWorkspaceError with error.
  catch (error) { if (stillViewing()) showWorkspaceError(error); }
  finally { requestInProgress = false; }  // Set requestInProgress to false.
}, 5000);  // Supply }, 5000) as part of the enclosing expression.

app.addEventListener('click',event=>{  // Register an event listener on app using “click”, a callback receiving event.
  const button=event.target.closest?.('[data-xaero-waypoint]');  // Set button to event.target.closest(“[data-xaero-waypoint]”).
  if (!button) return;  // Run this branch if the negation of button. Exit this function immediately without a result.
  // Set picker to document.createElement(“input”). Create a DOM element of type on document using “input”.
  const picker=document.createElement('input');
  picker.type='file'; picker.accept='.txt';  // Set picker.type to “file”. Set picker.accept to “.txt”.
  // Call toast with “Choose a waypoints.txt from this Xaero installation to match its format.”.
  toast('Choose a waypoints.txt from this Xaero installation to match its format.');
  // Call exportWaypoint with JSON.parse(button.dataset.xaeroWaypoint), picker, download, toast.
  exportWaypoint(JSON.parse(button.dataset.xaeroWaypoint),picker,download,toast);
});  // End the callback in bindControls().
// Store the last markup outside the DOM so coordinates are never duplicated in HTML attributes.
const renderedPanels = new WeakMap();  // Set renderedPanels to a new WeakMap instance.
// Count prediction polls to avoid fetching crash history every second.
let monitorTick = 0;  // Set monitorTick to 0.
// Allow at most one live request at a time on slow connections.
let monitorBusy = false;  // Set monitorBusy to false.

// Preserve expanded reports and terrain canvases when the returned content is unchanged.
// [Sync] Replace the panel only when its rendered content changes.
function updatePanel(panel, html) {
  // A tab switch can remove the panel before its response arrives.
  // Run this branch if the negation of panel or renderedPanels.get(panel) equals (same type and value) html. Exit this function immediately without a result.
  if (!panel || renderedPanels.get(panel) === html) return;
  // Insert markup produced by the dashboard's display functions.
  // Set tiles to a new Map instance initialized with Array.from(panel.querySelectorAll(“canvas[data-xaero-p….
  const tiles=new Map(Array.from(panel.querySelectorAll('canvas[data-xaero-pixels]'), tile=>[tile.dataset.xaeroPixels,tile]));
  panel.innerHTML = html;  // Set panel.innerHTML to html.
  // Movement updates the marker even while the underlying Xaero tile stays the same.
  // Iterate over panel.querySelectorAll(“canvas[data-xaero-pixels]”), binding each element to tile. Declare tile for later assignment.
  for (const tile of panel.querySelectorAll('canvas[data-xaero-pixels]')) {
    const previous=tiles.get(tile.dataset.xaeroPixels);  // Set previous to tiles.get(tile.dataset.xaeroPixels).
    if (previous) {  // Run this branch if previous.
      tile.replaceWith(previous);  // Call tile.replaceWith with previous.
      tiles.delete(tile.dataset.xaeroPixels);  // Call tiles.delete with tile.dataset.xaeroPixels.
    }  // End this block in updatePanel().
  }  // End this block in updatePanel().
  // Cache this version for the next comparison.
  renderedPanels.set(panel, html);  // Call renderedPanels.set with panel, html.
  // Paint any new terrain canvases after adding them to the page.
  drawTerrain(panel);  // Call drawTerrain with panel.
}  // End this block in updatePanel().

// Fetch only the selected owner's active live view.
// [Async] Refresh live predictions or maps without applying a late response to another view.
async function refreshMonitor() {
  // Record who requested this update and which server it belongs to.
  const owner = user, id = serverId;  // Set owner to user. Set id to serverId.
  // Map cards and predictions are the two views that need one-second updates.
  const predicting = activeTab === 'Predictions';  // Set predicting to activeTab equals (same type and value) “Predictions”.
  // Stop if the user is signed out, navigating or outside the live views.
  // Run this branch if the negation of owner or the negation of id or location.hash differs in type or value from “#minecraft” or the negation of predicting and activeTab d….
  if (!owner || !id || location.hash !== '#minecraft' || (!predicting && activeTab !== 'Live players')) return;
  // Hold the exact element to detect a view that was replaced during the request.
  // Set panel to document.querySelector(“#live-risk” when predicting, otherwise “#live-player-map”).
  const panel = document.querySelector(predicting ? '#live-risk' : '#live-player-map');
  // Ignore a view that has not finished rendering for this server.
  // Run this branch if the negation of panel or loadedServerId differs in type or value from id. Exit this function immediately without a result.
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
  // Run this branch if the negation of predicting and dashboard.playerMap and the negation of hasCurrentMap(dashboard.observedAt).
  if (!predicting && dashboard.playerMap && !hasCurrentMap(dashboard.observedAt)) {
    // Prevent a tab change from restoring an expired snapshot.
    dashboard.playerMap = null;  // Set dashboard.playerMap to null.
    // Replace coordinates with a waiting message.
    updatePanel(panel, playersPanel(null, selectedServer(), null));  // Call updatePanel with panel, playersPanel(null, selectedServer()).
  }  // End this block in refreshMonitor().
  // Wait for the active request, a visible page and a closed dialog.
  // Run this branch if monitorBusy or document.hidden or modal.open. Exit this function immediately without a result.
  if (monitorBusy || document.hidden || modal.open) return;
  // Include crash history every fifth prediction poll.
  const reports = predicting && monitorTick++ % 5 === 0;  // Set reports to predicting and update expression modulo 5 equals (same type and value) 0.
  // Discard results after navigation, account changes or a new server selection.
  // [Sync] Check that the original panel, server and user are still active.
  const current = () => owner === user && id === serverId && location.hash === '#minecraft' && panel.isConnected;
  // Lock the poll until its request finishes.
  monitorBusy = true;  // Set monitorBusy to true.
  try {  // Start the operation whose errors are handled below.
    // The API verifies ownership on this route before reading the private map.
    // Wait for the API response and store the result in live.
    const live = await api('/servers/' + encodeURIComponent(id) + '/monitor' + (reports ? '?reports=1' : ''));
    // Never place a previous world's response into a new view.
    if (!current()) return;  // Run this branch if the negation of current(). Exit this function immediately without a result.
    dashboard.prediction=currentForecast(live.prediction,selectedServer()?.intervalSeconds); // # Reject responses delayed in transit.
    if(dashboard.prediction?.slowdown?.state==='ready') notifyEpisode(id,live.warning); // # Avoid notifying the owner about a stale forecast.
    // Predictions display the score computed at ingestion time.
    if (predicting) {  // Run this branch if predicting.
      // Replace the forecast card only when the reading changes.
      updatePanel(panel, forecastPanel(dashboard.prediction, selectedServer())); // # Render only the checked response.
      // Preserve the previous history between report requests.
      // Run this branch if reports. Call updatePanel with document.querySelector(“#crash-reports”), crashPanel(live).
      if (reports) updatePanel(document.querySelector('#crash-reports'), crashPanel(live));
    } else {  // Handle the alternative when the preceding condition is false.
      // Capture the source time for later freshness checks.
      dashboard.observedAt = live.observedAt;  // Set dashboard.observedAt to live.observedAt.
      // Drop delayed or undated responses before drawing any positions.
      // Set dashboard.playerMap to live.playerMap when hasCurrentMap(live.observedAt), otherwise null.
      dashboard.playerMap = hasCurrentMap(live.observedAt) ? live.playerMap : null;
      // Show only the current owner's map and online count.
      // Call updatePanel with panel, playersPanel(dashboard.playerMap, selectedServer(), live.playerCount).
      updatePanel(panel, playersPanel(dashboard.playerMap, selectedServer(), live.playerCount));
    }  // End this block in refreshMonitor().
  } catch (error) {  // Handle the preceding failure as error.
    // An error from a replaced view should not affect the new one.
    if (!current()) return;  // Run this branch if the negation of current(). Exit this function immediately without a result.
    // Clear cached positions immediately when the request fails.
    dashboard.playerMap = null;  // Set dashboard.playerMap to null.
    dashboard.prediction={state:'offline'}; // # Clear cached scores on failure as well as map positions.
    // Return to the access screen when sign-in or verification is required.
    // Run this branch if error.status equals (same type and value) 401 or error.code equals (same type and value) “mfa_required”.
    if (error.status === 401 || error.code === 'mfa_required') return showWorkspaceError(error);
    // Remove stale content while the next poll retries.
    // Call updatePanel with panel, “Live updates temporarily unavailable. Reconnecting…”.
    updatePanel(panel, 'Live updates temporarily unavailable. Reconnecting…');
  } finally {  // Supply } finally { as part of refreshMonitor.
    // Release the lock even after an error or navigation.
    monitorBusy = false;  // Set monitorBusy to false.
  }  // End this block in refreshMonitor().
}  // End this block in refreshMonitor().
// Match the connector's default sampling interval.
// [Sync] Update reading age and start an asynchronous live-panel refresh.
setInterval(() => {
  if (!document.hidden) updateOverviewAge(app);  // Run this branch if the negation of document.hidden. Call updateOverviewAge with app.
  refreshMonitor();  // Call refreshMonitor without arguments.
}, 1000);  // Supply }, 1000) as part of the enclosing expression.
// Register an event listener on window using “igso-signed-out”, a callback. Set user to null. Set serverId to “”. Set loadedServerId to “”.
window.addEventListener('igso-signed-out',()=>{user=null;serverId='';loadedServerId='';dashboard={servers:[],telemetry:[],audit:[]};modal.close();location.hash='login';renderRoute();});
window.addEventListener('hashchange', renderRoute);  // Register an event listener on window using “hashchange”, renderRoute.
document.addEventListener('visibilitychange', () => {  // Register an event listener on document using “visibilitychange”, a callback.
  document.body.classList.toggle('motion-paused', document.hidden);  // Call document.body.classList.toggle with “motion-paused”, document.hidden.
  if (document.hidden) {  // Run this branch if document.hidden.
    // Set input to document.querySelector(“#password”). Find the first DOM element matching on document using “#password”.
    const input = document.querySelector('#password');
    if (input) input.type = 'password';  // Run this branch if input. Set input.type to “password”.
    // Set control to document.querySelector(“#show-password”). Find the first DOM element matching on document using “#show-password”.
    const control = document.querySelector('#show-password');
    if (control) control.textContent = 'Show';  // Run this branch if control. Set control.textContent to “Show”.
  }  // End this block in refreshMonitor().
});  // End the callback in refreshMonitor().
// Register an event listener on modal using “close”, a callback.
modal.addEventListener('close', () => document.querySelector('#modal-content').replaceChildren());
// [Async] Restore the account or handle an email link before routing the first page.
async function start() {
  const emailAction = await readEmailAction();  // Set emailAction to the result of readEmailAction().
  if (emailAction?.user) {  // Run this branch if emailAction.user.
    finishLogin(emailAction.user, emailAction.recovery);  // Call finishLogin with emailAction.user, emailAction.recovery.
  } else {  // Handle the alternative when the preceding condition is false.
    // Begin an operation whose failures can be handled by the accompanying catch or finally block. Set user to await expression.user.
    try { user = (await api('/auth/me')).user; }
    catch {  // Handle the preceding failure.
      user=null;  // Set user to null.
      // Run this branch if hasSavedSession() and list.includes(location.hash).
      if (hasSavedSession() && ['#games','#minecraft','#shared','#login'].includes(location.hash)) {
        // Replace the element’s HTML.
        app.innerHTML='<section class="empty-state"><h2>Reconnecting to your account</h2><p>Your sign-in is saved on this browser.</p><button class="button primary" id="resume-session">Try again</button></section>';
        document.querySelector('#resume-session').onclick=start;  // Set document.querySelector(…).onclick to start.
        return;  // Exit start() without returning a value.
      }  // End this block in start().
    }  // End this block in start().
  }  // End this block in start().
  // Run this branch if user and the negation of emailAction and location.hash equals (same type and value) “#login”. Set location.hash to “games”.
  if (user && !emailAction && location.hash==='#login') location.hash='games';
  emailLinkMessage = emailAction?.linkError || '';  // Set emailLinkMessage to emailAction.linkError or “”.
  await renderRoute();  // Wait for the operation to finish. Call renderRoute without arguments.
}  // End this block in start().
start();  // Call start without arguments.
// ★ Core | Route screens, load dashboard data and bind clicks after each render.
