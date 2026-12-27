import { config } from './FD config.js?v=accounts-20261120';  // Import config from FD config.js.

// Restore the verified account session on this browser. Passwords are never saved.
const SESSION_KEY = 'igso-account-session-v1';  // Set SESSION_KEY to “igso-account-session-v1”.
let remembered = false;  // Set remembered to false.
let accountId = '';  // Set accountId to “”.
let accessToken = '';  // Set accessToken to “”.
let refreshToken = '';  // Set refreshToken to “”.
let expiresAt = 0;  // Set expiresAt to 0.
let refreshRequest = null;  // Set refreshRequest to null.
let sessionVersion = 0;  // Set sessionVersion to 0.
const EMAIL_PROOF_KEY = 'igso-email-proof';  // Set EMAIL_PROOF_KEY to “igso-email-proof”.

// [Async] Prepare a verifier and challenge for an email authentication flow.
async function emailProof(type) {
  // A short-lived PKCE verifier is not an account session or user information.
  // It binds an email link to the browser that requested it and prevents login
  // through a token supplied by someone else. It is removed after use.
  // Set verifier to Array.from(…).join(“”). Join entries into text on Array.from(…) using “”.
  const verifier = Array.from(crypto.getRandomValues(new Uint8Array(48)), byte => byte.toString(16).padStart(2, '0')).join('');
  // Set digest to a new Uint8Array instance initialized with the result of crypto.subtle.digest(“SHA-256”….
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  // Set challenge to btoa(…).replaceAll(…).replaceAll(…).replace(“/=+$/”, “”).
  const challenge = btoa(String.fromCharCode(...digest)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  try {  // Start the operation whose errors are handled below.
    // Write a saved browser entry on localStorage using EMAIL_PROOF_KEY, JSON.stringify(an object with verifier, type, created).
    localStorage.setItem(EMAIL_PROOF_KEY, JSON.stringify({ verifier, type, created: Date.now() }));
  } catch {  // Handle the preceding failure.
    // Stop the current operation and report Allow site storage in this browser so it can verify your email link..
    throw new Error('Allow site storage in this browser so it can verify your email link.');
  }  // End this block in emailProof().
  return { code_challenge: challenge, code_challenge_method: 's256' };  // Return an object with code_challenge, code_challenge_method to the caller.
}  // End this block in emailProof().

// [Sync] Read the remembered session from browser storage.
function savedSession() {
  // Begin an operation whose failures can be handled by the accompanying catch or finally block.
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; }
}  // End this block in savedSession().

// [Sync] Restore the saved account tokens to the current session.
function restore(saved) {
  // Run this branch if the negation of saved or unary expression differs in type or value from string or the runtime type of saved.refresh differs in type or value from “st….
  if (!saved || typeof saved.access !== 'string' || typeof saved.refresh !== 'string' || !Number.isFinite(saved.expires)) return false;
  accountId = saved.owner || '';  // Set accountId to saved.owner or “”.
  // Set accessToken to saved.access. Set refreshToken to saved.refresh. Set expiresAt to saved.expires. Set remembered to true.
  accessToken = saved.access; refreshToken = saved.refresh; expiresAt = saved.expires; remembered = true;
  return true;  // Return true to the caller.
}  // End this block in restore().
restore(savedSession());  // Call restore with savedSession().
// Run this branch if the runtime type of window differs in type or value from “undefined”.
if (typeof window !== 'undefined') window.addEventListener('storage', event => {
  // Run this branch if event.key differs in type or value from SESSION_KEY and event.key differs in type or value from null.
  if (event.key !== SESSION_KEY && event.key !== null) return;
  sessionVersion++;  // Increase sessionVersion by one.
  refreshRequest = null;  // Set refreshRequest to null.
  const priorAccount=accountId;  // Set priorAccount to accountId.
  if (!restore(savedSession())) {  // Run this branch if the negation of restore(savedSession()).
    // Set accessToken to “”. Set refreshToken to “”. Set expiresAt to 0. Set remembered to false.
    accessToken = ''; refreshToken = ''; expiresAt = 0; remembered = false;
    accountId='';  // Set accountId to “”.
    window.dispatchEvent(new Event('igso-signed-out'));  // Call window.dispatchEvent with a new Event instance initialized with “igso-signed-out”.
  // Run this branch if priorAccount differs in type or value from accountId. Call window.location.reload without arguments.
  } else if (priorAccount!==accountId) { window.location.reload(); }
});  // End the callback in restore().

