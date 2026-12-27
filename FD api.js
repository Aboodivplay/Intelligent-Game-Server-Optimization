import { config } from './FD config.js?v=accounts-20261120';  // Import config from FD config.js.
// Import authenticate, currentUser, logout, sessionToken from FD session.js.
import { authenticate, currentUser, logout, sessionToken } from './FD session.js?v=accounts-live-22';

// Set isLocal to list.includes(location.hostname). Check membership on list using location.hostname.
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
// [Sync] Build the telemetry URL from the public service settings.
export const agentEndpoint = () => config.supabaseUrl ? config.supabaseUrl + '/functions/v1/' + config.functionName + '/telemetry' : '';

// [Async] Send a workspace request with the current credentials and report server errors.
export async function api(path, options = {}) {
  // The local preview can exercise the original Worker with an isolated database.
  // Production always stays on GitHub and uses the independent account service.
  if (!isLocal && path.startsWith('/auth/')) {  // In hosted mode, handle account operations through the authentication module.
    // Resolve /auth/me through the verified account lookup and return its user field.
    if (path === '/auth/me') return { user: await currentUser() };
    if (path === '/auth/logout') { await logout(); return {}; }  // Log out, wait for completion, then return an empty result to the caller.
    // Return authenticate(“signup” when path.endsWith(“signup”), otherwise “login”, JSON.parse(options.body or “{}”)) to the caller.
    return authenticate(path.endsWith('signup') ? 'signup' : 'login', JSON.parse(options.body || '{}'));
  }  // End this block in api().
  const token = isLocal ? '' : await sessionToken();  // Read the current token for hosted requests. The local preview takes its own session path.
  if (!isLocal && !token) {  // If the hosted request has no token, enter the branch that constructs and throws a 401 sign-in error.
    const error = new Error('Please log in to continue.');  // Set error to a new Error instance initialized with “Please log in to continue.”.
    error.status = 401;  // Set error.status to 401.
    throw error;  // Stop this execution path and raise error.
  }  // End this block in api().
  // Choose the local /api prefix or the configured hosted Edge Function base URL.
  const endpoint = isLocal ? '/api' : config.supabaseUrl + '/functions/v1/' + config.functionName;
  let response;  // Reserve response for a value assigned later.
  try {  // Start the operation whose errors are handled below.
    // Sends a request to the configured service URL and suspends this function until the response arrives.
    response = await fetch(endpoint + path, {
      ...options,  // Merge the entries from options here.
      // Allow browser credentials only for same-origin preview requests. Hosted requests rely on the explicit headers below.
      credentials: isLocal ? 'same-origin' : 'omit',
      cache: 'no-store',  // Bypass the browser HTTP cache for this workspace request.
      referrerPolicy: 'no-referrer',  // Suppress the referrer header on this request.
      headers: {  // Set the headers field to an object with Content-Type, conditional expression, options.headers.
        'Content-Type': 'application/json',  // Declare that the request body uses JSON.
        // For the hosted route, attach the signed-in bearer token and public project key.
        ...(!isLocal ? { Authorization: 'Bearer ' + token, apikey: config.publishableKey } : {}),
        ...options.headers,  // Apply any caller-provided header overrides after the defaults.
      },  // End this block in api().
      signal: AbortSignal.timeout(15000),  // Cancels a request after 15 seconds to prevent an indefinite wait.
    });  // End the callback in api().
  } catch {  // Handle the preceding failure.
    // Stop the current operation and report The workspace service is unreachable. Check your connection and try again..
    throw new Error('The workspace service is unreachable. Check your connection and try again.');
  }  // End this block in api().
  const data = await response.json().catch(() => ({}));  // Parses the response as JSON, falling back to an empty object if parsing fails.
  if (!response.ok) {  // Run this branch if the negation of response.ok.
    // Set error to a new Error instance initialized with data.error or “Unable to complete this request. Please….
    const error = new Error(data.error || 'Unable to complete this request. Please try again.');
    error.status = response.status;  // Set error.status to response.status.
    error.code = data.code;  // Set error.code to data.code.
    throw error;  // Stop this execution path and raise error.
  }  // End this block in api().
  return data;  // Resolves the caller’s promise with the parsed response data.
}  // End this block in api().

// [Sync] Select the requested screen using the URL fragment.
export function openApp(page = 'login') {
  location.hash = page;  // Set location.hash to page.
}  // End this block in openApp().

// [Sync] Encode special characters before inserting text into HTML.
export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({  // Return String(…).replace(“/[&<>"']/g”, a callback receiving character) to the caller.
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',  // Set the & field to “&amp;”.
  }[character]));  // Supply }[character])) as part of escapeHtml.
}  // End this block in escapeHtml().

// [Sync] Trigger a browser download for the supplied file content.
export function download(name, content, type = 'application/json') {
  // Set url to URL.createObjectURL(a new Blob instance initialized with a list containing content, an…).
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');  // Set link to document.createElement(“a”). Create a DOM element of type on document using “a”.
  link.href = url;  // Set link.href to url.
  link.download = name;  // Set link.download to name.
  link.click();  // Activate the selected element on link.
  setTimeout(() => URL.revokeObjectURL(url), 1000);  // Call setTimeout with a callback, 1000.
}  // End this block in download().
// ★ Core | Attach session credentials to browser requests and turn API failures into errors for the interface.
