import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SFX } from './audio.js';
import { createTextures, createMaterials, AssetBank } from './assets.js';
import { FirstPersonRig } from './hands.js';
import {
  FLOOR_H, TOTAL_FLOORS, FLOOR_META, ITEM_INFO, MAGIC_SPELLS, getSpellPower,
  OPENING_BEATS, ENDING_BEATS, HINTS_PER_DECADE, RIFLE_MAX_AMMO
} from './story.js';
import { MansionWorld, stepWorldPhysics, checkWorldLOS } from './world.js';

const SAVE_KEY = 'mansion_rebuilt20_v3';
const isAuto = !!navigator.webdriver;
const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

const state = {
  started: false, paused: false, modalOpen: false, victory: false,
  cutsceneMode: null, cutsceneReady: false, cutsceneT: 0, cutsceneFloor: 0, narrationDone: false,
  smokePhase: 0, perfMode: isTouch ? 'fps120' : 'balanced',
  fov: 84, touchSens: 1.5, sensitivity: 1.0, touchMode: isTouch,
  currentFloor: 0, returnPendingFromFloor: null,
  shadowRealm: false, shadowTimer: 0, silentTimer: 0, windTimer: 0, truthTimer: 0, shieldTimer: 0,
  selectedSpell: null, spellCooldowns: {},
  hiding: false, savedHidePos: new THREE.Vector3(),
  hintsUsedFirst10: 0, hintsUsedSecond10: 0,
  ammo: 0, inventory: new Set(), collectedCrystals: new Set(), collectedAmmoFloors: new Set(),
  unlockedSpells: new Set(), notes: [],
  leftEquip: 'none', rightEquip: 'none',
  keys: {}, pos: new THREE.Vector3(0, 0, 12.2), velY: 0, grounded: true, justLanded: false,
  yaw: 0, pitch: 0, crouch: false,
  noise: 0, stepCd: 0, mapFloorView: 0,
  safeDigits: [0, 0, 0], safeAnswer: 374, safeCb: null,
  floorSnapshot: null
};

const canvas = document.getElementById('glcanvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x141114);
scene.fog = new THREE.FogExp2(0x141114, 0.015);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(state.fov, window.innerWidth / window.innerHeight, 0.08, 130);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.28, 0.5, 0.88));
composer.addPass(new OutputPass());

const hemiLight = new THREE.HemisphereLight(0xffe6bd, 0x5c4333, 1.65);
scene.add(hemiLight);
const dirLight = new THREE.DirectionalLight(0xffe6be, 0.95);
dirLight.position.set(8, 14, 10); scene.add(dirLight);

const T = createTextures();
const M = createMaterials(T);
const bank = new AssetBank(T, M);
const fpHands = new FirstPersonRig(M);
camera.add(fpHands.root);
scene.add(camera);

let exteriorGroup = null, exteriorActors = {}, filmGroup = null, filmActors = {}, laylaObj = null;

function applyPerfMode(mode) {
  state.perfMode = mode;
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(mode === 'fps120' ? Math.min(1.0, dpr * 0.78) : Math.min(1.5, dpr));
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  scene.environmentIntensity = mode === 'fps120' ? 0.35 : 0.6;
  for (const [id, m] of [['btnMode120', 'fps120'], ['btnModeBalanced', 'balanced'], ['btnModeCine', 'cine']]) {
    document.getElementById(id).classList.toggle('active', mode === m);
  }
}
applyPerfMode(state.perfMode);

let toastTimer = 0;
function showToast(msg, dur = 3.8) { const el = document.getElementById('toast'); el.textContent = msg; el.style.display = 'block'; toastTimer = dur; }

function getHintsRemaining() {
  const used = state.currentFloor < 10 ? state.hintsUsedFirst10 : state.hintsUsedSecond10;
  return Math.max(0, HINTS_PER_DECADE - used);
}

function updateSkillWidget() {
  const widget = document.getElementById('skillWidget');
  const castBtn = document.getElementById('btnCastSkill');
  const cycleBtn = document.getElementById('btnCycleSkill');
  widget.classList.toggle('active', state.started && !state.cutsceneMode && state.smokePhase <= 0 && !state.modalOpen);

  const unlocked = [...state.unlockedSpells];
  if (!unlocked.length) {
    castBtn.className = 'locked';
    castBtn.textContent = '🔒 ابحث عن كتاب السحر';
    cycleBtn.style.display = 'none';
    return;
  }
  cycleBtn.style.display = unlocked.length > 1 ? 'inline-flex' : 'none';
  if (!state.selectedSpell || !state.unlockedSpells.has(state.selectedSpell)) state.selectedSpell = unlocked[0];
  const sp = MAGIC_SPELLS[state.selectedSpell];
  const pwr = getSpellPower(sp.id, state.collectedCrystals.size);
  const cd = state.spellCooldowns[sp.id] || 0;
  castBtn.className = cd > 0 ? 'cd' : '';
  castBtn.textContent = `${sp.icon} ${sp.name} (${['I','II','III'][pwr.tier - 1]})` + (cd > 0 ? ` ${Math.ceil(cd)}s` : ' [Q]');
}

function cycleSelectedSpell() {
  const unlocked = [...state.unlockedSpells]; if (unlocked.length < 2) return;
  const idx = (unlocked.indexOf(state.selectedSpell) + 1) % unlocked.length;
  state.selectedSpell = unlocked[idx];
  SFX.click(); updateSkillWidget();
  showToast(`المهارة المختارة: ${MAGIC_SPELLS[state.selectedSpell].icon} ${MAGIC_SPELLS[state.selectedSpell].name}`);
}

function updateTopHUD() {
  const crystals = state.collectedCrystals.size;
  const tier = crystals >= 8 ? 'III' : (crystals >= 4 ? 'II' : 'I');
  document.getElementById('valFloor').textContent = `ط ${state.currentFloor + 1}/20`;
  document.getElementById('valCrystals').textContent = `💠 ${crystals}`;
  document.getElementById('lblBag').textContent = String(state.inventory.size);
  document.getElementById('lblNotes').textContent = String(state.notes.length);
  document.getElementById('cubeStatusText').textContent = `💠 البلورات: ${crystals} (مستوى التعاويذ الحالي: ${tier})`;
  document.getElementById('btnHintMenu').textContent = `💡 تلميح (${getHintsRemaining()}/${HINTS_PER_DECADE})`;

  const ammoPill = document.getElementById('valAmmo');
  if (state.inventory.has('RIFLE')) { ammoPill.style.display = 'inline-flex'; ammoPill.textContent = `🔫 ${state.ammo}/${RIFLE_MAX_AMMO}`; }
  else ammoPill.style.display = 'none';
  document.getElementById('tFire').style.display = state.rightEquip === 'RIFLE' ? 'block' : 'none';

  const shBarWrap = document.getElementById('shadowBarWrap');
  if (state.shadowRealm) {
    const pwr = getSpellPower('SHADOW', crystals);
    shBarWrap.style.display = 'block';
    document.getElementById('shadowBar').style.width = `${(state.shadowTimer / pwr.dur) * 100}%`;
  } else shBarWrap.style.display = 'none';
  updateSkillWidget();
}

function captureFloorSnapshot() {
  state.floorSnapshot = {
    ammo: state.ammo, inv: [...state.inventory], crystals: [...state.collectedCrystals],
    ammoFl: [...state.collectedAmmoFloors], spells: [...state.unlockedSpells],
    notes: JSON.parse(JSON.stringify(state.notes)),
    left: state.leftEquip, right: state.rightEquip,
    h1: state.hintsUsedFirst10, h2: state.hintsUsedSecond10
  };
}

function restoreFloorSnapshot() {
  const s = state.floorSnapshot; if (!s) return;
  state.ammo = s.ammo; state.inventory = new Set(s.inv);
  state.collectedCrystals = new Set(s.crystals); state.collectedAmmoFloors = new Set(s.ammoFl);
  state.unlockedSpells = new Set(s.spells); state.notes = JSON.parse(JSON.stringify(s.notes));
  state.leftEquip = s.left; state.rightEquip = s.right;
  state.hintsUsedFirst10 = s.h1; state.hintsUsedSecond10 = s.h2;
  fpHands.setEquip('left', s.left, bank); fpHands.setEquip('right', s.right, bank);
}

function saveGame() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      f: state.currentFloor, ammo: state.ammo, inv: [...state.inventory],
      crystals: [...state.collectedCrystals], ammoFl: [...state.collectedAmmoFloors],
      spells: [...state.unlockedSpells], notes: state.notes,
      l: state.leftEquip, r: state.rightEquip, h1: state.hintsUsedFirst10, h2: state.hintsUsedSecond10
    }));
  } catch {}
}

