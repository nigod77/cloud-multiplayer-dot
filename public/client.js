import * as THREE from 'three';
import { PointerLockControls } from '/vendor/PointerLockControls.js';
import { createCampus } from '/campus-scene.js';
import { DEFAULT_AVATAR, applyCharacterHit as resolveCharacterHit, calculateCharacterStats, normalizeAvatar, updateStamina } from '/character-state.mjs';
import { createCharacterEntity, updateCharacterAppearance } from '/character-entity.mjs';
import { createNpcState, setNpcMode, stepNpcPatrol } from '/npc-state.mjs';

const $ = (selector) => document.querySelector(selector);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9bb9c4');
scene.fog = new THREE.FogExp2('#9bb9c4', 0.012);

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 260);
camera.position.set(0, 1.7, 190);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
$('#game').append(renderer.domElement);

const controls = new PointerLockControls(camera, document.body);
const ambient = new THREE.HemisphereLight('#d5e7ee', '#42513d', 1.7);
scene.add(ambient);
const sun = new THREE.DirectionalLight('#fff0ce', 2.4);
sun.position.set(-36, 48, 25);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -250; sun.shadow.camera.right = 250;
sun.shadow.camera.top = 250; sun.shadow.camera.bottom = -250;
sun.shadow.camera.far = 600;
sun.shadow.camera.updateProjectionMatrix();
scene.add(sun);
const moon = new THREE.DirectionalLight('#94aadd', 0.18);
moon.position.set(22, 30, -30);
scene.add(moon);
const flashlight = new THREE.SpotLight('#fff1c9', 0, 32, Math.PI / 7, 0.55, 1.4);
flashlight.position.set(0, 0, 0);
flashlight.target.position.set(0, 0, -1);
camera.add(flashlight, flashlight.target);
scene.add(camera);

const materials = {
  grass: new THREE.MeshStandardMaterial({ color: '#637d53', roughness: 1 }),
  concrete: new THREE.MeshStandardMaterial({ color: '#a6a091', roughness: 0.95 }),
  wall: new THREE.MeshStandardMaterial({ color: '#d0c6a9', roughness: 0.95 }),
  trim: new THREE.MeshStandardMaterial({ color: '#8d493c', roughness: 0.9 }),
  roof: new THREE.MeshStandardMaterial({ color: '#66534a', roughness: 1 }),
  window: new THREE.MeshStandardMaterial({ color: '#617d87', roughness: 0.3, metalness: 0.15, emissive: '#090f12' }),
  tree: new THREE.MeshStandardMaterial({ color: '#365d42', roughness: 1 }),
  bark: new THREE.MeshStandardMaterial({ color: '#594836', roughness: 1 }),
  line: new THREE.MeshStandardMaterial({ color: '#ece5ce', roughness: 1 }),
  lamp: new THREE.MeshStandardMaterial({ color: '#f4cb7b', emissive: '#d88c32', emissiveIntensity: 0.8 })
};
const campus = createCampus(THREE, scene, materials);
const colliders = campus.colliders;
const classroomWindows = campus.windows;
const remotePlayers = new Map();
const avatarSlots = Object.keys(DEFAULT_AVATAR);
const avatarLabels = { hat: { none: '不戴帽', cap: '棒球帽', bucket: '渔夫帽' }, top: { uniform: '校园制服', hoodie: '连帽卫衣', coat: '防雨外套' }, pants: { uniform: '制服长裤', jeans: '牛仔裤', cargo: '工装裤' }, shoes: { sneakers: '运动鞋', boots: '短靴', quiet: '软底鞋' }, hand: { none: '空手', flashlight: '手电筒', bat: '球棒', book: '旧笔记本' } };
const avatarColors = { uniform: '#718b79', hoodie: '#9a6553', coat: '#526d88', jeans: '#415d82', cargo: '#6b7650', sneakers: '#d8d4c8', boots: '#57483d', quiet: '#8b7566' };
let avatar = { ...DEFAULT_AVATAR };
const playerCharacter = createCharacterEntity({ id: 'local-player', name: '玩家', role: 'player', avatar });
let lastStaminaAt = performance.now();
let verticalVelocity = 0;
let jumpHeight = 0;
let stepPhase = 0;
let movingAmount = 0;
const hitReaction = { strength: 0, roll: 0, pitch: 0, x: 0, y: 0 };
let appliedShakeRoll = 0;
let appliedShakePitch = 0;
const firstPerson = new THREE.Group();
const firstPersonParts = {};
camera.add(firstPerson);

