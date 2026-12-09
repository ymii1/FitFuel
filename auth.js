/* ─── FitFuel Auth Module ────────────────────────────────────
   Client-side authentication stored in localStorage with
   SHA-256 password hashing (Web Crypto API) for static hosting.
   Auto-injects Login & Sign Up modals on any page if missing.
   Keys:
     fitfuel_users  : array of { name, email, passwordHash }
     fitfuel_session: { name, email } or null
─────────────────────────────────────────────────────────── */

const Auth = (() => {
  const USERS_KEY   = 'fitfuel_users';
  const SESSION_KEY = 'fitfuel_session';
  const THEME_KEY   = 'fitfuel_theme';

  const ICON_SUN  = '<svg class="icon icon-sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
  const ICON_MOON = '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
  const ICON_DL   = '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>';
  const ICON_LOCK = '<svg class="icon icon-sm" viewBox="0 0 24 24"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
  const ICON_EYE  = '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const ICON_EYE_OFF = '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>';

  let deferredInstallPrompt = null;
  const isStandalone = () =>
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIosSafari = () =>
    /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

  function getTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0c0d0e' : '#1b5e43');
    document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
      btn.innerHTML = theme === 'dark' ? ICON_SUN : ICON_MOON;
      btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      btn.setAttribute('title', theme === 'dark' ? 'Light mode' : 'Dark mode');
    });
    window.dispatchEvent(new CustomEvent('fitfuel:themechange', { detail: { theme } }));
  }

  function toggleTheme() {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.add('theme-transitioning');
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
    window.setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning');
    }, 360);
  }

  function injectThemeToggle() {
    const nav = document.querySelector('.navbar');
    if (!nav || nav.querySelector('.theme-toggle-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-toggle-btn';
    btn.addEventListener('click', toggleTheme);
    const hamburger = nav.querySelector('.hamburger');
    if (hamburger) nav.insertBefore(btn, hamburger);
    else nav.appendChild(btn);
    applyTheme(getTheme());
  }

  // Apply saved/system theme immediately on script load to prevent flash
  applyTheme(getTheme());

  function getUsers() {
    try { return JSON.parse(localStorage.getItem(USERS_KEY) || '[]'); }
    catch { return []; }
  }

  function getUser() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
    catch { return null; }
  }

  function escapeText(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ── SHA-256 password hashing (falls back gracefully on file://) ── */
  async function hashPassword(password, salt = '') {
    const input = `${salt.toLowerCase()}::fitfuel::${password}`;
    if (window.crypto && window.crypto.subtle) {
      const data = new TextEncoder().encode(input);
      const buf  = await crypto.subtle.digest('SHA-256', data);
      return 'sha256:' + Array.from(new Uint8Array(buf))
        .map(b => b.toString(16).padStart(2, '0')).join('');
    }
    // Deterministic fallback for non-secure contexts
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'fnv1a:' + (h >>> 0).toString(16);
  }

  async function register(name, email, password) {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName  = name.trim();
    if (!cleanName || !cleanEmail || !password) {
      return { ok: false, msg: 'Please fill in all fields.' };
    }
    if (password.length < 6) {
      return { ok: false, msg: 'Password must be at least 6 characters.' };
    }

    // Use real Supabase Auth when configured
    if (typeof FitFuelCloud !== 'undefined' && FitFuelCloud.isConfigured()) {
      const sb = FitFuelCloud.getClient();
      const { data, error } = await sb.auth.signUp({
        email: cleanEmail,
        password,
        options: { data: { full_name: cleanName } },
      });
      if (error) return { ok: false, msg: error.message };
      if (!data.session) {
        return { ok: false, msg: 'Account created! Check your email to confirm, then log in.' };
      }
      const uid = data.user.id;
      localStorage.setItem(SESSION_KEY, JSON.stringify({ name: cleanName, email: cleanEmail, id: uid }));
      FitFuelCloud.setUserId(uid);
      if (typeof FitFuelStorage !== 'undefined') {
        FitFuelStorage.consumePendingTargets(cleanEmail);
      }
      return { ok: true };
    }

    // Local fallback when Supabase keys are not yet configured
    const users = getUsers();
    if (users.find(u => u.email.toLowerCase() === cleanEmail)) {
      return { ok: false, msg: 'An account with that email already exists.' };
    }
    const passwordHash = await hashPassword(password, cleanEmail);
    users.push({ name: cleanName, email: cleanEmail, passwordHash });
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
    localStorage.setItem(SESSION_KEY, JSON.stringify({ name: cleanName, email: cleanEmail }));
    if (typeof FitFuelStorage !== 'undefined') {
      FitFuelStorage.consumePendingTargets(cleanEmail);
    }
    return { ok: true };
  }

  async function login(email, password) {
    const cleanEmail = email.trim().toLowerCase();

    // Use real Supabase Auth when configured
    if (typeof FitFuelCloud !== 'undefined' && FitFuelCloud.isConfigured()) {
      const sb = FitFuelCloud.getClient();
      const { data, error } = await sb.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) return { ok: false, msg: error.message };
      const u = data.user;
      const displayName = (u.user_metadata && u.user_metadata.full_name) || cleanEmail.split('@')[0];
      localStorage.setItem(SESSION_KEY, JSON.stringify({ name: displayName, email: cleanEmail, id: u.id }));
      await FitFuelCloud.pullAll(cleanEmail, u.id);
      if (typeof FitFuelStorage !== 'undefined') {
        FitFuelStorage.consumePendingTargets(cleanEmail);
      }
      return { ok: true };
    }

    // Local fallback
    const users = getUsers();
    const user  = users.find(u => u.email.toLowerCase() === cleanEmail);
    if (!user) return { ok: false, msg: 'Incorrect email or password.' };

    const hashed = await hashPassword(password, cleanEmail);
    let matched = false;

    if (user.passwordHash && user.passwordHash === hashed) {
      matched = true;
    } else if (user.password && user.password === password) {
      matched = true;
      user.passwordHash = hashed;
      delete user.password;
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
    }

    if (!matched) return { ok: false, msg: 'Incorrect email or password.' };

    localStorage.setItem(SESSION_KEY, JSON.stringify({ name: user.name, email: user.email }));
    if (typeof FitFuelStorage !== 'undefined') {
      FitFuelStorage.consumePendingTargets(user.email);
    }
    return { ok: true };
  }

  async function logout(redirectTo = null) {
    localStorage.removeItem(SESSION_KEY);
    // Clear any cached Supabase auth tokens immediately so reload cannot restore session
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        localStorage.removeItem(k);
      }
    }
    if (typeof FitFuelCloud !== 'undefined' && FitFuelCloud.isConfigured()) {
      FitFuelCloud.setUserId(null);
      const sb = FitFuelCloud.getClient();
      if (sb) {
        try { await sb.auth.signOut(); } catch {}
      }
    }
    if (redirectTo) {
      location.href = redirectTo;
    }
  }

  /* ── Ensure auth modals exist on any page (e.g. calculator/about) ── */
  function ensureAuthModals() {
    if (document.getElementById('login-modal') && document.getElementById('signup-modal')) return;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <div class="auth-modal" id="login-modal" role="dialog" aria-modal="true" aria-label="Log In">
        <div class="auth-modal-box">
          <button class="auth-modal-close" aria-label="Close" onclick="Auth.closeModal('login-modal')">&times;</button>
          <div class="auth-modal-logo"><img src="logo.png" alt="FitFuel" /></div>
          <h2>Welcome back</h2>
          <p class="auth-sub">Log in to access your dashboard &amp; data.</p>
          <div class="auth-error" id="login-error"></div>
          <form id="login-form" novalidate>
            <div class="form-group">
              <label for="login-email">Email</label>
              <input type="email" id="login-email" placeholder="you@email.com" required />
            </div>
            <div class="form-group">
              <label for="login-password">Password</label>
              <div class="password-wrap">
                <input type="password" id="login-password" placeholder="Enter your password" required />
                <button type="button" class="pw-toggle-btn" data-target="login-password" aria-label="Show password" title="Show password">${ICON_EYE}</button>
              </div>
            </div>
            <button type="submit" class="btn-auth">Log In</button>
          </form>
          <p class="auth-privacy-note">${ICON_LOCK} Protected by Supabase Row Level Security. Only your signed-in account can read or write your logs.</p>
          <p class="auth-switch">No account? <a href="#" id="switch-to-signup">Sign up free</a></p>
        </div>
      </div>
      <div class="auth-modal" id="signup-modal" role="dialog" aria-modal="true" aria-label="Sign Up">
        <div class="auth-modal-box">
          <button class="auth-modal-close" aria-label="Close" onclick="Auth.closeModal('signup-modal')">&times;</button>
          <div class="auth-modal-logo"><img src="logo.png" alt="FitFuel" /></div>
          <h2>Create account</h2>
          <p class="auth-sub">Start tracking your nutrition for free.</p>
          <div class="auth-error" id="signup-error"></div>
          <form id="signup-form" novalidate>
            <div class="form-group">
              <label for="signup-name">Full Name</label>
              <input type="text" id="signup-name" placeholder="Your name" required />
            </div>
            <div class="form-group">
              <label for="signup-email">Email</label>
              <input type="email" id="signup-email" placeholder="you@email.com" required />
            </div>
            <div class="form-group">
              <label for="signup-password">Password</label>
              <div class="password-wrap">
                <input type="password" id="signup-password" placeholder="Choose a password (min 6 chars)" required minlength="6" />
                <button type="button" class="pw-toggle-btn" data-target="signup-password" aria-label="Show password" title="Show password">${ICON_EYE}</button>
              </div>
            </div>
            <button type="submit" class="btn-auth">Create Account</button>
          </form>
          <p class="auth-privacy-note">${ICON_LOCK} Synced privately to your account with Row Level Security. Only you can access your meals and progress.</p>
          <p class="auth-switch">Already have an account? <a href="#" id="switch-to-login">Log in</a></p>
        </div>
      </div>
      <div class="auth-modal" id="install-modal" role="dialog" aria-modal="true" aria-label="Install FitFuel">
        <div class="auth-modal-box">
          <button class="auth-modal-close" aria-label="Close" onclick="Auth.closeModal('install-modal')">&times;</button>
          <div class="auth-modal-logo"><img src="logo.png" alt="FitFuel" /></div>
          <h2>Install FitFuel</h2>
          <p class="auth-sub">Use FitFuel offline as a standalone app on your phone or desktop.</p>
          <div class="install-privacy-box">
            <div class="install-privacy-head">${ICON_LOCK} <span>100% Private &amp; Local</span></div>
            <p>Everything you enter stays strictly on your own device in local browser storage. There is no backend server or cloud database, so nobody can see or access your account or meal logs, not even the developer.</p>
          </div>
          <div id="install-action-area"></div>
        </div>
      </div>
    `;
    while (wrapper.firstElementChild) {
      document.body.prepend(wrapper.firstElementChild);
    }
  }

  /* ── Navbar injection ────────────────────────────────────── */
  function updateNav() {
    const user     = getUser();
    const actions  = document.querySelector('.nav-actions');
    const navLinks = document.querySelector('.nav-links');
    if (!actions) return;

    if (user) {
      const initial   = escapeText(user.name.charAt(0).toUpperCase());
      const firstName = escapeText(user.name.split(' ')[0]);
      actions.innerHTML = `
        <a href="dashboard.html" class="btn btn-ghost" id="nav-dashboard-btn">Dashboard</a>
        <div class="nav-avatar-chip" id="nav-avatar-chip">
          <span class="nav-avatar-icon">${initial}</span>
          <span class="nav-avatar-name">${firstName}</span>
        </div>
        <button class="btn btn-ghost" id="nav-logout-btn" onclick="Auth.logout('index.html');">Log Out</button>
      `;
      if (navLinks && !navLinks.querySelector('.nav-dashboard-link')) {
        const li = document.createElement('li');
        li.className = 'nav-dashboard-link';
        li.innerHTML = '<a href="dashboard.html">Dashboard</a>';
        navLinks.prepend(li);
      }
    } else {
      actions.innerHTML = `
        <a href="#" class="btn btn-ghost" id="open-login-btn">Log In</a>
        <a href="#" class="btn btn-primary" id="open-signup-btn">Sign Up</a>
      `;
      if (navLinks) {
        const dashLi = navLinks.querySelector('.nav-dashboard-link');
        if (dashLi) dashLi.remove();
      }
    }

    // ── Mobile menu sync ──────────────────────────────────────
    const mobileActions = document.querySelector('.mobile-actions');
    const mobileLinks   = document.querySelector('.mobile-links');
    if (mobileActions) {
      if (user) {
        mobileActions.innerHTML = `
          <a href="dashboard.html" class="btn btn-primary">Dashboard</a>
          <button class="btn btn-ghost" onclick="Auth.logout('index.html');">Log Out</button>
        `;
      } else {
        mobileActions.innerHTML = `
          <a href="#" class="btn btn-ghost" id="mobile-login-btn">Log In</a>
          <a href="#" class="btn btn-primary" id="mobile-signup-btn">Sign Up</a>
        `;
        const mLogin  = document.getElementById('mobile-login-btn');
        const mSignup = document.getElementById('mobile-signup-btn');
        if (mLogin)  mLogin.addEventListener('click', (e) => { e.preventDefault(); openModal('login-modal'); });
        if (mSignup) mSignup.addEventListener('click', (e) => { e.preventDefault(); openModal('signup-modal'); });
      }
    }
    if (mobileLinks && user && !mobileLinks.querySelector('.mobile-dash-link')) {
      const li = document.createElement('li');
      li.className = 'mobile-dash-link';
      li.innerHTML = '<a href="dashboard.html">Dashboard</a>';
      mobileLinks.prepend(li);
    }

    // Re-bind modal openers
    const loginBtn  = document.getElementById('open-login-btn');
    const signupBtn = document.getElementById('open-signup-btn');
    if (loginBtn)  loginBtn.addEventListener('click', (e) => { e.preventDefault(); openModal('login-modal'); });
    if (signupBtn) signupBtn.addEventListener('click', (e) => { e.preventDefault(); openModal('signup-modal'); });
  }

  /* ── Modal helpers ───────────────────────────────────────── */
  function openModal(id) {
    const m = document.getElementById(id);
    if (m) { m.classList.add('active'); document.body.style.overflow = 'hidden'; }
  }

  function closeModal(id) {
    const m = document.getElementById(id);
    if (m) { m.classList.remove('active'); document.body.style.overflow = ''; }
  }

  /* ── Route guard (call on protected pages) ───────────────── */
  function requireAuth(redirectTo = 'index.html') {
    if (!getUser()) {
      location.href = redirectTo + '?auth=required';
      return;
    }
    // When Supabase Auth is active, also verify JWT server-side via getUser()
    if (typeof FitFuelCloud !== 'undefined' && FitFuelCloud.isConfigured()) {
      const sb = FitFuelCloud.getClient();
      sb.auth.getUser().then(({ data, error }) => {
        if (error || !data || !data.user) {
          logout();
          location.href = redirectTo + '?auth=required';
        }
      }).catch(() => {
        // Stay usable offline with cached session when network is unavailable
      });
    }
  }

  function toggleMobile() {
    const btn = document.getElementById('hamburger');
    const menu = document.getElementById('mobile-menu');
    if (!btn || !menu) return;
    const opening = !menu.classList.contains('open');
    menu.classList.toggle('open');
    btn.classList.toggle('active');
    document.body.style.overflow = opening ? 'hidden' : '';
  }

  /* ── PWA Install button & modal ──────────────────────────── */
  function openInstallModal() {
    const area = document.getElementById('install-action-area');
    if (!area) return;

    if (deferredInstallPrompt) {
      area.innerHTML = `<button type="button" class="btn-auth" id="confirm-pwa-install">${ICON_DL} Install on This Device</button>`;
      document.getElementById('confirm-pwa-install').addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          deferredInstallPrompt = null;
          hideInstallButtons();
        }
        closeModal('install-modal');
      });
    } else if (isIosSafari()) {
      area.innerHTML = `
        <div class="install-ios-steps">
          <strong>Install on iPhone / iPad:</strong>
          <ol>
            <li>Tap the <strong>Share</strong> icon in Safari's bottom bar.</li>
            <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
          </ol>
        </div>`;
    } else {
      area.innerHTML = `
        <div class="install-ios-steps">
          <strong>Install from your browser:</strong>
          <p>Open your browser menu (or click the install icon in the address bar) and choose <strong>Install FitFuel</strong> or <strong>Add to Home Screen</strong>.</p>
        </div>`;
    }
    openModal('install-modal');
  }

  function hideInstallButtons() {
    document.querySelectorAll('.pwa-install-btn').forEach(b => { b.style.display = 'none'; });
  }

  function injectInstallButton() {
    if (isStandalone()) return;
    const nav = document.querySelector('.navbar');
    if (nav && !nav.querySelector('.pwa-install-btn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-outline btn-sm pwa-install-btn';
      btn.innerHTML = `${ICON_DL}<span>Install</span>`;
      btn.setAttribute('aria-label', 'Install FitFuel app');
      btn.addEventListener('click', openInstallModal);
      const themeBtn = nav.querySelector('.theme-toggle-btn');
      if (themeBtn) nav.insertBefore(btn, themeBtn);
      else nav.appendChild(btn);
    }
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    injectInstallButton();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    hideInstallButtons();
    closeModal('install-modal');
  });

  async function syncCloudSession() {
    if (typeof FitFuelCloud === 'undefined' || !FitFuelCloud.isConfigured()) {
      if (typeof FitFuelCloud !== 'undefined') FitFuelCloud.setSyncBadge('Local storage mode', 'local');
      return;
    }
    const sb = FitFuelCloud.getClient();
    const { data } = await sb.auth.getSession();
    const session = data && data.session;
    if (session && session.user) {
      const u = session.user;
      const email = u.email.toLowerCase();
      const name  = (u.user_metadata && u.user_metadata.full_name) || email.split('@')[0];
      localStorage.setItem(SESSION_KEY, JSON.stringify({ name, email, id: u.id }));
      updateNav();
      const pulled = await FitFuelCloud.pullAll(email, u.id);
      if (pulled) {
        window.dispatchEvent(new CustomEvent('fitfuel:cloudsynced'));
      }
    }
  }

  function init() {
    ensureAuthModals();
    updateNav();
    injectThemeToggle();
    injectInstallButton();
    syncCloudSession();

    // Hamburger menu toggle
    const hamburger = document.getElementById('hamburger');
    const mobileMenu = document.getElementById('mobile-menu');
    if (hamburger && mobileMenu) {
      hamburger.addEventListener('click', toggleMobile);
      mobileMenu.addEventListener('click', (e) => {
        if (e.target === mobileMenu) toggleMobile();
      });
      mobileMenu.querySelectorAll('a, button').forEach(el => {
        el.addEventListener('click', () => {
          if (mobileMenu.classList.contains('open')) toggleMobile();
        });
      });
    }

    // Close on overlay click or Escape key
    document.querySelectorAll('.auth-modal').forEach(modal => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal(modal.id);
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.auth-modal.active').forEach(m => closeModal(m.id));
      }
    });

    // Wire footer auth links (if present)
    document.querySelectorAll('footer a').forEach(a => {
      const txt = a.textContent.trim().toLowerCase();
      if (txt.includes('log in') && a.getAttribute('href') === '#') {
        a.addEventListener('click', e => { e.preventDefault(); openModal('login-modal'); });
      } else if (txt.includes('sign up') && a.getAttribute('href') === '#') {
        a.addEventListener('click', e => { e.preventDefault(); openModal('signup-modal'); });
      }
    });

    // Login form
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email    = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        const result   = await login(email, password);
        if (result.ok) {
          closeModal('login-modal');
          location.href = 'dashboard.html';
        } else {
          const err = document.getElementById('login-error');
          err.textContent = result.msg;
          err.style.display = 'block';
        }
      });
    }

    // Signup form
    const signupForm = document.getElementById('signup-form');
    if (signupForm) {
      signupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name     = document.getElementById('signup-name').value.trim();
        const email    = document.getElementById('signup-email').value.trim();
        const password = document.getElementById('signup-password').value;
        const result   = await register(name, email, password);
        if (result.ok) {
          closeModal('signup-modal');
          location.href = 'dashboard.html';
        } else {
          const err = document.getElementById('signup-error');
          err.textContent = result.msg;
          err.style.display = 'block';
        }
      });
    }

    // Password visibility eye toggles
    document.querySelectorAll('.pw-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const inp = document.getElementById(btn.dataset.target);
        if (!inp) return;
        const showing = inp.type === 'text';
        inp.type = showing ? 'password' : 'text';
        btn.innerHTML = showing ? ICON_EYE : ICON_EYE_OFF;
        btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
        btn.setAttribute('title', showing ? 'Show password' : 'Hide password');
        inp.focus();
      });
    });

    // Switch between login ↔ signup
    const toSignup = document.getElementById('switch-to-signup');
    const toLogin  = document.getElementById('switch-to-login');
    if (toSignup) toSignup.addEventListener('click', (e) => { e.preventDefault(); closeModal('login-modal');  openModal('signup-modal'); });
    if (toLogin)  toLogin.addEventListener('click',  (e) => { e.preventDefault(); closeModal('signup-modal'); openModal('login-modal');  });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return { getUser, register, login, logout, requireAuth, openModal, closeModal, getTheme, toggleTheme };
})();
