// Import currentUser, enrollAuthenticator, removeAuthenticator, verifyAuthenticator from FD session.js.
import { currentUser, enrollAuthenticator, removeAuthenticator, verifyAuthenticator } from './FD session.js?v=accounts-live-22';
import { escapeHtml as safe } from './FD api.js?v=accounts-live-22';  // Import escapeHtml as safe from FD api.js.
import { codeFields } from './FD pages.js?v=accounts-live-22';  // Import codeFields from FD pages.js.

// Keep setup secrets inside the dialog. Only a successful code check enables a factor.
// [Sync] Render the security dialog and bind account protection actions.
export function showAccountSecurity(user, { showModal, onUpdate, toast }) {
  // Set modal to document.querySelector(“#modal”). Find the first DOM element matching on document using “#modal”.
  const modal = document.querySelector('#modal');
  const devices = user.authenticators;  // Set devices to user.authenticators.
  // Row 2 · Builds list item. inserts current values from safe.
  // Row 3 · Builds button. control attributes: type=button, data-remove-factor=${safe(device.id)}. visible text includes “Remove”. inserts current values from safe.
  const rows = devices.map(device => `<li>${safe(device.name)}
    <button class="text-link" type="button" data-remove-factor="${safe(device.id)}">Remove</button></li>`).join('');
  // Row 2 · Builds section heading. visible text includes “Account security”.
  // Row 3 · Builds paragraph. inserts current values from devices.length.
  // Row 4 · Builds list. visible text includes “' + rows + '”. inserts current values from rows.
  // Row 5 · Builds form, form label. DOM hooks: add-authenticator. control attributes: for=device-name. visible text includes “Authenticator name”.
  // Row 6 · Builds input field.
  // Row 7 · Builds container. control attributes: role=alert.
  // Row 8 · Builds button. control attributes: type=button, type=submit. visible text includes “Close, Add authenticator”.
  // Row 9 · Closes form markup.
  showModal(`<h2>Account security</h2>
    <p>${devices.length ? 'Two-step login is on. You can add a backup authenticator here.' : 'Add an authenticator app to require a six-digit code after your password.'}</p>
    ${rows ? '<ul>' + rows + '</ul>' : ''}
    <form id="add-authenticator"><label for="device-name">Authenticator name</label>
      <input id="device-name" name="device" maxlength="50" value="${devices.length ? 'Backup authenticator' : 'My authenticator'}" required>
      <div class="form-error" role="alert"></div><div class="actions">
      <button class="button" type="button" data-close>Close</button><button class="button primary" type="submit">Add authenticator</button></div>
    </form>`);

  // Set form to modal.querySelector(“#add-authenticator”). Find the first DOM element matching on modal using “#add-authenticator”.
  const form = modal.querySelector('#add-authenticator');
  // [Async] Start enrollment and remove the pending factor if the dialog has closed.
  form.onsubmit = async event => {
    event.preventDefault();  // Cancel the browser’s built-in action on event.
    // Set button to form.querySelector(“[type=submit]”). Find the first DOM element matching on form using “[type=submit]”.
    const button = form.querySelector('[type=submit]');
    button.disabled = true;  // Set button.disabled to true.
    try {  // Start the operation whose errors are handled below.
      // Set factor to the result of enrollAuthenticator(form.elements.device.value.trim()).
      const factor = await enrollAuthenticator(form.elements.device.value.trim());
      // Run this branch if the negation of modal.open or the negation of form.isConnected.
      if (!modal.open || !form.isConnected) { await removeAuthenticator(factor.id); return; }
      // Call showEnrollment with factor, an object with modal, showModal, onUpdate, toast.
      showEnrollment(factor, { modal, showModal, onUpdate, toast });
    // Handle the preceding failure as error. Set form.querySelector(…).textContent to error.message.
    } catch (error) { form.querySelector('[role=alert]').textContent = error.message; }
    finally { button.disabled = false; }  // Set button.disabled to false.
  };  // End this block in showAccountSecurity().

  // Visit every entry on modal.querySelectorAll(…) using a callback receiving button.
  modal.querySelectorAll('[data-remove-factor]').forEach(button => {
    button.onclick = () => {  // Set button.onclick to a callback.
      const id = button.dataset.removeFactor;  // Set id to button.dataset.removeFactor.
      // Set device to devices.find(a callback receiving item). Take the first matching entry on devices using a callback receiving item.
      const device = devices.find(item => item.id === id);
      // Row 2 · Builds section heading, paragraph. visible text includes “Remove ?”. inserts current values from safe, devices.length.
      // Row 3 · Supply ? 'This is your last authenticator. Future logins will only require your password.' as part of button.onclick.
      // Row 4 · Builds container. control attributes: role=alert.
      // Row 5 · Builds container, button. DOM hooks: remove-factor. visible text includes “Cancel, Remove authenticator”.
      showModal(`<h2>Remove ${safe(device.name)}?</h2><p>${devices.length === 1
        ? 'This is your last authenticator. Future logins will only require your password.'
        : 'You can still sign in with your other authenticator.'}</p><div role="alert" class="form-error"></div>
        <div class="actions"><button class="button" data-close>Cancel</button><button class="button danger" id="remove-factor">Remove authenticator</button></div>`);
      // Set remove to modal.querySelector(“#remove-factor”). Find the first DOM element matching on modal using “#remove-factor”.
      const remove = modal.querySelector('#remove-factor');
      // [Async] Remove the selected authenticator and refresh the displayed account.
      remove.onclick = async () => {
        remove.disabled = true;  // Set remove.disabled to true.
        // Begin an operation whose failures can be handled by the accompanying catch or finally block.
        try { await removeAuthenticator(id); onUpdate(await currentUser()); modal.close(); toast('Authenticator removed.'); }
        // Handle the preceding failure as error. Set modal.querySelector(…).textContent to error.message. Set remove.disabled to false.
        catch (error) { modal.querySelector('[role=alert]').textContent = error.message; remove.disabled = false; }
      };  // End this block in showAccountSecurity().
    };  // End this block in showAccountSecurity().
  });  // End the callback in showAccountSecurity().
}  // End this block in showAccountSecurity().

