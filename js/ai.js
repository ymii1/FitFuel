/* ─── FitFuel AI Module (Google Gemini) ──────────────────────
   Handles:
   - Text + Photo Meal Chat (multimodal gemini-2.5-flash)
   - Official systemInstruction + safe Markdown rendering
   - Editable/removable running total items
   - AI Weekly Meal Planner generator (JSON mode)
   - Browser microphone diagnostic & test
─────────────────────────────────────────────────────────── */

const AI_KEY_STORAGE = 'fitfuel_gemini_key';
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

let chatHistory = [];
let chatFoods = [];
let attachedPhoto = null; // { base64, mimeType, dataUrl, name }

function getAiKey() {
  return localStorage.getItem(AI_KEY_STORAGE) || '';
}

function saveAiKey() {
  const key = document.getElementById('ai-api-key').value.trim();
  if (!key) return;
  localStorage.setItem(AI_KEY_STORAGE, key);
  document.getElementById('ai-settings').style.display = 'none';
  const st = document.getElementById('ai-key-status');
  st.textContent = '✓ API key saved locally in your browser.';
  st.style.color = '#2d7a5f';
  addBotMessage('API key saved! Tell me what you ate or attach a 📷 photo of your meal.');
}

function toggleAiSettings() {
  const el = document.getElementById('ai-settings');
  const opening = el.style.display === 'none';
  el.style.display = opening ? 'block' : 'none';
  if (opening) {
    if (getAiKey()) document.getElementById('ai-api-key').value = getAiKey();
    loadMics();
  }
}

/* ── Chat message rendering (XSS-safe + Markdown) ────────── */
const BOT_ICON_SVG = '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/></svg>';
const USER_ICON_SVG = '<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';

function addBotMessage(text) {
  const container = document.getElementById('ai-chat-messages');
  const msg = document.createElement('div');
  msg.className = 'ai-msg ai-msg-bot';
  msg.innerHTML = `<span class="ai-msg-icon" aria-hidden="true">${BOT_ICON_SVG}</span><div class="ai-msg-bubble">${FitFuelStorage.renderSimpleMarkdown(text)}</div>`;
  container.appendChild(msg);
  container.scrollTop = container.scrollHeight;
}

function addUserMessage(text, photoDataUrl = null) {
  const container = document.getElementById('ai-chat-messages');
  const msg = document.createElement('div');
  msg.className = 'ai-msg ai-msg-user';
  const imgHtml = photoDataUrl
    ? `<img src="${photoDataUrl}" alt="Meal photo" class="ai-chat-thumb" />`
    : '';
  const textHtml = text ? `<div>${FitFuelStorage.escapeHtml(text)}</div>` : '';
  msg.innerHTML = `<div class="ai-msg-bubble">${imgHtml}${textHtml}</div><span class="ai-msg-icon" aria-hidden="true">${USER_ICON_SVG}</span>`;
  container.appendChild(msg);
  container.scrollTop = container.scrollHeight;
}

/* ── Running total with per-item remove ──────────────────── */
function updateRunningTotal() {
  const el = document.getElementById('ai-running-total');
  const actions = document.getElementById('ai-chat-actions');
  if (chatFoods.length === 0) {
    el.style.display = 'none';
    actions.style.display = 'none';
    return;
  }
  el.style.display = 'block';
  actions.style.display = 'flex';

  const totalCal = chatFoods.reduce((s, f) => s + (f.cal || 0), 0);
  const totalP = chatFoods.reduce((s, f) => s + (f.protein || 0), 0);
  const totalC = chatFoods.reduce((s, f) => s + (f.carbs || 0), 0);
  const totalF = chatFoods.reduce((s, f) => s + (f.fat || 0), 0);

  let html = '<div class="ai-total-title">Detected Foods</div>';
  chatFoods.forEach((f, i) => {
    html += `<div class="ai-total-item">
      <span class="ai-total-name">${FitFuelStorage.escapeHtml(f.name)}</span>
      <span class="ai-total-right">
        <span class="ai-total-macros">${Math.round(f.cal || 0)} kcal · P ${Math.round(f.protein || 0)}g · C ${Math.round(f.carbs || 0)}g · F ${Math.round(f.fat || 0)}g</span>
        <button type="button" class="ai-total-del" title="Remove item" onclick="removeChatFood(${i})">✕</button>
      </span>
    </div>`;
  });
  html += `<div class="ai-total-sum">Total: ${Math.round(totalCal).toLocaleString()} kcal &nbsp;·&nbsp; P ${Math.round(totalP)}g · C ${Math.round(totalC)}g · F ${Math.round(totalF)}g</div>`;
  el.innerHTML = html;
}

