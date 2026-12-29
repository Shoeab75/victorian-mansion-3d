import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

function makeCanvasTex(size, drawFn, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  drawFn(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createTextures() {
  const tl = new THREE.TextureLoader();
  const loadTex = (url, rx, ry, srgb = false) => {
    const t = tl.load(url);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const T = {};
  T.floorColor = loadTex('./assets/textures/hardwood_diff.jpg', 7, 7, true);
  T.floorBump  = loadTex('./assets/textures/hardwood_bump.jpg', 7, 7);
  T.floorRough = loadTex('./assets/textures/hardwood_rough.jpg', 7, 7);
  T.stoneColor = loadTex('./assets/textures/stone_tiles_02_diff_2k.jpg', 6, 6, true);
  T.stoneNorm  = loadTex('./assets/textures/stone_tiles_02_nor_gl_2k.jpg', 6, 6);
  T.stoneRough = loadTex('./assets/textures/stone_tiles_02_rough_2k.jpg', 6, 6);
  T.brickBump  = loadTex('./assets/textures/brick_bump.jpg', 7, 3);

  T.forestFloor = makeCanvasTex(256, (ctx, S) => {
    ctx.fillStyle = '#182414'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 450; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(38,62,28,0.45)' : 'rgba(22,18,12,0.45)';
      ctx.fillRect(Math.random() * S, Math.random() * S, 6 + Math.random() * 14, 6 + Math.random() * 14);
    }
  }, 14, 14);

  T.wallColor = makeCanvasTex(256, (ctx, S) => {
    ctx.fillStyle = '#291f1d'; ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(210,170,115,0.12)'; ctx.lineWidth = 2;
    for (let y = 0; y < S; y += 32) for (let x = 0; x < S; x += 32) {
      ctx.beginPath(); ctx.moveTo(x + 16, y); ctx.lineTo(x + 30, y + 16);
      ctx.lineTo(x + 16, y + 32); ctx.lineTo(x + 2, y + 16); ctx.closePath(); ctx.stroke();
    }
  }, 6, 2);

  T.rug = makeCanvasTex(256, (ctx, S) => {
    ctx.fillStyle = '#58161d'; ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = '#d4a654'; ctx.lineWidth = 10; ctx.strokeRect(14, 14, S - 28, S - 28);
    ctx.strokeStyle = '#8b5c26'; ctx.lineWidth = 4; ctx.strokeRect(30, 30, S - 60, S - 60);
    ctx.fillStyle = 'rgba(212,166,84,0.22)'; ctx.beginPath(); ctx.arc(S / 2, S / 2, 44, 0, Math.PI * 2); ctx.fill();
  }, 1, 3);

  T.clockDial = makeCanvasTex(256, (ctx, S) => {
    ctx.fillStyle = '#efe2c5'; ctx.fillRect(0, 0, S, S);
    const c = S / 2; ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(c, c, c - 14, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * (c - 38), c + Math.sin(a) * (c - 38));
      ctx.lineTo(c + Math.cos(a) * (c - 20), c + Math.sin(a) * (c - 20)); ctx.stroke();
    }
  }, 1, 1);

  return T;
}

export function createMaterials(T) {
  return {
    floor: new THREE.MeshStandardMaterial({ map: T.floorColor, bumpMap: T.floorBump, bumpScale: 0.03, roughnessMap: T.floorRough, roughness: 0.45, color: 0xb59177 }),
    wall: new THREE.MeshStandardMaterial({ map: T.wallColor, bumpMap: T.brickBump, bumpScale: 0.025, roughness: 0.84 }),
    stone: new THREE.MeshStandardMaterial({ map: T.stoneColor, normalMap: T.stoneNorm, roughnessMap: T.stoneRough, roughness: 0.85, color: 0x868390 }),
    forest: new THREE.MeshStandardMaterial({ map: T.forestFloor, roughness: 0.95 }),
    wood: new THREE.MeshStandardMaterial({ map: T.floorColor, color: 0x623f28, roughness: 0.52 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x351e12, roughness: 0.46, metalness: 0.08 }),
    rug: new THREE.MeshStandardMaterial({ map: T.rug, roughness: 0.9 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd8ae56, roughness: 0.24, metalness: 0.92 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x262830, roughness: 0.42, metalness: 0.86 }),
    wax: new THREE.MeshStandardMaterial({ color: 0xf4e8ce, roughness: 0.42, emissive: 0x3a2008, emissiveIntensity: 0.25 }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffd275 }),
    velvet: new THREE.MeshStandardMaterial({ color: 0x5d1823, roughness: 0.88 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x8fb4d9, roughness: 0.08, transparent: true, opacity: 0.44 }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xc2d0de, roughness: 0.05, metalness: 0.98 }),
    clockDial: new THREE.MeshStandardMaterial({ map: T.clockDial, roughness: 0.4 }),
    ember: new THREE.MeshStandardMaterial({ color: 0xff6218, emissive: 0xff4800, emissiveIntensity: 2.2 }),
    blood: new THREE.MeshBasicMaterial({ color: 0x4c0519, transparent: true, opacity: 0.72 }),
    cyan: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.8 }),
  };
}

