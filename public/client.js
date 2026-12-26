const arena = document.querySelector('#arena');
const playerLayer = document.querySelector('#players');
const count = document.querySelector('#playerCount');
const connectionDot = document.querySelector('#connectionDot');
const connectionText = document.querySelector('#connectionText');
const keys = new Set();
let selfId = null;
let players = [];
let socket;
let lastSent = 0;

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  socket = new WebSocket(`${protocol}://${location.host}`);
  socket.addEventListener('open', () => {
    connectionDot.className = 'dot online';
    connectionText.textContent = '已连接云服务器';
  });
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.type === 'welcome') selfId = message.self.id;
    if (message.type === 'welcome' || message.type === 'players') {
      players = message.players;
      render();
    }
  });
  socket.addEventListener('close', () => {
    connectionDot.className = 'dot offline';
    connectionText.textContent = '连接中断，正在重试…';
    setTimeout(connect, 1500);
  });
}

function render() {
  count.textContent = players.length;
  playerLayer.replaceChildren(...players.map((player) => {
    const node = document.createElement('div');
    node.className = `player${player.id === selfId ? ' me' : ''}`;
    node.style.transform = `translate(${player.x}px, ${player.y}px)`;
    node.style.setProperty('--player-color', player.color);
    node.innerHTML = `<span class="player-name">${player.id === selfId ? '你' : player.name}</span>`;
    return node;
  }));
}

function move() {
  const current = players.find((player) => player.id === selfId);
  if (!current) return;
  const speed = keys.has('shift') ? 8 : 4;
  let dx = 0;
  let dy = 0;
  if (keys.has('arrowleft') || keys.has('a')) dx -= speed;
  if (keys.has('arrowright') || keys.has('d')) dx += speed;
  if (keys.has('arrowup') || keys.has('w')) dy -= speed;
  if (keys.has('arrowdown') || keys.has('s')) dy += speed;
  if (!dx && !dy) return;
  current.x = Math.max(20, Math.min(arena.clientWidth - 52, current.x + dx));
  current.y = Math.max(20, Math.min(arena.clientHeight - 52, current.y + dy));
  render();
  const now = performance.now();
  if (socket?.readyState === WebSocket.OPEN && now - lastSent > 40) {
    socket.send(JSON.stringify({ type: 'move', x: current.x, y: current.y }));
    lastSent = now;
  }
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 'w', 'a', 's', 'd'].includes(key)) event.preventDefault();
  keys.add(key);
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));

function loop() { move(); requestAnimationFrame(loop); }
connect();
loop();
