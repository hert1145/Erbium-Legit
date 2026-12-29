  let raidFeedArray = null;
  let raidFeedSeen = null;

  function raidFeedXze() {
    try { return window.XZE || (typeof XZE !== 'undefined' ? XZE : null); } catch (error) { return window.XZE || null; }
  }

  function raidFeedAttach(array) {
    raidFeedArray = array;
    raidFeedSeen = typeof WeakSet === 'function' ? new WeakSet() : new Set();
    if (array) for (const entry of array) if (entry && typeof entry === 'object') raidFeedSeen.add(entry);
  }

  function updateRaidFeedToChat() {
    const xze = raidFeedXze();
    const raid = xze && xze.R;
    const feed = raid && Array.isArray(raid.feed) ? raid.feed : null;
    if (!feed) {
      raidFeedArray = null;
      raidFeedSeen = null;
      return;
    }
    if (raidFeedArray !== feed || !raidFeedSeen) {
      raidFeedAttach(feed);
      return;
    }
    const fresh = [];
    for (const entry of feed) {
      if (!entry || typeof entry !== 'object' || raidFeedSeen.has(entry)) continue;
      raidFeedSeen.add(entry);
      fresh.push(entry);
    }
    if (!fresh.length || !cfg.raidFeedToChat) return;
    const game = window.game;
    if (!game || !game.ui || typeof game.ui.message !== 'function') return;
    for (const entry of fresh) {
      const text = typeof entry.s === 'string' ? entry.s.trim() : '';
      if (!text) continue;
      try { game.ui.message(text, '#F2EFE9'); } catch (error) { }
    }
  }
