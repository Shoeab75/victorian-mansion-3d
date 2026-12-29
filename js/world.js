import * as THREE from 'three';
import { FLOOR_H, TOTAL_FLOORS, FLOOR_META, MAGIC_SPELLS } from './story.js';
import { getFloorBlueprint, hasBlueprintLOS } from './blueprints.js';

export class MansionWorld {
  constructor(scene, bank, state, cb) {
    this.scene = scene; this.bank = bank; this.state = state; this.cb = cb;
    this.activeFloor = null; this.stalkers = []; this.pests = [];
    this.animatedObjects = []; this.smokeParticles = null; this.truthBeacons = [];
  }

  _makeChalkTex(lines) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0e071d'; ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 6; ctx.strokeRect(10, 10, 492, 236);
    ctx.fillStyle = '#e0e7ff'; ctx.font = 'bold 34px Tahoma, sans-serif'; ctx.textAlign = 'center';
    lines.forEach((ln, i) => ctx.fillText(ln, 256, 86 + i * 60));
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  clearActive() {
    if (!this.activeFloor) return;
    this.scene.remove(this.activeFloor.group);
    this.activeFloor.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.activeFloor = null; this.stalkers = []; this.pests = [];
    this.animatedObjects = []; this.truthBeacons = [];
  }

  ensureOnlyFloor(f) {
    if (this.activeFloor && this.activeFloor.f === f) return this.activeFloor;
    this.clearActive();
    if (f < 0 || f >= TOTAL_FLOORS) return null;

    const bank = this.bank, state = this.state, cb = this.cb, meta = FLOOR_META[f];
    const bp = getFloorBlueprint(f);
    const { hw, hd, theme, walls, pillars, platforms, crawlBeams, hideSpots, clutter } = bp;

    const group = new THREE.Group(); group.position.y = f * FLOOR_H; this.scene.add(group);
    const interactables = [], shadowOnly = [], solids = [], monsterTargets = [], truthBeacons = [];
    const addSolid = (x, z, sx, sz) => solids.push({ x0: x - sx * 0.5, x1: x + sx * 0.5, z0: z - sz * 0.5, z1: z + sz * 0.5 });
    const addBeacon = (x, y, z, col = 0xfacc15) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45 }));
      m.position.set(x, y + 2.0, z); m.visible = state.truthTimer > 0;
      group.add(m); truthBeacons.push(m);
    };

    // Floor, Ceiling, Rug
    const floorMat = (theme === 'catacomb' || theme === 'industrial') ? bank.M.stone : bank.M.floor;
    const flM = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hd * 2), floorMat); flM.rotation.x = -Math.PI / 2; group.add(flM);
    const ceilM = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hd * 2), bank.M.wood); ceilM.rotation.x = Math.PI / 2; ceilM.position.y = FLOOR_H; group.add(ceilM);
    if (theme === 'manor' || theme === 'sanctum') {
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(6.8, hd * 1.6), bank.M.rug); rug.rotation.x = -Math.PI / 2; rug.position.y = 0.014; group.add(rug);
    }

    // Build Blueprint Walls
    for (const w of walls) {
      const sx = w.x1 - w.x0, sz = w.z1 - w.z0, cx = (w.x0 + w.x1) * 0.5, cz = (w.z0 + w.z1) * 0.5;
      const wallM = new THREE.Mesh(new THREE.BoxGeometry(sx, w.h, sz), theme === 'catacomb' ? bank.M.stone : bank.M.wall);
      wallM.position.set(cx, w.h * 0.5, cz); group.add(wallM);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.04, 0.9, sz + 0.04), bank.M.wood);
      trim.position.set(cx, 0.45, cz); group.add(trim);
    }

    // Pillars
    for (const [px, pz] of pillars) {
      const p = bank.makePillarMesh(FLOOR_H); p.position.set(px, 0, pz); group.add(p); addSolid(px, pz, 1.1, 1.1);
    }

    // Gothic Exit Portal Door on North Wall
    bank.spawnGLB('exitDoor', group, 0, 0, -hd + 0.25, 0, 3.6);

    // Jumpable Elevated Crates/Platforms
    for (const pl of platforms) {
      const m = bank.spawnGLB('crate', group, pl.x, 0, pl.z, 0, pl.sy);
      if (m) {
        m.scale.x *= (pl.sx / Math.max(0.2, pl.sy));
        m.scale.z *= (pl.sz / Math.max(0.2, pl.sy));
      } else {
        const fb = new THREE.Mesh(new THREE.BoxGeometry(pl.sx, pl.sy, pl.sz), bank.M.wood);
        fb.position.set(pl.x, pl.sy * 0.5, pl.z); group.add(fb);
      }
    }

    // Low Crouch Beams / Pipes
    for (const cbB of crawlBeams) {
      const rot = cbB.sz > cbB.sx ? Math.PI * 0.5 : 0;
      const p = bank.spawnGLB('pipes', group, cbB.x, cbB.botY, cbB.z, rot, 0.85);
      if (p) {
        p.scale.x *= (Math.max(cbB.sx, cbB.sz) / 2.2);
      } else {
        const m = new THREE.Mesh(new THREE.BoxGeometry(cbB.sx, 0.85, cbB.sz), bank.M.iron);
        m.position.set(cbB.x, cbB.botY + 0.425, cbB.z); group.add(m);
      }
    }

    // Lighting tailored to Floor Theme
    const mainCol = theme === 'asylum' ? 0xd8f3dc : (theme === 'industrial' ? 0xfdba74 : (theme === 'catacomb' ? 0xc4b5fd : 0xffcf87));
    for (const cz of [-hd * 0.45, hd * 0.45]) {
      const ch = bank.makeChandelierMesh(); ch.position.set(0, FLOOR_H, cz); group.add(ch);
      const pt = new THREE.PointLight(mainCol, 20, 26, 1.15); pt.position.set(0, FLOOR_H - 1.2, cz); group.add(pt);
    }
    const wPt = new THREE.PointLight(mainCol, 13, 18, 1.2); wPt.position.set(-hw * 0.72, 3.6, 0); group.add(wPt);
    const ePt = new THREE.PointLight(mainCol, 13, 18, 1.2); ePt.position.set(hw * 0.72, 3.6, 0); group.add(ePt);

    // Rich Clutter Props from Blueprint
    for (const c of clutter) {
      if (c.lazy) bank.spawnLazyGLB(c.key, group, c.x, c.y, c.z, c.ry, c.h);
      else bank.spawnGLB(c.key, group, c.x, c.y, c.z, c.ry, c.h);
      if (c.solid) addSolid(c.x, c.z, 1.15, 1.15);
    }

    // Hiding Lockers & Tight Wall Alcoves (with Peek Slats!)
    for (const hs of hideSpots) {
      if (hs.kind === 'wardrobe') {
        const wd = bank.makeHidingWardrobe(); wd.position.set(hs.x, 0, hs.z); wd.rotation.y = hs.ry;
        wd.userData = { prompt: () => state.hiding ? 'الخروج من الخزانة [E]' : 'الاختباء داخل الخزانة (فتحة رؤية) [E]', action: () => cb.toggleHide(hs.x, hs.z, hs.ry) };
        group.add(wd); addSolid(hs.x, hs.z, 1.45, 1.15); interactables.push(wd);
      } else {
        const arch = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.4, 1.3), bank.M.wood);
        arch.position.set(hs.x, 1.75, hs.z); group.add(arch);
        const nookMarker = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 1.1), bank.M.iron);
        nookMarker.position.set(hs.x, 0.04, hs.z);
        nookMarker.userData = { prompt: () => state.hiding ? 'الخروج من الفتحة الضيقة [E]' : 'التسلل داخل الفتحة الضيقة للاختباء [E]', action: () => cb.toggleHide(hs.x, hs.z, hs.ry) };
        group.add(nookMarker); interactables.push(nookMarker);
      }
    }

    // Helpers
    const addClue = (x, y, z, ry, lines) => {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.5), new THREE.MeshBasicMaterial({ map: this._makeChalkTex(lines), side: THREE.DoubleSide }));
      pl.position.set(x, y, z); pl.rotation.y = ry; pl.visible = state.shadowRealm; group.add(pl); shadowOnly.push(pl);
    };
    const addDrawer = (x, z, ry, label, noteTitle, noteBody, onFirstOpen) => {
      const dr = bank.makeInteractiveDrawer(); dr.position.set(x, 0, z); dr.rotation.y = ry;
      let opened = false;
      dr.userData = {
        prompt: () => opened ? `إعادة قراءة: ${label} [E]` : `فتح ${label} [E]`,
        action: () => {
          if (!opened) { opened = true; const t = dr.getObjectByName('tray'); if (t) t.position.z = 0.44; cb.onDrawerOpen(); onFirstOpen?.(); }
          if (noteTitle) cb.showReadableNote(noteTitle, noteBody);
        }
      };
      group.add(dr); addSolid(x, z, 1.2, 0.8); interactables.push(dr); addBeacon(x, 0, z, 0x38bdf8);
    };
    const addItem = (x, y, z, label, col, shOnly, onTake) => {
      const m = bank.makeRelicMesh(col); m.position.set(x, y, z); m.visible = !shOnly || state.shadowRealm;
      m.userData = { prompt: () => `أخذ ${label} [E]`, action: () => { m.visible = false; onTake(); } };
      group.add(m); interactables.push(m); addBeacon(x, y, z, col);
      if (shOnly) shadowOnly.push(m);
      return m;
    };

    // Mandatory Small Hidden Magic Spellbook (tucked in corners/crates!)
    if (meta.tomeReward && !state.unlockedSpells.has(meta.tomeReward)) {
      const sp = MAGIC_SPELLS[meta.tomeReward];
      const bx = (f % 2 ? 1 : -1) * (hw - 2.6), bz = -hd + 3.6;
      const tbl = bank.makeTable(); tbl.position.set(bx, 0, bz); group.add(tbl); addSolid(bx, bz, 1.1, 1.1);
      const bookKey = 'spellbook' + ((f % 4) + 1);
      const bm = bank.spawnGLB(bookKey, group, bx, 0.86, bz, 0.5, 0.34) || bank.makeRelicMesh(sp.col);
      if (!bank.glbs[bookKey]) { bm.position.set(bx, 0.95, bz); group.add(bm); }
      const bL = new THREE.PointLight(sp.col, 3.2, 4.5, 1.6); bL.position.set(bx, 1.25, bz); group.add(bL);
      addBeacon(bx, 0.8, bz, sp.col);
      bm.userData = {
        prompt: () => `تعلّم كتاب: ${sp.name} [E]`,
        action: () => { bm.visible = false; bL.visible = false; state.unlockedSpells.add(meta.tomeReward); cb.onLearnSpell(meta.tomeReward); }
      };
      interactables.push(bm);
    }

    // Hidden Crystal on EVERY floor (upgrades all 8 magic skills!)
    if (!state.collectedCrystals.has(f)) {
      const cx = (f % 2 ? -1 : 1) * (hw - 2.2), cz = hd - 3.6;
      addDrawer(cx, cz, f % 2 ? Math.PI * 0.5 : -Math.PI * 0.5, 'صندوق البلورة السري',
        '💠 بلورة طاقة أثرية', `وجدت بلورة طاقة! (المجموع: ${state.collectedCrystals.size + 1}) لتقوية جميع تعاويذك السحرية.`,
        () => { if (!state.collectedCrystals.has(f)) { state.collectedCrystals.add(f); cb.onCollectCrystal(); } });
    }

    // Optional Hidden Ammo Cache every 5 floors (5, 10, 15, 20)
    if (meta.hasAmmoCache && !state.collectedAmmoFloors.has(f)) {
      const ax = -hw + 2.8, az = -hd + 2.8;
      let taken = false;
      const box = bank.makeTable(); box.position.set(ax, 0, az); group.add(box); addSolid(ax, az, 1.2, 1.0);
      bank.spawnLazyGLB('ammoBox', box, 0, 0.86, 0, 0.4, 0.36);
      box.userData = {
        prompt: () => taken ? 'صندوق الذخيرة فارغ' : 'أخذ 5 رصاصات (ذخيرة البندقية) [E]',
        action: () => { if (taken) return; taken = true; state.collectedAmmoFloors.add(f); cb.onCollectAmmo(5); }
      };
      interactables.push(box);
    }

    // Ambient Ground Roaches/Rats + Floor 20 Special Golden Rat
    for (const [px, pz] of [[-hw * 0.5, -hd * 0.4], [hw * 0.5, hd * 0.4]]) {
      const p = bank.spawnAmbientPest(group, px, pz, false);
      if (p) this.pests.push({ ...p, cx: px, cz: pz, ang: Math.random() * 6.28, spd: 1.4, special: false });
    }
    if (f === TOTAL_FLOORS - 1) {
      const sp = bank.spawnAmbientPest(group, -8, 4, true);
      if (sp) {
        sp.mesh.userData = { prompt: () => 'الإمساك بالمخلوق الذهبي (عودة للطابق 5 للبندقية) [E]', action: () => cb.onSpecialCreature20() };
        interactables.push(sp.mesh);
        this.pests.push({ ...sp, cx: -8, cz: 4, ang: 0, spd: 1.6, special: true });
      }
    }

    // Verified Live-Scaled Monsters starting Floor 6 (idx >= 5)!
    if (meta.monsterKind) {
      const mObj = bank.spawnMonster(meta.monsterKind, group);
      if (mObj) {
        const wps = [[-hw * 0.65, -hd * 0.65], [hw * 0.65, -hd * 0.65], [hw * 0.65, hd * 0.5], [-hw * 0.65, hd * 0.5]];
        mObj.mesh.position.set(wps[0][0], 0, wps[0][1]);
        const st = {
          f, x: wps[0][0], z: wps[0][1], wpIdx: 0, wps, alert: 0, tx: wps[0][0], tz: wps[0][1],
          yaw: 0, hp: f >= 14 ? 2 : 1, dead: false, freezeT: 0,
          mesh: mObj.mesh, mixer: mObj.mixer, setAnim: mObj.setAnim
        };
        st.mesh.userData.monsterRef = st;
        this.stalkers.push(st); monsterTargets.push(st.mesh);
      }
    }

    // === 20 UNIQUE PUZZLES ===
    const p = meta.puzzleType;
    if (p === 'safe_note') {
      if (!state.inventory.has('LANTERN')) {
        addDrawer(-12.5, 2.5, Math.PI / 2, 'درج الحارس الغربي', '🏮 المصباح النحاسي', 'التقطت المصباح! افتح الحقيبة [B] واسحبه ليدك اليسرى.', () => { state.inventory.add('LANTERN'); cb.onPickupItem('LANTERN'); });
      }
      addDrawer(12.5, -2.5, -Math.PI / 2, 'درج السجلات الشرقي', '📄 مذكرة الاستقبال', '«رمز خزنة الاستقبال: 374»');
      const sf = bank.makeSafeMesh(); sf.position.set(0, 1.05, -11.5); group.add(sf); addSolid(0, -11.5, 1.0, 0.9);
      sf.userData = { prompt: () => 'فتح خزنة الاستقبال [E]', action: () => cb.openSafe(374, () => cb.unlockFloor(f)) };
      interactables.push(sf);
    } else if (p === 'book_order') {
      const ord = ['red', 'blue', 'gold', 'green'], seq = [], meshes = {};
      addDrawer(11.5, 0, -Math.PI / 2, 'درج أمين المكتبة', '📄 ترتيب الكتب الأربعة', '«اسحب: الأحمر ← الأزرق ← الذهبي ← الزمردي»');
      addClue(-hw + 0.4, 2.2, 0, Math.PI / 2, ['1:أحمر 2:أزرق', '3:ذهبي 4:زمردي']);
      [{ id: 'red', n: 'الأحمر', c: 0xdc2626, x: -3 }, { id: 'blue', n: 'الأزرق', c: 0x2563eb, x: -1 }, { id: 'gold', n: 'الذهبي', c: 0xd97706, x: 1 }, { id: 'green', n: 'الزمردي', c: 0x16a34a, x: 3 }].forEach((b) => {
        const bm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.3), new THREE.MeshStandardMaterial({ color: b.c }));
        bm.position.set(b.x, 1.5, -hd + 0.8);
        bm.userData = {
          prompt: () => `سحب الكتاب ${b.n} [E]`,
          action: () => {
            if (seq.includes(b.id)) return; seq.push(b.id); bm.position.z += 0.35; cb.click();
            if (seq[seq.length - 1] !== ord[seq.length - 1]) { cb.error('ترتيب خاطئ!'); setTimeout(() => { seq.length = 0; Object.values(meshes).forEach(m => m.position.z = -hd + 0.8); }, 350); }
            else if (seq.length === 4) cb.unlockFloor(f);
          }
        };
        group.add(bm); interactables.push(bm); meshes[b.id] = bm;
      });
    } else if (p === 'clock_gears') {
      let g = 0, cH = 12, cM = 0;
      const dr = bank.makeInteractiveDrawer(); dr.position.set(-11, 1.7, -9.5); dr.rotation.y = Math.PI / 2; group.add(dr);
      dr.userData = { prompt: () => 'فحص الصندوق العلوي (فوق الصناديق!) [E]', action: () => { if (!g) { g++; cb.showReadableNote('⚙️ الترس الأول', 'وجدت الترس الأول! الساعة يجب ضبطها على 3:15، والترس الثاني بعالم الظل.'); } else cb.showToast('فارغ'); } };
      interactables.push(dr);
      addItem(10.5, 1.1, 4.0, 'الترس المظلم', 0x67e8f9, true, () => { g++; cb.showToast('أخذت الترس الثاني!'); });
      const clk = bank.makeGrandfatherClock(); clk.position.set(0, 0, -hd + 1.2); group.add(clk); addSolid(0, -hd + 1.2, 1.0, 0.8); this.animatedObjects.push(clk);
      const chk = () => { if (g >= 2 && cH === 3 && cM === 15) cb.unlockFloor(f); else cb.showToast(`الساعة ${cH}:${String(cM).padStart(2, '0')} | تروس: ${g}/2`); };
      for (const [bx, lbl, fn] of [[-0.36, 'ساعات [E]', () => { cH = (cH % 12) + 1; cb.gear(); chk(); }], [0.36, 'دقائق +15 [E]', () => { cM = (cM + 15) % 60; cb.gear(); chk(); }]]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 14), bank.M.brass); b.rotation.x = Math.PI / 2; b.position.set(bx, 1.65, -hd + 1.65);
        b.userData = { prompt: () => lbl, action: fn }; group.add(b); interactables.push(b);
      }
    } else if (p === 'statue_align') {
      const tgt = [2, 1, 3], stp = [0, 0, 0];
      addDrawer(0, -10, 0, 'درج المصلى', '📄 اتجاه التماثيل', '«وجّه التماثيل: 2 - 1 - 3»');
      addClue(-hw + 0.4, 2.2, 0, Math.PI / 2, ['التماثيل: 2 - 1 - 3']);
      [-6, 0, 6].forEach((bx, i) => {
        const ped = bank.makePedestalMesh(0xd4aa52); ped.position.set(bx, 0, 0);
        const bust = bank.spawnGLB('bust', group, bx, 1.2, 0, 0, 0.85) || bank.makeRelicMesh(0xd4aa52);
        if (!bank.glbs.bust) { bust.position.set(bx, 1.4, 0); group.add(bust); }
        bust.userData = { prompt: () => `تدوير تمثال ${i + 1} (${stp[i]}/4) [E]`, action: () => { stp[i] = (stp[i] + 1) % 4; bust.rotation.y = stp[i] * (Math.PI / 2); cb.click(); if (stp.every((v, k) => v === tgt[k])) cb.unlockFloor(f); } };
        group.add(ped); addSolid(bx, 0, 0.9, 0.9); interactables.push(bust);
      });
    } else if (p === 'lever_grid') {
      addDrawer(12, -2, -Math.PI / 2, 'درج المخطط الأمني', '📄 ترتيب الروافع', '«1 أعلى · 2 أسفل · 3 أعلى»');
      addDrawer(-12, -6, Math.PI / 2, 'درج الضابط', '📄 رمز خزنة البندقية (اختياري)', '«شيفرة خزنة السلاح: 619»');
      if (!state.inventory.has('RIFLE')) {
        const gSafe = bank.makeSafeMesh(); gSafe.position.set(-13.5, 1.05, 6); group.add(gSafe); addSolid(-13.5, 6, 1.0, 0.9);
        gSafe.userData = { prompt: () => 'خزنة البندقية السرية [E]', action: () => cb.openSafe(619, () => { state.inventory.add('RIFLE'); state.ammo = Math.min(5, state.ammo + 5); cb.onPickupItem('RIFLE', 'حصلت على البندقية (5 رصاصات)!'); if (state.returnPendingFromFloor !== null) cb.onRifleRecoveredReturn(); }) };
        interactables.push(gSafe);
      }
      const st = [false, true, false], want = [true, false, true];
      [[-5, -12, 1], [0, -12, -1], [5, -12, 1]].forEach(([lx, lz, s], idx) => {
        const lm = bank.makeLeverMesh(s); lm.position.set(lx, 1.6, lz);
        lm.userData = { prompt: () => `رافعة ${idx + 1} (${st[idx] ? 'أعلى' : 'أسفل'}) [E]`, action: () => { st[idx] = !st[idx]; cb.click(); const pv = lm.getObjectByName('pivot'); if (pv) pv.rotation.z = st[idx] ? 0 : s * 1.05; if (st.every((v, k) => v === want[k])) cb.unlockFloor(f); } };
        group.add(lm); interactables.push(lm);
      });
    } else if (p === 'cell_keys') {
      let keys = 0;
      addItem(-11, 1.0, -4, 'مفتاح الزنزانة A', 0xfacc15, false, () => { keys++; cb.showToast(`مفاتيح الزنازين: ${keys}/2`); });
      addDrawer(11, 4, -Math.PI / 2, 'درج السجان', '🗝️ مفتاح الزنزانة B', 'أخذت مفتاح الزنزانة B!', () => { keys++; });
      const lockPed = bank.makeSafeMesh(); lockPed.position.set(0, 1.05, -12); group.add(lockPed); addSolid(0, -12, 1.0, 0.9);
      lockPed.userData = { prompt: () => `فتح بوابة العنبر (${keys}/2 مفاتيح) [E]`, action: () => { if (keys >= 2) cb.unlockFloor(f); else cb.error('ابحث عن مفتاحي الزنزانتين أولاً!'); } };
      interactables.push(lockPed);
    } else if (p === 'valve_pressure') {
      let next = 1;
      addDrawer(0, 8, Math.PI, 'مذكرة الغلاية', '📄 ضغط البخار', '«أغلق الصمامات من الغرب إلى الشرق: 1 ← 2 ← 3»');
      [[-11, -3, 1], [0, -3, 2], [11, -3, 3]].forEach(([vx, vz, id]) => {
        const ped = bank.makePedestalMesh(0xf97316); ped.position.set(vx, 0, vz);
        ped.userData = { prompt: () => `إغلاق الصمام ${id} [E]`, action: () => { if (id === next) { next++; cb.gear(); ped.getObjectByName('placedGem').visible = true; if (next > 3) cb.unlockFloor(f); } else { next = 1; cb.error('ترتيب خاطئ! ابدأ من 1.'); } } };
        group.add(ped); addSolid(vx, vz, 0.9, 0.9); interactables.push(ped);
      });
    } else if (p === 'hospital_chart') {
      addDrawer(-10, -2, Math.PI / 2, 'ملف المريض 4', '📄 سجل العيادة', '«رمز خزنة العيادة: 418»');
      const sf = bank.makeSafeMesh(); sf.position.set(0, 1.05, -12); group.add(sf); addSolid(0, -12, 1.0, 0.9);
      sf.userData = { prompt: () => 'فتح خزنة الأدوية [E]', action: () => cb.openSafe(418, () => cb.unlockFloor(f)) };
      interactables.push(sf);
    } else if (p === 'generator_fuses') {
      let fuses = 0;
      addItem(-12, 0.9, 10, 'فيوز 1', 0x38bdf8, false, () => { fuses++; cb.showToast(`الفيوزات: ${fuses}/3`); });
      addItem(-10, 1.85, 2.5, 'فيوز 2 (فوق الصناديق!)', 0x38bdf8, false, () => { fuses++; cb.showToast(`الفيوزات: ${fuses}/3`); });
      addDrawer(11, -10, -Math.PI / 2, 'خزانة الكهرباء', '⚡ الفيوز الثالث', 'التقطت الفيوز الثالث!', () => { fuses++; });
      const gen = bank.makeSafeMesh(); gen.position.set(0, 1.05, -12); group.add(gen); addSolid(0, -12, 1.0, 0.9);
      gen.userData = { prompt: () => `تشغيل المولد (${fuses}/3 فيوزات) [E]`, action: () => { if (fuses >= 3) cb.unlockFloor(f); else cb.error(`ينقصك ${3 - fuses} فيوزات!`); } };
      interactables.push(gen);
    } else if (p === 'mirror_beam') {
      const ang = [0, 0, 0, 0], tgt = [1, 1, 3, 2];
      addDrawer(-12, 2, Math.PI / 2, 'درج المرصد', '📄 زوايا المرايا', '«1 - 1 - 3 - 2 (الرابعة في عالم الظل)»');
      [[-4, -4, false], [-4, 4, false], [4, 4, false], [4, -4, true]].forEach(([mx, mz, sh], i) => {
        const ped = bank.makePedestalMesh(sh ? 0x6be7ff : 0xe6bf73); ped.position.set(mx, 0, mz);
        const piv = new THREE.Group(); piv.position.set(mx, 1.45, mz);
        const fr = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, 0.1), bank.M.brass);
        const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.12), bank.M.mirror); gl.position.z = 0.06; piv.add(fr, gl);
        if (sh) { ped.visible = piv.visible = state.shadowRealm; shadowOnly.push(ped, piv); }
        fr.userData = { prompt: () => `مرآة ${i + 1} (${ang[i]}/4) [E]`, action: () => { ang[i] = (ang[i] + 1) % 4; piv.rotation.y = ang[i] * (Math.PI / 2); cb.click(); if (ang.every((v, k) => v === tgt[k])) cb.unlockFloor(f); } };
        group.add(ped, piv); addSolid(mx, mz, 0.9, 0.9); interactables.push(fr);
      });
    } else if (p === 'candle_ritual') {
      const ord = [3, 1, 5, 2, 4], seq = [], cands = [];
      addDrawer(-12, 0, Math.PI / 2, 'درج الوليمة', '📄 ترتيب الشمعدانات', '«3 ← 1 ← 5 ← 2 ← 4»');
      [[-2.5, -5, 1], [2.5, -5, 2], [0, 0, 3], [-2.5, 5, 4], [2.5, 5, 5]].forEach(([x, z, id]) => {
        const cm = bank.makeCandelabraMesh(); cm.position.set(x, 0.9, z);
        cm.userData = {
          prompt: () => `إشعال شمعدان ${id} [E]`,
          action: () => {
            if (seq.includes(id)) return; seq.push(id); cm.getObjectByName('flame').visible = true; cb.click();
            if (seq[seq.length - 1] !== ord[seq.length - 1]) { cb.error('خطأ!'); setTimeout(() => { seq.length = 0; cands.forEach(c => c.getObjectByName('flame').visible = false); }, 350); }
            else if (seq.length === 5) cb.unlockFloor(f);
          }
        };
        group.add(cm); interactables.push(cm); cands.push(cm);
      });
    } else if (p === 'trap_disarm') {
      let disarmed = 0;
      [[-5, -4], [0, 1], [5, -2]].forEach(([tx, tz], i) => {
        const tr = bank.spawnGLB('beartrap', group, tx, 0.02, tz, 0, 0.35) || bank.makePedestalMesh(0xf87171);
        if (!bank.glbs.beartrap) { tr.position.set(tx, 0, tz); group.add(tr); }
        let ok = false;
        tr.userData = { prompt: () => ok ? 'فخ معطل' : `تعطيل فخ النفق ${i + 1} [E]`, action: () => { if (ok) return; ok = true; disarmed++; cb.click(); if (disarmed >= 3) cb.unlockFloor(f); } };
        interactables.push(tr);
      });
    } else if (p === 'portrait_weights') {
      let w = 0;
      addDrawer(-11, -5, Math.PI / 2, 'مكتب المدير', '⚖️ الثقل الأول', 'أخذت الثقل النحاسي الأول!', () => { w++; });
      addItem(11, 1.0, 4, 'الثقل الثاني', 0xd97706, false, () => { w++; cb.showToast(`الأثقال: ${w}/2`); });
      const scale = bank.makePedestalMesh(0xd97706); scale.position.set(0, 0, -11); group.add(scale); addSolid(0, -11, 0.9, 0.9);
      scale.userData = { prompt: () => `وضع الأثقال (${w}/2) [E]`, action: () => { if (w >= 2) cb.unlockFloor(f); else cb.error('ابحث عن الثقلين أولاً!'); } };
      interactables.push(scale);
    } else if (p === 'bridge_counterweight') {
      let pulls = 0;
      [[-10, 0], [10, 0]].forEach(([cx, cz], i) => {
        const lm = bank.makeLeverMesh(i === 0 ? 1 : -1); lm.position.set(cx, 1.5, cz); let ok = false;
        lm.userData = { prompt: () => ok ? 'مشدود' : `سحب ثقل الجسر ${i + 1} [E]`, action: () => { if (ok) return; ok = true; pulls++; cb.gear(); if (pulls >= 2) cb.unlockFloor(f); } };
        group.add(lm); interactables.push(lm);
      });
    } else if (p === 'potion_mix') {
      const ord = ['A', 'B', 'C'], seq = [];
      addDrawer(-10, -4, Math.PI / 2, 'مكتب الجراحة', '🧪 وصفة المختبر', '«امزج المحاليل بالترتيب: الأزرق (A) ← الأخضر (B) ← القرمزي (C)»');
      [[-3, 0, 'A', 0x38bdf8], [0, -3, 'B', 0x22c55e], [3, 0, 'C', 0xef4444]].forEach(([px, pz, id, col]) => {
        const pm = bank.makePedestalMesh(col); pm.position.set(px, 0, pz); pm.getObjectByName('placedGem').visible = true;
        pm.userData = { prompt: () => `إضافة المحلول ${id} [E]`, action: () => { seq.push(id); cb.click(); if (seq[seq.length - 1] !== ord[seq.length - 1]) { seq.length = 0; cb.error('تفاعل خاطئ!'); } else if (seq.length === 3) cb.unlockFloor(f); } };
        group.add(pm); addSolid(px, pz, 0.9, 0.9); interactables.push(pm);
      });
    } else if (p === 'shadow_sigils') {
      let count = 0;
      addDrawer(0, 10, Math.PI, 'سجل الهيكس', '🌑 أختام الظل', '«فعّل تعويذة الظل لتفعيل الأختام الأربعة في القاعة.»');
      [[-4, -4], [4, -4], [-4, 4], [4, 4]].forEach(([sx, sz], i) => {
        const sig = bank.makeRelicMesh(0xa855f7); sig.position.set(sx, 1.2, sz); sig.visible = state.shadowRealm;
        let ok = false;
        sig.userData = { prompt: () => ok ? 'مفعّل' : `تفعيل الختم ${i + 1} [E]`, action: () => { if (ok) return; ok = true; sig.visible = false; count++; cb.click(); if (count >= 4) cb.unlockFloor(f); } };
        group.add(sig); interactables.push(sig); shadowOnly.push(sig);
      });
    } else if (p === 'bell_chimes') {
      const ord = [2, 3, 1], seq = [];
      addDrawer(-12, 0, Math.PI / 2, 'خزانة السرداب', '🔔 نغمة الأجراس', '«اقرع: الجرس 2 ← 3 ← 1»');
      [[-5, -5, 1], [0, -8, 2], [5, -5, 3]].forEach(([bx, bz, id]) => {
        const b = bank.makePedestalMesh(0xfbbf24); b.position.set(bx, 0, bz); b.getObjectByName('placedGem').visible = true;
        b.userData = { prompt: () => `قرع الجرس ${id} [E]`, action: () => { seq.push(id); cb.click(); if (seq[seq.length - 1] !== ord[seq.length - 1]) { seq.length = 0; cb.error('نغمة خاطئة!'); } else if (seq.length === 3) cb.unlockFloor(f); } };
        group.add(b); addSolid(bx, bz, 0.9, 0.9); interactables.push(b);
      });
    } else if (p === 'radio_freq') {
      let tuned = 0;
      addDrawer(11, -3, -Math.PI / 2, 'خزانة الإرسال', '📻 تردد الاستغاثة', '«اضبط أجهزة اللاسلكي الثلاثة.»');
      [[-7, 0], [0, -6], [7, 0]].forEach(([rx, rz], i) => {
        const r = bank.spawnGLB('radio', group, rx, 0.9, rz, 0, 0.4) || bank.makePedestalMesh(0x38bdf8);
        const tb = bank.makeTable(); tb.position.set(rx, 0, rz); group.add(tb); addSolid(rx, rz, 1.1, 1.1);
        let ok = false;
        r.userData = { prompt: () => ok ? 'مضبوط' : `ضبط اللاسلكي ${i + 1} [E]`, action: () => { if (ok) return; ok = true; tuned++; cb.gear(); if (tuned >= 3) cb.unlockFloor(f); } };
        interactables.push(r);
      });
    } else if (p === 'dual_emblems') {
      let em = 0;
      addDrawer(-12, -2, Math.PI / 2, 'مكتب المجلس', '📄 شيفرة الخزنة', '«رمز خزنة المجلس: 907»');
      const sf = bank.makeSafeMesh(); sf.position.set(11, 1.05, 4); group.add(sf); addSolid(11, 4, 1.0, 0.9);
      sf.userData = { prompt: () => 'فتح خزنة المجلس [E]', action: () => cb.openSafe(907, () => { em++; cb.showToast('حصلت على شعار الشمس!'); }) };
      interactables.push(sf);
      addItem(-11, 1.2, 8, 'شعار القمر (عالم الظل)', 0x67e8f9, true, () => { em++; cb.showToast('حصلت على شعار القمر!'); });
      const alt = bank.makePedestalMesh(0xfbbf24); alt.position.set(0, 0, -11); group.add(alt); addSolid(0, -11, 1.0, 1.0);
      alt.userData = { prompt: () => `وضع الشعارين (${em}/2) [E]`, action: () => { if (em >= 2) cb.unlockFloor(f); else cb.error('ابحث عن الشعارين!'); } };
      interactables.push(alt);
    } else {
      // Floor 20: final_sanctum
      let hasKey = false, lit = 0;
      addItem(-hw + 3, 1.1, -hd + 3, 'مفتاح الإنقاذ (عالم الظل)', 0xfef08a, true, () => { hasKey = true; cb.showToast('أمسكت بمفتاح الإنقاذ! أشعل الأختام الأربعة.'); });
      [[-4, -4], [4, -4], [-4, 4], [4, 4]].forEach(([cx, cz], i) => {
        const cm = bank.makeCandelabraMesh(); cm.position.set(cx, 0, cz); let ok = false;
        cm.userData = {
          prompt: () => ok ? 'مضاء' : `إشعال الختم الأخير ${i + 1} [E]`,
          action: () => { if (ok) return; if (!hasKey) { cb.error('التقط مفتاح الإنقاذ من عالم الظل أولاً!'); return; } ok = true; lit++; cm.getObjectByName('flame').visible = true; cb.click(); if (lit >= 4) cb.unlockFloor(f); }
        };
        group.add(cm); addSolid(cx, cz, 0.7, 0.7); interactables.push(cm);
      });
    }

    // Drowsy Sleep-Smoke Particles
    const pCount = 260, pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) { pPos[i * 3] = (Math.random() - 0.5) * 26; pPos[i * 3 + 1] = Math.random() * 4.2 + 0.2; pPos[i * 3 + 2] = (Math.random() - 0.5) * 24; }
    const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xb794f4, size: 0.52, transparent: true, opacity: 0.0, depthWrite: false });
    this.smokeParticles = new THREE.Points(pGeo, pMat); group.add(this.smokeParticles);

    group.updateMatrixWorld(true);
    this.activeFloor = { f, bp, group, interactables, shadowOnly, solids, monsterTargets, truthBeacons };
    return this.activeFloor;
  }
}

