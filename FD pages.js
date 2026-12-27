import { escapeHtml as safe } from './FD api.js?v=accounts-live-22';  // Import escapeHtml as safe from FD api.js.

// [Sync] Render the project identity used in page headers.
export function brand() {
  // Return markup to the caller. Builds link, inline text. targets #home. visible text includes “INTELLIGENT GAME, SERVER OPTIMIZATION”. styled by .brand.
  return '<a class="brand" href="#home"><span>INTELLIGENT GAME<span>SERVER OPTIMIZATION</span></span></a>';
}  // End this block in brand().

// [Sync] Build the site navigation for the current account state.
export function header(user) {
  // Return markup to the caller.
  return `<header class="site-header">${brand()}<nav aria-label="Main navigation"><a href="#home">Home</a><a href="#capabilities">Capabilities</a><a href="#how-it-works">How it works</a><a href="#development">Under development</a><a href="#project">The project</a></nav><button class="button small" data-open="${user ? 'games' : 'login'}">${user ? 'Open workspace' : 'Log in'} <span>↗</span></button></header>`;
}  // End this block in header().

// [Sync] Render the shared page footer.
export function footer() {
  // Return markup to the caller.
  return `<footer><div>${brand()}<p>A graduation project at the University of Petra.<br>Built for server administrators. Starting with Minecraft.</p></div><div><a href="downloads.html">Download the monitoring mod</a><a href="#project">Project & scope</a><a href="#development">Under development</a><a href="#login" data-open="login">Administrator login</a></div><small>Independent academic project. Not affiliated with Mojang or Microsoft.<br>© ${new Date().getFullYear()} Intelligent Game Server Optimization</small></footer>`;
}  // End this block in footer().

// [Sync] Build the decorative Minecraft landscape.
function minecraftScene() {
  // Row 2 · Return formatted text to the caller.
  // Row 3 · Builds container. styled by .world-frame.
  // Row 4 · Builds image. targets assets/minecraft/panorama-26-3.webp. styled by .home-panorama.
  // Row 5 · Builds container. styled by .block-slots.
  // Row 6 · Builds image. targets assets/minecraft/crafting-table.png.
  // Row 7 · Builds image. targets assets/minecraft/tnt.png.
  // Row 8 · Builds image. targets assets/minecraft/diamond-ore.png.
  // Row 9 · Closes container markup.
  // Row 10 · Closes container markup.
  // Row 11 · Builds inline text. visible text includes “Dappled Forest, Minecraft Java 26.3”.
  // Row 12 · Supply </figure>` as part of minecraftScene.
  return `<figure class="world">
    <div class="world-frame">
      <img class="home-panorama" src="assets/minecraft/panorama-26-3.webp" alt="A white wool tent and a camp chest in the Dappled Forest" fetchpriority="high">
      <div class="block-slots" aria-hidden="true">
        <img src="assets/minecraft/crafting-table.png" alt="">
        <img src="assets/minecraft/tnt.png" alt="">
        <img src="assets/minecraft/diamond-ore.png" alt="">
      </div>
    </div>
    <figcaption><span>Dappled Forest</span> Minecraft Java 26.3</figcaption>
  </figure>`;
}  // End this block in minecraftScene().