// [Sync] Check whether the public authentication settings are present.
export const authConfigured = () => /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.supabaseUrl) && !!config.publishableKey;

// [Sync] Report whether this browser remembers a sign-in.
export function hasSavedSession() { return remembered; }

// [Sync] Remove cached credentials and clear the remembered session.
export function clearSession() {
  accountId = '';  // Set accountId to “”.
  remembered = false;  // Set remembered to false.
  // Begin an operation whose failures can be handled by the accompanying catch or finally block.
  try { localStorage.removeItem(SESSION_KEY); } catch { /* This browser may block storage. */ }
  sessionVersion++;  // Increase sessionVersion by one.
  refreshRequest = null;  // Set refreshRequest to null.
  accessToken = '';  // Set accessToken to “”.
  refreshToken = '';  // Set refreshToken to “”.
  expiresAt = 0;  // Set expiresAt to 0.
}  // End this block in clearSession().

// [Sync] Apply returned credentials and persist them when requested.
function acceptSession(result, persist = remembered) {
  // Run this branch if the negation of result.access_token or the negation of result.user.id.
  if (!result.access_token || !result.user?.id) throw new Error('The account service returned an incomplete session. Please sign in again.');
  accountId = result.user.id;  // Set accountId to result.user.id.
  accessToken = result.access_token;  // Set accessToken to result.access_token.
  refreshToken = result.refresh_token || '';  // Set refreshToken to result.refresh_token or “”.
  // Set expiresAt to Date.now() plus Number(result.expires_in or 3600) times 1000.
  expiresAt = Date.now() + Number(result.expires_in || 3600) * 1000;
  remembered = persist;  // Set remembered to persist.
  // Run this branch if persist.
  if (persist) try { localStorage.setItem(SESSION_KEY,JSON.stringify({owner:accountId,access:accessToken,refresh:refreshToken,expires:expiresAt})); } catch { remembered=false; }
}  // End this block in acceptSession().

