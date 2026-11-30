import { compareInitiative, degreeOfSuccess, gridDistance } from './rules.mjs';

const $ = id => document.getElementById(id);
const storageKey = 'lantern-table-preview-pf2e-compendium-v1';
const sample = [
  { id: 'warden', name: 'Warden', side: 'party', tile: 114, hp: 24, max: 24, ac: 18, modifier: 5 },
  { id: 'scribe', name: 'Scribe', side: 'party', tile: 115, hp: 17, max: 17, ac: 16, modifier: 4 },
  { id: 'sentinel', name: 'Vault Sentinel', side: 'enemy', tile: 64, hp: 30, max: 30, ac: 18, modifier: 6 },
];
const terrain = [
  '##############',
  '##...####...##',
  '#.....##.....#',
  '#............#',
  '#..~~....~~..#',
  '#..~~....~~..#',
  '#............#',
  '#............#',
  '##....##....##',
  '##############',
].join('');
const fresh = () => ({ actors: sample, round: 0, active: null, spent: 0, map: '', mapName: '', log: [] });

function loadSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved?.actors) && Array.isArray(saved.log)) return saved;
  } catch {
    // Storage can be unavailable in a private or embedded browser.
  }
  return fresh();
}

let state = loadSession();
let selected = null;
let editing = null;
let measuring = false;
let origin = null;
let status = 'Select a token, then click an empty square to move it.';
const board = $('board');
const editor = $('actor');
const actorForm = $('actor-form');
const roll = sides => Math.floor(Math.random() * sides) + 1;
const signed = number => number < 0 ? `− ${Math.abs(number)}` : `+ ${number}`;
const order = () => state.actors.filter(actor => Number.isInteger(actor.initiative)).sort(compareInitiative);
const isWall = tile => !state.map && terrain[tile] === '#';
const emptyTile = tile => !isWall(tile) && !state.actors.some(actor => actor.tile === tile);
const sceneName = () => state.mapName || 'The Sunken Observatory';

function button(label, action) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.addEventListener('click', action);
  return element;
}

function refresh({ save = true } = {}) {
  if (save) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      status = 'Browser storage is full or unavailable. Changes are held for this visit only.';
    }
  }
  renderBoard();
  renderEncounter();
  $('log').replaceChildren(...state.log.map(message => {
    const row = document.createElement('li');
    row.textContent = message;
    return row;
  }));
  $('map-status').textContent = status;
}

function renderBoard() {
  $('scene-name').textContent = sceneName();
  $('measure').setAttribute('aria-pressed', String(measuring));
  board.style.backgroundImage = state.map ? `url("${state.map}")` : '';
  board.classList.toggle('sample', !state.map);
  for (let tile = 0; tile < 140; tile += 1) {
    const square = board.children[tile];
    const actor = state.actors.find(token => token.tile === tile);
    const terrainClass = { '#': 'wall', '~': 'water', '.': 'stone' }[terrain[tile]];
    square.className = ['tile', terrainClass, actor?.side, selected === actor?.id && 'selected',
      actor?.hp === 0 && 'down', origin === tile && 'origin'].filter(Boolean).join(' ');
    const coordinate = `Column ${tile % 14 + 1}, row ${Math.floor(tile / 14) + 1}`;
    const label = actor ? `${actor.name}, ${actor.hp}/${actor.max} HP, ${coordinate}` : coordinate;
    square.setAttribute('aria-label', label);
    square.title = label;
    if (!actor) {
      square.replaceChildren();
    } else {
      const pawn = document.createElement('span');
      pawn.className = 'pawn';
      pawn.textContent = actor.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
      square.replaceChildren(pawn);
    }
  }
}

function renderEncounter() {
  const entries = state.round ? [...order(), ...state.actors.filter(actor => !Number.isInteger(actor.initiative))] : state.actors;
  $('round').textContent = state.round ? `Round ${state.round}` : 'Setup';
  $('start').textContent = state.round ? 'End encounter' : 'Roll initiative';
  $('start').disabled = !state.actors.length;
  $('next').disabled = !state.round;
  $('initiative').replaceChildren(...entries.map(actor => {
    const row = button('', () => openActor(actor));
    row.className = 'actor-row';
    row.classList.toggle('active', actor.id === state.active);
    const name = document.createElement('strong');
    name.textContent = actor.name;
    const stats = document.createElement('span');
    stats.textContent = `${actor.hp}/${actor.max} HP · AC ${actor.ac}${Number.isInteger(actor.initiative) ? ` · ${actor.initiative}` : ''}`;
    row.append(name, stats);
    return row;
  }));
  const actions = $('actions');
  actions.hidden = !state.round;
  $('remaining').textContent = `${3 - state.spent} / 3 actions`;
  $('spend').disabled = state.spent === 3;
  $('undo').disabled = state.spent === 0;
}

function clickSquare(tile) {
  const actor = state.actors.find(token => token.tile === tile);
  if (measuring) {
    status = origin === null ? 'Choose the destination square.' : `Grid distance: ${gridDistance(origin, tile)} ft.`;
    origin = origin === null ? tile : null;
  } else if (actor) {
    selected = actor.id;
    status = `${actor.name} selected. Click an empty square to move, or open the token from the encounter list to edit it.`;
  } else if (selected && emptyTile(tile)) {
    const token = state.actors.find(entry => entry.id === selected);
    status = `${token.name} moved ${gridDistance(token.tile, tile)} ft by grid distance.`;
    token.tile = tile;
    refresh();
    return;
  } else if (selected) {
    status = 'Choose an open square.';
  }
  refresh({ save: false });
}

