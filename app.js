'use strict';

const $ = (id) => document.getElementById(id);

/* --------------------------------- auth ---------------------------------- */

const ADMIN_USERNAME = 'PrimeOrpon';
const ADMIN_PASSWORD = 'PrimeOrpon';
const VIP_TELEGRAM_URL = 'https://t.me/HG_CHEAT_VIP';
const VIP_KEY_RE = /^ARIYAN-[A-Z0-9]{4,12}$/;

const LS_USERS_KEY = 'ariyan-static-users';
const LS_USER_KEY = 'ariyan-static-user';
const LS_VIP_KEY = 'ariyan-static-vip';

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function loadLocalUsers() {
  const users = readJSON(LS_USERS_KEY, {});
  return users && typeof users === 'object' ? users : {};
}

function saveLocalUsers(users) {
  try {
    localStorage.setItem(LS_USERS_KEY, JSON.stringify(users));
  } catch {}
}

function getStoredUser() {
  return readJSON(LS_USER_KEY, null);
}

function setStoredUser(user) {
  try {
    if (user) localStorage.setItem(LS_USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(LS_USER_KEY);
  } catch {}
}

function isVipActive() {
  const v = readJSON(LS_VIP_KEY, null);
  return Boolean(v && v.active);
}

/* --------------------------------- state --------------------------------- */

const state = {
  ready: false,
  loading: false,
  running: false,
  startedAt: 0,
  pendingPrompt: null,
  raw: '',
  drag: null,
  user: null,
  vip: false,
  authMode: 'login',
  loginMode: 'user',
  plansOpen: false,
};

let pyodide = null;

/* -------------------------------- helpers -------------------------------- */

function toast(message, isError = false) {
  const el = $('toast');
  el.textContent = message;
  el.classList.toggle('error', Boolean(isError));
  el.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add('hidden'), 2800);
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function clock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

function clockHms(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

setInterval(() => {
  if (state.running && state.startedAt) {
    $('runTime').textContent = clock(Date.now() - state.startedAt);
    $('engineTime').textContent = clockHms(Date.now() - state.startedAt);
  }
}, 1000);

/* ---------------------------------- auth ---------------------------------- */

function openLogin() {
  const screen = $('loginScreen');
  if (!screen) return;
  screen.classList.remove('hidden');
  const err = $('loginError');
  if (err) err.textContent = '';
}

function closeLogin() {
  const screen = $('loginScreen');
  if (screen) screen.classList.add('hidden');
}

function setAuthMode(mode) {
  state.authMode = mode;
  const isAdmin = state.loginMode === 'admin';
  const userField = $('loginUserField');
  const userLabel = $('loginUserLabel');
  const userInput = $('loginUser');
  const btn = $('loginBtn');
  const regBtn = $('loginRegisterBtn');
  if (userField) userField.classList.toggle('hidden', isAdmin);
  if (userLabel) userLabel.textContent = 'Username';
  if (userInput) {
    userInput.style.display = isAdmin ? 'none' : '';
    if (isAdmin) userInput.value = ADMIN_USERNAME;
    if (!isAdmin && mode === 'login') userInput.value = '';
  }
  if (btn) {
    btn.textContent = state.authMode === 'register' ? 'Create account' : 'Sign In';
  }
  if (regBtn) regBtn.textContent = state.authMode === 'register' ? 'Back to Sign In' : 'Create account';
}

function switchLoginTab(mode) {
  state.loginMode = mode;
  state.authMode = 'login';
  const userTab = $('tabUser');
  const adminTab = $('tabAdmin');
  if (userTab) {
    userTab.classList.add('active');
    userTab.setAttribute('aria-selected', 'true');
  }
  if (adminTab) {
    adminTab.classList.remove('active');
    adminTab.setAttribute('aria-selected', 'false');
  }
  const title = $('loginTitle');
  const sub = $('loginSub');
  const err = $('loginError');
  if (title) title.textContent = mode === 'admin' ? 'Admin sign in' : 'Welcome back';
  if (sub) sub.textContent = mode === 'admin' ? 'Restricted access · admin console' : 'Sign in to open the VIP console';
  if (err) err.textContent = '';
  setAuthMode('login');
}

function enterApp(user) {
  state.user = user;
  state.vip = user.role === 'admin' || isVipActive();
  setStoredUser(user);
  const screen = $('loginScreen');
  if (screen) screen.classList.add('hidden');
  const chip = $('userChip');
  if (chip) {
    chip.classList.remove('hidden');
    chip.classList.toggle('vip', Boolean(state.vip));
  }
  const nameEl = $('userName');
  if (nameEl) nameEl.textContent = user.username;
  const signOut = $('signOutBtn');
  if (signOut) signOut.classList.remove('hidden');
}

function signOut() {
  state.user = null;
  state.vip = false;
  setStoredUser(null);
  try {
    localStorage.removeItem(LS_VIP_KEY);
  } catch {}
  const chip = $('userChip');
  if (chip) chip.classList.add('hidden');
  const signOutBtn = $('signOutBtn');
  if (signOutBtn) signOutBtn.classList.add('hidden');
  closeLogin();
}

function openPlans() {
  const modal = $('plansModal');
  if (modal) modal.classList.remove('hidden');
}

function closePlans() {
  const modal = $('plansModal');
  if (modal) modal.classList.add('hidden');
}

function canRun() {
  if (!state.user) return false;
  if (state.user.role === 'admin') return true;
  return Boolean(state.vip);
}

function requireVipAccess() {
  if (canRun()) return true;
  if (state.user && state.user.role === 'user') {
    toast('VIP access required. Buy a VIP plan to start the engine.', true);
    openPlans();
    return false;
  }
  return false;
}

function doLogin(event) {
  if (event) event.preventDefault();
  const isAdmin = state.loginMode === 'admin';
  const err = $('loginError');
  if (err) err.textContent = '';
  const password = $('loginPassword') ? $('loginPassword').value : '';
  const adminUserInput = $('loginUser');

  if (isAdmin) {
    const username = adminUserInput ? adminUserInput.value.trim() : ADMIN_USERNAME;
    if (username !== ADMIN_USERNAME || password !== ADMIN_PASSWORD) {
      if (err) err.textContent = 'Invalid admin credentials.';
      return;
    }
    enterApp({ username: ADMIN_USERNAME, role: 'admin' });
    return;
  }

  const username = ($('loginUser') ? $('loginUser').value : '').trim();
  const users = loadLocalUsers();
  const key = username.toLowerCase();

  if (state.authMode === 'register') {
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
      if (err) err.textContent = 'Username must be 3-20 characters (letters, numbers, _).';
      return;
    }
    if (password.length < 4) {
      if (err) err.textContent = 'Password must be at least 4 characters.';
      return;
    }
    if (key === ADMIN_USERNAME.toLowerCase()) {
      if (err) err.textContent = 'That username is reserved for the admin.';
      return;
    }
    if (users[key]) {
      if (err) err.textContent = 'Username already taken.';
      return;
    }
    users[key] = { password, createdAt: Date.now() };
    saveLocalUsers(users);
    enterApp({ username, role: 'user' });
    return;
  }

  const record = users[key];
  if (!record || record.password !== password) {
    if (err) err.textContent = 'Invalid username or password.';
    return;
  }
  enterApp({ username, role: 'user' });
}

function verifyVipKey(key) {
  const status = $('vipKeyStatus');
  if (status) status.textContent = '';
  const clean = String(key || '').trim().toUpperCase();
  if (!VIP_KEY_RE.test(clean)) {
    if (status) status.textContent = 'Invalid VIP key format.';
    return false;
  }
  state.vip = true;
  try {
    localStorage.setItem(LS_VIP_KEY, JSON.stringify({ key: clean, active: true, at: Date.now() }));
  } catch {}
  if (status) status.textContent = 'VIP key verified — welcome to the VIP side.';
  return true;
}

/* ------------------------------ ANSI renderer ----------------------------- */

const ANSI_COLORS = {
  30: '#5b6478', 31: '#ff6b81', 32: '#3ef07a', 33: '#f0c94a', 34: '#6ea8ff',
  35: '#e879f9', 36: '#38e0d0', 37: '#e8eefc',
  90: '#7c879e', 91: '#ff8fa3', 92: '#7dffab', 93: '#ffd76a', 94: '#8fb8ff',
  95: '#f0a6ff', 96: '#7ff0e4', 97: '#ffffff',
};

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
}