function loadGame() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (!d) return false;
    state.currentFloor = Math.max(0, Math.min(TOTAL_FLOORS - 1, d.f || 0));
    state.ammo = d.ammo || 0; state.inventory = new Set(d.inv || []);
    state.collectedCrystals = new Set(d.crystals || []); state.collectedAmmoFloors = new Set(d.ammoFl || []);
    state.unlockedSpells = new Set(d.spells || []); state.notes = Array.isArray(d.notes) ? d.notes : [];
    state.hintsUsedFirst10 = d.h1 || 0; state.hintsUsedSecond10 = d.h2 || 0;
    state.leftEquip = d.l || 'none'; state.rightEquip = d.r || 'none';
    fpHands.setEquip('left', state.leftEquip, bank); fpHands.setEquip('right', state.rightEquip, bank);
    return true;
  } catch { return false; }
}

let world;
const cb = {
  click: () => SFX.click(), gear: () => SFX.gear(),
  error: (m) => { SFX.error(); showToast(m); }, showToast,
  onDrawerOpen: () => { SFX.drawer(); fpHands.playGrab(); },
  showReadableNote: (title, body) => {
    if (!state.notes.some(n => n.title === title && n.body === body)) state.notes.push({ title, body });
    state.modalOpen = true; safeExitLock(); syncTouchUI(); updateTopHUD(); saveGame();
    document.getElementById('noteTitle').textContent = title;
    document.getElementById('noteBody').textContent = body;
    document.getElementById('noteOverlay').classList.remove('hidden');
  },
  onLearnSpell: (spellId) => {
    const sp = MAGIC_SPELLS[spellId];
    state.selectedSpell = spellId;
    SFX.castAnimeSpell(spellId, sp.jp); fpHands.playSpellCast(sp.col);
    showToast(`📖 تعلّمت تقنية ${sp.name} (${sp.jp})! اضغط [Q] للتفعيل أو [R] للتبديل.`, 5.5);
    updateTopHUD(); saveGame();
  },
  onPickupItem: (id, msg) => { SFX.pickup(); fpHands.playGrab(); if (msg) showToast(msg, 5.0); updateTopHUD(); saveGame(); },
  onCollectCrystal: () => { SFX.solve(); fpHands.playGrab(); updateTopHUD(); saveGame(); },
  onCollectAmmo: (cnt) => {
    SFX.pickup(); fpHands.playGrab();
    state.ammo = Math.min(RIFLE_MAX_AMMO, state.ammo + cnt);
    showToast(`📦 ذخيرة بندقية: ${state.ammo}/${RIFLE_MAX_AMMO} رصاصات.`, 4.5);
    updateTopHUD(); saveGame();
  },
  toggleHide: (wx, wz, ry) => {
    SFX.drawer(); fpHands.playGrab();
    if (!state.hiding) {
      state.hiding = true; state.savedHidePos.copy(state.pos);
      state.pos.set(wx + Math.sin(ry) * 0.56, state.currentFloor * FLOOR_H, wz + Math.cos(ry) * 0.56);
      state.yaw = ry + Math.PI; state.pitch = -0.04;
      document.getElementById('peekSlits').classList.add('active');
      showToast('أنت الآن مختبئ — تراقب الغرفة عبر فتحة الرؤية! [E] للخروج.');
    } else {
      state.hiding = false; state.pos.copy(state.savedHidePos);
      document.getElementById('peekSlits').classList.remove('active');
    }
  },
  unlockFloor: (idx) => {
    SFX.solve();
    if (idx === TOTAL_FLOORS - 1) { saveGame(); startEndingCutscene(); return; }
    triggerSleepSmokeAndFilm(idx, idx + 1);
  },
  openSafe: (ans, onSuccess) => {
    state.safeAnswer = ans; state.safeCb = onSuccess; state.safeDigits = [0, 0, 0]; state.modalOpen = true; safeExitLock();
    renderSafeDigits(); document.getElementById('safeOverlay').classList.remove('hidden');
  },
  onSpecialCreature20: () => { state.modalOpen = true; safeExitLock(); document.getElementById('creatureOverlay').classList.remove('hidden'); },
  onRifleRecoveredReturn: () => {
    const ret = state.returnPendingFromFloor; state.returnPendingFromFloor = null;
    if (ret !== null) {
      showToast('أخذت البندقية! يعيدك الدخان فوراً للطابق 20...', 4.0);
      setTimeout(() => triggerSleepSmokeAndFilm(4, ret, true), 1100);
    }
  }
};
world = new MansionWorld(scene, bank, state, cb);

function enterCurrentFloor(f, skipSnapshot = false, skipSave = false) {
  state.currentFloor = f; state.hiding = false;
  document.getElementById('peekSlits').classList.remove('active');
  hoveredObj = null; document.getElementById('prompt').style.display = 'none';
  if (state.shadowRealm) setShadowRealm(false);
  state.spellCooldowns = {};
  const fl = world.ensureOnlyFloor(f);
  const spawnZ = (fl?.bp.hd || 14) - 2.2;
  state.pos.set(0, f * FLOOR_H, spawnZ); state.velY = 0; state.grounded = true;
  state.yaw = 0; state.pitch = 0;
  camera.position.set(state.pos.x, state.pos.y + 1.66, state.pos.z);
  camera.rotation.order = 'YXZ'; camera.rotation.set(0, 0, 0);
  document.getElementById('objText').textContent = FLOOR_META[f].obj;
  if (!skipSnapshot) captureFloorSnapshot();
  updateTopHUD(); if (!skipSave) saveGame();
}

let smokeTargetFloor = 1, smokeQuickReturn = false;
function triggerSleepSmokeAndFilm(fromIdx, toIdx, quickReturn = false) {
  state.smokePhase = 2.6; state.cutsceneFloor = fromIdx;
  smokeTargetFloor = toIdx; smokeQuickReturn = quickReturn;
  SFX.smokeHiss(); fpHands.setDrowsy(1.0);
  showToast('💨 ينتشر الدخان المنوّم.. يغشى عليك!', 2.6);
}

function setShadowRealm(active) {
  state.shadowRealm = active;
  document.getElementById('vignette').classList.toggle('shadow', active);
  if (active) state.shadowTimer = getSpellPower('SHADOW', state.collectedCrystals.size).dur;
  else state.spellCooldowns.SHADOW = MAGIC_SPELLS.SHADOW.cd;
  const fl = world.activeFloor;
  if (fl) fl.shadowOnly.forEach(o => { o.visible = active; });
  updateTopHUD();
}

function castSelectedSpell() {
  const id = state.selectedSpell;
  if (!id || !state.unlockedSpells.has(id) || state.paused || state.modalOpen || state.cutsceneMode) return;
  if (state.spellCooldowns[id] > 0) { showToast(`المهارة قيد التبريد (${Math.ceil(state.spellCooldowns[id])}ث)`); return; }
  const sp = MAGIC_SPELLS[id], pwr = getSpellPower(id, state.collectedCrystals.size);
  SFX.castAnimeSpell(id, sp.jp); fpHands.playSpellCast(sp.col);

  if (id === 'SHADOW') {
    setShadowRealm(!state.shadowRealm);
  } else if (id === 'LIGHTNING') {
    state.spellCooldowns.LIGHTNING = sp.cd;
    const fl = document.getElementById('flash'); fl.style.background = '#7dd3fc'; fl.style.opacity = '0.75';
    setTimeout(() => { fl.style.opacity = '0'; fl.style.background = '#fff'; }, 220);
    for (const st of world.stalkers) if (!st.dead && Math.hypot(st.x - state.pos.x, st.z - state.pos.z) < 22) { st.freezeT = pwr.dur; st.setAnim('spot'); }
  } else if (id === 'SILENCE') {
    state.spellCooldowns.SILENCE = sp.cd; state.silentTimer = pwr.dur;
    document.getElementById('vignette').classList.add('silence');
  } else if (id === 'FLAME') {
    state.spellCooldowns.FLAME = sp.cd;
    const fl = document.getElementById('flash'); fl.style.background = '#fb923c'; fl.style.opacity = '0.65';
    setTimeout(() => { fl.style.opacity = '0'; fl.style.background = '#fff'; }, 220);
    for (const st of world.stalkers) if (!st.dead && Math.hypot(st.x - state.pos.x, st.z - state.pos.z) < 14) {
      st.hp -= pwr.dmg; if (st.hp <= 0) { st.dead = true; st.setAnim('death'); } else st.freezeT = 2.5;
    }
  } else if (id === 'WIND') {
    state.spellCooldowns.WIND = sp.cd; state.windTimer = pwr.dur;
  } else if (id === 'TRUTH') {
    state.spellCooldowns.TRUTH = sp.cd; state.truthTimer = pwr.dur;
    if (world.activeFloor) world.activeFloor.truthBeacons.forEach(b => b.visible = true);
  } else if (id === 'ICE') {
    state.spellCooldowns.ICE = sp.cd;
    for (const st of world.stalkers) if (!st.dead) { st.freezeT = pwr.dur; st.setAnim('idle'); }
  } else if (id === 'SHIELD') {
    state.spellCooldowns.SHIELD = sp.cd; state.shieldTimer = pwr.dur;
    document.getElementById('vignette').classList.add('shield');
  }
  showToast(`${sp.icon} ${sp.jp} (${sp.name} — مستوى ${pwr.tier})`, 3.0);
  updateTopHUD();
}

