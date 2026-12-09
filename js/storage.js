/* ─── FitFuel Storage & Utility Module ───────────────────────
   Shared localStorage persistence, local-timezone date helpers,
   JSON backup/restore, profile progress, and safe HTML helpers.
─────────────────────────────────────────────────────────── */

const FitFuelStorage = (() => {
  const PENDING_TARGETS_KEY = 'fitfuel_pending_targets';

  /* ── Local-timezone date helpers (avoids UTC day-shift bug) ── */
  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseDateKey(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function shiftDateKey(dateKey, deltaDays) {
    const dt = parseDateKey(dateKey);
    dt.setDate(dt.getDate() + deltaDays);
    return getLocalDateKey(dt);
  }

  function formatDateLabel(dateKey) {
    const today = getLocalDateKey();
    if (dateKey === today) return 'Today';
    if (dateKey === shiftDateKey(today, -1)) return 'Yesterday';
    if (dateKey === shiftDateKey(today, 1)) return 'Tomorrow';
    const dt = parseDateKey(dateKey);
    return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }

  /* ── Per-user storage helpers ────────────────────────────── */
  function getActiveEmail() {
    try {
      const s = JSON.parse(localStorage.getItem('fitfuel_session') || 'null');
      return s && s.email ? s.email : '__guest__';
    } catch {
      return '__guest__';
    }
  }

  function keyFor(key, email = getActiveEmail()) {
    return `fitfuel_${email}_${key}`;
  }

  function load(key, def, email = getActiveEmail()) {
    try {
      const raw = localStorage.getItem(keyFor(key, email));
      return raw === null ? def : JSON.parse(raw);
    } catch {
      return def;
    }
  }

  function save(key, val, email = getActiveEmail()) {
    localStorage.setItem(keyFor(key, email), JSON.stringify(val));
    if (typeof FitFuelCloud !== 'undefined' && FitFuelCloud.isConfigured() && FitFuelCloud.getUserId()) {
      FitFuelCloud.pushKey(key, val);
    }
  }

  /* ── Calculator → Dashboard target handoff ───────────────── */
  function applyTargets(targets, email = getActiveEmail()) {
    if (!targets || !email || email === '__guest__') {
      localStorage.setItem(PENDING_TARGETS_KEY, JSON.stringify(targets));
      return false;
    }
    if (targets.calGoal) save('cal_goal', Math.round(targets.calGoal), email);
    if (targets.protein || targets.carbs || targets.fat) {
      save('macro_targets', {
        protein: Math.round(targets.protein || 150),
        carbs: Math.round(targets.carbs || 250),
        fat: Math.round(targets.fat || 65),
      }, email);
    }
    if (targets.weight) {
      const log = load('weight_log', [], email);
      const today = getLocalDateKey();
      const existing = log.find(e => e.date === today);
      if (existing) existing.kg = targets.weight;
      else log.push({ date: today, kg: targets.weight });
      save('weight_log', log, email);
    }
    localStorage.removeItem(PENDING_TARGETS_KEY);
    return true;
  }

  function consumePendingTargets(email) {
    try {
      const raw = localStorage.getItem(PENDING_TARGETS_KEY);
      if (!raw) return false;
      const targets = JSON.parse(raw);
      return applyTargets(targets, email);
    } catch {
      return false;
    }
  }

  /* ── Profile completion progress ─────────────────────────── */
  function getProfileProgress() {
    const email = getActiveEmail();
    const isLoggedIn = email !== '__guest__';
    let pct = 0;
    if (isLoggedIn) pct += 40;

    const hasGoal = !!localStorage.getItem('fitfuel_goal')
      || (isLoggedIn && localStorage.getItem(keyFor('cal_goal', email)) !== null)
      || localStorage.getItem(PENDING_TARGETS_KEY) !== null;
    if (hasGoal) pct += 20;

    const weightLog = isLoggedIn ? load('weight_log', [], email) : [];
    if (Array.isArray(weightLog) && weightLog.length > 0) pct += 20;

    let hasMeals = false;
    if (isLoggedIn) {
      const prefix = `fitfuel_${email}_meals_`;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) {
          try {
            const arr = JSON.parse(localStorage.getItem(k) || '[]');
            if (Array.isArray(arr) && arr.length > 0) { hasMeals = true; break; }
          } catch { /* ignore */ }
        }
      }
    }
    if (hasMeals) pct += 20;

    return Math.min(pct, 100);
  }

  /* ── JSON Backup & Restore ───────────────────────────────── */
  function exportUserData(email = getActiveEmail()) {
    const prefix = `fitfuel_${email}_`;
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        const shortKey = k.slice(prefix.length);
        try {
          data[shortKey] = JSON.parse(localStorage.getItem(k));
        } catch {
          data[shortKey] = localStorage.getItem(k);
        }
      }
    }
    return {
      app: 'FitFuel',
      version: 2,
      exportedAt: new Date().toISOString(),
      email,
      data,
    };
  }

  function importUserData(jsonText, email = getActiveEmail()) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      return { ok: false, msg: 'Invalid JSON file.' };
    }
    if (!parsed || parsed.app !== 'FitFuel' || typeof parsed.data !== 'object' || !parsed.data) {
      return { ok: false, msg: 'File does not look like a FitFuel backup.' };
    }
    let count = 0;
    Object.entries(parsed.data).forEach(([shortKey, val]) => {
      if (typeof shortKey === 'string' && shortKey.length > 0) {
        save(shortKey, val, email);
        count++;
      }
    });
    return { ok: true, count };
  }

  /* ── Safe HTML & lightweight Markdown rendering ──────────── */
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderSimpleMarkdown(text) {
    const safe = escapeHtml(text);
    const lines = safe.split('\n');
    let html = '';
    let inList = false;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
      if (bulletMatch) {
        if (!inList) { html += '<ul class="ai-md-list">'; inList = true; }
        html += `<li>${formatInline(bulletMatch[1])}</li>`;
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        if (line === '') {
          html += '<br>';
        } else {
          html += `<p class="ai-md-p">${formatInline(line)}</p>`;
        }
      }
    }
    if (inList) html += '</ul>';
    return html;
  }

  function formatInline(s) {
    return s
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`(.+?)`/g, '<code>$1</code>');
  }

  return {
    getLocalDateKey,
    parseDateKey,
    shiftDateKey,
    formatDateLabel,
    getActiveEmail,
    keyFor,
    load,
    save,
    applyTargets,
    consumePendingTargets,
    getProfileProgress,
    exportUserData,
    importUserData,
    escapeHtml,
    renderSimpleMarkdown,
  };
})();