export function stepWorldPhysics(pos, state, world, dt) {
  const f = state.currentFloor, baseY = f * FLOOR_H;
  const fl = world.activeFloor; if (!fl) return baseY;
  const { hw, hd, walls, platforms, crawlBeams } = fl.bp;

  // Clamp outer hall bounds
  pos.x = THREE.MathUtils.clamp(pos.x, -hw + 0.5, hw - 0.5);
  pos.z = THREE.MathUtils.clamp(pos.z, -hd + 0.5, hd - 0.5);

  // Interior walls AABB circle pushout
  const r = 0.38;
  for (const w of walls) {
    const cx = Math.max(w.x0, Math.min(pos.x, w.x1)), cz = Math.max(w.z0, Math.min(pos.z, w.z1));
    const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) { const d = Math.sqrt(d2) || 0.001; pos.x = cx + (dx / d) * r; pos.z = cz + (dz / d) * r; }
  }

  // Low Crawl Beams block if player is standing upright (`!state.crouch`)!
  if (!state.crouch) {
    for (const b of crawlBeams) {
      const cx = Math.max(b.x - b.sx * 0.5, Math.min(pos.x, b.x + b.sx * 0.5));
      const cz = Math.max(b.z - b.sz * 0.5, Math.min(pos.z, b.z + b.sz * 0.5));
      const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) { const d = Math.sqrt(d2) || 0.001; pos.x = cx + (dx / d) * r; pos.z = cz + (dz / d) * r; }
    }
  }

  // Solids
  for (const s of fl.solids) {
    const cx = Math.max(s.x0, Math.min(pos.x, s.x1)), cz = Math.max(s.z0, Math.min(pos.z, s.z1));
    const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < 0.34 * 0.34) { const d = Math.sqrt(d2) || 0.001; pos.x = cx + (dx / d) * 0.34; pos.z = cz + (dz / d) * 0.34; }
  }

  // Vertical Gravity + Jumping + Elevated Platforms Landing!
  let groundY = baseY;
  for (const pl of platforms) {
    if (Math.abs(pos.x - pl.x) <= pl.sx * 0.5 + 0.15 && Math.abs(pos.z - pl.z) <= pl.sz * 0.5 + 0.15) {
      const topY = baseY + pl.sy;
      if (pos.y >= topY - 0.35) groundY = Math.max(groundY, topY);
    }
  }
  state.velY -= 16.5 * dt;
  pos.y += state.velY * dt;
  if (pos.y <= groundY) {
    if (!state.grounded && state.velY < -3.0) state.justLanded = true;
    pos.y = groundY;
    state.velY = 0;
    state.grounded = true;
  } else {
    state.grounded = false;
  }
  return pos.y;
}

export function checkWorldLOS(world, ax, az, bx, bz) {
  const fl = world.activeFloor;
  if (!fl) return true;
  return hasBlueprintLOS(fl.bp.walls, ax, az, bx, bz);
}