// Cutscenes (Dense Forest Opening + 20 Distinct Choreographed Story Films!)
async function startOpeningCutscene() {
  state.cutsceneMode = 'opening'; state.cutsceneReady = false; state.cutsceneT = 0; state.narrationDone = false;
  fpHands.root.visible = false; syncTouchUI(); updateSkillWidget();
  document.getElementById('filmChapter').textContent = 'المقدمة — الغابة وقصر المنصور';
  document.getElementById('cutsceneText').textContent = 'جارٍ تجهيز الغابة الكثيفة...';
  document.getElementById('cutsceneOverlay').classList.add('active');

  if (!exteriorGroup) {
    exteriorGroup = new THREE.Group(); exteriorGroup.position.set(0, -100, 0);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), M.forest); ground.rotation.x = -Math.PI / 2;
    const path = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 34), M.stone); path.rotation.x = -Math.PI / 2; path.position.set(0, 0.02, 12);
    const warmL = new THREE.PointLight(0xffcf87, 50, 50, 1.0); warmL.position.set(0, 7, 15);
    const moonL = new THREE.PointLight(0x8ba8ff, 38, 80, 1.0); moonL.position.set(-16, 18, 22);
    exteriorGroup.add(ground, path, warmL, moonL); scene.add(exteriorGroup);

    await Promise.all([
      bank.preloadCoreGLBs(),
      bank.spawnLazyGLB('mansion', exteriorGroup, 0, 0, -4, 0, 14.5),
      bank.spawnLazyGLB('pineTree', exteriorGroup, -10, 0, 4, 0.2, 10),
      bank.spawnLazyGLB('pineTree2', exteriorGroup, 10, 0, 4, -0.3, 10),
      bank.spawnLazyGLB('commonTree', exteriorGroup, -12, 0, 12, 0.7, 9),
      bank.spawnLazyGLB('deadTree', exteriorGroup, 11, 0, 12, -0.6, 8),
      bank.spawnLazyGLB('bush', exteriorGroup, -4.5, 0, 8, 0, 1.5),
      bank.spawnLazyGLB('grass', exteriorGroup, -2.5, 0, 11, 0, 0.9),
    ]);
    for (let i = 0; i < 55; i++) {
      const side = i % 2 === 0 ? -1 : 1, fx = side * (6.2 + ((i * 19) % 28)), fz = -18 + ((i * 23) % 52);
      const tKey = i % 4 === 0 ? 'deadTree' : (i % 3 === 0 ? 'commonTree' : (i % 2 ? 'pineTree2' : 'pineTree'));
      bank.spawnGLB(tKey, exteriorGroup, fx, 0, fz, (i * 1.1) % 6.28, 7.5 + (i % 5));
      if (i < 40) bank.spawnGLB('bush', exteriorGroup, side * (4.2 + (i % 16)), 0, fz + 1.5, i * 0.7, 1.4);
    }
    for (let j = 0; j < 95; j++) {
      const gx = ((j * 37) % 54) - 27, gz = ((j * 29) % 48) - 14;
      if (Math.abs(gx) < 2.6) continue;
      bank.spawnGLB('grass', exteriorGroup, gx, 0, gz, j * 0.9, 0.8);
    }
    exteriorActors.hero = bank.spawnActor('soldier', exteriorGroup, 0, 0, 18.0, Math.PI, 1.78);
    exteriorActors.shadowFlash = new THREE.PointLight(0x9333ea, 0, 50, 1.0);
    exteriorActors.shadowFlash.position.set(0, 9, 4); exteriorGroup.add(exteriorActors.shadowFlash);
  }
  if (state.cutsceneMode === 'opening') exteriorGroup.visible = true;
  if (exteriorActors.hero) { exteriorActors.hero.mesh.position.set(0, 0, 18.0); exteriorActors.hero.mesh.rotation.set(0, Math.PI, 0); }
  state.cutsceneT = 0; state.cutsceneReady = true;
  if (state.cutsceneMode === 'opening') SFX.narrateStory(OPENING_BEATS.map(b => b.text).join(' '), () => { state.narrationDone = true; });
}

function startFloorFilmCutscene(floorIdx) {
  state.cutsceneMode = 'floor'; state.cutsceneFloor = floorIdx; state.cutsceneReady = true; state.cutsceneT = 0; state.narrationDone = false;
  document.getElementById('eyelidTop').style.height = '0%'; document.getElementById('eyelidBot').style.height = '0%';
  fpHands.setDrowsy(0); fpHands.root.visible = false; safeExitLock(); syncTouchUI(); updateSkillWidget();

  const meta = FLOOR_META[floorIdx];
  document.getElementById('filmChapter').textContent = meta.filmTitle;
  document.getElementById('cutsceneText').textContent = meta.filmNarration;
  document.getElementById('cutsceneOverlay').classList.add('active');

  if (filmGroup) scene.remove(filmGroup);
  filmGroup = new THREE.Group(); filmGroup.position.set(0, -200, 0);
  const fFloor = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), M.floor); fFloor.rotation.x = -Math.PI / 2;
  const fLight = new THREE.PointLight(0xffcf87, 30, 24, 1.1); fLight.position.set(0, 4.4, 2);
  const moodL = new THREE.PointLight(meta.filmScenario.includes('gas') ? 0x22c55e : (meta.filmScenario.includes('ritual') ? 0xa855f7 : 0xdc2626), 18, 20, 1.2);
  moodL.position.set(-4, 3.2, -3);
  filmGroup.add(fFloor, fLight, moodL);

  // Tailored Scenario Stage Props & Actors per filmScenario!
  const sc = meta.filmScenario;
  let actorA = null, actorB = null, propFocus = null;
  if (sc === 'steal' || sc === 'armory_standoff') {
    bank.spawnLazyGLB('woodenTable', filmGroup, 3.0, 0, -2.5, 0, 0.85);
    const safe = bank.makeSafeMesh(); safe.position.set(4.5, 1.05, -3.5); filmGroup.add(safe);
    propFocus = bank.makeKeyMesh(0xfacc15); propFocus.position.set(4.5, 1.0, -2.8); filmGroup.add(propFocus);
    actorA = bank.spawnActor('manSuit', filmGroup, -3.2, 0, 2.0, Math.PI * 0.6, 1.78);
    actorB = bank.spawnMonster(meta.monsterKind || 'warden', filmGroup);
    if (actorB) actorB.mesh.position.set(-1.5, 0, -7.0);
  } else if (sc === 'cell_escape' || sc === 'sewer_flood') {
    bank.spawnGLB('archBars', filmGroup, 0, 0, -3.5, 0, 3.5);
    bank.spawnGLB('bones', filmGroup, -2.5, 0.05, -1.5, 0.4, 0.5);
    actorA = bank.spawnActor('readyplayer', filmGroup, -4.0, 0, -1.0, Math.PI * 0.5, 1.76);
    actorB = bank.spawnMonster(meta.monsterKind || 'zombie', filmGroup);
    if (actorB) actorB.mesh.position.set(4.0, 0, -2.0);
  } else if (sc === 'surgical_horror' || sc === 'poison_banquet' || sc === 'gas_collapse') {
    bank.spawnLazyGLB('bedHospital', filmGroup, 0, 0, -3.0, Math.PI * 0.5, 1.1);
    bank.spawnGLB('potion1', filmGroup, -2.2, 0.9, -2.5, 0, 0.35);
    actorA = bank.spawnActor('womanFormal', filmGroup, -1.5, 0, -0.5, 0, 1.72);
    actorB = bank.spawnMonster(meta.monsterKind || 'spider', filmGroup);
    if (actorB) actorB.mesh.position.set(3.2, 0, -5.5);
  } else {
    bank.spawnGLB('bookshelf', filmGroup, 0, 0, -5.5, 0, 2.5);
    bank.spawnGLB('candTall', filmGroup, -2.5, 0, -2.0, 0, 1.5);
    bank.spawnGLB('candTall', filmGroup, 2.5, 0, -2.0, 0, 1.5);
    actorA = bank.spawnActor('womanFormal', filmGroup, -2.5, 0, 1.5, Math.PI * 0.7, 1.72);
    actorB = bank.spawnMonster(meta.monsterKind || 'doll', filmGroup);
    if (actorB) actorB.mesh.position.set(0, 0, -4.0);
  }
  filmActors = { actorA, actorB, propFocus, moodL, scenario: sc };
  scene.add(filmGroup);
  SFX.narrateStory(meta.filmNarration, () => { state.narrationDone = true; });
}

