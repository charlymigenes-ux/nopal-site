(function () {
  "use strict";

  /* ==================================================
     IDIOMA
     Se decide con el atributo lang del <html>: /colabora/ (es) y
     /colabora/en/ (en) comparten este archivo.
     ================================================== */
  const LANG = (document.documentElement.lang || "es").toLowerCase().indexOf("en") === 0 ? "en" : "es";

  const T = {
    es: {
      one: "1 opción elegida", many: "{n} opciones elegidas",
      required: "Revisa los campos marcados con * antes de enviar.",
      badEmail: "Escribe un correo electrónico válido.",
      needOption: "Elige al menos una forma de colaborar.",
      needConsent: "Para enviar necesitamos que aceptes que te contactemos.",
      sending: "Enviando…",
      tooMany: "Se recibieron demasiados envíos seguidos. Espera unos minutos e inténtalo de nuevo.",
      failed: "No pudimos enviar tu colaboración. Lo que escribiste sigue aquí: inténtalo de nuevo en unos minutos o ",
      failedLink: "avísanos en GitHub (es un espacio público: no pongas ahí tus datos de contacto)",
      title: { inicio: "Colabora — NOPAL", fabricantes: "Fabricantes y marcas — NOPAL", personas: "Personas y talleres — NOPAL" }
    },
    en: {
      one: "1 option selected", many: "{n} options selected",
      required: "Check the fields marked with * before sending.",
      badEmail: "Enter a valid email address.",
      needOption: "Choose at least one way to collaborate.",
      needConsent: "To send this we need your permission to contact you.",
      sending: "Sending…",
      tooMany: "Too many submissions in a row. Wait a few minutes and try again.",
      failed: "We could not send your collaboration. What you typed is still here: try again in a few minutes or ",
      failedLink: "let us know on GitHub (it is public: do not post your contact details there)",
      title: { inicio: "Collaborate — NOPAL", fabricantes: "Manufacturers and brands — NOPAL", personas: "Makers and workshops — NOPAL" }
    }
  }[LANG];

/* ==================================================
     DESTINO DE LOS ENVÍOS
     El navegador habla SIEMPRE con el servidor propio de NOPAL (proxy
     intermediario). El navegador no conoce ni la URL ni las credenciales de
     Supabase; quien escribe en Supabase es el servidor propio.
     El endpoint publico del intermediario se lee de un config versionado en el
     propio repositorio del sitio, no hardcodeado (evita exponer el hostname
     interno del tailnet en cada copia del JS).
     ================================================== */
  const NOPAL_CONFIG = {
    // Fallback = el endpoint publico del intermediario ya en uso desde 2026-08.
    // Si la pagina define <script data-nopal-config data-api-base="...">, ese
    // valor gana (permite migrar el hostname sin tocar el JS).
    apiBase: "https://klippers.tail3e0a7c.ts.net",
    timeoutMs: 8000
  };
  const ISSUES_URL = "https://github.com/charlymigenes-ux/nopal/issues/new/choose";
  const NO_COUNTRY = "No indicado";

  /* Se resuelve el endpoint del intermediario desde el script de la pagina.
     Ningun valor es secreto: es la direccion publica del servicio propio. */
  function cargarConfig() {
    var cfg = document.querySelector("script[data-nopal-config]");
    if (cfg && cfg.dataset.apiBase) {
      NOPAL_CONFIG.apiBase = cfg.dataset.apiBase.replace(/\/$/, "");
    }
  }
  cargarConfig();

  /* Un unico destino: el servidor propio de NOPAL, que escribe el registro
     (incluido su espejo en Supabase) con sus credenciales privadas. Antes este
     JS intentaba ademas una escritura directa a Supabase "como respaldo":
     verificada 2026-12-07, RLS la rechaza (INSERT anonimo => 401/42501 incluso
     con consent=true), era codigo muerto que exponia URL y clave del proyecto;
     eliminada.

     Por que text/plain + no-cors (MEDIDA PROVISIONAL, 2026-12-07):
     el servidor del Home Lab aun no incluye https://nopal.world en su lista de
     origenes CORS, asi que el preflight de una peticion 'cors' con
     application/json falla (verificado: OPTIONS => 400 "Disallowed CORS
     origin"). Con Content-Type text/plain la peticion es "simple" (sin
     preflight) y el servidor la procesa (verificado: POST => {"ok":true}), pero
     el navegador no puede leer la respuesta. no-cors asume exito si la red
     respondio; los rechazos del servidor (429, validacion) no son legibles aqui.
     Compensaciones: validacion cliente completa antes de enviar + limitador
     local de cadencia (puede mas que el servidor). Al arreglar el servidor
     (runbook Preparado-P1), volver a modo 'cors' + application/json para leer
     el estado real. */
  const TX_KEY = "nopa…e_tx";
  const TX_MAX = 5;          // envios
  const TX_VENTANA_MS = 30 * 60 * 1000; // en 30 minutos

  function txPermitido() {
    try {
      const ahora = Date.now();
      const prev = (JSON.parse(localStorage.getItem(TX_KEY) || "[]")).filter(t => ahora - t < TX_VENTANA_MS);
      if (prev.length >= TX_MAX) return false;
      prev.push(ahora);
      localStorage.setItem(TX_KEY, JSON.stringify(prev));
      return true;
    } catch (e) { return true; } // sin almacenamiento: no bloquear al usuario
  }

  async function send(row) {
    if (!txPermitido()) { const err = new Error("cadencia"); err.status = 429; throw err; }
    const endpoint = NOPAL_CONFIG.apiBase + "/registros";
    try {
      await fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify(row)
      });
      // 409 (id ya guardado en un intento anterior) es exito silencioso: el
      // id lo reusa el propio formulario al reintentar, y en no-cors el
      // servidor es idempotente por id.
      return;
    } catch (e) {
      const err = new Error("red"); err.status = 0; throw err;
    }
  }

  /* El id debe ser un UUID válido: la columna de Supabase es de tipo uuid. */
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
  }

  function buildRow(kind, v, types) {
    const clean = k => (v[k] || "").trim() || null;
    const row = {
      contact_name: (v.name || "").trim(),
      contact_email: (v.email || "").trim(),
      location_country: NO_COUNTRY,
      consent: v.consent === true
    };
    if (kind === "maker") {
      return Object.assign(row, {
        collaboration_types: ["fabricante"],
        equipment_type: "fabricante",
        equipment_brand: clean("company"),
        equipment_model: clean("models"),
        technical_notes: clean("techData"),
        condition_description: clean("comments"),
        availability_options: v.lend ? ["prestar-maquina"] : []
      });
    }
    return Object.assign(row, {
      collaboration_types: types,
      equipment_model: clean("machine"),
      condition_description: clean("help"),
      technical_notes: clean("comments")
    });
  }

  /* ==================================================
     BORRADOR LOCAL (nunca guarda el consentimiento)
     ================================================== */
  const STORAGE_KEY = "nopal_colabora_v2";
  let draft = { types: [], maker: {}, people: {} };
  try {
    localStorage.removeItem("nopal_colabora_v1"); // borrador del formulario anterior
    draft = Object.assign(draft, JSON.parse(localStorage.getItem(STORAGE_KEY)) || {});
  } catch (e) { /* almacenamiento no disponible o dañado */ }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(draft)); } catch (e) { /* se ignora */ }
  }

  /* ==================================================
     OPCIONES: la pantalla principal y el formulario comparten selección
     ================================================== */
  const boxes = Array.from(document.querySelectorAll("[data-collab]"));
  const counter = document.querySelector("[data-count]");

  function paintTypes() {
    boxes.forEach(b => { b.checked = draft.types.indexOf(b.value) !== -1; });
    const n = draft.types.length;
    counter.textContent = n === 0 ? counter.dataset.none : n === 1 ? T.one : T.many.replace("{n}", n);
  }

  boxes.forEach(box => box.addEventListener("change", () => {
    draft.types = draft.types.filter(v => v !== box.value);
    if (box.checked) draft.types.push(box.value);
    document.getElementById("pick").classList.remove("bad");
    paintTypes();
    save();
  }));

  /* ==================================================
     FORMULARIOS
     ================================================== */
  function values(form) {
    const out = {};
    form.querySelectorAll("[name]").forEach(el => {
      out[el.name] = el.type === "checkbox" ? el.checked : el.value;
    });
    return out;
  }

  function showError(form, message, withLink) {
    const box = form.querySelector(".form-error");
    box.textContent = message;
    if (withLink) {
      const a = document.createElement("a");
      a.href = ISSUES_URL;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = T.failedLink;
      box.appendChild(a);
      box.appendChild(document.createTextNode("."));
    }
    box.hidden = false;
  }

  function validate(form, kind) {
    let first = null, message = "";
    const fail = (el, msg) => { if (!first) { first = el; message = msg; } };

    if (kind === "people") {
      const pick = document.getElementById("pick");
      const bad = draft.types.length === 0;
      pick.classList.toggle("bad", bad);
      if (bad) fail(pick.querySelector("input"), T.needOption);
    }
    form.querySelectorAll("input[required]:not([type=checkbox]),textarea[required]").forEach(el => {
      const empty = !el.value.trim();
      const badMail = el.type === "email" && !empty && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim());
      el.setAttribute("aria-invalid", String(empty || badMail));
      if (empty) fail(el, T.required);
      else if (badMail) fail(el, T.badEmail);
    });
    const consent = form.querySelector("[name=consent]");
    consent.closest(".consent").classList.toggle("bad", !consent.checked);
    if (!consent.checked) fail(consent, T.needConsent);

    if (first) { showError(form, message, false); first.focus(); }
    return !first;
  }

  document.querySelectorAll("form[data-kind]").forEach(form => {
    const kind = form.dataset.kind;
    const done = form.parentElement.querySelector(".done");
    const button = form.querySelector("[type=submit]");
    const label = button.textContent;
    let pendingId = null; // se reutiliza al reintentar para no duplicar el registro

    Object.keys(draft[kind] || {}).forEach(name => {
      const el = form.elements[name];
      if (!el) return;
      if (el.type === "checkbox") el.checked = !!draft[kind][name];
      else el.value = draft[kind][name];
    });

    form.addEventListener("input", e => {
      const v = values(form);
      delete v.consent;
      delete v.nopal_hp;
      draft[kind] = v;
      save();
      e.target.removeAttribute("aria-invalid");
      if (e.target.name === "consent") e.target.closest(".consent").classList.remove("bad");
      form.querySelector(".form-error").hidden = true;
    });

    function finish() {
      form.reset();
      draft[kind] = {};
      if (kind === "people") { draft.types = []; paintTypes(); }
      save();
      pendingId = null;
      form.hidden = true;
      done.hidden = false;
      done.focus();
    }

    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (button.disabled) return;
      form.querySelector(".form-error").hidden = true;
      if (!validate(form, kind)) return;

      const v = values(form);
      if (v.nopal_hp) { finish(); return; } // campo trampa para bots

      pendingId = pendingId || newId();
      const row = Object.assign({ id: pendingId }, buildRow(kind, v, draft.types.slice()));

      button.disabled = true;
      button.textContent = T.sending;
      try {
        await send(row);
        finish();
      } catch (err) {
        console.warn("[NOPAL Colabora] envío fallido:", err.message);
        if (err.status === 429) showError(form, T.tooMany, false);
        else showError(form, T.failed, true);
      } finally {
        button.disabled = false;
        button.textContent = label;
      }
    });

    done.querySelector("[data-again]").addEventListener("click", () => {
      done.hidden = true;
      form.hidden = false;
      form.querySelector("input").focus();
    });
  });

  /* ==================================================
     LAS 3 PANTALLAS (#inicio, #fabricantes, #personas)
     ================================================== */
  const screens = Array.from(document.querySelectorAll(".screen"));
  const langLink = document.querySelector("[data-lang-link]");
  const langBase = langLink.getAttribute("href");

  function route(moveFocus) {
    const wanted = location.hash.slice(1);
    // El enlace "saltar al contenido" no cambia de pantalla.
    if (wanted === "contenido") return;
    const name = Object.prototype.hasOwnProperty.call(T.title, wanted) ? wanted : "inicio";
    screens.forEach(s => { s.hidden = s.dataset.screen !== name; });
    document.title = T.title[name];
    langLink.setAttribute("href", langBase + (name === "inicio" ? "" : "#" + name));
    if (moveFocus) {
      window.scrollTo(0, 0);
      screens.find(s => !s.hidden).querySelector("h1").focus({ preventScroll: true });
    }
  }

  window.addEventListener("hashchange", () => route(true));
  paintTypes();
  route(false);
})();