function box(x, y, z, sx, sy, sz, material, options = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  if (options.solid) colliders.push({ minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2 });
  return mesh;
}

const ghost = new THREE.Group();
const ghostBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.48, 1.1, 3, 6), new THREE.MeshStandardMaterial({ color: '#d4d5cf', transparent: true, opacity: 0.76, roughness: 0.8 }));
ghostBody.position.y = 1.15; ghost.add(ghostBody);
const ghostHead = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 7), ghostBody.material); ghostHead.position.y = 2.15; ghost.add(ghostHead);
ghost.position.set(0, 0, 32); ghost.visible = false; scene.add(ghost);

const teacherNpc = createNpcState({
  id: 'teacher-night-patrol', name: '值夜老师', kind: 'teacher-monster',
  avatar: { hat: 'none', top: 'coat', pants: 'uniform', shoes: 'boots', hand: 'none' },
  position: { x: -34, z: 92 },
  patrolRoute: [{ x: -34, z: 92 }, { x: 34, z: 92 }, { x: 34, z: 75 }, { x: -34, z: 75 }]
});
teacherNpc.routeIndex = 1;
const teacherModel = new THREE.Group();
const teacherBodyMaterial = new THREE.MeshStandardMaterial({ color: '#394550', roughness: 0.95 });
const teacherHeadMaterial = new THREE.MeshStandardMaterial({ color: '#a88c76', roughness: 1 });
const teacherParts = { arms: [], legs: [] };
const teacherBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.6, 3, 6), teacherBodyMaterial); teacherBody.position.y = 1.13; teacherModel.add(teacherBody);
const teacherHead = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), teacherHeadMaterial); teacherHead.position.y = 1.88; teacherModel.add(teacherHead);
for (const sign of [-1, 1]) {
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.5, 3, 6), teacherBodyMaterial); arm.position.set(sign * 0.4, 1.03, 0); teacherModel.add(arm); teacherParts.arms.push(arm);
  const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.52, 3, 6), new THREE.MeshStandardMaterial({ color: '#292d35' })); leg.position.set(sign * 0.2, 0.42, 0); teacherModel.add(leg); teacherParts.legs.push(leg);
}
const teacherLabelCanvas = document.createElement('canvas'); teacherLabelCanvas.width = 512; teacherLabelCanvas.height = 128;
const teacherLabelContext = teacherLabelCanvas.getContext('2d'); teacherLabelContext.fillStyle = '#111827dc'; teacherLabelContext.roundRect(10, 10, 492, 108, 20); teacherLabelContext.fill();
teacherLabelContext.fillStyle = '#e3d4ac'; teacherLabelContext.font = 'bold 46px sans-serif'; teacherLabelContext.textAlign = 'center'; teacherLabelContext.fillText(teacherNpc.name, 256, 80);
const teacherLabel = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(teacherLabelCanvas), transparent: true }));
teacherLabel.position.y = 2.55; teacherLabel.scale.set(2.5, 0.62, 1); teacherModel.add(teacherLabel);
teacherModel.position.set(teacherNpc.position.x, 0, teacherNpc.position.z); teacherModel.visible = false; scene.add(teacherModel);
let teacherStepPhase = 0;

const keys = new Set();
let selfId = null;
let players = [];
let socket;
let lastSentAt = 0;
let worldSeconds = 6 * 3600;
let currentEvent = null;
let eventTimer;
let authMode = 'login';
let authenticatedUser = null;
let firstCharacterSetup = false;
let lastStepAt = performance.now();
const velocity = new THREE.Vector3();
const direction = new THREE.Vector3();