async function startEndingCutscene() {
  state.cutsceneMode = 'ending'; state.cutsceneReady = false; state.cutsceneT = 0; state.narrationDone = false; state.victory = true;
  fpHands.root.visible = false; safeExitLock(); syncTouchUI(); updateSkillWidget();
  document.getElementById('filmChapter').textContent = 'النهاية — تحرير ليلى وشروق الفجر';
  document.getElementById('cutsceneText').textContent = ENDING_BEATS[0].text;
  document.getElementById('cutsceneOverlay').classList.add('active');
  scene.background.setHex(0x8ba7c7); scene.fog.color.setHex(0x8ba7c7);
  hemiLight.color.setHex(0xfff1d6); hemiLight.intensity = 2.0;
  if (exteriorGroup) { exteriorGroup.visible = true; if (!laylaObj) laylaObj = await bank.spawnLayla(exteriorGroup, 0.8, 0, 9.5); }
  state.cutsceneT = 0; state.cutsceneReady = true;
  SFX.narrateStory(ENDING_BEATS.map(b => b.text).join(' '), () => { state.narrationDone = true; });
}

function endCutscene() {
  const prev = state.cutsceneMode; state.cutsceneMode = null; SFX.stopSpeech();
  document.getElementById('cutsceneOverlay').classList.remove('active');
  document.getElementById('eyelidTop').style.height = '0%'; document.getElementById('eyelidBot').style.height = '0%';
  fpHands.setDrowsy(0);
  if (exteriorGroup) exteriorGroup.visible = false;
  if (filmGroup) { scene.remove(filmGroup); filmGroup = null; filmActors = {}; }
  fpHands.root.visible = true;

  if (prev === 'opening') { enterCurrentFloor(0); syncTouchUI(); safeRequestLock(); }
  else if (prev === 'floor') { enterCurrentFloor(smokeTargetFloor); showToast(`استيقظت داخل الطابق ${smokeTargetFloor + 1}!`); syncTouchUI(); safeRequestLock(); }
  else if (prev === 'ending') { state.modalOpen = true; document.getElementById('victoryOverlay').classList.remove('hidden'); }
}

// Controls & Pointer Lock
let pointerBlocked = false;
function safeRequestLock() { if (isAuto || pointerBlocked || state.touchMode || state.modalOpen || state.paused || state.cutsceneMode || state.smokePhase > 0) return; try { const r = canvas.requestPointerLock?.(); if (r?.catch) r.catch(() => { pointerBlocked = true; }); } catch { pointerBlocked = true; } }
function safeExitLock() { document.body.classList.remove('fp-locked'); try { if (document.pointerLockElement) document.exitPointerLock?.(); } catch {} }
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas; document.body.classList.toggle('fp-locked', locked);
  if (!locked && state.started && !state.modalOpen && !state.paused && !state.cutsceneMode && !state.touchMode) openPauseMenu();
});

function openPauseMenu() { state.paused = state.modalOpen = true; safeExitLock(); syncTouchUI(); updateTopHUD(); document.getElementById('pauseOverlay').classList.remove('hidden'); }
function syncTouchUI() {
  document.body.classList.toggle('touch-mode', state.touchMode);
  const show = state.touchMode && state.started && !state.modalOpen && !state.paused && !state.cutsceneMode && state.smokePhase <= 0;
  document.getElementById('touchControls').classList.toggle('active', show);
  document.getElementById('btnToggleTouch').textContent = `أزرار الجوال: ${state.touchMode ? 'مفعّلة' : 'مغلقة'}`;
}

// Unified Touch Look & Joystick
const touchMove = { x: 0, y: 0 }; let touchSprint = false;
const joyZone = document.getElementById('joyZone'), joyKnob = document.getElementById('joyKnob');
let joyId = null, lookId = null, lx = 0, ly = 0;
joyZone.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); joyId = e.pointerId; try { joyZone.setPointerCapture(e.pointerId); } catch {} updJoy(e); });
joyZone.addEventListener('pointermove', (e) => { if (e.pointerId !== joyId) return; e.preventDefault(); e.stopPropagation(); updJoy(e); });
const endJoy = (e) => { if (e.pointerId === joyId) { joyId = null; touchMove.x = touchMove.y = 0; joyKnob.style.transform = 'translate(-50%,-50%)'; } };
joyZone.addEventListener('pointerup', endJoy); joyZone.addEventListener('pointercancel', endJoy);
function updJoy(t) {
  const r = joyZone.getBoundingClientRect(); let dx = (t.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = (t.clientY - (r.top + r.height / 2)) / (r.height / 2);
  const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
  touchMove.x = Math.abs(dx) > 0.08 ? dx : 0; touchMove.y = Math.abs(dy) > 0.08 ? dy : 0;
  joyKnob.style.transform = `translate(calc(-50% + ${dx * 32}px), calc(-50% + ${dy * 32}px))`;
}
const lookZone = document.getElementById('touchLookZone');
lookZone.addEventListener('pointerdown', (e) => { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; try { lookZone.setPointerCapture(e.pointerId); } catch {} });
lookZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== lookId) return;
  const s = 0.0048 * state.touchSens; state.yaw -= (e.clientX - lx) * s; state.pitch = Math.max(-1.35, Math.min(1.35, state.pitch - (e.clientY - ly) * s));
  lx = e.clientX; ly = e.clientY;
});
const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
lookZone.addEventListener('pointerup', endLook); lookZone.addEventListener('pointercancel', endLook);

// Raycast & Rifle
const raycaster = new THREE.Raycaster(); raycaster.far = 4.4;
const gunRay = new THREE.Raycaster(); gunRay.far = 32;
const _center = new THREE.Vector2(0, 0); let hoveredObj = null;

function updateRaycast() {
  const fd = world.activeFloor; if (!fd) return;
  raycaster.setFromCamera(_center, camera);
  const hits = raycaster.intersectObjects(fd.interactables, true);
  hoveredObj = null;
  if (hits.length) { let o = hits[0].object; while (o && !o.userData?.action) o = o.parent; if (o && o.visible) hoveredObj = o; }
  const ch = document.getElementById('crosshair'), pr = document.getElementById('prompt');
  if (hoveredObj) {
    ch.classList.add('active');
    pr.textContent = typeof hoveredObj.userData.prompt === 'function' ? hoveredObj.userData.prompt() : hoveredObj.userData.prompt;
    pr.style.display = 'block';
  } else { ch.classList.remove('active'); pr.style.display = 'none'; }
}

function triggerInteract() {
  if (state.hiding) { cb.toggleHide(0, 0, 0); updateRaycast(); return; }
  if (hoveredObj?.userData?.action) { hoveredObj.userData.action(); updateRaycast(); }
}
function triggerJump() {
  if (state.hiding || !state.grounded || state.modalOpen || state.paused || state.cutsceneMode) return;
  state.velY = state.windTimer > 0 ? 8.2 : 6.4;
  state.grounded = false; SFX.jump();
}

function fireRifle() {
  if (state.rightEquip !== 'RIFLE' || state.hiding) return;
  if (state.ammo <= 0) { SFX.error(); showToast('نفدت الذخيرة! ابحث في صناديق الطوابق 5، 10، 15، 20.'); return; }
  if (fpHands.recoilT > 0.05) return;
  state.ammo--; SFX.gunshot(); fpHands.playRecoil(); state.noise = 1.0; updateTopHUD(); saveGame();
  const fl = world.activeFloor; if (!fl) return;
  gunRay.setFromCamera(_center, camera);
  const hits = gunRay.intersectObjects(fl.monsterTargets, true);
  if (hits.length) {
    let o = hits[0].object; while (o && !o.userData?.monsterRef) o = o.parent;
    const st = o?.userData?.monsterRef;
    if (st && !st.dead) {
      st.hp--; if (st.hp <= 0) { st.dead = true; st.setAnim('death'); showToast('💥 أرديت المطارِد قتيلاً!'); }
      else { st.freezeT = 1.8; st.setAnim('spot'); showToast('أصبت الوحش! طلقة أخرى للقضاء عليه.'); }
    }
  }
}

