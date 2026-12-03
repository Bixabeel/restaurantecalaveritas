/* =========================================================================
   CALAVERITAS · INTERFAZ
   Header, navegación, carta (filtros, búsqueda, picante), personalizador,
   Mi mesa, mesas sugeridas, galería, horarios, mapa y avisos.
   Cada módulo comprueba que su ancla exista: el mismo archivo sirve para
   index.html y privacidad.html.
   ========================================================================= */
(function () {
  'use strict';
  var C = window.CAL && CAL.config;
  if (!C) { console.warn('[Calaveritas] Falta config.js antes de ui.js'); return; }
  var M = CAL.menu, K = CAL.cart;

  /* ------------------------------- utilidades ------------------------------- */
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var mqQuiet = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mqDesk = window.matchMedia('(min-width: 1024px)');
  var quiet = function () { return mqQuiet.matches; };
  var money = M ? M.money : function (n) { return '₡' + n; };
  var norm = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); };
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (k) { if (k) e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return e;
  }
  function icon(id) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('aria-hidden', 'true');
    var u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    u.setAttribute('href', '#' + id); s.appendChild(u); return s;
  }
  function waLink(texto) { return 'https://wa.me/' + C.contacto.waNumero + '?text=' + encodeURIComponent(texto); }
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : b); }

  /* ------------------------------- avisos (toast) --------------------------- */
  function toast(msg, opt) {
    opt = opt || {};
    /* Con un diálogo modal abierto, el aviso va dentro de él: lo que queda
       fuera de la capa superior es inerte y no se vería ni se podría tocar. */
    var arriba = typeof Modal !== 'undefined' && Modal.arriba();
    var host = $('[data-toasts]');
    if (arriba) {
      host = $('.toasts', arriba);
      if (!host) { host = el('div', { class: 'toasts toasts--dlg', 'aria-live': 'polite' }); arriba.appendChild(host); }
    }
    if (!host) return;
    $$('.toast').forEach(function (x) { if (x.parentNode !== host) x.remove(); });
    while (host.children.length > 0) host.firstChild.remove();
    var t = el('div', { class: 'toast' + (opt.tipo === 'aviso' ? ' toast--w' : ''), role: 'status' });
    t.appendChild(icon(opt.tipo === 'aviso' ? 'i-info' : 'i-check'));
    t.appendChild(el('span', { text: msg }));
    var cerrar = function () { if (!t.isConnected) return; t.classList.add('out'); setTimeout(function () { t.remove(); }, 260); };
    if (opt.accion) {
      var b = el('button', { type: 'button', text: opt.accion.txt });
      b.addEventListener('click', function () { cerrar(); opt.accion.fn(); });
      t.appendChild(b);
    }
    host.appendChild(t);
    setTimeout(cerrar, opt.ms || (opt.accion ? 6000 : 3200));
  }

  /* ------------------------ diálogos (modal accesible) ---------------------- */
  /* Usa <dialog>.showModal(): foco atrapado, Escape y fondo inerte nativos.
     Aquí se agrega: bloqueo de scroll, animación de salida, cierre al tocar
     el fondo y devolución del foco a quien abrió. */
  var Modal = (function () {
    var pila = [];
    function lock() { document.documentElement.classList.toggle('lock', pila.length > 0); sync(); }
    function abrir(d, opener) {
      if (!d || d.open) return;
      d._opener = opener || document.activeElement;
      d.classList.remove('cierra');
      if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
      pila.push(d); lock();
      var f = d.querySelector('[data-autofoco]') || d.querySelector('.x');
      if (f) f.focus({ preventScroll: true });
    }
    function cerrar(d, inmediato) {
      if (!d || !d.open || d._cerrando) return;
      var fin = function () {
        d._cerrando = false; d.classList.remove('cierra');
        if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
      };
      if (inmediato || quiet()) { fin(); return; }
      d._cerrando = true; d.classList.add('cierra');
      setTimeout(fin, 190);
    }
    function alCerrar(d) {
      var i = pila.indexOf(d); if (i >= 0) pila.splice(i, 1);
      lock();
      var o = d._opener; d._opener = null;
      if (!d._sinFoco) {
        if (o && document.contains(o)) { try { o.focus({ preventScroll: true }); } catch (e) {} }
        else if (pila.length) { var x = pila[pila.length - 1].querySelector('.x'); if (x) x.focus({ preventScroll: true }); }
      }
      d._sinFoco = false;
    }
    function preparar(d) {
      if (!d || d._listo) return; d._listo = true;
      d.addEventListener('cancel', function (e) { e.preventDefault(); cerrar(d); });
      d.addEventListener('close', function () { alCerrar(d); });
      d.addEventListener('click', function (e) {
        if (e.target !== d) return;
        var r = d.getBoundingClientRect();
        var fuera = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        if (fuera || d.classList.contains('lb')) cerrar(d);
      });
      $$('[data-cerrar]', d).forEach(function (b) { b.addEventListener('click', function () { cerrar(d); }); });
    }
    return { abrir: abrir, cerrar: cerrar, preparar: preparar, abiertos: function () { return pila.length; }, arriba: function () { return pila[pila.length - 1] || null; } };
  })();

  /* Navega a un ancla cerrando antes cualquier diálogo. */
  function irA(hash, dialogo) {
    var t = document.getElementById(hash.replace(/^#/, ''));
    if (dialogo) { dialogo._sinFoco = true; Modal.cerrar(dialogo, true); }
    if (!t) return;
    requestAnimationFrame(function () {
      t.scrollIntoView({ behavior: quiet() ? 'auto' : 'smooth', block: 'start' });
      if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
      t.focus({ preventScroll: true });
      if (history.replaceState) history.replaceState(null, '', '#' + t.id);
    });
  }

  /* ------------------------ barra móvil, FAB y contador --------------------- */
  function sync() {
    var n = K && K.cuenta ? K.cuenta() : 0;
    var bar = $('[data-mbar]'), fab = $('[data-fab]');
    var verBar = n > 0 && !Modal.abiertos();
    if (bar) {
      if (verBar && bar.hidden) { bar.hidden = false; bar.classList.add('in'); setTimeout(function () { bar.classList.remove('in'); }, 400); }
      else if (!verBar) bar.hidden = true;
    }
    document.body.classList.toggle('con-mbar', n > 0 && !mqDesk.matches);
    if (fab) fab.classList.toggle('on', window.scrollY > 520 && !Modal.abiertos() && (n === 0 || mqDesk.matches));
  }

  /* ================================ HEADER ================================== */
  function initHeader() {
    var h = $('.hdr'); if (!h) return;
    var fijo = h.classList.contains('on');
    var tick = false;
    var aplicar = function () { if (!fijo) h.classList.toggle('on', window.scrollY > 24); sync(); tick = false; };
    aplicar();
    window.addEventListener('scroll', function () { if (!tick) { tick = true; requestAnimationFrame(aplicar); } }, { passive: true });
    mqDesk.addEventListener && mqDesk.addEventListener('change', sync);

    var nav = $('#menu-movil'), bur = $('[data-abrir-nav]');
    if (nav && bur) {
      Modal.preparar(nav);
      bur.addEventListener('click', function () { Modal.abrir(nav, bur); bur.setAttribute('aria-expanded', 'true'); });
      nav.addEventListener('close', function () { bur.setAttribute('aria-expanded', 'false'); });
      $$('a[href^="#"]', nav).forEach(function (a) {
        a.addEventListener('click', function (e) { e.preventDefault(); irA(a.getAttribute('href'), nav); });
      });
      $$('a[href*="/#"]', nav).forEach(function (a) { a.addEventListener('click', function () { Modal.cerrar(nav, true); }); });
    }

    /* Sección activa en la navegación de escritorio */
    var links = $$('.nav__a[href^="#"]');
    if (links.length && 'IntersectionObserver' in window) {
      var mapa = {};
      links.forEach(function (a) { mapa[a.getAttribute('href').slice(1)] = a; });
      var io = new IntersectionObserver(function (en) {
        en.forEach(function (x) {
          if (!x.isIntersecting) return;
          links.forEach(function (a) { a.removeAttribute('aria-current'); });
          if (mapa[x.target.id]) mapa[x.target.id].setAttribute('aria-current', 'true');
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      Object.keys(mapa).forEach(function (id) { var s = document.getElementById(id); if (s) io.observe(s); });
    }
  }

  /* ============================ ENLACES Y CONTACTO ========================== */
  function initEnlaces() {
    $$('[data-wa]').forEach(function (a) {
      var k = a.getAttribute('data-wa');
      a.href = waLink(C.mensajes[k] || C.mensajes.general);
      a.target = '_blank'; a.rel = 'noopener noreferrer';
    });
    $$('[data-ig]').forEach(function (a) { a.href = C.contacto.instagram; a.target = '_blank'; a.rel = 'noopener noreferrer'; });
    $$('[data-mail]').forEach(function (a) { a.href = 'mailto:' + C.contacto.correo; });
    $$('[data-year]').forEach(function (e) { e.textContent = String(new Date().getFullYear()); });
  }

  /* ================================ HORARIO ================================= */
  function ahoraCR() {
    try {
      var p = new Intl.DateTimeFormat('en-US', { timeZone: C.zonaHoraria, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
      var g = {}; p.forEach(function (x) { g[x.type] = x.value; });
      var dias = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
      return { dia: dias[g.weekday], min: (parseInt(g.hour, 10) % 24) * 60 + parseInt(g.minute, 10) };
    } catch (e) {
      var d = new Date(Date.now() + C.utcOffsetRespaldo * 3600000);
      return { dia: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
    }
  }
  var aMin = function (hhmm) { var p = hhmm.split(':'); return parseInt(p[0], 10) * 60 + parseInt(p[1], 10); };
  /* Calcula el estado del local con la hora de Costa Rica. */
  function estadoLocal() {
    var a = ahoraCR(), hoy = C.horario[a.dia];
    if (hoy && a.min >= aMin(hoy[0]) && a.min < aMin(hoy[1])) {
      return { abierto: true, txt: 'Abierto ahora · cierra a las ' + hoy[1], corto: 'Abierto hasta las ' + hoy[1], dia: a.dia };
    }
    if (hoy && a.min < aMin(hoy[0])) {
      return { abierto: false, txt: 'Cerrado · abre hoy a las ' + hoy[0], corto: 'Abre hoy a las ' + hoy[0], dia: a.dia };
    }
    for (var i = 1; i <= 7; i++) {
      var d = (a.dia + i) % 7, h = C.horario[d];
      if (h) {
        var cuando = i === 1 ? 'mañana' : 'el ' + C.dias[d];
        return { abierto: false, txt: 'Cerrado · abre ' + cuando + ' a las ' + h[0], corto: (hoy ? 'Ya cerramos · ' : 'Cerrado hoy · ') + 'abrimos ' + cuando + ' a las ' + h[0], dia: a.dia };
      }
    }
    return { abierto: false, txt: 'Consulte el horario', corto: 'Consulte el horario', dia: a.dia };
  }
  function initHorario() {
    var tabla = $('[data-horario] tbody');
    var pintar = function () {
      var e = estadoLocal();
      $$('[data-estado]').forEach(function (b) { b.classList.toggle('si', e.abierto); b.classList.toggle('no', !e.abierto); });
      $$('[data-estado-txt]').forEach(function (t) { t.textContent = e.txt; });
      $$('[data-hoy-txt]').forEach(function (t) { t.textContent = e.corto; });
      $$('[data-estado-corto]').forEach(function (t) { t.textContent = e.txt; });
      if (tabla) {
        tabla.textContent = '';
        [0, 1, 2, 3, 4, 5, 6].forEach(function (d) {
          var h = C.horario[d];
          var tr = el('tr', { class: (d === e.dia ? 'hoy ' : '') + (h ? '' : 'cerrado') }, [
            el('th', { scope: 'row', text: C.dias[d].charAt(0).toUpperCase() + C.dias[d].slice(1) }),
            el('td', { text: h ? h[0] + ' – ' + h[1] : 'Cerrado' })
          ]);
          tabla.appendChild(tr);
        });
      }
    };
    pintar();
    setInterval(pintar, 60000);
    CAL.ui = CAL.ui || {}; CAL.ui.estadoLocal = estadoLocal;
  }

  /* ================================== MAPA ================================== */
  function initMapa() {
    var host = $('[data-mapa]'); if (!host) return;
    var cargar = function () {
      if (host.getAttribute('data-ok')) return;
      host.setAttribute('data-ok', '1');
      var f = el('iframe', {
        title: 'Mapa de Calaveritas en Barrio Escalante, San José',
        src: 'https://www.google.com/maps?q=' + encodeURIComponent(C.contacto.mapaQuery) + '&z=16&output=embed&hl=es',
        loading: 'lazy', referrerpolicy: 'strict-origin-when-cross-origin', allowfullscreen: true
      });
      host.appendChild(f);
    };
    // Do not contact Google merely because the visitor scrolls past the map.
    // Load the third-party iframe only after an explicit user action.
    $$('[data-mapa-cargar]').forEach(function (b) { b.addEventListener('click', cargar); });
  }

  /* ============================ CARTA: filtros ============================== */
  var Carta = (function () {
    var secs = [], chips = [], filtro = 'todas', q = '', live, vacia, input, sc;
    function contar() {
      chips.forEach(function (c) {
        var f = c.getAttribute('data-filtro'), i = $('[data-n]', c);
        var n = f === 'todas' ? M.ids().length : $$('li[data-plat]', $('[data-cat="' + f + '"]')).filter(function(li){return li.getAttribute('data-active') !== '0';}).length;
        if (i) i.textContent = n;
      });
    }
    function texto(li) {
      var it = M.get(li.getAttribute('data-plat'));
      if (!li._t) li._t = norm([it.nombre, it.largo, it.catNombre, it.proteinas.join(' '), it.variantes.map(function (v) { return v.nombre; }).join(' '), (($('.it__d', li) || {}).textContent || '')].join(' '));
      return li._t;
    }
    function aplicar(anunciar) {
      var palabras = norm(q).split(' ').filter(Boolean), visibles = 0;
      secs.forEach(function (s) {
        var enFiltro = palabras.length || filtro === 'todas' || s.getAttribute('data-cat') === filtro;
        var n = 0;
        $$('li[data-plat]', s).forEach(function (li) {
          var ok = li.getAttribute('data-active') !== '0' && enFiltro && palabras.every(function (p) { return texto(li).indexOf(p) >= 0; });
          li.hidden = !ok; if (ok) n++;
        });
        var ban = $('.cat__ban', s); if (ban) ban.hidden = palabras.length > 0;
        s.hidden = n === 0; visibles += n;
      });
      if (vacia) vacia.hidden = visibles > 0;
      chips.forEach(function (c) { c.setAttribute('aria-pressed', String(!palabras.length && c.getAttribute('data-filtro') === filtro)); });
      if (live && anunciar) live.textContent = visibles ? plural(visibles, 'platillo', 'platillos') + (palabras.length ? ' coinciden con «' + q.trim() + '».' : ' en ' + (filtro === 'todas' ? 'la carta' : nombreCat(filtro) + '.')) : 'Ningún platillo coincide con la búsqueda';
    }
    function nombreCat(f) { var s = $('[data-cat="' + f + '"] .cat__t'); return s ? s.textContent : f; }
    function setFiltro(f, desplazar) {
      filtro = f; if (q) { q = ''; if (input) input.value = ''; }
      aplicar(true);
      var c = chips.filter(function (x) { return x.getAttribute('data-filtro') === f; })[0];
      if (c && sc) sc.scrollTo({ left: c.offsetLeft - 16, behavior: quiet() ? 'auto' : 'smooth' });
      if (desplazar) {
        var g = $('#carta-g'), bar = $('[data-cats]');
        var y = g.getBoundingClientRect().top + window.scrollY - ($('.hdr').offsetHeight + (bar ? bar.offsetHeight : 0)) - 12;
        if (Math.abs(window.scrollY - y) > 4 && window.scrollY > y - 1) window.scrollTo({ top: y, behavior: quiet() ? 'auto' : 'smooth' });
        else if (window.scrollY < y - 400) window.scrollTo({ top: y, behavior: quiet() ? 'auto' : 'smooth' });
      }
    }
    function init() {
      secs = $$('.cat[data-cat]'); chips = $$('[data-filtro]'); live = $('[data-carta-live]'); vacia = $('[data-carta-vacia]');
      input = $('[data-buscar]'); sc = $('[data-cats-sc]');
      if (!secs.length) return;
      contar();
      chips.forEach(function (c) { c.addEventListener('click', function () { setFiltro(c.getAttribute('data-filtro'), true); }); });
      if (input) {
        var tm;
        input.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(function () { q = input.value; aplicar(true); }, 120); });
        input.addEventListener('keydown', function (e) { if (e.key === 'Escape' && input.value) { e.preventDefault(); input.value = ''; q = ''; aplicar(true); } });
      }
      $$('[data-limpiar-busqueda]').forEach(function (b) { b.addEventListener('click', function () { if (input) input.value = ''; q = ''; filtro = 'todas'; aplicar(true); if (input) input.focus(); }); });
      $$('[data-ir-cat]').forEach(function (a) {
        a.addEventListener('click', function (e) { e.preventDefault(); filtro = 'todas'; q = ''; if (input) input.value = ''; aplicar(false); irA(a.getAttribute('href')); });
      });
      aplicar(false);
    }
    return { init: init, setFiltro: setFiltro };
  })();

  /* ========================= CARTA: «Mi picante» ============================ */
  function initPref() {
    var g = $('[data-pref]'); if (!g || !K) return;
    var pintar = function () { $$('input', g).forEach(function (r) { r.checked = r.value === K.picPref(); }); };
    pintar();
    $$('input', g).forEach(function (r) {
      r.addEventListener('change', function () {
        if (!r.checked) return;
        K.setPicPref(r.value);
        toast('Picante predeterminado: ' + K.picNombre(r.value) + ' Lo elegido platillo por platillo se respeta');
      });
    });
    K.on(function (t) { if (t === 'pref') pintar(); });
  }

  /* ============================ PERSONALIZADOR ============================== */
  var Sheet = (function () {
    var d, f, s = null;   // s = { it, uid, v, prot, pic, nota, q }
    function radios(host, nombre, opciones, actual, alCambiar) {
      host.textContent = '';
      opciones.forEach(function (o) {
        var inp = el('input', { type: 'radio', name: nombre, value: o.id });
        inp.checked = o.id === actual;
        inp.addEventListener('change', function () { if (inp.checked) alCambiar(o.id); });
        var sp = el('span', null, [o.nombre]);
        if (o.precio) sp.appendChild(el('b', { text: money(o.precio) }));
        host.appendChild(el('label', null, [inp, sp]));
      });
    }
    function unitario() {
      if (!s) return NaN;
      if (s.it.variantes.length) { var v = M.variante(s.it, s.v); return v ? v.precio : NaN; }
      return s.it.precio;
    }
    function pintarTotal() {
      var u = unitario(), ok = $('[data-sh-ok]', d), tot = $('[data-sh-total]', d), pr = $('[data-sh-precio]', d);
      $('[data-q]', d).textContent = s.q;
      $('[data-q-menos]', d).disabled = s.q <= 1;
      if (isNaN(u)) {
        tot.textContent = '';
        pr.textContent = s.it.variantes.map(function (v) { return v.nombre + ' ' + money(v.precio); }).join(' · ');
      } else {
        tot.textContent = money(u * s.q);
        pr.textContent = money(u) + (s.q > 1 ? ' c/u' : '');
      }
      ok.textContent = s.uid ? 'Guardar' : 'Agregar';
    }
    function error(grupo, msg) {
      var fs = $('[data-sh-' + grupo + ']', d);
      fs.classList.toggle('bad', !!msg);
      $('[data-sh-err="' + grupo + '"]', d).textContent = msg || '';
    }
    function abrir(id, opt) {
      opt = opt || {};
      var it = M.get(id); if (!it || !it.ok) return;
      var l = opt.uid ? K.buscar(opt.uid) : null;
      s = { it: it, uid: l ? l.uid : null, v: l ? l.v : (opt.v || null), prot: l ? l.prot : '', pic: l ? l.pic : null, nota: l ? l.nota : '', q: l ? l.q : 1 };
      /* foto y encabezado */
      var media = $('[data-sh-media]', d);
      media.textContent = '';
      if (it.img) {
        media.appendChild(el('img', { src: it.img.currentSrc || it.img.src, alt: it.img.alt, width: it.img.getAttribute('width'), height: it.img.getAttribute('height') }));
        media.hidden = false;
      } else media.hidden = true;
      $('[data-sh-cat]', d).textContent = it.catNombre;
      $('[data-sh-t]', d).textContent = it.largo;
      /* presentación */
      var fv = $('[data-sh-var]', d);
      fv.hidden = !it.variantes.length; error('var', '');
      if (it.variantes.length) radios($('.op', fv), 'sh-var', it.variantes, s.v, function (v) { s.v = v; error('var', ''); pintarTotal(); });
      /* proteína */
      var fp = $('[data-sh-prot]', d);
      fp.hidden = !it.proteinas.length; error('prot', '');
      if (it.proteinas.length) radios($('.op', fp), 'sh-prot', it.proteinas.map(function (p) { return { id: p, nombre: p }; }), s.prot, function (p) { s.prot = p; error('prot', ''); });
      /* picante: se marca el del platillo o, si no tiene, la preferencia general */
      var fpi = $('[data-sh-pic]', d);
      fpi.hidden = !it.picante;
      if (it.picante) {
        radios($('.seg', fpi), 'sh-pic', C.picantes, s.pic || K.picPref(), function (p) { s.pic = p; hintPic(); });
        hintPic();
      }
      /* nota */
      var nt = $('[data-sh-nota]', d);
      nt.value = s.nota; nt.placeholder = it.notaEj ? it.notaEj : 'Ej. sin cebolla, salsa aparte';
      $('[data-sh-quitar]', d).hidden = !s.uid;
      pintarTotal();
      Modal.abrir(d, opt.opener);
      var primero = (it.variantes.length && !s.v) ? $('[data-sh-var] input', d) : (it.proteinas.length && !s.prot ? $('[data-sh-prot] input', d) : null);
      if (primero && !opt.uid) primero.focus({ preventScroll: true });
      f.scrollTop = 0;
    }
    function hintPic() {
      var h = $('[data-sh-pic-h]', d), pref = K.picNombre(K.picPref());
      h.textContent = s.pic ? 'Elegido para este platillo Su preferencia general es ' + pref.toLowerCase() + '.' : 'Su preferencia general (' + pref.toLowerCase() + ') Toque otro nivel para cambiarlo solo aquí';
    }
    function confirmar(e) {
      e.preventDefault();
      var it = s.it, malo = null;
      if (it.variantes.length && !s.v) { error('var', 'Elija una presentación'); malo = malo || $('[data-sh-var] input', d); }
      if (it.proteinas.length && !s.prot) { error('prot', 'Elija una proteína para continuar'); malo = malo || $('[data-sh-prot] input', d); }
      if (malo) { malo.focus(); malo.closest('fieldset').scrollIntoView({ block: 'center', behavior: quiet() ? 'auto' : 'smooth' }); return; }
      var datos = { id: it.id, v: s.v, prot: s.prot, pic: s.pic, nota: $('[data-sh-nota]', d).value, q: s.q };
      if (s.uid) {
        K.actualizar(s.uid, datos);
        Modal.cerrar(d);
        toast('Cambios guardados en ' + it.largo + '.');
      } else {
        K.agregar(datos);
        Modal.cerrar(d);
        latido(it.id);
        toast(plural(s.q, 'unidad', 'unidades') + ' de ' + it.largo + ' en su mesa', { accion: { txt: 'Ver mi mesa', fn: Mesa.abrir } });
      }
    }
    function init() {
      d = $('#sheet'); if (!d || !K) return;
      f = $('[data-sheet]', d);
      Modal.preparar(d);
      f.addEventListener('submit', confirmar);
      $('[data-q-mas]', d).addEventListener('click', function () { s.q = Math.min(50, s.q + 1); pintarTotal(); });
      $('[data-q-menos]', d).addEventListener('click', function () { s.q = Math.max(1, s.q - 1); pintarTotal(); });
      $('[data-sh-quitar]', d).addEventListener('click', function () {
        var info = K.quitar(s.uid); Modal.cerrar(d);
        if (info) toast(s.it.largo + ' se quitó de su mesa', { accion: { txt: 'Deshacer', fn: function () { K.restaurar(info); } } });
      });
    }
    return { init: init, abrir: abrir };
  })();

  function latido(id) {
    var li = document.getElementById('p-' + id); if (!li || quiet()) return;
    li.classList.remove('pulse'); void li.offsetWidth; li.classList.add('pulse');
  }

  /* ===================== CARTA: botones Agregar y tamaños =================== */
  function initAgregar() {
    if (!K) return;
    $$('li[data-plat]').forEach(function (li) {
      var it = M.get(li.getAttribute('data-plat'));
      var btn = $('[data-add]', li);
      if (!it || !it.ok) { if (btn) btn.disabled = true; return; }
      if (btn) btn.addEventListener('click', function () {
        if (it.opciones) { Sheet.abrir(it.id, { opener: btn }); return; }
        var l = K.agregar({ id: it.id, q: 1, pic: null });
        latido(it.id);
        toast(it.largo + ' en su mesa' + (it.picante ? ' · picante ' + K.picNombre(K.picPref()).toLowerCase() : '') + '.', {
          accion: { txt: 'Personalizar', fn: function () { var x = K.buscar(l.uid); if (x) Sheet.abrir(it.id, { uid: x.uid }); } }
        });
      });
      $$('[data-var]', li).forEach(function (b) {
        b.addEventListener('click', function () { Sheet.abrir(it.id, { v: b.getAttribute('data-var'), opener: b }); });
      });
    });
  }
  function pintarCantidades() {
    $$('li[data-plat]').forEach(function (li) {
      var b = $('[data-q]', li); if (!b) return;
      var n = K.cuentaDe(li.getAttribute('data-plat'));
      b.hidden = n === 0; b.textContent = n ? String(n) : '';
      var add = $('[data-add]', li);
      if (add) { var base = add.getAttribute('data-label') || add.getAttribute('aria-label'); add.setAttribute('data-label', base); add.setAttribute('aria-label', base + (n ? ' (' + n + ' en su mesa)' : '')); }
    });
  }

  /* ================================ MI MESA ================================= */
  var Mesa = (function () {
    var F = function (k) { return d.querySelector('[name="' + k + '"]'); };
    var d, lista, form, extra = { direccion: '', referencia: '', hora: '', notas: '' }, intentado = false;

    function linea(l) {
      var it = M.get(l.id), u = K.unitario(l), falta = K.faltaProteina(l);
      var v = M.variante(it, l.v);
      var li = el('li', { class: 'ln' + (falta ? ' ln--falta' : ''), 'data-uid': l.uid });
      var nom = el('p', { class: 'ln__n' }, [it.largo]);
      if (v) nom.appendChild(el('small', { text: v.nombre }));
      li.appendChild(nom);
      var pr = el('p', { class: 'ln__p' }, [money(u * l.q)]);
      if (l.q > 1) pr.appendChild(el('span', { class: 'ln__u', text: money(u) + ' c/u' }));
      li.appendChild(pr);
      var o = el('div', { class: 'ln__o' });
      if (it.proteinas.length) {
        if (falta) { var fp = el('span', { class: 'ln__falta' }); fp.appendChild(icon('i-info')); fp.appendChild(document.createTextNode('Falta elegir la proteína')); o.appendChild(fp); }
        else o.appendChild(el('span', null, ['Proteína: ', el('b', { text: l.prot })]));
      }
      var pe = K.picEfectivo(l);
      if (pe) o.appendChild(el('span', null, ['Picante: ', el('b', { text: K.picNombre(pe) }), l.pic ? '' : ' (su preferencia)']));
      if (l.nota) o.appendChild(el('span', null, ['Nota: ', el('b', { text: l.nota })]));
      if (o.childNodes.length) li.appendChild(o);
      var act = el('div', { class: 'ln__act' });
      var qty = el('div', { class: 'qty qty--sm', role: 'group', 'aria-label': 'Cantidad de ' + it.largo });
      var menos = el('button', { type: 'button', 'aria-label': (l.q === 1 ? 'Quitar ' : 'Restar una unidad de ') + it.largo }); menos.appendChild(icon('i-minus'));
      var mas = el('button', { type: 'button', 'aria-label': 'Sumar una unidad de ' + it.largo }); mas.appendChild(icon('i-plus'));
      menos.addEventListener('click', function () { if (l.q === 1) quitar(l); else K.cantidad(l.uid, l.q - 1); });
      mas.addEventListener('click', function () { K.cantidad(l.uid, l.q + 1); });
      qty.appendChild(menos); qty.appendChild(el('output', { text: String(l.q), 'aria-live': 'polite' })); qty.appendChild(mas);
      act.appendChild(qty);
      var acc = el('div', { class: 'btns' });
      var ed = el('button', { type: 'button', class: 'lk' }, [icon('i-edit'), falta ? 'Elegir proteína' : 'Modificar']);
      ed.addEventListener('click', function () { Sheet.abrir(l.id, { uid: l.uid, opener: ed }); });
      var qu = el('button', { type: 'button', class: 'lk', text: 'Quitar' });
      qu.addEventListener('click', function () { quitar(l); });
      acc.appendChild(ed); acc.appendChild(qu);
      act.appendChild(acc);
      li.appendChild(act);
      return li;
    }
    function quitar(l) {
      var nombre = K.nombreLinea(l), info = K.quitar(l.uid);
      if (info) toast(nombre + ' se quitó', { accion: { txt: 'Deshacer', fn: function () { K.restaurar(info); } } });
    }
    function camposEntrega() {
      var st = K.estado(), ent = C.entregas.filter(function (e) { return e.id === st.entrega; })[0];
      ['direccion', 'referencia', 'hora'].forEach(function (k) {
        var w = $('[data-campo="' + k + '"]', d); if (w) w.hidden = !(ent && ent.campos.indexOf(k) >= 0);
      });
      var n = $('[data-ent-nota]', d); if (n) n.textContent = ent ? ent.nota : 'Elija una modalidad para ver qué datos necesitamos';
      camposPago();
    }
    function camposPago() {
      var st=K.estado(), ent=st.entrega, express=(ent==='uber' || ent==='privada');
      var allowed=express ? ['sinpe','transferencia'] : (ent==='recoger' ? ['sinpe','transferencia','efectivo','visa','mastercard'] : []);
      var selected=form.querySelector('input[name="pago"]:checked');
      $$('[data-pago-for]',form).forEach(function(label){
        var show=allowed.indexOf(label.getAttribute('data-pago-for'))>=0;
        label.hidden=!show;
        if(!show){var input=label.querySelector('input');if(input)input.checked=false;}
      });
      if(selected && allowed.indexOf(selected.value)<0) K.setDato('pago','');
      var note=$('[data-pago-nota]',form);
      if(note) note.textContent = express
        ? 'Para express, el pago es anticipado por SINPE Móvil o transferencia Solicite los datos al restaurante; la cocina espera la validación del pago'
        : (ent==='recoger' ? 'Para recoger, puede pagar por adelantado o hacerlo en caja con efectivo o tarjeta En todos los casos, la preparación comienza después de validar el pago' : 'Elija primero la modalidad de entrega para mostrar las formas de pago disponibles');
    }
    function pintar() {
      if (!d) return;
      var n = K.cuenta(), t = K.total();
      $$('[data-cnt]').forEach(function (c) { c.textContent = String(n); c.hidden = n === 0; });
      $$('.hdr__mesa-t').forEach(function (c) { c.textContent = n ? 'Mi mesa' : 'Ordenar'; });
      $$('[data-abrir-mesa].hdr__mesa').forEach(function (b) { b.setAttribute('aria-label', n ? 'Abrir mi mesa: ' + plural(n, 'artículo', 'artículos') + ', ' + money(t) : 'Ordenar: ir a la carta'); });
      $$('[data-cnt-txt]').forEach(function (c) { c.textContent = plural(n, 'artículo', 'artículos'); });
      $$('[data-subtotal]').forEach(function (c) { c.textContent = money(t); });
      $('[data-mesa-resumen]', d).textContent = n ? plural(n, 'artículo', 'artículos') + ' · ' + money(t) : 'Vacía';
      $$('[data-mesa-vacia]', d).forEach(function (x) { x.hidden = n > 0; });
      $$('[data-mesa-llena]', d).forEach(function (x) { x.hidden = n === 0; });
      lista.textContent = '';
      K.lineas().forEach(function (l) { lista.appendChild(linea(l)); });
      camposEntrega();
      preview();
      if (intentado) validar(false);
      pintarCantidades();
      sync();
    }
    function preview() {
      var m = K.mensaje(extra);
      var pv = $('[data-preview]', d); if (pv) pv.textContent = m.texto;
      var a = $('[data-enviar]', d); if (a) a.href = K.waURL(m.texto);
    }
    function msgErr(k, msg) {
      var e = $('[data-err="' + k + '"]', d); if (e) e.textContent = msg || '';
      var w = $('[data-campo="' + k + '"]', d); if (w) w.classList.toggle('bad', !!msg);
      var i = F(k); if (i && i.setAttribute && i.type !== 'radio') i.setAttribute('aria-invalid', msg ? 'true' : 'false');
      if (k === 'pago') { var group = $('[data-pago]', form); if (group) group.setAttribute('aria-invalid', msg ? 'true' : 'false'); }
    }
    /* Devuelve el primer elemento con error (o null si todo está bien). */
    function validar(enfocar) {
      var st = K.estado(), ent = C.entregas.filter(function (e) { return e.id === st.entrega; })[0], primero = null;
      var marcar = function (k, msg, nodo) { msgErr(k, msg); if (msg && !primero) primero = nodo; };
      var pend = K.pendientes();
      if (pend.length && !primero) primero = $('.ln--falta .lk', lista);
      marcar('entrega', ent ? '' : 'Elija cómo quiere recibir el pedido', $('input[name="entrega"]', form));
      var opcionesPago = st.entrega==='uber' || st.entrega==='privada' ? ['sinpe','transferencia'] : (st.entrega==='recoger' ? ['sinpe','transferencia','efectivo','visa','mastercard'] : []);
      marcar('pago', opcionesPago.indexOf(st.pago)>=0 ? '' : 'Seleccione una forma de pago disponible para esta modalidad', form.querySelector('[data-pago-for]:not([hidden]) input[name="pago"]'));
      var req = ent ? ent.obligatorios : ['nombre', 'telefono'];
      var nom = (st.nombre || '').trim();
      marcar('nombre', req.indexOf('nombre') >= 0 && nom.length < 2 ? 'Escriba su nombre' : '', F('nombre'));
      var tel = (st.telefono || '').replace(/\D/g, '');
      marcar('telefono', req.indexOf('telefono') >= 0 && (tel.length < 8 || tel.length > 15) ? 'Escriba un teléfono de al menos 8 dígitos' : '', F('telefono'));
      var dir = extra.direccion.trim();
      marcar('direccion', ent && req.indexOf('direccion') >= 0 && dir.length < 8 ? 'Necesitamos la dirección completa para la entrega' : '', F('direccion'));
      marcar('privacidad', $('[data-privacidad]', d).checked ? '' : 'Acepte la política de privacidad para enviar', $('[data-privacidad]', d));
      if (primero && enfocar) {
        primero.focus({ preventScroll: true });
        primero.scrollIntoView({ block: 'center', behavior: quiet() ? 'auto' : 'smooth' });
      }
      return { primero: primero, pendientes: pend.length };
    }
    function enviar(e) {
      if (!K.cuenta()) { e.preventDefault(); toast('Su mesa está vacía', { tipo: 'aviso' }); return; }
      intentado = true;
      var r = validar(true);
      if (r.primero) {
        e.preventDefault();
        toast(r.pendientes ? 'Falta elegir la proteína de ' + plural(r.pendientes, 'platillo', 'platillos') + '.' : 'Revise los datos marcados antes de enviar', { tipo: 'aviso' });
        return;
      }
      /* Mensaje fresco (fecha y hora del momento) dentro del mismo toque:
         el navegador abre el enlace ya actualizado. */
      var m = K.mensaje(extra);
      e.currentTarget.href = K.waURL(m.texto);
      toast('Se abrió WhatsApp con la solicitud ' + m.codigo + ' No se inicia la preparación hasta que el restaurante confirme el pago', { ms: 8000 });
    }
    function copiar() {
      var m = K.mensaje(extra);
      var ok = function () { toast('Mensaje copiado Péguelo en un chat con ' + C.contacto.waDisplay + '.'); };
      var respaldo = function () {
        var ta = el('textarea', { readonly: true, style: null }); ta.value = m.texto;
        ta.style.position = 'fixed'; ta.style.top = '-1000px'; d.appendChild(ta); ta.select();
        var hecho = false; try { hecho = document.execCommand('copy'); } catch (x) {}
        ta.remove(); hecho ? ok() : toast('No se pudo copiar Use «Revisar el mensaje» y cópielo a mano', { tipo: 'aviso' });
      };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(m.texto).then(ok, respaldo); else respaldo();
    }
    function abrir(opener) {
      if (!d) { location.href = '/carta#carta'; return; }
      pintar(); Modal.abrir(d, opener && opener.nodeType ? opener : document.activeElement);
    }
    function init() {
      d = $('#mesa'); if (!d || !K) return;
      lista = $('[data-lineas]', d); form = $('[data-form]', d);
      Modal.preparar(d);
      var st = K.estado();
      /* valores guardados */
      F('nombre').value = st.nombre; F('telefono').value = st.telefono;
      $$('input[name="pago"]', form).forEach(function(r){ r.checked = r.value === st.pago; });
      $$('input[name="entrega"]', form).forEach(function (r) { r.checked = r.value === st.entrega; });
      $$('input[name="entrega"]', form).forEach(function (r) { r.addEventListener('change', function () { K.setDato('entrega', r.value); camposEntrega(); preview(); if (intentado) validar(false); }); });
      $$('input[name="pago"]', form).forEach(function (r) { r.addEventListener('change', function () { K.setDato('pago', r.value); preview(); if (intentado) validar(false); }); });
      ['nombre', 'telefono'].forEach(function (k) { F(k).addEventListener('input', function () { K.setDato(k, F(k).value); preview(); if (intentado) validar(false); }); });
      ['direccion', 'referencia', 'hora', 'notas'].forEach(function (k) { F(k).addEventListener('input', function () { extra[k] = F(k).value; preview(); if (intentado) validar(false); }); });
      $('[data-privacidad]', d).addEventListener('change', function () { if (intentado) validar(false); });
      $('[data-enviar]', d).addEventListener('click', enviar);
      $('[data-copiar]', d).addEventListener('click', copiar);
      $('[data-vaciar]', d).addEventListener('click', function () {
        var c = K.vaciar(); intentado = false;
        toast('Mesa vaciada', { accion: { txt: 'Deshacer', fn: function () { K.deshacerVaciar(c); } } });
      });
      $$('[data-cerrar-ir]', d).forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); irA(a.getAttribute('href'), d); }); });
      $$('[data-abrir-mesa]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.classList.contains('hdr__mesa') && !K.cuenta()) { irA('#carta'); return; }
          abrir(b);
        });
      });
      K.on(pintar);
      pintar();
    }
    return { init: init, abrir: abrir, pintar: pintar };
  })();

  /* ============================ MESAS SUGERIDAS ============================= */
  function initCombos() {
    var host = $('[data-combos]'); if (!host || !K) return;
    host.textContent = '';
    C.combos.forEach(function (cb) {
      var tot = K.totalCombo(cb.items);
      if (isNaN(tot)) { console.warn('[Calaveritas] La mesa sugerida «' + cb.nombre + '» usa un platillo o tamaño que no existe; no se muestra'); return; }
      var art = el('article', { class: 'combo', style: null });
      art.style.setProperty('--ac', 'var(--' + cb.color + ')');
      art.appendChild(el('div', null, [el('h3', { class: 'combo__n', text: cb.nombre }), el('p', { class: 'combo__l', text: cb.lema })]));
      art.appendChild(el('p', { class: 'combo__t', text: cb.texto }));
      var ul = el('ul', { class: 'combo__ls' });
      cb.items.forEach(function (x) {
        var it = M.get(x.id), v = M.variante(it, x.v);
        ul.appendChild(el('li', null, [x.q + ' × ' + it.largo + (v ? ' · ' + v.nombre : ''), el('span', { text: money(M.precio(x.id, x.v || null) * x.q) })]));
      });
      art.appendChild(ul);
      var b = el('button', { type: 'button', class: 'btn btn--dark btn--sm', text: 'Sumar a mi mesa' });
      b.addEventListener('click', function () {
        cb.items.forEach(function (x) { K.agregar({ id: x.id, v: x.v || null, q: x.q, prot: '', pic: null }); });
        var falta = K.pendientes().length;
        toast('«' + cb.nombre + '» está en su mesa' + (falta ? ' Elija la proteína de cada platillo marcado' : ''), { ms: 5000 });
        Mesa.abrir(b);
      });
      art.appendChild(el('div', { class: 'combo__ft' }, [el('p', { class: 'combo__sum' }, ['Suma de platillos', el('b', { text: money(tot) })]), b]));
      host.appendChild(art);
    });
  }

  /* =============================== GALERÍA ================================== */
  function initGaleria() {
    var g = $('[data-gal]'), lb = $('#lb'); if (!g) return;
    var items = $$('.gi', g), tabs = $$('[data-gf]'), vista = items.slice(), idx = 0;
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        var f = t.getAttribute('data-gf');
        tabs.forEach(function (x) { x.setAttribute('aria-pressed', String(x === t)); });
        vista = [];
        items.forEach(function (it) { var ok = f === 'todas' || it.getAttribute('data-cat') === f; it.hidden = !ok; if (ok) vista.push(it); });
      });
    });
    if (!lb) return;
    Modal.preparar(lb);
    var fig = $('[data-lb-fig]', lb), cap = $('[data-lb-cap]', lb), num = $('[data-lb-n]', lb);
    var img = el('img', { alt: '', 'data-lb-img': true, width: 1200, height: 800, decoding: 'async' });
    fig.insertBefore(img, cap);
    function mostrar(i) {
      idx = (i + vista.length) % vista.length;
      var b = $('button', vista[idx]), c = $('.gi__c', vista[idx]);
      img.src = b.getAttribute('data-full'); img.width = +b.getAttribute('data-w'); img.height = +b.getAttribute('data-h');
      img.alt = $('img', b).alt;
      cap.textContent = '';
      cap.appendChild(el('b', { text: $('b', c).textContent })); cap.appendChild(document.createTextNode($('span', c).textContent));
      num.textContent = (idx + 1) + ' / ' + vista.length;
    }
    items.forEach(function (it) {
      var b = $('button', it);
      b.addEventListener('click', function () { mostrar(vista.indexOf(it)); Modal.abrir(lb, b); });
    });
    $('[data-lb-prev]', lb).addEventListener('click', function () { mostrar(idx - 1); });
    $('[data-lb-next]', lb).addEventListener('click', function () { mostrar(idx + 1); });
    lb.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); mostrar(idx - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); mostrar(idx + 1); }
    });
    var x0 = null;
    lb.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend', function (e) {
      if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) mostrar(idx + (dx < 0 ? 1 : -1));
    });
  }

  /* ================== PRIVACIDAD: borrar datos del navegador ================ */
  function initBorrar() {
    $$('[data-borrar-local]').forEach(function (b) {
      b.addEventListener('click', function () {
        var ok = true;
        ['calaveritas.mesa.v3', 'calaveritas.picante', 'calaveritas.mesa.v1'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { ok = false; } });
        var out = $('[data-borrar-out]');
        if (out) out.textContent = ok ? 'Listo: este navegador ya no guarda ningún borrador ni preferencia de Calaveritas' : 'Su navegador no permitió borrar los datos Puede hacerlo desde su configuración de privacidad';
      });
    });
  }

  /* ================================ ARRANQUE ================================ */
  function boot() {
    try {
      if (M) { M.leer(); M.verificarJsonLd(); }
      var conCarta = K && K.init();
      if (!conCarta) K = null;
      initEnlaces(); initHeader(); initHorario(); initMapa(); initBorrar();
      if (K) { Carta.init(); initPref(); Sheet.init(); initAgregar(); Mesa.init(); initCombos(); }
      else {
        $$('[data-abrir-mesa]').forEach(function (b) { b.addEventListener('click', function () { location.href = '/carta#carta'; }); });
      }
      initGaleria();
      window.addEventListener('pageshow', function (e) { if (e.persisted && K) Mesa.pintar(); });
      document.documentElement.classList.add('js');
      CAL.ui = CAL.ui || {};
      CAL.ui.toast = toast; CAL.ui.abrirMesa = Mesa.abrir; CAL.ui.personalizar = Sheet.abrir;
    } catch (err) {
      console.error('[Calaveritas] Error al iniciar:', err);
    }
  }
  function startAfterCatalog() {
    var ready = window.CAL && CAL.menuReady;
    if (ready && typeof ready.then === 'function') ready.then(boot, boot);
    else boot();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startAfterCatalog); else startAfterCatalog();
})();