// [Sync] Describe features under development.
function developmentSection() {
  const milestones = [  // Sets milestones to [.
    // Combine the surrounding condition with ['Five-minute predictions and alerts', 'Evaluate the saved forecasts against real incidents and test delivery with a verified ema….
    ['Five-minute predictions and alerts', 'Evaluate the saved forecasts against real incidents and test delivery with a verified email sender. Compare the trend baseline with a reviewed model on independent world launches.'],
    // Combine the surrounding condition with ['Approval and reversible recovery', 'Record a full decision, game update and restoration on a dedicated Forge 1.20.1 server.
    ['Approval and reversible recovery', 'Record a full decision, game update and restoration on a dedicated Forge 1.20.1 server. Confirm the measured result in the action export.'],
    // Combine the surrounding condition with ['Data retention, privacy and exports', 'Review the scheduled expiry log.
    ['Data retention, privacy and exports', 'Review the scheduled expiry log. Demonstrate the host and observer views in a multiplayer session and document player consent.'],
    // Combine the surrounding condition with ['Evaluation on a real server', 'Measure five-minute event precision and recall against the 80% targets, CPU overhead against the….
    ['Evaluation on a real server', 'Measure five-minute event precision and recall against the 80% targets, CPU overhead against the five-percentage-point limit and update latency against the 95%-within-two-seconds target. Record an eight-hour run, a 60-second outage, recovery within 30 seconds and the interaction count for reaching an alert or action.'],
  ];  // Finish the list of values.
  // Row 2 · Return markup to the caller. Builds section. DOM hooks: development.
  // Row 3 · Builds container, section heading. DOM hooks: development-title. visible text includes “Project roadmap, Under development”.
  // Row 4 · Builds paragraph. visible text includes “Features and acceptance tests still to complete for the gradu…”.
  // Row 5 · Builds container. styled by .milestone-list. inserts current values from milestones.map.
  // Row 6 · Builds expandable panel, expand/collapse control, paragraph. inserts current values from index, name, description.
  // Row 7 · Closes container markup, section markup.
  return `<section id="development" class="development section-width section-block" aria-labelledby="development-title">
    <div class="section-heading"><div><div class="eyebrow">Project roadmap</div><h2 id="development-title">Under development</h2></div>
    <p>Features and acceptance tests still to complete for the graduation project.</p></div>
    <div class="milestone-list">${milestones.map(([name, description], index) =>
      `<details ${index === 0 ? 'open' : ''}><summary>${name}</summary><p>${description}</p></details>`
    ).join('')}</div></section>`;
}  // End this block in developmentSection().

