  function rebuildBinds() {
    for (const button of root.querySelectorAll('[data-quick-bind]')) localText(button, prettyBinding(cfg.keys[button.dataset.quickBind]));
    for (const wrap of root.querySelectorAll('.pe-bind-list')) {
      wrap.replaceChildren();
      for (const item of moduleEntries()) {
        if (wrap.dataset.filter && !(bilingualSearch(item.label) + ' ' + bilingualSearch(item.cat)).toLowerCase().includes(wrap.dataset.filter)) continue;
        const row = ui('div', 'pe-bind'); row.dataset.moduleBinding = item.key;
        const label = ui('span', '', item.label);
        const controls = ui('div', 'pe-bind-actions');
        const button = ui('button', '', capturing === item.key ? 'Press key...' : prettyBinding(cfg.keys[item.key]));
        button.type = 'button'; button.dataset.bind = item.key;
        button.dataset.capturing = capturing === item.key ? '1' : '0';
        localAttr(button, 'title', browserBinding(cfg.keys[item.key] || '') ? 'Browser shortcut; use picker or Focus mode' : 'Record key binding');
        button.dataset.browserKey = browserBinding(cfg.keys[item.key] || '') ? '1' : '0';
        button.addEventListener('click', () => beginBinding(item.key));
        const picker = riseIconButton(message('Select key for {module}', { module: message(item.label) }), '\u2328', () => openBindingPicker(item.key));
        const clear = riseIconButton(message('Clear binding for {module}', { module: message(item.label) }), '\u00d7', () => { try { setModuleBinding(item.key, ''); } catch (error) { toast(localError(error), 'error'); } });
        controls.append(button, picker, clear); row.append(label, controls); wrap.appendChild(row);
      }
    }
  }
  function toggleFeature(name) {
    if (!moduleEntries().some(item => item.key === name)) return;
    if (name === 'panel') { cfg.panel = !cfg.panel; setPanelVisible(cfg.panel); }
    else {
      cfg[name] = !cfg[name];
      if (TOGGLE_SIDE[name]) { try { TOGGLE_SIDE[name](cfg[name]); } catch (error) { toast(localError(error), 'warning'); } }
    }
    save(); syncChecks(); notifyModule(name, !!cfg[name]);
  }
  function onKey(event) {
    if (riseHudEditor) { onHudEditorKey(event); return; }
    const field = event.target && (event.target.closest && event.target.closest('input,textarea,select,[contenteditable="true"]'));
    const consume = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (riseDialogOpen()) {
      if (event.code === 'Escape') { consume(); closeRiseDialog(); }
      return;
    }
    if (capturing) {
      consume(); if (event.repeat) return;
      if (event.code === 'Escape') { capturing = null; captureModifier = null; rebuildBinds(); return; }
      if (/^(Shift|Control|Alt|Meta)(Left|Right)$/.test(event.code)) { captureModifier = event.code; return; }
      finishBinding(['Backspace', 'Delete'].includes(event.code) && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey ? '' : bindingFromEvent(event));
      return;
    }
    if (event.code === 'F8' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
      consume(); if (!event.repeat) toggleFeature('panel'); return;
    }
    if (cfg.panel && event.code === 'Escape') { consume(); if (!event.repeat) toggleFeature('panel'); return; }
    if (field) return;
    const binding = bindingFromEvent(event);
    const item = moduleEntries().find(item => cfg.keys[item.key] && cfg.keys[item.key] === binding);
    if (item && (!cfg.panel || item.key === 'panel')) {
      consume(); if (!event.repeat && !heldBindingCodes.has(event.code)) { heldBindingCodes.add(event.code); toggleFeature(item.key); } return;
    }
    if (cfg.panel) {
      if (root.contains(event.target) && event.target.closest('button') && ['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.key)) return;
      if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key && event.key.length === 1 && panelSearch) {
        consume(); panelSearch(event.key);
      }
    }
  }
  function onKeyUp(event) {
    heldBindingCodes.delete(event.code);
    if (capturing && captureModifier === event.code) { event.preventDefault(); event.stopImmediatePropagation(); finishBinding(event.code); }
  }
  function installRiseKeyboard() {
    if (!window.addEventListener) return;
    window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', () => { heldBindingCodes.clear(); captureModifier = null; });
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) {
        keyboardFocusActive = false; if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock();
      }
      if (risePageRefresh) risePageRefresh('focus');
    });
  }
