// 20 Distinct Architectural Floor Plans: unique walls, jump crates, crouch pipes, hiding nooks & rich clutter!
export function getFloorBlueprint(f) {
  const hw = f % 2 === 0 ? 17 : 15;
  const hd = f % 3 === 0 ? 16 : 14;
  const theme = f < 5 ? 'manor' : (f < 9 ? 'asylum' : (f < 14 ? 'catacomb' : (f < 18 ? 'industrial' : 'sanctum')));
  const walls = [];
  const pillars = [];
  const platforms = []; // Jumpable crates / catwalks: { x, z, sx, sy, sz }
  const crawlBeams = []; // Low pipes/beams requiring Crouch [C]: { x, z, sx, sz, botY }
  const hideSpots = [];  // Lockers or narrow tight wall nooks: { x, z, ry, kind }
  const clutter = [];    // { key, x, z, y, ry, h, solid, lazy }

  const addWall = (x0, z0, x1, z1, h = 6.0) => walls.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), h });

  // Outer perimeter walls (unique dimensions per floor)
  addWall(-hw - 0.4, -hd, -hw, hd);
  addWall(hw, -hd, hw + 0.4, hd);
  addWall(-hw, hd, hw, hd + 0.4);
  addWall(-hw, -hd - 0.4, hw, -hd);

  // Unique interior geometry per floor index (0..19)
  switch (f) {
    case 0: // Grand Foyer: twin symmetric parlor wings + center pillars
      addWall(-8.5, -14, -8.1, -6.5); addWall(-8.5, -3.2, -8.1, 3.2); addWall(-8.5, 6.5, -8.1, 14);
      addWall(8.1, -14, 8.5, -6.5); addWall(8.1, -3.2, 8.5, 3.2); addWall(8.1, 6.5, 8.5, 14);
      pillars.push([-4.5, -6], [4.5, -6], [-4.5, 6], [4.5, 6]);
      hideSpots.push({ x: -15.6, z: 11.5, ry: Math.PI * 0.75, kind: 'wardrobe' });
      break;
    case 1: // Maze Library: staggered bookshelf walls creating winding reading aisles
      addWall(-9.5, -10, -9.1, 5); addWall(-3.5, -5, -3.1, 11); addWall(3.1, -11, 3.5, 5); addWall(9.1, -5, 9.5, 10);
      hideSpots.push({ x: 13.5, z: -12.2, ry: Math.PI, kind: 'wardrobe' }, { x: -13.5, z: 12.2, ry: 0, kind: 'nook' });
      break;
    case 2: // Clocktower Gears: elevated wooden crate platforms requiring JUMP + low horizontal shaft to crouch!
      addWall(-7, -14, -6.6, -2); addWall(6.6, -14, 7, -2);
      platforms.push({ x: -11, z: -6, sx: 2.4, sy: 0.9, sz: 2.4 }, { x: -11, z: -9.5, sx: 2.4, sy: 1.7, sz: 2.4 }, { x: 11, z: 4, sx: 2.6, sy: 1.0, sz: 2.6 });
      crawlBeams.push({ x: 0, z: -4, sx: 13.2, sz: 0.8, botY: 1.15 });
      hideSpots.push({ x: -15.2, z: 12, ry: Math.PI * 0.5, kind: 'wardrobe' });
      break;
    case 3: // Cross Chapel: + shaped sanctum with four corner chapels
      addWall(-15, -4.5, -5.5, -4.1); addWall(5.5, -4.5, 15, -4.1);
      addWall(-15, 4.1, -5.5, 4.5); addWall(5.5, 4.1, 15, 4.5);
      pillars.push([-5, -5], [5, -5], [-5, 5], [5, 5]);
      hideSpots.push({ x: 13.5, z: 12.5, ry: -Math.PI * 0.75, kind: 'wardrobe' });
      break;
    case 4: // Armory Vault: armored cage dividers & stacked military crates for jump shortcuts
      addWall(-10, -14, -9.6, 8); addWall(9.6, -8, 10, 14);
      addWall(-4, -2, 4, -1.6);
      platforms.push({ x: -5, z: 4, sx: 2.2, sy: 0.9, sz: 2.2 }, { x: 5, z: -6, sx: 2.2, sy: 0.95, sz: 2.2 });
      hideSpots.push({ x: -15.5, z: -12, ry: Math.PI * 0.25, kind: 'wardrobe' });
      break;
    case 5: // Cellblock: 4 iron-barred jail cells along East & West corridors
      for (const z of [-8, 0, 8]) { addWall(-15, z - 0.2, -6.5, z + 0.2); addWall(6.5, z - 0.2, 15, z + 0.2); }
      clutter.push({ key: 'archBars', x: -6.5, z: -4, y: 0, ry: Math.PI / 2, h: 3.4 }, { key: 'archBars', x: 6.5, z: 4, y: 0, ry: -Math.PI / 2, h: 3.4 });
      hideSpots.push({ x: -13.5, z: -11.5, ry: Math.PI * 0.5, kind: 'wardrobe' }, { x: 13.5, z: 11.5, ry: -Math.PI * 0.5, kind: 'nook' });
      break;
    case 6: // Boiler Basement: long industrial pipe runs & crouch tunnels
      addWall(-9, -11, -8.6, 9); addWall(8.6, -9, 9, 11);
      crawlBeams.push({ x: -4.2, z: 0, sx: 8.0, sz: 0.9, botY: 1.1 }, { x: 4.2, z: -5, sx: 8.0, sz: 0.9, botY: 1.1 });
      platforms.push({ x: 0, z: 5, sx: 2.5, sy: 0.9, sz: 2.5 });
      hideSpots.push({ x: -15.2, z: 12.2, ry: Math.PI * 0.5, kind: 'wardrobe' }, { x: 15.2, z: -12.2, ry: -Math.PI * 0.5, kind: 'wardrobe' });
      break;
    case 7: // Hospital Ward: 4 patient room cubicles with old beds (can hide inside nook/wardrobe!)
      for (const z of [-6.5, 6.5]) { addWall(-15, z, -5.5, z + 0.35); addWall(5.5, z, 15, z + 0.35); }
      hideSpots.push({ x: -13.8, z: 0, ry: Math.PI * 0.5, kind: 'wardrobe' }, { x: 13.8, z: 0, ry: -Math.PI * 0.5, kind: 'nook' });
      break;
    case 8: // Crate Warehouse: jump-course across stacked cargo crates + maze aisles
      addWall(-5, -14, -4.6, 4); addWall(4.6, -4, 5, 14);
      platforms.push(
        { x: -10, z: 6, sx: 2.5, sy: 0.85, sz: 2.5 }, { x: -10, z: 2.5, sx: 2.5, sy: 1.6, sz: 2.5 },
        { x: 10, z: -5, sx: 2.6, sy: 0.9, sz: 2.6 }, { x: 10, z: -9, sx: 2.6, sy: 1.65, sz: 2.6 }
      );
      hideSpots.push({ x: -15.5, z: -12.2, ry: Math.PI * 0.25, kind: 'wardrobe' }, { x: 15.5, z: 12.2, ry: -Math.PI * 0.75, kind: 'nook' });
      break;
    case 9: // Atrium Ring: 8-pillar grand rotunda with circular inner sight-blockers
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        pillars.push([Math.cos(a) * 6.8, Math.sin(a) * 6.8]);
      }
      addWall(-15, -0.2, -10.5, 0.2); addWall(10.5, -0.2, 15, 0.2);
      hideSpots.push({ x: -13.5, z: 12, ry: Math.PI * 0.75, kind: 'wardrobe' }, { x: 13.5, z: -12, ry: -Math.PI * 0.25, kind: 'wardrobe' });
      break;
    case 10: // Dining Banquet: central monumental table lane + side serving rooms
      addWall(-9, -12, -8.6, 10); addWall(8.6, -10, 9, 12);
      platforms.push({ x: 0, z: 0, sx: 2.6, sy: 0.88, sz: 9.0 }); // Long banquet table you can even hop onto!
      hideSpots.push({ x: -15.2, z: -12, ry: Math.PI * 0.5, kind: 'wardrobe' }, { x: 15.2, z: 12, ry: -Math.PI * 0.5, kind: 'nook' });
      break;
    case 11: // Sewer Tunnels: tight parallel stone channels + low ceiling bars + jump boards over traps
      addWall(-10, -14, -9.6, 10); addWall(-3.2, -10, -2.8, 14); addWall(2.8, -14, 3.2, 10); addWall(9.6, -10, 10, 14);
      crawlBeams.push({ x: -6.4, z: 2, sx: 5.8, sz: 0.8, botY: 1.1 }, { x: 6.4, z: -3, sx: 5.8, sz: 0.8, botY: 1.1 });
      platforms.push({ x: 0, z: -6, sx: 2.2, sy: 0.75, sz: 2.2 }, { x: 0, z: 6, sx: 2.2, sy: 0.75, sz: 2.2 });
      hideSpots.push({ x: -13.5, z: 12.2, ry: Math.PI * 0.5, kind: 'nook' }, { x: 13.5, z: -12.2, ry: -Math.PI * 0.5, kind: 'wardrobe' });
      break;
    case 12: // Office Labyrinth: dense cubicles
      for (const x of [-8, 0, 8]) addWall(x - 0.2, -8, x + 0.2, 8);
      addWall(-8, -0.2, -3, 0.2); addWall(3, -0.2, 8, 0.2);
      hideSpots.push({ x: -14, z: -12, ry: Math.PI * 0.25, kind: 'wardrobe' }, { x: 14, z: 12, ry: -Math.PI * 0.75, kind: 'nook' });
      break;
    case 13: // Twin Bridge: elevated side walkways + gap planks to jump across
      addWall(-6, -15, -5.6, -4); addWall(-6, 4, -5.6, 15);
      addWall(5.6, -15, 6, -4); addWall(5.6, 4, 6, 15);
      platforms.push({ x: -2.6, z: 0, sx: 2.6, sy: 0.9, sz: 2.8 }, { x: 2.6, z: 0, sx: 2.6, sy: 0.9, sz: 2.8 }, { x: 0, z: -8, sx: 2.5, sy: 0.85, sz: 2.5 });
      hideSpots.push({ x: -13.2, z: 12.2, ry: Math.PI * 0.5, kind: 'wardrobe' });
      break;
    case 14: // Operating Room: central glass/wall theater ring + surgical side bays
      addWall(-7, -7, -6.6, 7); addWall(6.6, -7, 7, 7); addWall(-7, -7.4, -2, -7); addWall(2, -7.4, 7, -7);
      hideSpots.push({ x: -13.5, z: -12, ry: Math.PI * 0.25, kind: 'wardrobe' }, { x: 13.5, z: 12, ry: -Math.PI * 0.75, kind: 'nook' });
      break;
    case 15: // Mirror Hex: angled chambers & center hex pillars
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; pillars.push([Math.cos(a) * 6.0, Math.sin(a) * 6.0]); }
      addWall(-11, -9, -10.6, 9); addWall(10.6, -9, 11, 9);
      hideSpots.push({ x: -15.5, z: 12, ry: Math.PI * 0.5, kind: 'wardrobe' }, { x: 15.5, z: -12, ry: -Math.PI * 0.5, kind: 'wardrobe' });
      break;
    case 16: // Catacomb: stone bone vaults + broken columns + tight crawl passages
      addWall(-8, -14, -7.6, 6); addWall(7.6, -6, 8, 14);
      crawlBeams.push({ x: 0, z: 3, sx: 14.5, sz: 0.9, botY: 1.1 });
      pillars.push([-3.5, -5], [3.5, 6]);
      hideSpots.push({ x: -13.5, z: -12, ry: Math.PI * 0.25, kind: 'nook' }, { x: 13.5, z: 12, ry: -Math.PI * 0.75, kind: 'wardrobe' });
      break;
    case 17: // Storage Warehouse: high-density crate stacks + catwalk bridges
      addWall(-9, -9, 3, -8.6); addWall(-3, 8.6, 9, 9);
      platforms.push({ x: -6, z: 0, sx: 2.6, sy: 0.9, sz: 2.6 }, { x: -6, z: -4, sx: 2.6, sy: 1.6, sz: 2.6 }, { x: 6, z: 2, sx: 2.6, sy: 0.95, sz: 2.6 });
      hideSpots.push({ x: -13.8, z: 12, ry: Math.PI * 0.5, kind: 'wardrobe' }, { x: 13.8, z: -12, ry: -Math.PI * 0.5, kind: 'nook' });
      break;
    case 18: // Council Chambers: twin chambers + raised center podium
      addWall(-7.5, -14, -7.1, 7); addWall(7.1, -7, 7.5, 14);
      platforms.push({ x: 0, z: -2, sx: 3.4, sy: 0.75, sz: 3.4 });
      pillars.push([-4, -9], [4, -9], [-4, 8], [4, 8]);
      hideSpots.push({ x: -15.5, z: -12, ry: Math.PI * 0.25, kind: 'wardrobe' }, { x: 15.5, z: 12, ry: -Math.PI * 0.75, kind: 'wardrobe' });
      break;
    default: // Floor 20: Penthouse Sanctum (grand multi-ring arena with high pillars, crates, & secret nooks)
      for (const [px, pz] of [[-6, -6], [6, -6], [-6, 6], [6, 6], [0, -10]]) pillars.push([px, pz]);
      addWall(-11, -11, -10.6, 4); addWall(10.6, -4, 11, 11);
      platforms.push({ x: -4, z: 0, sx: 2.2, sy: 0.9, sz: 2.2 }, { x: 4, z: 0, sx: 2.2, sy: 0.9, sz: 2.2 });
      hideSpots.push({ x: -13.5, z: 12.2, ry: Math.PI * 0.5, kind: 'wardrobe' }, { x: 13.5, z: -12.2, ry: -Math.PI * 0.5, kind: 'nook' });
      break;
  }

  // Fill every room richly with Blender-crafted 3D GLB clutter
  const pool = theme === 'asylum'
    ? ['bedHospital', 'medicalBox', 'woodenTable', 'deskLamp', 'armChair', 'barrelPH', 'alchemyTable']
    : (theme === 'industrial'
      ? ['barrel', 'barrelPH', 'pipes', 'pipeLamp', 'milCrate', 'crate', 'radio']
      : (theme === 'catacomb'
        ? ['beartrap', 'candTall', 'barrel', 'crate', 'gothicStatue', 'alchemyTable']
        : ['woodenTable', 'armChair', 'bookshelf', 'sofa', 'booksSet', 'candleHolders', 'radio', 'gothicStatue']));

  const slots = [
    [-hw + 2.2, -hd + 2.2], [hw - 2.2, -hd + 2.2], [-hw + 2.2, hd - 2.2], [hw - 2.2, hd - 2.2],
    [-hw + 2.4, -2.5], [-hw + 2.4, 3.5], [hw - 2.4, -3.5], [hw - 2.4, 2.5],
    [-4.2, -hd + 2.4], [4.2, -hd + 2.4], [-5.2, hd - 2.6], [5.2, hd - 2.6],
    [-7.2, -8.5], [7.2, -8.5], [-7.2, 8.5], [7.2, 8.5],
    [-12.2, 0.5], [12.2, -0.5], [0, -hd + 1.8], [-2.5, 9.8], [2.5, 9.8],
    [-11.8, -7.2], [11.8, 7.2]
  ];
  slots.forEach(([sx, sz], i) => {
    // Avoid blocking perimeter spawn (0, hd - 2.2) or hiding spots
    if (Math.hypot(sx, sz - (hd - 2.2)) < 2.8) return;
    if (hideSpots.some(h => Math.hypot(sx - h.x, sz - h.z) < 2.2)) return;
    if (platforms.some(p => Math.abs(sx - p.x) < p.sx && Math.abs(sz - p.z) < p.sz)) return;
    const key = pool[(i + f * 3) % pool.length];
    const H_MAP = { bookshelf: 2.4, gothicStatue: 1.75, bedHospital: 1.1, pipes: 0.75, couchL: 1.0, sofa: 1.0, medicalBox: 0.24, booksSet: 0.28, candleHolders: 0.85, deskLamp: 0.42, mantelClock: 0.42, beartrap: 0.16, radio: 0.38, alchemyTable: 1.15 };
    const h = H_MAP[key] || 0.88;
    clutter.push({ key, x: sx, z: sz, y: 0, ry: ((i * 1.3 + f) % 6.28), h, lazy: false, solid: true });
  });

  // Always scatter cobwebs in upper corners + small crates/barrels + frames
  clutter.push(
    { key: 'cobweb', x: -hw + 1, z: -hd + 1, y: 3.6, ry: 0.7, h: 1.5, lazy: false, solid: false },
    { key: 'cobweb', x: hw - 1, z: hd - 1, y: 3.6, ry: -2.4, h: 1.5, lazy: false, solid: false },
    { key: 'frame', x: 0, z: -hd + 0.35, y: 2.3, ry: 0, h: 1.25, lazy: true, solid: false },
    { key: 'frame', x: -hw + 0.35, z: 0, y: 2.3, ry: Math.PI / 2, h: 1.25, lazy: true, solid: false }
  );

  return { hw, hd, theme, walls, pillars, platforms, crawlBeams, hideSpots, clutter };
}

export function hasBlueprintLOS(walls, ax, az, bx, bz) {
  for (const w of walls) {
    // Cohen-Sutherland / slab intersection in 2D XZ against interior walls
    const dx = bx - ax, dz = bz - az;
    let tmin = 0, tmax = 1;
    if (Math.abs(dx) < 1e-6) { if (ax < w.x0 || ax > w.x1) continue; }
    else {
      let t1 = (w.x0 - ax) / dx, t2 = (w.x1 - ax) / dx;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }
    if (Math.abs(dz) < 1e-6) { if (az < w.z0 || az > w.z1) continue; }
    else {
      let t1 = (w.z0 - az) / dz, t2 = (w.z1 - az) / dz;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }
    return false;
  }
  return true;
}