// [Async] Send an authentication request and translate service errors for the caller.
export async function authRequest(path, options = {}, token = '') {
  // Run this branch if the negation of authConfigured().
  if (!authConfigured()) throw new Error('Account access is being configured. Please try again once setup is complete.');
  let response;  // Reserve response for a value assigned later.
  let result;  // Reserve result for a value assigned later.
  try {  // Start the operation whose errors are handled below.
    // Set response to the result of fetch(config.supabaseUrl plus /auth/v1 plus path, an object with method, credentials, cache, referrerPolicy, headers,…).
    response = await fetch(config.supabaseUrl + '/auth/v1' + path, {
      method: options.method || 'POST',  // Set the method field to options.method or “POST”.
      credentials: 'omit',  // Set the credentials field to “omit”.
      cache: 'no-store',  // Set the cache field to “no-store”.
      referrerPolicy: 'no-referrer',  // Set the referrerPolicy field to “no-referrer”.
      headers: {  // Set the headers field to an object with apikey, Content-Type, conditional expression.
        apikey: config.publishableKey,  // Set the apikey field to config.publishableKey.
        'Content-Type': 'application/json',  // Set the Content-Type field to “application/json”.
        ...(token ? { Authorization: 'Bearer ' + token } : {}),  // Set the Authorization field to “Bearer” plus token.
      },  // End this block in authRequest().
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),  // Set the body field to JSON.stringify(options.body).
      signal: AbortSignal.timeout(15000),  // Set the signal field to AbortSignal.timeout(15000).
    });  // End the callback in authRequest().
    result = await response.json().catch(() => null);  // Set result to the result of response.json(…).catch(a callback).
  } catch {  // Handle the preceding failure.
    // Stop the current operation and report The account service is unreachable. Check your connection and try again in a moment..
    throw new Error('The account service is unreachable. Check your connection and try again in a moment.');
  }  // End this block in authRequest().
  if (!response.ok) {  // Run this branch if the negation of response.ok.
    // Do not expose database errors, raw provider responses or account details.
    let message = 'Unable to complete this request. Please try again.';  // Set message to “Unable to complete this request. Please try again.”.
    const code = result?.error_code || result?.code;  // Set code to result.error_code or result.code.
    // Run this branch if response.status is at least 500. Set message to “The account service is temporarily unavailable. Try again shortly.”.
    if (response.status >= 500) message = 'The account service is temporarily unavailable. Try again shortly.';
    // Run this branch if response.status equals (same type and value) 429. Set message to “Too many attempts. Wait a few minutes before trying again.”.
    else if (response.status === 429) message = 'Too many attempts. Wait a few minutes before trying again.';
    // Run this branch if path.startsWith(“/token?grant_type=password”). Set message to “Email or password is incorrect, or your email has not been confirmed.”.
    else if (path.startsWith('/token?grant_type=password')) message = 'Email or password is incorrect, or your email has not been confirmed.';
    // Run this branch if code equals (same type and value) “mfa_verification_failed” or code equals (same type and value) “mfa_challenge_expired”.
    else if (code === 'mfa_verification_failed' || code === 'mfa_challenge_expired') message = 'Enter the current six-digit code from your authenticator.';
    // Run this branch if code equals (same type and value) “email_address_not_authorized”.
    else if (code === 'email_address_not_authorized') message = 'The project email sender cannot deliver to this address. Contact the project administrator.';
    // Run this branch if code equals (same type and value) “mfa_factor_name_conflict”. Set message to “Choose a different name for this authenticator.”.
    else if (code === 'mfa_factor_name_conflict') message = 'Choose a different name for this authenticator.';
    // Run this branch if code equals (same type and value) “weak_password”. Set message to “Choose a longer, unique password with at least 12 characters.”.
    else if (code === 'weak_password') message = 'Choose a longer, unique password with at least 12 characters.';
    const error = new Error(message);  // Set error to a new Error instance initialized with message.
    error.status = response.status;  // Set error.status to response.status.
    error.code = code;  // Set error.code to code.
    throw error;  // Stop this execution path and raise error.
  }  // End this block in authRequest().
  // Run this branch if the negation of result and response.status differs in type or value from 204 and response.headers.get(…).includes(“text/html”).
  if (!result && response.status !== 204 && response.headers.get('content-type')?.includes('text/html')) {
    // Stop the current operation and report The account service is temporarily unavailable. Try again shortly..
    throw new Error('The account service is temporarily unavailable. Try again shortly.');
  }  // End this block in authRequest().
  return result || {};  // Return result or an empty object to the caller.
}  // End this block in authRequest().

// [Sync] Select the account fields needed by the interface.
function publicUser(user) {
  // Set factors to logical expression.filter(a callback receiving factor). Keep entries that pass the predicate on logical expression using a callback receiving factor.
  const factors = (user.factors || []).filter(factor => factor.status === 'verified' && factor.factor_type === 'totp');
  return {  // Return an object with id, name, email, authenticators to the caller.
    id: user.id,  // Set the id field to user.id.
    name: user.user_metadata?.name || 'Server owner',  // Set the name field to user.user_metadata.name or “Server owner”.
    email: user.email,  // Set the email field to user.email.
    // Set the authenticators field to factors.map(a callback receiving id, friendly_name).
    authenticators: factors.map(({ id, friendly_name }) => ({ id, name: friendly_name || 'Authenticator' })),
  };  // End this block in publicUser().
}  // End this block in publicUser().

// [Async] Submit account credentials and process the returned session.
export async function authenticate(mode, fields) {
  const email = fields.email.trim().toLowerCase();  // Set email to fields.email.trim(…).toLowerCase().
  const password = fields.password;  // Set password to fields.password.
  const signup = mode === 'signup';  // Set signup to mode equals (same type and value) “signup”.
  // Set path to “/signup?redirect_to=” plus encodeURIComponent(config.websiteUrl) when signup, otherwise “/token?grant_type=password”.
  const path = signup ? '/signup?redirect_to=' + encodeURIComponent(config.websiteUrl) : '/token?grant_type=password';
  const body = { email, password };  // Set body to an object with email, password.
  if (signup) {  // Run this branch if signup.
    const name = fields.name?.trim();  // Set name to fields.name.trim().
    body.data = name ? { name } : {};  // Set body.data to an object with name when name, otherwise an empty object.
    Object.assign(body, await emailProof('signup'));  // Call Object.assign with body, the result of emailProof(“signup”).
  }  // End this block in authenticate().
  const result = await authRequest(path, { body });  // Set result to the result of authRequest(path, an object with body).
  if (!result.access_token) {  // Run this branch if the negation of result.access_token.
    // Run this branch if mode differs in type or value from “signup” or the negation of result.id and the negation of result.user.id.
    if (mode !== 'signup' || !result.id && !result.user?.id) throw new Error('Sign-in could not be completed. Please try again.');
    clearSession();  // Call clearSession without arguments.
    return { confirmationRequired: true };  // Return an object with confirmationRequired to the caller.
  }  // End this block in authenticate().
  clearSession();  // Call clearSession without arguments.
  // Call acceptSession with result, publicUser(…).authenticators.length equals (same type and value) 0.
  acceptSession(result,publicUser(result.user).authenticators.length===0);
  return { user: publicUser(result.user) };  // Return an object with user to the caller.
}  // End this block in authenticate().

