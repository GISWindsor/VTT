const $ = id => document.getElementById(id);
const login = $('login');
const editor = $('editor');
const form = $('edit-form');
const status = $('status');
const map = $('map');
let key = sessionStorage.getItem('lantern-campaign-key') || '';
let current = null;
let preview = null;
let pinMode = false;
let marker = null;
let refreshInProgress = false;

function button(text, action) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = text;
  node.onclick = async () => {
    try { await action(); } catch (error) { status.textContent = error.message; }
  };
  return node;
}

async function request(path, data) {
  const response = await fetch('/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  });
  const payload = await response.json();
  if (!response.ok) throw Object.assign(new Error(payload.error), { status: response.status });
  return payload;
}

function selectedScene() {
  return current.entries.find(entry => entry.id === (preview || current.active));
}

function render() {
  login.hidden = Boolean(current);
  $('workspace').hidden = !current;
  $('account').replaceChildren();
  if (!current) {
    $('controls').replaceChildren();
    $('records').replaceChildren();
    map.replaceChildren();
    $('pin-note').textContent = '';
    return;
  }
  const { user, entries } = current;
  const account = document.createElement('span');
  account.textContent = user.name + (user.gm ? ' · Game Master ' : ' · Player ');
  $('account').append(account, button('Sign out', signOut));
  const controls = $('controls');
  controls.replaceChildren(button('New character', () => edit({ kind: 'sheet' })));
  if (user.gm) controls.append(
    button('New scene', () => edit({ kind: 'scene' })),
    button('New GM note', () => edit({ kind: 'note' })),
    button('New NPC', () => edit({ kind: 'npc' })),
    button('Invite player', invite),
  );
  $('records').replaceChildren();
  for (const [kind, title] of [['scene','Scenes'], ['sheet','Player characters'], ['npc','NPCs'], ['note','GM notes']]) {
    const list = entries.filter(entry => entry.kind === kind);
    if (!list.length || !user.gm && kind === 'scene') continue;
    const heading = document.createElement('h3');
    heading.textContent = title;
    $('records').append(heading, ...list.map(entry => button(entry.name, () => {
      if (entry.kind !== 'scene') return edit(entry);
      preview = entry.id;
      pinMode = false;
      marker = null;
      render();
    })));
  }
  const scene = selectedScene();
  $('scene-name').textContent = scene?.name || 'No active scene';
  map.replaceChildren();
  $('pin-note').textContent = '';
  if (!scene) return;
  if (scene.image) {
    const image = document.createElement('img');
    image.src = scene.image;
    image.alt = scene.name;
    map.append(image);
  }
  if (marker) {
    const pin = scene.pins.find(entry => entry.id === marker);
    if (pin) $('pin-note').textContent = pin.title + '\n' + pin.notes;
  }
  for (const pin of scene.pins) {
    const node = button('◆', () => {
      marker = pin.id;
      if (user.gm) editPin(scene, pin);
      $('pin-note').textContent = pin.title + '\n' + pin.notes;
    });
    node.className = 'pin';
    node.title = pin.title;
    node.setAttribute('aria-label', pin.title);
    node.style.left = (pin.x * 100) + '%';
    node.style.top = (pin.y * 100) + '%';
    map.append(node);
  }
  if (user.gm) controls.append(
    button('Edit scene', () => edit(scene)),
    button(scene.id === current.active ? 'Scene is live' : 'Show scene to players', async () => {
      if (scene.id === current.active) return;
      await request('activate', { id: scene.id });
      await refresh();
    }),
    button(pinMode ? 'Cancel placing pin' : 'Place map pin', () => {
      pinMode = !pinMode;
      status.textContent = pinMode ? 'Select a location on the map.' : '';
      render();
    }),
  );
}

function signOut() {
  editor.close();
  sessionStorage.removeItem('lantern-campaign-key');
  key = '';
  current = null;
  preview = null;
  marker = null;
  pinMode = false;
  status.textContent = '';
  render();
}

async function refresh() {
  const sentKey = key;
  const next = await request('state');
  if (key !== sentKey) return;
  const changed = JSON.stringify(next) !== JSON.stringify(current);
  current = next;
  if (changed) render();
}

login.onsubmit = async event => {
  event.preventDefault();
  key = new FormData(login).get('access').trim();
  try {
    await refresh();
    sessionStorage.setItem('lantern-campaign-key', key);
    login.reset();
    status.textContent = '';
  } catch (error) {
    key = '';
    status.textContent = error.message;
  }
};

function field(name, label, value, type = 'text') {
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
  if (type !== 'textarea') input.type = type;
  input.name = name;
  if (type === 'checkbox') input.checked = Boolean(value);
  else if (type !== 'file') input.value = value ?? '';
  else input.accept = 'image/png,image/jpeg,image/webp';
  wrapper.append(input);
  return wrapper;
}

function showForm(title, fields, submit, extras = []) {
  const heading = document.createElement('h2');
  heading.textContent = title;
  const actions = document.createElement('div');
  actions.className = 'actions';
  const save = document.createElement('button');
  save.textContent = 'Save';
  actions.append(button('Cancel', () => editor.close()), ...extras, save);
  const errorText = document.createElement('p');
  errorText.setAttribute('role', 'status');
  form.replaceChildren(heading, ...fields, actions, errorText);
  form.onsubmit = async event => {
    event.preventDefault();
    save.disabled = true;
    try {
      await submit(new FormData(form));
      editor.close();
    } catch (error) {
      errorText.textContent = error.message;
    } finally { save.disabled = false; }
  };
  editor.showModal();
}

async function imageData(file) {
  if (!file?.size) return null;
  if (file.size > 2_000_000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a PNG, JPEG, or WebP map under 2 MB.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read the map.'));
    reader.readAsDataURL(file);
  });
}

