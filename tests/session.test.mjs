import test from 'node:test';  // Import test from node:test.
import assert from 'node:assert/strict';  // Import assert from strict.

const moduleUrl = new URL('../FD%20session.js', import.meta.url);  // Sets moduleUrl to new URL('../FD%20session.js', import.meta.url).
// Sets profile to { id: 'account-1', user_metadata: { name: 'Sam' }, factors: [] }.
const profile = { id: 'account-1', user_metadata: { name: 'Sam' }, factors: [] };

function session(token, user = profile, lifetime = 3600) {  // Define session() with the arguments supplied by the caller.
  // Returns { access_token: token, refresh_token: 'refresh-' + token, expires_in: lifetime, user }.
  return { access_token: token, refresh_token: 'refresh-' + token, expires_in: lifetime, user };
}  // End this block in session().

// Each case gets a fresh in-memory session and an isolated Auth transport.
async function fixture(t, respond) {  // Define fixture() with the arguments supplied by the caller.
  // Calls t.mock.method in fixture() with globalThis, 'fetch', async (url, options) => {.
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const result = await respond(new URL(url), options);  // Waits for and stores result using respond(new URL(url), options).
    return Response.json(result.body, { status: result.status || 200 });  // Returns Response.json(result.body, { status: result.status || 200 }).
  });  // End the callback in fixture().
  return import(moduleUrl.href + '?test=' + encodeURIComponent(t.name));  // Returns import(moduleUrl.href + '?test=' + encodeURIComponent(t.name)).
}  // End this block in fixture().

// Defines an isolated test for a network outage and incorrect credentials produce different messages.
test('a network outage and incorrect credentials produce different messages', async t => {
  let online = false;  // Sets online to false.
  const auth = await fixture(t, () => {  // Waits for and stores auth using fixture(t, () => {.
    if (!online) throw new TypeError('Failed to fetch');  // Checks (!online) and reports a failed check if it holds.
    return { status: 400, body: { error_code: 'invalid_credentials' } };  // Returns { status: 400, body: { error_code: 'invalid_credentials' } }.
  });  // End the callback in fixture().
  // Sets login to () => auth.authenticate('login', { email: 'sam@example.invalid', password: 'test' }).
  const login = () => auth.authenticate('login', { email: 'sam@example.invalid', password: 'test' });
  await assert.rejects(login, /unreachable/);  // Waits for assert.rejects(login, /unreachable/) before continuing fixture().
  online = true;  // Sets online to true.
  await assert.rejects(login, /incorrect/);  // Waits for assert.rejects(login, /incorrect/) before continuing fixture().
  assert.equal(await auth.sessionToken(), '');  // Checks that these values are equal — await auth.sessionToken(), ''.
});  // End the callback in fixture().

// Defines an isolated test for only verified authenticators are offered and verification replaces the password session.
test('only verified authenticators are offered and verification replaces the password session', async t => {
  const user = { ...profile, factors: [  // Sets user to { ...profile, factors: [.
    { id: 'phone', friendly_name: 'Phone', factor_type: 'totp', status: 'verified' },  // Provide a verified phone authenticator.
    { id: 'pending', factor_type: 'totp', status: 'unverified' },  // Include an unverified authenticator to check filtering.
  ] };  // Close the authenticator list and the response object.
  let challenges = 0;  // Sets challenges to 0.
  const auth = await fixture(t, (url, options) => {  // Waits for and stores auth using fixture(t, (url, options) => {.
    // Checks (url.pathname.endsWith('/token')) before continuing this branch.
    if (url.pathname.endsWith('/token')) return { body: session('first', user) };
    // Checks that these values are equal — options.headers.Authorization, 'Bearer first'.
    assert.equal(options.headers.Authorization, 'Bearer first');
    // Checks (url.pathname.endsWith('/challenge')) before continuing this branch.
    if (url.pathname.endsWith('/challenge')) return { body: { id: 'challenge-' + ++challenges } };
    // Checks that these values are equal — url.pathname, '/auth/v1/factors/phone/verify'.
    assert.equal(url.pathname, '/auth/v1/factors/phone/verify');
    const { code, challenge_id } = JSON.parse(options.body);  // Extract code, challenge_id from the returned data.
    assert.equal(challenge_id, 'challenge-' + challenges);  // Checks that these values are equal — challenge_id, 'challenge-' + challenges.
    // Checks (code !== '123456') before continuing this branch.
    if (code !== '123456') return { status: 422, body: { error_code: 'mfa_verification_failed' } };
    return { body: session('verified', user) };  // Returns { body: session('verified', user) }.
  });  // End the callback in fixture().
  // Waits for and stores result using auth.authenticate('login', { email: 'sam@example.invalid', password: 'test' }).
  const result = await auth.authenticate('login', { email: 'sam@example.invalid', password: 'test' });
  // Compares the contents of both structures — result.user.authenticators, [{ id: 'phone', name: 'Phone' }].
  assert.deepEqual(result.user.authenticators, [{ id: 'phone', name: 'Phone' }]);
  // Waits for assert.rejects(auth.verifyAuthenticator('phone', '000000'), /current six-digit code/) before continuing fixture().
  await assert.rejects(auth.verifyAuthenticator('phone', '000000'), /current six-digit code/);
  await auth.verifyAuthenticator('phone', '123456');  // Waits for auth.verifyAuthenticator('phone', '123456') before continuing fixture().
  assert.equal(await auth.sessionToken(), 'verified');  // Checks that these values are equal — await auth.sessionToken(), 'verified'.
});  // End the callback in fixture().