function removeChatFood(index) {
  chatFoods.splice(index, 1);
  updateRunningTotal();
}

/* ── Photo attachment & compression ──────────────────────── */
function handlePhotoSelected(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast('Please select an image file.');
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      // Resize to max 1024px to keep payload fast and lightweight
      const maxDim = 1024;
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      const base64 = dataUrl.split(',')[1];
      attachedPhoto = { base64, mimeType: 'image/jpeg', dataUrl, name: file.name };

      document.getElementById('ai-photo-thumb').src = dataUrl;
      document.getElementById('ai-photo-name').textContent = file.name || 'Meal photo attached';
      document.getElementById('ai-photo-preview').style.display = 'flex';
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
  event.target.value = '';
}

function clearAttachedPhoto() {
  attachedPhoto = null;
  document.getElementById('ai-photo-preview').style.display = 'none';
  document.getElementById('ai-photo-thumb').src = '';
}

/* ── Send text / photo message to Gemini ─────────────────── */
async function sendChatMessage() {
  const input = document.getElementById('ai-chat-input');
  const text = input.value.trim();
  const statusEl = document.getElementById('ai-chat-status');
  const sendBtn = document.getElementById('btn-ai-send');

  if (!text && !attachedPhoto) return;

  const apiKey = getAiKey();
  if (!apiKey) {
    document.getElementById('ai-settings').style.display = 'block';
    statusEl.textContent = 'Set your free Gemini API key first (click ⚙️).';
    statusEl.className = 'voice-status error';
    return;
  }

  const photo = attachedPhoto;
  const userPromptText = text || 'Analyze this meal photo and estimate the calories, protein, carbs, and fat.';
  addUserMessage(text || 'Analyzing meal photo...', photo ? photo.dataUrl : null);
  input.value = '';
  clearAttachedPhoto();

  sendBtn.disabled = true;
  sendBtn.textContent = '...';
  statusEl.textContent = photo ? 'Analyzing food photo...' : 'Estimating nutrition...';
  statusEl.className = 'voice-status listening';

  // Insert inline typing/analyzing indicator bubble
  const chatBox = document.getElementById('ai-chat-messages');
  const typingEl = document.createElement('div');
  typingEl.className = 'ai-msg ai-msg-bot';
  typingEl.id = 'ai-typing-indicator';
  typingEl.innerHTML = `<span class="ai-msg-icon" aria-hidden="true">${BOT_ICON_SVG}</span><div class="ai-msg-bubble"><span class="ai-typing-dots" aria-label="Thinking"><span></span><span></span><span></span></span></div>`;
  chatBox.appendChild(typingEl);
  chatBox.scrollTop = chatBox.scrollHeight;

  const userParts = [];
  if (photo) {
    userParts.push({ inlineData: { mimeType: photo.mimeType, data: photo.base64 } });
  }
  userParts.push({ text: userPromptText });
  chatHistory.push({ role: 'user', parts: userParts });

  const systemText = `You are FitFuel's friendly nutrition assistant helping someone log their meals.
1. Have a concise, warm conversation — identify foods from text or photos, estimate realistic portions, and ask a brief clarifying question only if needed.
2. Estimate calories (kcal), protein (g), carbs (g), and fat (g) for each food item.
3. Maintain a COMPLETE running list of ALL foods mentioned or photographed so far in this conversation (unless the user asked to remove one).
4. At the very end of every reply that has at least one food item, include this exact JSON block:
[FOODS][{"name":"Food Name (portion)","cal":350,"protein":30,"carbs":20,"fat":12}][/FOODS]
Always use integers for cal, protein, carbs, and fat. Never wrap the [FOODS] block in markdown code fences.`;

  try {
    const res = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: chatHistory,
      }),
    });

    if (!res.ok) {
      let errMsg = `API error (${res.status})`;
      if (res.status === 400 || res.status === 403) errMsg = 'Invalid or restricted Gemini API key';
      if (res.status === 429) errMsg = 'Rate limit reached — wait a moment and try again';
      throw new Error(errMsg);
    }

    const data = await res.json();
    let reply = data.candidates?.[0]?.content?.parts?.[0]?.text || '';

    const foodsMatch = reply.match(/\[FOODS\]\s*([\s\S]*?)\s*\[\/FOODS\]/);
    if (foodsMatch) {
      try {
        const cleanedJson = foodsMatch[1].replace(/^```json?\s*/i, '').replace(/```$/, '').trim();
        const parsed = JSON.parse(cleanedJson);
        if (Array.isArray(parsed)) {
          chatFoods = parsed.map(f => ({
            name: String(f.name || 'Meal'),
            cal: Math.max(0, Math.round(Number(f.cal) || 0)),
            protein: Math.max(0, Math.round(Number(f.protein) || 0)),
            carbs: Math.max(0, Math.round(Number(f.carbs) || 0)),
            fat: Math.max(0, Math.round(Number(f.fat) || 0)),
          }));
          updateRunningTotal();
        }
      } catch { /* ignore malformed JSON block */ }
      reply = reply.replace(/\[FOODS\][\s\S]*?\[\/FOODS\]/, '').trim();
    }

    const typing = document.getElementById('ai-typing-indicator');
    if (typing) typing.remove();
    chatHistory.push({ role: 'model', parts: [{ text: reply || 'Got it!' }] });
    addBotMessage(reply || 'Done! Review the detected foods below and click **+ Log All Meals**.');
    statusEl.textContent = '';
    statusEl.className = 'voice-status';
  } catch (err) {
    chatHistory.pop(); // roll back failed turn so retries stay clean
    statusEl.textContent = 'Error: ' + err.message;
    statusEl.className = 'voice-status error';
  } finally {
    const typing = document.getElementById('ai-typing-indicator');
    if (typing) typing.remove();
    sendBtn.disabled = false;
    sendBtn.textContent = 'Send';
    input.focus();
  }
}

