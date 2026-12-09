/* ─── FitFuel Dashboard Controller ───────────────────────────
   Handles: Date navigation, Calorie counter, Grouped & editable
   meals, Water tracker, Searchable Quick Add + Serving modal,
   Persisted Macro Breakdown, Weekly Meal Planner, Progress
   charts, Voice input, and JSON Backup/Restore.
─────────────────────────────────────────────────────────── */

Auth.requireAuth('index.html');

const user = Auth.getUser();
const EMAIL_KEY = user ? user.email : '__guest__';

const load = (k, def) => FitFuelStorage.load(k, def, EMAIL_KEY);
const save = (k, v)   => FitFuelStorage.save(k, v, EMAIL_KEY);

/* ── Toast helper (with optional Undo action) ────────────── */
let toastTimer = null;
function showToast(msg, onUndo = null) {
  const el = document.getElementById('ff-toast');
  if (!el) return;
  el.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = msg;
  el.appendChild(span);

  if (typeof onUndo === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ff-toast-undo';
    btn.textContent = 'Undo';
    btn.addEventListener('click', () => {
      onUndo();
      el.classList.remove('show');
      clearTimeout(toastTimer);
    });
    el.appendChild(btn);
  }

  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), onUndo ? 5000 : 2600);
}

/* ── Sidebar user info ───────────────────────────────────── */
if (user) {
  document.getElementById('sidebar-avatar').textContent = user.name.charAt(0).toUpperCase();
  document.getElementById('sidebar-name').textContent = user.name;
  document.getElementById('sidebar-email').textContent = user.email;
}

/* ── Smart default meal slot based on local hour ─────────── */
function getDefaultMealSlot() {
  const h = new Date().getHours();
  if (h < 11) return 'Breakfast';
  if (h < 15) return 'Lunch';
  if (h < 21) return 'Dinner';
  return 'Snack';
}

const MEAL_SLOTS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const ICON_EDIT = '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
const ICON_X    = '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

/* ════════════════════════════════════════════════════════════
   TAB NAVIGATION
════════════════════════════════════════════════════════════ */
function switchPanel(panelId) {
  document.querySelectorAll('.dash-nav a').forEach(a => a.classList.remove('active'));
  document.querySelectorAll('.dash-panel').forEach(p => p.classList.remove('active'));
  const navLink = document.querySelector(`.dash-nav a[data-panel="${panelId}"]`);
  const panel   = document.getElementById(panelId);
  if (navLink) navLink.classList.add('active');
  if (panel) panel.classList.add('active');
  try { sessionStorage.setItem('fitfuel_active_panel', panelId); } catch {}
  if (panelId === 'panel-macros') drawDonut();
  if (panelId === 'panel-progress') drawCharts();
  if (panelId === 'panel-calendar') renderCalendar();
}

document.querySelectorAll('.dash-nav a[data-panel]').forEach(link => {
  link.addEventListener('click', e => {
    e.preventDefault();
    switchPanel(link.dataset.panel);
  });
});

/* ════════════════════════════════════════════════════════════
   DATE STATE & CALORIE COUNTER
════════════════════════════════════════════════════════════ */
let activeDate = FitFuelStorage.getLocalDateKey();
let calGoal    = load('cal_goal', 2000);
let waterGoalMl = load('water_goal', 2000);
let macroTargets = load('macro_targets', { protein: 150, carbs: 250, fat: 65 });
let meals      = load(`meals_${activeDate}`, []);
let waterMl    = load(`water_${activeDate}`, 0);

function syncDateUI() {
  const today = FitFuelStorage.getLocalDateKey();
  const label = FitFuelStorage.formatDateLabel(activeDate);
  document.getElementById('date-display-label').textContent = label;
  document.getElementById('date-picker-input').value = activeDate;
  document.getElementById('date-today-btn').style.display = activeDate === today ? 'none' : '';
  const mLbl = document.getElementById('macros-date-label');
  if (mLbl) mLbl.textContent = label;
}

function setActiveDate(dateKey) {
  if (!dateKey) return;
  activeDate = dateKey;
  meals   = load(`meals_${activeDate}`, []);
  waterMl = load(`water_${activeDate}`, 0);
  syncDateUI();
  renderCalories();
  renderWater();
  if (document.getElementById('panel-macros').classList.contains('active')) drawDonut();
}

function changeDate(delta) {
  setActiveDate(FitFuelStorage.shiftDateKey(activeDate, delta));
}

function goToToday() {
  setActiveDate(FitFuelStorage.getLocalDateKey());
}

document.getElementById('date-picker-input').addEventListener('change', e => {
  if (e.target.value) setActiveDate(e.target.value);
});

// Calorie goal editing
const goalInput = document.getElementById('cal-goal-input');
goalInput.value = calGoal;
goalInput.addEventListener('change', () => {
  const v = parseInt(goalInput.value, 10);
  if (v >= 500 && v <= 9999) {
    calGoal = v;
    save('cal_goal', v);
    renderCalories();
    showToast(`Daily goal updated to ${v.toLocaleString()} kcal`);
  }
});

// Init macro target inputs from persisted storage
document.getElementById('target-p').value = macroTargets.protein;
document.getElementById('target-c').value = macroTargets.carbs;
document.getElementById('target-f').value = macroTargets.fat;

// Init default meal slot dropdowns
const defaultSlot = getDefaultMealSlot();
document.getElementById('meal-slot').value = defaultSlot;
const aiSlotEl = document.getElementById('ai-log-slot');
if (aiSlotEl) aiSlotEl.value = defaultSlot;

function renderCalories() {
  const consumed  = meals.reduce((s, m) => s + (m.cal || 0), 0);
  const remaining = Math.max(calGoal - consumed, 0);
  const pct       = Math.min((consumed / calGoal) * 100, 100);
  const over      = consumed > calGoal;

  document.getElementById('cal-consumed').textContent = Math.round(consumed).toLocaleString();
  document.getElementById('cal-remaining').textContent = over
    ? `+${Math.round(consumed - calGoal).toLocaleString()} over`
    : Math.round(remaining).toLocaleString();
  document.getElementById('cal-goal-display').textContent = calGoal.toLocaleString();
  document.getElementById('cal-pct').textContent = Math.round((consumed / calGoal) * 100) + '%';

  const bar = document.getElementById('cal-bar');
  bar.style.width = pct + '%';
  bar.className = 'progress-bar-fill' + (over ? ' over' : '');

  renderMealList();
  updateMacros();
}