// Defines an isolated test for a late refresh cannot sign a user back in after logout.
test('a late refresh cannot sign a user back in after logout', async t => {
  let finishRefresh;  // Reserve finishRefresh for a value assigned later.
  const auth = await fixture(t, (url) => {  // Waits for and stores auth using fixture(t, (url) => {.
    // Checks (url.searchParams.get('grant_type') === 'refresh_token') before continuing this branch.
    if (url.searchParams.get('grant_type') === 'refresh_token') {
      return new Promise(resolve => { finishRefresh = resolve; });  // Returns new Promise(resolve => { finishRefresh = resolve; }).
    }  // End this block in fixture().
    if (url.pathname.endsWith('/logout')) return { body: {} };  // Checks (url.pathname.endsWith('/logout')) before continuing this branch.
    return { body: session('old', profile, 1) };  // Returns { body: session('old', profile, 1) }.
  });  // End the callback in fixture().
  // Waits for auth.authenticate('login', { email: 'sam@example.invalid', password: 'test' }) before continuing fixture().
  await auth.authenticate('login', { email: 'sam@example.invalid', password: 'test' });
  const refreshing = auth.sessionToken();  // Sets refreshing to auth.sessionToken().
  await auth.logout();  // Waits for auth.logout() before continuing fixture().
  finishRefresh({ body: session('late') });  // Calls finishRefresh in fixture() with { body: session('late') }.
  assert.equal(await refreshing, '');  // Checks that these values are equal — await refreshing, ''.
  assert.equal(await auth.sessionToken(), '');  // Checks that these values are equal — await auth.sessionToken(), ''.
});  // End the callback in fixture().

// Defines an isolated test for signup without a display name sends no profile metadata or repeated password.
test('signup without a display name sends no profile metadata or repeated password', async t => {
  // Calls t.mock.method in fixture() with globalThis, 'fetch', async (url, options) => {.
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body);  // Sets body to JSON.parse(options.body).
    assert.deepEqual(body.data, {});  // Compares the contents of both structures — body.data, {}.
    assert.equal(body.email, 'sam@example.invalid');  // Checks that these values are equal — body.email, 'sam@example.invalid'.
    assert.equal(body.code_challenge_method, 's256');  // Checks that these values are equal — body.code_challenge_method, 's256'.
    assert.ok(!('confirmPassword' in body));  // Requires this condition to pass — !('confirmPassword' in body.
    return Response.json({ id: profile.id });  // Returns Response.json({ id: profile.id }).
  });  // End the callback in fixture().
  // Sets previousStorage to Object.getOwnPropertyDescriptor(globalThis, 'localStorage').
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  // Calls Object.defineProperty in fixture() with globalThis, 'localStorage', { configurable: true, value: { setItem() {} } }.
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem() {} } });
  try {  // Start the operation whose errors are handled below.
    const auth = await import(moduleUrl.href + '?test=signup');  // Waits for and stores auth using import(moduleUrl.href + '?test=signup').
    // Waits for and stores result using auth.authenticate('signup', { email: ' SAM@example.invalid ', password: 'A test passphrase' }).
    const result = await auth.authenticate('signup', { email: ' SAM@example.invalid ', password: 'A test passphrase' });
    assert.deepEqual(result, { confirmationRequired: true });  // Compares the contents of both structures — result, { confirmationRequired: true }.
  } finally {  // Starts cleanup that runs even if the preceding step failed.
    // Checks (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage); before continuing this branch.
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;  // Remove the temporary storage mock.
  }  // End this block in fixture().
});  // End the callback in fixture().