// Satchel Backpack + Live 3D Showcase Canvas + Drag-to-Hand + Magic Grimoire Tab
let bagRenderer = null, bagScene = null, bagCam = null, bagPreviewMesh = null;
function initBag3D() {
  if (bagRenderer) return;
  const c = document.getElementById('bag3DCanvas');
  bagRenderer = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true });
  bagRenderer.setSize(240, 155, false);
  bagScene = new THREE.Scene();
  bagCam = new THREE.PerspectiveCamera(40, 240 / 155, 0.1, 20); bagCam.position.set(0, 0.35, 1.35);
  bagScene.add(new THREE.HemisphereLight(0xffeedd, 0x3b2a1e, 2.2));
  const dl = new THREE.DirectionalLight(0xffe0a3, 1.5); dl.position.set(2, 3, 2); bagScene.add(dl);
}
function setBagShowcase(id) {
  initBag3D();
  if (bagPreviewMesh) { bagScene.remove(bagPreviewMesh); bagPreviewMesh = null; }
  if (id === 'LANTERN') bank.spawnLazyGLB('lantern', bagScene, 0, -0.25, 0, 0, 0.52).then(m => { bagPreviewMesh = m; });
  else if (id === 'RIFLE') bank.spawnLazyGLB('rifle', bagScene, 0, -0.1, 0, 0.4, 0.34).then(m => { bagPreviewMesh = m; });
  else bagPreviewMesh = bank.spawnGLB('backpack', bagScene, 0, -0.25, 0, 0, 0.55);
}

let dragItemId = null;
const dragGhost = document.getElementById('dragGhost'), dropLeft = document.getElementById('dropLeft'), dropRight = document.getElementById('dropRight');

function equipToSlot(slot, itemId) {
  if (slot === 'left' && itemId === 'LANTERN') { state.leftEquip = state.leftEquip === 'LANTERN' ? 'none' : 'LANTERN'; fpHands.setEquip('left', state.leftEquip, bank); }
  else if (slot === 'right' && itemId === 'RIFLE') { state.rightEquip = state.rightEquip === 'RIFLE' ? 'none' : 'RIFLE'; fpHands.setEquip('right', state.rightEquip, bank); }
  else return;
  SFX.pickup(); renderBag(); updateTopHUD(); saveGame();
}

function renderBag() {
  const list = document.getElementById('bagList'); list.innerHTML = '';
  document.getElementById('lblLeftHand').textContent = state.leftEquip === 'LANTERN' ? '🏮 المصباح (مجهّز)' : 'فارغة';
  document.getElementById('lblRightHand').textContent = state.rightEquip === 'RIFLE' ? '🔫 البندقية (مجهّزة)' : 'فارغة';
  const c = state.collectedCrystals.size;
  document.getElementById('bagStatsBox').innerHTML = `🔫 الذخيرة: <b>${state.ammo}/${RIFLE_MAX_AMMO}</b><br>💠 البلورات: <b>${c}</b> (مستوى السحر ${c >= 8 ? 'III' : (c >= 4 ? 'II' : 'I')})`;

  const entries = [...state.inventory];
  if (!entries.length) { list.innerHTML = '<div style="grid-column:1/-1;color:#9a8e7a;padding:10px;">الحقيبة فارغة — فتّش الأدراج.</div>'; setBagShowcase(null); return; }
  setBagShowcase(entries[0]);
  for (const id of entries) {
    const info = ITEM_INFO[id]; if (!info) continue;
    const isEq = (id === 'LANTERN' && state.leftEquip === 'LANTERN') || (id === 'RIFLE' && state.rightEquip === 'RIFLE');
    const div = document.createElement('div'); div.className = 'bag-item' + (isEq ? ' equipped' : '');
    div.innerHTML = `<span class="bag-icon">${info.icon}</span><span class="bag-name">${info.ar}</span>`;
    div.addEventListener('pointerdown', (e) => {
      document.getElementById('bagInfoText').textContent = info.desc; setBagShowcase(id);
      dragItemId = id; dragGhost.textContent = `${info.icon} ${info.ar}`; dragGhost.style.display = 'block';
      dragGhost.style.left = (e.clientX + 10) + 'px'; dragGhost.style.top = (e.clientY - 12) + 'px';
    });
    div.addEventListener('click', () => { document.getElementById('bagInfoText').textContent = info.desc; setBagShowcase(id); if (info.equipSlot) equipToSlot(info.equipSlot, id); });
    list.appendChild(div);
  }
}

window.addEventListener('pointermove', (e) => {
  if (!dragItemId) return;
  dragGhost.style.left = (e.clientX + 10) + 'px'; dragGhost.style.top = (e.clientY - 12) + 'px';
  const hit = (el) => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
  dropLeft.classList.toggle('hover', hit(dropLeft)); dropRight.classList.toggle('hover', hit(dropRight));
});
window.addEventListener('pointerup', (e) => {
  if (!dragItemId) return;
  const hit = (el) => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
  if (hit(dropLeft)) equipToSlot('left', dragItemId); else if (hit(dropRight)) equipToSlot('right', dragItemId);
  dragItemId = null; dragGhost.style.display = 'none'; dropLeft.classList.remove('hover'); dropRight.classList.remove('hover');
});

function openBag() {
  state.modalOpen = true; safeExitLock(); syncTouchUI(); updateSkillWidget();
  fpHands.playBackpackPull(); SFX.drawer(); renderBag();
  document.getElementById('satchelItemsView').style.display = 'grid';
  document.getElementById('satchelMagicView').style.display = 'none';
  document.getElementById('bagOverlay').classList.remove('hidden');
}

document.getElementById('tabSatchelItems').onclick = () => {
  document.getElementById('tabSatchelItems').className = 'btn active'; document.getElementById('tabSatchelMagic').className = 'btn sec';
  document.getElementById('satchelItemsView').style.display = 'grid'; document.getElementById('satchelMagicView').style.display = 'none';
};
document.getElementById('tabSatchelMagic').onclick = () => {
  document.getElementById('tabSatchelMagic').className = 'btn active'; document.getElementById('tabSatchelItems').className = 'btn sec';
  document.getElementById('satchelItemsView').style.display = 'none'; document.getElementById('satchelMagicView').style.display = 'flex';
  const mv = document.getElementById('satchelMagicView'); mv.innerHTML = '';
  for (const sp of Object.values(MAGIC_SPELLS)) {
    const has = state.unlockedSpells.has(sp.id), pwr = getSpellPower(sp.id, state.collectedCrystals.size);
    const d = document.createElement('div'); d.className = 'note-entry';
    d.innerHTML = `<b>${sp.icon} ${sp.name} (${sp.jp}) — ${has ? `مكتسبة (المستوى ${pwr.tier})` : '🔒 مخفية في القصر'}</b><span>${sp.desc}</span>`;
    mv.appendChild(d);
  }
};

function openJournal() {
  state.modalOpen = true; safeExitLock(); syncTouchUI(); updateSkillWidget();
  const list = document.getElementById('notesList'); list.innerHTML = '';
  if (!state.notes.length) list.innerHTML = '<p style="color:#9a8e7a;">لم تكتشف أي ملاحظات بعد.</p>';
  else for (const n of [...state.notes].reverse()) {
    const d = document.createElement('div'); d.className = 'note-entry'; d.innerHTML = `<b>${n.title}</b><span>${n.body}</span>`; list.appendChild(d);
  }
  document.getElementById('journalOverlay').classList.remove('hidden');
}

function openMap(viewF = state.currentFloor) {
  state.mapFloorView = viewF; state.modalOpen = true; safeExitLock(); syncTouchUI(); updateSkillWidget();
  const tabs = document.getElementById('mapTabs'); tabs.innerHTML = '';
  for (let i = 0; i < TOTAL_FLOORS; i++) {
    const b = document.createElement('button'); b.className = 'map-tab' + (i === viewF ? ' active' : '');
    b.textContent = (i + 1) + (i === state.currentFloor ? '★' : ''); b.onclick = () => openMap(i); tabs.appendChild(b);
  }
  const meta = FLOOR_META[viewF];
  document.getElementById('mapFloorDesc').textContent = `${meta.name} (${meta.layout}) — ${meta.obj}`;
  const c = document.getElementById('fullMapCanvas'), ctx = c.getContext('2d');
  ctx.fillStyle = '#09090f'; ctx.fillRect(0, 0, 520, 240); ctx.strokeStyle = '#d4a654'; ctx.lineWidth = 3; ctx.strokeRect(30, 20, 460, 200);
  if (viewF === state.currentFloor && world.activeFloor) {
    const { hw, hd, walls } = world.activeFloor.bp;
    ctx.fillStyle = '#8b5c26';
    for (const w of walls) {
      const x = 260 + (w.x0 / hw) * 225, y = 120 + (w.z0 / hd) * 95;
      const rw = Math.max(2, ((w.x1 - w.x0) / hw) * 225), rh = Math.max(2, ((w.z1 - w.z0) / hd) * 95);
      ctx.fillRect(x, y, rw, rh);
    }
    ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(260 + (state.pos.x / hw) * 225, 120 + (state.pos.z / hd) * 95, 6, 0, Math.PI * 2); ctx.fill();
  }
  document.getElementById('mapOverlay').classList.remove('hidden');
}

