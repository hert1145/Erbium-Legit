  function readCfg() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); scheduleProfileAutoSave(); return true; } catch (e) { if (profileAutoSaveReady) paintProfileAutoSave('error'); return false; }
  }

  
  function getXZ() {
    try { return XZ; } catch (e) { return window.XZ || null; }
  }
  function getAccount() {
    try { return Account; } catch (e) { return window.Account || null; }
  }
  function getGame() {
    try { return Game; } catch (e) { return window.Game || null; }
  }

