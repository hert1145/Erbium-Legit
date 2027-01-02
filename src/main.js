
(function () {
  'use strict';
  if (window.__peLoaded) return;
  window.__peLoaded = true;

  if (!/bilibilitoy\.com$/.test(location.hostname)) return;

  injectNavenFonts();
