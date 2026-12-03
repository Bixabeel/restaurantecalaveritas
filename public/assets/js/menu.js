/* =========================================================================
   CALAVERITAS · DATOS DE LA CARTA
   La carta base de carta.html define los productos y sus variantes.
   Los cambios operativos (precios, texto, categoría y disponibilidad) se
   aplican desde el catálogo central recibido por /api/catalog.

   Atributos que se leen de cada <li class="it">:
     data-plat           identificador único (minúsculas, sin tildes)
     data-nombre         nombre visible
     data-nombre-largo   nombre para el pedido cuando el corto es ambiguo
     data-precio         precio en colones, solo dígitos (si no hay tamaños)
     data-proteinas      lista separada por «|» (selección obligatoria)
     data-picante="1"    admite elegir picante
     data-nota-ej        ejemplo para la nota de cocina (opcional)
   Y de cada botón [data-var] dentro del platillo (tamaños / presentaciones):
     data-var, data-var-nombre, data-precio
   ========================================================================= */
(function () {
  'use strict';
  window.CAL = window.CAL || {};

  var items = {};
  var orden = [];
  var errores = [];

  function money(n) {
    return '₡' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  function entero(v) {
    var n = /^\d+$/.test(String(v || '').trim()) ? parseInt(v, 10) : NaN;
    return n > 0 ? n : NaN;
  }

  function leer() {
    items = {}; orden = []; errores = [];
    var nodos = document.querySelectorAll('li[data-plat]');
    Array.prototype.forEach.call(nodos, function (el) {
      var id = el.getAttribute('data-plat');
      if (items[id]) { errores.push('ID repetido en la carta: ' + id); return; }
      var sec = el.closest('[data-cat]');
      var titulo = sec ? sec.querySelector('.cat__t') : null;
      var vars = Array.prototype.map.call(el.querySelectorAll('[data-var]'), function (b) {
        return { id: b.getAttribute('data-var'), nombre: b.getAttribute('data-var-nombre') || b.getAttribute('data-var'), precio: entero(b.getAttribute('data-precio')), el: b };
      });
      var prot = (el.getAttribute('data-proteinas') || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
      var img = el.querySelector('img');
      var it = {
        id: id,
        nombre: el.getAttribute('data-nombre') || id,
        largo: el.getAttribute('data-nombre-largo') || el.getAttribute('data-nombre') || id,
        cat: sec ? sec.getAttribute('data-cat') : '',
        catNombre: titulo ? titulo.textContent.trim() : '',
        precio: vars.length ? null : entero(el.getAttribute('data-precio')),
        variantes: vars,
        proteinas: prot,
        picante: el.getAttribute('data-picante') === '1',
        notaEj: el.getAttribute('data-nota-ej') || '',
        img: img,
        el: el,
        ok: el.getAttribute('data-active') !== '0'
      };
      if (!vars.length && isNaN(it.precio)) { it.ok = false; errores.push('Precio inválido en ' + id); }
      vars.forEach(function (v) { if (isNaN(v.precio)) { it.ok = false; errores.push('Precio inválido en ' + id + ' / ' + v.id); } });
      it.opciones = vars.length > 0 || prot.length > 0;
      items[id] = it; orden.push(id);
    });
    pintarPrecios();
    if (errores.length) console.error('[Calaveritas] Revise la carta:', errores);
    return orden.length;
  }

  /* El precio visible se reescribe desde data-precio: así lo que ve la persona
     es exactamente lo que usa el carrito. Si el texto escrito a mano no
     coincidía, se avisa en consola para corregir index.html. */
  function pintarPrecios() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-precio-txt]'), function (t) {
      var host = t.closest('[data-var]') || t.closest('[data-plat]');
      var n = host ? entero(host.getAttribute('data-precio')) : NaN;
      if (isNaN(n)) return;
      var esperado = money(n);
      if (t.textContent.trim() !== esperado) {
        errores.push('Precio visible distinto de data-precio en ' + (host.getAttribute('data-plat') || host.getAttribute('data-var')) + ': «' + t.textContent.trim() + '» → ' + esperado);
        t.textContent = esperado;
      }
    });
  }

  function get(id) { return items[id] || null; }
  function variante(it, vid) {
    if (!it || !vid) return null;
    for (var i = 0; i < it.variantes.length; i++) if (it.variantes[i].id === vid) return it.variantes[i];
    return null;
  }
  /* Precio unitario real de un platillo + variante. NaN si la combinación no existe. */
  function precio(id, vid) {
    var it = get(id); if (!it || !it.ok) return NaN;
    if (it.variantes.length) { var v = variante(it, vid); return v ? v.precio : NaN; }
    return it.precio;
  }

  /* Compara el JSON-LD del <head> con la carta. Devuelve la lista de
     diferencias (vacía si todo coincide). Se ejecuta al cargar. */
  function verificarJsonLd() {
    var dif = [];
    var s = document.querySelector('script[type="application/ld+json"]');
    if (!s) return dif;
    var data;
    try { data = JSON.parse(s.textContent); } catch (e) { return ['JSON-LD con error de sintaxis']; }
    if (!data.hasMenu) return dif;
    var secciones = (data.hasMenu && data.hasMenu.hasMenuSection) || [];
    var vistos = {};
    secciones.forEach(function (sec) {
      (sec.hasMenuItem || []).forEach(function (mi) {
        var id = String(mi['@id'] || '').split('#p-')[1];
        var it = get(id);
        if (!it) { dif.push('JSON-LD menciona un platillo que no está en la carta: ' + (mi.name || id)); return; }
        vistos[id] = true;
        var ofs = [].concat(mi.offers || []);
        if (it.variantes.length) {
          if (ofs.length !== it.variantes.length) dif.push('Número de tamaños distinto en ' + id);
          it.variantes.forEach(function (v, i) {
            if (!ofs[i] || parseInt(ofs[i].price, 10) !== v.precio) dif.push('Precio JSON-LD distinto en ' + id + ' / ' + v.id);
          });
        } else if (!ofs[0] || parseInt(ofs[0].price, 10) !== it.precio) {
          dif.push('Precio JSON-LD distinto en ' + id);
        }
      });
    });
    orden.forEach(function (id) { if (!vistos[id]) dif.push('Platillo sin entrada en JSON-LD: ' + id); });
    if (dif.length) console.warn('[Calaveritas] JSON-LD y carta no coinciden:', dif);
    return dif;
  }



  /* -------------------------- catálogo sincronizado ---------------------------
     El Worker es la fuente de verdad de las modificaciones. El JSON estático
     solo es el respaldo de arranque y de contingencia, nunca el panel de edición.
  */
  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function fmt(n) { return '₡' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function categoryList(id) {
    var section = document.querySelector('[data-cat="' + id + '"]');
    if (!section) return null;
    var list = section.querySelector('.cat__ls');
    if (!list) { list = node('ul','cat__ls'); section.appendChild(list); }
    return list;
  }
  function ensureCategory(c) {
    var found = document.querySelector('[data-cat="' + c.id + '"]');
    if (found) return found;
    var grid = document.querySelector('#carta-g');
    if (!grid) return null;
    var sec = node('section','cat'); sec.id = 'cat-' + c.id; sec.setAttribute('data-cat',c.id); sec.setAttribute('aria-labelledby','h-' + c.id);
    var hd = node('header','cat__hd');
    hd.appendChild(node('p','cat__n',c.number || ''));
    var h = node('h3','cat__t',c.name); h.id='h-'+c.id; hd.appendChild(h);
    if (c.description) hd.appendChild(node('p','cat__d',c.description));
    sec.appendChild(hd); sec.appendChild(node('ul','cat__ls')); grid.appendChild(sec);
    var sc = document.querySelector('[data-cats-sc]');
    if (sc && !sc.querySelector('[data-filtro="'+c.id+'"]')) {
      var b=node('button','chip',c.name); b.type='button'; b.setAttribute('data-filtro',c.id); b.setAttribute('aria-pressed','false');
      b.appendChild(node('i','')); b.lastChild.setAttribute('data-n',''); sc.appendChild(b);
    }
    return sec;
  }
  function updateExisting(o) {
    var li = document.querySelector('li[data-plat="'+o.id+'"]');
    if (!li) return;
    if (o.name) {
      li.setAttribute('data-nombre',o.name);
      var h=li.querySelector('.it__n'); if(h) h.textContent=o.name;
      var add=li.querySelector('[data-add]');
      if(add) add.setAttribute('aria-label',(li.querySelector('[data-var], [data-proteinas]')?'Elegir ':'Agregar ')+o.name);
    }
    if (o.longName) li.setAttribute('data-nombre-largo',o.longName);
    if (Number.isInteger(o.price) && o.price>0 && !li.querySelector('[data-var]')) li.setAttribute('data-precio',String(o.price));
    if (o.prices && typeof o.prices === 'object') {
      Array.prototype.forEach.call(li.querySelectorAll('[data-var]'), function (button) {
        var variantId = button.getAttribute('data-var');
        var variantPrice = o.prices[variantId];
        if (Number.isInteger(variantPrice) && variantPrice > 0) {
          button.setAttribute('data-precio', String(variantPrice));
          var priceNode = button.querySelector('[data-precio-txt]');
          if (priceNode) priceNode.textContent = fmt(variantPrice);
        }
      });
    }
    if (o.proteins) li.setAttribute('data-proteinas',o.proteins.join('|'));
    if (o.picante !== undefined) li.setAttribute('data-picante',o.picante?'1':'0');
    if (o.active !== undefined) li.setAttribute('data-active',o.active ? '1' : '0');
    if (o.category && li.closest('[data-cat]') && li.closest('[data-cat]').getAttribute('data-cat')!==o.category) {
      var target=categoryList(o.category); if(target) target.appendChild(li);
    }
    if (o.description !== undefined) {
      var box=li.querySelector('.it__b');
      if (box) {
        var d=box.querySelector('.it__d');
        if (!d && o.description) { d=node('p','it__d'); var hd=box.querySelector('.it__hd'); if(hd && hd.nextSibling) box.insertBefore(d,hd.nextSibling); else box.appendChild(d); }
        if (d) { d.textContent=o.description; d.style.whiteSpace='pre-line'; if(!o.description) d.remove(); }
      }
    }
    if (Array.isArray(o.tags)) {
      var box=li.querySelector('.it__b');
      if (box) {
        var old=box.querySelector('.it__tags'); if(old) old.remove();
        if(o.tags.length) { var row=node('p','it__tags'); o.tags.forEach(function(t){row.appendChild(node('span','tg',t));}); box.appendChild(row); }
      }
    }
    var priceText=li.querySelector('.it__p[data-precio-txt]');
    if(priceText && Number.isInteger(o.price)) priceText.textContent=fmt(o.price);
  }
  function addNewItem(o) {
    if (!o || !/^[a-z0-9-]{2,60}$/.test(o.id||'') || !o.name || !Number.isInteger(o.price) || o.price<=0) return;
    if (document.querySelector('li[data-plat="'+o.id+'"]')) return;
    var list=categoryList(o.category); if(!list) return;
    var li=node('li','it'); li.id='p-'+o.id; li.setAttribute('data-plat',o.id); li.setAttribute('data-nombre',o.name); li.setAttribute('data-precio',String(o.price));
    if(o.longName) li.setAttribute('data-nombre-largo',o.longName);
    if(Array.isArray(o.proteins) && o.proteins.length) li.setAttribute('data-proteinas',o.proteins.join('|'));
    if(o.picante) li.setAttribute('data-picante','1');
    if(o.active===false) li.setAttribute('data-active','0');
    var box=node('div','it__b'); var hd=node('div','it__hd'); hd.appendChild(node('h4','it__n',o.name)); hd.appendChild(node('span','it__p',fmt(o.price))); hd.lastChild.setAttribute('data-precio-txt',''); box.appendChild(hd);
    if(o.description) { var d=node('p','it__d',o.description); d.style.whiteSpace='pre-line'; box.appendChild(d); }
    if(o.tag) { var tags=node('p','it__tags'); tags.appendChild(node('span','tg',o.tag)); box.appendChild(tags); }
    li.appendChild(box);
    var btn=node('button','it__add'); btn.type='button'; btn.setAttribute('data-add',''); btn.setAttribute('aria-label','Agregar '+o.name);
    var svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('aria-hidden','true'); svg.setAttribute('width','16'); svg.setAttribute('height','16');
    var use=document.createElementNS('http://www.w3.org/2000/svg','use'); use.setAttribute('href','#i-plus'); svg.appendChild(use); btn.appendChild(svg);
    btn.appendChild(node('span','', 'Agregar')); var qty=node('span','it__q'); qty.setAttribute('data-q',''); qty.hidden=true; btn.appendChild(qty); li.appendChild(btn); list.appendChild(li);
  }
  function aplicarCatalogo(data) {
    if (!data || !Array.isArray(data.categories) || !Array.isArray(data.overrides) || !Array.isArray(data.items)) {
      throw new Error('La estructura del catálogo no es válida');
    }
    (data.categories||[]).forEach(ensureCategory);
    (data.overrides||[]).forEach(updateExisting);
    (data.items||[]).forEach(addNewItem);
    return true;
  }
  function cargarComplementos() {
    if (!document.querySelector('#carta-g')) return Promise.resolve(true);
    return fetch('/api/catalog',{cache:'no-store',headers:{'Accept':'application/json'}})
      .then(function(r){ if(!r.ok) throw new Error('API de catálogo no disponible ('+r.status+')'); return r.json(); })
      .then(function(record){ return aplicarCatalogo(record.catalog); })
      .catch(function(apiError){
        console.warn('[Calaveritas] API de catálogo no disponible; se intenta el catálogo estático de respaldo',apiError);
        return fetch('/assets/data/menu-extra.json',{cache:'no-store'})
          .then(function(r){ if(!r.ok) throw new Error('No se pudo leer el catálogo de respaldo'); return r.json(); })
          .then(function(data){
            aplicarCatalogo(data);
            var grid = document.querySelector('#carta-g');
            if (grid && !document.querySelector('.catalog-fallback-notice')) {
              var notice = document.createElement('p');
              notice.className = 'catalog-fallback-notice';
              notice.setAttribute('role', 'alert');
              notice.textContent = 'La carta está mostrando una copia de respaldo porque el servicio de actualización no está disponible. Antes de confirmar su pedido, consulte por WhatsApp los precios y la disponibilidad vigentes.';
              grid.parentNode.insertBefore(notice, grid);
            }
            return true;
          })
          .catch(function(staticError){ console.error('[Calaveritas] Se usa la carta HTML base; no se cargaron complementos',staticError); return false; });
      });
  }

  CAL.menu = {
    leer: leer, get: get, variante: variante, precio: precio, money: money,
    ids: function () { return orden.filter(function (id) { return items[id] && items[id].ok; }); },
    errores: function () { return errores.slice(); },
    verificarJsonLd: verificarJsonLd
  };
  CAL.menuReady = cargarComplementos();
})();