// 100% Custom Blender 5.3.1 GLB Assets (5.59 MB total — ultra fast load across PC & Mobile!)
const V2_URLS = {
  // Animated Characters, Monsters & Critters
  soldier: './assets/models_v2/hero_detective.glb',
  readyplayer: './assets/models_v2/hero_detective.glb',
  manSuit: './assets/models_v2/hero_detective.glb',
  womanFormal: './assets/models_v2/layla_npc.glb',
  michelle: './assets/models_v2/layla_npc.glb',
  doll: './assets/models_v2/doll_giant.glb',
  zombie: './assets/models_v2/stalker_mutant.glb',
  spider: './assets/models_v2/spider_horror.glb',
  skeleton: './assets/models_v2/skeleton_knight.glb',
  rat: './assets/models_v2/rat_monarch.glb',
  pest: './assets/models_v2/pest_critter.glb',
  goldenMouse: './assets/models_v2/golden_mouse.glb',
  warden: './assets/models_v2/eclipse_warden.glb',
  root: './assets/models_v2/doll_giant.glb',

  // First-Person Gear
  lantern: './assets/models_v2/lantern_brass.glb',
  rifle: './assets/models_v2/rifle_arcane.glb',
  backpack: './assets/models_v2/satchel_leather.glb',

  // Interactive Puzzles & Mansion Architecture
  cabinet: './assets/models_v2/wardrobe_peek.glb',
  drawerCab: './assets/models_v2/drawer_desk.glb',
  safe: './assets/models_v2/safe_vault.glb',
  clock: './assets/models_v2/grandfather_clock.glb',
  pedestal: './assets/models_v2/pedestal_altar.glb',
  lever: './assets/models_v2/lever_panel.glb',
  candTall: './assets/models_v2/candelabra_ornate.glb',
  spellbook1: './assets/models_v2/spell_tome.glb',
  spellbook2: './assets/models_v2/spell_tome.glb',
  spellbook3: './assets/models_v2/spell_tome.glb',
  spellbook4: './assets/models_v2/spell_tome.glb',
  crystal: './assets/models_v2/crystal_relic.glb',
  exitDoor: './assets/models_v2/exit_door_gothic.glb',
  pillar: './assets/models_v2/pillar_gothic.glb',
  chandelier: './assets/models_v2/chandelier_gothic.glb',

  // Exterior & Forest
  mansion: './assets/models_v2/mansion_exterior.glb',
  pineTree: './assets/models_v2/forest_pine.glb',
  pineTree2: './assets/models_v2/forest_pine.glb',
  commonTree: './assets/models_v2/forest_pine.glb',
  deadTree: './assets/models_v2/forest_dead_tree.glb',
  bush: './assets/models_v2/forest_bush.glb',
  grass: './assets/models_v2/forest_bush.glb',

  // Room Props & Clutter
  crate: './assets/models_v2/crate_wooden.glb',
  milCrate: './assets/models_v2/crate_wooden.glb',
  pipes: './assets/models_v2/crawl_pipe_rig.glb',
  pipeLamp: './assets/models_v2/lantern_brass.glb',
  bookshelf: './assets/models_v2/bookshelf_full.glb',
  shelfLarge: './assets/models_v2/bookshelf_full.glb',
  armChair: './assets/models_v2/armchair_velvet.glb',
  rockingChair: './assets/models_v2/armchair_velvet.glb',
  chair: './assets/models_v2/armchair_velvet.glb',
  sofa: './assets/models_v2/sofa_victorian.glb',
  couchL: './assets/models_v2/sofa_victorian.glb',
  woodenTable: './assets/models_v2/table_round.glb',
  coffeeTable: './assets/models_v2/table_round.glb',
  bed: './assets/models_v2/bed_iron_hospital.glb',
  bedHospital: './assets/models_v2/bed_iron_hospital.glb',
  archBars: './assets/models_v2/prison_gate.glb',
  barrel: './assets/models_v2/barrel_banded.glb',
  barrelPH: './assets/models_v2/barrel_banded.glb',
  alchemyTable: './assets/models_v2/alchemy_table.glb',
  potion1: './assets/models_v2/alchemy_table.glb',
  potion2: './assets/models_v2/alchemy_table.glb',
  radio: './assets/models_v2/antique_radio.glb',
  medicalBox: './assets/models_v2/medical_kit.glb',
  gothicStatue: './assets/models_v2/gargoyle_statue.glb',
  bust: './assets/models_v2/gargoyle_statue.glb',
  frame: './assets/models_v2/wall_painting.glb',
  cobweb: './assets/models_v2/cobweb_corner.glb',
  ammoBox: './assets/models_v2/ammo_crate.glb',
  beartrap: './assets/models_v2/bear_trap.glb',
  bones: './assets/models_v2/bear_trap.glb',
  gasCan: './assets/models_v2/barrel_banded.glb',
  candleHolders: './assets/models_v2/candelabra_ornate.glb',
  deskLamp: './assets/models_v2/lantern_brass.glb',
  booksSet: './assets/models_v2/spell_tome.glb',
  mantelClock: './assets/models_v2/antique_radio.glb',
};

