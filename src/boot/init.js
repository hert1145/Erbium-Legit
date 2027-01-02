
  profileStore = readProfileStore();
  profileAutoSaveReady = true;
  paintProfileAutoSave(cfg.configAutoSave ? (profileStore.activeId ? "saved" : "local") : "off");
  installRiseKeyboard();

  let tries = 0;
  const boot = setInterval(() => {
    tries++;
    if (!window.game || !window.game.renderer || !getAccount()) {
      if (tries > 900) clearInterval(boot);
      return;
    }
    clearInterval(boot);
    buildPanel();
    initCustomSkin();
    updateOpenPanelButton();
    window.addEventListener('resize', updateOpenPanelButton, { passive: true });
    requestAnimationFrame(frame);
    updateWatermark(performance.now());
    updateArrayList(performance.now());
    setInterval(function () {
      updateWatermark(performance.now());
      updateArrayList(performance.now());
    }, 500);
  }, 200);

  console.log('[Erbium-Legit] loaded');
})();