function phaseName(seconds) {
  const hour = seconds / 3600;
  if (hour < 5) return '深夜'; if (hour < 7) return '黎明'; if (hour < 11) return '早晨';
  if (hour < 14) return '正午'; if (hour < 18) return '下午'; if (hour < 20) return '黄昏'; return '夜晚';
}
function showEvent(event) {
  if (!event) return;
  $('#eventTitle').textContent = event.title;
  $('#eventDescription').textContent = event.description;
  $('#eventCard').classList.remove('hidden');
  $('#toast').textContent = `${event.title} · ${event.description}`;
  $('#toast').classList.remove('hidden');
  clearTimeout(eventTimer);
  eventTimer = setTimeout(() => { $('#eventCard').classList.add('hidden'); $('#toast').classList.add('hidden'); }, 9000);
  if (event.kind === 'midnight') { ghost.visible = true; setTimeout(() => { ghost.visible = false; }, 18000); }
}
function updateClock(seconds) {
  worldSeconds = seconds;
  const teacherActive = seconds >= 20 * 3600 || seconds < 5 * 3600;
  setNpcMode(teacherNpc, teacherActive ? 'patrol' : 'inactive');
  teacherModel.visible = teacherActive;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  $('#clock').textContent = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  $('#periodLabel').textContent = phaseName(seconds);
  $('#clockProgress').style.width = `${seconds / 86400 * 100}%`;
  const angle = seconds / 86400 * Math.PI * 2 - Math.PI / 2;
  const elevation = Math.sin(angle);
  const daylight = THREE.MathUtils.smoothstep(elevation, -0.12, 0.35);
  sun.intensity = 0.08 + daylight * 2.25;
  ambient.intensity = 0.22 + daylight * 1.32;
  moon.intensity = 0.06 + (1 - daylight) * 0.38;
  flashlight.intensity = daylight < 0.23 ? 42 : 0;
  const dayColor = new THREE.Color('#9bb9c4');
  const nightColor = new THREE.Color('#101827');
  const duskColor = new THREE.Color('#b47c68');
  const sky = nightColor.clone().lerp(dayColor, daylight).lerp(duskColor, Math.max(0, 0.3 - Math.abs(elevation)) * 1.3);
  scene.background.copy(sky); scene.fog.color.copy(sky);
  scene.fog.density = 0.009 + (1 - daylight) * 0.009;
  classroomWindows.forEach((item, index) => {
    if (item.isLight) item.intensity = daylight < 0.28 ? 2.1 : 0;
    else if (item.isMaterial) item.emissive.set(daylight < 0.3 && index % 5 === 0 ? '#7e562d' : '#090f12');
  });
}

function updateTeacherNpc(delta) {
  if (teacherNpc.mode !== 'patrol') return;
  stepNpcPatrol(teacherNpc, delta, 1.25);
  teacherModel.position.set(teacherNpc.position.x, 0, teacherNpc.position.z);
  teacherModel.rotation.y = teacherNpc.yaw;
  teacherStepPhase += delta * 4.2;
  const swing = Math.sin(teacherStepPhase) * 0.32;
  teacherParts.legs.forEach((leg, index) => { leg.rotation.x = index ? swing : -swing; });
  teacherParts.arms.forEach((arm, index) => { arm.rotation.x = index ? -swing * 0.7 : swing * 0.7; });
}

