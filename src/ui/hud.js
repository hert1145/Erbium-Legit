  const riseArrayRows = new Map();
  let riseArraySignature = '', riseArrayLast = 0, riseArrayFontReady = false;
  function updateArrayList(now = performance.now()) {
    let host = document.getElementById('pe-list');
    if (!host) {
      host = ui('div'); host.id = 'pe-list'; host.dataset.potUi = '1';
      host.lang = cfg.chinese ? 'zh-CN' : 'en';
      localAttr(host, 'aria-label', 'Enabled modules'); (document.body || document.documentElement).appendChild(host);
    }
    host.style.display = cfg.arraylist ? 'block' : 'none';
    if (!cfg.arraylist) { riseArrayLast = now; return; }
    styleTheme(host);
    host.style.fontSize = cfg.arrayFontSize + 'px';
    host.dataset.background = cfg.arrayBackground ? '1' : '0'; host.dataset.sidebar = cfg.arraySidebar ? '1' : '0';
    host.dataset.glow = cfg.arrayGlow ? '1' : '0'; host.dataset.shadow = cfg.arrayShadow ? '1' : '0';
    const modules = moduleEntries().filter(item => item.key !== 'panel' && item.key !== 'arraylist' &&
      (cfg.arrayFilter !== 'Exclude render' || item.cat !== 'Render') && (cfg.arrayFilter !== 'Only bound' || cfg.keys[item.key]));
    const tags = {};
    const signature = JSON.stringify([modules.map(item => [item.key, !!cfg[item.key], cfg.arrayTags && tags[item.key] ? cfg[tags[item.key]] : '']), cfg.arrayFontSize, cfg.arrayTags, cfg.chinese]);
    if (signature !== riseArraySignature) {
      riseArraySignature = signature;
      const enabled = new Set();
      for (const item of modules) {
        if (!cfg[item.key]) continue;
        enabled.add(item.key);
        let row = riseArrayRows.get(item.key);
        if (!row) {
          const element = ui('div', 'pe-arow'); element.dataset.module = item.key;
          const name = ui('span', 'pe-array-name', item.label), tag = ui('span', 'pe-array-tag');
          element.append(name, tag); host.appendChild(element);
          row = { element, name, tag, key: item.key, x: 400, y: 0, targetY: 0, width: 100, time: 0, enabled: true };
          riseArrayRows.set(item.key, row);
        }
        localText(row.name, item.label);
        row.tag.textContent = cfg.arrayTags && tags[item.key] ? translate(String(cfg[tags[item.key]])) : '';
        row.enabled = true;
        row.width = row.element.getBoundingClientRect().width;
      }
      for (const row of riseArrayRows.values()) row.enabled = enabled.has(row.key);
    }
    const rows = [...riseArrayRows.values()].sort((a, b) => b.width - a.width || a.key.localeCompare(b.key));
    const dt = riseArrayLast ? clamp(now - riseArrayLast, 0, 100) : 16;
    riseArrayLast = now;
    const spacing = Number(cfg.arrayFontSize) + 4.5;
    let y = 0;
    for (const row of rows) {
      row.time = clamp(row.time + (row.enabled ? dt : -dt), 0, 1000);
      row.targetY = y;
      if (row.enabled) y += spacing;
      const targetX = row.enabled ? 0 : row.width + 30;
      const factor = Math.min(1, .015 * dt);
      row.x += (targetX - row.x) * factor; row.y += (row.targetY - row.y) * factor;
      if (Math.abs(row.x - targetX) < .5) row.x = targetX;
      if (Math.abs(row.y - row.targetY) < .5) row.y = row.targetY;
      row.element.style.transform = 'translate(' + row.x.toFixed(2) + 'px,' + row.y.toFixed(2) + 'px)';
      row.element.style.height = spacing + 'px'; row.element.dataset.exiting = row.enabled ? '0' : '1';
      const time = Date.now();
      let color = cfg.arrayColorMode === 'Static' ? activeTheme().colors[0] || themeColor(0, time) : themeColor(cfg.arrayColorMode === 'Breathe' ? 0 : row.y, time);
      if (cfg.arrayColorMode === 'Rainbow') {
        const hue = (Math.ceil((time + row.y * 10) / 10) % 360 + 360) % 360;
        row.element.style.color = 'hsl(' + hue + ',100%,70%)';
      } else row.element.style.color = rgbCss(color);
      if (!row.enabled && row.time === 0 && row.x > row.width) { row.element.remove(); riseArrayRows.delete(row.key); }
    }
    if (!riseArrayFontReady && document.fonts && document.fonts.ready) {
      riseArrayFontReady = true; document.fonts.ready.then(() => { riseArraySignature = ''; });
    }
  }

  let watermarkEl = null;
  let fpsFrames = 0;
  let fpsStart = 0;
  let fpsValue = 0;
  let watermarkLast = 0;
  let performanceEl = null;

  function updateWatermark(now) {
    if (!cfg.watermark) {
      if (watermarkEl) watermarkEl.style.display = 'none';
      return;
    }
    if (!watermarkEl) {
      watermarkEl = ui('div'); watermarkEl.id = 'pe-wm'; watermarkEl.dataset.potUi = '1';
      watermarkEl.setAttribute('aria-label', 'Erbium-Legit');
      for (const [index, letter] of Array.from('Erbium-Legit').entries()) {
        const part = ui('span', 'pe-logo-letter', letter); part.dataset.letter = letter;
        part.setAttribute('aria-hidden', 'true'); watermarkEl.appendChild(part);
      }
      (document.body || document.documentElement).appendChild(watermarkEl);
    }
    watermarkEl.style.display = 'block';
    if (cfg.performance) {
      if (!performanceEl) { performanceEl = ui('span', 'pe-perf'); performanceEl.dataset.potUi = '1'; watermarkEl.appendChild(performanceEl); }
      performanceEl.textContent = fpsValue + ' fps  ' + frameTime.toFixed(1) + ' ms';
    } else if (performanceEl) {
      performanceEl.remove(); performanceEl = null;
    }
    styleTheme(watermarkEl);
    for (const [index, part] of [...watermarkEl.children].entries()) part.style.color = rgbCss(themeColor(index * 1.6));
  }

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  let riseHudEditor = null;
  const HUD_WIDGETS = [
    { id: 'watermark', element: 'pe-wm', label: 'Watermark', module: 'watermark', prefix: 'hudWatermark' },
    { id: 'array', element: 'pe-list', label: 'ArrayList', module: 'arraylist', prefix: 'hudArray' },
    { id: 'target', element: 'pe-target-hud', label: 'TargetHUD', module: 'targetHud', prefix: 'hudTarget' },
    { id: 'notifications', element: 'pe-notifs', label: 'Notifications', module: 'notifications', prefix: 'hudNotifications' },
  ];

  function hudWidgetRect(spec) {
    const element = document.getElementById(spec.element);
    if (!element) return null;
    const w = window.innerWidth, h = window.innerHeight;
    let width = element.offsetWidth, height = element.offsetHeight;
    if (spec.id === 'array') {
      const rows = [...riseArrayRows.values()].filter(row => row.enabled);
      width = Math.max(80, ...rows.map(row => row.width)); height = Math.max(18, rows.length * (Number(cfg.arrayFontSize) + 4.5));
    }
    if (spec.id === 'target') {
      const scale = Number(element.style.getPropertyValue('--pe-target-scale')) || 1;
      width *= scale; height *= scale;
    }
    if (spec.id === 'notifications' && !height) { width = 228; height = 48; }
    width = Math.min(Math.max(1, width), Math.max(1, w - 16)); height = Math.min(Math.max(1, height), Math.max(1, h - 16));
    const defaults = {
      watermark: [9, 9], array: [w - width - 15, 15],
      target: [w / 2 + 40, h / 2 + 40], notifications: cfg.notificationPosition === 'Bottom right' ? [w - width - 15, h - height - 18] : [7.5, 189],
    };
    const normalize = (value, available, fallback) => Number.isFinite(value) && value >= 0 ? 8 + clamp(value, 0, 1) * Math.max(0, available - 16) : fallback;
    let x = normalize(cfg[spec.prefix + 'X'], w - width, defaults[spec.id][0]);
    let y = normalize(cfg[spec.prefix + 'Y'], h - height, defaults[spec.id][1]);
    return { x: clamp(x, 8, Math.max(8, w - width - 8)), y: clamp(y, 8, Math.max(8, h - height - 8)), w: width, h: height };
  }

  function updateHudLayout() {
    for (const spec of HUD_WIDGETS) {
      const rect = hudWidgetRect(spec), element = document.getElementById(spec.element);
      if (!rect || !element) continue;
      const targetX = spec.id === 'target' ? (rect.w - element.offsetWidth) / 2 : 0;
      const targetY = spec.id === 'target' ? (rect.h - element.offsetHeight) / 2 : 0;
      element.style.left = (rect.x + targetX) + 'px';
      element.style.top = (rect.y + targetY) + 'px'; element.style.right = element.style.bottom = 'auto';
      if (spec.id === 'array') element.style.width = rect.w + 'px';
      const handle = riseHudEditor && riseHudEditor.handles.get(spec.id);
      if (handle) {
        Object.assign(handle.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px' });
        handle.dataset.selected = riseHudEditor.selected === spec.id ? '1' : '0';
        handle.dataset.enabled = cfg[spec.module] ? '1' : '0';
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
    updateWatermark(); updateArrayList(); updateHudLayout();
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
      updateWatermark(now); updateArrayList(now); updateTargetHud(now); updateHudLayout();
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
