  let renderDistanceOriginal = null;
  let renderDistanceGame = null;

  function renderDistanceValue() {
    const value = Math.round(Number(cfg.renderDistance));
    if (!Number.isFinite(value) || value <= 0) return 0;
    return Math.max(1, Math.min(16, value));
  }

  function applyRenderDistance() {
    const game = window.game;
    if (!game || !game.settings) return;
    if (renderDistanceGame !== game) {
      renderDistanceGame = game;
      renderDistanceOriginal = null;
    }
    const value = renderDistanceValue();
    if (value > 0) {
      if (renderDistanceOriginal === null) {
        const current = Number(game.settings.renderDist);
        renderDistanceOriginal = Number.isFinite(current) && current > 0 ? Math.round(current) : 8;
      }
      if (Number(game.settings.renderDist) !== value) game.settings.renderDist = value;
      if (game.renderer && Number(game.renderer.renderDist) !== value) game.renderer.renderDist = value;
    } else if (renderDistanceOriginal !== null) {
      const original = renderDistanceOriginal;
      renderDistanceOriginal = null;
      if (Number(game.settings.renderDist) !== original) game.settings.renderDist = original;
      if (game.renderer && Number(game.renderer.renderDist) !== original) game.renderer.renderDist = original;
    }
  }
