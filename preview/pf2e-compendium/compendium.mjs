const storageKey = 'lantern-compendium-preview-pf2e-compendium-v1';
const types = {
  ancestry: 'Ancestries', heritage: 'Heritages', background: 'Backgrounds', class: 'Classes',
  feat: 'Feats', spell: 'Spells', item: 'Equipment', creature: 'Creatures', hazard: 'Hazards',
  action: 'Actions', condition: 'Conditions', rule: 'Rules',
};

const $ = id => document.getElementById(id);
let packs = [];
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (Array.isArray(saved)) packs = saved.map(validatePack);
} catch {
  $('pack-status').textContent = 'Saved compendium packs could not be loaded.';
}

function requireText(value, label, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new Error(`${label} must contain 1–${maxLength} characters.`);
  }
  return value.trim();
}

function validatePack(input) {
  if (input?.version !== 1 || !Array.isArray(input.entries) || !input.entries.length) {
    throw new Error('Use a version 1 pack with at least one entry.');
  }
  return {
    version: 1,
    id: requireText(input.id, 'Pack ID', 100),
    name: requireText(input.name, 'Pack name', 120),
    source: requireText(input.source, 'Pack source', 240),
    entries: input.entries.map((entry, index) => {
      const label = `Entry ${index + 1}`;
      if (!Object.hasOwn(types, entry?.type)) throw new Error(`${label} has an unknown category.`);
      if (entry.level != null && !Number.isInteger(entry.level)) throw new Error(`${label} has an invalid level.`);
      return {
        name: requireText(entry.name, `${label} name`, 120),
        type: entry.type,
        text: requireText(entry.text, `${label} text`, 20000),
        level: entry.level ?? null,
      };
    }),
  };
}

for (const [value, label] of Object.entries(types)) $('pack-type').append(new Option(label, value));

function render() {
  const query = $('pack-search').value.trim().toLocaleLowerCase();
  const type = $('pack-type').value;
  const matches = packs.flatMap(pack => pack.entries.map(entry => ({ pack, entry })))
    .filter(({pack, entry}) => (!type || entry.type === type) &&
      [entry.name, entry.text, pack.name, pack.source].some(value => value.toLocaleLowerCase().includes(query)))
    .sort((a, b) => a.entry.name.localeCompare(b.entry.name));
  const limit = 100;
  $('pack-count').textContent = packs.length
    ? `${Math.min(matches.length, limit)} of ${matches.length} matching entries`
    : 'Import a pack to add materials to this browser.';
  $('pack-results').replaceChildren(...matches.slice(0, limit).map(({pack, entry}) => {
    const row = document.createElement('li');
    const details = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = entry.name;
    const meta = document.createElement('small');
    meta.textContent = [types[entry.type], entry.level == null ? '' : `Level ${entry.level}`, pack.name, pack.source]
      .filter(Boolean).join(' · ');
    const text = document.createElement('p');
    text.textContent = entry.text;
    details.append(title, meta, text);
    row.append(details);
    return row;
  }));
}

$('open-compendium').onclick = () => { render(); $('compendium').showModal(); };
$('close-compendium').onclick = () => $('compendium').close();
$('pack-search').oninput = render;
$('pack-type').onchange = render;
$('pack-file').onchange = async event => {
  const file = event.currentTarget.files[0];
  event.currentTarget.value = '';
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error('Choose a JSON pack under 2 MB.');
    const pack = validatePack(JSON.parse(await file.text()));
    const updated = [...packs.filter(saved => saved.id !== pack.id), pack];
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      throw new Error('Browser storage is full or unavailable. The pack was not added.');
    }
    packs = updated;
    $('pack-status').textContent = `Loaded ${pack.entries.length} entries from ${pack.name}.`;
    $('pack-search').value = '';
    $('pack-type').value = '';
    render();
  } catch (error) {
    $('pack-status').textContent = `Import failed. ${error.message}`;
  }
};