function renderMealList() {
  const list  = document.getElementById('meal-list');
  const empty = document.getElementById('meal-empty');
  list.innerHTML = '';

  if (meals.length === 0) {
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';

  // Group meals by slot while preserving original indices for edit/delete
  const groups = {};
  MEAL_SLOTS.forEach(s => { groups[s] = []; });
  meals.forEach((m, idx) => {
    const slot = MEAL_SLOTS.includes(m.slot) ? m.slot : 'Snack';
    groups[slot].push({ meal: m, idx });
  });

  MEAL_SLOTS.forEach(slot => {
    const items = groups[slot];
    if (items.length === 0) return;

    const subCal = items.reduce((s, item) => s + (item.meal.cal || 0), 0);
    const section = document.createElement('div');
    section.className = 'meal-group';

    const header = document.createElement('div');
    header.className = 'meal-group-header';
    header.innerHTML = `
      <span>${slot}</span>
      <span class="meal-group-cal">${Math.round(subCal).toLocaleString()} kcal</span>
    `;
    section.appendChild(header);

    items.forEach(({ meal: m, idx }) => {
      const el = document.createElement('div');
      el.className = 'meal-entry';
      el.innerHTML = `
        <div>
          <div class="meal-entry-name">${FitFuelStorage.escapeHtml(m.name)}</div>
          <div class="meal-entry-macros">P: ${m.protein || 0}g &nbsp; C: ${m.carbs || 0}g &nbsp; F: ${m.fat || 0}g</div>
        </div>
        <div class="meal-entry-actions">
          <span class="meal-entry-cal">${Math.round(m.cal || 0).toLocaleString()} kcal</span>
          <button class="btn-edit-meal" aria-label="Edit meal" title="Edit meal" onclick="openEditModal(${idx})">${ICON_EDIT}</button>
          <button class="btn-del-meal" aria-label="Remove meal" title="Remove" onclick="deleteMeal(${idx})">${ICON_X}</button>
        </div>`;
      section.appendChild(el);
    });

    list.appendChild(section);
  });
}

function addMeal() {
  const name    = document.getElementById('meal-name').value.trim();
  const cal     = Math.round(parseFloat(document.getElementById('meal-cal').value) || 0);
  const protein = Math.round(parseFloat(document.getElementById('meal-protein').value) || 0);
  const carbs   = Math.round(parseFloat(document.getElementById('meal-carbs').value) || 0);
  const fat     = Math.round(parseFloat(document.getElementById('meal-fat').value) || 0);
  const slot    = document.getElementById('meal-slot').value || getDefaultMealSlot();

  if (!name || cal <= 0) {
    showToast('Enter a meal name and calories (> 0).');
    return;
  }

  meals.push({ name, cal, protein, carbs, fat, slot });
  save(`meals_${activeDate}`, meals);
  addToLibrary(name, cal, protein, carbs, fat, 'custom', '');
  trackRecentFood({ name, cal, protein, carbs, fat });
  renderQuickAdd();

  ['meal-name', 'meal-cal', 'meal-protein', 'meal-carbs', 'meal-fat'].forEach(id => {
    const el = document.getElementById(id);
    el.value = '';
    delete el.dataset.manual;
  });
  renderCalories();
  showToast(`Logged "${name}" to ${slot}`);
}

function deleteMeal(i) {
  const removed = meals[i];
  if (!removed) return;
  const targetDate = activeDate;
  meals.splice(i, 1);
  save(`meals_${targetDate}`, meals);
  renderCalories();
  showToast(`Removed "${removed.name}"`, () => {
    const targetList = targetDate === activeDate ? meals : load(`meals_${targetDate}`, []);
    targetList.splice(Math.min(i, targetList.length), 0, removed);
    save(`meals_${targetDate}`, targetList);
    if (targetDate === activeDate) renderCalories();
    showToast(`Restored "${removed.name}"`);
  });
}

function copyPreviousDayMeals() {
  const prevKey   = FitFuelStorage.shiftDateKey(activeDate, -1);
  const prevLabel = FitFuelStorage.formatDateLabel(prevKey);
  const prevMeals = load(`meals_${prevKey}`, []);
  if (!prevMeals || prevMeals.length === 0) {
    showToast(`No meals logged on ${prevLabel} to copy.`);
    return;
  }
  prevMeals.forEach(m => {
    meals.push({
      name:    m.name,
      cal:     m.cal || 0,
      protein: m.protein || 0,
      carbs:   m.carbs || 0,
      fat:     m.fat || 0,
      slot:    MEAL_SLOTS.includes(m.slot) ? m.slot : 'Snack',
    });
  });
  save(`meals_${activeDate}`, meals);
  renderCalories();
  showToast(`Copied ${prevMeals.length} ${prevMeals.length === 1 ? 'meal' : 'meals'} from ${prevLabel}.`);
}

/* ── Edit Meal Modal ─────────────────────────────────────── */
function openEditModal(idx) {
  const m = meals[idx];
  if (!m) return;
  document.getElementById('edit-meal-index').value   = idx;
  document.getElementById('edit-meal-name').value    = m.name;
  document.getElementById('edit-meal-slot').value    = MEAL_SLOTS.includes(m.slot) ? m.slot : 'Snack';
  document.getElementById('edit-meal-cal').value     = m.cal || 0;
  document.getElementById('edit-meal-protein').value = m.protein || 0;
  document.getElementById('edit-meal-carbs').value   = m.carbs || 0;
  document.getElementById('edit-meal-fat').value     = m.fat || 0;
  document.getElementById('edit-meal-overlay').classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeEditModal() {
  document.getElementById('edit-meal-overlay').classList.remove('active');
  document.body.style.overflow = '';
}

function saveEditedMeal() {
  const idx  = parseInt(document.getElementById('edit-meal-index').value, 10);
  const name = document.getElementById('edit-meal-name').value.trim();
  if (isNaN(idx) || !meals[idx] || !name) return;

  meals[idx] = {
    name,
    slot:    document.getElementById('edit-meal-slot').value,
    cal:     Math.max(0, Math.round(parseFloat(document.getElementById('edit-meal-cal').value) || 0)),
    protein: Math.max(0, Math.round(parseFloat(document.getElementById('edit-meal-protein').value) || 0)),
    carbs:   Math.max(0, Math.round(parseFloat(document.getElementById('edit-meal-carbs').value) || 0)),
    fat:     Math.max(0, Math.round(parseFloat(document.getElementById('edit-meal-fat').value) || 0)),
  };
  save(`meals_${activeDate}`, meals);
  renderCalories();
  closeEditModal();
  showToast('Meal updated');
}

document.getElementById('edit-meal-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('edit-meal-overlay')) closeEditModal();
});

/* ════════════════════════════════════════════════════════════
   WATER TRACKER
════════════════════════════════════════════════════════════ */
const waterGoalInput = document.getElementById('water-goal-input');
if (waterGoalInput) {
  waterGoalInput.value = waterGoalMl;
  waterGoalInput.addEventListener('change', () => {
    const v = parseInt(waterGoalInput.value, 10);
    if (v >= 500 && v <= 10000) {
      waterGoalMl = v;
      save('water_goal', v);
      renderWater();
      showToast(`Water goal updated to ${v.toLocaleString()} ml`);
    }
  });
}

function renderWater() {
  const glasses = (waterMl / 250).toFixed(waterMl % 250 === 0 ? 0 : 1);
  const pct = Math.min((waterMl / waterGoalMl) * 100, 100);
  document.getElementById('water-val').textContent =
    `${waterMl.toLocaleString()} / ${waterGoalMl.toLocaleString()} ml (${glasses} glasses)`;
  document.getElementById('water-bar').style.width = pct + '%';
}

function addWater(deltaMl) {
  waterMl = Math.max(0, waterMl + deltaMl);
  save(`water_${activeDate}`, waterMl);
  renderWater();
}

/* ════════════════════════════════════════════════════════════
   NUTRITION BREAKDOWN (PERSISTED TARGETS + DONUT)
════════════════════════════════════════════════════════════ */
function onMacroTargetChange() {
  macroTargets = {
    protein: Math.max(1, parseInt(document.getElementById('target-p').value, 10) || 150),
    carbs:   Math.max(1, parseInt(document.getElementById('target-c').value, 10) || 250),
    fat:     Math.max(1, parseInt(document.getElementById('target-f').value, 10) || 65),
  };
  save('macro_targets', macroTargets);
  updateMacros();
}

function updateMacros() {
  const totalP   = Math.round(meals.reduce((s, m) => s + (m.protein || 0), 0));
  const totalC   = Math.round(meals.reduce((s, m) => s + (m.carbs || 0), 0));
  const totalF   = Math.round(meals.reduce((s, m) => s + (m.fat || 0), 0));
  const totalCal = Math.round(meals.reduce((s, m) => s + (m.cal || 0), 0));

  document.getElementById('legend-p').textContent = totalP + 'g';
  document.getElementById('legend-c').textContent = totalC + 'g';
  document.getElementById('legend-f').textContent = totalF + 'g';
  document.getElementById('donut-cal').textContent = totalCal.toLocaleString();

  const tP = macroTargets.protein || 150;
  const tC = macroTargets.carbs || 250;
  const tF = macroTargets.fat || 65;

  const pBar = document.getElementById('macro-p-bar');
  const cBar = document.getElementById('macro-c-bar');
  const fBar = document.getElementById('macro-f-bar');
  if (pBar) pBar.style.width = Math.min((totalP / tP) * 100, 100) + '%';
  if (cBar) cBar.style.width = Math.min((totalC / tC) * 100, 100) + '%';
  if (fBar) fBar.style.width = Math.min((totalF / tF) * 100, 100) + '%';

  document.getElementById('macro-p-val').textContent = `${totalP}g / ${tP}g`;
  document.getElementById('macro-c-val').textContent = `${totalC}g / ${tC}g`;
  document.getElementById('macro-f-val').textContent = `${totalF}g / ${tF}g`;
}

function drawDonut() {
  const canvas = document.getElementById('donut-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const totalP = meals.reduce((s, m) => s + (m.protein || 0), 0);
  const totalC = meals.reduce((s, m) => s + (m.carbs || 0), 0);
  const totalF = meals.reduce((s, m) => s + (m.fat || 0), 0);
  const total  = totalP + totalC + totalF;

  ctx.clearRect(0, 0, 180, 180);
  const cx = 90, cy = 90, r = 78, rIn = 50;

  if (total === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? '#262a2e' : '#efede8';
    ctx.fill();
  } else {
    const slices = [
      { val: totalP, color: isDark ? '#22c58b' : '#1b5e43' },
      { val: totalC, color: '#6ba88e' },
      { val: totalF, color: isDark ? '#71717a' : '#a8a29e' },
    ];
    let start = -Math.PI / 2;
    slices.forEach(s => {
      const angle = (s.val / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, start + angle);
      ctx.closePath();
      ctx.fillStyle = s.color;
      ctx.fill();
      start += angle;
    });
  }

  ctx.beginPath();
  ctx.arc(cx, cy, rIn, 0, Math.PI * 2);
  ctx.fillStyle = isDark ? '#1a1c1f' : '#ffffff';
  ctx.fill();

  updateMacros();
}

/* ════════════════════════════════════════════════════════════
   WEEKLY MEAL PLANNER (WITH 1-CLICK LOG)
════════════════════════════════════════════════════════════ */
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PLANNER_KEY = 'meal_planner';
let plannerData = load(PLANNER_KEY, {});

function buildPlanner() {
  const grid = document.getElementById('planner-grid');
  const todayDow = (new Date().getDay() + 6) % 7; // 0=Mon
  grid.innerHTML = '';

  DAYS.forEach((day, di) => {
    const card = document.createElement('div');
    card.className = 'planner-day-card';
    const hdr = document.createElement('div');
    hdr.className = 'planner-day-header' + (di === todayDow ? ' today' : '');
    hdr.textContent = day;
    card.appendChild(hdr);

    MEAL_SLOTS.forEach(slot => {
      const key  = `${day}_${slot}`;
      const wrap = document.createElement('div');
      wrap.className = 'planner-slot';

      const topRow = document.createElement('div');
      topRow.className = 'planner-slot-top';
      const lbl = document.createElement('div');
      lbl.className = 'planner-slot-label';
      lbl.textContent = slot;

      const logBtn = document.createElement('button');
      logBtn.type = 'button';
      logBtn.className = 'planner-log-btn';
      logBtn.title = `Log this ${slot} to ${FitFuelStorage.formatDateLabel(activeDate)}`;
      logBtn.textContent = '+ Log';
      logBtn.style.display = plannerData[key] ? '' : 'none';
      logBtn.addEventListener('click', () => logPlannedMeal(plannerData[key], slot));

      topRow.appendChild(lbl);
      topRow.appendChild(logBtn);

      const inp = document.createElement('input');
      inp.type = 'text';
      inp.placeholder = '—';
      inp.value = plannerData[key] || '';
      inp.addEventListener('input', () => {
        plannerData[key] = inp.value;
        save(PLANNER_KEY, plannerData);
        logBtn.style.display = inp.value.trim() ? '' : 'none';
      });

      wrap.appendChild(topRow);
      wrap.appendChild(inp);
      card.appendChild(wrap);
    });
    grid.appendChild(card);
  });
}

function logPlannedMeal(text, slot) {
  const clean = (text || '').trim();
  if (!clean) return;

  // Check if text includes kcal (e.g. "Oatmeal & Berries (350 kcal)") or matches library
  const calMatch = clean.match(/(\d+)\s*k?cal/i);
  const nameOnly = clean.replace(/\(?\d+\s*k?cal\)?/i, '').trim();
  const libMatch = foodLibrary.find(f =>
    f.name.toLowerCase().includes(nameOnly.toLowerCase()) ||
    nameOnly.toLowerCase().includes(f.name.toLowerCase().split('(')[0].trim())
  );

  if (calMatch) {
    const cal = parseInt(calMatch[1], 10);
    // Estimate balanced macros if not in library
    const protein = libMatch ? libMatch.protein : Math.round((cal * 0.28) / 4);
    const carbs   = libMatch ? libMatch.carbs   : Math.round((cal * 0.44) / 4);
    const fat     = libMatch ? libMatch.fat     : Math.round((cal * 0.28) / 9);
    meals.push({ name: nameOnly || clean, cal, protein, carbs, fat, slot });
    save(`meals_${activeDate}`, meals);
    renderCalories();
    showToast(`Logged "${nameOnly || clean}" (${cal} kcal) to ${slot}`);
  } else if (libMatch) {
    meals.push({ name: libMatch.name, cal: libMatch.cal, protein: libMatch.protein, carbs: libMatch.carbs, fat: libMatch.fat, slot });
    save(`meals_${activeDate}`, meals);
    renderCalories();
    showToast(`Logged "${libMatch.name}" (${libMatch.cal} kcal) to ${slot}`);
  } else {
    // Switch to Calorie Counter and prefill manual form so user can add calories
    switchPanel('panel-calories');
    document.getElementById('meal-name').value = clean;
    document.getElementById('meal-slot').value = slot;
    document.getElementById('meal-cal').focus();
    showToast(`Prefilled "${clean}" — enter calories to log!`);
  }
}

function clearMealPlan() {
  if (!confirm('Clear all meals from your weekly planner?')) return;
  plannerData = {};
  save(PLANNER_KEY, plannerData);
  buildPlanner();
  showToast('Meal planner cleared');
}

/* ════════════════════════════════════════════════════════════
   PROGRESS TRACKER & BACKUP / RESTORE
════════════════════════════════════════════════════════════ */
let weightLog = load('weight_log', []);

function logWeight() {
  const kg = parseFloat(document.getElementById('weight-input').value);
  if (!kg || kg < 20 || kg > 300) {
    showToast('Enter a valid weight (20–300 kg).');
    return;
  }
  const today = FitFuelStorage.getLocalDateKey();
  const existing = weightLog.find(e => e.date === today);
  if (existing) existing.kg = kg;
  else weightLog.push({ date: today, kg });
  weightLog.sort((a, b) => a.date.localeCompare(b.date));
  save('weight_log', weightLog);
  document.getElementById('weight-input').value = '';
  drawCharts();
  showToast(`Saved weight: ${kg} kg`);
}

function calcStreak() {
  let streak = 0;
  let key = FitFuelStorage.getLocalDateKey();
  // Allow streak to still count if user logged yesterday but hasn't logged today yet
  if (load(`meals_${key}`, []).length === 0) {
    key = FitFuelStorage.shiftDateKey(key, -1);
  }
  while (true) {
    const m = load(`meals_${key}`, []);
    if (!m || m.length === 0) break;
    streak++;
    key = FitFuelStorage.shiftDateKey(key, -1);
  }
  return streak;
}

function getLast7DayCalories() {
  const result = [];
  const today = FitFuelStorage.getLocalDateKey();
  for (let i = 6; i >= 0; i--) {
    const key = FitFuelStorage.shiftDateKey(today, -i);
    const ms  = load(`meals_${key}`, []);
    const dt  = FitFuelStorage.parseDateKey(key);
    result.push({
      date: dt.toLocaleDateString('en-US', { weekday: 'short' }),
      cal:  ms.reduce((s, m) => s + (m.cal || 0), 0),
    });
  }
  return result;
}

function renderProgress() {
  const lastW = weightLog.length ? weightLog[weightLog.length - 1].kg : null;
  document.getElementById('prog-current-weight').textContent = lastW ? lastW + ' kg' : '—';
  const streak = calcStreak();
  document.getElementById('prog-streak').textContent = `${streak} ${streak === 1 ? 'day' : 'days'}`;
  const last7 = getLast7DayCalories();
  const loggedDays = last7.filter(d => d.cal > 0);
  const avg = loggedDays.length
    ? loggedDays.reduce((s, d) => s + d.cal, 0) / loggedDays.length
    : 0;
  document.getElementById('prog-avg-cal').textContent = avg > 0 ? Math.round(avg).toLocaleString() + ' kcal' : '—';
}

function drawCharts() {
  renderProgress();
  const last7Cal = getLast7DayCalories();

  const wCanvas = document.getElementById('weight-chart');
  const wCtx    = wCanvas.getContext('2d');
  const recent  = weightLog.slice(-14);
  drawBarChart(
    wCtx, wCanvas,
    recent.map(e => FitFuelStorage.parseDateKey(e.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })),
    recent.map(e => e.kg),
    '#6ba88e', 'kg', 'No weight entries yet'
  );

  const cCanvas = document.getElementById('calorie-chart');
  const cCtx    = cCanvas.getContext('2d');
  drawBarChart(
    cCtx, cCanvas,
    last7Cal.map(d => d.date),
    last7Cal.map(d => d.cal),
    '#1b5e43', 'kcal', 'Log meals to see your 7-day trend'
  );
}

function drawBarChart(ctx, canvas, labels, data, color, unit, emptyMsg) {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const W = Math.max((canvas.parentElement.clientWidth || 320) - 32, 260);
  const H = 200;
  canvas.width = W;
  canvas.height = H;
  ctx.clearRect(0, 0, W, H);

  if (!labels.length || data.every(v => v === 0)) {
    ctx.fillStyle = isDark ? 'rgba(161,161,170,0.75)' : 'rgba(124,114,135,0.65)';
    ctx.font = '13px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(emptyMsg, W / 2, H / 2);
    return;
  }

  const pad = { top: 20, right: 20, bottom: 40, left: 54 };
  const cw  = W - pad.left - pad.right;
  const ch  = H - pad.top - pad.bottom;
  const max = Math.max(...data, 1);
  const barW = Math.min(Math.max((cw / labels.length) - 10, 10), 48);

  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(124,114,135,0.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + ch - (ch * i / 4);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    ctx.fillStyle = isDark ? 'rgba(161,161,170,0.85)' : 'rgba(71,65,79,0.55)';
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(max * i / 4) + (i === 4 ? ' ' + unit : ''), pad.left - 6, y + 4);
  }

  data.forEach((val, i) => {
    const x  = pad.left + i * (cw / labels.length) + (cw / labels.length - barW) / 2;
    const bh = val > 0 ? (val / max) * ch : 0;
    const y  = pad.top + ch - bh;

    const grad = ctx.createLinearGradient(x, y, x, y + bh);
    grad.addColorStop(0, color);
    grad.addColorStop(1, color + '88');
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, barW, bh, 4);
    else ctx.rect(x, y, barW, bh);
    ctx.fill();

    ctx.fillStyle = isDark ? 'rgba(161,161,170,0.85)' : 'rgba(71,65,79,0.65)';
    ctx.font = '10px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labels[i], x + barW / 2, H - pad.bottom + 15);
  });
}