function edit(entry) {
  const fields = [field('name', 'Name', entry.name)];
  const sheet = entry.kind === 'npc' || entry.kind === 'sheet';
  if (entry.kind === 'scene') fields.push(field('file', 'Map image', '', 'file'));
  if (sheet) fields.push(
    field('ancestry','Ancestry',entry.ancestry), field('heritage','Heritage',entry.heritage),
    field('class','Class or role',entry.class), field('background','Background',entry.background),
    field('level','Level',entry.level ?? 1,'number'), field('ac','Armor Class',entry.ac ?? 15,'number'),
    field('hp','Current HP',entry.hp ?? 15,'number'), field('max','Maximum HP',entry.max ?? 15,'number'),
    field('stats','Modifiers, actions, spells, and equipment',entry.stats,'textarea'),
  );
  if (entry.kind !== 'scene') fields.push(field('notes','Notes',entry.notes,'textarea'));
  showForm({ scene:'Scene', sheet:'Character sheet', npc:'NPC sheet', note:'GM note' }[entry.kind], fields, async data => {
    const values = Object.fromEntries(data);
    if (entry.kind === 'scene') {
      values.image = await imageData(data.get('file')) ?? entry.image ?? '';
      delete values.file;
    }
    if (sheet) for (const name of ['level', 'ac', 'hp', 'max']) values[name] = Number(values[name]);
    const saved = await request('save', { ...entry, ...values });
    if (entry.kind === 'scene') preview = saved.id;
    await refresh();
  });
}

function editPin(scene, pin) {
  async function savePin(pins) {
    await request('save', { ...scene, pins });
    pinMode = false;
    await refresh();
  }
  const otherPins = scene.pins.filter(entry => entry.id !== pin.id);
  const extras = pin.id ? [button('Remove pin', async () => { await savePin(otherPins); editor.close(); })] : [];
  showForm('Map pin', [
    field('title', 'Title', pin.title), field('notes', 'Notes', pin.notes, 'textarea'),
    field('shared', 'Visible to players', pin.shared, 'checkbox'),
  ], data => savePin([...otherPins, { ...pin, title: data.get('title'), notes: data.get('notes'), shared: data.has('shared') }]), extras);
}

map.onclick = event => {
  if (!current?.user.gm || !pinMode || event.target.closest('button')) return;
  const scene = selectedScene();
  if (!scene) return;
  const bounds = map.getBoundingClientRect();
  editPin(scene, { x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height });
};

function invite() {
  showForm('Invite player', [field('name', 'Player display name')], async data => {
    const { access } = await request('invite', { name: data.get('name') });
    status.textContent = 'Send this private access code to ' + data.get('name') + ' along with the campaign URL: ' + access;
  });
}

setInterval(async () => {
  if (!key || editor.open || refreshInProgress) return;
  refreshInProgress = true;
  try { await refresh(); } catch (error) {
    if (error.status === 401) signOut();
    status.textContent = error.message;
  } finally { refreshInProgress = false; }
}, 3000);
if (key) refresh().catch(error => { signOut(); status.textContent = error.message; });
