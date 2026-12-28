  let noFireShakePending = false;
  let noFireShakeResetScheduled = false;

  function noFireShakeXZ() {
    let xz = null;
    try { if (typeof getXZ === 'function') xz = getXZ(); } catch (error) { }
    if (xz) return xz;
    try { if (typeof XZ !== 'undefined' && XZ) return XZ; } catch (error) { }
    try { return window.XZ || null; } catch (error) { return null; }
  }

  function noFireShakeMark() {
    if (!cfg.noFireShake) return;
    noFireShakePending = true;
    if (noFireShakeResetScheduled) return;
    noFireShakeResetScheduled = true;
    const reset = () => {
      noFireShakeResetScheduled = false;
      noFireShakePending = false;
    };
    try { Promise.resolve().then(reset); } catch (error) {
      noFireShakeResetScheduled = false;
      noFireShakePending = false;
    }
  }

  function noFireShakeSuppress() {
    if (!cfg.noFireShake || !noFireShakePending) return false;
    noFireShakePending = false;
    return true;
  }

  function noFireShakeWrap(wrapped, original) {
    try {
      for (const key of Object.keys(original || {})) {
        if (key === '__erbiumNoFireShake' || key in wrapped) continue;
        wrapped[key] = original[key];
      }
    } catch (error) { }
    wrapped.__erbiumNoFireShake = true;
    return wrapped;
  }

  function installNoFireShakeHooks() {
    const xz = noFireShakeXZ();
    if (!xz) return false;
    if (typeof xz.fireSoundOf === 'function' && !xz.fireSoundOf.__erbiumNoFireShake) {
      const original = xz.fireSoundOf;
      const wrapped = noFireShakeWrap(function () {
        const result = original.apply(this, arguments);
        noFireShakeMark();
        return result;
      }, original);
      xz.fireSoundOf = wrapped;
    }
    if (typeof xz.kick === 'function' && !xz.kick.__erbiumNoFireShake) {
      const original = xz.kick;
      const wrapped = noFireShakeWrap(function () {
        const result = original.apply(this, arguments);
        noFireShakeMark();
        return result;
      }, original);
      xz.kick = wrapped;
    }
    if (typeof xz.onFired === 'function' && !xz.onFired.__erbiumNoFireShake) {
      const original = xz.onFired;
      const wrapped = noFireShakeWrap(function () {
        noFireShakePending = false;
        return original.apply(this, arguments);
      }, original);
      xz.onFired = wrapped;
    }
    if (typeof xz.shake === 'function' && !xz.shake.__erbiumNoFireShake) {
      const original = xz.shake;
      const wrapped = noFireShakeWrap(function () {
        if (noFireShakeSuppress()) return;
        return original.apply(this, arguments);
      }, original);
      xz.shake = wrapped;
    }
    return true;
  }

  function updateNoFireShake() {
    installNoFireShakeHooks();
  }