function exportBackup() {
  const payload = FitFuelStorage.exportUserData(EMAIL_KEY);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `fitfuel-backup-${FitFuelStorage.getLocalDateKey()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  const st = document.getElementById('backup-status');
  st.textContent = 'Backup downloaded (JSON).';
  st.className = 'voice-status success';
}

function exportMealsCsv() {
  const prefix = `fitfuel_${EMAIL_KEY}_meals_`;
  const rows   = [['Date', 'Meal Slot', 'Food Name', 'Calories (kcal)', 'Protein (g)', 'Carbs (g)', 'Fat (g)']];
  const dateKeys = [];

  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(prefix)) dateKeys.push(k.slice(prefix.length));
  }
  dateKeys.sort();

  const csvCell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  dateKeys.forEach(date => {
    const dayMeals = load(`meals_${date}`, []);
    dayMeals.forEach(m => {
      rows.push([date, m.slot || 'Meal', m.name, m.cal || 0, m.protein || 0, m.carbs || 0, m.fat || 0]);
    });
  });

  if (rows.length === 1) {
    showToast('No logged meals to export yet.');
    return;
  }

  const csv  = rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `fitfuel-meals-${FitFuelStorage.getLocalDateKey()}.csv`;
  a.click();
  URL.revokeObjectURL(url);

  const st = document.getElementById('backup-status');
  st.textContent = `Exported ${rows.length - 1} meal entries to CSV.`;
  st.className = 'voice-status success';
}

function importBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const res = FitFuelStorage.importUserData(reader.result, EMAIL_KEY);
    const st  = document.getElementById('backup-status');
    if (res.ok) {
      st.textContent = `✓ Restored ${res.count} data entries! Reloading...`;
      st.className = 'voice-status success';
      setTimeout(() => location.reload(), 900);
    } else {
      st.textContent = '✕ ' + res.msg;
      st.className = 'voice-status error';
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

/* ════════════════════════════════════════════════════════════
   QUICK ADD — SEARCHABLE FOOD LIBRARY & SERVING MODAL
════════════════════════════════════════════════════════════ */
const DEFAULT_FOODS = [
  { emoji: '🥚', name: 'Boiled Egg', cal: 78, protein: 6, carbs: 1, fat: 5, cat: 'breakfast', servingGrams: 50 },
  { emoji: '🍳', name: 'Scrambled Eggs (2)', cal: 180, protein: 12, carbs: 2, fat: 14, cat: 'breakfast', servingGrams: 100 },
  { emoji: '🥞', name: 'Pancakes (2)', cal: 220, protein: 6, carbs: 38, fat: 6, cat: 'breakfast', servingGrams: 90 },
  { emoji: '🍞', name: 'White Toast (1 slice)', cal: 80, protein: 3, carbs: 16, fat: 1, cat: 'breakfast', servingGrams: 30 },
  { emoji: '🥣', name: 'Oatmeal (1 cup)', cal: 150, protein: 5, carbs: 27, fat: 3, cat: 'breakfast', servingGrams: 240 },
  { emoji: '🥛', name: 'Whole Milk (1 cup)', cal: 149, protein: 8, carbs: 12, fat: 8, cat: 'breakfast', servingGrams: 244 },
  { emoji: '🫐', name: 'Blueberries (½ cup)', cal: 42, protein: 1, carbs: 11, fat: 0, cat: 'breakfast', servingGrams: 74 },
  { emoji: '🍌', name: 'Banana (medium)', cal: 105, protein: 1, carbs: 27, fat: 0, cat: 'breakfast', servingGrams: 118 },
  { emoji: '🍗', name: 'Chicken Breast (100g)', cal: 165, protein: 31, carbs: 0, fat: 4, cat: 'protein', servingGrams: 100 },
  { emoji: '🥩', name: 'Ground Beef (100g)', cal: 215, protein: 26, carbs: 0, fat: 12, cat: 'protein', servingGrams: 100 },
  { emoji: '🐟', name: 'Salmon (100g)', cal: 208, protein: 20, carbs: 0, fat: 13, cat: 'protein', servingGrams: 100 },
  { emoji: '🦐', name: 'Shrimp (100g)', cal: 99, protein: 24, carbs: 0, fat: 1, cat: 'protein', servingGrams: 100 },
  { emoji: '🥚', name: 'Egg White (3 large)', cal: 51, protein: 11, carbs: 1, fat: 0, cat: 'protein', servingGrams: 99 },
  { emoji: '🫘', name: 'Black Beans (½ cup)', cal: 114, protein: 8, carbs: 20, fat: 0, cat: 'protein', servingGrams: 86 },
  { emoji: '🧀', name: 'Cheddar Cheese (30g)', cal: 120, protein: 7, carbs: 0, fat: 10, cat: 'protein', servingGrams: 30 },
  { emoji: '🥜', name: 'Peanut Butter (2 tbsp)', cal: 190, protein: 8, carbs: 6, fat: 16, cat: 'protein', servingGrams: 32 },
  { emoji: '🍚', name: 'White Rice (1 cup)', cal: 206, protein: 4, carbs: 45, fat: 0, cat: 'carbs', servingGrams: 186 },
  { emoji: '🍝', name: 'Cooked Pasta (1 cup)', cal: 220, protein: 8, carbs: 43, fat: 1, cat: 'carbs', servingGrams: 140 },
  { emoji: '🥔', name: 'Baked Potato (medium)', cal: 161, protein: 4, carbs: 37, fat: 0, cat: 'carbs', servingGrams: 173 },
  { emoji: '🍠', name: 'Sweet Potato (medium)', cal: 130, protein: 2, carbs: 30, fat: 0, cat: 'carbs', servingGrams: 130 },
  { emoji: '🌽', name: 'Corn (½ cup)', cal: 66, protein: 2, carbs: 15, fat: 1, cat: 'carbs', servingGrams: 82 },
  { emoji: '🫓', name: 'Whole-wheat Bread (1)', cal: 81, protein: 4, carbs: 15, fat: 1, cat: 'carbs', servingGrams: 28 },
  { emoji: '🥐', name: 'Croissant (1)', cal: 231, protein: 5, carbs: 26, fat: 12, cat: 'carbs', servingGrams: 57 },
  { emoji: '🥣', name: 'Quinoa (½ cup)', cal: 111, protein: 4, carbs: 20, fat: 2, cat: 'carbs', servingGrams: 93 },
  { emoji: '🍎', name: 'Apple (medium)', cal: 95, protein: 0, carbs: 25, fat: 0, cat: 'snacks', servingGrams: 182 },
  { emoji: '🍊', name: 'Orange (medium)', cal: 62, protein: 1, carbs: 15, fat: 0, cat: 'snacks', servingGrams: 131 },
  { emoji: '🥑', name: 'Avocado (½)', cal: 120, protein: 1, carbs: 6, fat: 11, cat: 'snacks', servingGrams: 100 },
  { emoji: '🥕', name: 'Carrots (100g)', cal: 41, protein: 1, carbs: 10, fat: 0, cat: 'snacks', servingGrams: 100 },
  { emoji: '🍫', name: 'Dark Chocolate (30g)', cal: 170, protein: 2, carbs: 13, fat: 12, cat: 'snacks', servingGrams: 30 },
  { emoji: '🧆', name: 'Hummus (2 tbsp)', cal: 70, protein: 2, carbs: 6, fat: 4, cat: 'snacks', servingGrams: 30 },
  { emoji: '🍿', name: 'Popcorn (3 cups)', cal: 93, protein: 3, carbs: 19, fat: 1, cat: 'snacks', servingGrams: 24 },
  { emoji: '🌰', name: 'Mixed Nuts (30g)', cal: 172, protein: 5, carbs: 6, fat: 15, cat: 'snacks', servingGrams: 30 },
  { emoji: '☕', name: 'Black Coffee', cal: 2, protein: 0, carbs: 0, fat: 0, cat: 'drinks', servingGrams: 240 },
  { emoji: '🧃', name: 'Orange Juice (200ml)', cal: 88, protein: 1, carbs: 21, fat: 0, cat: 'drinks', servingGrams: 200 },
  { emoji: '🧋', name: 'Whole Milk Latte', cal: 190, protein: 10, carbs: 19, fat: 7, cat: 'drinks', servingGrams: 240 },
  { emoji: '🥤', name: 'Cola (355ml can)', cal: 140, protein: 0, carbs: 39, fat: 0, cat: 'drinks', servingGrams: 355 },
  { emoji: '🍵', name: 'Green Tea (unsugared)', cal: 2, protein: 0, carbs: 0, fat: 0, cat: 'drinks', servingGrams: 240 },
  { emoji: '🥛', name: 'Skim Milk (200ml)', cal: 70, protein: 7, carbs: 10, fat: 0, cat: 'drinks', servingGrams: 200 },
  { emoji: '💧', name: 'Protein Shake (1 scoop)', cal: 120, protein: 25, carbs: 4, fat: 2, cat: 'drinks', servingGrams: 30 },
  { emoji: '🧉', name: 'Sports Drink (500ml)', cal: 130, protein: 0, carbs: 34, fat: 0, cat: 'drinks', servingGrams: 500 },
];

const FOOD_LIB_KEY = 'food_library';
let foodLibrary = load(FOOD_LIB_KEY, null);
if (foodLibrary === null) {
  foodLibrary = DEFAULT_FOODS.map((f, i) => ({ ...f, id: 'default_' + i }));
  save(FOOD_LIB_KEY, foodLibrary);
}

function saveLibrary() { save(FOOD_LIB_KEY, foodLibrary); }

function addToLibrary(name, cal, protein, carbs, fat, cat = 'custom', emoji = '', servingGrams = undefined) {
  const key = name.trim().toLowerCase();
  if (foodLibrary.find(f => f.name.trim().toLowerCase() === key)) return;
  const entry = { id: 'u_' + Date.now() + '_' + Math.floor(Math.random() * 1000), emoji, name: name.trim(), cal, protein, carbs, fat, cat };
  if (servingGrams) entry.servingGrams = servingGrams;
  foodLibrary.push(entry);
  saveLibrary();
}

function removeFromLibrary(id) {
  foodLibrary = foodLibrary.filter(f => f.id !== id);
  saveLibrary();
  renderQuickAdd();
}

let currentCat = 'all';
let searchQuery = '';
let onlineResults = null; // null when showing local library, array when showing Open Food Facts results
let recentFoods = load('recent_foods', []);

function trackRecentFood(food) {
  if (!food || !food.name) return;
  const key = food.name.trim().toLowerCase();
  recentFoods = recentFoods.filter(f => f.name.trim().toLowerCase() !== key);
  recentFoods.unshift({
    id: 'recent_' + Date.now(),
    name: food.name.trim(),
    cal: Math.round(food.cal || 0),
    protein: Math.round(food.protein || 0),
    carbs: Math.round(food.carbs || 0),
    fat: Math.round(food.fat || 0),
    servingGrams: food.servingGrams || undefined,
    cat: food.cat || 'custom',
  });
  if (recentFoods.length > 12) recentFoods = recentFoods.slice(0, 12);
  save('recent_foods', recentFoods);
}

function renderQuickAdd() {
  const grid = document.getElementById('quick-add-grid');
  const q = searchQuery.trim().toLowerCase();

  let listToRender;
  if (Array.isArray(onlineResults)) {
    listToRender = onlineResults;
  } else if (currentCat === 'recent') {
    listToRender = recentFoods.filter(f => !q || f.name.toLowerCase().includes(q));
  } else {
    listToRender = foodLibrary.filter(f => {
      const matchCat = currentCat === 'all' || f.cat === currentCat;
      const matchQ   = !q || f.name.toLowerCase().includes(q) || (f.cat && f.cat.includes(q));
      return matchCat && matchQ;
    });
  }

  grid.innerHTML = '';
  if (listToRender.length === 0) {
    grid.innerHTML = currentCat === 'recent'
      ? '<p style="color:var(--text-muted);font-size:0.85rem;padding:0.75rem 0;">No recent foods yet. Meals you log will appear here for one-tap reuse.</p>'
      : '<p style="color:var(--text-muted);font-size:0.85rem;padding:0.75rem 0;">No local matches. Click <strong>Search Online</strong> to look up packaged foods via Open Food Facts.</p>';
    return;
  }

  listToRender.forEach(food => {
    const chip = document.createElement('div');
    chip.className = 'qa-chip';
    const isUserFood = food.id && food.id.startsWith('u_');
    const brandHtml  = food.brand ? `<span class="qa-brand">${FitFuelStorage.escapeHtml(food.brand)}</span>` : '';
    chip.innerHTML = `
      ${isUserFood ? `<button class="qa-del" aria-label="Remove from library" title="Remove from library" onclick="removeFromLibrary('${food.id}')">&#x2715;</button>` : ''}
      <span class="qa-name">${FitFuelStorage.escapeHtml(food.name)}</span>
      ${brandHtml}
      <span class="qa-cal">${food.cal} kcal · P ${food.protein}g${food.isOnline ? ' (100g)' : ''}</span>`;
    chip.addEventListener('click', e => {
      if (e.target.closest('.qa-del')) return;
      openServingModal(food);
    });
    grid.appendChild(chip);
  });
}

async function searchOpenFoodFacts() {
  const query    = document.getElementById('qa-search').value.trim();
  const statusEl = document.getElementById('off-status');
  const btn      = document.getElementById('btn-off-search');

  if (!query) {
    onlineResults = null;
    statusEl.textContent = 'Type a food name or barcode to search Open Food Facts.';
    statusEl.className = 'voice-status';
    renderQuickAdd();
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Searching...';
  statusEl.textContent = `Searching Open Food Facts for "${query}"...`;
  statusEl.className = 'voice-status listening';

  // Render inline shimmer skeleton chips while fetching
  const grid = document.getElementById('quick-add-grid');
  grid.innerHTML = Array.from({ length: 6 }, () =>
    '<div class="skeleton-chip" aria-hidden="true"><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>'
  ).join('');

  try {
    const isBarcode = /^\d{8,14}$/.test(query);
    let products = [];

    if (isBarcode) {
      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(query)}.json`);
      if (!res.ok) throw new Error(`Lookup failed (${res.status})`);
      const data = await res.json();
      if (data && data.status === 1 && data.product) products = [data.product];
    } else {
      const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=12&fields=product_name,brands,nutriments`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Search failed (${res.status})`);
      const data = await res.json();
      products = Array.isArray(data.products) ? data.products : [];
    }

    const mapped = products
      .filter(p => p && p.product_name && p.nutriments && (p.nutriments['energy-kcal_100g'] != null || p.nutriments['energy-kcal'] != null))
      .map((p, idx) => {
        const n = p.nutriments;
        const cal     = Math.round(Number(n['energy-kcal_100g'] ?? n['energy-kcal']) || 0);
        const protein = Math.round(Number(n.proteins_100g ?? n.proteins) || 0);
        const carbs   = Math.round(Number(n.carbohydrates_100g ?? n.carbohydrates) || 0);
        const fat     = Math.round(Number(n.fat_100g ?? n.fat) || 0);
        return {
          id: 'off_' + idx,
          name: String(p.product_name).trim(),
          brand: p.brands ? String(p.brands).split(',')[0].trim() : '',
          cal,
          protein,
          carbs,
          fat,
          cat: 'custom',
          servingGrams: 100,
          isOnline: true,
        };
      })
      .filter(item => item.cal > 0);

    onlineResults = mapped;
    renderQuickAdd();

    if (mapped.length > 0) {
      statusEl.textContent = `Showing ${mapped.length} Open Food Facts ${mapped.length === 1 ? 'result' : 'results'} (values per 100g). Click any item to log.`;
      statusEl.className = 'voice-status success';
    } else {
      statusEl.textContent = `No nutrition results found for "${query}". Try a broader term.`;
      statusEl.className = 'voice-status error';
    }
  } catch (err) {
    statusEl.textContent = 'Online search unavailable: ' + err.message;
    statusEl.className = 'voice-status error';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Search Online';
  }
}

