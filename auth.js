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
    const users = getUsers();
    const user  = users.find(u => u.email.toLowerCase() === cleanEmail);
    if (!user) return { ok: false, msg: 'Incorrect email or password.' };

    const hashed = await hashPassword(password, cleanEmail);
    let matched = false;

    if (user.passwordHash && user.passwordHash === hashed) {
      matched = true;
    } else if (user.password && user.password === password) {
      // Seamless upgrade from legacy plaintext storage to SHA-256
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

  function logout() {
    localStorage.removeItem(SESSION_KEY);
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
              <input type="password" id="login-password" placeholder="Enter your password" required />
            </div>
            <button type="submit" class="btn-auth">Log In</button>
          </form>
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
              <input type="password" id="signup-password" placeholder="Choose a password (min 6 chars)" required minlength="6" />
            </div>
            <button type="submit" class="btn-auth">Create Account</button>
          </form>
          <p class="auth-switch">Already have an account? <a href="#" id="switch-to-login">Log in</a></p>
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
        <button class="btn btn-ghost" id="nav-logout-btn" onclick="Auth.logout(); location.href='index.html';">Log Out</button>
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
          <button class="btn btn-ghost" onclick="Auth.logout(); location.href='index.html';">Log Out</button>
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

  function init() {
    ensureAuthModals();
    updateNav();
    injectThemeToggle();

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