function makeRemote(player) {
  const group = new THREE.Group();
  const look = normalizeAvatar(player.avatar);
  const color = new THREE.MeshStandardMaterial({ color: avatarColors[look.top] || player.color, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.55, 3, 6), color); body.position.y = 1.05; group.add(body);
  const limbMaterial = new THREE.MeshStandardMaterial({ color: avatarColors[look.pants] || '#35414c' });
  const legs = [];
  const arms = [];
  for (const sign of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.52, 3, 6), limbMaterial); leg.position.set(sign * 0.2, 0.42, 0); group.add(leg); legs.push(leg);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.5, 3, 6), color); arm.position.set(sign * 0.39, 1.03, 0.02); arm.rotation.z = -sign * 0.12; group.add(arm); arms.push(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 7, 5), new THREE.MeshStandardMaterial({ color: '#d4af8d' })); hand.position.set(sign * 0.4, 0.72, -0.01); group.add(hand);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshStandardMaterial({ color: '#d4af8d', roughness: 0.9 })); head.position.y = 1.82; group.add(head);
  if (look.hat !== 'none') {
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(look.hat === 'bucket' ? 0.34 : 0.25, 0.28, 0.16, 8), new THREE.MeshStandardMaterial({ color: look.hat === 'bucket' ? '#b79a66' : '#465c70' }));
    hat.position.y = 2.08; group.add(hat);
  }
  if (look.hand !== 'none') {
    const item = look.hand === 'flashlight' ? new THREE.CylinderGeometry(0.055, 0.07, 0.42, 6) : new THREE.BoxGeometry(look.hand === 'bat' ? 0.11 : 0.2, look.hand === 'bat' ? 0.75 : 0.3, 0.1);
    const held = new THREE.Mesh(item, new THREE.MeshStandardMaterial({ color: look.hand === 'flashlight' ? '#d5c27d' : look.hand === 'bat' ? '#77533a' : '#e1d8bf' }));
    held.position.set(0.34, 0.9, -0.18); held.rotation.z = look.hand === 'bat' ? -0.2 : 0; group.add(held);
  }
  const tagCanvas = document.createElement('canvas'); tagCanvas.width = 512; tagCanvas.height = 128;
  const ctx = tagCanvas.getContext('2d'); ctx.fillStyle = '#111827cc'; ctx.roundRect(10, 10, 492, 108, 24); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 48px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(player.name, 256, 78);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(tagCanvas), transparent: true })); tag.position.y = 2.55; tag.scale.set(2.8, 0.7, 1); group.add(tag);
  group.userData.limbs = [...legs, ...arms]; group.userData.legs = legs; group.userData.arms = arms; group.userData.phase = 0; group.userData.walking = false;
  scene.add(group); return group;
}
function renderPlayers() {
  $('#playerCount').textContent = `${players.length} 人`;
  const active = new Set();
  for (const player of players) {
    if (player.id === selfId) continue;
    active.add(player.id);
    let model = remotePlayers.get(player.id);
    if (!model || model.userData.avatarKey !== JSON.stringify(player.avatar || {})) { if (model) scene.remove(model); model = makeRemote(player); model.userData.avatarKey = JSON.stringify(player.avatar || {}); remotePlayers.set(player.id, model); }
    const moved = Math.hypot(player.x - (model.userData.lastX ?? player.x), player.z - (model.userData.lastZ ?? player.z));
    model.userData.walking = moved > 0.015;
    model.userData.phase += Math.min(moved * 5, 0.7);
    model.userData.lastX = player.x; model.userData.lastZ = player.z;
    model.position.set(player.x, 0, player.z); model.rotation.y = player.yaw;
    const swing = model.userData.walking ? Math.sin(model.userData.phase) * 0.55 : 0;
    model.userData.legs.forEach((part, index) => { part.rotation.x = index ? swing : -swing; });
    model.userData.arms.forEach((part, index) => { part.rotation.x = index ? -swing * 0.7 : swing * 0.7; });
  }
  for (const [id, model] of remotePlayers) if (!active.has(id)) { scene.remove(model); remotePlayers.delete(id); }
}

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${protocol}//${location.host}`);
  socket.addEventListener('open', () => { $('#connectionDot').classList.add('online'); $('#connectionText').textContent = '已连接'; });
  socket.addEventListener('message', ({ data }) => {
    let message; try { message = JSON.parse(data); } catch { return; }
    if (message.type === 'welcome') {
      selfId = message.self.id; camera.position.set(message.self.x, 1.7, message.self.z);
      socket.send(JSON.stringify({ type: 'appearance', avatar }));
      players = message.players; updateClock(message.clock.seconds); currentEvent = message.event;
      renderPlayers();
      if (message.event?.active) showEvent(message.event);
    } else if (message.type === 'players') { players = message.players; renderPlayers(); }
    else if (message.type === 'clock') updateClock(message.seconds);
    else if (message.type === 'event') { currentEvent = message.event; showEvent(message.event); }
  });
  socket.addEventListener('close', (event) => {
    $('#connectionDot').classList.remove('online'); $('#connectionText').textContent = '连接中断 · 重连中';
    if (event.code === 4003) {
      authenticatedUser = null;
      $('#logoutButton').classList.add('hidden');
      $('#accountMenu').replaceChildren();
      $('#startScreen').classList.add('hidden');
      $('#authError').textContent = '账号已停用，请联系管理员。';
      $('#authScreen').classList.remove('hidden');
      return;
    }
    if (authenticatedUser) setTimeout(() => { if (authenticatedUser) connect(); }, 1800);
  });
}

