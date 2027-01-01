  let frameTime = 0;
  let last = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    frameTime = last ? Math.max(0, now - last) : 0;
    last = now;
    fpsFrames++;
    if (!fpsStart) fpsStart = now;
    if (now - fpsStart >= 1000) {
      fpsValue = Math.round(fpsFrames * 1000 / (now - fpsStart));
      fpsFrames = 0;
      fpsStart = now;
    }
    try {
      if (panelScale !== cfg.guiScale) updatePanelLayout(false);
      updatePanelAccents(now);
      updateArrayList(now);
      updateWatermark(now);
    } catch (error) {  }
    try { applyViewFov(); } catch (error) {  }
    try { applyRenderDistance(); } catch (error) {  }
    try { applyPerformanceBoost(); } catch (error) {  }
    try { updateCustomSkin(); } catch (error) {  }
    try { updateBladeSlash(now); } catch (error) {  }
    try { updatePlayerHighlight(now); } catch (error) {  }
    try { updateTargetHud(now); } catch (error) {  }
    try { updateNoFireShake(); } catch (error) {  }
    try { updateAimAssist(); } catch (error) {  }
    try { updateHorizontalSensitivity(); } catch (error) {  }
    try { updateRaidFeedToChat(); } catch (error) {  }
    try { updateChampions2021(now); } catch (error) {  }
    updateHudLayout();
  }

  function syncChecks() {
    for (const [key, sync] of CONTROLS) {
      try { sync(); } catch (e) {  }
    }
  }

  let capturing = null;
  let notifRoot = null, riseNotificationTimer = null, riseNotificationCurrent = null;
  const riseNotificationQueue = [];
  function ensureNotifRoot() {
    if (notifRoot && notifRoot.isConnected) return notifRoot;
    notifRoot = ui('div'); notifRoot.id = 'pe-notifs'; notifRoot.dataset.potUi = '1';
    notifRoot.lang = cfg.chinese ? 'zh-CN' : 'en';
    notifRoot.setAttribute('role', 'status'); notifRoot.setAttribute('aria-live', 'polite');
    (document.body || document.documentElement).appendChild(notifRoot); styleTheme(notifRoot); return notifRoot;
  }
  function showNextRiseNotification() {
    if (riseNotificationCurrent || !riseNotificationQueue.length || !cfg.notifications) return;
    const item = riseNotificationQueue.shift(); riseNotificationCurrent = item;
    const host = ensureNotifRoot(); host.dataset.position = cfg.notificationPosition;
    host.replaceChildren();
    const box = ui('div', 'pe-rise-notice'); box.dataset.level = item.level;
    const module = moduleEntries().find(module => module.key === item.moduleKey);
    const glyphs = { Render: 'g', Legit: 'a', Misc: 'c', Interface: 'g' };
    const icon = ui('div', 'pe-notice-icon', module ? glyphs[module.cat] || 'c' : ({ success: '\u2713', warning: '!', error: '\u00d7', info: 'i' }[item.level] || 'i'));
    icon.style.fontFamily = module ? 'RiseIcon1' : 'Arial,sans-serif';
    icon.dataset.icon = module ? module.cat : item.level; icon.setAttribute('aria-hidden', 'true');
    if (module) box.dataset.noticeModule = module.key;
    const copy = ui('div', 'pe-notice-copy');
    copy.append(ui('div', 'pe-notice-title', item.title), ui('div', 'pe-notice-message', item.message));
    box.append(icon, copy); host.appendChild(box);
    if (typeof invalidateHudLayout === 'function') invalidateHudLayout();
    riseNotificationTimer = setTimeout(() => {
      box.classList.add('pe-notice-out');
      riseNotificationTimer = setTimeout(() => {
        box.remove(); riseNotificationCurrent = null; showNextRiseNotification();
        if (typeof invalidateHudLayout === 'function') invalidateHudLayout();
      }, 500);
    }, item.age);
  }
  function riseNotify(title, message, level = 'info', age = cfg.notificationDuration, moduleKey = '') {
    if (!cfg.notifications) return null;
    if (riseNotificationQueue.length >= 4) riseNotificationQueue.shift();
    riseNotificationQueue.push({ title, message, level, moduleKey, age: clamp(Number(age) || 3000, 800, 6000) });
    showNextRiseNotification(); return riseNotificationTimer;
  }
  function clearRiseNotifications() {
    clearTimeout(riseNotificationTimer); riseNotificationQueue.length = 0; riseNotificationCurrent = null;
    if (notifRoot) notifRoot.replaceChildren();
    if (typeof invalidateHudLayout === 'function') invalidateHudLayout();
  }
  function notifyModule(name, enabled) {
    const item = moduleEntries().find(item => item.key === name) || GUI_ITEMS.find(item => item.key === name);
    riseNotify(item ? item.label : name, enabled ? 'Enabled' : 'Disabled', enabled ? 'success' : 'info', cfg.notificationDuration, name);
  }
  function toast(message, level) { return riseNotify(level === 'error' ? 'Action failed' : 'Erbium-Legit', message, level || 'info'); }
