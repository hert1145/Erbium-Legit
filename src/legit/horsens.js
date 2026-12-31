  function horizontalSensitivityValue() {
    const value = Number(cfg.horizontalSensitivity);
    if (!Number.isFinite(value)) return 1;
    return Math.round(Math.max(0, Math.min(100, value))) / 100;
  }

  function horizontalSensitivitySens() {
    try { if (typeof Sens !== 'undefined' && Sens) return Sens; } catch (error) { }
    try { return window.Sens || null; } catch (error) { return null; }
  }

  function horizontalSensitivityWrap(wrapped, original) {
    try {
      for (const key of Object.keys(original || {})) {
        if (key === '__erbiumHorizontalSensitivity' || key in wrapped) continue;
        wrapped[key] = original[key];
      }
    } catch (error) { }
    wrapped.__erbiumHorizontalSensitivity = true;
    return wrapped;
  }

  function installHorizontalSensitivityHooks() {
    const sens = horizontalSensitivitySens();
    if (!sens || typeof sens.turn !== 'function' || sens.turn.__erbiumHorizontalSensitivity) return false;
    const original = sens.turn;
    const wrapped = horizontalSensitivityWrap(function () {
      if (arguments.length < 4) return original.apply(this, arguments);
      const value = horizontalSensitivityValue();
      const dx = Number(arguments[2]);
      if (value === 1 || !Number.isFinite(dx)) return original.apply(this, arguments);
      const args = Array.prototype.slice.call(arguments);
      args[2] = dx * value;
      return original.apply(this, args);
    }, original);
    sens.turn = wrapped;
    return true;
  }

  function updateHorizontalSensitivity() {
    installHorizontalSensitivityHooks();
  }