function logChatMeals() {
  if (chatFoods.length === 0) return;
  const slot = document.getElementById('ai-log-slot')?.value || getDefaultMealSlot();
  chatFoods.forEach(f => {
    meals.push({
      name: f.name,
      cal: Math.round(f.cal || 0),
      protein: Math.round(f.protein || 0),
      carbs: Math.round(f.carbs || 0),
      fat: Math.round(f.fat || 0),
      slot,
    });
    addToLibrary(f.name, Math.round(f.cal || 0), Math.round(f.protein || 0), Math.round(f.carbs || 0), Math.round(f.fat || 0), 'custom', '🤖');
  });
  save(`meals_${activeDate}`, meals);
  renderQuickAdd();
  renderCalories();

  const count = chatFoods.length;
  chatFoods = [];
  chatHistory = [];
  updateRunningTotal();
  addBotMessage(`Logged **${count} ${count === 1 ? 'item' : 'items'}** to **${slot}** (${FitFuelStorage.formatDateLabel(activeDate)}).`);
  showToast(`Logged ${count} AI meal(s) to ${slot}`);
}

function resetChat() {
  chatHistory = [];
  chatFoods = [];
  clearAttachedPhoto();
  document.getElementById('ai-chat-messages').innerHTML = `
    <div class="ai-msg ai-msg-bot">
      <span class="ai-msg-icon" aria-hidden="true">${BOT_ICON_SVG}</span>
      <div class="ai-msg-bubble"><p class="ai-md-p">Describe what you ate or attach a <strong>meal photo</strong> to estimate calories and macros.</p></div>
    </div>`;
  updateRunningTotal();
  const st = document.getElementById('ai-chat-status');
  st.textContent = '';
  st.className = 'voice-status';
}

document.getElementById('ai-chat-input').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage();
  }
});

/* ── Voice dictation directly into AI Meal Chat ──────────── */
let aiChatRecognition = null;
let aiChatListening   = false;

