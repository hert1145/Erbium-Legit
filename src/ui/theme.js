  function activeTheme() { return RISE_THEMES.find(t => t.id === cfg.theme) || RISE_THEMES.find(t => t.id === 'BLEND'); }
  function themeColor(y = 0, time = Date.now(), x = 0) {
    const theme = activeTheme();
    if (theme.rainbow) {
      const h = ((Math.ceil((time + (x + y) * 10) / 10) % 360) + 360) % 360 / 60;
      const chroma = .6, secondary = chroma * (1 - Math.abs(h % 2 - 1));
      const parts = [[chroma, secondary, 0], [secondary, chroma, 0], [0, chroma, secondary], [0, secondary, chroma], [secondary, 0, chroma], [chroma, 0, secondary]][Math.floor(h)];
      return parts.map(c => Math.round((c + .4) * 255));
    }
    const t = Math.sin(time / 600 + x * .005 + y * .06) * .5 + .5;
    const colors = theme.colors;
    return colors.length === 3 ? (t <= .5 ? mixColor(colors[1], colors[0], t * 2) : mixColor(colors[2], colors[1], (t - .5) * 2)) : mixColor(colors[0], colors[1], t);
  }
  function styleTheme(element) {
    if (!element) return;
    const colors = activeTheme().colors;
    const first = colors[0] || themeColor();
    element.style.setProperty('--pe-accent', rgbCss(first));
    element.style.setProperty('--pe-accent-rgb', first.join(','));
    element.style.setProperty('--pe-accent2', rgbCss(colors[1] || themeColor(50)));
  }
  function applyRiseTheme() {
    for (const id of ['pe-hud', 'pe-wm', 'pe-list', 'pe-notifs']) styleTheme(document.getElementById(id));
    if (panelAccentPaint) panelAccentPaint(Date.now());
    updateWatermark(performance.now());
    if (risePageRefresh) risePageRefresh('theme');
  }
  function setRiseTheme(id) {
    if (!RISE_THEMES.some(theme => theme.id === id)) throw new Error('Unknown theme');
    cfg.theme = id; save(); applyRiseTheme();
  }