document.getElementById('qa-search').addEventListener('input', e => {
  searchQuery = e.target.value;
  onlineResults = null;
  const st = document.getElementById('off-status');
  if (st) { st.textContent = ''; st.className = 'voice-status'; }
  renderQuickAdd();
});

document.getElementById('qa-search').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    searchOpenFoodFacts();
  }
});

document.getElementById('quick-filters').addEventListener('click', e => {
  const btn = e.target.closest('.qa-filter');
  if (!btn) return;
  document.querySelectorAll('.qa-filter').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentCat = btn.dataset.cat;
  onlineResults = null;
  const st = document.getElementById('off-status');
  if (st) { st.textContent = ''; st.className = 'voice-status'; }
  renderQuickAdd();
});

/* ── Serving sizing modal ────────────────────────────────── */
let currentServingFood = null;
let currentUnit = 'servings';

function openServingModal(food) {
  currentServingFood = food;
  currentUnit = 'servings';

  document.getElementById('sm-name').textContent  = food.name;
  document.getElementById('sm-base').textContent  = `1 serving = ${food.cal} kcal`;
  document.getElementById('sm-amount').value = '1';
  document.getElementById('sm-slot').value = food.cat === 'breakfast' ? 'Breakfast' : getDefaultMealSlot();

  const hasGrams = !!food.servingGrams;
  const isLiquid = food.cat === 'drinks';
  document.querySelector('.sm-unit[data-unit="g"]').style.display  = hasGrams && !isLiquid ? '' : 'none';
  document.querySelector('.sm-unit[data-unit="kg"]').style.display = hasGrams && !isLiquid ? '' : 'none';
  document.querySelector('.sm-unit[data-unit="oz"]').style.display = hasGrams ? '' : 'none';
  document.getElementById('sm-ml-btn').style.display               = isLiquid ? '' : 'none';

  document.querySelectorAll('.sm-unit').forEach(b => b.classList.remove('active'));
  document.querySelector('.sm-unit[data-unit="servings"]').classList.add('active');
  document.getElementById('sm-amount-label').textContent = 'Number of servings';

  previewServing();
  document.getElementById('serving-overlay').classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeServingModal() {
  document.getElementById('serving-overlay').classList.remove('active');
  document.body.style.overflow = '';
  currentServingFood = null;
}

document.getElementById('serving-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('serving-overlay')) closeServingModal();
});

