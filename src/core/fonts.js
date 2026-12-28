
function injectNavenFonts() {
  if (document.getElementById('naven-fonts')) return;
  const root = document.head || document.documentElement;
  if (!root) {
    document.addEventListener('DOMContentLoaded', injectNavenFonts, { once: true });
    return;
  }
  const style = document.createElement('style');
  style.id = 'naven-fonts';
  style.textContent = "@font-face{font-family:'NavenOpenSans';src:url('data:font/ttf;base64,__NAVEN_OPEN_SANS__') format('truetype');font-weight:400;font-style:normal;font-display:swap}@font-face{font-family:'NavenRegular';src:url('data:font/ttf;base64,__NAVEN_REGULAR__') format('truetype');font-weight:400;font-style:normal;font-display:swap}@font-face{font-family:'NavenComfortaa';src:url('data:font/ttf;base64,__NAVEN_COMFORTAA__') format('truetype');font-weight:400;font-style:normal;font-display:swap}";
  root.appendChild(style);
}

