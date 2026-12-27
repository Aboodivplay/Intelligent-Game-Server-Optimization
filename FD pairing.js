import { api, escapeHtml as safe } from './FD api.js?v=accounts-live-22';

// Share the installation instructions with the setup and downloads pages.
import { hostInstructions } from './FD monitoring.js?v=connector-243';

// The short-lived code goes to the owner's dashboard. The world keeps its private proof on disk.
// [Sync] Open the world pairing form and bind the code submission handler.
export function pairWorld({ server, showModal, manual, connected }) {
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
  const form = document.querySelector('#world-pair-form');
  const modal = form.closest('dialog');
  const status = form.querySelector('#pair-status');
  form.querySelector('[data-pair-close]').onclick = () => modal.close();
  if (manual) form.querySelector('#manual-server').onclick = manual;
  // [Sync] Check that the pairing dialog is still mounted and open.
  const visible = () => form.isConnected && modal.open;
  // [Async] Submit the pairing code and refresh the newly linked world.
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    const fields = new FormData(form);
    try {
      const result = await api('/pairings',{method:'POST',body:JSON.stringify({
        code: fields.get('code'), ...(server ? {serverId:server.id} : {name:fields.get('name')}),
      })});
      if (!visible()) return;
      // The game must tick to finish its pending pairing request.
      status.textContent = 'Waiting for your world. Keep it open and unpaused.';
      const deadline = Date.parse(result.expiresAt);
      while (visible() && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve,2500));
        if (!visible()) return;
        const state = await api('/pairings/'+encodeURIComponent(result.requestId));
        if (!visible()) return;
        if (state.state === 'connected') {
          modal.close();
          await connected(state.serverId);
          return;
        }
        if (state.state === 'expired') break;
      }
      // Expired codes need a new explicit request.
      if (visible()) status.textContent = 'Code expired. Run /igso code as an operator to request a new one.';
    } catch (error) {
      if (visible()) {
        status.textContent = error.status === 409
          ? 'This code is unavailable or was already claimed. Check your server list. To pair again, use /igso code with connector 2.4.3 and paste the new code here.'
          : error.message;
      }
    } finally { button.disabled = false; }
  };
}
// ◆ Feature | Submit the pairing code from the dashboard and refresh the linked world.