function isBlocked(x, z) {
  if (x < campus.bounds.minX + 1 || x > campus.bounds.maxX - 1 || z < campus.bounds.minZ + 1 || z > campus.bounds.maxZ - 1) return true;
  return colliders.some((r) => x > r.minX - 0.65 && x < r.maxX + 0.65 && z > r.minZ - 0.65 && z < r.maxZ + 0.65);
}
function updateMovement(delta) {
  const crouching = keys.has('control');
  const targetEyeHeight = crouching ? 1.05 : 1.7;
  camera.position.y += (targetEyeHeight + jumpHeight - camera.position.y) * Math.min(1, delta * 12);
  if (keys.has(' ') && jumpHeight === 0 && !crouching && controls.isLocked) verticalVelocity = 5.4;
  if (verticalVelocity !== 0 || jumpHeight > 0) {
    verticalVelocity -= 14 * delta;
    jumpHeight = Math.max(0, jumpHeight + verticalVelocity * delta);
    if (jumpHeight === 0) verticalVelocity = 0;
  }
  if (!controls.isLocked) { movingAmount *= 0.85; animateFirstPerson(delta, crouching); return; }
  const stats = getAvatarStats();
  const now = performance.now();
  const sprinting = keys.has('shift') && playerCharacter.stamina > 0 && !crouching;
  const elapsed = Math.max(0, now - lastStaminaAt) / 1000; lastStaminaAt = now;
  updateStamina(playerCharacter, elapsed, sprinting);
  renderVitals();
  const speed = (crouching ? 1.8 : sprinting ? 8.4 : 4.2) * stats.speed / 100;
  direction.set(Number(keys.has('d')) - Number(keys.has('a')), 0, Number(keys.has('s')) - Number(keys.has('w'))).normalize();
  movingAmount += ((direction.lengthSq() ? (sprinting ? 1 : crouching ? 0.38 : 0.65) : 0) - movingAmount) * Math.min(1, delta * 9);
  if (direction.lengthSq()) stepPhase += delta * (sprinting ? 15 : crouching ? 6 : 9);
  if (direction.lengthSq()) {
    const forward = new THREE.Vector3(); controls.getDirection(forward); forward.y = 0; forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const move = forward.multiplyScalar(-direction.z).add(right.multiplyScalar(direction.x)).multiplyScalar(speed * delta);
    const nextX = camera.position.x + move.x;
    const nextZ = camera.position.z + move.z;
    if (!isBlocked(nextX, camera.position.z)) camera.position.x = nextX;
    if (!isBlocked(camera.position.x, nextZ)) camera.position.z = nextZ;
  }
  if (now - lastSentAt > 100 && socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'move', x: camera.position.x, z: camera.position.z, yaw: camera.rotation.y }));
    lastSentAt = now;
  }
  animateFirstPerson(delta, crouching, sprinting);
}
function animateFirstPerson(delta, crouching, sprinting = false) {
  const swing = Math.sin(stepPhase) * movingAmount;
  const crouchDrop = crouching ? 0.13 : 0;
  hitReaction.strength = Math.max(0, hitReaction.strength - delta * 1.65);
  const shake = hitReaction.strength;
  firstPerson.position.y += (-crouchDrop + hitReaction.y * shake - firstPerson.position.y) * Math.min(1, delta * 10);
  firstPerson.position.x = Math.sin(stepPhase * 0.5) * movingAmount * 0.025 + hitReaction.x * shake;
  firstPerson.position.z = Math.abs(Math.cos(stepPhase)) * movingAmount * (sprinting ? 0.045 : 0.025);
  const nextShakeRoll = hitReaction.roll * shake;
  const nextShakePitch = hitReaction.pitch * shake;
  camera.rotation.z += nextShakeRoll - appliedShakeRoll;
  camera.rotation.x += nextShakePitch - appliedShakePitch;
  appliedShakeRoll = nextShakeRoll; appliedShakePitch = nextShakePitch;
  firstPersonParts.leftArm.rotation.x = swing * 0.68 + (sprinting ? -0.12 : 0);
  firstPersonParts.rightArm.rotation.x = -swing * 0.68 + (sprinting ? -0.12 : 0);
  firstPersonParts.leftLeg.rotation.x = -swing * 0.48;
  firstPersonParts.rightLeg.rotation.x = swing * 0.48;
  if (jumpHeight > 0) { firstPersonParts.leftArm.rotation.x -= 0.32; firstPersonParts.rightArm.rotation.x -= 0.32; }
}

