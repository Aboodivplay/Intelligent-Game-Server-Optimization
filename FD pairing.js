import { api, escapeHtml as safe } from './FD api.js?v=accounts-live-22';  // Import api, escapeHtml as safe from FD api.js.

// Share the installation instructions with the setup and downloads pages.
import { hostInstructions } from './FD monitoring.js?v=connector-243';  // Import hostInstructions from FD monitoring.js.

// The short-lived code goes to the owner's dashboard. The world keeps its private proof on disk.
// [Sync] Open the world pairing form and bind the code submission handler.
export function pairWorld({ server, showModal, manual, connected }) {
  // Row 2 · Builds section heading. visible text includes “Pair with code”.
  // Row 3 · Builds paragraph. visible text includes “Open the world with the IGSO connector installed.”. inserts current values from hostInstructions.
  // Row 4 · Builds form. DOM hooks: world-pair-form.
  // Row 5 · Builds paragraph, emphasis.
  // Row 6 · Builds form label, input field. DOM hooks: pair-name. control attributes: for=pair-name, name=name. state: required. visible text includes “World name on dashboard”.
  // Row 7 · Builds form label. control attributes: for=pair-code. visible text includes “Minecraft pairing code”.
  // Row 8 · Builds input field. DOM hooks: pair-code. control attributes: name=code. state: required.
  // Row 9 · Builds paragraph. DOM hooks: pair-status. control attributes: role=status.
  // Row 10 · Builds container, button. control attributes: type=submit. visible text includes “Pair world”.
  // Row 11 · Builds button. DOM hooks: manual-server. control attributes: type=button. visible text includes “Manual setup”. inserts current values from manual.
  // Row 12 · Builds button. control attributes: type=button. visible text includes “Close”.
  // Row 13 · Closes form markup.
  showModal(`<h2>Pair with code</h2>
    <p>Open the world with the IGSO connector installed. ${hostInstructions}</p>
    <form id="world-pair-form">
      ${server ? `<p>Pair with <strong>${safe(server.name)}</strong>. Its previous key will stop working when this world confirms.</p>` :
        '<label for="pair-name">World name on dashboard</label><input id="pair-name" name="name" required minlength="2" maxlength="60">'}
      <label for="pair-code">Minecraft pairing code</label>
      <input id="pair-code" name="code" required maxlength="40" autocomplete="off" spellcheck="false" placeholder="Paste your private code">
      <p id="pair-status" role="status"></p>
      <div class="actions"><button class="button primary" type="submit">Pair world</button>
      ${manual ? '<button class="button" id="manual-server" type="button">Manual setup</button>' : ''}
      <button class="button" type="button" data-pair-close>Close</button></div>
    </form>`);
  // Set form to document.querySelector(“#world-pair-form”). Find the first DOM element matching on document using “#world-pair-form”.
  const form = document.querySelector('#world-pair-form');
  const modal = form.closest('dialog');  // Set modal to form.closest(“dialog”).
  // Set status to form.querySelector(“#pair-status”). Find the first DOM element matching on form using “#pair-status”.
  const status = form.querySelector('#pair-status');
  form.querySelector('[data-pair-close]').onclick = () => modal.close();  // Set form.querySelector(…).onclick to a callback.
  if (manual) form.querySelector('#manual-server').onclick = manual;  // Run this branch if manual. Set form.querySelector(…).onclick to manual.
  // [Sync] Check that the pairing dialog is still mounted and open.
  const visible = () => form.isConnected && modal.open;
  // [Async] Submit the pairing code and refresh the newly linked world.
  form.onsubmit = async event => {
    event.preventDefault();  // Cancel the browser’s built-in action on event.
    // Set button to form.querySelector(“[type=submit]”). Find the first DOM element matching on form using “[type=submit]”.
    const button = form.querySelector('[type=submit]');
    button.disabled = true;  // Set button.disabled to true.
    const fields = new FormData(form);  // Set fields to a new FormData instance initialized with form.
    try {  // Start the operation whose errors are handled below.
      const result = await api('/pairings',{method:'POST',body:JSON.stringify({  // Wait for the API response and store the result in result.
        code: fields.get('code'), ...(server ? {serverId:server.id} : {name:fields.get('name')}),  // Set the code field to fields.get(“code”).
      })});  // End the callback in pairWorld().
      if (!visible()) return;  // Run this branch if the negation of visible(). Exit this function immediately without a result.
      // The game must tick to finish its pending pairing request.
      // Set status.textContent to “Waiting for your world. Keep it open and unpaused.”.
      status.textContent = 'Waiting for your world. Keep it open and unpaused.';
      // Set deadline to Date.parse(result.expiresAt). Parse the argument on Date using result.expiresAt.
      const deadline = Date.parse(result.expiresAt);
      while (visible() && Date.now() < deadline) {  // Repeat the loop while visible() and Date.now() is below deadline.
        // Wait for the operation to finish. Evaluate a new Promise instance initialized with a callback receiving resolve.
        await new Promise(resolve => setTimeout(resolve,2500));
        if (!visible()) return;  // Run this branch if the negation of visible(). Exit this function immediately without a result.
        const state = await api('/pairings/'+encodeURIComponent(result.requestId));  // Wait for the API response and store the result in state.
        if (!visible()) return;  // Run this branch if the negation of visible(). Exit this function immediately without a result.
        if (state.state === 'connected') {  // Run this branch if state.state equals (same type and value) “connected”.
          modal.close();  // Call modal.close without arguments.
          await connected(state.serverId);  // Wait for the operation to finish. Call connected with state.serverId.
          return;  // Exit pairWorld() without returning a value.
        }  // End this block in pairWorld().
        // Run this branch if state.state equals (same type and value) “expired”. Exit the current loop or switch at this point.
        if (state.state === 'expired') break;
      }  // End this block in pairWorld().
      // Expired codes need a new explicit request.
      // Run this branch if visible(). Set status.textContent to “Code expired. Run /igso code as an operator to request a new one.”.
      if (visible()) status.textContent = 'Code expired. Run /igso code as an operator to request a new one.';
    } catch (error) {  // Handle the preceding failure as error.
      if (visible()) {  // Run this branch if visible().
        status.textContent = error.status === 409  // Set status.textContent to “This code is unavailable or was already claimed.
          // Combine the surrounding condition with ? 'This code is unavailable or was already claimed.
          ? 'This code is unavailable or was already claimed. Check your server list. To pair again, use /igso code with connector 2.4.3 and paste the new code here.'
          : error.message;  // Supply : error.message as part of form.onsubmit.
      }  // End this block in pairWorld().
    } finally { button.disabled = false; }  // Set button.disabled to false.
  };  // End this block in pairWorld().
}  // End this block in pairWorld().
// ◆ Feature | Submit the pairing code from the dashboard and refresh the linked world.
