/* ─── FitFuel Supabase Cloud Config & Sync Module ────────────
   1. Create a free project at https://supabase.com
   2. Run supabase/schema.sql in the Supabase SQL Editor
   3. Paste your Project URL and Publishable/Anon Key below
      (Safe for public GitHub Pages — protected by RLS!)
─────────────────────────────────────────────────────────── */

const FitFuelCloud = (() => {
  const SUPABASE_URL      = 'YOUR_SUPABASE_URL';      // e.g. https://xxxx.supabase.co
  const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY'; // your public anon/publishable key

  const isConfigured = () =>
    Boolean(
      typeof window.supabase !== 'undefined' &&
      SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      !SUPABASE_URL.includes('YOUR_SUPABASE') &&
      !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE')
    );

  let client = null;
  let currentUserId = null;

  function getClient() {
    if (!isConfigured()) return null;
    if (!client) {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
    return client;
  }

  function setUserId(id) {
    currentUserId = id || null;
  }

  function getUserId() {
    return currentUserId;
  }

  function setSyncBadge(text, state = '') {
    const el = document.getElementById('cloud-sync-badge');
    if (!el) return;
    el.textContent = text;
    el.className = 'cloud-sync-badge' + (state ? ' ' + state : '');
  }

  /* Pull all cloud keys for the signed-in user into localStorage */
  async function pullAll(email, userId) {
    const sb = getClient();
    if (!sb || !userId || !email) return false;
    setUserId(userId);
    setSyncBadge('Syncing...', 'syncing');

    try {
      const { data, error } = await sb
        .from('user_kv')
        .select('key, value')
        .eq('user_id', userId);

      if (error) throw error;

      if (Array.isArray(data)) {
        data.forEach(row => {
          localStorage.setItem(`fitfuel_${email}_${row.key}`, JSON.stringify(row.value));
        });
      }
      setSyncBadge('Cloud synced', 'synced');
      return true;
    } catch (err) {
      console.warn('FitFuelCloud pull failed:', err.message);
      setSyncBadge('Offline (local cache)', 'offline');
      return false;
    }
  }

  /* Push a single key upsert to Supabase in the background */
  async function pushKey(key, value) {
    const sb = getClient();
    if (!sb || !currentUserId) return;
    setSyncBadge('Saving...', 'syncing');

    try {
      const { error } = await sb
        .from('user_kv')
        .upsert(
          {
            user_id: currentUserId,
            key,
            value,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,key' }
        );
      if (error) throw error;
      setSyncBadge('Cloud synced', 'synced');
    } catch (err) {
      console.warn('FitFuelCloud push failed:', err.message);
      setSyncBadge('Saved locally (offline)', 'offline');
    }
  }

  return {
    isConfigured,
    getClient,
    setUserId,
    getUserId,
    pullAll,
    pushKey,
    setSyncBadge,
  };
})();
