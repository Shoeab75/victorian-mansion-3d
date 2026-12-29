import * as THREE from 'three';

function makeFinger(skinMat, gloveMat, len, rad) {
  const base = new THREE.Group();
  const s1 = new THREE.Mesh(new THREE.CapsuleGeometry(rad, len * 0.45, 4, 8), gloveMat);
  s1.rotation.x = Math.PI * 0.5; s1.position.z = -len * 0.28;
  const mid = new THREE.Group(); mid.position.z = -len * 0.54;
  const s2 = new THREE.Mesh(new THREE.CapsuleGeometry(rad * 0.82, len * 0.35, 4, 8), skinMat);
  s2.rotation.x = Math.PI * 0.5; s2.position.z = -len * 0.22;
  mid.add(s2); base.add(s1, mid);
  return { base, mid };
}

function makeCoatArm(side, skinMat, sleeveMat, gloveMat, brassMat) {
  const s = side === 'left' ? -1 : 1;
  const root = new THREE.Group();
  const pivot = new THREE.Group();

  // Long dark detective coat sleeve extending well past camera near plane (+0.32 back) -> zero cut-off edge!
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.048, 0.58, 14), sleeveMat);
  sleeve.rotation.x = Math.PI * 0.46;
  sleeve.position.set(0, -0.07, 0.25);

  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.038, 0.022, 14), new THREE.MeshStandardMaterial({ color: 0x5c4628, roughness: 0.45, metalness: 0.55 }));
  cuff.rotation.x = Math.PI * 0.46;
  cuff.position.set(0, -0.012, 0.012);

  const wrist = new THREE.Group();
  wrist.position.set(0, 0, -0.025);

  const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.036, 6, 12), gloveMat);
  palm.rotation.x = Math.PI * 0.5;
  palm.scale.set(1.05, 0.58, 1.0);
  palm.position.set(0, 0, -0.032);
  wrist.add(palm);

  const fingers = [
    [-s * 0.034, 0.002, -0.018, 0.040, 0.0086, -s * 0.45],
    [-s * 0.022, 0.004, -0.068, 0.052, 0.0076, 0],
    [-s * 0.007, 0.005, -0.072, 0.056, 0.0078, 0],
    [s * 0.008, 0.004, -0.069, 0.051, 0.0074, 0],
    [s * 0.022, 0.002, -0.064, 0.043, 0.0068, 0],
  ].map(([fx, fy, fz, l, r, yaw]) => {
    const f = makeFinger(skinMat, gloveMat, l, r);
    f.base.position.set(fx, fy, fz); f.base.rotation.y = yaw;
    wrist.add(f.base);
    return f;
  });

  const mount = new THREE.Group();
  mount.position.set(0, 0.015, -0.055);
  wrist.add(mount);

  pivot.add(sleeve, cuff, wrist);
  root.add(pivot);
  return { root, pivot, wrist, fingers, mount };
}