function stripRootMotionXZ(clip) {
  if (!clip) return;
  for (const tr of clip.tracks) {
    if (tr.name.endsWith('.position') && /hips|root/i.test(tr.name)) {
      const v = tr.values;
      for (let i = 0; i < v.length; i += 3) { v[i] = 0; v[i + 2] = 0; }
    }
  }
}

function measureTrueBounds(obj) {
  obj.updateMatrixWorld(true);
  let minY = Infinity, maxY = -Infinity;
  const v = new THREE.Vector3();
  obj.traverse((o) => {
    if (!o.isMesh) return;
    if (o.isSkinnedMesh && o.skeleton) {
      o.skeleton.update();
      const pos = o.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 350));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i); o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld);
        if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      }
    } else {
      const b = new THREE.Box3().setFromObject(o);
      if (!b.isEmpty()) { minY = Math.min(minY, b.min.y); maxY = Math.max(maxY, b.max.y); }
    }
  });
  return { minY, maxY, height: Math.max(0.05, maxY - minY) };
}

export class AssetBank {
  constructor(T, M) {
    this.T = T; this.M = M;
    this.glbs = {}; this.rawAnim = {}; this._urlCache = {};
    const draco = new DRACOLoader(); draco.setDecoderPath('./vendor/draco/');
    this.loader = new GLTFLoader();
    this.loader.setDRACOLoader(draco);
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  async _loadNormalized(key, url) {
    if (this.glbs[key]) return this.glbs[key];
    if (this._urlCache[url]) {
      const cached = await this._urlCache[url];
      this.glbs[key] = cached.wrap;
      if (cached.gltf?.animations?.length) this.rawAnim[key] = cached.gltf;
      return cached.wrap;
    }
    const p = (async () => {
      try {
        const gltf = await this.loader.loadAsync(url);
        if (gltf.animations?.length) gltf.animations.forEach(stripRootMotionXZ);
        const root = gltf.scene;
        root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3(); box.getSize(size);
        const center = new THREE.Vector3(); box.getCenter(center);
        root.position.set(-center.x, -box.min.y, -center.z);
        const wrap = new THREE.Group(); wrap.add(root);
        wrap.userData.naturalHeight = Math.max(0.01, size.y);
        return { wrap, gltf };
      } catch (e) {
        console.warn('[AssetBank] GLB skip:', key, e.message);
        return { wrap: null, gltf: null };
      }
    })();
    this._urlCache[url] = p;
    const res = await p;
    this.glbs[key] = res.wrap;
    if (res.gltf?.animations?.length) this.rawAnim[key] = res.gltf;
    return res.wrap;
  }

  preloadCoreGLBs() {
    if (this._preloadPromise) return this._preloadPromise;
    this._preloadPromise = Promise.all(
      Object.entries(V2_URLS).map(([k, u]) => this._loadNormalized(k, u))
    );
    return this._preloadPromise;
  }

  async spawnLazyGLB(key, parent, x, y, z, yaw = 0, targetHeight = 1.0) {
    const src = this.glbs[key] || await this._loadNormalized(key, V2_URLS[key] || V2_URLS.crate);
    if (!src || !parent) return null;
    let cur = parent; while (cur && !cur.isScene) cur = cur.parent;
    if (!cur) return null;
    const inst = this.rawAnim[key] ? SkeletonUtils.clone(src) : src.clone(true);
    inst.scale.setScalar(targetHeight / (src.userData.naturalHeight || 1));
    inst.position.set(x, y, z); inst.rotation.y = yaw;
    parent.add(inst);
    return inst;
  }

  spawnGLB(key, parent, x, y, z, yaw = 0, targetHeight = 1.0) {
    const src = this.glbs[key];
    if (!src || !parent) return null;
    const inst = this.rawAnim[key] ? SkeletonUtils.clone(src) : src.clone(true);
    inst.scale.setScalar(targetHeight / (src.userData.naturalHeight || 1));
    inst.position.set(x, y, z); inst.rotation.y = yaw;
    parent.add(inst);
    return inst;
  }

  spawnActor(key, parent, x, y, z, yaw = 0, targetHeight = 1.76) {
    const src = this.glbs[key] || this.glbs.soldier, raw = this.rawAnim[key] || this.rawAnim.soldier;
    if (!src || !parent) return null;
    const wrap = new THREE.Group();
    const model = raw ? SkeletonUtils.clone(src) : src.clone(true);
    wrap.add(model);

    let mixer = null, actions = {}, cur = null;
    if (raw?.animations?.length) {
      mixer = new THREE.AnimationMixer(model);
      for (const c of raw.animations) actions[c.name] = mixer.clipAction(c);
      cur = actions.Walk || actions.Idle || Object.values(actions)[0];
      if (cur) { cur.play(); mixer.update(0.02); }
    }
    const b = measureTrueBounds(model);
    model.scale.multiplyScalar(targetHeight / b.height);
    const b2 = measureTrueBounds(model);
    model.position.y -= b2.minY;
    wrap.position.set(x, y, z); wrap.rotation.y = yaw;
    parent.add(wrap);
    return {
      mesh: wrap, mixer,
      play: (name) => {
        if (!mixer) return;
        const next = actions[name] || actions.Idle || Object.values(actions)[0];
        if (next && next !== cur) { next.reset().play(); if (cur) cur.crossFadeTo(next, 0.25, true); cur = next; }
      }
    };
  }

  spawnMonster(kind, parent) {
    const key = ({ doll: 'doll', zombie: 'zombie', warden: 'warden', root: 'doll', skeleton: 'skeleton', spider: 'spider', rat_boss: 'rat' }[kind]) || 'warden';
    const src = this.glbs[key];
    if (!src || !parent) return null;

    const wrap = new THREE.Group();
    const model = SkeletonUtils.clone(src);
    model.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    wrap.add(model);

    const mixer = new THREE.AnimationMixer(model);
    const clips = this.rawAnim[key]?.animations || [];
    const findClip = (pat) => clips.find(c => pat.test(c.name));
    const map = {
      idle: findClip(/idle/i) || clips[0],
      walk: findClip(/walk/i) || clips[0],
      run: findClip(/run/i) || findClip(/walk/i) || clips[0],
      spot: findClip(/spot/i) || findClip(/run/i),
      attack: findClip(/spot|run/i),
      death: findClip(/death/i),
    };
    const actions = {};
    for (const [k, cl] of Object.entries(map)) if (cl) {
      const a = mixer.clipAction(cl);
      if (k === 'death' || k === 'spot') { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
      actions[k] = a;
    }
    let cur = actions.walk || actions.idle;
    if (cur) { cur.play(); mixer.update(0.02); }

    const b = measureTrueBounds(model);
    const targetH = key === 'spider' ? 1.45 : (key === 'rat' ? 1.35 : (key === 'warden' ? 2.28 : (key === 'doll' ? 2.15 : 2.08)));
    model.scale.multiplyScalar(targetH / b.height);
    const b2 = measureTrueBounds(model);
    model.position.y -= b2.minY;
    parent.add(wrap);

    const auraCol = key === 'warden' ? 0xc026d3 : (key === 'spider' ? 0x10b981 : (key === 'doll' ? 0xf43f5e : 0xdc2626));
    const aura = new THREE.PointLight(auraCol, 5.5, 8, 1.4);
    aura.position.set(0, targetH * 0.72, 0.25);
    wrap.add(aura);

    return {
      mesh: wrap, mixer, height: targetH,
      setAnim: (stateName) => {
        const next = actions[stateName] || actions.walk || actions.idle;
        if (next && next !== cur) { next.reset().play(); if (cur) cur.crossFadeTo(next, 0.22, true); cur = next; }
      }
    };
  }

  spawnAmbientPest(parent, x, z, isSpecial = false) {
    const key = isSpecial ? 'goldenMouse' : 'pest';
    const src = this.glbs[key], raw = this.rawAnim[key];
    if (!src || !parent) return null;
    const model = raw ? SkeletonUtils.clone(src) : src.clone(true);
    model.scale.setScalar((isSpecial ? 0.36 : 0.22) / (src.userData.naturalHeight || 1));
    model.position.set(x, 0.01, z);
    parent.add(model);
    let mixer = null;
    if (raw?.animations?.length) {
      mixer = new THREE.AnimationMixer(model);
      const w = raw.animations.find(c => /walk|run/i.test(c.name)) || raw.animations[0];
      if (w) mixer.clipAction(w).play();
    }
    return { mesh: model, mixer };
  }

  async spawnLayla(parent, x, y, z) {
    const res = this.spawnActor('womanFormal', parent, x, y, z, 0, 1.68);
    if (!res) return null;
    return { model: res.mesh, mixer: res.mixer };
  }

  makeHidingWardrobe() {
    const g = new THREE.Group();
    if (this.glbs.cabinet) this.spawnGLB('cabinet', g, 0, 0, 0, 0, 2.55);
    else { const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.55, 1.05), this.M.trim); b.position.y = 1.275; g.add(b); }
    return g;
  }