function drawMinimap() {
  const fl = world.activeFloor; if (!fl) return;
  const { hw, hd, walls } = fl.bp;
  const c = document.getElementById('miniCanvas'), ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(10,9,14,0.92)'; ctx.fillRect(0, 0, 112, 102); ctx.strokeStyle = '#c2984e'; ctx.strokeRect(6, 6, 100, 90);
  ctx.fillStyle = 'rgba(200,160,90,0.45)';
  for (const w of walls) ctx.fillRect(56 + (w.x0 / hw) * 48, 51 + (w.z0 / hd) * 43, Math.max(1.5, ((w.x1 - w.x0) / hw) * 48), Math.max(1.5, ((w.z1 - w.z0) / hd) * 43));
  ctx.fillStyle = '#6be7ff'; ctx.beginPath(); ctx.arc(56 + (state.pos.x / hw) * 48, 51 + (state.pos.z / hd) * 43, 3.2, 0, Math.PI * 2); ctx.fill();
}

function renderSafeDigits() {
  const c = document.getElementById('safeDigits'); c.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const col = document.createElement('div'); col.className = 'digit-col';
    const up = document.createElement('button'); up.className = 'digit-btn'; up.textContent = '▲'; up.onclick = () => { state.safeDigits[i] = (state.safeDigits[i] + 1) % 10; renderSafeDigits(); };
    const box = document.createElement('div'); box.className = 'digit-box'; box.textContent = state.safeDigits[i];
    const dn = document.createElement('button'); dn.className = 'digit-btn'; dn.textContent = '▼'; dn.onclick = () => { state.safeDigits[i] = (state.safeDigits[i] + 9) % 10; renderSafeDigits(); };
    col.append(up, box, dn); c.appendChild(col);
  }
}

const closeModals = () => {
  ['bagOverlay', 'mapOverlay', 'safeOverlay', 'pauseOverlay', 'caughtOverlay', 'creatureOverlay', 'noteOverlay', 'journalOverlay'].forEach(id => document.getElementById(id).classList.add('hidden'));
  state.modalOpen = state.paused = false; syncTouchUI(); updateSkillWidget(); safeRequestLock();
};
const restartCurrentFloor = () => { restoreFloorSnapshot(); closeModals(); enterCurrentFloor(state.currentFloor, true); showToast(`تمت إعادة الطابق ${state.currentFloor + 1} بالكامل.`); };

// UI Events
document.getElementById('objPill').onclick = () => document.getElementById('objPill').classList.toggle('collapsed');
document.getElementById('btnOpenBag').onclick = openBag;
document.getElementById('btnNotes').onclick = openJournal;
document.getElementById('btnMenu').onclick = openPauseMenu;
document.getElementById('minimap').onclick = () => openMap();
document.getElementById('btnOpenMapMenu').onclick = () => { document.getElementById('pauseOverlay').classList.add('hidden'); openMap(); };
document.getElementById('btnCycleSkill').onclick = cycleSelectedSpell;
document.getElementById('btnCastSkill').onclick = castSelectedSpell;
document.getElementById('btnBagClose').onclick = closeModals;
document.getElementById('btnJournalClose').onclick = closeModals;
document.getElementById('btnNoteClose').onclick = closeModals;
document.getElementById('btnMapClose').onclick = closeModals;
document.getElementById('btnResume').onclick = closeModals;
document.getElementById('btnRestartFloor').onclick = restartCurrentFloor;
document.getElementById('btnRetryFloor').onclick = restartCurrentFloor;
document.getElementById('btnSafeCancel').onclick = closeModals;
document.getElementById('btnSlipCancel').onclick = closeModals;
document.getElementById('btnSlipToFloor5').onclick = () => { closeModals(); state.returnPendingFromFloor = 19; triggerSleepSmokeAndFilm(19, 4, true); };
document.getElementById('btnSafeUnlock').onclick = () => {
  const val = state.safeDigits[0] * 100 + state.safeDigits[1] * 10 + state.safeDigits[2];
  if (val === state.safeAnswer) { closeModals(); SFX.solve(); state.safeCb?.(); } else { SFX.error(); showToast('رمز الخزنة خاطئ!'); }
};
document.getElementById('btnHintMenu').onclick = () => {
  if (getHintsRemaining() <= 0) { showToast('انتهت التلميحات الـ 3! تتجدد في الطابق 11.'); return; }
  if (state.currentFloor < 10) state.hintsUsedFirst10++; else state.hintsUsedSecond10++;
  updateTopHUD(); cb.showReadableNote(`💡 تلميح الطابق ${state.currentFloor + 1}`, FLOOR_META[state.currentFloor].hint);
};
const reqFs = () => { try { document.documentElement.requestFullscreen?.().catch(() => {}); screen.orientation?.lock?.('landscape').catch(() => {}); } catch {} };
document.getElementById('btnRotateFullscreen').onclick = reqFs;
document.getElementById('btnFullscreenMenu').onclick = reqFs;
document.getElementById('btnMode120').onclick = () => applyPerfMode('fps120');
document.getElementById('btnModeBalanced').onclick = () => applyPerfMode('balanced');
document.getElementById('btnModeCine').onclick = () => applyPerfMode('cine');
document.getElementById('rngFov').oninput = (e) => { state.fov = parseFloat(e.target.value); camera.fov = state.fov; camera.updateProjectionMatrix(); };
document.getElementById('rngTouchSens').oninput = (e) => { state.touchSens = parseFloat(e.target.value); };
document.getElementById('rngSens').oninput = (e) => { state.sensitivity = parseFloat(e.target.value); };
document.getElementById('rngBright').oninput = (e) => { renderer.toneMappingExposure = parseFloat(e.target.value); };
document.getElementById('btnToggleTouch').onclick = () => { state.touchMode = !state.touchMode; syncTouchUI(); };
document.getElementById('btnToggleMute').onclick = (e) => { SFX.setMuted(!SFX.muted); e.target.textContent = SFX.muted ? 'الصوت والتعليق: صامت' : 'الصوت والتعليق: شغّال'; };
document.getElementById('btnReset').onclick = () => { localStorage.removeItem(SAVE_KEY); location.reload(); };
document.getElementById('btnWinRestart').onclick = () => { localStorage.removeItem(SAVE_KEY); location.reload(); };
document.getElementById('btnSkipCutscene').onclick = endCutscene;
document.getElementById('tInteract').onclick = triggerInteract;
document.getElementById('tJump').onclick = triggerJump;
document.getElementById('tCrouch').onclick = () => { state.crouch = !state.crouch; };
document.getElementById('tFire').onclick = fireRifle;
document.getElementById('tSprint').onclick = (e) => { touchSprint = !touchSprint; e.target.style.borderColor = touchSprint ? '#fde047' : ''; };

document.getElementById('btnStart').onclick = async () => {
  SFX.init(); state.started = true; document.getElementById('startOverlay').classList.add('hidden');
  if (!isAuto && state.touchMode) reqFs(); await startOpeningCutscene();
};
document.getElementById('btnContinue').onclick = async () => {
  SFX.init(); await bank.preloadCoreGLBs(); loadGame(); state.started = true; document.getElementById('startOverlay').classList.add('hidden');
  enterCurrentFloor(state.currentFloor); syncTouchUI(); safeRequestLock();
};

window.addEventListener('keydown', (e) => {
  state.keys[e.code] = true;
  if (!state.started) return;
  if (state.cutsceneMode) { if (e.code === 'Enter' || e.code === 'Escape') endCutscene(); return; }
  if (e.code === 'KeyB' || e.code === 'Tab') { e.preventDefault(); if (state.modalOpen) closeModals(); else openBag(); return; }
  if (e.code === 'KeyN') { if (state.modalOpen) closeModals(); else openJournal(); return; }
  if (e.code === 'KeyM') { if (state.modalOpen) closeModals(); else openMap(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { if (state.modalOpen) closeModals(); else openPauseMenu(); return; }
  if (state.modalOpen || state.paused || state.smokePhase > 0) return;
  if (e.code === 'Space') { e.preventDefault(); triggerJump(); }
  if (e.code === 'KeyC') state.crouch = !state.crouch;
  if (e.code === 'KeyE') triggerInteract();
  if (e.code === 'KeyQ') castSelectedSpell();
  if (e.code === 'KeyR') cycleSelectedSpell();
});
window.addEventListener('keyup', (e) => { state.keys[e.code] = false; });

let lastMX = 0, lastMY = 0, hasM = false;
canvas.addEventListener('mousedown', (e) => {
  if (!state.started || state.modalOpen || state.paused || state.cutsceneMode || state.smokePhase > 0) return;
  if (e.button === 0) { safeRequestLock(); if (state.rightEquip === 'RIFLE' && !hoveredObj) fireRifle(); else if (hoveredObj) triggerInteract(); }
});
window.addEventListener('mousemove', (e) => {
  if (!state.started || state.modalOpen || state.paused || state.cutsceneMode) return;
  let dx = 0, dy = 0;
  if (document.pointerLockElement === canvas) { dx = e.movementX; dy = e.movementY; }
  else if (!state.touchMode) {
    if (!hasM) { lastMX = e.clientX; lastMY = e.clientY; hasM = true; return; }
    dx = e.clientX - lastMX; dy = e.clientY - lastMY; lastMX = e.clientX; lastMY = e.clientY;
    if (Math.abs(dx) > 150 || Math.abs(dy) > 150) return;
  }
  state.yaw -= dx * 0.0024 * state.sensitivity; state.pitch = Math.max(-1.35, Math.min(1.35, state.pitch - dy * 0.0024 * state.sensitivity));
});
window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); applyPerfMode(state.perfMode); });