function renderAnsi(raw) {
  const lines = raw.split('\n').map((line) => {
    if (!line.includes('\r')) return line;
    const parts = line.split('\r');
    return parts[parts.length - 1];
  });
  let html = '';
  for (const line of lines) {
    let color = null;
    let bold = false;
    const pieces = line.split(/(\x1b\[[0-9;]*m)/g);
    for (const piece of pieces) {
      const match = /^\x1b\[([0-9;]*)m$/.exec(piece);
      if (match) {
        const codes = match[1].split(';').filter(Boolean).map(Number);
        if (codes.length === 0 || codes.includes(0)) {
          color = null;
          bold = false;
        }
        for (const code of codes) {
          if (code === 1) bold = true;
          else if (code === 22) bold = false;
          else if (ANSI_COLORS[code]) color = ANSI_COLORS[code];
          else if (code === 39) color = null;
        }
        continue;
      }
      if (!piece) continue;
      const style = [color ? `color:${color}` : '', bold ? 'font-weight:700' : ''].filter(Boolean).join(';');
      html += style ? `<span style="${style}">${escapeHtml(piece)}</span>` : escapeHtml(piece);
    }
    html += '\n';
  }
  return html;
}

function paint() {
  const term = $('terminal');
  const atBottom = term.scrollHeight - term.scrollTop - term.clientHeight < 80;
  term.innerHTML = renderAnsi(state.raw) || '<span class="placeholder">Terminal ready. Tap START VIP.</span>';
  if (atBottom) term.scrollTop = term.scrollHeight;
}

function append(text) {
  state.raw += text;
  if (state.raw.length > 400_000) state.raw = state.raw.slice(-300_000);
  paint();
  saveRaw();
}

let saveTimer = null;
function saveRaw() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem('ariyan-static-term', state.raw.slice(-150_000));
    } catch {}
  }, 400);
}

