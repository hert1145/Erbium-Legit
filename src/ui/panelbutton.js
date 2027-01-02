  let openPanelButton = null;

  function openPanelMobileDevice() {
    try {
      if (typeof TouchDevice !== 'undefined' && TouchDevice && typeof TouchDevice.kind === 'string') {
        return TouchDevice.kind === 'phone' || TouchDevice.kind === 'tablet';
      }
    } catch (error) { }
    try {
      if (typeof window !== 'undefined' && window.TouchDevice && typeof window.TouchDevice.kind === 'string') {
        return window.TouchDevice.kind === 'phone' || window.TouchDevice.kind === 'tablet';
      }
    } catch (error) { }
    try {
      const ua = String(navigator.userAgent || '');
      const touchPoints = Number(navigator.maxTouchPoints) || 0;
      const ipad = /Macintosh/i.test(ua) && touchPoints > 1;
      const mobileUa = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|OpenHarmony/i.test(ua);
      const mobileData = !!(navigator.userAgentData && navigator.userAgentData.mobile);
      return !!(ipad || mobileUa || mobileData);
    } catch (error) { return false; }
  }

  function openPanelButtonElement() {
    if (openPanelButton && openPanelButton.isConnected) return openPanelButton;
    const existing = document.getElementById('pe-open-panel');
    if (existing) { openPanelButton = existing; return existing; }
    const button = document.createElement('button');
    button.id = 'pe-open-panel';
    button.type = 'button';
    button.dataset.potUi = '1';
    button.style.display = 'none';
    localAttr(button, 'aria-label', 'Open ClickGUI');
    localText(button, 'ClickGUI');
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel']) {
      button.addEventListener(type, event => event.stopPropagation());
    }
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      if (typeof toggleFeature === 'function') toggleFeature('panel');
      else {
        cfg.panel = !cfg.panel;
        setPanelVisible(cfg.panel);
        save(); syncChecks(); notifyModule('panel', !!cfg.panel);
      }
    });
    (document.body || document.documentElement).appendChild(button);
    openPanelButton = button;
    styleTheme(button);
    return button;
  }

  function updateOpenPanelButton() {
    if (typeof document === 'undefined') return;
    if (!document.body && !document.documentElement) return;
    const mobile = openPanelMobileDevice();
    if (!mobile) {
      const existing = openPanelButton && openPanelButton.isConnected ? openPanelButton : document.getElementById('pe-open-panel');
      if (existing) existing.style.display = 'none';
      return;
    }
    const button = openPanelButtonElement();
    button.style.display = 'flex';
    styleTheme(button);
  }