document.getElementById('sm-units').addEventListener('click', e => {
  const btn = e.target.closest('.sm-unit');
  if (!btn || !currentServingFood) return;
  document.querySelectorAll('.sm-unit').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentUnit = btn.dataset.unit;
  const food = currentServingFood;
  const inp  = document.getElementById('sm-amount');

  if (currentUnit === 'servings') {
    document.getElementById('sm-amount-label').textContent = 'Number of servings';
    inp.step = '0.1'; inp.value = '1';
  } else if (currentUnit === 'g') {
    document.getElementById('sm-amount-label').textContent = 'Amount in grams (g)';
    inp.step = '1'; inp.value = food.servingGrams || 100;
  } else if (currentUnit === 'kg') {
    document.getElementById('sm-amount-label').textContent = 'Amount in kilograms (kg)';
    inp.step = '0.01'; inp.value = food.servingGrams ? (food.servingGrams / 1000).toFixed(2) : '0.10';
  } else if (currentUnit === 'oz') {
    document.getElementById('sm-amount-label').textContent = 'Amount in ounces (oz)';
    inp.step = '0.1'; inp.value = food.servingGrams ? (food.servingGrams / 28.35).toFixed(1) : '3.5';
  } else if (currentUnit === 'ml') {
    document.getElementById('sm-amount-label').textContent = 'Amount in millilitres (ml)';
    inp.step = '1'; inp.value = food.servingGrams || 240;
  }
  previewServing();
});