// [Sync] Display the authenticator setup and attach the verification handler.
function showEnrollment(factor, { modal, showModal, onUpdate, toast }) {
  // Row 2 · Builds section heading, paragraph. visible text includes “Set up your authenticator, Scan this QR code in your app, then enter the code it shows.”.
  // Row 3 · Builds image. styled by .authenticator-qr.
  // Row 4 · Builds expandable panel, expand/collapse control, code text. visible text includes “Enter a setup key manually”. styled by .setup-key.
  // Row 5 · Builds form, button. DOM hooks: enrollment-form. control attributes: type=button. visible text includes “Cancel setup”. inserts current values from codeFields.
  showModal(`<h2>Set up your authenticator</h2><p>Scan this QR code in your app, then enter the code it shows.</p>
    <img class="authenticator-qr" alt="Authenticator setup QR code">
    <details><summary>Enter a setup key manually</summary><code class="setup-key"></code></details>
    <form id="enrollment-form">${codeFields()}</form><button class="text-link" type="button" data-close>Cancel setup</button>`);
  // Set modal.querySelector(…).src to “data:image/svg+xml;charset=utf-8,” plus encodeURIComponent(factor.totp.qr_code).
  modal.querySelector('img').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(factor.totp.qr_code);
  modal.querySelector('.setup-key').textContent = factor.totp.secret;  // Set modal.querySelector(…).textContent to factor.totp.secret.
  // Set form to modal.querySelector(“#enrollment-form”). Find the first DOM element matching on modal using “#enrollment-form”.
  const form = modal.querySelector('#enrollment-form');
  let verifying = false;  // Set verifying to false.
  let verified = false;  // Set verified to false.

  // Canceling setup discards only the new, unverified device.
  // [Sync] Prevent the dialog from closing while verification is running.
  const cancel = event => { if (verifying) event.preventDefault(); };
  modal.addEventListener('cancel', cancel);  // Register an event listener on modal using “cancel”, cancel.
  modal.addEventListener('close', () => {  // Register an event listener on modal using “close”, a callback, an object with once.
    modal.removeEventListener('cancel', cancel);  // Detach the event listener on modal using “cancel”, cancel.
    // Run this branch if the negation of verified. Handle a rejected operation on removeAuthenticator(…) using a callback.
    if (!verified) removeAuthenticator(factor.id).catch(() => {});
  }, { once: true });  // Set the once field to true.

  // [Async] Verify the enrollment code and update the account on success.
  form.onsubmit = async event => {
    event.preventDefault();  // Cancel the browser’s built-in action on event.
    if (verifying) return;  // Run this branch if verifying. Exit this function immediately without a result.
    verifying = true;  // Set verifying to true.
    // Set submit to form.querySelector(“[type=submit]”). Find the first DOM element matching on form using “[type=submit]”.
    const submit = form.querySelector('[type=submit]');
    // Set close to modal.querySelector(“[data-close]”). Find the first DOM element matching on modal using “[data-close]”.
    const close = modal.querySelector('[data-close]');
    submit.disabled = close.disabled = true;  // Set submit.disabled to close.disabled = true.
    try {  // Start the operation whose errors are handled below.
      // Set account to the result of verifyAuthenticator(factor.id, form.elements.code.value).
      const account = await verifyAuthenticator(factor.id, form.elements.code.value);
      verified = true;  // Set verified to true.
      onUpdate(account);  // Call onUpdate with account.
      modal.close();  // Call modal.close without arguments.
      toast('Two-step login is on.');  // Call toast with “Two-step login is on.”.
    } catch (error) {  // Handle the preceding failure as error.
      form.querySelector('[data-code-error]').textContent = error.message;  // Set form.querySelector(…).textContent to error.message.
      form.elements.code.select();  // Request the specified columns on form.elements.code.
    // Set verifying to false. Set submit.disabled to close.disabled = false.
    } finally { verifying = false; submit.disabled = close.disabled = false; }
  };  // End this block in showEnrollment().
}  // End this block in showEnrollment().
// ◆ Feature | Connect the account security dialog to authenticator enrollment and verification.
