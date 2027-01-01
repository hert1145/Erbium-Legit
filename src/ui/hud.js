  const riseArrayRows = new Map();
  let riseArrayHost = null;
  let riseArrayHostState = {};
  let riseArrayModuleFilter = null;
  let riseArrayModules = [];
  let riseArraySorted = [];
  let riseArraySignature = '', riseArrayLast = 0, riseArrayFontReady = false;
  let hudLayoutDirty = true;
  let hudLayoutWidth = 0, hudLayoutHeight = 0;
  const hudLayoutCache = new Map();

  function invalidateHudLayout() {
    hudLayoutDirty = true;
  }

  function updateArrayList(now = performance.now()) {
    let host = riseArrayHost;
    if (!host || (typeof host.isConnected === 'boolean' && !host.isConnected)) {
      host = document.getElementById('pe-list');
      if (!host) {
        host = ui('div'); host.id = 'pe-list'; host.dataset.potUi = '1';
        host.lang = cfg.chinese ? 'zh-CN' : 'en';
        localAttr(host, 'aria-label', 'Enabled modules'); (document.body || document.documentElement).appendChild(host);
      }
      riseArrayHost = host;
      riseArrayHostState = {};
      invalidateHudLayout();
    }
    if (riseArrayHostState.display !== cfg.arraylist) {
      riseArrayHostState.display = cfg.arraylist;
      host.style.display = cfg.arraylist ? 'block' : 'none';
      invalidateHudLayout();
    }
    if (!cfg.arraylist) { riseArrayLast = now; return; }
    const lang = cfg.chinese ? 'zh-CN' : 'en';
    if (riseArrayHostState.lang !== lang) { riseArrayHostState.lang = lang; host.lang = lang; }
    styleTheme(host);
    if (riseArrayHostState.fontSize !== cfg.arrayFontSize) {
      riseArrayHostState.fontSize = cfg.arrayFontSize;
      host.style.fontSize = cfg.arrayFontSize + 'px';
    }
    const flags = {
      background: cfg.arrayBackground ? '1' : '0',
      sidebar: cfg.arraySidebar ? '1' : '0',
      glow: cfg.arrayGlow ? '1' : '0',
      shadow: cfg.arrayShadow ? '1' : '0',
    };
    for (const key of ['background', 'sidebar', 'glow', 'shadow']) {
      if (riseArrayHostState[key] !== flags[key]) {
        riseArrayHostState[key] = flags[key];
        host.dataset[key] = flags[key];
      }
    }
    if (riseArrayModuleFilter !== cfg.arrayFilter) {
      riseArrayModuleFilter = cfg.arrayFilter;
      riseArrayModules = moduleEntries().filter(item => item.key !== 'panel' && item.key !== 'arraylist' &&
        (cfg.arrayFilter !== 'Exclude render' || item.cat !== 'Render') && (cfg.arrayFilter !== 'Only bound' || cfg.keys[item.key]));
    }
    const modules = riseArrayModules;
    let signature = cfg.arrayFontSize + '|' + (cfg.arrayTags ? '1' : '0') + '|' + (cfg.chinese ? '1' : '0');
    for (const item of modules) signature += '|' + item.key + (cfg[item.key] ? '1' : '0');
    if (signature !== riseArraySignature) {
      riseArraySignature = signature;
      const enabled = new Set();
      for (const item of modules) {
        if (!cfg[item.key]) continue;
        enabled.add(item.key);
        const tagText = cfg.arrayTags && cfg[item.key] ? translate(String(cfg[item.key])) : '';
        let row = riseArrayRows.get(item.key);
        if (!row) {
          const element = ui('div', 'pe-arow'); element.dataset.module = item.key;
          const name = ui('span', 'pe-array-name', item.label), tag = ui('span', 'pe-array-tag');
          element.append(name, tag); host.appendChild(element);
          row = {
            element, name, tag, key: item.key, x: 400, y: 0, targetY: 0, width: 100, time: 0, enabled: true,
            label: item.label, tagText, lang, fontSize: cfg.arrayFontSize, transform: '', height: '', exiting: '', color: '',
          };
          riseArrayRows.set(item.key, row);
          localText(row.name, item.label);
          if (tagText) row.tag.textContent = tagText;
          row.width = row.element.getBoundingClientRect().width;
        } else if (row.label !== item.label || row.tagText !== tagText || row.lang !== lang || row.fontSize !== cfg.arrayFontSize) {
          row.label = item.label; row.tagText = tagText; row.lang = lang; row.fontSize = cfg.arrayFontSize;
          localText(row.name, item.label);
          if (row.tag.textContent !== tagText) row.tag.textContent = tagText;
          row.width = row.element.getBoundingClientRect().width;
        }
        row.enabled = true;
      }
      for (const row of riseArrayRows.values()) row.enabled = enabled.has(row.key);
      riseArraySorted = [...riseArrayRows.values()].sort((a, b) => b.width - a.width || a.key.localeCompare(b.key));
      invalidateHudLayout();
    }
    const rows = riseArraySorted;
    const dt = riseArrayLast ? clamp(now - riseArrayLast, 0, 100) : 16;
    riseArrayLast = now;
    const spacing = Number(cfg.arrayFontSize) + 4.5;
    const heightText = spacing + 'px';
    const time = Date.now();
    const colorMode = cfg.arrayColorMode;
    const staticColor = colorMode === 'Static' ? rgbCss(activeTheme().colors[0] || themeColor(0, time)) : '';
    let y = 0, removed = false;
    for (const row of rows) {
      row.time = clamp(row.time + (row.enabled ? dt : -dt), 0, 1000);
      row.targetY = y;
      if (row.enabled) y += spacing;
      const targetX = row.enabled ? 0 : row.width + 30;
      const factor = Math.min(1, .015 * dt);
      row.x += (targetX - row.x) * factor; row.y += (row.targetY - row.y) * factor;
      if (Math.abs(row.x - targetX) < .5) row.x = targetX;
      if (Math.abs(row.y - row.targetY) < .5) row.y = row.targetY;
      const transform = 'translate(' + row.x.toFixed(2) + 'px,' + row.y.toFixed(2) + 'px)';
      if (row.transform !== transform) { row.transform = transform; row.element.style.transform = transform; }
      if (row.height !== heightText) { row.height = heightText; row.element.style.height = heightText; }
      const exiting = row.enabled ? '0' : '1';
      if (row.exiting !== exiting) { row.exiting = exiting; row.element.dataset.exiting = exiting; }
      let color;
      if (staticColor) color = staticColor;
      else if (colorMode === 'Rainbow') {
        const hue = (Math.ceil((time + row.y * 10) / 10) % 360 + 360) % 360;
        color = 'hsl(' + hue + ',100%,70%)';
      } else color = rgbCss(themeColor(colorMode === 'Breathe' ? 0 : row.y, time));
      if (row.color !== color) { row.color = color; row.element.style.color = color; }
      if (!row.enabled && row.time === 0 && row.x > row.width) {
        row.element.remove(); riseArrayRows.delete(row.key); removed = true; invalidateHudLayout();
      }
    }
    if (removed) riseArraySorted = [...riseArrayRows.values()].sort((a, b) => b.width - a.width || a.key.localeCompare(b.key));
    if (!riseArrayFontReady && document.fonts && document.fonts.ready) {
      riseArrayFontReady = true; document.fonts.ready.then(() => { riseArraySignature = ''; });
    }
  }

  let watermarkEl = null;
  let watermarkParts = [];
  let watermarkVisible = null;
  let watermarkPerfColor = '';
  let fpsFrames = 0;
  let fpsStart = 0;
  let fpsValue = 0;
  let watermarkLast = 0;
  let performanceEl = null;
  let performanceElText = '';

  function updateWatermark(now) {
    if (!cfg.watermark) {
      if (watermarkEl && watermarkVisible !== false) {
        watermarkEl.style.display = 'none';
        watermarkVisible = false;
        invalidateHudLayout();
      }
      return;
    }
    if (!watermarkEl || (typeof watermarkEl.isConnected === 'boolean' && !watermarkEl.isConnected)) {
      watermarkEl = ui('div'); watermarkEl.id = 'pe-wm'; watermarkEl.dataset.potUi = '1';
      watermarkEl.setAttribute('aria-label', 'Erbium-Legit');
      watermarkParts = [];
      for (const [index, letter] of Array.from('Erbium-Legit').entries()) {
        const part = ui('span', 'pe-logo-letter', letter); part.dataset.letter = letter;
        part.setAttribute('aria-hidden', 'true'); watermarkEl.appendChild(part);
        watermarkParts.push({ element: part, color: '' });
      }
      performanceEl = null; performanceElText = ''; watermarkVisible = null;
      (document.body || document.documentElement).appendChild(watermarkEl);
      invalidateHudLayout();
    }
    if (watermarkVisible !== true) {
      watermarkEl.style.display = 'block';
      watermarkVisible = true;
      invalidateHudLayout();
    }
    if (cfg.performance) {
      if (!performanceEl || (typeof performanceEl.isConnected === 'boolean' && !performanceEl.isConnected)) {
        performanceEl = ui('span', 'pe-perf'); performanceEl.dataset.potUi = '1'; watermarkEl.appendChild(performanceEl);
        performanceElText = ''; watermarkPerfColor = '';
        invalidateHudLayout();
      }
      const text = fpsValue + ' fps  ' + frameTime.toFixed(1) + ' ms';
      if (performanceElText !== text) {
        performanceElText = text;
        performanceEl.textContent = text;
        invalidateHudLayout();
      }
    } else if (performanceEl) {
      performanceEl.remove(); performanceEl = null; performanceElText = ''; watermarkPerfColor = '';
      invalidateHudLayout();
    }
    styleTheme(watermarkEl);
    for (let index = 0; index < watermarkParts.length; index++) {
      const part = watermarkParts[index];
      const color = rgbCss(themeColor(index * 1.6));
      if (part.color !== color) { part.color = color; part.element.style.color = color; }
    }
    if (performanceEl) {
      const color = rgbCss(themeColor(watermarkParts.length * 1.6));
      if (watermarkPerfColor !== color) { watermarkPerfColor = color; performanceEl.style.color = color; }
    }
  }

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  let riseHudEditor = null;
  const HUD_WIDGETS = [
    { id: 'watermark', element: 'pe-wm', label: 'Watermark', module: 'watermark', prefix: 'hudWatermark' },
    { id: 'array', element: 'pe-list', label: 'ArrayList', module: 'arraylist', prefix: 'hudArray' },
    { id: 'target', element: 'pe-target-hud', label: 'TargetHUD', module: 'targetHud', prefix: 'hudTarget' },
    { id: 'champions', element: 'pe-champions2021', label: 'Champions 2021', module: 'champions2021', prefix: 'hudChampions' },
    { id: 'notifications', element: 'pe-notifs', label: 'Notifications', module: 'notifications', prefix: 'hudNotifications' },
  ];

  function hudWidgetRect(spec) {
    const element = document.getElementById(spec.element);
    if (!element) return null;
    const w = window.innerWidth, h = window.innerHeight;
    let width, height;
    if (spec.id === 'array') {
      const rows = [...riseArrayRows.values()].filter(row => row.enabled);
      width = Math.max(80, ...rows.map(row => row.width)); height = Math.max(18, rows.length * (Number(cfg.arrayFontSize) + 4.5));
    } else if (spec.id === 'champions') {
      const side = typeof champions2021OverlaySide === 'function' ? champions2021OverlaySide() : 256;
      width = side; height = side;
    } else {
      width = element.offsetWidth; height = element.offsetHeight;
    }
    if (spec.id === 'target') {
      const scale = Number(element.style.getPropertyValue('--pe-target-scale')) || 1;
      width *= scale; height *= scale;
    }
    if (spec.id === 'notifications' && !height) { width = 228; height = 48; }
    width = Math.min(Math.max(1, width), Math.max(1, w - 16)); height = Math.min(Math.max(1, height), Math.max(1, h - 16));
    const defaults = {
      watermark: [9, 9], array: [w - width - 15, 15],
      target: [w / 2 + 40, h / 2 + 40], champions: [w / 2 - width / 2, h - 74 - height / 2],
      notifications: cfg.notificationPosition === 'Bottom right' ? [w - width - 15, h - height - 18] : [7.5, 189],
    };
    const normalize = (value, available, fallback) => Number.isFinite(value) && value >= 0 ? 8 + clamp(value, 0, 1) * Math.max(0, available - 16) : fallback;
    let x = normalize(cfg[spec.prefix + 'X'], w - width, defaults[spec.id][0]);
    let y = normalize(cfg[spec.prefix + 'Y'], h - height, defaults[spec.id][1]);
    return { x: clamp(x, 8, Math.max(8, w - width - 8)), y: clamp(y, 8, Math.max(8, h - height - 8)), w: width, h: height };
  }

  function updateHudLayout(force = false) {
    const winW = window.innerWidth, winH = window.innerHeight;
    if (!force && !riseHudEditor && !hudLayoutDirty && winW === hudLayoutWidth && winH === hudLayoutHeight) return;
    hudLayoutWidth = winW; hudLayoutHeight = winH; hudLayoutDirty = false;
    for (const spec of HUD_WIDGETS) {
      const rect = hudWidgetRect(spec), element = document.getElementById(spec.element);
      if (!rect || !element) continue;
      let cache = hudLayoutCache.get(spec.id);
      if (!cache) { cache = {}; hudLayoutCache.set(spec.id, cache); }
      const targetX = spec.id === 'target' ? (rect.w - element.offsetWidth) / 2 : 0;
      const targetY = spec.id === 'target' ? (rect.h - element.offsetHeight) / 2 : 0;
      const left = (rect.x + targetX) + 'px', top = (rect.y + targetY) + 'px';
      const fresh = cache.element !== element;
      if (fresh || cache.left !== left || cache.top !== top) {
        if (fresh) { element.style.right = 'auto'; element.style.bottom = 'auto'; }
        element.style.left = left; element.style.top = top;
        cache.element = element; cache.left = left; cache.top = top;
      }
      if (spec.id === 'array') {
        const width = rect.w + 'px';
        if (fresh || cache.width !== width) { element.style.width = width; cache.width = width; }
      }
      const handle = riseHudEditor && riseHudEditor.handles.get(spec.id);
      if (handle) {
        const selected = riseHudEditor.selected === spec.id ? '1' : '0';
        const enabled = cfg[spec.module] ? '1' : '0';
        if (cache.handle !== handle) {
          cache.handle = handle;
          handle.style.left = rect.x + 'px'; handle.style.top = rect.y + 'px';
          handle.style.width = rect.w + 'px'; handle.style.height = rect.h + 'px';
          handle.dataset.selected = selected; handle.dataset.enabled = enabled;
          cache.handleLeft = rect.x + 'px'; cache.handleTop = rect.y + 'px';
          cache.handleWidth = rect.w + 'px'; cache.handleHeight = rect.h + 'px';
          cache.handleSelected = selected; cache.handleEnabled = enabled;
        } else {
          if (cache.handleLeft !== rect.x + 'px') { cache.handleLeft = rect.x + 'px'; handle.style.left = cache.handleLeft; }
          if (cache.handleTop !== rect.y + 'px') { cache.handleTop = rect.y + 'px'; handle.style.top = cache.handleTop; }
          if (cache.handleWidth !== rect.w + 'px') { cache.handleWidth = rect.w + 'px'; handle.style.width = cache.handleWidth; }
          if (cache.handleHeight !== rect.h + 'px') { cache.handleHeight = rect.h + 'px'; handle.style.height = cache.handleHeight; }
          if (cache.handleSelected !== selected) { cache.handleSelected = selected; handle.dataset.selected = selected; }
          if (cache.handleEnabled !== enabled) { cache.handleEnabled = enabled; handle.dataset.enabled = enabled; }
        }
      }
    }
  }

  function setHudPosition(spec, x, y, rect) {
    const coordinate = (position, available) => available > 0 ? clamp((position - 8) / available, 0, 1) : 0;
    cfg[spec.prefix + 'X'] = coordinate(x, window.innerWidth - rect.w - 16);
    cfg[spec.prefix + 'Y'] = coordinate(y, window.innerHeight - rect.h - 16);
  }

  function snapHudPosition(spec, x, y, rect) {
    const axes = [[], []], w = window.innerWidth, h = window.innerHeight;
    axes[0].push(8, w / 2, w - 8); axes[1].push(8, h / 2, h - 8);
    for (const other of HUD_WIDGETS) {
      if (other === spec) continue;
      const box = hudWidgetRect(other); if (!box) continue;
      axes[0].push(box.x, box.x + box.w, box.x - 8, box.x + box.w + 8);
      axes[1].push(box.y, box.y + box.h, box.y - 8, box.y + box.h + 8);
    }
    const lines = [null, null], values = [x, y], sizes = [rect.w, rect.h];
    if (cfg.hudSnapping) for (let axis = 0; axis < 2; axis++) {
      let nearest = 5;
      for (const line of axes[axis]) for (const offset of [0, sizes[axis] / 2, sizes[axis]]) {
        const distance = Math.abs(values[axis] + offset - line);
        if (distance < nearest) { nearest = distance; lines[axis] = { line, value: line - offset }; }
      }
      if (lines[axis]) values[axis] = lines[axis].value;
    }
    if (riseHudEditor) for (let axis = 0; axis < 2; axis++) {
      const line = riseHudEditor.guides[axis]; line.hidden = !lines[axis];
      if (lines[axis]) line.style[axis ? 'top' : 'left'] = lines[axis].line + 'px';
    }
    return { x: values[0], y: values[1] };
  }

  function closeHudEditor(commit = true) {
    const editor = riseHudEditor; if (!editor) return;
    if (!commit) Object.assign(cfg, editor.snapshot);
    cancelAnimationFrame(editor.frame); editor.element.remove();
    if (editor.noticePreview) editor.noticePreview.remove();
    riseHudEditor = null; clearTargetHud(); cfg.panel = editor.panel;
    if (!cfg.notifications) clearRiseNotifications();
    invalidateHudLayout();
    updateWatermark(); updateArrayList(); updateHudLayout(true);
    if (editor.panel) setPanelVisible(true);
    syncChecks(); if (commit) save();
  }

  function openHudEditor() {
    if (riseHudEditor) return;
    injectUiCss(); capturing = null; closeRiseDialog();
    const element = ui('div'); element.id = 'pe-hud-editor'; element.dataset.potUi = '1';
    element.setAttribute('role', 'dialog'); element.setAttribute('aria-modal', 'true'); localAttr(element, 'aria-label', 'HUD Editor');
    const snapshot = {};
    for (const spec of HUD_WIDGETS) for (const key of [spec.prefix + 'X', spec.prefix + 'Y', spec.module]) snapshot[key] = cfg[key];
    snapshot.hudSnapping = cfg.hudSnapping;
    const panel = cfg.panel; cfg.panel = false; setPanelVisible(false);
    const toolbar = ui('div', 'pe-editor-toolbar'), title = ui('span', 'pe-editor-title', 'HUD Editor');
    const button = (label, glyph, action) => {
      const control = ui('button', 'pe-editor-action', glyph); control.type = 'button';
      localAttr(control, 'title', label); localAttr(control, 'aria-label', label); control.addEventListener('click', action); return control;
    };
    const snap = button('Snapping', '\u2316', () => { cfg.hudSnapping = !cfg.hudSnapping; snap.setAttribute('aria-pressed', String(cfg.hudSnapping)); });
    snap.setAttribute('aria-pressed', String(cfg.hudSnapping));
    toolbar.append(title, snap, button('Reset selected', '\u21bb', () => resetHudPositions(false)),
      button('Reset all positions', '\u27f2', () => resetHudPositions(true)),
      button('Cancel', '\u00d7', () => closeHudEditor(false)), button('Save', '\u2713', () => closeHudEditor(true)));
    const toggles = ui('div', 'pe-editor-toggles');
    const guides = [ui('i', 'pe-editor-guide pe-editor-guide-x'), ui('i', 'pe-editor-guide pe-editor-guide-y')];
    for (const guide of guides) guide.hidden = true;
    const editor = { element, handles: new Map(), guides, snapshot, panel, selected: 'watermark', frame: 0, drag: null };
    riseHudEditor = editor;
    for (const spec of HUD_WIDGETS) {
      const handle = ui('button', 'pe-editor-handle'); handle.type = 'button'; handle.dataset.widget = spec.id;
      localAttr(handle, 'aria-label', message('Move {module}', { module: message(spec.label) }));
      handle.appendChild(ui('span', 'pe-editor-widget-label', spec.label)); editor.handles.set(spec.id, handle);
      handle.addEventListener('focus', () => { editor.selected = spec.id; updateHudLayout(); });
      handle.addEventListener('pointerdown', event => {
        if (event.button !== 0) return; event.preventDefault(); handle.focus();
        const rect = hudWidgetRect(spec); editor.selected = spec.id;
        editor.drag = { spec, x: event.clientX - rect.x, y: event.clientY - rect.y, pointer: event.pointerId };
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener('pointermove', event => {
        const drag = editor.drag; if (!drag || drag.spec !== spec || drag.pointer !== event.pointerId) return;
        const rect = hudWidgetRect(spec), point = snapHudPosition(spec, event.clientX - drag.x, event.clientY - drag.y, rect);
        setHudPosition(spec, point.x, point.y, rect); updateHudLayout();
      });
      const release = () => { editor.drag = null; guides.forEach(guide => { guide.hidden = true; }); };
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(type, release);
      element.appendChild(handle);
      const label = ui('label', 'pe-editor-module'), input = ui('input'); input.type = 'checkbox'; input.checked = !!cfg[spec.module];
      input.dataset.hudModule = spec.module; input.addEventListener('change', () => { cfg[spec.module] = input.checked; });
      label.append(input, ui('span', '', spec.label)); toggles.appendChild(label);
    }
    element.append(...guides, toolbar, toggles); (document.body || document.documentElement).appendChild(element);
    const notice = ensureNotifRoot();
    if (!notice.children.length) {
      const box = ui('div', 'pe-rise-notice'), icon = ui('div', 'pe-notice-icon', 'i'), copy = ui('div', 'pe-notice-copy');
      icon.style.fontFamily = 'Arial,sans-serif'; icon.setAttribute('aria-hidden', 'true');
      copy.append(ui('div', 'pe-notice-title', 'Erbium-Legit'), ui('div', 'pe-notice-message', 'Notification preview')); box.append(icon, copy);
      notice.appendChild(box); editor.noticePreview = box;
    }
    styleTheme(element);
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel']) {
      element.addEventListener(type, event => { event.stopPropagation(); if (type === 'contextmenu' || type === 'wheel') event.preventDefault(); }, { passive: false });
    }
    const tick = now => {
      if (riseHudEditor !== editor) return;
      updateWatermark(now); updateArrayList(now); updateTargetHud(now); updateChampions2021(now); updateHudLayout();
      editor.frame = requestAnimationFrame(tick);
    };
    tick(performance.now()); toolbar.querySelector('button').focus();
  }

  function resetHudPositions(all) {
    if (!riseHudEditor) return;
    for (const spec of HUD_WIDGETS) if (all || riseHudEditor.selected === spec.id) cfg[spec.prefix + 'X'] = cfg[spec.prefix + 'Y'] = -1;
    updateHudLayout();
  }

  function onHudEditorKey(event) {
    event.stopImmediatePropagation();
    if (event.code === 'Escape' || event.code === 'F8') { event.preventDefault(); closeHudEditor(event.code === 'F8'); return; }
    const editor = riseHudEditor;
    if (event.code === 'Tab') {
      const controls = [...editor.element.querySelectorAll('button,input')];
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      return;
    }
    const focused = document.activeElement;
    if (focused && !focused.classList.contains('pe-editor-handle')) return;
    const spec = HUD_WIDGETS.find(item => item.id === editor.selected), rect = spec && hudWidgetRect(spec);
    if (!rect) return;
    const delta = event.shiftKey ? 10 : 1, moves = { ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta] };
    if (moves[event.code]) {
      event.preventDefault(); const move = moves[event.code]; setHudPosition(spec, rect.x + move[0], rect.y + move[1], rect); updateHudLayout();
    }
    if (event.code === 'Home') { event.preventDefault(); resetHudPositions(false); }
  }
