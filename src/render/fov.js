  let viewFovOrig = null;

  function applyViewFov() {
    const g = window.game;
    if (!g || !g.settings) return;
    const value = Number(cfg.viewFov);
    if (Number.isFinite(value) && value > 0) {
      if (viewFovOrig === null) viewFovOrig = g.settings.fov;
      g.settings.fov = value;
    } else if (viewFovOrig !== null) {
      g.settings.fov = viewFovOrig;
      viewFovOrig = null;
    }
  }
