import test from 'node:test';  // Import test from node:test.
import assert from 'node:assert/strict';  // Import assert from strict.

// Sets globalThis.location to new URL('https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/').
globalThis.location = new URL('https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/');
// Extract auditLog, dashboardShell, remediation from the imported module.
const { auditLog, dashboardShell, remediation } = await import('../FD dashboard.js');
// Sets early to { id: '42', action: 'Key rotated', detail: 'Forge', timestamp: '2026-10-10T12:00:00Z', cleared: true }.
const early = { id: '42', action: 'Key rotated', detail: 'Forge', timestamp: '2026-10-10T12:00:00Z', cleared: true };
// Sets fresh to { ...early, id: '43', action: 'Policy saved', detail: '<example>', cleared: false }.
const fresh = { ...early, id: '43', action: 'Policy saved', detail: '<example>', cleared: false };

// Defines an isolated test for the current view shows new actions and escapes server-supplied details.
test('the current view shows new actions and escapes server-supplied details', () => {
  const html = auditLog([fresh, early]);  // Sets html to auditLog([fresh, early]).
  assert.match(html, /Policy saved/);  // Checks the text against a pattern — html, /Policy saved/.
  assert.match(html, /&lt;example&gt;/);  // Checks the text against a pattern — html, /&lt;example&gt;/.
  assert.doesNotMatch(html, /Key rotated|<example>/);  // Requires this condition to pass — html, /Key rotated|<example>/.
  assert.match(html, /Show cleared entries/);  // Checks the text against a pattern — html, /Show cleared entries/.
});  // End the callback in audit.test.

// Defines an isolated test for clearing leaves a reviewable empty state and disables a second clear.
test('clearing leaves a reviewable empty state and disables a second clear', () => {
  const html = auditLog([early]);  // Sets html to auditLog([early]).
  assert.match(html, /History cleared/);  // Checks the text against a pattern — html, /History cleared/.
  assert.match(html, /id="clear-audit" disabled/);  // Checks the text against a pattern — html, /id="clear-audit" disabled/.
  const reviewed = auditLog([early], true);  // Sets reviewed to auditLog([early], true).
  assert.match(reviewed, /Key rotated/);  // Checks the text against a pattern — reviewed, /Key rotated/.
  assert.match(reviewed, /Hide cleared entries/);  // Checks the text against a pattern — reviewed, /Hide cleared entries/.
});  // End the callback in audit.test.

// Defines an isolated test for an account can find its audit history before it has a server.
test('an account can find its audit history before it has a server', () => {
  const content = remediation({ servers: [], audit: [] }, undefined);  // Sets content to remediation({ servers: [], audit: [] }, undefined).
  assert.match(content, /No recorded actions/);  // Checks the text against a pattern — content, /No recorded actions/.
  assert.match(content, /id="clear-audit" disabled/);  // Checks the text against a pattern — content, /id="clear-audit" disabled/.
  // Sets shell to dashboardShell({ name: 'Student' }, 'Remediation', content).
  const shell = dashboardShell({ name: 'Student' }, 'Remediation', content);
  // Checks the text against a pattern — shell, /data-tab="Remediation" class="active" aria-current="page"/.
  assert.match(shell, /data-tab="Remediation" class="active" aria-current="page"/);
  // Checks that these values are equal — (shell.match(/<button data-tab=/g) || []).length, 7.
  assert.equal((shell.match(/<button data-tab=/g) || []).length, 7);
  assert.doesNotMatch(shell, /data-tab="Console"/);  // Requires this condition to pass — shell, /data-tab="Console"/.
});  // End the callback in audit.test.