function getServingScale() {
  const food   = currentServingFood;
  const amount = parseFloat(document.getElementById('sm-amount').value) || 0;
  const base   = food.servingGrams || 100;

  if (currentUnit === 'servings') return amount;
  if (currentUnit === 'g')        return amount / base;
  if (currentUnit === 'kg')       return (amount * 1000) / base;
  if (currentUnit === 'oz')       return (amount * 28.35) / base;
  if (currentUnit === 'ml')       return amount / base;
  return 1;
}

function previewServing() {
  const food = currentServingFood;
  if (!food) return;
  const s = getServingScale();
  document.getElementById('sm-preview-cal').textContent = Math.round(food.cal * s).toLocaleString() + ' kcal';
  document.getElementById('sm-preview-macros').textContent =
    `P: ${Math.round(food.protein * s)}g \u00a0 C: ${Math.round(food.carbs * s)}g \u00a0 F: ${Math.round(food.fat * s)}g`;
}

function logServing() {
  const food = currentServingFood;
  if (!food) return;
  const s    = getServingScale();
  const slot = document.getElementById('sm-slot').value || getDefaultMealSlot();
  const loggedCal     = Math.round(food.cal * s);
  const loggedProtein = Math.round(food.protein * s);
  const loggedCarbs   = Math.round(food.carbs * s);
  const loggedFat     = Math.round(food.fat * s);

  meals.push({
    name:    food.name,
    cal:     loggedCal,
    protein: loggedProtein,
    carbs:   loggedCarbs,
    fat:     loggedFat,
    slot,
  });
  save(`meals_${activeDate}`, meals);
  trackRecentFood(food);
  if (food.isOnline) {
    addToLibrary(food.name, food.cal, food.protein, food.carbs, food.fat, 'custom', '', food.servingGrams || 100);
  }
  renderQuickAdd();
  renderCalories();
  closeServingModal();
  showToast(`Logged "${food.name}" to ${slot}`);
}

/* ════════════════════════════════════════════════════════════
   VOICE MEAL LOGGING (Web Speech API — cleaned regex)
════════════════════════════════════════════════════════════ */
let voicing = false;
let recognition = null;

function initSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return false;
  recognition = new SpeechRecognition();
  recognition.lang = 'en-US';
  recognition.interimResults = false;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = function (event) {
    const transcript = event.results[0][0].transcript.toLowerCase().trim();
    const st = document.getElementById('voice-status');
    st.textContent = '✓ Heard: "' + transcript + '"';
    st.className = 'voice-status success';

    const calMatch     = transcript.match(/(\d+)\s*(?:kcal|calories|cal)\b/i);
    const proteinMatch = transcript.match(/(\d+)\s*(?:g|grams)?\s*(?:protein|p)\b/i);
    const carbsMatch   = transcript.match(/(\d+)\s*(?:g|grams)?\s*(?:carbs|carbohydrates|carb|c)\b/i);
    const fatMatch     = transcript.match(/(\d+)\s*(?:g|grams)?\s*(?:fat|f)\b/i);

    let nameRaw = transcript
      .replace(/\d+\s*(?:g|grams)?\s*(?:kcal|calories|cal|protein|carbs|carbohydrates|carb|fat|p|c|f)\b/gi, '')
      .replace(/\b(and|with|has|have|is|of)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    const foodName = nameRaw.replace(/\b\w/g, c => c.toUpperCase());

    if (foodName)     document.getElementById('meal-name').value    = foodName;
    if (calMatch)     document.getElementById('meal-cal').value     = parseInt(calMatch[1], 10);
    if (proteinMatch) document.getElementById('meal-protein').value = parseInt(proteinMatch[1], 10);
    if (carbsMatch)   document.getElementById('meal-carbs').value   = parseInt(carbsMatch[1], 10);
    if (fatMatch)     document.getElementById('meal-fat').value     = parseInt(fatMatch[1], 10);

    setTimeout(() => { st.textContent = ''; st.className = 'voice-status'; }, 3500);
    voicing = false;
    document.getElementById('mic-btn').classList.remove('listening');
  };

  recognition.onerror = function (event) {
    const st = document.getElementById('voice-status');
    st.textContent = 'Voice input error: ' + event.error;
    st.className = 'voice-status error';
    voicing = false;
    document.getElementById('mic-btn').classList.remove('listening');
  };

  recognition.onend = function () {
    voicing = false;
    document.getElementById('mic-btn').classList.remove('listening');
  };

  return true;
}

function toggleVoiceInput() {
  if (!recognition && !initSpeechRecognition()) {
    const st = document.getElementById('voice-status');
    st.textContent = 'Speech recognition not supported in this browser. Try Chrome or Edge.';
    st.className = 'voice-status error';
    return;
  }
  if (voicing) {
    recognition.stop();
    voicing = false;
    document.getElementById('mic-btn').classList.remove('listening');
    document.getElementById('voice-status').textContent = '';
    document.getElementById('voice-status').className = 'voice-status';
    return;
  }
  voicing = true;
  document.getElementById('mic-btn').classList.add('listening');
  document.getElementById('voice-status').textContent =
    'Listening... Say e.g. "Chicken breast 300 calories 30 protein 10 carbs 5 fat"';
  document.getElementById('voice-status').className = 'voice-status listening';
  recognition.start();
}

/* ── Initialise Dashboard ────────────────────────────────── */
syncDateUI();
renderCalories();
renderWater();
renderQuickAdd();
buildPlanner();
initSpeechRecognition();

// Support ?q=... search handoff from landing page navbar
const initialQuery = new URLSearchParams(location.search).get('q');
if (initialQuery) {
  document.getElementById('qa-search').value = initialQuery;
  searchQuery = initialQuery;
  renderQuickAdd();
}

// Notify if Calculator targets were just applied
if (new URLSearchParams(location.search).get('applied') === '1') {
  showToast('Calculator targets applied to your dashboard.');
}

/* ── QoL: Auto-calc calories from macros, shortcuts, saved tab ── */
const mealCalInp = document.getElementById('meal-cal');
if (mealCalInp) {
  mealCalInp.addEventListener('input', () => {
    if (mealCalInp.value.trim() !== '') mealCalInp.dataset.manual = '1';
    else delete mealCalInp.dataset.manual;
  });
}
['meal-protein', 'meal-carbs', 'meal-fat'].forEach(id => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('input', () => {
    if (!mealCalInp || mealCalInp.dataset.manual === '1') return;
    const p = parseFloat(document.getElementById('meal-protein').value) || 0;
    const c = parseFloat(document.getElementById('meal-carbs').value) || 0;
    const f = parseFloat(document.getElementById('meal-fat').value) || 0;
    const est = Math.round(p * 4 + c * 4 + f * 9);
    mealCalInp.value = est > 0 ? est : '';
  });
});

// Restore last active dashboard tab on reload
try {
  const lastTab = sessionStorage.getItem('fitfuel_active_panel');
  if (lastTab && document.getElementById(lastTab) && !initialQuery) {
    switchPanel(lastTab);
  }
} catch {}

['meal-name', 'meal-cal', 'meal-protein', 'meal-carbs', 'meal-fat'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addMeal(); } });
});

const weightInp = document.getElementById('weight-input');
if (weightInp) {
  weightInp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); logWeight(); } });
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeServingModal();
    closeEditModal();
    closeBarcodeScanner();
    closeRecipeModal();
  } else if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
    const qa = document.getElementById('qa-search');
    if (qa && document.getElementById('panel-calories').classList.contains('active')) {
      e.preventDefault();
      qa.focus();
    }
  }
});

window.addEventListener('fitfuel:themechange', () => {
  if (document.getElementById('panel-macros').classList.contains('active')) drawDonut();
  if (document.getElementById('panel-progress').classList.contains('active')) drawCharts();
});

// Reload dashboard state automatically after Supabase cloud pull completes
window.addEventListener('fitfuel:cloudsynced', () => {
  calGoal      = load('cal_goal', 2000);
  waterGoalMl  = load('water_goal', 2000);
  macroTargets = load('macro_targets', { protein: 150, carbs: 250, fat: 65 });
  meals        = load(`meals_${activeDate}`, []);
  waterMl      = load(`water_${activeDate}`, 0);
  weightLog    = load('weight_log', []);
  plannerData  = load(PLANNER_KEY, {});
  recentFoods  = load('recent_foods', []);
  const lib    = load(FOOD_LIB_KEY, null);
  if (Array.isArray(lib)) foodLibrary = lib;

  goalInput.value = calGoal;
  if (waterGoalInput) waterGoalInput.value = waterGoalMl;
  document.getElementById('target-p').value = macroTargets.protein;
  document.getElementById('target-c').value = macroTargets.carbs;
  document.getElementById('target-f').value = macroTargets.fat;

  renderCalories();
  renderWater();
  renderQuickAdd();
  buildPlanner();
  if (document.getElementById('panel-macros').classList.contains('active')) drawDonut();
  if (document.getElementById('panel-progress').classList.contains('active')) drawCharts();
  if (document.getElementById('panel-calendar').classList.contains('active')) renderCalendar();
});