// [Async] Return a usable access token, sharing a pending refresh when necessary.
export async function sessionToken() {
  if (!accessToken) return '';  // Run this branch if the negation of accessToken. Return “” to the caller.
  // Run this branch if Date.now() is below expiresAt minus 60000. Return accessToken to the caller.
  if (Date.now() < expiresAt - 60000) return accessToken;
  // Run this branch if the negation of refreshToken. Call clearSession without arguments. Return “” to the caller.
  if (!refreshToken) { clearSession(); return ''; }
  if (!refreshRequest) {  // Run this branch if the negation of refreshRequest.
    // A refresh from an earlier login must never restore a signed-out account.
    const version = sessionVersion;  // Set version to sessionVersion.
    const previous = refreshToken;  // Set previous to refreshToken.
    // [Async] Exchange the saved refresh token for current session credentials.
    const refresh = async () => {
      if (remembered) {  // Run this branch if remembered.
        const saved=savedSession();  // Set saved to savedSession().
        // Run this branch if saved and saved.refresh differs in type or value from previous and restore(saved) and Date.now() is below expiresAt minus 60000.
        if (saved && saved.refresh !== previous && restore(saved) && Date.now()<expiresAt-60000) return null;
        // Run this branch if the negation of saved. Call clearSession without arguments. Return null to the caller.
        if (!saved) { clearSession(); return null; }
      }  // End this block in sessionToken().
      // Return authRequest(“/token?grant_type=refresh_token”, an object with body) to the caller.
      return authRequest('/token?grant_type=refresh_token', { body: { refresh_token: refreshToken } });
    };  // End this block in sessionToken().
    // Set work to navigator.locks.request(SESSION_KEY, refresh) when remembered and globalThis.navigator.locks, otherwise refresh().
    const work = remembered && globalThis.navigator?.locks ? navigator.locks.request(SESSION_KEY,refresh) : refresh();
    refreshRequest = work  // Set refreshRequest to work.then(…).catch(…).finally(a callback).
      // Run this branch if result and version equals (same type and value) sessionVersion. Call acceptSession with result.
      .then(result => { if (result && version === sessionVersion) acceptSession(result); })
      .catch(error => {  // Handle a rejected operation using error => {.
        // Run this branch if version differs in type or value from sessionVersion. Exit this function immediately without a result.
        if (version !== sessionVersion) return;
        // Run this branch if list.includes(error.status). Call clearSession without arguments.
        if ([400, 401, 403].includes(error.status)) clearSession();
        else throw error;  // Stop this execution path and raise error.
      })  // End the callback in sessionToken().
      // Run this branch if version equals (same type and value) sessionVersion. Set refreshRequest to null.
      .finally(() => { if (version === sessionVersion) refreshRequest = null; });
  }  // End this block in sessionToken().
  await refreshRequest;  // Wait for the operation to finish. Evaluate refreshRequest.
  return accessToken;  // Return accessToken to the caller.
}  // End this block in sessionToken().

// [Async] Load the account associated with the current access token.
export async function currentUser() {
  const token = await sessionToken();  // Set token to the result of sessionToken().
  if (!token) return null;  // Run this branch if the negation of token. Return null to the caller.
  // Begin an operation whose failures can be handled by the accompanying catch or finally block.
  try { return publicUser(await authRequest('/user', { method: 'GET' }, token)); }
  catch (error) { if (error.status===401 || error.status===403) clearSession(); throw error; }  // Handle the preceding failure as error.
}  // End this block in currentUser().