// Defines an isolated test for recovery uses the published URL and the email callback requires the original browser proof.
test('recovery uses the published URL and the email callback requires the original browser proof', async t => {
  const storage = new Map();  // Sets storage to new Map().
  // Sets previous to Object.getOwnPropertyDescriptor(globalThis, 'localStorage').
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  // Calls Object.defineProperty in fixture() with globalThis, 'localStorage', {configurable:true, value:{.
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem: key => storage.get(key) || null,  // Set getItem in the test data so the check can exercise this case.
    setItem: (key, value) => storage.set(key, value),  // Set setItem in the test data so the check can exercise this case.
    removeItem: key => storage.delete(key),  // Set removeItem in the test data so the check can exercise this case.
  }});  // End the callback in fixture().
  t.after(() => {  // Calls t.after in fixture() with () => {.
    // Checks (previous) Object.defineProperty(globalThis, 'localStorage', previous); before continuing this branch.
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;  // Remove the temporary storage mock.
  });  // End the callback in fixture().
  const code = '00000000-0000-4000-8000-000000000001';  // Sets code to '00000000-0000-4000-8000-000000000001'.
  // Sets link to new URL('https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/?code=' + code).
  const link = new URL('https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/?code=' + code);
  // Repeats the block for const [key, value] of Object.entries({ location: link, history: { replaceState() {} } })).
  for (const [key, value] of Object.entries({ location: link, history: { replaceState() {} } })) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key);  // Sets original to Object.getOwnPropertyDescriptor(globalThis,key).
    // Calls Object.defineProperty in fixture() with globalThis,key,{configurable:true,value}.
    Object.defineProperty(globalThis,key,{configurable:true,value});
    // Calls t.after in fixture() with () => original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key].
    t.after(() => original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key]);
  }  // End this block in fixture().
  let exchanges = 0;  // Sets exchanges to 0.
  const auth = await fixture(t,(url, options) => {  // Waits for and stores auth using fixture(t,(url, options) => {.
    if (url.pathname.endsWith('/recover')) {  // Checks (url.pathname.endsWith('/recover')) before continuing this branch.
      // Checks that these values are equal — url.searchParams.get('redirect_to'), 'https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/'.
      assert.equal(url.searchParams.get('redirect_to'), 'https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/');
      // Checks that these values are equal — JSON.parse(options.body).code_challenge_method,'s256'.
      assert.equal(JSON.parse(options.body).code_challenge_method,'s256');
      return {body:{}};  // Returns {body:{}}.
    }  // End this block in fixture().
    if (url.pathname.endsWith('/user')) return {body:profile};  // Checks (url.pathname.endsWith('/user')) before continuing this branch.
    assert.equal(url.searchParams.get('grant_type'),'pkce');  // Checks that these values are equal — url.searchParams.get('grant_type'),'pkce'.
    const body = JSON.parse(options.body);  // Sets body to JSON.parse(options.body).
    assert.equal(body.auth_code,code);  // Checks that these values are equal — body.auth_code,code.
    // Checks that these values are equal — body.code_verifier,JSON.parse(storage.get('igso-email-proof')).verifier.
    assert.equal(body.code_verifier,JSON.parse(storage.get('igso-email-proof')).verifier);
    exchanges++;  // Count one more occurrence in exchanges.
    return {body:session('recovery')};  // Returns {body:session('recovery')}.
  });  // End the callback in fixture().
  assert.ok((await auth.readEmailAction()).linkError);  // Requires this condition to pass — (await auth.readEmailAction()).linkError.
  await auth.sendPasswordReset('sam@example.invalid');  // Waits for auth.sendPasswordReset('sam@example.invalid') before continuing fixture().
  assert.equal(exchanges,0);  // Checks that these values are equal — exchanges,0.
  assert.equal((await auth.readEmailAction()).recovery,true);  // Checks that these values are equal — (await auth.readEmailAction()).recovery,true.
  assert.equal(exchanges,1);  // Checks that these values are equal — exchanges,1.
  assert.equal(storage.size,0);  // Checks that these values are equal — storage.size,0.
});  // End the callback in fixture().

// Defines an isolated test for a verified login survives a new page and logout removes its saved credentials.
test('a verified login survives a new page and logout removes its saved credentials',async t=>{
  // Sets values to new Map(),previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage').
  const values=new Map(),previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  // Calls Object.defineProperty in fixture() with globalThis,'localStorage',{configurable:true,value:{.
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    // Set getItem in the test data so the check can exercise this case.
    getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)
  }});  // End the callback in fixture().
  // Calls t.after in fixture() with ()=>previous ? Object.defineProperty(globalThis,'localStorage',previous) : delete globalThis.localStorage.
  t.after(()=>previous ? Object.defineProperty(globalThis,'localStorage',previous) : delete globalThis.localStorage);
  // Waits for and stores auth using fixture(t,(url)=>({body:url.pathname.endsWith('/logout')?{}:session('saved')})).
  const auth=await fixture(t,(url)=>({body:url.pathname.endsWith('/logout')?{}:session('saved')}));
  // Waits for auth.authenticate('login',{email:'sam@example.invalid',password:'private-example-password'}) before continuing fixture().
  await auth.authenticate('login',{email:'sam@example.invalid',password:'private-example-password'});
  // Requires this condition to pass — ![...values.values()].join('').includes('private-example-password'.
  assert.ok(![...values.values()].join('').includes('private-example-password'));
  // Waits for and stores refreshed using import(moduleUrl.href+'?test=persist-reloaded').
  const refreshed=await import(moduleUrl.href+'?test=persist-reloaded');
  assert.equal(await refreshed.sessionToken(),'saved');  // Checks that these values are equal — await refreshed.sessionToken(),'saved'.
  await refreshed.logout();  // Waits for refreshed.logout() before continuing fixture().
  // Waits for and stores reopened using import(moduleUrl.href+'?test=persist-logged-out').
  const reopened=await import(moduleUrl.href+'?test=persist-logged-out');
  assert.equal(await reopened.sessionToken(),'');  // Checks that these values are equal — await reopened.sessionToken(),''.
});  // End the callback in fixture().
