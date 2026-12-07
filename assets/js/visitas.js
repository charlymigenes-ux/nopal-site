  /* Cuenta las visitas de la pagina publica. Sin cookies: solo avisa que pagina se abrio.
     Para no contar tus propias visitas en un equipo, abre la pagina una vez con ?contar=no
     (se deshace con ?contar=si).
     v2 (seguridad fase 2): reconoce nopal.world como host contado (antes solo
     github.io, y el Pages de github.io/nopal fue retirado en la migracion). El
     endpoint puede sobrescribirse con <script data-nopal-config data-api-base="...">. */
(function () {
  'use strict';
  var DESTINO = 'https://klippers.tail3e0a7c.ts.net/visita';
  var cfg = document.querySelector('script[data-nopal-config]');
  if (cfg && cfg.dataset.apiBase) DESTINO = cfg.dataset.apiBase.replace(/\/$/, '') + '/visita';
  var CLAVE = 'nopal_no_contar';
  var etiqueta = document.currentScript;
  var pagina = etiqueta && etiqueta.getAttribute('data-pagina');

  try {
    var pedido = new URLSearchParams(location.search).get('contar');
    if (pedido === 'no') localStorage.setItem(CLAVE, '1');
    if (pedido === 'si') localStorage.removeItem(CLAVE);
    if (pedido === 'no' || localStorage.getItem(CLAVE)) return;
  } catch (e) { /* sin almacenamiento: se cuenta normal */ }

  // las copias locales, los navegadores automatizados y los hosts ajenos no cuentan
  var HOSTS_CONTADOS = ['nopal.world', 'charlymigenes-ux.github.io'];
  if (!pagina || HOSTS_CONTADOS.indexOf(location.hostname) === -1 || navigator.webdriver) return;

  fetch(DESTINO, {
    method: 'POST', mode: 'cors', credentials: 'omit', keepalive: true,
    headers: { 'Content-Type': 'text/plain' }, body: pagina
  }).catch(function () { /* si el contador no responde, la pagina sigue igual */ });
})();