export class FirstPersonRig {
  constructor(M) {
    this.M = M;
    this.root = new THREE.Group();
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x221b18, roughness: 0.72, metalness: 0.12 });
    const coatMat = new THREE.MeshStandardMaterial({ color: 0x16141b, roughness: 0.88 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc9a38c, roughness: 0.62 });

    this.left = makeCoatArm('left', skinMat, coatMat, gloveMat, M.brass);
    this.right = makeCoatArm('right', skinMat, coatMat, gloveMat, M.brass);
    this.left.root.position.set(-0.27, -0.25, -0.32);
    this.right.root.position.set(0.27, -0.25, -0.32);

    this.lanternLight = new THREE.PointLight(0xffbe6b, 0, 24, 1.15);
    this.lanternLight.position.set(0, 0.05, -0.08);
    this.left.mount.add(this.lanternLight);

    this.muzzleFlash = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.18, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.92 })
    );
    this.muzzleFlash.rotation.x = -Math.PI / 2;
    this.muzzleFlash.position.set(0.02, 0.05, -0.78);
    this.muzzleFlash.visible = false;
    this.muzzleLight = new THREE.PointLight(0xffaa33, 0, 16, 1.5);
    this.muzzleLight.position.set(0.02, 0.06, -0.72);
    this.right.mount.add(this.muzzleFlash, this.muzzleLight);

    this.spellRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.01, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.9 })
    );
    this.spellRing.position.set(0, -0.06, -0.52);
    this.spellRing.visible = false;

    this.backpackGroup = new THREE.Group();
    this.backpackGroup.visible = false;

    this.root.add(this.left.root, this.right.root, this.spellRing, this.backpackGroup);

    this.leftEquip = 'none'; this.rightEquip = 'none';
    this.lanternMesh = null; this.rifleMesh = null;
    this.grabT = 0; this.spellT = 0; this.recoilT = 0; this.bagPullT = 0; this.drowsyT = 0; this.landDip = 0;
  }

  attachBackpackModel(model) {
    if (!model) return;
    model.scale.setScalar(0.24 / (model.userData.naturalHeight || 1));
    this.backpackGroup.add(model);
  }

  setEquip(slot, itemId, bank) {
    if (slot === 'left') {
      this.leftEquip = itemId;
      const on = itemId === 'LANTERN';
      if (on && !this.lanternMesh) {
        bank.spawnLazyGLB('lantern', this.left.mount, 0, -0.06, -0.04, 0, 0.22).then((m) => {
          if (m) { this.lanternMesh = m; m.visible = (this.leftEquip === 'LANTERN'); }
        });
      }
      if (this.lanternMesh) this.lanternMesh.visible = on;
    } else if (slot === 'right') {
      this.rightEquip = itemId;
      const on = itemId === 'RIFLE';
      if (on && !this.rifleMesh) {
        bank.spawnLazyGLB('rifle', this.right.mount, -0.02, -0.02, -0.22, Math.PI, 0.14).then((m) => {
          if (m) {
            m.rotation.set(0, Math.PI, 0);
            this.rifleMesh = m; m.visible = (this.rightEquip === 'RIFLE');
          }
        });
      }
      if (this.rifleMesh) this.rifleMesh.visible = on;
    }
  }

  playGrab() { this.grabT = 0.42; }
  playSpellCast(col = 0xa855f7) { this.spellRing.material.color.setHex(col); this.spellT = 1.0; }
  playRecoil() { this.recoilT = 0.34; }
  playBackpackPull() { this.bagPullT = 0.55; }
  playLandDip() { this.landDip = 0.28; }
  setDrowsy(v) { this.drowsyT = v; }

  _poseFingers(arm, baseCurl, midCurl, spread = 0) {
    arm.fingers.forEach((f, idx) => {
      const m = idx === 0 ? 0.55 : 1.0;
      f.base.rotation.x = -baseCurl * m;
      f.mid.rotation.x = -midCurl * m;
      if (idx > 0) f.base.rotation.z = (idx - 2.5) * spread;
    });
  }

  update(dt, t, { moving, sprint, crouch, airborne, shadowRealm }) {
    if (this.grabT > 0) this.grabT = Math.max(0, this.grabT - dt);
    if (this.spellT > 0) this.spellT = Math.max(0, this.spellT - dt);
    if (this.recoilT > 0) this.recoilT = Math.max(0, this.recoilT - dt);
    if (this.bagPullT > 0) this.bagPullT = Math.max(0, this.bagPullT - dt);
    if (this.landDip > 0) this.landDip = Math.max(0, this.landDip - dt);

    const freq = sprint ? 11.5 : (moving ? 7.8 : 2.1);
    const amp = airborne ? 0.004 : (moving ? (sprint ? 0.022 : 0.013) : 0.004);
    const bobY = Math.sin(t * freq) * amp - (this.landDip > 0 ? Math.sin((this.landDip / 0.28) * Math.PI) * 0.065 : 0);
    const bobX = Math.cos(t * freq * 0.5) * amp * 0.7;
    const airY = airborne ? 0.035 : (crouch ? -0.045 : 0);

    const hasLantern = this.leftEquip === 'LANTERN';
    let lx = -0.27 + bobX, ly = -0.25 + bobY + airY, lz = -0.32;
    let lPitch = hasLantern ? 0.16 : -0.06 + Math.sin(t * 1.9) * 0.03, lYaw = 0.06;
    if (hasLantern) { lx = -0.23 + bobX * 0.6; ly = -0.20 + bobY * 0.8 + airY; lz = -0.38; }

    const hasRifle = this.rightEquip === 'RIFLE';
    let rx = 0.27 - bobX, ry = -0.25 - bobY + airY, rz = -0.32;
    let rPitch = hasRifle ? 0.04 : -0.05 + Math.cos(t * 2.0) * 0.03, rYaw = -0.05;
    if (hasRifle) { rx = 0.17 - bobX * 0.4; ry = -0.21 + bobY * 0.5 + airY; rz = -0.34; }

    if (this.grabT > 0) {
      const p = Math.sin((this.grabT / 0.42) * Math.PI);
      rz -= p * 0.20; rx -= p * 0.09; ry += p * 0.08; rPitch += p * 0.36;
    }
    if (this.recoilT > 0) {
      const p = Math.sin((this.recoilT / 0.34) * Math.PI);
      rz += p * 0.09; ry += p * 0.04; rPitch += p * 0.26;
      this.muzzleFlash.visible = this.recoilT > 0.26;
      this.muzzleLight.intensity = this.recoilT > 0.24 ? 18 : 0;
    } else { this.muzzleFlash.visible = false; this.muzzleLight.intensity = 0; }

    if (this.spellT > 0) {
      const p = Math.sin((this.spellT / 1.0) * Math.PI);
      lx = THREE.MathUtils.lerp(lx, -0.10, p); rx = THREE.MathUtils.lerp(rx, 0.10, p);
      ly = THREE.MathUtils.lerp(ly, -0.14, p); ry = THREE.MathUtils.lerp(ry, -0.14, p);
      lz = THREE.MathUtils.lerp(lz, -0.42, p); rz = THREE.MathUtils.lerp(rz, -0.42, p);
      lPitch += p * 0.62; rPitch += p * 0.62; lYaw = -p * 0.42; rYaw = p * 0.42;
      this.spellRing.visible = true; this.spellRing.rotation.z = t * 5.0;
      this.spellRing.scale.setScalar(0.55 + (1 - this.spellT) * 1.25);
    } else this.spellRing.visible = false;

    if (this.bagPullT > 0) {
      const p = 1 - Math.abs((this.bagPullT / 0.55) * 2 - 1);
      this.backpackGroup.visible = true;
      this.backpackGroup.position.set(-0.22 * (1 - p), -0.42 + p * 0.26, -0.15 - p * 0.42);
      this.backpackGroup.rotation.y = (1 - p) * 1.4;
      lx = THREE.MathUtils.lerp(lx, -0.16, p); rx = THREE.MathUtils.lerp(rx, 0.16, p);
    } else this.backpackGroup.visible = false;

    if (this.drowsyT > 0.01) { ly -= this.drowsyT * 0.09; ry += Math.sin(t * 4) * 0.05 * this.drowsyT; rPitch += 0.4 * this.drowsyT; }

    this.left.root.position.set(lx, ly, lz); this.left.pivot.rotation.set(lPitch, lYaw, 0);
    this.right.root.position.set(rx, ry, rz); this.right.pivot.rotation.set(rPitch, rYaw, 0);

    const idleF = 0.25 + Math.sin(t * 2.1) * 0.05;
    if (this.spellT > 0) { this._poseFingers(this.left, 0.15, 0.15, 0.11); this._poseFingers(this.right, 0.15, 0.15, 0.11); }
    else {
      this._poseFingers(this.left, hasLantern ? 0.88 : idleF, hasLantern ? 0.95 : idleF);
      const rc = this.grabT > 0 ? Math.sin((this.grabT / 0.42) * Math.PI) * 1.05 : (hasRifle ? 0.85 : idleF);
      this._poseFingers(this.right, rc, rc * 1.05);
    }

    if (hasLantern) { this.lanternLight.color.setHex(shadowRealm ? 0xa78bfa : 0xffbe6b); this.lanternLight.intensity = 16 + Math.sin(t * 11) * 0.9; }
    else { this.lanternLight.color.setHex(shadowRealm ? 0x7c3aed : 0x8ea4c8); this.lanternLight.intensity = shadowRealm ? 6.0 : 3.8; }
  }
}