// Expose Read-Only Robot QA Telemetry (non-cheat inspection for local playtest verification!)
window.__QA_STATE__ = {
  getFloorInfo: () => ({
    floor: state.currentFloor + 1,
    layout: FLOOR_META[state.currentFloor].layout,
    puzzle: FLOOR_META[state.currentFloor].puzzleType,
    pos: { x: +state.pos.x.toFixed(2), y: +state.pos.y.toFixed(2), z: +state.pos.z.toFixed(2) },
    flags: { started: state.started, modal: state.modalOpen, paused: state.paused, smoke: state.smokePhase, hasHover: !!hoveredObj, dtOk: lastT },
    grounded: state.grounded, hiding: state.hiding,
    heroBox: exteriorActors.hero ? (() => { const b = new THREE.Box3().setFromObject(exteriorActors.hero.mesh); const s = new THREE.Vector3(); b.getSize(s); return { minY: +b.min.y.toFixed(2), h: +s.y.toFixed(2), z: +exteriorActors.hero.mesh.position.z.toFixed(2) }; })() : null,
    spells: [...state.unlockedSpells], crystals: state.collectedCrystals.size, ammo: state.ammo, notes: state.notes.length,
    cutscene: state.cutsceneMode, victory: state.victory,
    monsters: world.stalkers.map(s => {
      const b = new THREE.Box3().setFromObject(s.mesh); const sz = new THREE.Vector3(); b.getSize(sz);
      return { dead: s.dead, x: +s.x.toFixed(2), z: +s.z.toFixed(2), boxH: +sz.y.toFixed(2), visible: s.mesh.visible };
    }),
    interactables: (() => {
      world.activeFloor?.group?.updateMatrixWorld(true);
      return (world.activeFloor?.interactables || []).map(o => {
        const b = new THREE.Box3().setFromObject(o), wp = new THREE.Vector3();
        if (!b.isEmpty()) b.getCenter(wp); else o.getWorldPosition(wp);
        const p = typeof o.userData?.prompt === 'function' ? o.userData.prompt() : (o.userData?.prompt || '');
        return { prompt: p, x: +wp.x.toFixed(2), y: +wp.y.toFixed(2), z: +wp.z.toFixed(2), visible: o.visible };
      });
    })()
  }),
  robotApproach: (tx, ty, tz, dist = 1.45) => {
    const baseY = state.currentFloor * FLOOR_H;
    const bp = world.activeFloor?.bp;
    const dx = tx - state.pos.x, dz = tz - state.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    let px = tx - (dx / d) * dist, pz = tz - (dz / d) * dist;
    if (bp) {
      px = THREE.MathUtils.clamp(px, -bp.hw + 0.85, bp.hw - 0.85);
      pz = THREE.MathUtils.clamp(pz, -bp.hd + 0.85, bp.hd - 0.85);
    }
    state.pos.set(px, baseY, pz);
    state.velY = 0; state.grounded = true;
    const lx = tx - state.pos.x, ly = ty - (state.pos.y + 1.66), lz = tz - state.pos.z;
    state.yaw = Math.atan2(-lx, -lz);
    state.pitch = Math.max(-1.2, Math.min(1.2, Math.atan2(ly, Math.hypot(lx, lz))));
    camera.position.set(state.pos.x, state.pos.y + 1.66, state.pos.z);
    camera.rotation.order = 'YXZ'; camera.rotation.set(state.pitch, state.yaw, 0);
    camera.updateMatrixWorld(true);
    updateRaycast();
    return { hovered: !!hoveredObj, prompt: hoveredObj ? document.getElementById('prompt').textContent : null };
  }
};

if (localStorage.getItem(SAVE_KEY)) document.getElementById('btnContinue').style.display = 'inline-block';
bank.preloadCoreGLBs().then(() => {
  if (bank.glbs.backpack) fpHands.attachBackpackModel(bank.glbs.backpack.clone(true));
  if (!state.started) enterCurrentFloor(0, true, true);
});