// [Sync] Assemble the public home page.
export function landing(user) {
  // Row 2 · Return markup to the caller. Builds main landmark. DOM hooks: content. inserts current values from header.
  // Row 3 · Builds section, container, inline text, page heading, line break, paragraph, button and 1 more.
  // Row 4 · Builds section, container, section heading, line break, paragraph, article, inline text and 4 more.
  // Row 5 · Builds section, container, section heading, line break, paragraph, article, inline text and 1 more.
  // Row 6 · Builds section, container, section heading, paragraph, button, link.
  // Row 7 · Call developmentSection without arguments.
  // Row 8 · Builds section, container, section heading, line break, paragraph, inline text, bold text and 1 more.
  // Row 9 · Builds section, container, section heading, line break, button, paragraph.
  // Row 10 · Closes main landmark markup. inserts current values from footer.
  return `${header(user)}<main id="content">
    <section class="hero section-width"><div class="hero-copy"><div class="eyebrow"><span class="tiny-square"></span> MINECRAFT SERVER MONITORING</div><h1>Inside your<br><span>Minecraft server.</span></h1><p>See how CPU load, memory and tick rate change as players join and your world grows. Connect your Minecraft server to start recording.</p><div class="hero-actions"><button class="button primary" data-open="${user ? 'games' : 'signup'}">Start monitoring <span>↗</span></button><a class="text-link" href="#how-it-works">See how it works <span>↓</span></a></div></div>${minecraftScene()}</section>
    <section class="section-width section-block" id="capabilities"><div class="section-heading reveal"><div><div class="eyebrow">Monitoring</div><h2>When the world slows down,<br>find out what changed.</h2></div><p>Follow hardware demand alongside what is happening in-game. Spend less time switching between tools and more time understanding the cause.</p></div><div class="feature-grid"><article class="feature feature-large reveal"><div class="feature-top"><span class="number">01</span><span class="tag green">AVAILABLE WITH AGENT</span></div><div class="signal-art" aria-hidden="true"><div class="signal-line"></div><div class="signal-bars">${Array.from({ length: 28 }, (_, i) => `<i style="--bar:${18 + (i * 17 % 65)}%;--delay:${i * .07}s"></i>`).join('')}</div><span>HARDWARE + GAME STATE</span></div><h3>The signals that matter.</h3><p>Track CPU load, Java heap, tick rate, loaded entities and online players together. Review recent history when a busy area, new build or mod changes server performance.</p></article><article class="feature reveal"><div class="feature-top"><span class="number">02</span><span class="tag purple">RESEARCH TARGET</span></div><div class="forecast-art" aria-hidden="true"><span></span><span></span><span></span><b>5<small>MINUTES AHEAD</small></b></div><h3>Working toward earlier warnings.</h3><p>An experimental LSTM scores crash risk for the next five minutes using live server readings. Its training and evaluation so far use simulated sessions.</p></article><article class="feature reveal"><div class="feature-top"><span class="number">03</span><span class="tag">ADMINISTRATOR CONTROL</span></div><div class="control-art" aria-hidden="true"><span>OBSERVE</span><i></i><span>REVIEW</span><i></i><span>DECIDE</span></div><h3>Control stays with you.</h3><p>Your workspace is for observation and informed decisions. Monitoring does not delete entities, restart the server or run commands. Automated actions are planned as a separate, permission-controlled integration.</p></article></div></section>
    <section class="architecture-section" id="how-it-works"><div class="section-width section-block"><div class="section-heading reveal"><div><div class="eyebrow">Architecture</div><h2>From your Minecraft server<br>to your control room.</h2></div><p>The monitoring agent runs beside the game.<br>The dashboard gives those signals a place to make sense.</p></div><div class="pipeline reveal"><article><span>01 / EDGE</span><div class="pipeline-symbol">▣</div><h3>Minecraft agent</h3><p>A server agent reads game state and hardware signals without changing core game files.</p></article><div class="pipeline-arrow">→</div><article><span>02 / INGEST</span><div class="pipeline-symbol">⌁</div><h3>Authenticated API</h3><p>A server-specific key sends telemetry over HTTPS. Each account sees only its own servers.</p></article><div class="pipeline-arrow">→</div><article><span>03 / ANALYZE</span><div class="pipeline-symbol">◇</div><h3>Prediction research</h3><p>The LSTM reads a five-minute telemetry window and calculates a crash risk score.</p></article><div class="pipeline-arrow">→</div><article><span>04 / UNDERSTAND</span><div class="pipeline-symbol">◫</div><h3>Your control room</h3><p>Review measured values and recent history. See immediately when an agent is connected, waiting or offline.</p></article></div><div class="scope-note reveal"><span>PROJECT STATUS</span><p>Available now: one-use player invitations, read-only observer access, telemetry monitoring on Forge and Fabric, and experimental five-minute crash scores. In development: validated LSTM predictions and an audited remediation workflow.</p></div></div></section>
    <section class="section-width section-block" id="games"><div class="section-heading reveal"><div><div class="eyebrow">Supported game</div><h2>Minecraft Java Edition</h2></div><p>Choose a version for each server when you connect it.</p></div>${gameCards(false)}<div class="center-actions"><button class="button primary" data-open="${user ? 'games' : 'signup'}">${user ? 'Choose a game' : 'Create your account'} ↗</button> <a class="button" href="downloads.html">Download monitoring mod</a></div></section>
    ${developmentSection()}
    <section class="project-section section-width section-block" id="project"><div class="reveal"><div class="eyebrow">Graduation project</div><h2>Built to understand<br>what happens before failure.</h2><p>Intelligent Game Server Optimization combines hardware telemetry and in-game context for modded Java servers. Our research explores the gap between a server becoming unstable and an administrator discovering the cause.</p><div class="project-team"><div><span>UNIVERSITY</span><b>University of Petra</b><small>Faculty of Information Technology</small></div><div><span>PROJECT TEAM</span><b>Abdulrahman Ashraf</b><b>Ayham Magdi Walid Al-Aju</b></div><div><span>SUPERVISOR</span><b>Dr. Eman Al Duweib</b><small>Graduation Project 2026–27</small></div></div></div></section>
    <section class="last-call section-width reveal"><div class="eyebrow">YOUR NEXT SESSION STARTS HERE</div><h2>Your community plays.<br>You see the bigger picture.</h2><button class="button primary" data-open="${user ? 'games' : 'signup'}">Open your control room ↗</button><p>Create your account, choose Minecraft, then connect your Minecraft server.</p></section>
  </main>${footer()}`;
}  // End this block in landing().

