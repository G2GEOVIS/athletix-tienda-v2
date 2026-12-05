/* ATHLETIX · Versión publicada (la escribe herramientas/generar_paginas.py; no editar a mano) */
window.VERSION_SITIO = 'de7037506e';
// Grupos de vistas con su versión: se usan para adelantar (prefetch) el siguiente paso de la compra
window.GRUPOS_SITIO = {"tienda": "js/min/tienda.min.js?v=64e33115", "cuenta": "js/min/cuenta.min.js?v=cca2b32b", "compra": "js/min/compra.min.js?v=4e4df8b6", "admin": "js/min/admin.min.js?v=900bd0f0"};
(function () {
  var meta = document.querySelector('meta[name="version-sitio"]');
  var pagina = meta && meta.content;
  if (!pagina || pagina === window.VERSION_SITIO) return;
  var marca = 'recarga-' + window.VERSION_SITIO;
  try { if (sessionStorage.getItem(marca)) return; sessionStorage.setItem(marca, '1'); } catch (e) { return; }
  var u = new URL(location.href); u.searchParams.set('v', window.VERSION_SITIO); location.replace(u.toString());
})();
