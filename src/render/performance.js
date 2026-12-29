  const PERFORMANCE_BOOST_MAX_DISTANCE = 3;
  const PERFORMANCE_BOOST_RES_SCALE = 0.5;
  let performanceBoostState = null;

  function performanceBoostGraphics(game, fast) {
    try {
      if (typeof game.graphicsChanged === 'function') { game.graphicsChanged(); return; }
    } catch (error) { }
    try { if (typeof setFastLeaves === 'function') setFastLeaves(fast); } catch (error) { }
  }

  function restorePerformanceBoost() {
    const state = performanceBoostState;
    if (!state) return;
    performanceBoostState = null;
    const game = state.game, renderer = state.renderer;
    try {
      if (game && game.settings) {
        game.settings.renderDist = state.settingsDist;
        game.settings.shaders = state.settingsShaders;
        game.settings.clouds = state.settingsClouds;
        if (game.settings.graphics !== state.settingsGraphics) {
          game.settings.graphics = state.settingsGraphics;
          performanceBoostGraphics(game, state.settingsGraphics === 'fast');
        }
      }
      if (!renderer) return;
      renderer.renderDist = state.rendererDist;
      renderer.showClouds = state.showClouds;
      if (Number(renderer.resScale) !== state.resScale) {
        renderer.resScale = state.resScale;
        if (game && typeof game.sizeCanvas === 'function') {
          try { game.sizeCanvas(); } catch (error) { }
        }
      }
    } catch (error) { }
  }

  function applyPerformanceBoost() {
    const game = window.game;
    const renderer = game && game.renderer;
    if (!cfg.performanceBoost || !game || !game.settings || !renderer) {
      restorePerformanceBoost();
      return;
    }
    if (!performanceBoostState || performanceBoostState.game !== game || performanceBoostState.renderer !== renderer) {
      const settingsDist = Number(game.settings.renderDist);
      const rendererDist = Number(renderer.renderDist);
      const resScale = Number(renderer.resScale);
      const shaders = Number(game.settings.shaders);
      performanceBoostState = {
        game,
        renderer,
        settingsDist: Number.isFinite(settingsDist) && settingsDist > 0 ? settingsDist : 8,
        rendererDist: Number.isFinite(rendererDist) && rendererDist > 0 ? rendererDist : 8,
        resScale: Number.isFinite(resScale) && resScale > 0 ? resScale : 1,
        showClouds: renderer.showClouds !== false,
        settingsShaders: Number.isFinite(shaders) ? shaders : 0,
        settingsClouds: game.settings.clouds !== false,
        settingsGraphics: game.settings.graphics === 'fast' ? 'fast' : 'fancy',
      };
      performanceBoostState.cappedSettingsDist = Math.max(1, Math.min(PERFORMANCE_BOOST_MAX_DISTANCE, performanceBoostState.settingsDist));
      performanceBoostState.cappedRendererDist = Math.max(1, Math.min(PERFORMANCE_BOOST_MAX_DISTANCE, performanceBoostState.rendererDist));
      performanceBoostState.targetResScale = Math.min(performanceBoostState.resScale, PERFORMANCE_BOOST_RES_SCALE);
    }
    const state = performanceBoostState;
    try {
      if (Number(game.settings.renderDist) !== state.cappedSettingsDist) game.settings.renderDist = state.cappedSettingsDist;
      if (game.settings.shaders !== 0) game.settings.shaders = 0;
      if (game.settings.clouds !== false) game.settings.clouds = false;
      if (game.settings.graphics !== 'fast') {
        game.settings.graphics = 'fast';
        performanceBoostGraphics(game, true);
      }
      if (Number(renderer.renderDist) !== state.cappedRendererDist) renderer.renderDist = state.cappedRendererDist;
      if (renderer.showClouds !== false) renderer.showClouds = false;
      if (Number(renderer.resScale) !== state.targetResScale) {
        renderer.resScale = state.targetResScale;
        if (typeof game.sizeCanvas === 'function') {
          try { game.sizeCanvas(); } catch (error) { }
        }
      }
    } catch (error) { }
  }