// [Sync] Render the available game choices.
export function gameCards(interactive) {
  const tag = interactive ? 'button' : 'article';  // Set tag to “button” when interactive, otherwise “article”.
  // Set action to “type="button" data-game="minecraft"” when interactive, otherwise “”.
  const action = interactive ? 'type="button" data-game="minecraft"' : '';
  // Row 2 · Return formatted text populated from tag, action, conditional expression to the caller.
  // Row 3 · Builds image. targets assets/minecraft/grass-block.png?v=vanilla.
  // Row 4 · Builds inline text, emphasis, secondary text. visible text includes “Minecraft, Java Edition · Forge & Fabric · 1.20.1–26.3”.
  // Row 5 · Builds inline text. styled by .game-arrow. inserts current values from interactive.
  // Row 6 · Supply </${tag}>` as part of gameCards.
  return `<${tag} class="supported-game" ${action}>
    <img src="assets/minecraft/grass-block.png?v=vanilla" alt="" width="56" height="58" loading="lazy">
    <span><strong>Minecraft</strong><small>Java Edition · Forge &amp; Fabric · 1.20.1–26.3</small></span>
    ${interactive ? '<span class="game-arrow" aria-hidden="true">↗</span>' : ''}
  </${tag}>`;
}  // End this block in gameCards().

// [Sync] Build the game selection screen.
export function gameSelection(user) {
  // Return markup to the caller.
  return `${header(user)}<main id="content" class="section-width selection"><div class="eyebrow"><span class="live-dot"></span> YOUR WORKSPACE</div><h1>Choose your <span>world.</span></h1><p>Welcome, ${safe(user.name)}. Open Minecraft to manage your servers.</p>${gameCards(true)}<p><a class="button" href="#shared">Shared servers · Redeem invitation</a></p><div class="selection-footer"><span>Each server has its own connection and version setting.</span><div class="account-links">${user.authenticators ? '<button class="text-link" id="account-security">Account security</button>' : ''}<button class="text-link" id="logout">Log out ↗</button></div></div></main>${footer()}`;
}  // End this block in gameSelection().


// [Sync] Wrap account forms in the shared sign-in layout.
function authLayout(title, description, body) {
  // Row 2 · Return markup to the caller. Builds main landmark. DOM hooks: content.
  // Row 3 · Builds section. styled by .auth-story.
  // Row 4 · Call brand without arguments.
  // Row 5 · Builds container, page heading, line break, inline text. visible text includes “Minecraft, server monitoring.”.
  // Row 6 · Builds paragraph. visible text includes “Track server performance and investigate slowdowns.”.
  // Row 7 · Builds image. targets assets/minecraft/grass-block.png?v=vanilla. styled by .auth-block.
  // Row 8 · Closes container markup.
  // Row 9 · Builds link. targets #home. visible text includes “← Back to the project”. styled by .text-link.
  // Row 10 · Closes section markup.
  // Row 11 · Builds section, container. styled by .auth-form-wrap, .auth-form.
  // Row 12 · Builds section heading, paragraph. inserts current values from title, description, body.
  // Row 13 · Closes container markup, section markup.
  // Row 14 · Closes main landmark markup.
  return `<main class="auth-layout" id="content">
    <section class="auth-story">
      ${brand()}
      <div><h1>Minecraft<br><span>server monitoring.</span></h1>
        <p>Track server performance and investigate slowdowns.</p>
        <img class="auth-block" src="assets/minecraft/grass-block.png?v=vanilla" alt="" width="92" height="96">
      </div>
      <a class="text-link" href="#home">← Back to the project</a>
    </section>
    <section class="auth-form-wrap"><div class="auth-form">
      <h2>${title}</h2><p>${description}</p>${body}
    </div></section>
  </main>`;
}  // End this block in authLayout().