let lastT = performance.now(), fpsF = 0, fpsA = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; const t = now * 0.001;
  fpsF++; fpsA += dt;
  if (fpsA >= 0.45) { document.getElementById('fpsBadge').textContent = Math.round(fpsF / fpsA) + ' FPS'; fpsF = 0; fpsA = 0; }
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) document.getElementById('toast').style.display = 'none'; }

  if (state.cutsceneMode) {
    if (state.cutsceneReady) state.cutsceneT += dt;
    const ct = state.cutsceneT;
    if (state.cutsceneMode === 'opening') {
      const p = Math.min(1, ct / 15.0);
      const heroZ = ct < 10.0 ? 18.0 - (ct / 10.0) * 11.0 : 7.0;
      camera.position.set(Math.sin(ct * 0.35) * 2.2 + 1.8, -98.0, heroZ + 4.2);
      camera.lookAt(0, -98.9, heroZ - 1.2);
      if (state.cutsceneReady && exteriorActors.hero) {
        const h = exteriorActors.hero; if (h.mixer) h.mixer.update(dt);
        if (ct < 10.0) { h.mesh.position.z = heroZ; h.mesh.position.y = Math.abs(Math.sin(ct * 6)) * 0.04; }
        else {
          const cp = Math.min(1, (ct - 10.0) / 1.8); h.mesh.rotation.x = -cp * (Math.PI * 0.48); h.mesh.position.y = cp * 0.2;
          document.getElementById('eyelidTop').style.height = `${cp * 44}%`; document.getElementById('eyelidBot').style.height = `${cp * 44}%`;
        }
        exteriorActors.shadowFlash.intensity = (ct > 4.5 && ct < 8.8) ? (38 + Math.sin(ct * 22) * 24) : 0;
        const b = OPENING_BEATS.findLast(x => ct >= x.t) || OPENING_BEATS[0];
        document.getElementById('cutsceneText').textContent = b.text;
        if (ct >= 14.0 && (state.narrationDone || ct >= 20.0)) endCutscene();
      }
    } else if (state.cutsceneMode === 'floor') {
      const { actorA, actorB, propFocus, moodL, scenario } = filmActors;
      if (actorA?.mixer) actorA.mixer.update(dt);
      if (actorB?.mixer) actorB.mixer.update(dt);
      const p = Math.min(1, ct / 5.0);
      if (scenario === 'steal' || scenario === 'armory_standoff') {
        if (actorA) actorA.mesh.position.set(-3.2 + p * 7.2, 0, 2.0 - p * 4.8);
        if (ct > 4.0 && propFocus) propFocus.visible = false;
        if (actorB && ct > 3.0) { const mp = Math.min(1, (ct - 3.0) / 2.5); actorB.mesh.position.set(-1.5 + mp * 4.5, 0, -7.0 + mp * 4.0); actorB.setAnim('run'); }
        camera.position.set(-5.0 + Math.min(1, ct / 8.5) * 8.5, -197.2, 6.2 - Math.min(1, ct / 8.5) * 2.5);
        camera.lookAt(1.5, -198.6, -2.5);
      } else if (scenario === 'cell_escape' || scenario === 'sewer_flood') {
        if (actorA) actorA.mesh.position.set(-4.0 + p * 6.5, 0, -1.0);
        if (actorB) { actorB.mesh.position.set(4.0 - p * 4.5, 0, -2.0); actorB.mesh.rotation.y = -Math.PI * 0.5; actorB.setAnim('run'); }
        camera.position.set(0, -196.8, 7.5 - p * 3.0); camera.lookAt(0, -198.6, -2.0);
      } else {
        if (actorA) actorA.mesh.rotation.y = ct * 0.6;
        if (actorB) { actorB.mesh.position.z = -5.5 + p * 3.5; actorB.setAnim('walk'); }
        camera.position.set(Math.sin(ct * 0.5) * 5.0, -197.0, 5.5); camera.lookAt(0, -198.5, -2.0);
      }
      if (moodL) moodL.intensity = 22 + Math.sin(ct * 14) * 14;
      if (ct >= 8.5 && (state.narrationDone || ct >= 14.0)) endCutscene();
    } else if (state.cutsceneMode === 'ending') {
      if (laylaObj?.mixer) laylaObj.mixer.update(dt);
      const p = Math.min(1, ct / 10.0); camera.position.set(Math.sin(ct * 0.4) * 1.6, -98.0, 15.5 - p * 3.5); camera.lookAt(0, -98.4, 8.0);
      const b = ENDING_BEATS.findLast(x => ct >= x.t) || ENDING_BEATS[0]; document.getElementById('cutsceneText').textContent = b.text;
      if (ct >= 9.5 && (state.narrationDone || ct >= 14.0)) endCutscene();
    }
    renderer.render(scene, camera); return;
  }

  if (state.smokePhase > 0) {
    state.smokePhase -= dt; const p = 1 - Math.max(0, state.smokePhase) / 2.6;
    if (world.smokeParticles) { world.smokeParticles.material.opacity = Math.min(0.85, p * 1.2); world.smokeParticles.rotation.y += dt * 0.7; }
    document.getElementById('eyelidTop').style.height = `${Math.min(50, p * 54)}%`;
    document.getElementById('eyelidBot').style.height = `${Math.min(50, p * 54)}%`;
    camera.rotation.z = Math.sin(t * 3.2) * 0.14 * p;
    fpHands.update(dt, t, { moving: false, sprint: false, crouch: false, airborne: false, shadowRealm: false });
    renderer.render(scene, camera);
    if (state.smokePhase <= 0) { camera.rotation.z = 0; startFloorFilmCutscene(state.cutsceneFloor); }
    return;
  }

  let moving = false, sprint = false;
  if (state.started && !state.modalOpen && !state.paused && !state.victory) {
    let cdDirty = false;
    for (const k of Object.keys(state.spellCooldowns)) if (state.spellCooldowns[k] > 0) { state.spellCooldowns[k] = Math.max(0, state.spellCooldowns[k] - dt); cdDirty = true; }
    if (state.silentTimer > 0) { state.silentTimer -= dt; if (state.silentTimer <= 0) { document.getElementById('vignette').classList.remove('silence'); showToast('انتهى حاجز الصمت.'); } }
    if (state.windTimer > 0) state.windTimer -= dt;
    if (state.shieldTimer > 0) { state.shieldTimer -= dt; if (state.shieldTimer <= 0) document.getElementById('vignette').classList.remove('shield'); }
    if (state.truthTimer > 0) { state.truthTimer -= dt; if (state.truthTimer <= 0 && world.activeFloor) world.activeFloor.truthBeacons.forEach(b => b.visible = false); }
    if (state.shadowRealm) { state.shadowTimer -= dt; if (state.shadowTimer <= 0) { setShadowRealm(false); showToast('انتهت تعويذة الظل!'); } else cdDirty = true; }
    if (cdDirty) updateTopHUD();

    if (!state.hiding) {
      let mx = touchMove.x, mz = touchMove.y;
      if (state.keys['KeyW'] || state.keys['ArrowUp']) mz -= 1;
      if (state.keys['KeyS'] || state.keys['ArrowDown']) mz += 1;
      if (state.keys['KeyA'] || state.keys['ArrowLeft']) mx -= 1;
      if (state.keys['KeyD'] || state.keys['ArrowRight']) mx += 1;
      const len = Math.hypot(mx, mz);
      if (len > 0) {
        moving = true; mx /= len; mz /= len;
        sprint = (state.keys['ShiftLeft'] || state.keys['ShiftRight'] || touchSprint) && !state.crouch;
        const windMul = state.windTimer > 0 ? 1.4 : 1.0;
        const spd = (state.crouch ? 2.8 : (sprint ? 6.8 : 4.6)) * windMul;
        const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
        state.pos.x += (mx * cy + mz * sy) * spd * dt; state.pos.z += (-mx * sy + mz * cy) * spd * dt;
        state.noise = state.silentTimer > 0 ? 0 : (sprint ? 1.0 : (state.crouch ? 0.08 : 0.42));
        if (state.grounded) {
          state.stepCd -= dt;
          if (state.stepCd <= 0) { state.stepCd = sprint ? 0.28 : (state.crouch ? 0.56 : 0.40); SFX.step(state.crouch ? 0.02 : 0.06); }
        }
      } else state.noise = Math.max(0, state.noise - dt * 3);
      stepWorldPhysics(state.pos, state, world, dt);
      if (state.justLanded) { state.justLanded = false; SFX.land(); fpHands.playLandDip(); }
    } else state.noise = 0;

    const eyeH0 = state.hiding ? 1.15 : (state.crouch ? 0.96 : 1.66);
    camera.position.set(state.pos.x, state.pos.y + eyeH0, state.pos.z);
    camera.rotation.order = 'YXZ'; camera.rotation.set(state.pitch, state.yaw, 0);
    camera.updateMatrixWorld(true);
    updateRaycast();
    for (const p of world.pests) {
      if (p.mixer) p.mixer.update(dt); p.ang += dt * p.spd;
      const nx = p.cx + Math.cos(p.ang) * 2.2, nz = p.cz + Math.sin(p.ang) * 2.2;
      p.mesh.rotation.y = Math.atan2(nx - p.mesh.position.x, nz - p.mesh.position.z); p.mesh.position.set(nx, 0.01, nz);
    }

    let threat = 0;
    for (const st of world.stalkers) {
      if (st.mixer) st.mixer.update(dt);
      if (st.dead) continue;
      if (st.freezeT > 0) { st.freezeT -= dt; continue; }

      const dxP = state.pos.x - st.x, dzP = state.pos.z - st.z, dist = Math.hypot(dxP, dzP);
      const canSee = !state.shadowRealm && !state.hiding && dist < 17 && checkWorldLOS(world, st.x, st.z, state.pos.x, state.pos.z);
      const hears = !state.shadowRealm && !state.hiding && state.silentTimer <= 0 && ((state.noise > 0.72 && dist < 14) || (state.noise > 0.35 && dist < 7.5));
      if (canSee || hears) { if (st.alert <= 0) { SFX.monsterRoar(); st.setAnim('spot'); } st.alert = 4.2; st.tx = state.pos.x; st.tz = state.pos.z; }
      else if (st.alert > 0) st.alert -= dt;

      if (dist < 15 && !state.shadowRealm && !state.hiding) threat = Math.max(threat, 1 - dist / 15);
      if (dist < 1.25 && !state.shadowRealm && !state.hiding) {
        if (state.shieldTimer > 0) {
          state.shieldTimer = 0; document.getElementById('vignette').classList.remove('shield');
          st.freezeT = 4.0; state.pos.z = Math.min(world.activeFloor.bp.hd - 1.5, state.pos.z + 3.0);
          showToast('🛡️ امتص درع الطيف الضربة!');
        } else {
          state.modalOpen = true; safeExitLock(); syncTouchUI(); document.getElementById('caughtOverlay').classList.remove('hidden'); break;
        }
      }

      let gx, gz, spd;
      if (st.alert > 0) { gx = st.tx - st.x; gz = st.tz - st.z; spd = 4.2; st.setAnim('run'); }
      else { const wp = st.wps[st.wpIdx]; gx = wp[0] - st.x; gz = wp[1] - st.z; spd = 1.9; st.setAnim('walk'); if (Math.hypot(gx, gz) < 0.7) st.wpIdx = (st.wpIdx + 1) % st.wps.length; }
      const gl = Math.hypot(gx, gz) || 1;
      st.x += (gx / gl) * spd * dt; st.z += (gz / gl) * spd * dt;
      st.yaw = Math.atan2(gx, gz); st.mesh.position.set(st.x, 0, st.z); st.mesh.rotation.y = st.yaw;
    }

    document.getElementById('vignette').classList.toggle('danger', threat > 0.52);
    SFX.hbIntensity = threat; SFX.tickHeartbeat(dt);
  }

  for (const ao of world.animatedObjects) { const pend = ao.getObjectByName('pendulum'); if (pend) pend.rotation.z = Math.sin(t * 2.4) * 0.18; }
  fpHands.update(dt, t, { moving, sprint, crouch: state.crouch, airborne: !state.grounded, shadowRealm: state.shadowRealm });

  const eyeH = state.hiding ? 1.15 : (state.crouch ? 0.96 : 1.66);
  camera.position.set(state.pos.x, state.pos.y + eyeH, state.pos.z);
  camera.rotation.order = 'YXZ'; camera.rotation.set(state.pitch, state.yaw, 0);
  drawMinimap();

  if (state.perfMode === 'cine') composer.render();
  else renderer.render(scene, camera);

  if (bagRenderer && bagPreviewMesh && !document.getElementById('bagOverlay').classList.contains('hidden')) {
    bagPreviewMesh.rotation.y += dt * 1.3;
    bagRenderer.render(bagScene, bagCam);
  }
}
requestAnimationFrame(loop);
