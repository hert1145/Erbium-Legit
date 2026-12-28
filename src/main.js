
(function () {
  'use strict';
  if (window.__peLoaded) return;
  window.__peLoaded = true;

  try {
    const self = document.currentScript;
    if (self && self.parentNode && /__peLoaded|Erbium/.test(self.textContent || '')) self.remove();
  } catch (e) {  }

  
  if (!/bilibilitoy\.com$/.test(location.hostname)) return;

  injectNavenFonts();
