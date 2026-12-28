  function buildPanel() {
    injectUiCss();
    root.replaceChildren();
    CONTROLS.clear();
    root.setAttribute('role', 'dialog');
    root.lang = cfg.chinese ? 'zh-CN' : 'en';
    localAttr(root, 'aria-label', 'Erbium-Legit ClickGUI');
    const shell = ui('div', 'pe-shell');
    const sidebar = ui('aside', 'pe-sidebar');
    const brand = ui('div', 'pe-brand', 'Erbium-Legit');
    brand.appendChild(ui('small', '', '{{version}}'));
    const nav = ui('nav', 'pe-cats');
    localAttr(nav, 'aria-label', 'Categories');
    sidebar.append(brand, nav);
    const main = ui('main', 'pe-main');
    const scroll = ui('div', 'pe-scroll');
    const searchRow = ui('div', 'pe-search');
    const search = ui('input');
    search.type = 'search'; localAttr(search, 'placeholder', 'Search'); search.spellcheck = false;
    localAttr(search, 'aria-label', 'Search modules');
    searchRow.appendChild(search);
    const mods = ui('div', 'pe-mods');
    const empty = ui('div', 'pe-empty', 'No results');
    empty.hidden = true;
    const pageMask = ui('div', 'pe-page-mask');
    const content = ui('div', 'pe-scroll-content');
    content.append(searchRow, mods, empty); scroll.appendChild(content); main.append(scroll, pageMask);
    const dragHandle = ui('div', 'pe-drag');
    const bloom = ui('div', 'pe-bloom'); bloom.setAttribute('aria-hidden', 'true');
    for (let i = 1; i <= 8; i++) {
      const ring = ui('div', 'pe-bloom-ring'); const radius = i * 75;
      ring.style.cssText = 'left:' + (150 - radius * 1.5) + 'px;top:' + (225 - radius * 1.5) +
        'px;width:' + radius * 2 + 'px;height:' + radius * 2 + 'px';
      bloom.appendChild(ring);
    }
    shell.append(sidebar, main, bloom); root.append(shell, dragHandle);

    let scrollFrame = 0, scrollTarget = 0, scrollValue = 0, scrollLast = 0, wheelStamp = 0, expectedScroll = 0;
    const maxScroll = () => Math.max(0, content.offsetHeight + 21 - scroll.clientHeight);
    const resetScroll = () => {
      cancelAnimationFrame(scrollFrame); scrollFrame = 0; scrollTarget = scrollValue = expectedScroll = 0;
      content.style.transform = ''; scroll.scrollTop = 0;
    };
    const smoothScroll = now => {
      if (!cfg.panel) { resetScroll(); return; }
      const max = maxScroll();
      if (now - wheelStamp >= 50) scrollTarget = clamp(scrollTarget, 0, max);
      scrollValue += (scrollTarget - scrollValue) * (1 - Math.pow(.99, Math.max(0, now - scrollLast)));
      scrollLast = now;
      const bounded = clamp(scrollValue, 0, max);
      scroll.scrollTop = bounded; expectedScroll = scroll.scrollTop;
      content.style.transform = 'translateY(' + (bounded - scrollValue).toFixed(3) + 'px)';
      if (Math.abs(scrollValue - scrollTarget) < .1 && scrollTarget >= 0 && scrollTarget <= max) {
        scroll.scrollTop = scrollTarget; expectedScroll = scroll.scrollTop; content.style.transform = ''; scrollFrame = 0;
      } else scrollFrame = requestAnimationFrame(smoothScroll);
    };
    scroll.addEventListener('wheel', e => {
      if (e.ctrlKey || e.target.closest('textarea')) return;
      e.preventDefault();
      if (!scrollFrame) { scrollValue = scroll.scrollTop; scrollTarget = scrollValue; scrollLast = performance.now(); }
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? scroll.clientHeight : 1);
      scrollTarget = clamp(scrollTarget + delta * .75, -45, maxScroll() + 45);
      wheelStamp = performance.now();
      if (!scrollFrame) scrollFrame = requestAnimationFrame(smoothScroll);
    }, { passive: false });
    scroll.addEventListener('scroll', () => {
      if (!scrollFrame || Math.abs(scroll.scrollTop - expectedScroll) <= 1) return;
      cancelAnimationFrame(scrollFrame); scrollFrame = 0; content.style.transform = '';
    }, { passive: true });

    const children = MODULE_GROUPS;
    const all = new Map(GUI_ITEMS.map(item => [item.key, item]));
    const nested = new Set(Object.values(children).flat());
    const cards = [];
    const catButtons = new Map();
    let activeCat = 'Search';
    let pageTimer = null;
    const fmt = value => String(Number(Number(value).toFixed(4)));
    const setToggle = (item, next) => {
      cfg[item.key] = !!next;
      if (TOGGLE_SIDE[item.key]) {
        try { TOGGLE_SIDE[item.key](!!next); } catch (e) { }
      }
      save(); syncChecks();
      notifyModule(item.key, !!cfg[item.key]);
    };

    function valueControl(item) {
      const kind = item.kind || 'toggle';
      const row = ui(kind === 'toggle' || kind === 'action' ? 'button' : 'label', 'pe-value');
      row.dataset.key = item.key;
      if (item.hint) localAttr(row, 'title', item.hint);
      if (kind === 'action') {
        row.type = 'button';
        row.classList.add('pe-action-row');
        localAttr(row, 'aria-label', item.label);
        row.addEventListener('click', () => {
          if (!item.onClick) return;
          try { item.onClick(); } catch (error) { if (typeof toast === 'function') toast(typeof localError === 'function' ? localError(error) : error.message, 'warning'); }
        });
        row.appendChild(ui('span', 'pe-value-label', item.label));
        return row;
      }
      const label = ui('span', 'pe-value-label', item.label);
      row.appendChild(label);
      if (kind === 'toggle') {
        row.type = 'button'; row.classList.add('pe-toggle'); row.appendChild(ui('span', 'pe-dot'));
        const paint = () => row.setAttribute('aria-pressed', String(!!cfg[item.key]));
        row.addEventListener('click', () => setToggle(item, !cfg[item.key]));
        CONTROLS.set(item.key, paint); paint();
      } else if (kind === 'range') {
        const sliderWrap = ui('span', 'pe-slider');
        const rail = ui('span', 'pe-slider-rail');
        const dot = ui('span', 'pe-slider-dot');
        const slider = ui('input', 'pe-range');
        slider.type = 'range'; slider.min = item.min; slider.max = item.max; slider.step = item.step;
        localAttr(slider, 'aria-label', item.label);
        const number = ui('input', 'pe-number');
        number.type = 'number'; number.min = item.min; number.max = item.max; number.step = item.step;
        localAttr(number, 'aria-label', message('{module} value', { module: message(item.label) }));
        const paint = () => {
          slider.value = cfg[item.key];
          dot.style.left = clamp((Number(cfg[item.key]) - item.min) / (item.max - item.min), 0, 1) * 100 + '%';
          if (document.activeElement !== number) number.value = fmt(cfg[item.key]);
        };
        const apply = value => {
          const numeric = Number(value);
          if (!Number.isFinite(numeric)) { paint(); return; }
          const bounded = Math.max(item.min, Math.min(item.max, numeric));
          cfg[item.key] = Number(Math.max(item.min, Math.min(item.max,
            item.min + Math.round((bounded - item.min) / item.step) * item.step)).toFixed(4));
          save(); paint();
          if (item.key === 'guiScale') updatePanelLayout(false);
          if (item.onChange) { try { item.onChange(); } catch (e) { } }
        };
        slider.addEventListener('input', () => apply(slider.value));
        number.addEventListener('change', () => { apply(number.value); number.value = fmt(cfg[item.key]); });
        number.addEventListener('keydown', e => { if (e.key === 'Enter') number.blur(); });
        sliderWrap.append(rail, dot, slider); row.append(sliderWrap, number);
        if (item.unit && item.unit !== ' /100 deg') row.appendChild(ui('span', 'pe-unit', item.unit));
        CONTROLS.set(item.key, paint); paint();
      } else if (kind === 'select') {
        const options = Array.isArray(item.options) ? item.options : [];
        const field = ui('select', 'pe-select');
        localAttr(field, 'aria-label', item.label); localAttr(field, 'title', item.label);
        for (const option of options) { const node = ui('option', '', option); node.value = option; field.appendChild(node); }
        const paint = () => {
          const current = String(cfg[item.key] == null ? options[0] : cfg[item.key]);
          field.value = options.indexOf(current) >= 0 ? current : options[0];
        };
        field.addEventListener('change', () => {
          if (options.indexOf(field.value) < 0) return;
          cfg[item.key] = field.value;
          save(); paint();
          if (item.onChange) { try { item.onChange(); } catch (e) { } }
        });
        row.appendChild(field); CONTROLS.set(item.key, paint); paint();
      } else if (kind === 'color') {
        const field = ui('input', 'pe-color-input'); field.type = 'color';
        localAttr(field, 'aria-label', item.label); localAttr(field, 'title', item.label);
        const paint = () => { field.value = cfg[item.key]; };
        field.addEventListener('input', () => { cfg[item.key] = field.value.toUpperCase(); save(); });
        row.appendChild(field); CONTROLS.set(item.key, paint); paint();
      } else if (kind === 'text' || kind === 'area') {
        row.classList.add('pe-text-value');
        const field = ui(kind === 'area' ? 'textarea' : 'input', kind === 'area' ? 'pe-area' : 'pe-input');
        if (kind === 'text') field.type = 'text';
        field.value = String(cfg[item.key] || ''); field.spellcheck = false;
        localAttr(field, 'placeholder', item.placeholder || ''); localAttr(field, 'aria-label', item.label);
        field.addEventListener('input', () => { cfg[item.key] = field.value; save(); });
        row.appendChild(field);
        CONTROLS.set(item.key, () => {
          if (document.activeElement !== field) field.value = String(cfg[item.key] || '');
        });
      }
      return row;
    }

    for (const item of GUI_ITEMS) {
      if (nested.has(item.key) || item.kind === 'binds') continue;
      const kind = item.kind || 'toggle';
      const settings = (children[item.key] || []).map(key => all.get(key)).filter(Boolean);
      if (kind === 'range' || kind === 'text' || kind === 'area' || kind === 'select') settings.unshift(item);
      const expandable = settings.length > 0 || kind === 'binds';
      const card = ui('section', 'pe-mod'); card.dataset.module = item.key;
      card.dataset.expanded = '0';
      const header = ui('button', 'pe-mod-head'); header.type = 'button';
      localAttr(header, 'aria-label', item.label);
      if (expandable) header.setAttribute('aria-expanded', 'false');
      if (item.hint) localAttr(header, 'title', item.hint);
      const title = ui('span', 'pe-title-row');
      const name = ui('span', 'pe-mod-name', item.label);
      const cat = ui('span', 'pe-mod-cat', message('({category})', { category: message(item.cat) }));
      title.appendChild(name);
      if (item.experimental) title.appendChild(ui('span', 'pe-experimental', 'Experimental'));
      title.appendChild(cat);
      const description = MODULE_DESCRIPTIONS[item.key] && MODULE_DESCRIPTIONS[item.key][0] || item.hint || item.label;
      const summary = ui('span', 'pe-description', description); localAttr(summary, 'title', description);
      header.append(title, summary);
      card.appendChild(header);
      if (kind === 'toggle') {
        card.classList.add('pe-has-bind');
        const quick = ui('button', 'pe-quick-bind', prettyBinding(cfg.keys[item.key])); quick.type = 'button';
        quick.dataset.quickBind = item.key;
        localAttr(quick, 'title', message('Bind {module}', { module: message(item.label) }));
        localAttr(quick, 'aria-label', message('Bind {module}', { module: message(item.label) }));
        quick.addEventListener('click', () => openBindingPicker(item.key)); card.appendChild(quick);
      }
      const values = ui('div', 'pe-values');
      const inner = ui('div', 'pe-values-inner');
      const pad = ui('div', 'pe-value-pad');
      values.id = 'pe-values-' + item.key; values.inert = true;
      header.setAttribute('aria-controls', values.id);
      for (const setting of settings) pad.appendChild(valueControl(setting));
      values.style.setProperty('--pe-expand-duration', Math.min(450, (38 + settings.length * 14) * 3) + 'ms');
      if (kind === 'binds') {
        const binds = ui('div'); binds.id = 'pe-binds'; binds.dataset.key = 'binds'; pad.appendChild(binds);
      }
      inner.appendChild(pad); values.appendChild(inner); card.appendChild(values);
      const expand = force => {
        if (!expandable) return;
        const open = force == null ? card.dataset.expanded !== '1' : force;
        const duration = Math.min(450, (38 + pad.scrollHeight / 1.5) * 3);
        values.style.setProperty('--pe-expand-duration', duration + 'ms');
        values.style.setProperty('--pe-fade-open', duration / 2 + 'ms');
        values.style.setProperty('--pe-fade-close', duration / 3 + 'ms');
        card.dataset.expanded = open ? '1' : '0';
        header.setAttribute('aria-expanded', String(open)); values.inert = !open;
      };
      header.addEventListener('click', () => {
        if (kind === 'toggle') setToggle(item, !cfg[item.key]);
        else if (kind === 'action') { if (item.onClick) { try { item.onClick(); } catch (e) { } } }
        else expand();
      });
      header.addEventListener('contextmenu', e => { e.preventDefault(); expand(); });
      header.addEventListener('keydown', e => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault(); expand(e.key === 'ArrowRight');
        }
      });
      if (kind === 'toggle') {
        const paint = () => {
          card.dataset.on = cfg[item.key] ? '1' : '0';
          header.setAttribute('aria-pressed', String(!!cfg[item.key]));
        };
        CONTROLS.set(item.key, paint); paint();
      }
      mods.appendChild(card);
      cards.push({ item, card, cat, text: [bilingualSearch(item.label), item.key, bilingualSearch(item.cat), ...settings.map(s => bilingualSearch(s.label) + ' ' + s.key)].join(' ').toLowerCase() });
    }

    let extraPages;
    const filter = () => {
      const extra = extraPages && extraPages.has(activeCat);
      if (extraPages) extraPages.show(activeCat);
      mods.hidden = !!extra; empty.hidden = !!extra;
      searchRow.hidden = activeCat !== 'Search';
      if (extra) { resetScroll(); return; }
      const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let count = 0;
      for (const entry of cards) {
        const visible = (activeCat === 'Search' || activeCat === entry.item.cat) && words.every(w => entry.text.includes(w));
        entry.card.hidden = !visible; entry.cat.hidden = activeCat !== 'Search';
        if (visible) count++;
      }
      empty.hidden = count > 0; resetScroll();
    };
    const showCategory = id => {
      const previous = activeCat;
      activeCat = id;
      if (id !== 'Search') search.value = '';
      for (const [name, button] of catButtons) {
        button.dataset.active = name === id ? '1' : '0';
        button.setAttribute('aria-current', name === id ? 'page' : 'false');
      }
      clearTimeout(pageTimer);
      if (previous !== id) {
        pageMask.classList.remove('pe-page-enter'); void pageMask.offsetWidth; pageMask.classList.add('pe-page-enter');
        pageTimer = setTimeout(filter, 200);
      } else filter();
    };
    extraPages = buildRisePages(content, showCategory);
    const glyphs = { Search: ['U', true], Render: ['g'], Legit: ['a'], Misc: ['c'], Themes: ['U', true], Configs: ['m', true], Bindings: ['f'], Interface: ['g'] };
    for (const id of ['Search', ...GUI_CATS, 'Themes', 'Configs', 'Bindings', 'Interface']) {
      const button = ui('button', 'pe-cat'); button.type = 'button'; button.dataset.cat = id;
      const icon = ui('span', 'pe-icon' + (glyphs[id][1] ? ' pe-icon-alt' : ''), glyphs[id][0]);
      icon.setAttribute('aria-hidden', 'true'); button.append(icon, ui('span', '', id));
      button.addEventListener('click', () => showCategory(id));
      catButtons.set(id, button); nav.appendChild(button);
    }
    search.addEventListener('input', filter);
    panelAccentPaint = time => {
      styleTheme(root);
      const blend = y => themeColor(y, time);
      for (const entry of cards) {
        if (entry.card.hidden) continue;
        const y = entry.card.offsetTop / 7.5;
        entry.card.style.setProperty('--pe-module-accent', 'rgb(' + blend(y, 1).join(',') + ')');
      }
      for (const button of catButtons.values()) {
        if (button.dataset.active !== '1') continue;
        const color = blend((button.offsetTop + root.offsetTop) / 7.5, 1);
        button.style.setProperty('--pe-category-accent', 'rgb(' + color.map(c => Math.floor(c * .7)).join(',') + ')');
        button.style.setProperty('--pe-category-glow', 'rgba(' + color.join(',') + ',.22)');
      }
    };
    panelSearch = text => {
      if (activeCat !== 'Search') { search.value = ''; showCategory('Search'); }
      search.value += text; search.focus(); filter();
    };
    let drag = null;
    dragHandle.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      const rect = root.getBoundingClientRect();
      drag = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      dragHandle.setPointerCapture(e.pointerId);
    });
    dragHandle.addEventListener('pointermove', e => {
      if (!drag) return;
      root.style.left = e.clientX - drag.x + 'px'; root.style.top = e.clientY - drag.y + 'px';
      updatePanelLayout(false);
    });
    const endDrag = () => { drag = null; };
    dragHandle.addEventListener('pointerup', endDrag); dragHandle.addEventListener('pointercancel', endDrag);
    dragHandle.addEventListener('lostpointercapture', endDrag);
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel']) {
      root.addEventListener(type, e => e.stopPropagation());
    }
    root.addEventListener('contextmenu', e => e.preventDefault());
    root.addEventListener('keydown', e => e.stopPropagation());
    root.addEventListener('keyup', e => e.stopPropagation());
    (document.body || document.documentElement).appendChild(root);
    rebuildBinds(); showCategory('Search'); updatePanelLayout(true); panelAccentPaint(Date.now());
    window.addEventListener('resize', () => updatePanelLayout(false), { passive: true });
    setPanelVisible(!!cfg.panel);
  }