// [Sync] Render the login or registration form.
export function authPage(signup = false) {
  // Row 2 · Builds form label. control attributes: for=name. visible text includes “Display name (optional)”.
  // Row 3 · Builds input field. DOM hooks: name. control attributes: name=name.
  const nameField = `<label for="name">Display name (optional)</label>
    <input id="name" name="name" autocomplete="nickname" maxlength="80" placeholder="A nickname is fine">`;
  // Row 2 · Builds form label. control attributes: for=confirm-password. visible text includes “Confirm password”.
  // Row 3 · Builds input field. DOM hooks: confirm-password. control attributes: name=confirmPassword, type=password. state: required.
  // Row 4 · Builds container. DOM hooks: password-guide. visible text includes “Use a unique passphrase of at least 12 characters.”.
  const confirmation = `<label for="confirm-password">Confirm password</label>
    <input id="confirm-password" name="confirmPassword" type="password" autocomplete="new-password" minlength="12" maxlength="128" required>
    <div class="password-guide" id="password-guide">Use a unique passphrase of at least 12 characters.</div>`;
  // Row 2 · Builds container. styled by .forgot-row.
  // Row 3 · Builds button. DOM hooks: resend-confirmation. control attributes: type=button. visible text includes “Resend confirmation”.
  // Row 4 · Builds button. DOM hooks: forgot-password. control attributes: type=button. visible text includes “Forgot password?”.
  // Row 5 · Closes container markup.
  const help = `<div class="forgot-row">
    <button type="button" class="text-link" id="resend-confirmation">Resend confirmation</button>
    <button type="button" class="text-link" id="forgot-password">Forgot password?</button>
  </div>`;

  // Return authLayout(“Create an account” when signup, otherwise “Log in”, “Create a private workspace for your Minecraft servers.… to the caller.
  return authLayout(signup ? 'Create an account' : 'Log in',
    // Choose “Create a private workspace for your Minecraft servers.” when signup, otherwise “Sign in to your server workspace.”.
    signup ? 'Create a private workspace for your Minecraft servers.' : 'Sign in to your server workspace.',
    // Row 2 · Builds form. DOM hooks: auth-form. control attributes: data-mode=${signup ? 'signup' : 'login'}. inserts current values from signup.
    // Row 3 · Choose nameField when signup, otherwise “”.
    // Row 4 · Builds form label. control attributes: for=email. visible text includes “Email address”.
    // Row 5 · Builds input field. DOM hooks: email. control attributes: name=email, type=email. state: required.
    // Row 6 · Builds container, form label, button. DOM hooks: show-password. control attributes: for=password, type=button. visible text includes “Password, Show”.
    // Row 7 · Choose “new-password” when signup, otherwise “current-password”.
    // Row 8 · Choose “minlength="12" maxlength="128" aria-describedby="password-guide"” when signup, otherwise “”.
    // Row 9 · Choose confirmation when signup, otherwise help.
    // Row 10 · Builds container. DOM hooks: form-error. control attributes: role=alert.
    // Row 11 · Builds button. control attributes: type=submit. inserts current values from signup.
    // Row 12 · Closes form markup.
    // Row 13 · Builds paragraph. styled by .auth-switch. inserts current values from signup.
    // Row 14 · Builds link. targets #${signup ? 'login' : 'signup'}. inserts current values from signup.
    `<form id="auth-form" method="post" novalidate data-mode="${signup ? 'signup' : 'login'}">
      ${signup ? nameField : ''}
      <label for="email">Email address</label>
      <input id="email" name="email" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254" required>
      <div class="label-row"><label for="password">Password</label><button type="button" class="text-link" id="show-password">Show</button></div>
      <input id="password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}"
        ${signup ? 'minlength="12" maxlength="128" aria-describedby="password-guide"' : ''} required>
      ${signup ? confirmation : help}
      <div id="form-error" class="form-error" role="alert"></div>
      <button class="button primary full" type="submit">${signup ? 'Create account' : 'Log in'}</button>
    </form>
    <p class="auth-switch">${signup ? 'Already have an account?' : 'New to the project?'}
      <a href="#${signup ? 'login' : 'signup'}">${signup ? 'Log in' : 'Create an account'}</a></p>`);
}  // End this block in authPage().