$('#startButton').addEventListener('click', () => controls.lock());
controls.addEventListener('lock', () => $('#startScreen').classList.add('hidden'));
controls.addEventListener('unlock', () => $('#startScreen').classList.remove('hidden'));
function updateAuthMode() {
  const registering = authMode === 'register';
  $('#authTitle').textContent = registering ? '创建校园档案' : '同学，欢迎回来';
  $('#confirmField').classList.toggle('hidden', !registering);
  $('#authForm [name="confirmPassword"]').required = registering;
  $('#authForm [name="password"]').autocomplete = registering ? 'new-password' : 'current-password';
  $('#authSubmit').textContent = registering ? '注册并进入' : '登录游戏';
  $('#switchPrompt').textContent = registering ? '已经有账号？' : '还没有账号？';
  $('#switchMode').textContent = registering ? '返回登录' : '立即注册';
  $('#authError').textContent = '';
}
$('#switchMode').addEventListener('click', () => { authMode = authMode === 'login' ? 'register' : 'login'; updateAuthMode(); });
$('#authForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const payload = { nickname: form.get('nickname'), password: form.get('password') };
  if (authMode === 'register') payload.confirmPassword = form.get('confirmPassword');
  const button = $('#authSubmit'); button.disabled = true; button.textContent = '正在验证…'; $('#authError').textContent = '';
  try {
    const response = await fetch(`/api/auth/${authMode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '暂时无法登录。');
    enterAuthenticatedGame(result.user);
  } catch (error) { $('#authError').textContent = error.message; }
  finally { button.disabled = false; updateAuthMode(); }
});
function enterAuthenticatedGame(user) {
  authenticatedUser = user;
  firstCharacterSetup = !user.avatar;
  avatar = normalizeAvatar(user.avatar || DEFAULT_AVATAR);
  updateCharacterAppearance(playerCharacter, avatar);
  renderCharacter();
  $('#authScreen').classList.add('hidden');
  $('#logoutButton').classList.remove('hidden');
  $('#accountMenu').replaceChildren();
  const label = document.createElement('span'); label.className = 'account-name'; label.textContent = user.nickname;
  $('#accountMenu').append(label);
  if (user.role === 'admin') {
    const link = document.createElement('a'); link.href = '/admin.html'; link.target = '_blank'; link.rel = 'noopener'; link.textContent = '管理端'; $('#accountMenu').append(link);
  }
  $('#connectionText').textContent = '正在进入校园';
  $('#startScreen').classList.remove('hidden');
  if (firstCharacterSetup) {
    $('#characterTitle').textContent = '创建个人形象';
    $('#characterHint').textContent = '第一次进入校园，请先选择并保存角色形象。';
    $('#saveCharacter').textContent = '保存形象';
    $('#closeCharacter').classList.add('hidden');
    $('#characterScreen').classList.remove('hidden');
  } else {
    $('#characterTitle').textContent = '角色外观与属性';
    $('#saveCharacter').textContent = '保存角色';
    $('#closeCharacter').classList.remove('hidden');
    if (!socket || socket.readyState === WebSocket.CLOSED) connect();
  }
}

function makeFirstPersonCharacter() {
  const skin = new THREE.MeshStandardMaterial({ color: '#d4af8d', roughness: 0.9 });
  const sleeve = new THREE.MeshStandardMaterial({ color: avatarColors[avatar.top] || '#718b79', roughness: 0.95 });
  const pants = new THREE.MeshStandardMaterial({ color: avatarColors[avatar.pants] || '#35414c', roughness: 1 });
  const handItemColor = new THREE.MeshStandardMaterial({ color: avatar.hand === 'bat' ? '#77533a' : avatar.hand === 'flashlight' ? '#d5c27d' : '#ded6be', roughness: 0.8 });
  firstPerson.clear();
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? -1 : 1;
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.43, 3, 6), sleeve.clone());
    arm.position.set(sign * 0.38, -0.47, -0.75); arm.rotation.z = -sign * 0.22; firstPerson.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), skin); hand.position.set(sign * 0.4, -0.77, -0.83); firstPerson.add(hand);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.52, 3, 6), pants.clone());
    leg.position.set(sign * 0.2, -1.05, -0.52); firstPerson.add(leg);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.38), new THREE.MeshStandardMaterial({ color: avatar.shoes === 'boots' ? '#57483d' : '#d8d4c8' }));
    shoe.position.set(sign * 0.2, -1.4, -0.69); firstPerson.add(shoe);
    firstPersonParts[`${side}Arm`] = arm; firstPersonParts[`${side}Leg`] = leg;
  }
  if (avatar.hand !== 'none') {
    const held = avatar.hand === 'flashlight' ? new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.38, 7), handItemColor) : new THREE.Mesh(new THREE.BoxGeometry(avatar.hand === 'bat' ? 0.09 : 0.19, avatar.hand === 'bat' ? 0.66 : 0.24, 0.09), handItemColor);
    held.position.set(0.41, -0.76, -1.02); held.rotation.z = avatar.hand === 'bat' ? -0.18 : 0; firstPerson.add(held);
  }
}
makeFirstPersonCharacter();
function getAvatarStats() {
  playerCharacter.stats = calculateCharacterStats(avatar);
  return playerCharacter.stats;
}
function renderVitals() {
  const healthPercent = playerCharacter.maxHealth ? playerCharacter.health / playerCharacter.maxHealth * 100 : 0;
  const staminaPercent = playerCharacter.maxStamina ? playerCharacter.stamina / playerCharacter.maxStamina * 100 : 0;
  $('#healthFill').style.width = `${healthPercent}%`;
  $('#staminaFill').style.width = `${staminaPercent}%`;
  $('#healthValue').textContent = `${Math.ceil(playerCharacter.health)} / ${playerCharacter.maxHealth}`;
  $('#staminaValue').textContent = `${Math.ceil(playerCharacter.stamina)} / ${playerCharacter.maxStamina}`;
}
function playCharacterHit(amount, direction = 'front') {
  const result = resolveCharacterHit(playerCharacter, getAvatarStats(), amount, direction);
  if (!result.impulse) return result;
  const directional = { front: [0, -0.45, 0.025], back: [0, 0.32, -0.02], left: [1, -0.15, 0.08], right: [-1, -0.15, -0.08] }[result.direction];
  hitReaction.x = directional[0]; hitReaction.y = directional[1]; hitReaction.roll = directional[2];
  hitReaction.pitch = result.direction === 'back' ? 0.06 : -0.11;
  hitReaction.strength = result.impulse;
  renderVitals();
  return { ...result, staggerResistance: getAvatarStats().staggerResistance };
}
function renderCharacter() {
  updateCharacterAppearance(playerCharacter, avatar);
  const stats = getAvatarStats();
  const rows = [['health', '生命上限'], ['speed', '移动速度'], ['stamina', '体力上限'], ['attack', '攻击力'], ['defense', '防御'], ['staggerResistance', '抗受击'], ['stealth', '潜行'], ['carry', '负重'], ['perception', '观察力']];
  $('#characterStats').innerHTML = rows.map(([key, name]) => `<div class="stat-row"><span>${name}</span><div class="stat-track"><i style="width:${Math.min(100, stats[key])}%"></i></div><b>${stats[key]}</b></div>`).join('');
  $('#avatarPreview').dataset.top = avatar.top; $('#avatarPreview').dataset.pants = avatar.pants; $('#avatarPreview').dataset.shoes = avatar.shoes; $('#avatarPreview').dataset.hat = avatar.hat; $('#avatarPreview').dataset.hand = avatar.hand;
  $('#previewLabel').textContent = `${avatarLabels.top[avatar.top]} · ${avatarLabels.hand[avatar.hand]}`;
  makeFirstPersonCharacter();
}
for (const slot of avatarSlots) $(`#${slot}Select`).value = avatar[slot];
for (const slot of avatarSlots) $(`#${slot}Select`).addEventListener('change', (event) => { avatar[slot] = event.target.value; renderCharacter(); });
$('#characterButton').addEventListener('click', () => { $('#characterScreen').classList.remove('hidden'); renderCharacter(); });
$('#closeCharacter').addEventListener('click', () => { if (!firstCharacterSetup) $('#characterScreen').classList.add('hidden'); });
$('#saveCharacter').addEventListener('click', async () => {
  const button = $('#saveCharacter');
  button.disabled = true;
  $('#characterHint').textContent = '正在保存角色形象…';
  try {
    const response = await fetch('/api/me/avatar', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avatar }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '角色形象保存失败。');
    authenticatedUser = result.user;
    avatar = normalizeAvatar(result.user.avatar);
    updateCharacterAppearance(playerCharacter, avatar);
    renderCharacter();
    firstCharacterSetup = false;
    $('#characterTitle').textContent = '角色外观与属性';
    $('#closeCharacter').classList.remove('hidden');
    $('#characterScreen').classList.add('hidden');
    $('#characterHint').textContent = '角色形象已保存到账号。';
    if (!socket || socket.readyState === WebSocket.CLOSED) connect();
    $('#startButton').innerHTML = '进入校园 <span>→</span>';
  } catch (error) { $('#characterHint').textContent = error.message; }
  finally { button.disabled = false; }
});
renderCharacter();
$('#logoutButton').addEventListener('click', async () => {
  authenticatedUser = null;
  if (socket && socket.readyState < WebSocket.CLOSING) socket.close(1000, 'logout');
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  $('#logoutButton').classList.add('hidden');
  $('#accountMenu').replaceChildren();
  $('#startScreen').classList.add('hidden');
  $('#authScreen').classList.remove('hidden');
  $('#connectionText').textContent = '等待登录';
});
async function checkSession() {
  try {
    const response = await fetch('/api/me', { cache: 'no-store' });
    const result = await response.json();
    if (result.user) enterAuthenticatedGame(result.user);
    else $('#authScreen').classList.remove('hidden');
  } catch { $('#authError').textContent = '无法连接服务器，请刷新后重试。'; }
}
window.addEventListener('keydown', (event) => { const key = event.key.toLowerCase(); if (['w', 'a', 's', 'd', ' '].includes(key)) event.preventDefault(); keys.add(key); });
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

checkSession();
function animate(now) {
  requestAnimationFrame(animate);
  const delta = Math.min((now - lastStepAt) / 1000, 0.05); lastStepAt = now;
  updateMovement(delta);
  updateTeacherNpc(delta);
  if (ghost.visible) ghost.position.x = Math.sin(now / 1800) * 2.4;
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