/* ------------------------------ run state -------------------------------- */

function setRunning(running) {
  state.running = Boolean(running);
  if (running && !state.startedAt) state.startedAt = Date.now();
  if (!running) {
    state.startedAt = 0;
    $('runTime').textContent = '00:00';
    $('engineTime').textContent = '00:00:00';
  }
  const chip = document.querySelector('.run-chip');
  chip.classList.toggle('live', state.running);
  chip.classList.toggle('idle', !state.running);
  $('runLabel').textContent = state.running ? 'Running' : 'Idle';
}

/* -------------------------------- pyodide -------------------------------- */

const DEMO_CODE = String.raw`import time

GOLD = "\033[33m"
GREEN = "\033[32m"
CYAN = "\033[36m"
MAGENTA = "\033[35m"
RED = "\033[31m"
DIM = "\033[90m"
BOLD = "\033[1m"
RESET = "\033[0m"

COUNTRIES = {
    "1": ("Bangladesh", "BD", "\U0001F1E7\U0001F1E9"),
    "2": ("India", "IND", "\U0001F1EE\U0001F1F3"),
}


def frame(title):
    width = 46
    print(GOLD + "+" + "-" * width + "+" + RESET)
    print(GOLD + "|" + title.center(width) + "|" + RESET)
    print(GOLD + "+" + "-" * width + "+" + RESET)


def bot():
    print(GOLD + BOLD + "  ARIYAN BR GLORY BOT  ·  SETUP" + RESET)
    print()
    frame("Select Your Country / Region:")
    print(GOLD + "|" + RESET + "  " + GREEN + "[1] Bangladesh (BD)" + RESET)
    print(GOLD + "|" + RESET + "  " + MAGENTA + "[2] India (IND)" + RESET)
    print(GOLD + "+" + "-" * 46 + "+" + RESET)
    print()

    choice = yield "> Choice (1/2) [1]: "
    choice = (choice or "1").strip()
    if choice not in COUNTRIES:
        choice = "1"
    name, code, flag = COUNTRIES[choice]
    print(GREEN + f"[+] Region selected: {flag} {name} ({code})" + RESET)

    token = yield "> Bot token (optional, demo): "
    if token:
        print(DIM + f"[*] Token saved: {token[:6]}...{token[-4:]}" + RESET)
    else:
        print(DIM + "[*] No token entered, running in demo mode." + RESET)

    print()
    print(GOLD + "[*] Starting VIP Engine..." + RESET)
    print(GREEN + "[*] Ready." + RESET)
    print()
    print(DIM + "Type commands: ping, status, time, help, quit" + RESET)

    started = time.time()
    while True:
        cmd = yield GOLD + "ariyan> " + RESET
        cmd = (cmd or "").strip().lower()
        if cmd in ("quit", "exit", "stop"):
            print(RED + "[*] Engine stopped by user." + RESET)
            break
        if cmd == "ping":
            print(GREEN + "[+] pong" + RESET)
        elif cmd == "status":
            print(CYAN + f"[*] Engine: ONLINE · region={code} · uptime={int(time.time() - started)}s" + RESET)
        elif cmd == "time":
            print(CYAN + "[*] " + time.strftime("%Y-%m-%d %H:%M:%S") + RESET)
        elif cmd == "help":
            print(DIM + "ping | status | time | quit" + RESET)
        elif not cmd:
            continue
        else:
            print(MAGENTA + f"[?] Unknown command: {cmd}" + RESET)
    print(DIM + "[*] Session finished. Press START VIP again." + RESET)


_g = None


def new_bot():
    global _g
    _g = bot()
    return _g
`;