// [Async] End the account session and clear local sign-in state.
export async function logout() {
  const token = accessToken;  // Set token to accessToken.
  clearSession();  // Call clearSession without arguments.
  // Run this branch if token. Wait for the operation to finish. Call authRequest with “/logout?scope=local”, an empty object, token.
  if (token) await authRequest('/logout?scope=local', {}, token);
}  // End this block in logout().

// [Async] Request a password recovery email.
export async function sendPasswordReset(email) {
  // Wait for the operation to finish. Call authRequest with “/recover?redirect_to=” plus encodeURIComponent(config.websiteUrl), an object with body.
  await authRequest('/recover?redirect_to=' + encodeURIComponent(config.websiteUrl), {
    body: { email: email.trim().toLowerCase(), ...await emailProof('recovery') },  // Set the body field to an object with email, await expression.
  });  // End the callback in sendPasswordReset().
}  // End this block in sendPasswordReset().

// Set invalidEmailLink to “This email link has expired or was already used. For a confirmed account,…”.
const invalidEmailLink = 'This email link has expired or was already used. For a confirmed account, log in with your password. For a password reset, request a fresh link.';

// [Async] Exchange an email callback code for session credentials.
async function exchangeEmailCode(code) {
  let proof;  // Reserve proof for a value assigned later.
  // Begin an operation whose failures can be handled by the accompanying catch or finally block. Set proof to JSON.parse(localStorage.getItem(EMAIL_PROOF_KEY)).
  try { proof = JSON.parse(localStorage.getItem(EMAIL_PROOF_KEY)); }
  catch { /* Storage may be unavailable in a private browser. */ }  // Handle the preceding failure.
  // Run this branch if the negation of proof.verifier or the negation of list.includes(…) or the negation of Number.isFinite(proof.created) or Date.now() minus proof.create….
  if (!proof?.verifier || !['signup','recovery'].includes(proof.type) || !Number.isFinite(proof.created) || Date.now() - proof.created > 3600000) {
    // Return an object with linkError to the caller.
    return { linkError: 'Open the link in the browser where you requested it. If you just confirmed your email, you can log in with your password here.' };
  }  // End this block in exchangeEmailCode().
  try {  // Start the operation whose errors are handled below.
    // Set result to the result of authRequest(“/token?grant_type=pkce”, an object with body).
    const result = await authRequest('/token?grant_type=pkce', { body: { auth_code: code, code_verifier: proof.verifier } });
    // Call acceptSession with result, proof.type equals (same type and value) “signup” and publicUser(…).authenti….
    acceptSession(result,proof.type==='signup' && publicUser(result.user).authenticators.length===0);
    // The code has been consumed. Fetch the current authenticator list before choosing the next screen.
    // Begin an operation whose failures can be handled by the accompanying catch or finally block.
    try { localStorage.removeItem(EMAIL_PROOF_KEY); } catch { /* The code is already single-use. */ }
    const user = await currentUser();  // Set user to the result of currentUser().
    return { user, recovery: proof.type === 'recovery' };  // Return an object with user, recovery to the caller.
  } catch (error) {  // Handle the preceding failure as error.
    clearSession();  // Call clearSession without arguments.
    // Return an object with linkError to the caller.
    return { linkError: error.status === 400 || error.status === 403 || error.status === 422 ? invalidEmailLink : error.message };
  }  // End this block in exchangeEmailCode().
}  // End this block in exchangeEmailCode().

// [Async] Process a confirmation or recovery link from the current URL.
export async function readEmailAction() {
  const url = new URL(location.href);  // Set url to a new URL instance initialized with location.href.
  const fragment = new URLSearchParams(url.hash.slice(1));  // Set fragment to a new URLSearchParams instance initialized with url.hash.slice(1).
  // Set failed to list.some(a callback receiving params). Check whether any entry passes on list using a callback receiving params.
  const failed = [url.searchParams, fragment].some(params =>
    // Check whether any entry passes on list using a callback receiving key.
    ['error', 'error_code', 'access_token', 'refresh_token'].some(key => params.has(key)));
  const code = url.searchParams.get('code');  // Set code to url.searchParams.get(“code”).
  if (!failed && !code) return null;  // Run this branch if the negation of failed and the negation of code. Return null to the caller.
  history.replaceState(null, '', url.pathname + '#login');  // Call history.replaceState with null, “”, url.pathname plus “#login”.
  // Return an object with linkError when failed, otherwise exchangeEmailCode(code) to the caller.
  return failed ? { linkError: invalidEmailLink } : exchangeEmailCode(code);
}  // End this block in readEmailAction().

