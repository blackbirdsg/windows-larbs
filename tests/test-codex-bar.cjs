const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../zebar/zebar-minimal-bar.html'), 'utf8');
const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const moduleStub = script.replace(/import \* as zebar from '[^']+';/, 'const zebar = {};');
new vm.Script(moduleStub);
console.log('PASS Bar JavaScript parses.');
const render = script.slice(script.indexOf('function renderCodexUsage()'), script.indexOf('function updateBluetoothAvailability()'));
function element() {
  const label = { textContent: '' };
  const classes = new Set();
  const attributes = new Map();
  const styles = new Map();
  return { label, title: '', classes, attributes, styles, querySelector: () => label,
    style: { setProperty: (name, value) => styles.set(name, value) },
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: name => attributes.delete(name),
    classList: { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) } };
}
const context = { codexUsageEl: element(), codexResetsEl: element(), codexStatus: null };
vm.createContext(context);
vm.runInContext(render, context);
function check(status, usage, resets) {
  context.codexStatus = status;
  vm.runInContext('renderCodexUsage()', context);
  assert.equal(context.codexUsageEl.label.textContent, usage);
  assert.equal(context.codexResetsEl.label.textContent, resets);
}
const fixture = { state: 'ok', timestamp: new Date().toISOString(), windows: [
  { name: 'primary', remainingPercent: 43, windowDurationMins: 10080, resetsAt: 1900000000 },
  { name: 'secondary', remainingPercent: 70, windowDurationMins: 300 },
], availableResets: 3 };
check(fixture, 'Codex 43%', 'Resets 3');
assert.equal(context.codexUsageEl.styles.get('--usage-fill'), '43%');
assert.equal(context.codexUsageEl.attributes.get('aria-valuenow'), '43');
assert.match(context.codexUsageEl.title, /Weekly: 43% remaining/);
assert.match(context.codexUsageEl.title, /5-hour: 70% remaining/);
console.log('PASS Display the limiting window, both tooltip periods, and available resets.');
check({ ...fixture, windows: [{ remainingPercent: 0 }], availableResets: 0 }, 'Codex 0%', 'Resets 0');
assert(context.codexUsageEl.classes.has('low'));
console.log('PASS Zero values display correctly and low usage is highlighted.');
check({ ...fixture, windows: [{ remainingPercent: 100 }], availableResets: null }, 'Codex 100%', 'Resets --');
console.log('PASS Unknown resets are not shown as zero.');
check({ ...fixture, timestamp: new Date(Date.now() - 360000).toISOString() }, 'Codex --', 'Resets --');
check({ ...fixture, state: 'unavailable' }, 'Codex --', 'Resets --');
check({ ...fixture, timestamp: 'invalid' }, 'Codex --', 'Resets --');
check(null, 'Codex --', 'Resets --');
assert.equal(context.codexUsageEl.styles.get('--usage-fill'), '0%');
assert(!context.codexUsageEl.attributes.has('aria-valuenow'));
console.log('PASS Stale, failed, missing, and invalid-timestamp reads do not show current values.');
check(fixture, 'Codex 43%', 'Resets 3');
assert(!context.codexUsageEl.classes.has('low'));
assert(!context.codexResetsEl.classes.has('unavailable'));
console.log('PASS Valid data restores the normal widget state.');

const now = 1795770000000;
context.Date = class extends Date { static now() { return now; } };
const daily = { ...fixture, timestamp: new Date(now).toISOString(), windows: [
  { remainingPercent: 76, windowDurationMins: 10080, resetsAt: now / 1000 + 5 * 86400 },
  { remainingPercent: 30, windowDurationMins: 300 },
], resetExpiries: [now / 1000 + 3 * 86400, now / 1000 + 86400] };
check(daily, 'Codex 76%', 'Resets 3');
assert(Math.abs(parseFloat(context.codexUsageEl.styles.get('--usage-target')) - 500 / 7) < 0.001);
assert(context.codexUsageEl.classes.has('has-weekly-target'));
assert.match(context.codexUsageEl.title, /Target now: 71.4% remaining \/ 28.6% consumed; 48.0 hours/);
assert.match(context.codexUsageEl.title, /5-hour: 30% remaining/);
assert.match(context.codexResetsEl.title, /Reset 1: expires .*\(1 day left\)/);
assert.match(context.codexResetsEl.title, /Reset 2: expires .*\(3 days left\)/);
assert.match(context.codexResetsEl.title, /Expiry unavailable for 1 reset/);
assert.match(context.codexUsageEl.attributes.get('aria-valuetext'), /pacing target 71.4%/);
console.log('PASS Weekly fill and pacing target share a scale; reset expiries are sorted with unknown dates explicit.');
for (const days of [7, 6, 5.5, 5, 4, 3, 2, 1, 0.01, 0]) {
  check({ ...daily, windows: [{ ...daily.windows[0], resetsAt: now / 1000 + days * 86400 }] }, 'Codex 76%', 'Resets 3');
  assert(Math.abs(parseFloat(context.codexUsageEl.styles.get('--usage-target')) - days * 100 / 7) < 0.001);
  assert(context.codexUsageEl.classes.has('has-weekly-target'));
}
let previousTarget = 100;
for (const elapsedHours of [1, 12, 24, 25, 36, 48, 100, 167, 168]) {
  check({ ...daily, windows: [{ ...daily.windows[0], resetsAt: now / 1000 + (168 - elapsedHours) * 3600 }] }, 'Codex 76%', 'Resets 3');
  const target = parseFloat(context.codexUsageEl.styles.get('--usage-target'));
  assert(Math.abs(target - (100 - elapsedHours * 100 / 168)) < 0.001);
  assert(target < previousTarget);
  previousTarget = target;
}
assert.match(script, /setInterval\(updateCodexUsage, 15000\)/);
for (const days of [-1, 8]) {
  check({ ...daily, windows: [{ ...daily.windows[0], resetsAt: now / 1000 + days * 86400 }] }, 'Codex 76%', 'Resets 3');
  assert(!context.codexUsageEl.classes.has('has-weekly-target'));
}
check({ ...daily, windows: [{ remainingPercent: 76, windowDurationMins: 300 }] }, 'Codex 76%', 'Resets 3');
assert(!context.codexUsageEl.classes.has('has-weekly-target'));
check({ ...daily, timestamp: new Date(now - 360000).toISOString() }, 'Codex --', 'Resets --');
assert(!context.codexUsageEl.classes.has('has-weekly-target'));
assert(!context.codexResetsEl.title.includes('expires'));
console.log('PASS Continuous hourly pacing, renewal boundaries, absent weekly quotas, and stale expiry metadata.');
check({ ...daily, availableResets: 0, resetExpiries: [now / 1000 + 86400] }, 'Codex 76%', 'Resets 0');
assert(!context.codexResetsEl.title.includes('expires'));
check({ ...daily, resetExpiries: [null, 'bad', 1e30, now / 1000 - 60] }, 'Codex 76%', 'Resets 3');
assert.match(context.codexResetsEl.title, /expired; awaiting refresh/);
assert(!context.codexResetsEl.title.includes('Invalid Date'));
console.log('PASS Zero, expired, and invalid reset expiry dates are handled safely.');
