import CAMPUS_LAYOUT from '/campus-layout.json' with { type: 'json' };

export function createCampus(THREE, scene, sharedMaterials) {
  const solids = [];
  const lights = [];
  const mats = {
    grass: sharedMaterials.grass,
    concrete: sharedMaterials.concrete,
    wall: new THREE.MeshStandardMaterial({ color: '#dedfd5', roughness: 0.86 }),
    red: new THREE.MeshStandardMaterial({ color: '#873f37', roughness: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ color: '#766b59', roughness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({ color: '#547c84', roughness: 0.36, metalness: 0.12, emissive: '#0b1417' }),
    column: new THREE.MeshStandardMaterial({ color: '#eeece3', roughness: 0.82 }),
    track: new THREE.MeshStandardMaterial({ color: '#a95349', roughness: 0.94 }),
    green: new THREE.MeshStandardMaterial({ color: '#57794b', roughness: 1 }),
    bark: sharedMaterials.bark,
    sign: new THREE.MeshStandardMaterial({ color: '#58382f', roughness: 0.9 }),
    gold: new THREE.MeshStandardMaterial({ color: '#c59c52', metalness: 0.45, roughness: 0.43 })
  };

  function box(x, y, z, sx, sy, sz, mat, solid = false) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    if (solid) solids.push({ minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2 });
    return mesh;
  }

  function building(x, z, width, depth, floors, title, facing = -1) {
    const floorHeight = 4.1;
    const height = floors * floorHeight;
    box(x, height / 2, z, width, height, depth, mats.wall, true);
    box(x, 0.24, z, width + 1.5, 0.48, depth + 1.5, mats.red);
    box(x, height + 0.25, z, width + 2.6, 0.5, depth + 2.6, mats.tile);
    const frontZ = z + facing * (depth / 2 + 0.12);
    const cols = Math.max(8, Math.floor(width / 4.5));
    for (let floor = 0; floor < floors; floor++) {
      for (let col = 0; col < cols; col++) {
        const wx = x - width / 2 + 2.5 + col * (width - 5) / Math.max(1, cols - 1);
        const wy = floor * floorHeight + (floor === 0 ? 2.15 : 2.25);
        if (floor === 0 && Math.abs(wx - x) < 5.2) continue;
        const pane = box(wx, wy, frontZ, 1.85, floor === 0 ? 1.75 : 1.55, 0.12, mats.glass);
        lights.push(pane.material);
        box(wx, floor * floorHeight + 0.35, frontZ, 1.9, 0.35, 0.25, mats.column);
      }
      box(x, floor * floorHeight + 3.42, frontZ, width + 0.25, 0.2, 0.4, mats.column);
    }
    for (const side of [-1, 1]) {
      box(x + side * (width / 2 + 0.16), height / 2, z, 0.34, height + 0.3, depth, mats.column);
    }
    const namePlate = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(width * 0.5, 24), 2.6), label(title));
    namePlate.position.set(x, height - 2, frontZ + facing * 0.08);
    if (facing > 0) namePlate.rotation.y = Math.PI;
    scene.add(namePlate);
  }

  function label(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 768; canvas.height = 160;
    const context = canvas.getContext('2d');
    context.fillStyle = '#f1eee5'; context.fillRect(0, 0, 768, 160);
    context.fillStyle = '#70443a'; context.font = 'bold 68px serif'; context.textAlign = 'center';
    context.fillText(text, 384, 105);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 });
  }

  // The reported campus occupies roughly 350 mu. Keep the recreation on a
  // one-world-unit-per-metre grid and reserve uncertainty for footprints.
  box(0, -0.35, -45, 480, 0.7, 490, mats.grass);
  box(0, -0.04, 107, 18, 0.12, 104, mats.concrete);
  box(0, -0.03, 112, 117, 0.15, 64, mats.concrete);
  box(0, 0.02, 110, 100, 0.12, 43, mats.column);
  box(0, 0.09, 109, 9, 0.13, 38, mats.red);

  // Entrance monument, open-book school motto and flag courtyard.
  box(-25, 3.1, 155, 1.5, 6.2, 1.8, mats.red, true);
  box(25, 3.1, 155, 1.5, 6.2, 1.8, mats.red, true);
  box(0, 5.9, 155, 51, 1, 2.2, mats.red);
  box(0, 6.7, 155, 43, 0.2, 0.18, mats.gold);
  const gateText = new THREE.Mesh(new THREE.PlaneGeometry(38, 2.8), label('曲 江 中 学'));
  gateText.position.set(0, 5.8, 156.17); scene.add(gateText);
  box(0, 0.15, 111, 9.5, 0.3, 8, mats.red);
  box(0, 0.35, 111, 8, 0.2, 6, mats.gold);
  box(0, 0.6, 110, 5.3, 0.3, 3.8, mats.column);
  const flagpole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 15, 10), mats.column);
  flagpole.position.set(0, 7.5, 110); scene.add(flagpole);
  const pennant = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.1), new THREE.MeshStandardMaterial({ color: '#b33f35', side: THREE.DoubleSide, roughness: 0.85 }));
  pennant.position.set(1.8, 13.5, 110); scene.add(pennant);

  // Shallow modular arc reproduces the photographed signature facade.
  for (let i = 0; i < 15; i++) {
    const theta = -0.42 + i * 0.84 / 14;
    const r = 200;
    const x = Math.sin(theta) * r;
    const z = -110 + Math.cos(theta) * r;
    const yaw = theta;
    for (let floor = 0; floor < 5; floor++) {
      const y = 2.1 + floor * 4.05;
      if (floor === 0 && i >= 6 && i <= 8) {
        for (const side of [-1, 1]) {
          const col = box(x + Math.cos(yaw) * side * 5, 2.2, z - Math.sin(yaw) * side * 5, 1.65, 4.4, 1.65, mats.column, true);
          col.rotation.y = yaw;
        }
      } else {
        const facade = box(x, y + 1.7, z, 11.8, 3.45, 3.2, mats.wall, floor === 0);
        facade.rotation.y = yaw;
        const pane = box(x, y + 1.95, z + 1.68, 8.7, 1.65, 0.14, mats.glass);
        pane.rotation.y = yaw;
        lights.push(pane.material);
        const rail = box(x, y + 0.2, z + 1.84, 11.7, 0.2, 0.24, mats.column);
        rail.rotation.y = yaw;
      }
      const fascia = box(x, floor * 4.05 + 3.93, z + 1.8, 12.1, 0.35, 4.2, mats.column);
      fascia.rotation.y = yaw;
    }
    const roof = box(x, 20.8, z, 13, 0.8, 4.6, mats.tile);
    roof.rotation.y = yaw;
    const collision = box(x, 10, z, 10, 20, 3.5, mats.wall, true);
    collision.rotation.y = yaw;
  }
  for (const [x, z, width, depth, floors, name] of [
    [-82, -58, 104, 21, 5, '西教学楼'], [75, -58, 94, 21, 5, '东教学楼'],
    [0, -124, 134, 22, 5, '教学楼'], [-130, -82, 19, 94, 5, '学生宿舍'],
    [126, -88, 20, 82, 5, '学生宿舍'], [139, 3, 62, 46, 2, '体艺馆'],
    [63, -151, 62, 18, 3, '图书馆']
  ]) building(x, z, width, depth, floors, name, 1);

  // 400 m athletics oval anchors the layout; the nearby school photographs
  // confirm a planted, tree-lined campus rather than an empty courtyard.
  function athleticsOval(radius) {
    const straight = 48;
    const shape = new THREE.Shape();
    shape.moveTo(-straight / 2, -radius);
    shape.lineTo(straight / 2, -radius);
    shape.absarc(straight / 2, 0, radius, -Math.PI / 2, Math.PI / 2, false);
    shape.lineTo(-straight / 2, radius);
    shape.absarc(-straight / 2, 0, radius, Math.PI / 2, Math.PI * 1.5, false);
    shape.closePath();
    return shape;
  }
  const trackShape = athleticsOval(52.5);
  const insideLane = new THREE.Path();
  const innerShape = athleticsOval(43.5);
  insideLane.moveTo(-24, -43.5);
  insideLane.lineTo(24, -43.5);
  insideLane.absarc(24, 0, 43.5, -Math.PI / 2, Math.PI / 2, false);
  insideLane.lineTo(-24, 43.5);
  insideLane.absarc(-24, 0, 43.5, Math.PI / 2, Math.PI * 1.5, false);
  insideLane.closePath();
  trackShape.holes.push(insideLane);
  function placeOval(shape, material, y) {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape, 32), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(-146, y, 8);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  placeOval(trackShape, mats.track, 0.1);
  placeOval(innerShape, mats.green, 0.13);
  for (let lane = 1; lane < 8; lane++) {
    const r = 43.5 + lane * 1.12;
    const marking = athleticsOval(r + 0.12);
    const inner = new THREE.Path();
    inner.moveTo(-24, -r); inner.lineTo(24, -r);
    inner.absarc(24, 0, r, -Math.PI / 2, Math.PI / 2, false);
    inner.lineTo(-24, r);
    inner.absarc(-24, 0, r, Math.PI / 2, Math.PI * 1.5, false);
    inner.closePath();
    marking.holes.push(inner);
    placeOval(marking, mats.column, 0.14 + lane * 0.003);
  }

  const courtMaterial = new THREE.MeshStandardMaterial({ color: '#8f6154', roughness: 0.93 });
  for (let i = 0; i < 3; i++) {
    const x = -12 + i * 25;
    box(x, 0.08, -159, 23, 0.16, 34, courtMaterial);
    for (const z of [-176, -142]) box(x, 0.18, z, 22, 0.08, 0.18, mats.column);
    for (const edge of [-11, 11]) box(x + edge, 1.5, -159, 0.16, 3, 0.18, mats.column);
  }

  function tree(x, z, scale = 1) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * scale, 0.48 * scale, 3.6 * scale, 7), mats.bark);
    trunk.position.set(x, 1.8 * scale, z); trunk.castShadow = true; scene.add(trunk);
    for (const [offset, radius] of [[4.5, 3.4], [7.1, 2.8], [9.4, 1.8]]) {
      const crown = new THREE.Mesh(new THREE.ConeGeometry(radius * scale, 4 * scale, 8), mats.green);
      crown.position.set(x, offset * scale, z); crown.castShadow = true; scene.add(crown);
    }
  }
  for (const [x, z, s] of [
    [-220, -140, 1.3], [-220, -75, 1], [-218, 15, 1.1], [-218, 98, 1.3],
    [218, -145, 1.2], [218, -40, 1.1], [216, 44, 1], [212, 115, 1.15],
    [-185, -171, 0.9], [-125, -175, 0.8], [-55, -174, 1], [52, -176, 0.85], [146, -171, 1],
    [-196, 149, 0.95], [188, 142, 1], [-113, 108, 0.8], [119, 103, 0.9],
    [-205, -205, 1.15], [-175, -220, 0.8], [180, -210, 0.95], [209, -165, 1.15],
    [-109, -20, 0.7], [-112, 27, 0.85], [110, -26, 0.8], [109, 32, 0.9]
  ]) tree(x, z, s);

  for (const [x, z] of [[-10, 90], [10, 90], [-10, 62], [10, 62], [-111, 100], [109, 102], [-179, 75], [181, 75], [-38, -102], [44, -103]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 4.5, 8), mats.bark);
    post.position.set(x, 2.25, z); scene.add(post);
    const glow = new THREE.PointLight('#ffd58b', 0, 14, 2);
    glow.position.set(x, 4.4, z); scene.add(glow); lights.push(glow);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), sharedMaterials.lamp);
    cap.position.copy(glow.position); scene.add(cap);
  }
  return { colliders: solids, windows: lights, bounds: CAMPUS_LAYOUT.bounds, spawn: CAMPUS_LAYOUT.spawn };
}