function toggleAiChatVoice() {
  const btn      = document.getElementById('btn-ai-mic');
  const input    = document.getElementById('ai-chat-input');
  const statusEl = document.getElementById('ai-chat-status');
  const SR       = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SR) {
    statusEl.textContent = 'Voice input requires Chrome or Edge over HTTPS.';
    statusEl.className = 'voice-status error';
    return;
  }

  if (aiChatListening && aiChatRecognition) {
    aiChatRecognition.stop();
    aiChatListening = false;
    btn.classList.remove('listening');
    statusEl.textContent = '';
    statusEl.className = 'voice-status';
    return;
  }

  // Fresh recognition instance each time for reliability
  aiChatRecognition = new SR();
  aiChatRecognition.lang = 'en-US';
  aiChatRecognition.interimResults = true;
  aiChatRecognition.continuous = false;

  const prefix = input.value.trim();

  aiChatRecognition.onstart = () => {
    aiChatListening = true;
    btn.classList.add('listening');
    statusEl.textContent = 'Listening... tell me what you ate.';
    statusEl.className = 'voice-status listening';
  };

  aiChatRecognition.onresult = (event) => {
    let transcript = '';
    for (let i = 0; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    input.value = (prefix ? prefix + ' ' : '') + transcript.trim();
  };

  aiChatRecognition.onerror = (event) => {
    aiChatListening = false;
    btn.classList.remove('listening');
    const msg = event.error === 'not-allowed'
      ? 'Microphone permission blocked. Allow mic access in browser settings.'
      : event.error === 'no-speech'
        ? 'No speech detected. Try speaking closer to your mic.'
        : 'Voice error: ' + event.error;
    statusEl.textContent = msg;
    statusEl.className = 'voice-status error';
  };

  aiChatRecognition.onend = () => {
    aiChatListening = false;
    btn.classList.remove('listening');
    if (statusEl.classList.contains('listening')) {
      statusEl.textContent = input.value.trim() ? 'Captured. Press Send to estimate nutrition.' : '';
      statusEl.className = input.value.trim() ? 'voice-status success' : 'voice-status';
    }
    input.focus();
  };

  try {
    aiChatRecognition.start();
  } catch (err) {
    aiChatListening = false;
    btn.classList.remove('listening');
    statusEl.textContent = 'Could not start microphone: ' + err.message;
    statusEl.className = 'voice-status error';
  }
}

/* ════════════════════════════════════════════════════════════
   AI WEEKLY MEAL PLANNER GENERATOR
════════════════════════════════════════════════════════════ */
async function generateAiMealPlan() {
  const apiKey = getAiKey();
  const statusEl = document.getElementById('planner-status');
  const btn = document.getElementById('btn-ai-planner');
  const pref = (document.getElementById('ai-planner-pref')?.value || '').trim();

  if (!apiKey) {
    switchPanel('panel-calories');
    document.getElementById('ai-settings').style.display = 'block';
    showToast('Add your free Gemini API key in AI Settings (⚙️) first.');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Generating...';
  statusEl.textContent = `Creating a 7-day plan for ~${calGoal} kcal/day...`;
  statusEl.className = 'voice-status listening';
  const plannerGrid = document.getElementById('planner-grid');
  if (plannerGrid) plannerGrid.classList.add('is-loading');

  const prompt = `Create a practical, varied 7-day meal plan tailored to:
- Daily calorie target: ~${calGoal} kcal
- Macro targets: ${macroTargets.protein}g protein, ${macroTargets.carbs}g carbs, ${macroTargets.fat}g fat
${pref ? `- Dietary preference: ${pref}` : '- Balanced everyday whole foods'}

Return ONLY valid JSON with keys "Mon","Tue","Wed","Thu","Fri","Sat","Sun".
Each day must be an object with keys "Breakfast","Lunch","Dinner","Snack".
Each value must be a concise meal string ending with its estimated calories in parentheses, e.g. "Greek Yogurt & Berries (320 kcal)".`;

  try {
    const res = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });

    if (!res.ok) {
      throw new Error(res.status === 403 ? 'Invalid API key' : `API error (${res.status})`);
    }

    const data = await res.json();
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const plan = JSON.parse(raw);

    DAYS.forEach(day => {
      if (plan[day] && typeof plan[day] === 'object') {
        MEAL_SLOTS.forEach(slot => {
          if (plan[day][slot]) {
            plannerData[`${day}_${slot}`] = String(plan[day][slot]);
          }
        });
      }
    });

    save(PLANNER_KEY, plannerData);
    buildPlanner();
    statusEl.textContent = '7-day meal plan generated. Click "+ Log" on any meal to add it to your daily counter.';
    statusEl.className = 'voice-status success';
  } catch (err) {
    statusEl.textContent = 'Error generating plan: ' + err.message;
    statusEl.className = 'voice-status error';
  } finally {
    const plannerGrid = document.getElementById('planner-grid');
    if (plannerGrid) plannerGrid.classList.remove('is-loading');
    btn.disabled = false;
    btn.textContent = 'AI Generate Week';
  }
}

