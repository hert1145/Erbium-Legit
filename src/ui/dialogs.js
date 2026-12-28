  function riseIconButton(label, symbol, action) {
    const button = ui('button', 'pe-icon-button', symbol); button.type = 'button';
    localAttr(button, 'title', label); localAttr(button, 'aria-label', label); button.addEventListener('click', action); return button;
  }
  function riseAction(label, action) {
    const button = ui('button', 'pe-action', label); button.type = 'button'; button.addEventListener('click', action); return button;
  }
  function riseDialogOpen() { return !!riseDialog; }
  function closeRiseDialog() {
    if (!riseDialog) return;
    riseDialog.remove(); riseDialog = null;
    if (riseDialogReturnFocus && riseDialogReturnFocus.isConnected) riseDialogReturnFocus.focus();
  }
  function openRiseDialog(title) {
    closeRiseDialog(); riseDialogReturnFocus = document.activeElement;
    riseDialog = ui('div', 'pe-dialog-shade');
    const box = ui('form', 'pe-dialog'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); localAttr(box, 'aria-label', title);
    box.appendChild(ui('h2', '', title));
    box.addEventListener('submit', event => event.preventDefault());
    riseDialog.addEventListener('pointerdown', event => { if (event.target === riseDialog) closeRiseDialog(); });
    riseDialog.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const fields = [...box.querySelectorAll('button,input,select,textarea')].filter(el => !el.disabled);
      const first = fields[0], last = fields[fields.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    riseDialog.appendChild(box); root.appendChild(riseDialog); return box;
  }
  function openBindingPicker(name) {
    capturing = null; captureModifier = null; rebuildBinds();
    const module = moduleEntries().find(item => item.key === name); if (!module) return;
    const box = openRiseDialog(message('Bind {module}', { module: message(module.label) })), current = (cfg.keys[name] || '').split('+');
    const code = current.pop(), modifiers = ui('div', 'pe-modifiers'), checks = {};
    for (const modifier of ['Ctrl', 'Alt', 'Shift', 'Meta']) {
      const label = ui('label'), check = ui('input'); check.type = 'checkbox'; check.checked = current.includes(modifier);
      checks[modifier] = check; label.append(check, ui('span', '', modifier)); modifiers.appendChild(label);
    }
    const select = ui('select', 'pe-select'); localAttr(select, 'aria-label', 'Key');
    for (const key of KEY_CODES) { const option = ui('option', '', prettyBinding(key)); option.value = key; select.appendChild(option); }
    select.value = KEY_CODES.includes(code) ? code : 'KeyA';
    const warning = ui('div', 'pe-status');
    const preview = () => {
      const value = Object.keys(checks).filter(key => checks[key].checked).concat(select.value).join('+');
      localText(warning, browserBinding(value) ? 'Browser shortcut' : prettyBinding(value));
      return value;
    };
    select.addEventListener('change', preview); modifiers.addEventListener('change', preview); preview();
    const actions = ui('div', 'pe-dialog-actions');
    const commit = value => { try { setModuleBinding(name, value); closeRiseDialog(); } catch (error) { localText(warning, localError(error)); } };
    actions.append(riseAction('Cancel', closeRiseDialog), riseAction('Clear', () => commit('')), riseAction('Save', () => commit(preview())));
    box.append(modifiers, select, warning, actions); select.focus();
  }

  function buildRisePages(host, navigate) {
    const pages = new Map(), refreshers = [];
    const makePage = (id, title) => {
      const page = ui('section', 'pe-extra-page'); page.dataset.page = id; page.hidden = true;
      page.appendChild(ui('h1', 'pe-page-title', title)); host.appendChild(page); pages.set(id, page); return page;
    };
    const safe = fn => { try { return fn(); } catch (error) { toast(localError(error), 'error'); } };

    const themes = makePage('Themes', 'Themes'), swatches = ui('div', 'pe-swatches'), themeGrid = ui('div', 'pe-theme-grid');
    let colorFilter = null;
    const colors = { RED: [255,50,50], ORANGE: [255,128,50], YELLOW: [255,255,50], LIME: [128,255,50], DARK_GREEN: [50,128,50], AQUA: [50,200,255], DARK_BLUE: [50,100,200], PURPLE: [128,50,255], PINK: [255,128,255], GRAY: [100,100,110] };
    const themeCards = [];
    const filterThemes = () => {
      const before = new Map(themeCards.map(({card}) => [card, card.getBoundingClientRect()]));
      for (const {theme, card} of themeCards) {
        card.hidden = !!colorFilter && !theme.keys.includes(colorFilter);
        if (!card.hidden && card.animate) {
          const old = before.get(card), next = card.getBoundingClientRect();
          const scale = root.getBoundingClientRect().width / 600;
          card.animate([{ opacity: .2, transform: 'translate(' + (old.x - next.x) / scale + 'px,' + (old.y - next.y) / scale + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.22,1,.36,1)' });
        }
      }
      for (const button of swatches.children) button.setAttribute('aria-pressed', String(button.dataset.color === colorFilter));
    };
    for (const [name, color] of Object.entries(colors)) {
      const button = ui('button', 'pe-swatch'); button.type = 'button'; button.dataset.color = name;
      button.style.setProperty('--pe-swatch', rgbCss(color)); localAttr(button, 'title', name.replace(/_/g, ' ')); localAttr(button, 'aria-label', name.replace(/_/g, ' '));
      button.setAttribute('aria-pressed', 'false'); button.addEventListener('click', () => { colorFilter = colorFilter === name ? null : name; filterThemes(); }); swatches.appendChild(button);
    }
    for (const theme of RISE_THEMES) {
      const card = ui('button', 'pe-theme-card'); card.type = 'button'; card.dataset.theme = theme.id;
      const preview = ui('span', 'pe-theme-preview'); preview.style.background = theme.rainbow ? 'linear-gradient(110deg,#ff7777,#88ff77,#7799ff)' : 'linear-gradient(110deg,' + theme.colors.map(rgbCss).join(',') + ')';
      card.append(preview, ui('span', 'pe-theme-name', message('{name}', { name: theme.name }))); card.addEventListener('click', () => setRiseTheme(theme.id));
      themeGrid.appendChild(card); themeCards.push({theme, card});
    }
    const paintThemes = () => { for (const {theme, card} of themeCards) card.setAttribute('aria-pressed', String(cfg.theme === theme.id)); };
    themes.append(swatches, themeGrid); paintThemes(); refreshers.push(reason => { if (reason === 'theme' || reason === 'show') paintThemes(); });

    const configs = makePage('Configs', 'Configurations'), configTools = ui('div', 'pe-page-tools');
    const autoSave = ui('button', 'pe-interface-option pe-toggle'); autoSave.type = 'button'; autoSave.dataset.configAutosave = '1';
    autoSave.append(ui('span', '', 'Auto-save configuration'), ui('span', 'pe-dot'));
    autoSave.addEventListener('click', () => { cfg.configAutoSave = !cfg.configAutoSave; save(); paintAutoSave(); });
    const autoSaveStatus = ui('div', 'pe-status pe-autosave-status'); autoSaveStatus.setAttribute('role', 'status');
    const paintAutoSave = () => {
      autoSave.setAttribute('aria-pressed', String(!!cfg.configAutoSave));
      const state = !cfg.configAutoSave ? 'off' : profileAutoSaveState;
      const profile = profileStore.profiles.find(item => item.id === profileStore.activeId);
      const labels = { off: 'Automatic save off', local: 'Current settings saved locally', pending: 'Saving {name}...', saved: 'Saved {name}', error: 'Automatic save failed' };
      localText(autoSaveStatus, message(labels[state] || labels.local, { name: profile ? profile.name : '' }));
      autoSaveStatus.dataset.state = state;
    };
    refreshers.push(reason => { if (['profiles', 'show', 'language', 'autosave'].includes(reason)) paintAutoSave(); });
    const configSearch = ui('input', 'pe-input'); configSearch.type = 'search'; localAttr(configSearch, 'placeholder', 'Search configurations'); localAttr(configSearch, 'aria-label', 'Search configurations');
    const file = ui('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
    const configGrid = ui('div', 'pe-config-grid'), configEmpty = ui('div', 'pe-empty', 'No configurations'), pager = ui('div', 'pe-pager');
    let configPage = 0;
    const editName = profile => {
      const box = openRiseDialog(profile ? 'Rename configuration' : 'New configuration');
      const input = ui('input', 'pe-input'); input.maxLength = 48; input.value = profile ? profile.name : ''; localAttr(input, 'placeholder', 'Name'); localAttr(input, 'aria-label', 'Configuration name');
      const status = ui('div', 'pe-status'), actions = ui('div', 'pe-dialog-actions');
      const commit = () => { try { if (!flushProfileAutoSave()) throw new Error('Automatic save failed'); const saved = storeProfile(input.value, profile ? profileStore.profiles.find(item => item.id === profile.id).settings : snapshotSettings(), profile && profile.id); if (!profile) loadProfile(saved.id); closeRiseDialog(); } catch (error) { localText(status, localError(error)); } };
      box.addEventListener('submit', commit); actions.append(riseAction('Cancel', closeRiseDialog), riseAction('Save', commit)); box.append(input, status, actions); input.focus();
    };
    const confirmDelete = profile => {
      const box = openRiseDialog('Delete configuration'), actions = ui('div', 'pe-dialog-actions');
      box.appendChild(ui('p', 'pe-status', message('{name}', { name: profile.name })));
      actions.append(riseAction('Cancel', closeRiseDialog), riseAction('Delete', () => safe(() => {
        deleteProfile(profile.id); closeRiseDialog();
      }))); box.appendChild(actions); actions.lastChild.focus();
    };
    const renderConfigs = () => {
      const query = configSearch.value.trim().toLowerCase();
      const profiles = profileStore.profiles.filter(profile => profile.name.toLowerCase().includes(query));
      const total = Math.max(1, Math.ceil(profiles.length / 6)); configPage = clamp(configPage, 0, total - 1);
      configGrid.replaceChildren(); configEmpty.hidden = profiles.length > 0;
      for (const profile of profiles.slice(configPage * 6, configPage * 6 + 6)) {
        const card = ui('article', 'pe-config-card'); card.dataset.profile = profile.id; card.dataset.active = profileStore.activeId === profile.id ? '1' : '0';
        const load = ui('button', 'pe-config-load'); load.type = 'button'; load.title = profile.name;
        const title = ui('span', 'pe-config-name', message('{name}', { name: profile.name })), date = new Date(profile.updatedAt);
        load.append(title, ui('span', 'pe-config-date', Number.isNaN(+date) ? 'Local' : date.toLocaleDateString(cfg.chinese ? 'zh-CN' : 'en-US')), ui('span', 'pe-config-state', profileStore.activeId === profile.id ? 'Loaded' : 'Load'));
        load.addEventListener('click', () => safe(() => { loadProfile(profile.id); toast(message('Loaded {name}', { name: profile.name }), 'success'); }));
        const actions = ui('div', 'pe-config-actions');
        actions.append(riseIconButton(message('Update {name}', { name: profile.name }), '\u21bb', () => safe(() => { storeProfile(profile.name, snapshotSettings(), profile.id); toast('Configuration updated', 'success'); })),
          riseIconButton(message('Rename {name}', { name: profile.name }), '\u270e', () => editName(profile)),
          riseIconButton(message('Export {name}', { name: profile.name }), '\u2193', () => safe(() => downloadProfile(profile))),
          riseIconButton(message('Delete {name}', { name: profile.name }), '\u00d7', () => confirmDelete(profile)));
        card.append(load, actions); configGrid.appendChild(card);
      }
      previous.disabled = configPage === 0; next.disabled = configPage >= total - 1; pageLabel.textContent = (configPage + 1) + ' / ' + total;
    };
    const previous = riseIconButton('Previous page', '\u2039', () => { configPage--; renderConfigs(); });
    const next = riseIconButton('Next page', '\u203a', () => { configPage++; renderConfigs(); }); const pageLabel = ui('span');
    pager.append(previous, pageLabel, next);
    configTools.append(riseIconButton('New configuration', '+', () => editName()), riseIconButton('Import configuration', '\u2191', () => file.click()), riseIconButton('Export current configuration', '\u2193', () => safe(() => downloadProfile())));
    file.addEventListener('change', async () => {
      const selected = file.files[0]; if (!selected) return;
      try { if (selected.size > 2097152) throw new Error('Maximum file size is 2 MB'); const profile = importProfile(await selected.text(), selected.name.replace(/\.json$/i, '')); toast(message('Imported {name}', { name: profile.name }), 'success'); }
      catch (error) { toast(localError(error), 'error'); } finally { file.value = ''; }
    });
    configSearch.addEventListener('input', () => { configPage = 0; renderConfigs(); });
    configs.append(configTools, autoSave, autoSaveStatus, configSearch, file, configGrid, configEmpty, pager); renderConfigs(); paintAutoSave();
    refreshers.push(reason => { if (['profiles', 'show', 'language'].includes(reason)) renderConfigs(); });

    const bindings = makePage('Bindings', 'Key bindings'), bindingTools = ui('div', 'pe-page-tools'); bindings.dataset.key = 'binds';
    const focus = riseAction('Focus mode', () => toggleKeyboardFocus()), search = ui('input', 'pe-input');
    search.type = 'search'; localAttr(search, 'placeholder', 'Search bindings'); localAttr(search, 'aria-label', 'Search bindings');
    const list = ui('div', 'pe-bind-list'); list.id = 'pe-binds';
    search.addEventListener('input', () => { list.dataset.filter = search.value.trim().toLowerCase(); rebuildBinds(); });
    bindingTools.append(focus);
    if (window.top !== window) {
      const standalone = ui('a', 'pe-action', 'Open game tab'); standalone.href = location.href;
      standalone.target = '_blank'; standalone.rel = 'noopener noreferrer'; bindingTools.appendChild(standalone);
    }
    bindings.append(bindingTools, search, list);
    refreshers.push(reason => { if (['focus', 'show', 'language'].includes(reason)) localText(focus, document.fullscreenElement ? 'Exit focus mode' : 'Focus mode'); });

    const settings = makePage('Interface', 'Interface');
    const editorAction = riseAction('Edit HUD', openHudEditor); editorAction.dataset.hudEditor = '1';
    settings.appendChild(editorAction);
    const option = (key, label, type, values) => {
      const row = ui(type === 'toggle' ? 'button' : 'label', 'pe-interface-option'); row.dataset.setting = key;
      row.appendChild(ui('span', '', label));
      let input;
      if (type === 'toggle') {
        row.type = 'button'; row.classList.add('pe-toggle'); row.appendChild(ui('span', 'pe-dot'));
        row.addEventListener('click', () => { cfg[key] = !cfg[key]; save(); if (key === 'notifications' && !cfg.notifications) clearRiseNotifications(); refresh(); });
      } else {
        input = ui(type === 'select' ? 'select' : 'input', type === 'select' ? 'pe-select' : 'pe-option-range'); localAttr(input, 'aria-label', label);
        if (type === 'select') for (const value of values) { const choice = ui('option', '', value); choice.value = value; input.appendChild(choice); }
        else { input.type = 'range'; input.min = values[0]; input.max = values[1]; input.step = values[2]; }
        input.addEventListener('input', () => { cfg[key] = type === 'select' ? input.value : Number(input.value); save(); refresh(); }); row.appendChild(input);
      }
      const value = type === 'range' ? ui('output') : null; if (value) row.appendChild(value);
      const refresh = () => { if (type === 'toggle') row.setAttribute('aria-pressed', String(!!cfg[key])); else input.value = cfg[key]; if (value) value.textContent = cfg[key]; };
      refresh(); refreshers.push(refresh); return row;
    };
    settings.appendChild(ui('h2', 'pe-section-title', 'ArrayList'));
    for (const [key, label] of [['arrayBackground','Background'],['arraySidebar','Sidebar'],['arrayGlow','Bloom'],['arrayShadow','Text shadow'],['arrayTags','Tags']]) settings.appendChild(option(key, label, 'toggle'));
    settings.append(option('arrayFontSize','Font size','range',[11,22,.5]), option('arrayFilter','Filter','select', CONFIG_ENUMS.arrayFilter), option('arrayColorMode','Color mode','select', CONFIG_ENUMS.arrayColorMode));
    settings.appendChild(ui('h2', 'pe-section-title', 'Notifications'));
    settings.append(option('notifications','Notifications','toggle'), option('notificationDuration','Duration (ms)','range',[800,6000,100]), option('notificationPosition','Position','select',CONFIG_ENUMS.notificationPosition), riseAction('Preview notification', () => riseNotify('Erbium-Legit', 'Notification preview', 'success')));
    risePageRefresh = reason => { for (const refresh of refreshers) refresh(reason); };
    return { show(id) { for (const [name, page] of pages) page.hidden = name !== id; risePageRefresh('show'); }, has: id => pages.has(id) };
  }

  let panelCloseTimer = null;
  let panelSearch = null;
  let panelAccentPaint = null;
  let panelAccentTime = 0;

  function updatePanelAccents(now) {
    if (!cfg.panel || !panelAccentPaint || now - panelAccentTime < 32) return;
    panelAccentTime = now;
    panelAccentPaint(Date.now());
  }

  function updatePanelLayout(center) {
    const scale = Math.min(Math.max(.8, Math.min(2, Number(cfg.guiScale) || 1)),
      Math.max(.1, (window.innerWidth - 16) / 600), Math.max(.1, (window.innerHeight - 16) / 450));
    panelScale = cfg.guiScale;
    root.style.transform = 'scale(' + scale + ')';
    const width = 600 * scale, height = 450 * scale;
    const left = center ? (window.innerWidth - width) / 2 : parseFloat(root.style.left) || 0;
    const top = center ? (window.innerHeight - height) / 2 : parseFloat(root.style.top) || 0;
    root.style.left = Math.max(8, Math.min(left, window.innerWidth - width - 8)) + 'px';
    root.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px';
  }

  function setPanelVisible(on) {
    clearTimeout(panelCloseTimer);
    if (on) {
      root.style.display = 'block';
      root.classList.remove('pe-closing');
      updatePanelLayout(false);
      // Commit the hidden start state so the opening animation also runs on first mount.
      void root.offsetWidth;
      root.classList.add('pe-visible');
      if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    } else {
      capturing = null;
      closeRiseDialog();
      if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
      rebuildBinds();
      root.classList.remove('pe-visible');
      root.classList.add('pe-closing');
      panelCloseTimer = setTimeout(() => {
        root.style.display = 'none';
        root.classList.remove('pe-closing');
      }, 300);
    }
  }

