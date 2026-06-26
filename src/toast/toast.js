// Read the dose payload passed in via the loadFile query string.
const params = new URLSearchParams(location.search);
let dose = {};
try {
  dose = JSON.parse(params.get('data') || '{}');
} catch (_) {
  dose = {};
}

document.getElementById('name').textContent = dose.name || 'Reminder';
document.getElementById('time').textContent = dose.time || '';
const doseEl = document.getElementById('dose');
if (dose.dose) {
  doseEl.textContent = dose.dose;
} else {
  // No dose to show — remove the row entirely so it leaves no blank gap.
  doseEl.remove();
}

function send(action) {
  window.remindme.action({ key: dose.key, name: dose.name, action });
}

document.getElementById('taken').addEventListener('click', () => send('taken'));
document.getElementById('snooze').addEventListener('click', () => send('snooze'));