async function ensurePyodide() {
  if (state.ready) return pyodide;
  if (state.loading) {
    while (state.loading) await new Promise((resolve) => setTimeout(resolve, 120));
    return pyodide;
  }
  state.loading = true;
  append('\x1b[90m[*] Loading Python runtime (Pyodide)…\x1b[0m\n');
  try {
    pyodide = await loadPyodide({ indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/' });
    pyodide.setStdout({ batched: (text) => append(text + '\n') });
    pyodide.setStderr({ batched: (text) => append('\x1b[31m' + text + '\x1b[0m\n') });
    pyodide.runPython(DEMO_CODE);
    state.ready = true;
    append('\x1b[32m[+] Python runtime ready.\x1b[0m\n');
  } catch (err) {
    append('\x1b[31m[!] Failed to load Python runtime: ' + escapeHtml(err.message || err) + '\x1b[0m\n');
    state.loading = false;
    throw err;
  }
  state.loading = false;
  return pyodide;
}

function isStopIteration(err) {
  return String(err && err.message ? err.message : err).includes('StopIteration');
}

async function advanceNext() {
  try {
    const prompt = pyodide.runPython('next(_g)');
    state.pendingPrompt = prompt === null || prompt === undefined ? null : String(prompt);
    if (state.pendingPrompt) append(state.pendingPrompt);
    setRunning(true);
  } catch (err) {
    if (isStopIteration(err)) {
      state.pendingPrompt = null;
      setRunning(false);
    } else {
      append('\x1b[31m[!] ' + escapeHtml(err.message || err) + '\x1b[0m\n');
      state.pendingPrompt = null;
      setRunning(false);
    }
  }
}

async function startDemo() {
  if (!requireVipAccess()) return;
  if (!state.ready) {
    toast('Loading Python runtime…');
    try {
      await ensurePyodide();
    } catch {
      return;
    }
  }
  pyodide.runPython('new_bot()');
  state.pendingPrompt = null;
  setRunning(true);
  await advanceNext();
}

async function send(value) {
  const text = String(value ?? '');
  if (!state.ready) {
    toast('Python runtime is still loading', true);
    return;
  }
  if (!state.pendingPrompt) {
    // No prompt pending: evaluate the line as Python (REPL mode).
    append('\x1b[33m>>> \x1b[0m' + escapeHtml(text) + '\n');
    try {
      const result = pyodide.runPython(text);
      if (result !== undefined && result !== null) append(escapeHtml(String(result)) + '\n');
    } catch (err) {
      append('\x1b[31m' + escapeHtml(err.message || err) + '\x1b[0m\n');
    }
    return;
  }
  append('\x1b[90m' + escapeHtml(text) + '\x1b[0m\n');
  state.pendingPrompt = null;
  try {
    const prompt = pyodide.runPython(`_g.send(${JSON.stringify(text)})`);
    state.pendingPrompt = prompt === null || prompt === undefined ? null : String(prompt);
    if (state.pendingPrompt) append(state.pendingPrompt);
  } catch (err) {
    if (isStopIteration(err)) {
      setRunning(false);
    } else {
      append('\x1b[31m[!] ' + escapeHtml(err.message || err) + '\x1b[0m\n');
      setRunning(false);
    }
  }
}

function stop() {
  if (state.ready) {
    try {
      pyodide.runPython('_g = None');
    } catch {}
  }
  state.pendingPrompt = null;
  setRunning(false);
  append('\x1b[31m[*] Engine stopped.\x1b[0m\n');
}

async function runEditorCode() {
  const code = $('codeEditor').value;
  try {
    await ensurePyodide();
  } catch {
    return;
  }
  append('\x1b[90m[*] Running editor code…\x1b[0m\n');
  state.pendingPrompt = null;
  setRunning(true);
  state.startedAt = Date.now();
  try {
    await pyodide.runPythonAsync(code);
  } catch (err) {
    append('\x1b[31m' + escapeHtml(err.message || err) + '\x1b[0m\n');
  }
  setRunning(false);
  append('\x1b[90m[*] Done.\x1b[0m\n');
}

/* ----------------------------- floating window ---------------------------- */

function toggleFloating() {
  const card = $('termCard');
  card.classList.toggle('floating');
  $('floatBtn').textContent = card.classList.contains('floating') ? 'Dock Window' : 'Floating Window';
  if (!card.classList.contains('floating')) {
    card.style.left = '';
    card.style.top = '';
    card.style.right = '';
    card.style.bottom = '';
  }
}

function bindDrag() {
  const handle = $('termDrag');
  const card = $('termCard');

  const startDrag = (event) => {
    if (!card.classList.contains('floating')) return;
    if (event.target.closest('button')) return;
    const point = event.touches ? event.touches[0] : event;
    const rect = card.getBoundingClientRect();
    state.drag = { dx: point.clientX - rect.left, dy: point.clientY - rect.top, width: rect.width };
    card.style.right = 'auto';
    card.style.bottom = 'auto';
    card.style.left = `${rect.left}px`;
    card.style.top = `${rect.top}px`;
    event.preventDefault();
  };

  const moveDrag = (event) => {
    if (!state.drag) return;
    const point = event.touches ? event.touches[0] : event;
    const x = Math.min(Math.max(6, point.clientX - state.drag.dx), window.innerWidth - state.drag.width - 6);
    const y = Math.min(Math.max(6, point.clientY - state.drag.dy), window.innerHeight - 80);
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
  };

  const endDrag = () => {
    state.drag = null;
  };

  handle.addEventListener('mousedown', startDrag);
  handle.addEventListener('touchstart', startDrag, { passive: false });
  window.addEventListener('mousemove', moveDrag);
  window.addEventListener('touchmove', moveDrag, { passive: true });
  window.addEventListener('mouseup', endDrag);
  window.addEventListener('touchend', endDrag);
}

/* -------------------------------- events --------------------------------- */

function bind() {
  $('startBtn').addEventListener('click', startDemo);
  $('stopBtn').addEventListener('click', stop);
  $('restartBtn').addEventListener('click', async () => {
    stop();
    await startDemo();
  });

  const loginForm = $('loginForm');
  if (loginForm) loginForm.addEventListener('submit', doLogin);
  $('loginRegisterBtn').addEventListener('click', () => {
    state.authMode = state.authMode === 'register' ? 'login' : 'register';
    setAuthMode(state.authMode);
  });
  $('loginClose').addEventListener('click', closeLogin);
  $('tabUser').addEventListener('click', () => switchLoginTab('user'));
  $('tabAdmin').addEventListener('click', () => switchLoginTab('admin'));
  $('togglePassword').addEventListener('click', () => {
    const input = $('loginPassword');
    if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
  });
  $('plansBtn').addEventListener('click', openPlans);
  $('plansClose').addEventListener('click', closePlans);
  $('vipKeyBtn').addEventListener('click', () => {
    if (!state.user) {
      openLogin();
      toast('Sign in or create an account first.', true);
      return;
    }
    if (verifyVipKey($('vipKey') ? $('vipKey').value : '')) closePlans();
  });
  $('signOutBtn').addEventListener('click', signOut);

  $('cmdForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('cmdInput');
    send(input.value);
    input.value = '';
    input.focus();
  });

  document.querySelectorAll('[data-send]').forEach((button) => {
    button.addEventListener('click', () => send(button.dataset.send));
  });

  $('enterBtn').addEventListener('click', () => {
    const input = $('cmdInput');
    send(input.value);
    input.value = '';
    input.focus();
  });

  $('clearBtn').addEventListener('click', () => {
    state.raw = '';
    try {
      localStorage.removeItem('ariyan-static-term');
    } catch {}
    paint();
  });

  $('floatBtn').addEventListener('click', toggleFloating);

  $('editorToggle').addEventListener('click', () => {
    const card = $('editorCard');
    card.classList.toggle('hidden');
    if (!card.classList.contains('hidden')) {
      $('codeEditor').focus();
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
  $('closeEditorBtn').addEventListener('click', () => $('editorCard').classList.add('hidden'));
  $('runCodeBtn').addEventListener('click', runEditorCode);
  $('loadDemoBtn').addEventListener('click', () => {
    $('codeEditor').value = DEMO_CODE;
    localStorage.setItem('ariyan-static-code', DEMO_CODE);
    toast('Demo script loaded');
  });

  $('fileInput').addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const text = await file.text();
    $('codeEditor').value = text;
    localStorage.setItem('ariyan-static-code', text);
    toast(`Loaded ${file.name}`);
    event.target.value = '';
  });

  $('codeEditor').addEventListener('input', () => {
    localStorage.setItem('ariyan-static-code', $('codeEditor').value);
  });

  bindDrag();
}

document.addEventListener('DOMContentLoaded', () => {
  bind();
  try {
    state.raw = localStorage.getItem('ariyan-static-term') || '';
  } catch {}
  $('codeEditor').value = localStorage.getItem('ariyan-static-code') || DEMO_CODE;
  setRunning(false);
  paint();

  const storedUser = getStoredUser();
  if (storedUser) {
    enterApp(storedUser);
  } else {
    openLogin();
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  const storedVip = isVipActive();
  if (storedUser) {
    // Preload the Python runtime in the background after sign-in.
    ensurePyodide().catch(() => {});
  }
});