/* ════════════════════════════════════════════════════════════
   CAMERA BARCODE & QR SCANNER (Cross-browser html5-qrcode)
════════════════════════════════════════════════════════════ */
let html5QrScanner = null;
let html5QrScriptPromise = null;

function loadHtml5QrCodeLib() {
  if (typeof window.Html5Qrcode !== 'undefined') return Promise.resolve();
  if (html5QrScriptPromise) return html5QrScriptPromise;
  html5QrScriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Failed to load scanner library'));
    document.head.appendChild(s);
  });
  return html5QrScriptPromise;
}

async function openBarcodeScanner() {
  const overlay  = document.getElementById('barcode-overlay');
  const statusEl = document.getElementById('barcode-status');
  const manualEl = document.getElementById('barcode-manual-input');

  if (manualEl) manualEl.value = '';
  overlay.classList.add('active');
  document.body.style.overflow = 'hidden';

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    statusEl.textContent = 'Camera unavailable in this browser. Type the barcode digits below instead.';
    statusEl.className = 'voice-status error';
    return;
  }

  statusEl.textContent = 'Starting camera scanner...';
  statusEl.className = 'voice-status listening';

  try {
    await loadHtml5QrCodeLib();
    await stopHtml5QrScanner();

    const formats = window.Html5QrcodeSupportedFormats ? [
      window.Html5QrcodeSupportedFormats.QR_CODE,
      window.Html5QrcodeSupportedFormats.EAN_13,
      window.Html5QrcodeSupportedFormats.EAN_8,
      window.Html5QrcodeSupportedFormats.UPC_A,
      window.Html5QrcodeSupportedFormats.UPC_E,
      window.Html5QrcodeSupportedFormats.CODE_128,
    ] : undefined;

    html5QrScanner = new window.Html5Qrcode('barcode-reader', formats ? { formatsToSupport: formats, verbose: false } : false);

    await html5QrScanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 240, height: 180 }, aspectRatio: 1.333 },
      (decodedText) => {
        const raw = String(decodedText || '').trim();
        if (!raw) return;
        closeBarcodeScanner();

        // If QR contains an Open Food Facts or numeric barcode, extract digits
        const barcodeMatch = raw.match(/\b(\d{8,14})\b/);
        const lookupVal = barcodeMatch ? barcodeMatch[1] : raw;

        document.getElementById('qa-search').value = lookupVal;
        searchQuery = lookupVal;
        showToast(`Scanned: ${lookupVal}`);
        searchOpenFoodFacts();
      },
      () => { /* ignore per-frame non-matches */ }
    );

    statusEl.textContent = 'Camera active — hold a barcode or QR code in the box.';
    statusEl.className = 'voice-status listening';
  } catch (err) {
    statusEl.textContent = 'Could not start camera: ' + (err && err.message ? err.message : 'Check camera permissions or enter digits below.');
    statusEl.className = 'voice-status error';
  }
}

async function stopHtml5QrScanner() {
  if (!html5QrScanner) return;
  const inst = html5QrScanner;
  html5QrScanner = null;
  try {
    if (inst.isScanning) await inst.stop();
  } catch {}
  try { inst.clear(); } catch {}
}

function closeBarcodeScanner() {
  stopHtml5QrScanner();
  const overlay = document.getElementById('barcode-overlay');
  if (overlay && overlay.classList.contains('active')) {
    overlay.classList.remove('active');
    document.body.style.overflow = '';
  }
}

function lookupManualBarcode() {
  const code = document.getElementById('barcode-manual-input').value.trim();
  if (!code) return;
  closeBarcodeScanner();
  document.getElementById('qa-search').value = code;
  searchQuery = code;
  searchOpenFoodFacts();
}

document.getElementById('barcode-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('barcode-overlay')) closeBarcodeScanner();
});

/* ════════════════════════════════════════════════════════════
   SAVED MEALS / RECIPE BUILDER
════════════════════════════════════════════════════════════ */
let recipeIngredients = [];

function openRecipeModal() {
  recipeIngredients = [];
  document.getElementById('recipe-name').value = '';
  document.getElementById('recipe-qty').value  = '1';

  const sel = document.getElementById('recipe-food-select');
  sel.innerHTML = '';
  foodLibrary.forEach((f, idx) => {
    const opt = document.createElement('option');
    opt.value = idx;
    opt.textContent = `${f.name} (${f.cal} kcal)`;
    sel.appendChild(opt);
  });

  renderRecipeIngredients();
  document.getElementById('recipe-overlay').classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeRecipeModal() {
  const overlay = document.getElementById('recipe-overlay');
  if (overlay && overlay.classList.contains('active')) {
    overlay.classList.remove('active');
    document.body.style.overflow = '';
  }
}

function addRecipeIngredient() {
  const idx  = parseInt(document.getElementById('recipe-food-select').value, 10);
  const qty  = parseFloat(document.getElementById('recipe-qty').value) || 1;
  const food = foodLibrary[idx];
  if (!food || qty <= 0) return;

  recipeIngredients.push({
    name: food.name,
    qty,
    cal:     Math.round(food.cal * qty),
    protein: Math.round(food.protein * qty),
    carbs:   Math.round(food.carbs * qty),
    fat:     Math.round(food.fat * qty),
  });
  document.getElementById('recipe-qty').value = '1';
  renderRecipeIngredients();
}

function removeRecipeIngredient(i) {
  recipeIngredients.splice(i, 1);
  renderRecipeIngredients();
}

function renderRecipeIngredients() {
  const list = document.getElementById('recipe-items-list');
  if (recipeIngredients.length === 0) {
    list.innerHTML = '<p style="font-size:0.82rem;color:var(--text-muted);text-align:center;padding:0.75rem 0;">Add ingredients above to build your meal.</p>';
  } else {
    list.innerHTML = recipeIngredients.map((item, i) => `
      <div class="recipe-item-row">
        <div>
          <strong>${FitFuelStorage.escapeHtml(item.name)}</strong>
          <span class="recipe-item-meta"> × ${item.qty}</span>
        </div>
        <div style="display:flex;align-items:center;gap:0.5rem;">
          <span class="recipe-item-meta">${item.cal} kcal</span>
          <button type="button" class="ai-total-del" aria-label="Remove ingredient" onclick="removeRecipeIngredient(${i})">✕</button>
        </div>
      </div>
    `).join('');
  }

  const tot = recipeIngredients.reduce((acc, item) => ({
    cal: acc.cal + item.cal,
    p:   acc.p + item.protein,
    c:   acc.c + item.carbs,
    f:   acc.f + item.fat,
  }), { cal: 0, p: 0, c: 0, f: 0 });

  document.getElementById('recipe-total-cal').textContent    = `${tot.cal.toLocaleString()} kcal`;
  document.getElementById('recipe-total-macros').textContent = `P: ${tot.p}g \u00a0 C: ${tot.c}g \u00a0 F: ${tot.f}g`;
}

function saveRecipeMeal(andLogNow) {
  const name = document.getElementById('recipe-name').value.trim();
  if (!name) { showToast('Give your saved meal a name.'); return; }
  if (recipeIngredients.length === 0) { showToast('Add at least one ingredient.'); return; }

  const tot = recipeIngredients.reduce((acc, item) => ({
    cal: acc.cal + item.cal,
    p:   acc.p + item.protein,
    c:   acc.c + item.carbs,
    f:   acc.f + item.fat,
  }), { cal: 0, p: 0, c: 0, f: 0 });

  addToLibrary(name, tot.cal, tot.p, tot.c, tot.f, 'custom', '');
  renderQuickAdd();

  if (andLogNow) {
    const slot = getDefaultMealSlot();
    meals.push({ name, cal: tot.cal, protein: tot.p, carbs: tot.c, fat: tot.f, slot });
    save(`meals_${activeDate}`, meals);
    renderCalories();
    showToast(`Saved "${name}" to My Foods and logged to ${slot}.`);
  } else {
    showToast(`Saved "${name}" to My Foods.`);
  }
  closeRecipeModal();
}

document.getElementById('recipe-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('recipe-overlay')) closeRecipeModal();
});

