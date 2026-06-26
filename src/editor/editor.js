// Schedule editor renderer. No Node access — talks to the main process only via
// the sandboxed `window.remindme` bridge. Builds the DOM with createElement/
// textContent (never innerHTML) so medication names can't inject markup.

const DAYS = [
  { code: 'sun', label: 'Su' },
  { code: 'mon', label: 'Mo' },
  { code: 'tue', label: 'Tu' },
  { code: 'wed', label: 'We' },
  { code: 'thu', label: 'Th' },
  { code: 'fri', label: 'Fr' },
  { code: 'sat', label: 'Sa' },
];

const listEl = document.getElementById('list');
const statusEl = document.getElementById('status');

function el(tag, props, children) {
  const node = document.createElement(tag);
  if (props) Object.assign(node, props);
  for (const c of [].concat(children || [])) {
    if (c == null) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

function timeRow(value) {
  const input = el('input', { type: 'time', className: 'time-input', value: value || '08:00' });
  const remove = el('button', {
    type: 'button',
    className: 'icon-btn',
    title: 'Remove time',
    textContent: '×',
  });
  const row = el('div', { className: 'time-row' }, [input, remove]);
  remove.addEventListener('click', () => row.remove());
  return row;
}

function medCard(med) {
  med = med || {};
  const card = el('div', { className: 'med-card' });
  card.dataset.id = med.id || '';

  const name = el('input', {
    type: 'text',
    className: 'name-input',
    placeholder: 'Medication name',
    value: med.name || '',
    maxLength: 80,
  });
  const dose = el('input', {
    type: 'text',
    className: 'dose-input',
    placeholder: 'Detail (optional)',
    value: med.dose || '',
    maxLength: 40,
  });

  const times = el('div', { className: 'times' });
  const initialTimes = Array.isArray(med.times) && med.times.length ? med.times : ['08:00'];
  initialTimes.forEach((t) => times.appendChild(timeRow(t)));
  const addTime = el('button', { type: 'button', className: 'small-btn', textContent: '+ time' });
  addTime.addEventListener('click', () => times.appendChild(timeRow('12:00')));

  const dayHint = el('span', { className: 'day-hint' });
  const dayWrap = el('div', { className: 'days' });
  function refreshHint() {
    const count = dayWrap.querySelectorAll('.day.active').length;
    dayHint.textContent = count === 0 || count === 7 ? 'Every day' : '';
  }
  const activeDays = new Set(
    Array.isArray(med.days) && med.days.length ? med.days : DAYS.map((d) => d.code)
  );
  DAYS.forEach((d) => {
    const btn = el('button', {
      type: 'button',
      className: 'day' + (activeDays.has(d.code) ? ' active' : ''),
      textContent: d.label,
    });
    btn.dataset.day = d.code;
    btn.addEventListener('click', () => {
      btn.classList.toggle('active');
      refreshHint();
    });
    dayWrap.appendChild(btn);
  });

  const enabled = el('input', { type: 'checkbox', className: 'enabled-input' });
  enabled.checked = med.enabled !== false;
  const enabledLabel = el('label', { className: 'enabled' }, [enabled, el('span', null, 'Enabled')]);

  const del = el('button', { type: 'button', className: 'danger-btn', textContent: 'Delete' });
  del.addEventListener('click', () => {
    card.remove();
    clearStatus();
  });

  card.appendChild(name);
  card.appendChild(dose);
  card.appendChild(el('div', { className: 'label' }, ['Times']));
  card.appendChild(times);
  card.appendChild(addTime);
  card.appendChild(el('div', { className: 'label' }, ['Days', dayHint]));
  card.appendChild(dayWrap);
  card.appendChild(el('div', { className: 'card-footer' }, [enabledLabel, del]));
  refreshHint();
  return card;
}

function collect() {
  const meds = [];
  for (const card of listEl.querySelectorAll('.med-card')) {
    const activeDays = [...card.querySelectorAll('.day.active')].map((b) => b.dataset.day);
    meds.push({
      id: card.dataset.id || undefined,
      name: card.querySelector('.name-input').value,
      dose: card.querySelector('.dose-input').value,
      times: [...card.querySelectorAll('.time-input')].map((i) => i.value).filter(Boolean),
      days: activeDays.length === 7 ? [] : activeDays,
      enabled: card.querySelector('.enabled-input').checked,
    });
  }
  return meds;
}

function setStatus(text, kind) {
  statusEl.textContent = text;
  statusEl.className = 'status' + (kind ? ' ' + kind : '');
}

function clearStatus() {
  setStatus('', '');
}

async function save() {
  setStatus('Saving…', '');
  let result;
  try {
    result = await window.remindme.saveSchedule(collect());
  } catch (err) {
    setStatus('Save failed', 'err');
    return;
  }
  if (result && result.ok) {
    setStatus('Saved ✓', 'ok');
  } else {
    setStatus((result && result.error) || 'Save failed', 'err');
  }
}

document.getElementById('add').addEventListener('click', () => {
  listEl.appendChild(medCard({}));
  clearStatus();
});
document.getElementById('save').addEventListener('click', save);

(async function init() {
  let meds = [];
  try {
    meds = await window.remindme.getSchedule();
  } catch (err) {
    meds = [];
  }
  if (Array.isArray(meds) && meds.length) {
    meds.forEach((m) => listEl.appendChild(medCard(m)));
  } else {
    listEl.appendChild(medCard({}));
  }
})();
