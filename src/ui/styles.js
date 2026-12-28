  const root = document.createElement('div');
  root.id = 'pe-hud';
  root.dataset.potUi = '1';
  root.style.display = 'none';

  let panelScale = -1;

  const CONTROLS = new Map();

  const UI_CSS = `
__GUI_CSS__
`;

  function injectUiCss() {
    if (document.getElementById('pe-ui-css')) return;
    const host = document.head || document.documentElement;
    if (!host) return;
    const style = document.createElement('style');
    style.id = 'pe-ui-css';
    style.textContent = UI_CSS;
    host.appendChild(style);
  }

  function ui(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) localText(el, text);
    return el;
  }