/* ════════════════════════════════════════════════════════════
   WEEKLY SUMMARY CARD (SHAREABLE 1080x1080 PNG EXPORT)
════════════════════════════════════════════════════════════ */
function downloadWeeklySummaryCard() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const today  = FitFuelStorage.getLocalDateKey();
  const days   = [];
  let totalMeals = 0;
  let totalProtein = 0;
  let loggedDayCount = 0;

  for (let i = 6; i >= 0; i--) {
    const key = FitFuelStorage.shiftDateKey(today, -i);
    const ms  = load(`meals_${key}`, []);
    const dt  = FitFuelStorage.parseDateKey(key);
    const cal = ms.reduce((s, m) => s + (m.cal || 0), 0);
    const pro = ms.reduce((s, m) => s + (m.protein || 0), 0);
    if (ms.length > 0) loggedDayCount++;
    totalMeals += ms.length;
    totalProtein += pro;
    days.push({
      label: dt.toLocaleDateString('en-US', { weekday: 'short' }),
      cal,
    });
  }

  const avgCal = loggedDayCount ? Math.round(days.reduce((s, d) => s + d.cal, 0) / loggedDayCount) : 0;
  const avgPro = loggedDayCount ? Math.round(totalProtein / loggedDayCount) : 0;
  const streak = calcStreak();
  const rangeStart = FitFuelStorage.parseDateKey(FitFuelStorage.shiftDateKey(today, -6))
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const rangeEnd = FitFuelStorage.parseDateKey(today)
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');

  // Theme colors
  const bg      = isDark ? '#121315' : '#f5f4f0';
  const surface = isDark ? '#1a1c1f' : '#ffffff';
  const border  = isDark ? '#2c3035' : '#e4e2dc';
  const accent  = isDark ? '#22c58b' : '#1b5e43';
  const textPri = isDark ? '#ecece9' : '#18181b';
  const textSec = isDark ? '#a6a7ad' : '#52525b';
  const textMut = isDark ? '#767880' : '#71717a';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1080);

  // Header
  ctx.fillStyle = accent;
  ctx.font = '700 32px Plus Jakarta Sans, sans-serif';
  ctx.fillText('FitFuel', 72, 104);

  ctx.fillStyle = textMut;
  ctx.font = '500 24px JetBrains Mono, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${rangeStart} - ${rangeEnd}`, 1008, 102);
  ctx.textAlign = 'left';

  ctx.fillStyle = textPri;
  ctx.font = '400 64px Instrument Serif, Georgia, serif';
  ctx.fillText('Weekly Nutrition Recap', 72, 186);

  if (user && user.name) {
    ctx.fillStyle = textSec;
    ctx.font = '500 24px Plus Jakarta Sans, sans-serif';
    ctx.fillText(user.name, 72, 228);
  }

  // 4 KPI tiles (2x2)
  const kpis = [
    { label: 'Avg. Daily Calories', val: avgCal ? `${avgCal.toLocaleString()} kcal` : '—' },
    { label: 'Avg. Daily Protein',  val: avgPro ? `${avgPro} g` : '—' },
    { label: 'Logging Streak',      val: `${streak} ${streak === 1 ? 'day' : 'days'}` },
    { label: 'Meals Logged',        val: `${totalMeals}` },
  ];

  kpis.forEach((k, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 72 + col * 480;
    const y = 276 + row * 164;
    ctx.fillStyle = surface;
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, 456, 140, 16);
    else ctx.rect(x, y, 456, 140);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = textSec;
    ctx.font = '600 22px Plus Jakarta Sans, sans-serif';
    ctx.fillText(k.label, x + 28, y + 48);

    ctx.fillStyle = idx === 0 ? accent : textPri;
    ctx.font = '600 44px JetBrains Mono, monospace';
    ctx.fillText(k.val, x + 28, y + 108);
  });

  // 7-day bar chart card
  const cx = 72, cy = 628, cw = 936, ch = 352;
  ctx.fillStyle = surface;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(cx, cy, cw, ch, 16);
  else ctx.rect(cx, cy, cw, ch);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textPri;
  ctx.font = '700 24px Plus Jakarta Sans, sans-serif';
  ctx.fillText('7-Day Calorie Intake', cx + 32, cy + 48);

  const maxCal = Math.max(...days.map(d => d.cal), calGoal, 1);
  const plotX = cx + 48, plotY = cy + 84, plotW = cw - 96, plotH = 200;

  // Goal dashed line
  const goalY = plotY + plotH - (calGoal / maxCal) * plotH;
  ctx.save();
  ctx.strokeStyle = textMut;
  ctx.setLineDash([8, 8]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(plotX, goalY);
  ctx.lineTo(plotX + plotW, goalY);
  ctx.stroke();
  ctx.restore();

  const barStep = plotW / 7;
  const barW = 68;
  days.forEach((d, i) => {
    const bx = plotX + i * barStep + (barStep - barW) / 2;
    const bh = d.cal > 0 ? Math.max((d.cal / maxCal) * plotH, 8) : 4;
    const by = plotY + plotH - bh;

    ctx.fillStyle = d.cal > 0 ? accent : border;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, barW, bh, 8);
    else ctx.rect(bx, by, barW, bh);
    ctx.fill();

    ctx.fillStyle = textSec;
    ctx.font = '600 20px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(d.label, bx + barW / 2, plotY + plotH + 34);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = textMut;
  ctx.font = '500 20px JetBrains Mono, monospace';
  ctx.fillText('ymii1.github.io/FitFuel', 72, 1034);

  const a = document.createElement('a');
  a.download = `fitfuel-weekly-${today}.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
  showToast('Weekly summary PNG downloaded.');
}

/* ════════════════════════════════════════════════════════════
   MONTHLY LOG CALENDAR
════════════════════════════════════════════════════════════ */
let calViewYear  = new Date().getFullYear();
let calViewMonth = new Date().getMonth(); // 0-indexed
let calSelectedDate = FitFuelStorage.getLocalDateKey();

function changeCalMonth(delta) {
  calViewMonth += delta;
  if (calViewMonth < 0)  { calViewMonth = 11; calViewYear--; }
  if (calViewMonth > 11) { calViewMonth = 0;  calViewYear++; }
  renderCalendar();
}

function goToCalToday() {
  const now = new Date();
  calViewYear     = now.getFullYear();
  calViewMonth    = now.getMonth();
  calSelectedDate = FitFuelStorage.getLocalDateKey(now);
  renderCalendar();
}

function renderCalendar() {
  const grid  = document.getElementById('calendar-grid');
  const label = document.getElementById('cal-month-label');
  if (!grid || !label) return;

  const firstOfMonth = new Date(calViewYear, calViewMonth, 1);
  label.textContent = firstOfMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const startDow    = (firstOfMonth.getDay() + 6) % 7; // 0 = Mon
  const daysInMonth = new Date(calViewYear, calViewMonth + 1, 0).getDate();
  const todayKey    = FitFuelStorage.getLocalDateKey();

  grid.innerHTML = '';

  // Leading empty cells
  for (let i = 0; i < startDow; i++) {
    const empty = document.createElement('div');
    empty.className = 'cal-cell empty';
    grid.appendChild(empty);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const key = `${calViewYear}-${String(calViewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayMeals = load(`meals_${key}`, []);
    const dayCal   = Math.round(dayMeals.reduce((s, m) => s + (m.cal || 0), 0));
    const hasLog   = dayMeals.length > 0;

    let statusClass = '';
    if (hasLog) {
      if (dayCal > calGoal * 1.1) statusClass = 'over';
      else if (dayCal >= calGoal * 0.75) statusClass = 'goal';
      else statusClass = 'logged';
    }

    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cal-cell'
      + (key === todayKey ? ' is-today' : '')
      + (key === calSelectedDate ? ' is-selected' : '')
      + (statusClass ? ' has-' + statusClass : '');
    cell.setAttribute('aria-label', `${key}${hasLog ? `, ${dayCal} kcal` : ', no logs'}`);

    cell.innerHTML = `
      <span class="cal-day-num">${day}</span>
      ${hasLog ? `<span class="cal-day-kcal">${dayCal}</span><i class="cal-dot ${statusClass}"></i>` : '<span class="cal-day-kcal empty-kcal"></span>'}
    `;
    cell.addEventListener('click', () => {
      calSelectedDate = key;
      renderCalendar();
    });
    grid.appendChild(cell);
  }

  renderCalendarDayDetail();
}

function renderCalendarDayDetail() {
  const dateEl    = document.getElementById('cal-detail-date');
  const summaryEl = document.getElementById('cal-detail-summary');
  const listEl    = document.getElementById('cal-detail-meals');
  if (!dateEl || !summaryEl || !listEl) return;

  const dt       = FitFuelStorage.parseDateKey(calSelectedDate);
  const fullDate = dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const dayMeals = load(`meals_${calSelectedDate}`, []);
  const dayWater = load(`water_${calSelectedDate}`, 0);
  const weightEntry = weightLog.find(w => w.date === calSelectedDate);

  dateEl.textContent = fullDate;

  if (dayMeals.length === 0 && dayWater === 0 && !weightEntry) {
    summaryEl.textContent = 'No meals or water logged for this date.';
    listEl.innerHTML = '';
    return;
  }

  const totCal = Math.round(dayMeals.reduce((s, m) => s + (m.cal || 0), 0));
  const totP   = Math.round(dayMeals.reduce((s, m) => s + (m.protein || 0), 0));
  const totC   = Math.round(dayMeals.reduce((s, m) => s + (m.carbs || 0), 0));
  const totF   = Math.round(dayMeals.reduce((s, m) => s + (m.fat || 0), 0));

  const parts = [`${totCal.toLocaleString()} / ${calGoal.toLocaleString()} kcal`, `P ${totP}g`, `C ${totC}g`, `F ${totF}g`];
  if (dayWater > 0) parts.push(`Water ${dayWater.toLocaleString()} ml`);
  if (weightEntry)  parts.push(`Weight ${weightEntry.kg} kg`);
  summaryEl.textContent = parts.join('  |  ');

  if (dayMeals.length === 0) {
    listEl.innerHTML = '';
    return;
  }

  listEl.innerHTML = dayMeals.map(m => `
    <div class="meal-entry">
      <div>
        <div class="meal-entry-name">${FitFuelStorage.escapeHtml(m.name)}</div>
        <div class="meal-entry-macros">${FitFuelStorage.escapeHtml(m.slot || 'Meal')}  |  P: ${m.protein || 0}g  C: ${m.carbs || 0}g  F: ${m.fat || 0}g</div>
      </div>
      <span class="meal-entry-cal">${Math.round(m.cal || 0).toLocaleString()} kcal</span>
    </div>
  `).join('');
}

function openSelectedCalendarDay() {
  setActiveDate(calSelectedDate);
  switchPanel('panel-calories');
}
