const $ = (selector) => document.querySelector(selector);
const dashboard = $('#dashboard');

function showNotice(message, error = false) {
  const node = $('#notice'); node.textContent = message; node.classList.toggle('error', error); node.classList.remove('hidden');
  if (!error) setTimeout(() => node.classList.add('hidden'), 3200);
}

async function api(url, options = {}) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || '请求失败。'); error.status = response.status; throw error;
  }
  return data;
}

function date(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? '—' : parsed.toLocaleString('zh-CN', { hour12: false });
}

function cell(row, text, className) {
  const item = document.createElement('td');
  item.textContent = text;
  if (className) item.className = className;
  row.append(item);
  return item;
}

function renderUsers(users) {
  const body = $('#usersBody');
  body.replaceChildren();
  for (const user of users) {
    const row = document.createElement('tr');
    cell(row, user.nickname);
    cell(row, user.role === 'admin' ? '管理员' : '玩家', user.role === 'admin' ? 'role' : '');
    const status = user.disabled ? '已停用' : user.online ? '在线' : '离线';
    const statusCell = cell(row, status, `badge${user.disabled ? ' disabled' : user.online ? ' online' : ''}`);
    statusCell.setAttribute('aria-label', status);
    cell(row, date(user.created_at));
    cell(row, date(user.last_login_at));
    const actionCell = document.createElement('td');
    if (user.role === 'player') {
      const button = document.createElement('button');
      button.type = 'button'; button.className = `row-action${user.disabled ? ' enable' : ''}`;
      button.textContent = user.disabled ? '恢复账号' : '停用账号';
      button.addEventListener('click', () => updateUser(user.id, !user.disabled));
      actionCell.append(button);
    } else actionCell.textContent = '—';
    row.append(actionCell);
    body.append(row);
  }
  $('#emptyState').classList.toggle('hidden', users.length > 0);
}

async function load() {
  try {
    const query = new URLSearchParams({ q: $('#searchInput').value.trim() });
    const [overview, users] = await Promise.all([api('/api/admin/overview'), api(`/api/admin/users?${query}`)]);
    $('#onlineCount').textContent = overview.online;
    $('#totalCount').textContent = overview.users.total;
    $('#activeCount').textContent = overview.users.active;
    renderUsers(users.users);
    dashboard.classList.remove('hidden');
    $('#loginRequired').classList.add('hidden');
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      dashboard.classList.add('hidden'); $('#loginRequired').classList.remove('hidden');
      showNotice(error.message, true);
    } else showNotice(error.message, true);
  }
}

async function updateUser(id, disabled) {
  const confirmText = disabled ? '停用后该用户会立即断开游戏并退出登录。继续吗？' : '恢复该用户的登录和联机权限？';
  if (!window.confirm(confirmText)) return;
  try {
    await api(`/api/admin/users/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ disabled }) });
    showNotice(disabled ? '账号已停用。' : '账号已恢复。');
    await load();
  } catch (error) { showNotice(error.message, true); }
}

$('#refreshButton').addEventListener('click', load);
$('#searchForm').addEventListener('submit', (event) => { event.preventDefault(); load(); });
api('/api/me').then(({ user }) => { if (user) $('#adminName').textContent = user.nickname; }).catch(() => {});
load();
setInterval(load, 15000);