// [Async] Update the password of the authenticated account.
export async function changePassword(password) {
  const token = await sessionToken();  // Set token to the result of sessionToken().
  // Run this branch if the negation of token. Stop this execution path and raise a new Error instance initialized with “This reset link expired. Request a new one.”.
  if (!token) throw new Error('This reset link expired. Request a new one.');
  // Wait for the operation to finish. Call authRequest with “/user”, an object with method, body, token.
  await authRequest('/user', { method: 'PUT', body: { password } }, token);
  // The password was saved even if the following sign-out request loses connectivity.
  await logout().catch(() => {});  // Wait for the operation to finish. Handle a rejected operation on logout(…) using a callback.
}  // End this block in changePassword().

// [Async] Request another signup confirmation email.
export async function resendConfirmation(email) {
  // Wait for the operation to finish. Call authRequest with “/resend?redirect_to=” plus encodeURIComponent(config.websiteUrl), an object with body.
  await authRequest('/resend?redirect_to=' + encodeURIComponent(config.websiteUrl), {
    body: { type: 'signup', email: email.trim().toLowerCase() },  // Set the body field to an object with type, email.
  });  // End the callback in resendConfirmation().
}  // End this block in resendConfirmation().

// [Async] Authorize a request to the authenticator service.
async function factorRequest(path, body, method = 'POST') {
  const token = await sessionToken();  // Set token to the result of sessionToken().
  // Run this branch if the negation of token. Stop this execution path and raise a new Error instance initialized with “Your session expired. Please sign in again.”.
  if (!token) throw new Error('Your session expired. Please sign in again.');
  // Return authRequest(“/factors” plus path, an object with method, body, token) to the caller.
  return authRequest('/factors' + path, { method, body }, token);
}  // End this block in factorRequest().

// [Returns a Promise] Return the enrollment request for a new authenticator.
export function enrollAuthenticator(name) {
  // Return factorRequest(“”, an object with factor_type, issuer, friendly_name) to the caller.
  return factorRequest('', { factor_type: 'totp', issuer: 'IGSO', friendly_name: name });
}  // End this block in enrollAuthenticator().

// [Returns a Promise] Return the removal request for the selected authenticator.
export function removeAuthenticator(id) {
  // Return factorRequest(“/” plus encodeURIComponent(id), undefined, “DELETE”) to the caller.
  return factorRequest('/' + encodeURIComponent(id), undefined, 'DELETE');
}  // End this block in removeAuthenticator().

// Supabase checks a fresh challenge before issuing the higher-assurance session.
// [Async] Challenge the selected factor and verify its one-time code.
export async function verifyAuthenticator(id, code) {
  if (!/^\d{6}$/.test(code)) throw new Error('Enter the six digits shown in your app.');  // Run this branch if the negation of /^\d{6}$/.test(code).
  const version = sessionVersion;  // Set version to sessionVersion.
  const path = '/' + encodeURIComponent(id);  // Set path to “/” plus encodeURIComponent(id).
  // Set challenge to the result of factorRequest(path plus “/challenge”, an empty object).
  const challenge = await factorRequest(path + '/challenge', {});
  // Run this branch if version differs in type or value from sessionVersion.
  if (version !== sessionVersion) throw new Error('Please sign in again.');
  // Set result to the result of factorRequest(path plus “/verify”, an object with challenge_id, code).
  const result = await factorRequest(path + '/verify', { challenge_id: challenge.id, code });
  // Run this branch if version differs in type or value from sessionVersion.
  if (version !== sessionVersion) throw new Error('Please sign in again.');
  clearSession();  // Call clearSession without arguments.
  acceptSession(result,true);  // Call acceptSession with result, true.
  return publicUser(result.user);  // Return publicUser(result.user) to the caller.
}  // End this block in verifyAuthenticator().
// ◆ Feature | Manage sign-in, saved sessions, token renewal and account recovery.