  makeInteractiveDrawer() {
    const g = new THREE.Group();
    if (this.glbs.drawerCab) this.spawnGLB('drawerCab', g, 0, 0, 0, 0, 0.96);
    const tray = new THREE.Group(); tray.name = 'tray'; tray.position.set(0, 0.72, 0.02);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.08), this.M.brass);
    bar.position.set(0, 0, 0.38); tray.add(bar); g.add(tray);
    return g;
  }

  makeChandelierMesh() {
    const g = new THREE.Group();
    if (this.glbs.chandelier) this.spawnGLB('chandelier', g, 0, -1.25, 0, 0, 1.25);
    return g;
  }

  makePillarMesh(h = 6.0) {
    const g = new THREE.Group();
    if (this.glbs.pillar) this.spawnGLB('pillar', g, 0, 0, 0, 0, h);
    return g;
  }

  makeSafeMesh() {
    const g = new THREE.Group();
    if (this.glbs.safe) this.spawnGLB('safe', g, 0, -0.52, 0, 0, 1.05);
    return g;
  }

  makePedestalMesh(col = 0xe6bf73) {
    const g = new THREE.Group();
    if (this.glbs.pedestal) this.spawnGLB('pedestal', g, 0, 0, 0, 0, 1.24);
    const gm = this.makeRelicMesh(col); gm.position.y = 1.32; gm.name = 'placedGem'; gm.visible = false;
    g.add(gm);
    return g;
  }

  makeGrandfatherClock() {
    const g = new THREE.Group();
    if (this.glbs.clock) this.spawnGLB('clock', g, 0, 0, 0, 0, 2.85);
    const p = new THREE.Group(); p.position.set(0, 1.65, 0.25); p.name = 'pendulum';
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 14), this.M.brass);
    w.rotation.x = Math.PI / 2; w.position.y = -0.55;
    p.add(w); g.add(p);
    return g;
  }

  makeLeverMesh(side = 1) {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.54, 0.16), this.M.iron);
    g.add(plate);
    if (this.glbs.lever) this.spawnGLB('lever', g, 0, -0.24, 0.04, 0, 0.52);
    const piv = new THREE.Group(); piv.name = 'pivot';
    const kb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), new THREE.MeshStandardMaterial({ color: side > 0 ? 0xdc2626 : 0xf59e0b, roughness: 0.3 }));
    kb.position.set(0, 0.22, 0.14);
    piv.add(kb); g.add(piv);
    return g;
  }

  makeTable() {
    const g = new THREE.Group();
    if (this.glbs.woodenTable) this.spawnGLB('woodenTable', g, 0, 0, 0, 0, 0.86);
    return g;
  }

  makeCandelabraMesh() {
    const g = new THREE.Group();
    if (this.glbs.candTall) this.spawnGLB('candTall', g, 0, 0, 0, 0, 1.24);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.10, 8, 8), this.M.flame);
    f.position.y = 1.32; f.name = 'flame'; f.visible = false;
    g.add(f);
    return g;
  }

  makeRelicMesh(col = 0x8b5cf6) {
    if (this.glbs.crystal) {
      const m = this.glbs.crystal.clone(true);
      m.scale.setScalar(0.45 / (this.glbs.crystal.userData.naturalHeight || 1));
      m.traverse(o => {
        if (o.isMesh && o.material?.emissive) {
          o.material = o.material.clone();
          o.material.color.setHex(col); o.material.emissive.setHex(col);
        }
      });
      return m;
    }
    return new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.75 }));
  }

  makeKeyMesh(col = 0xe6bf73) {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.2, metalness: 0.9, emissive: col, emissiveIntensity: 0.3 });
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 8, 16), m);
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 8), m); sh.rotation.z = Math.PI / 2; sh.position.x = 0.22;
    g.add(r, sh); return g;
  }
}
