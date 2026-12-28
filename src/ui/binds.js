  function moduleEntries() {
    const nested = new Set(Object.values(MODULE_GROUPS).flat());
    return GUI_ITEMS.filter(item => !item.kind && !nested.has(item.key)).map(item => ({ key: item.key, label: item.label, cat: item.cat }))
      .concat([{ key: 'panel', label: 'ClickGUI', cat: 'Interface' }]);
  }

  const KEY_CODES = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c => 'Key' + c)
    .concat(Array.from({ length: 10 }, (_, i) => 'Digit' + i), Array.from({ length: 10 }, (_, i) => 'Numpad' + i),
      Array.from({ length: 12 }, (_, i) => 'F' + (i + 1)), ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight',
        'Space', 'Tab', 'Backquote', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash',
        'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'CapsLock', 'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadDecimal']);
  function normalizeBinding(value) {
    if (value === '') return '';
    if (typeof value !== 'string' || value.length > 80) throw new Error('Invalid key binding');
    const parts = value.split('+'), code = parts.pop();
    if (!KEY_CODES.includes(code) || new Set(parts).size !== parts.length || parts.some(p => !['Ctrl', 'Alt', 'Shift', 'Meta'].includes(p))) throw new Error('Invalid key binding: ' + value);
    if (parts.length && /^(Control|Alt|Shift|Meta)(Left|Right)$/.test(code)) throw new Error('Modifier keys must be bound alone');
    return ['Ctrl', 'Alt', 'Shift', 'Meta'].filter(p => parts.includes(p)).concat(code).join('+');
  }
  function bindingFromEvent(event) {
    if (/^(Control|Alt|Shift|Meta)(Left|Right)$/.test(event.code)) return event.code;
    return (event.ctrlKey ? 'Ctrl+' : '') + (event.altKey ? 'Alt+' : '') + (event.shiftKey ? 'Shift+' : '') + (event.metaKey ? 'Meta+' : '') + event.code;
  }
  const prettyBinding = value => value ? value.replace(/Key(?=[A-Z](?:$|\+))/g, '').replace(/Digit/g, '').replace(/Numpad/g, 'Num ').replace('Control', 'Ctrl ') : 'None';
  function browserBinding(value) {
    return /(?:^|\+)(?:F[1-9]|F1[0-2]|Tab|MetaLeft|MetaRight)$/.test(value) || /(?:Ctrl|Meta)\+(?:Shift\+)?(?:Key[WTRNLPDJ]|Digit\d)/.test(value) || /Alt\+(?:F4|ArrowLeft|ArrowRight|Home)/.test(value);
  }
  function setModuleBinding(name, value) {
    if (!moduleEntries().some(item => item.key === name)) throw new Error('Unknown module');
    const next = normalizeBinding(value);
    if (next === 'F8' && name !== 'panel') throw new Error('F8 is reserved for ClickGUI');
    const conflict = moduleEntries().find(item => item.key !== name && next && cfg.keys[item.key] === next);
    if (conflict) {
      const error = new Error('Already bound to ' + conflict.label);
      error.localizedSource = message('Already bound to {module}', { module: message(conflict.label) }); throw error;
    }
    const keys = Object.assign({}, cfg.keys, { [name]: next });
    localStorage.setItem(KEY, JSON.stringify(Object.assign({}, cfg, { keys })));
    cfg.keys = keys; rebuildBinds();
    scheduleProfileAutoSave();
    for (const button of root.querySelectorAll('[data-quick-bind="' + name + '"]')) localText(button, prettyBinding(next));
    if (risePageRefresh) risePageRefresh('binding');
  }
  let captureModifier = null;
  function beginBinding(name) {
    capturing = name; captureModifier = null; rebuildBinds();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  function finishBinding(value) {
    const name = capturing;
    try {
      setModuleBinding(name, value); capturing = null; captureModifier = null;
      const module = moduleEntries().find(item => item.key === name);
      rebuildBinds(); toast(value ? message('Bound {module} to {key}', { module: message(module ? module.label : name), key: prettyBinding(value) }) : 'Binding cleared', 'success');
    } catch (error) { toast(localError(error), 'warning'); }
  }
  const heldBindingCodes = new Set();
  let keyboardFocusActive = false;
  async function toggleKeyboardFocus() {
    try {
    if (keyboardFocusActive || document.fullscreenElement) {
      if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock();
      if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
      keyboardFocusActive = false;
    } else {
        if (!document.documentElement.requestFullscreen) throw new Error('Fullscreen is unavailable');
        await document.documentElement.requestFullscreen();
        if (window.top === window && navigator.keyboard && navigator.keyboard.lock) {
          await navigator.keyboard.lock(); keyboardFocusActive = true; toast('Keyboard capture active', 'success');
        } else toast('Fullscreen active; keyboard lock unavailable in this page', 'warning');
    }
    } catch (error) {
      const detail = localError(error);
      toast(message('Focus mode: {detail}', { detail: typeof detail === 'string' ? message(detail) : detail }), 'warning');
    }
    if (risePageRefresh) risePageRefresh('focus');
  }

  const PROFILE_KEY = 'erbium_profiles_v1';
  const allowedConfig = Object.assign({}, FACTORY_CONFIG, UI_DEFAULTS);
  const CONFIG_ENUMS = { theme: RISE_THEMES.map(t => t.id), notificationPosition: ['Rise', 'Bottom right'],
    arrayFilter: ['All', 'Exclude render', 'Only bound'], arrayColorMode: ['Fade', 'Breathe', 'Static', 'Rainbow'],
    customSkinSlim: ['Classic', 'Slim'] };