/* ════════════════════════════════════════════════════════════
   MICROPHONE SELECTOR & DIAGNOSTIC TEST
════════════════════════════════════════════════════════════ */
const MIC_KEY = 'fitfuel_mic_id';
let testStream = null;
let testAnim = null;

async function loadMics() {
  const select = document.getElementById('ai-mic-select');
  const status = document.getElementById('ai-mic-status');
  const speechCheck = document.getElementById('ai-speech-check');

  const hasSR = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const isSecure = window.isSecureContext;
  if (speechCheck) {
    speechCheck.innerHTML = (isSecure ? '✅' : '❌') + ' HTTPS: ' + (isSecure ? 'yes' : 'no — mic needs HTTPS')
      + ' &nbsp;|&nbsp; ' + (hasSR ? '✅' : '❌') + ' Speech API: ' + (hasSR ? 'supported' : 'not supported (try Chrome)');
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    status.textContent = '❌ Mic not supported in this browser. Try Chrome.';
    select.innerHTML = '<option value="">— Not supported —</option>';
    return;
  }

  select.innerHTML = '<option value="">— Scanning... —</option>';

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(t => t.stop());

    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices.filter(d => d.kind === 'audioinput');

    select.innerHTML = '';
    if (mics.length === 0) {
      select.innerHTML = '<option value="">— No mic found —</option>';
      return;
    }

    mics.forEach((mic, idx) => {
      const opt = document.createElement('option');
      opt.value = mic.deviceId;
      opt.textContent = mic.label || `Microphone ${idx + 1}`;
      select.appendChild(opt);
    });

    const saved = localStorage.getItem(MIC_KEY);
    if (saved && [...select.options].some(o => o.value === saved)) {
      select.value = saved;
    } else {
      select.selectedIndex = 0;
      localStorage.setItem(MIC_KEY, select.value);
    }
    select.onchange = () => localStorage.setItem(MIC_KEY, select.value);

    status.textContent = '✅ Mic ready — click Record & Play';
    status.style.color = '#27ae60';
  } catch (e) {
    select.innerHTML = '<option value="">— Mic unavailable —</option>';
    status.textContent = '❌ ' + (e.name === 'NotAllowedError' ? 'Mic blocked — allow mic access in browser settings' : e.message);
    status.style.color = '#e74c3c';
  }
}

function stopTest() {
  if (testAnim) { cancelAnimationFrame(testAnim); testAnim = null; }
  if (testStream) { testStream.getTracks().forEach(t => t.stop()); testStream = null; }
  const fill = document.getElementById('ai-mic-level-fill');
  if (fill) fill.style.width = '0%';
}

function recordAndPlay() {
  const btn = document.getElementById('btn-test-mic');
  const status = document.getElementById('ai-mic-test-status');
  const select = document.getElementById('ai-mic-select');
  const deviceId = select.value;
  stopTest();

  if (!deviceId) { status.textContent = 'Select a mic from the list first'; return; }

  btn.textContent = '⏺ Recording...';
  status.textContent = '';

  navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId } } })
    .then(stream => {
      testStream = stream;
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      function draw() {
        analyser.getByteTimeDomainData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += Math.abs(dataArray[i] - 128);
        const pct = Math.min((sum / dataArray.length / 128) * 100, 100);
        document.getElementById('ai-mic-level-fill').style.width = Math.max(pct, 2) + '%';
        testAnim = requestAnimationFrame(draw);
      }
      draw();

      const chunks = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
      recorder.onstop = () => {
        audioCtx.close();
        stopTest();
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.play();
        btn.textContent = '🔴 Record & Play';
        status.textContent = '▶ Playing back...';
        status.style.color = '#2d7a5f';
        audio.onended = () => { URL.revokeObjectURL(url); status.textContent = '✓ Done'; };
      };
      recorder.start();
      status.textContent = '🎤 Recording... speak now';
      status.style.color = '#e74c3c';
      setTimeout(() => recorder.stop(), 2000);
    })
    .catch(err => {
      btn.textContent = '🔴 Record & Play';
      status.textContent = 'Error: ' + err.message;
      status.style.color = '#e74c3c';
    });
}
