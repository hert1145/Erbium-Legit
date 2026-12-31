  function normalizeSettings(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Settings must be an object');
    const normalized = {};
    for (const [key, value] of Object.entries(input)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('Invalid settings key');
      if (key === 'panel' || !Object.prototype.hasOwnProperty.call(allowedConfig, key)) continue;
      if (key === 'keys') {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid bindings');
        normalized.keys = {}; const seenBindings = new Set();
        for (const item of moduleEntries()) {
          const binding = value[item.key];
          if (binding == null) continue;
          const next = normalizeBinding(binding);
          if (next === 'F8' && item.key !== 'panel') throw new Error('F8 is reserved for ClickGUI');
          if (next && seenBindings.has(next)) throw new Error('Duplicate binding: ' + prettyBinding(next));
          if (next) seenBindings.add(next);
          normalized.keys[item.key] = next;
        }
        continue;
      }
      if (CONFIG_ENUMS[key]) {
        if (!CONFIG_ENUMS[key].includes(value)) throw new Error('Invalid ' + key);
        normalized[key] = value; continue;
      }
      const type = typeof allowedConfig[key];
      const colorSpec = GUI_ITEMS.find(item => item.key === key && item.kind === 'color');
      if (colorSpec) {
        if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Invalid ' + key);
        normalized[key] = value.toUpperCase(); continue;
      }
      if (typeof value !== type || type === 'number' && !Number.isFinite(value)) throw new Error('Invalid ' + key);
      if (type === 'string' && value.length > 4096) throw new Error(key + ' is too long');
      const spec = GUI_ITEMS.find(item => item.key === key && item.kind === 'range');
      normalized[key] = spec ? Number(clamp(spec.min + Math.round((clamp(value, spec.min, spec.max) - spec.min) / spec.step) * spec.step, spec.min, spec.max).toFixed(4)) : value;
    }
    if (normalized.notificationDuration != null) normalized.notificationDuration = clamp(normalized.notificationDuration, 800, 6000);
    if (normalized.arrayFontSize != null) normalized.arrayFontSize = clamp(normalized.arrayFontSize, 11, 22);
    if (!Object.keys(normalized).length) throw new Error('No recognized settings');
    return normalized;
  }
  function snapshotSettings() {
    const source = {};
    for (const key of Object.keys(allowedConfig)) if (key !== 'panel' && cfg[key] !== undefined) source[key] = cfg[key];
    return JSON.parse(JSON.stringify(normalizeSettings(source)));
  }
  function applySettings(settings) {
    const next = normalizeSettings(settings), previous = Object.assign({}, cfg);
    const merged = Object.assign({}, cfg, next);
    if (next.keys) merged.keys = normalizeSettings({ keys: Object.assign({}, cfg.keys, next.keys) }).keys;
    localStorage.setItem(KEY, JSON.stringify(merged));
    Object.assign(cfg, merged); heldBindingCodes.clear();
    const failed = [];
    for (const [key, side] of Object.entries(TOGGLE_SIDE)) {
      if (previous[key] !== cfg[key]) { try { side(cfg[key]); } catch (error) { failed.push(key); } }
    }
    if (!cfg.notifications) clearRiseNotifications();
    syncChecks(); rebuildBinds(); updatePanelLayout(false); applyRiseTheme(); updateArrayList(performance.now()); updateWatermark(performance.now());
    if (typeof invalidateHudLayout === 'function') invalidateHudLayout();
    if (typeof updateHudLayout === 'function') updateHudLayout();
    if (failed.length) toast(message('Some options could not apply: {detail}', { detail: failed.join(', ') }), 'warning');
    scheduleProfileAutoSave();
  }
  function readProfileStore() {
    try {
      const text = localStorage.getItem(PROFILE_KEY); if (!text || text.length > 2097152) return { profiles: [], activeId: '' };
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.profiles)) throw new Error('Invalid profile store');
      const profiles = [];
      for (const profile of parsed.profiles.slice(0, 50)) {
        try {
          if (typeof profile.id !== 'string' || !profile.id || typeof profile.name !== 'string') continue;
          profiles.push({ id: profile.id.slice(0, 80), name: profile.name.slice(0, 48), createdAt: profile.createdAt, updatedAt: profile.updatedAt, settings: normalizeSettings(profile.settings) });
        } catch (error) { }
      }
      const active = profiles.find(profile => profile.id === parsed.activeId);
      const current = active ? snapshotSettings() : null;
      const matches = active && Object.entries(active.settings).every(([key, value]) => key === 'keys'
        ? Object.entries(value).every(([module, binding]) => current.keys && current.keys[module] === binding)
        : JSON.stringify(current[key]) === JSON.stringify(value));
      return { profiles, activeId: matches ? active.id : '' };
    } catch (error) { return { profiles: [], activeId: '' }; }
  }
  let profileStore = { profiles: [], activeId: '' };
  var profileAutoSaveReady = false;
  let profileAutoSaveTimer = null, profileAutoSavePending = null, profileAutoSaveSuspended = false;
  let profileAutoSaveState = 'local';
  function paintProfileAutoSave(state) {
    profileAutoSaveState = state;
    if (risePageRefresh) risePageRefresh('autosave');
  }
  function scheduleProfileAutoSave() {
    if (!profileAutoSaveReady || profileAutoSaveSuspended) return;
    clearTimeout(profileAutoSaveTimer); profileAutoSaveTimer = null;
    if (!cfg.configAutoSave) { profileAutoSavePending = null; paintProfileAutoSave('off'); return; }
    const profile = profileStore.profiles.find(item => item.id === profileStore.activeId);
    if (!profile) { profileAutoSavePending = null; paintProfileAutoSave('local'); return; }
    try {
      const settings = snapshotSettings();
      if (JSON.stringify(settings) === JSON.stringify(profile.settings)) {
        profileAutoSavePending = null; paintProfileAutoSave('saved'); return;
      }
      profileAutoSavePending = { id: profile.id, settings };
      paintProfileAutoSave('pending');
      profileAutoSaveTimer = setTimeout(flushProfileAutoSave, 600);
    } catch (error) { paintProfileAutoSave('error'); }
  }
  function flushProfileAutoSave() {
    clearTimeout(profileAutoSaveTimer); profileAutoSaveTimer = null;
    const pending = profileAutoSavePending;
    if (!pending) return true;
    const profile = profileStore.profiles.find(item => item.id === pending.id);
    if (!cfg.configAutoSave || !profile) { profileAutoSavePending = null; return true; }
    try {
      const updated = Object.assign({}, profile, { settings: pending.settings, updatedAt: new Date().toISOString() });
      persistProfiles({ profiles: profileStore.profiles.map(item => item.id === pending.id ? updated : item), activeId: profileStore.activeId });
      profileAutoSavePending = null; paintProfileAutoSave('saved'); return true;
    } catch (error) { paintProfileAutoSave('error'); return false; }
  }
  function loadProfile(id) {
    if (!flushProfileAutoSave()) throw new Error('Automatic save failed');
    const profile = profileStore.profiles.find(item => item.id === id);
    if (!profile) throw new Error('Configuration not found');
    const previousActive = profileStore.activeId;
    persistProfiles({ profiles: profileStore.profiles, activeId: id });
    profileAutoSaveSuspended = true;
    try {
      applySettings(profile.settings);
    } catch (error) {
      try { persistProfiles({ profiles: profileStore.profiles, activeId: previousActive }); }
      catch (rollbackError) { profileAutoSaveReady = false; profileStore = { profiles: profileStore.profiles, activeId: '' }; }
      paintProfileAutoSave('error'); throw error;
    } finally { profileAutoSaveSuspended = false; }
    profileAutoSaveReady = true;
    paintProfileAutoSave(cfg.configAutoSave ? 'saved' : 'off');
    return profile;
  }
  function deleteProfile(id) {
    persistProfiles({ profiles: profileStore.profiles.filter(item => item.id !== id), activeId: profileStore.activeId === id ? '' : profileStore.activeId });
    if (profileAutoSavePending && profileAutoSavePending.id === id) {
      clearTimeout(profileAutoSaveTimer); profileAutoSaveTimer = null; profileAutoSavePending = null;
    }
    scheduleProfileAutoSave();
  }
  window.addEventListener('pagehide', flushProfileAutoSave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushProfileAutoSave(); });
  function persistProfiles(next) {
    const json = JSON.stringify({ version: 1, profiles: next.profiles, activeId: next.activeId });
    if (json.length > 2097152) throw new Error('Configuration library is full');
    localStorage.setItem(PROFILE_KEY, json); profileStore = next;
    if (risePageRefresh) risePageRefresh('profiles');
  }
  function storeProfile(name, settings = snapshotSettings(), id) {
    if (!flushProfileAutoSave()) throw new Error('Automatic save failed');
    name = String(name || '').trim().slice(0, 48);
    if (!name) throw new Error('Enter a configuration name');
    if (profileStore.profiles.some(profile => profile.id !== id && profile.name.toLowerCase() === name.toLowerCase())) throw new Error('Configuration name already exists');
    if (!id && profileStore.profiles.length >= 50) throw new Error('Maximum 50 configurations');
    const previous = profileStore.profiles.find(profile => profile.id === id);
    const profile = { id: id || crypto.randomUUID(), name, createdAt: previous && previous.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(), settings: normalizeSettings(settings) };
    const profiles = profileStore.profiles.filter(item => item.id !== profile.id).concat(profile);
    persistProfiles({ profiles, activeId: profileStore.activeId }); return profile;
  }
  function importProfile(text, fallbackName = 'Imported') {
    if (typeof text !== 'string' || text.length > 2097152) throw new Error('Maximum file size is 2 MB');
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid configuration file');
    if (data.schema != null && (data.schema !== 'erbium.config' || data.version !== 1)) throw new Error('Unsupported configuration format');
    const settings = normalizeSettings(data.settings || data);
    let name = String(data.name || fallbackName).trim().slice(0, 44) || 'Imported', suffix = 1;
    while (profileStore.profiles.some(profile => profile.name.toLowerCase() === name.toLowerCase())) name = String(data.name || fallbackName).slice(0, 38) + ' (' + suffix++ + ')';
    return storeProfile(name, settings);
  }
  function exportProfile(profile) {
    const record = profile || { name: 'Erbium-Legit current', settings: snapshotSettings() };
    return JSON.stringify({ schema: 'erbium.config', version: 1, name: record.name, exportedAt: new Date().toISOString(), settings: normalizeSettings(record.settings) }, null, 2);
  }
  function downloadProfile(profile) {
    const text = exportProfile(profile), blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = ((profile && profile.name || 'Erbium-Legit-current').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')) + '.json';
    document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