// [Sync] Build the one-time verification code inputs.
export function codeFields() {
  // Row 2 · Return markup to the caller. Builds form label. control attributes: for=auth-code. visible text includes “Six-digit code”.
  // Row 3 · Builds input field. DOM hooks: auth-code. control attributes: name=code, type=text. state: required.
  // Row 4 · Builds container. control attributes: role=alert.
  // Row 5 · Builds button. control attributes: type=submit. visible text includes “Verify code”.
  return `<label for="auth-code">Six-digit code</label>
    <input id="auth-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
    <div class="form-error" role="alert" data-code-error></div>
    <button class="button primary full" type="submit">Verify code</button>`;
}  // End this block in codeFields().

// [Sync] Render the authenticator challenge screen.
export function verificationPage(factors) {
  // Builds choice. control attributes: value=${safe(factor.id)}. inserts current values from safe.
  const options = factors.map(factor => `<option value="${safe(factor.id)}">${safe(factor.name)}</option>`).join('');
  // Return authLayout(“Verify your login”, “Enter the current code from your authenticator app.”, formatted text populated from op… to the caller.
  return authLayout('Verify your login', 'Enter the current code from your authenticator app.',
    // Row 2 · Builds form, form label. DOM hooks: verify-login. control attributes: for=factor-id. visible text includes “Authenticator”.
    // Row 3 · Builds choice list. DOM hooks: factor-id. control attributes: name=factor. inserts current values from options, codeFields.
    // Row 4 · Builds button. DOM hooks: cancel-login. visible text includes “Back to login”.
    `<form id="verify-login"><label for="factor-id">Authenticator</label>
       <select id="factor-id" name="factor">${options}</select>${codeFields()}
     </form><button class="text-link" id="cancel-login">Back to login</button>`);
}  // End this block in verificationPage().

// [Sync] Render the password recovery form.
export function passwordChangePage() {
  // Return authLayout(“Choose a new password”, “Use a unique passphrase of at least 12 characters.”, formatted text) to the caller.
  return authLayout('Choose a new password', 'Use a unique passphrase of at least 12 characters.',
    // Row 2 · Builds form. DOM hooks: new-password-form.
    // Row 3 · Builds form label, input field. DOM hooks: new-password. control attributes: for=new-password, type=password. state: required. visible text includes “New password”.
    // Row 4 · Builds form label, input field.
    // Row 5 · Builds container. DOM hooks: form-error. control attributes: role=alert.
    // Row 6 · Builds button. control attributes: type=submit. visible text includes “Save new password”.
    // Row 7 · Closes form markup.
    `<form id="new-password-form">
      <label for="new-password">New password</label><input id="new-password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required>
      <label for="confirm-new-password">Confirm new password</label><input id="confirm-new-password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required>
      <div id="form-error" class="form-error" role="alert"></div>
      <button class="button primary full" type="submit">Save new password</button>
    </form>`);
}  // End this block in passwordChangePage().
// ◆ Feature | Render public screens including navigation and sign-in forms.
