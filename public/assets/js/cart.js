/* =========================================================================
   CALAVERITAS · LÓGICA DEL PEDIDO («Mi mesa»)
   Sin DOM: estado, reglas, totales, borrador local y mensaje de WhatsApp.
   Depende de CAL.config y CAL.menu.

   Una línea del pedido:
     { uid, id, v, prot, pic, nota, q }
     v    → id de la variante (tamaño/presentación) o null
     prot → proteína elegida, '' si falta elegirla
     pic  → 'suave' | 'medio' | 'fuerte' elegido para ESTE platillo,
            o null = sigue la preferencia general («Mi picante»)
   Dos líneas con el mismo platillo, variante, proteína, picante y nota se
   suman; si algo cambia, quedan separadas.
   ========================================================================= */
(function () {
  'use strict';
  window.CAL = window.CAL || {};
  var C = CAL.config, M = CAL.menu;

  var KEY = 'calaveritas.mesa.v3';
  var KEY_PIC = 'calaveritas.picante';
  var LEGADO = ['calaveritas.mesa.v1'];
  var MAX_Q = 50, MAX_NOTA = 140;

  var st = { codigo: '', lineas: [], entrega: '', nombre: '', telefono: '', pago: '' };
  var subs = [];
  var activo = false;

  /* ----------------------------- almacenamiento ----------------------------- */
  function leerLS(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function escribirLS(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function borrarLS(k) { try { window.localStorage.removeItem(k); } catch (e) {} }

  function limpiarTexto(s, max) {
    return String(s || '').replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max);
  }
  function picValido(p) { return C.picantes.some(function (x) { return x.id === p; }); }

  /* Normaliza una línea contra la carta actual. Devuelve null si ya no es válida. */
  function sanear(l) {
    var it = M.get(l && l.id);
    if (!it || !it.ok) return null;
    var v = it.variantes.length ? (M.variante(it, l.v) ? l.v : null) : null;
    if (it.variantes.length && !v) return null;
    var prot = it.proteinas.length && it.proteinas.indexOf(l.prot) >= 0 ? l.prot : '';
    var pic = it.picante && picValido(l.pic) ? l.pic : null;
    var q = Math.min(MAX_Q, Math.max(1, parseInt(l.q, 10) || 1));
    return { uid: l.uid || nuevoUid(), id: it.id, v: v, prot: prot, pic: pic, nota: limpiarTexto(l.nota, MAX_NOTA), q: q };
  }

  function cargar() {
    LEGADO.forEach(borrarLS);
    try { window.sessionStorage.removeItem('calaveritas.pic'); } catch (e) {}
    var raw = leerLS(KEY);
    if (!raw) return;
    try {
      var o = JSON.parse(raw);
      st.codigo = /^[A-Z]{2,5}-[A-Z0-9]{4,8}$/.test(o.codigo || '') ? o.codigo : '';
      st.lineas = (Array.isArray(o.lineas) ? o.lineas : []).map(sanear).filter(Boolean);
      st.entrega = C.entregas.some(function (e) { return e.id === o.entrega; }) ? o.entrega : '';
      st.nombre = limpiarTexto(o.nombre, 60);
      st.telefono = limpiarTexto(o.telefono, 20);
      st.pago = C.pagos && C.pagos[o.pago] ? o.pago : '';
    } catch (e) { /* borrador dañado: se ignora */ }
  }
  /* Solo se guardan platillos, modalidad, nombre y teléfono. La dirección,
     la referencia, la hora y las notas generales no salen de la memoria. */
  function guardar() {
    if (!activo) return;
    escribirLS(KEY, JSON.stringify({ v: 4, codigo: st.codigo, lineas: st.lineas, entrega: st.entrega, nombre: st.nombre, telefono: st.telefono, pago: st.pago }));
  }

  function nuevoUid() { return 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function nuevoCodigo() {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    var r = new Uint8Array(6);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(r); else for (var i = 0; i < 6; i++) r[i] = Math.random() * 256;
    for (var j = 0; j < 6; j++) s += abc[r[j] % abc.length];
    return C.pedido.prefijoCodigo + '-' + s;
  }

  function avisar(tipo, extra) { guardar(); subs.forEach(function (fn) { try { fn(tipo, extra); } catch (e) { console.error(e); } }); }

  /* --------------------------- preferencia picante -------------------------- */
  function picPref() { var p = leerLS(KEY_PIC); return picValido(p) ? p : C.picantePredeterminado; }
  function setPicPref(p) { if (!picValido(p)) return; escribirLS(KEY_PIC, p); avisar('pref'); }
  function picNombre(id) { var x = C.picantes.filter(function (p) { return p.id === id; })[0]; return x ? x.nombre : ''; }
  /* El picante elegido en el platillo manda; si no hay, la preferencia general. */
  function picEfectivo(l) { var it = M.get(l.id); if (!it || !it.picante) return null; return l.pic || picPref(); }

  /* ------------------------------- operaciones ------------------------------ */
  function clave(l) { return [l.id, l.v || '', l.prot || '', l.pic || 'auto', (l.nota || '').toLowerCase()].join('|'); }
  function buscar(uid) { for (var i = 0; i < st.lineas.length; i++) if (st.lineas[i].uid === uid) return st.lineas[i]; return null; }

  function agregar(datos) {
    var l = sanear(datos);
    if (!l) return null;
    if (!st.codigo) st.codigo = nuevoCodigo();
    var k = clave(l);
    var igual = st.lineas.filter(function (x) { return clave(x) === k; })[0];
    if (igual) { igual.q = Math.min(MAX_Q, igual.q + l.q); avisar('agregar', igual); return igual; }
    st.lineas.push(l); avisar('agregar', l); return l;
  }
  /* Cambia una línea. Si queda idéntica a otra, se fusionan. */
  function actualizar(uid, cambios) {
    var l = buscar(uid); if (!l) return null;
    var nueva = sanear({ uid: uid, id: l.id, v: 'v' in cambios ? cambios.v : l.v, prot: 'prot' in cambios ? cambios.prot : l.prot,
      pic: 'pic' in cambios ? cambios.pic : l.pic, nota: 'nota' in cambios ? cambios.nota : l.nota, q: 'q' in cambios ? cambios.q : l.q });
    if (!nueva) return null;
    var i = st.lineas.indexOf(l); st.lineas[i] = nueva;
    var k = clave(nueva);
    var otra = st.lineas.filter(function (x) { return x !== nueva && clave(x) === k; })[0];
    if (otra) { otra.q = Math.min(MAX_Q, otra.q + nueva.q); st.lineas.splice(st.lineas.indexOf(nueva), 1); avisar('actualizar', otra); return otra; }
    avisar('actualizar', nueva); return nueva;
  }
  function cantidad(uid, q) {
    var l = buscar(uid); if (!l) return;
    q = parseInt(q, 10) || 0;
    if (q <= 0) return quitar(uid);
    l.q = Math.min(MAX_Q, q); avisar('cantidad', l);
  }
  function quitar(uid) {
    var i = st.lineas.findIndex(function (l) { return l.uid === uid; });
    if (i < 0) return null;
    var l = st.lineas.splice(i, 1)[0];
    avisar('quitar', { linea: l, pos: i });
    return { linea: l, pos: i };
  }
  function restaurar(info) { if (!info || !info.linea) return; st.lineas.splice(Math.min(info.pos, st.lineas.length), 0, info.linea); avisar('restaurar'); }
  function vaciar() {
    var copia = { lineas: st.lineas.slice(), codigo: st.codigo };
    st.lineas = []; st.codigo = ''; avisar('vaciar'); return copia;
  }
  function deshacerVaciar(c) { if (!c) return; st.lineas = c.lineas; st.codigo = c.codigo; avisar('restaurar'); }
  function setDato(k, v) {
    if (k === 'entrega') st.entrega = C.entregas.some(function (e) { return e.id === v; }) ? v : '';
    else if (k === 'nombre') st.nombre = limpiarTexto(v, 60);
    else if (k === 'telefono') st.telefono = limpiarTexto(v, 20);
    else if (k === 'pago') st.pago = C.pagos && C.pagos[v] ? v : '';
    guardar();
  }

  /* --------------------------------- cálculos ------------------------------- */
  function unitario(l) { return M.precio(l.id, l.v); }
  function subtotalLinea(l) { return unitario(l) * l.q; }
  function total() { return st.lineas.reduce(function (a, l) { var s = subtotalLinea(l); return a + (isNaN(s) ? 0 : s); }, 0); }
  function cuenta() { return st.lineas.reduce(function (a, l) { return a + l.q; }, 0); }
  function cuentaDe(id) { return st.lineas.reduce(function (a, l) { return a + (l.id === id ? l.q : 0); }, 0); }
  function faltaProteina(l) { var it = M.get(l.id); return !!(it && it.proteinas.length && !l.prot); }
  function pendientes() { return st.lineas.filter(faltaProteina); }

  /* Precio de una mesa sugerida con los precios actuales. NaN si algo no existe. */
  function totalCombo(items) {
    return items.reduce(function (a, x) { return a + M.precio(x.id, x.v || null) * (x.q || 1); }, 0);
  }

  function nombreLinea(l) {
    var it = M.get(l.id); if (!it) return l.id;
    var v = M.variante(it, l.v);
    return it.largo + (v ? ' · ' + v.nombre : '');
  }

  /* ------------------------------ fecha y hora CR --------------------------- */
  function fechaLocal(d) {
    d = d || new Date();
    try {
      var f = new Intl.DateTimeFormat('es-CR', { timeZone: C.zonaHoraria, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
      var h = new Intl.DateTimeFormat('es-CR', { timeZone: C.zonaHoraria, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
      return f.charAt(0).toUpperCase() + f.slice(1) + ', ' + h + ' (hora de Costa Rica)';
    } catch (e) { return d.toLocaleString('es-CR'); }
  }

  /* --------------------------- mensaje de WhatsApp -------------------------- */
  /* extra: { direccion, referencia, hora, notas } (datos que no se guardan) */
  function mensaje(extra, ahora) {
    extra = extra || {};
    var L = [], ent = C.entregas.filter(function (e) { return e.id === st.entrega; })[0];
    var codigo = st.codigo || nuevoCodigo();
    L.push(C.pedido.saludo, '');
    L.push('*Pedido ' + codigo + '*');
    L.push(fechaLocal(ahora));
    L.push('');
    L.push('*Cliente*');
    L.push('Nombre: ' + (st.nombre || '—'));
    L.push('Teléfono: ' + (st.telefono || '—'));
    L.push('Modalidad: ' + (ent ? ent.nombre : 'por definir'));
    L.push('Método de pago: ' + (C.pagos[st.pago] || 'Por definir'));
    if (ent && (ent.id === 'uber' || ent.id === 'privada')) {
      L.push('Estado del pago: PENDIENTE DE CONFIRMACIÓN DEL RESTAURANTE');
      L.push('Condición: no iniciar preparación hasta verificar el SINPE o la transferencia');
    } else if (ent && ent.id === 'recoger') {
      L.push('Estado del pago: PENDIENTE DE PAGO/VALIDACIÓN EN EL LOCAL');
      L.push('Condición: no iniciar preparación hasta confirmar el pago anticipado o en caja');
    }
    if (ent && ent.campos.indexOf('direccion') >= 0) L.push('Dirección: ' + (limpiarTexto(extra.direccion, 240) || '—'));
    if (ent && ent.campos.indexOf('referencia') >= 0 && extra.referencia) L.push('Referencia: ' + limpiarTexto(extra.referencia, 120));
    if (ent && ent.id === 'recoger') L.push('Hora de recogida: ' + (limpiarTexto(extra.hora, 10) || 'lo antes posible'));
    L.push('');
    L.push('*Platillos*');
    st.lineas.forEach(function (l, i) {
      var it = M.get(l.id), u = unitario(l);
      L.push((i + 1) + '. ' + l.q + ' × ' + nombreLinea(l) + ' — ' + M.money(u * l.q));
      if (l.q > 1) L.push('   Precio unitario: ' + M.money(u));
      if (it && it.proteinas.length) L.push('   Proteína: ' + (l.prot || 'FALTA ELEGIR'));
      var pe = picEfectivo(l); if (pe) L.push('   Picante: ' + picNombre(pe));
      if (l.nota) L.push('   Nota para cocina: ' + l.nota);
    });
    L.push('');
    L.push('Artículos: ' + cuenta());
    L.push('*Subtotal estimado: ' + M.money(total()) + '*');
    L.push(C.pedido.aviso);
    var notas = limpiarTexto(extra.notas, 300);
    if (notas) { L.push(''); L.push('Notas generales: ' + notas); }
    L.push('');
    L.push(C.pedido.cierre);
    return { texto: L.join('\n'), codigo: codigo };
  }
  function waURL(texto) { return 'https://wa.me/' + C.contacto.waNumero + '?text=' + encodeURIComponent(texto); }

  function init() {
    if (!M || !M.ids().length) return false;   // sin carta en la página: no se toca el borrador
    activo = true; cargar(); return true;
  }

  CAL.cart = {
    init: init, on: function (fn) { subs.push(fn); },
    estado: function () { return st; }, lineas: function () { return st.lineas.slice(); }, buscar: buscar,
    agregar: agregar, actualizar: actualizar, cantidad: cantidad, quitar: quitar, restaurar: restaurar,
    vaciar: vaciar, deshacerVaciar: deshacerVaciar, setDato: setDato,
    unitario: unitario, subtotalLinea: subtotalLinea, total: total, cuenta: cuenta, cuentaDe: cuentaDe,
    faltaProteina: faltaProteina, pendientes: pendientes, totalCombo: totalCombo, nombreLinea: nombreLinea,
    picPref: picPref, setPicPref: setPicPref, picEfectivo: picEfectivo, picNombre: picNombre,
    mensaje: mensaje, waURL: waURL, fechaLocal: fechaLocal,
    claves: { mesa: KEY, picante: KEY_PIC }
  };
})();