function openActor(actor) {
  const tile = Array.from({ length: 140 }, (_, index) => index).find(emptyTile);
  if (!actor && tile === undefined) {
    status = 'The map is full.';
    refresh({ save: false });
    return;
  }
  editing = actor ?? { id: crypto.randomUUID(), tile, name: '', side: 'party', hp: 20, max: 20, ac: 16, modifier: 0 };
  $('actor-title').textContent = actor ? 'Edit token' : 'Add token';
  $('delete').hidden = !actor;
  for (const name of ['name', 'side', 'hp', 'max', 'ac', 'modifier', 'initiative']) {
    actorForm.elements.namedItem(name).value = editing[name] ?? '';
  }
  actorForm.elements.namedItem('name').setCustomValidity('');
  editor.showModal();
}

actorForm.elements.namedItem('name').addEventListener('input', event => event.target.setCustomValidity(''));
actorForm.addEventListener('submit', event => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(actorForm));
  const name = values.name.trim();
  if (!name) {
    const input = actorForm.elements.namedItem('name');
    input.setCustomValidity('Enter a token name.');
    input.reportValidity();
    return;
  }
  const actor = { ...editing, name, side: values.side, hp: Math.min(+values.hp, +values.max),
    max: +values.max, ac: +values.ac, modifier: +values.modifier };
  if (values.initiative !== '') actor.initiative = +values.initiative;
  else if (state.round) actor.initiative = editing.initiative ?? roll(20) + actor.modifier;
  else delete actor.initiative;
  state.actors = state.actors.some(entry => entry.id === actor.id)
    ? state.actors.map(entry => entry.id === actor.id ? actor : entry)
    : [...state.actors, actor];
  selected = actor.id;
  editor.close();
  refresh();
});

$('add').onclick = () => openActor(null);
$('cancel').onclick = () => editor.close();
$('delete').onclick = () => {
  const roster = order();
  const index = roster.findIndex(actor => actor.id === editing.id);
  state.actors = state.actors.filter(actor => actor.id !== editing.id);
  if (selected === editing.id) selected = null;
  if (state.active === editing.id) {
    state.active = roster[index + 1]?.id ?? order()[0]?.id ?? null;
    state.spent = 0;
    if (!state.active) state.round = 0;
    else if (index === roster.length - 1) state.round += 1;
  }
  editor.close();
  refresh();
};

function addLog(message) {
  state.log = [message, ...state.log].slice(0, 30);
  refresh();
}

$('start').onclick = () => {
  state.spent = 0;
  if (state.round) {
    state.round = 0;
    state.active = null;
    for (const actor of state.actors) delete actor.initiative;
    refresh();
    return;
  }
  const results = state.actors.map(actor => {
    if (Number.isInteger(actor.initiative)) return `${actor.name} ${actor.initiative} (set)`;
    const die = roll(20);
    actor.initiative = die + actor.modifier;
    return `${actor.name} ${actor.initiative} (${die} ${signed(actor.modifier)})`;
  });
  state.round = 1;
  state.active = order()[0].id;
  addLog(`Initiative · ${results.join(' · ')}`);
};

$('next').onclick = () => {
  const roster = order();
  const index = roster.findIndex(actor => actor.id === state.active);
  const next = (index + 1) % roster.length;
  if (next === 0) state.round += 1;
  state.active = roster[next].id;
  state.spent = 0;
  refresh();
};
$('spend').onclick = () => { state.spent += 1; refresh(); };
$('undo').onclick = () => { state.spent -= 1; refresh(); };

$('measure').onclick = () => {
  measuring = !measuring;
  origin = null;
  status = measuring ? 'Choose the starting square.' : 'Select a token, then click an empty square to move it.';
  refresh({ save: false });
};

$('check').addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const die = roll(20);
  const modifier = Number(data.get('modifier'));
  const dc = data.get('dc');
  const outcome = dc === '' ? '' : ` · DC ${dc} · ${degreeOfSuccess(die, modifier, Number(dc))}`;
  addLog(`d20 (${die}) ${signed(modifier)} = ${die + modifier}${outcome}`);
});

$('map-file').addEventListener('change', async event => {
  const file = event.currentTarget.files[0];
  event.currentTarget.value = '';
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2_000_000) {
    status = 'Choose a PNG, JPEG, or WebP map under 2 MB.';
    refresh({ save: false });
    return;
  }
  const reader = new FileReader();
  reader.addEventListener('load', () => {
    const image = new Image();
    image.onload = () => {
      state.map = reader.result;
      state.mapName = file.name.replace(/\.[^.]+$/, '');
      status = 'Map imported. The grid uses 14 columns and 10 rows.';
      refresh();
    };
    image.onerror = () => {
      status = 'The selected image could not be opened.';
      refresh({ save: false });
    };
    image.src = reader.result;
  });
  reader.onerror = () => {
    status = 'The selected file could not be read.';
    refresh({ save: false });
  };
  reader.readAsDataURL(file);
});

for (let tile = 0; tile < 140; tile += 1) board.append(button('', () => clickSquare(tile)));
for (const sides of [4, 6, 8, 10, 12, 20, 100]) {
  $('dice').append(button(`d${sides}`, () => addLog(`d${sides} → ${roll(sides)}`)));
}
refresh({ save: false });
