(function () {
  'use strict';

  var $ = function (selector, root) { return (root || document).querySelector(selector); };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  var catalog = null;
  var revision = 0;
  var baseProducts = [];
  var baseById = Object.create(null);
  var categories = Object.create(null);
  var dirty = false;
  var busy = false;

  var els = {
    connection: $('#connection-state'), revision: $('#revision-state'), updated: $('#updated-state'),
    picker: $('#product-picker'), editForm: $('#edit-form'), editName: $('#edit-name'), editLong: $('#edit-long-name'),
    editPrice: $('#edit-price'), singleWrap: $('#single-price-wrap'), variantWrap: $('#variant-price-wrap'),
    variantPrices: $('#variant-prices'), editCategory: $('#edit-category'), editTags: $('#edit-tags'),
    editDescription: $('#edit-description'), editProteins: $('#edit-proteins'), editSpicy: $('#edit-spicy'),
    editActive: $('#edit-active'), saveProduct: $('#save-product'), resetEdit: $('#reset-edit'), editStatus: $('#edit-status'),
    newForm: $('#new-form'), newName: $('#new-name'), newPrice: $('#new-price'), newCategory: $('#new-category'),
    newDescription: $('#new-description'), newProteins: $('#new-proteins'), newTag: $('#new-tag'), newSpicy: $('#new-spicy'),
    addProduct: $('#add-product'), newStatus: $('#new-status'), filter: $('#catalog-filter'), list: $('#catalog-list'),
    empty: $('#catalog-empty'), reload: $('#reload-catalog'), export: $('#export-catalog'), import: $('#import-catalog'),
    catalogStatus: $('#catalog-status')
  };

  function announce(node, message, error) {
    if (!node) return;
    node.textContent = message;
    node.classList.toggle('is-error', !!error);
  }

  function clean(value, max) {
    return String(value == null ? '' : value).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max);
  }

  function splitList(value, maxItems, maxLength) {
    var seen = Object.create(null);
    return String(value || '').split(/[|,]/).map(function (x) { return clean(x, maxLength); }).filter(function (x) {
      var key = x.toLocaleLowerCase('es-CR');
      if (!x || seen[key]) return false;
      seen[key] = true;
      return true;
    }).slice(0, maxItems);
  }

  function slug(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 52);
  }

  function money(value) {
    return '₡' + Number(value || 0).toLocaleString('es-CR');
  }

  function todayCR() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (error) { return new Date().toISOString().slice(0, 10); }
  }

  function setBusy(value) {
    busy = !!value;
    // Freeze every editable control during a network write so the UI cannot
    // drift from the exact snapshot being sent to the server.
    $$('.admin-main input, .admin-main select, .admin-main textarea, .admin-main button').forEach(function (node) {
      node.disabled = busy || !catalog;
    });
  }

  function markDirty(message) {
    dirty = true;
    if (els.connection) els.connection.textContent = 'Cambios sin guardar';
    if (els.catalogStatus) announce(els.catalogStatus, message || 'Tiene cambios pendientes. Guárdelos antes de salir.', false);
  }

  function readBaseCatalog() {
    return fetch('/carta', { cache: 'no-store' }).then(function (response) {
      if (!response.ok) throw new Error('No se pudo leer la carta base');
      return response.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      baseProducts = $$("li[data-plat]", doc).map(function (li) {
        var category = li.closest('[data-cat]');
        var variants = $$('[data-var]', li).map(function (button) {
          return {
            id: button.getAttribute('data-var'),
            name: button.getAttribute('data-var-nombre') || button.getAttribute('data-var'),
            price: Number(button.getAttribute('data-precio'))
          };
        });
        var price = Number(li.getAttribute('data-precio'));
        return {
          id: li.getAttribute('data-plat'),
          name: li.getAttribute('data-nombre') || (li.querySelector('.it__n') || {}).textContent || li.getAttribute('data-plat'),
          longName: li.getAttribute('data-nombre-largo') || '',
          category: category ? category.getAttribute('data-cat') : 'menu',
          price: Number.isSafeInteger(price) && price > 0 ? price : null,
          variants: variants,
          description: (li.querySelector('.it__d') || {}).textContent || '',
          proteins: String(li.getAttribute('data-proteinas') || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean),
          picante: li.getAttribute('data-picante') === '1',
          tags: $$('.it__tags span', li).map(function (tag) { return tag.textContent.trim(); })
        };
      });
      baseById = Object.create(null);
      baseProducts.forEach(function (item) { baseById[item.id] = item; });
      categories = Object.create(null);
      $$('#carta-g [data-cat]', doc).forEach(function (section) {
        categories[section.getAttribute('data-cat')] = (section.querySelector('.cat__t') || {}).textContent || section.getAttribute('data-cat');
      });
      return baseProducts;
    });
  }

  function categoryName(id) {
    if (categories[id]) return categories[id];
    var extra = catalog && catalog.categories.find(function (item) { return item.id === id; });
    return extra ? extra.name : id;
  }

  function categoryOptions(selected) {
    var ids = Object.keys(categories);
    (catalog ? catalog.categories : []).forEach(function (item) { if (ids.indexOf(item.id) < 0) ids.push(item.id); });
    var html = ids.map(function (id) {
      var label = categoryName(id);
      return { id: id, name: label };
    }).sort(function (a, b) { return a.name.localeCompare(b.name, 'es-CR'); });
    return html;
  }

  function fillCategorySelect(select, selected) {
    select.textContent = '';
    categoryOptions(selected).forEach(function (item) {
      var option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.name;
      select.appendChild(option);
    });
    if (selected && select.querySelector('option[value="' + selected + '"]')) select.value = selected;
  }

  function getOverride(id) {
    return catalog.overrides.find(function (item) { return item.id === id; }) || null;
  }

  function resolveProduct(id) {
    var custom = catalog.items.find(function (item) { return item.id === id; });
    if (custom) {
      return {
        id: custom.id, source: 'custom', name: custom.name, longName: custom.longName || '',
        category: custom.category, price: custom.price, variants: [], description: custom.description || '',
        proteins: custom.proteins || [], picante: !!custom.picante,
        tags: custom.tag ? [custom.tag] : [], active: custom.active !== false
      };
    }
    var base = baseById[id];
    if (!base) return null;
    var override = getOverride(id) || {};
    return {
      id: base.id, source: 'base', name: override.name || base.name,
      longName: override.longName || base.longName,
      category: override.category || base.category,
      price: Number.isSafeInteger(override.price) ? override.price : base.price,
      variants: base.variants.map(function (v) {
        return { id: v.id, name: v.name, price: (override.prices && Number.isSafeInteger(override.prices[v.id])) ? override.prices[v.id] : v.price };
      }),
      description: override.description !== undefined ? override.description : base.description,
      proteins: Array.isArray(override.proteins) ? override.proteins : base.proteins,
      picante: override.picante !== undefined ? override.picante : base.picante,
      tags: Array.isArray(override.tags) ? override.tags : base.tags,
      active: override.active !== false
    };
  }

  function allProducts() {
    var products = baseProducts.map(function (item) { return resolveProduct(item.id); });
    catalog.items.forEach(function (item) { products.push(resolveProduct(item.id)); });
    return products.filter(Boolean);
  }

  function renderPicker(selected) {
    els.picker.textContent = '';
    allProducts().sort(function (a, b) { return a.name.localeCompare(b.name, 'es-CR'); }).forEach(function (item) {
      var option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.name + ' · ' + categoryName(item.category) + (item.active ? '' : ' · No disponible');
      els.picker.appendChild(option);
    });
    if (selected) els.picker.value = selected;
  }

  function renderVariantPrices(product) {
    els.variantPrices.textContent = '';
    product.variants.forEach(function (variant) {
      var row = document.createElement('div');
      row.className = 'admin-variant-row';
      var label = document.createElement('label');
      label.textContent = variant.name;
      var input = document.createElement('input');
      input.type = 'number'; input.min = '1'; input.max = '10000000'; input.step = '1';
      input.required = true; input.value = String(variant.price); input.setAttribute('data-variant-price', variant.id);
      input.setAttribute('aria-label', 'Precio de ' + variant.name);
      input.addEventListener('input', function () { markDirty('Cambie los precios de las presentaciones y guarde para sincronizarlos.'); });
      row.appendChild(label); row.appendChild(input); els.variantPrices.appendChild(row);
    });
  }

  function loadEditor(id) {
    var product = resolveProduct(id);
    if (!product) return;
    els.editName.value = product.name;
    els.editLong.value = product.longName || '';
    els.editDescription.value = product.description || '';
    els.editProteins.value = (product.proteins || []).join(', ');
    els.editTags.value = (product.tags || []).join(', ');
    els.editSpicy.checked = !!product.picante;
    els.editActive.checked = product.active;
    fillCategorySelect(els.editCategory, product.category);
    if (product.variants.length) {
      els.singleWrap.hidden = true;
      els.variantWrap.hidden = false;
      renderVariantPrices(product);
    } else {
      els.singleWrap.hidden = false;
      els.variantWrap.hidden = true;
      els.editPrice.value = product.price || '';
      els.variantPrices.textContent = '';
    }
    announce(els.editStatus, product.source === 'custom' ? 'Producto adicional · puede editarse o eliminarse del catálogo.' : 'Producto base · puede cambiar su información y disponibilidad.', false);
  }

  function renderList() {
    var query = clean(els.filter.value, 100).toLocaleLowerCase('es-CR');
    els.list.textContent = '';
    var products = allProducts().filter(function (product) {
      return !query || (product.name + ' ' + categoryName(product.category)).toLocaleLowerCase('es-CR').indexOf(query) >= 0;
    }).sort(function (a, b) { return a.name.localeCompare(b.name, 'es-CR'); });
    products.forEach(function (product) {
      var row = document.createElement('article');
      row.className = 'admin-product admin-product--row' + (product.active ? '' : ' is-inactive');
      var copy = document.createElement('div');
      var title = document.createElement('strong'); title.textContent = product.name;
      var meta = document.createElement('small');
      meta.textContent = categoryName(product.category) + ' · ' + (product.variants.length ? product.variants.length + ' presentaciones' : money(product.price));
      var state = document.createElement('span'); state.className = 'admin-product__state'; state.textContent = product.active ? 'Disponible' : 'Oculto de la carta';
      copy.appendChild(title); copy.appendChild(meta); copy.appendChild(state);
      var edit = document.createElement('button'); edit.type = 'button'; edit.className = 'admin-remove'; edit.textContent = 'Editar';
      edit.addEventListener('click', function () { els.picker.value = product.id; loadEditor(product.id); window.scrollTo({ top: 0, behavior: 'smooth' }); });
      row.appendChild(copy); row.appendChild(edit);
      if (product.source === 'custom') {
        var remove = document.createElement('button'); remove.type = 'button'; remove.className = 'admin-remove'; remove.textContent = 'Eliminar';
        remove.addEventListener('click', function () {
          if (!window.confirm('¿Eliminar permanentemente «' + product.name + '» del catálogo?')) return;
          catalog.items = catalog.items.filter(function (item) { return item.id !== product.id; });
          markDirty('Producto eliminado del borrador local. Guarde el catálogo para confirmar el cambio.');
          saveCatalog();
        });
        row.appendChild(remove);
      }
      els.list.appendChild(row);
    });
    els.empty.hidden = products.length > 0;
  }

  function updateHeader(record) {
    revision = record.revision;
    els.revision.textContent = 'Revisión: ' + revision;
    els.updated.textContent = 'Actualizado: ' + new Date(record.updatedAt).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica' });
    els.connection.textContent = 'Conectado · sincronización activa';
  }

  async function loadCatalog(showMessage) {
    setBusy(true);
    try {
      var response = await fetch('/api/admin/catalog', { cache: 'no-store', headers: { 'Accept': 'application/json' } });
      var record = await response.json().catch(function () { return null; });
      if (!response.ok) throw new Error(record && record.error ? record.error : 'No fue posible acceder al catálogo (' + response.status + ')');
      if (!record || !record.catalog || !Number.isSafeInteger(record.revision)) throw new Error('El servidor devolvió un catálogo incompleto');
      catalog = record.catalog;
      updateHeader(record);
      renderPicker(els.picker.value || (baseProducts[0] && baseProducts[0].id));
      if (els.picker.value) loadEditor(els.picker.value);
      else if (baseProducts.length) { els.picker.value = baseProducts[0].id; loadEditor(baseProducts[0].id); }
      renderList(); dirty = false;
      if (showMessage !== false) announce(els.catalogStatus, 'Catálogo actualizado desde el servidor.', false);
      setBusy(false);
      return true;
    } catch (error) {
      setBusy(false);
      els.connection.textContent = 'Sin conexión con el catálogo';
      announce(els.catalogStatus, error.message + '. Inicie sesión y revise la configuración de secretos del Worker.', true);
      return false;
    }
  }

  async function saveCatalog() {
    if (!catalog || !revision || busy) return false;
    setBusy(true);
    catalog.lastUpdated = todayCR();
    try {
      var response = await fetch('/api/admin/catalog', {
        method: 'PUT',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'If-Match': String(revision), 'Accept': 'application/json' },
        body: JSON.stringify(catalog)
      });
      var record = await response.json().catch(function () { return null; });
      if (response.status === 409) {
        throw new Error('Conflicto de versión: otra persona modificó el catálogo. Exporte este borrador, recargue el servidor y aplique los cambios nuevamente.');
      }
      if (!response.ok) throw new Error(record && record.error ? record.error : 'No se pudo guardar el catálogo (' + response.status + ')');
      catalog = record.catalog;
      updateHeader(record);
      dirty = false;
      var selectedId = els.picker.value;
      renderPicker(selectedId);
      if (!els.picker.value) {
        var firstAvailable = allProducts()[0];
        if (firstAvailable) { renderPicker(firstAvailable.id); selectedId = firstAvailable.id; }
      }
      renderList();
      if (selectedId && els.picker.value) loadEditor(els.picker.value);
      var backupMsg = record.backup && record.backup.ok ? ' Respaldo R2 confirmado.' : ' Atención: el catálogo se guardó, pero el respaldo de R2 no se confirmó. Revise el bucket.';
      announce(els.catalogStatus, 'Guardado y sincronizado correctamente. Revisión ' + record.revision + '.' + backupMsg, !(record.backup && record.backup.ok));
      announce(els.editStatus, 'Cambios guardados y visibles en la carta pública.', false);
      announce(els.newStatus, '', false);
      setBusy(false);
      return true;
    } catch (error) {
      setBusy(false);
      els.connection.textContent = 'Cambios pendientes';
      announce(els.catalogStatus, error.message, true);
      return false;
    }
  }

  function setBaseOverride(product) {
    var item = {
      id: product.id,
      name: clean(els.editName.value, 70),
      category: els.editCategory.value,
      description: clean(els.editDescription.value, 500),
      proteins: splitList(els.editProteins.value, 20, 50),
      picante: els.editSpicy.checked,
      tags: splitList(els.editTags.value, 8, 40),
      active: els.editActive.checked
    };
    var longName = clean(els.editLong.value, 100);
    if (longName) item.longName = longName;
    if (product.variants.length) {
      item.prices = {};
      var complete = true;
      $$('[data-variant-price]', els.variantPrices).forEach(function (input) {
        var price = Number(input.value);
        if (!Number.isSafeInteger(price) || price < 1 || price > 10000000) complete = false;
        item.prices[input.getAttribute('data-variant-price')] = price;
      });
      if (!complete || Object.keys(item.prices).length !== product.variants.length) throw new Error('Revise los precios de todas las presentaciones');
    } else {
      var price = Number(els.editPrice.value);
      if (!Number.isSafeInteger(price) || price < 1 || price > 10000000) throw new Error('Indique un precio entero válido');
      item.price = price;
    }
    var index = catalog.overrides.findIndex(function (entry) { return entry.id === product.id; });
    if (index >= 0) catalog.overrides[index] = item;
    else catalog.overrides.push(item);
  }

  function setCustomProduct(product) {
    var price = Number(els.editPrice.value);
    if (!Number.isSafeInteger(price) || price < 1 || price > 10000000) throw new Error('Indique un precio entero válido');
    var item = {
      id: product.id,
      name: clean(els.editName.value, 70),
      longName: clean(els.editLong.value, 100) || clean(els.editName.value, 70),
      category: els.editCategory.value,
      price: price,
      description: clean(els.editDescription.value, 500),
      proteins: splitList(els.editProteins.value, 20, 50),
      picante: els.editSpicy.checked,
      active: els.editActive.checked
    };
    var tags = splitList(els.editTags.value, 8, 40);
    if (tags.length) item.tag = tags[0];
    var index = catalog.items.findIndex(function (entry) { return entry.id === product.id; });
    if (index < 0) throw new Error('El producto ya no existe en el catálogo');
    catalog.items[index] = item;
  }

  function duplicateName(name, currentId) {
    var normalized = clean(name, 70).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return allProducts().some(function (item) {
      return item.id !== currentId && item.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === normalized;
    });
  }

  async function saveSelected(event) {
    event.preventDefault();
    if (!catalog || busy) return;
    var product = resolveProduct(els.picker.value);
    if (!product) return;
    var name = clean(els.editName.value, 70);
    if (!name) { announce(els.editStatus, 'El nombre del producto es obligatorio.', true); return; }
    if (duplicateName(name, product.id)) { announce(els.editStatus, 'Ya existe otro producto con ese nombre.', true); return; }
    try {
      if (product.source === 'base') setBaseOverride(product);
      else setCustomProduct(product);
      markDirty('Cambios preparados. Sincronizando catálogo central…');
      renderPicker(product.id); renderList();
      await saveCatalog();
    } catch (error) { announce(els.editStatus, error.message, true); }
  }

  function uniqueId(base) {
    var id = slug(base) || 'producto';
    var existing = Object.create(null);
    allProducts().forEach(function (item) { existing[item.id] = true; });
    var candidate = id, n = 2;
    while (existing[candidate]) candidate = id + '-' + n++;
    return candidate;
  }

  async function addNewProduct(event) {
    event.preventDefault();
    if (!catalog || busy) return;
    var name = clean(els.newName.value, 70);
    var price = Number(els.newPrice.value);
    var category = els.newCategory.value;
    if (!name || !Number.isSafeInteger(price) || price < 1 || price > 10000000) {
      announce(els.newStatus, 'Revise el nombre y el precio. El precio debe ser un entero mayor que cero.', true); return;
    }
    if (duplicateName(name, null)) { announce(els.newStatus, 'Ya existe un producto con ese nombre.', true); return; }
    var item = {
      id: uniqueId(name), category: category, name: name, longName: name,
      price: price, description: clean(els.newDescription.value, 500),
      proteins: splitList(els.newProteins.value, 20, 50), picante: els.newSpicy.checked, active: true
    };
    var tag = clean(els.newTag.value, 40);
    if (tag) item.tag = tag;
    catalog.items.push(item);
    markDirty('Producto agregado al borrador. Guardando catálogo central…');
    await saveCatalog();
    if (!dirty) { els.newForm.reset(); fillCategorySelect(els.newCategory); }
  }

  function downloadCatalog() {
    if (!catalog) return;
    var payload = JSON.stringify(catalog, null, 2) + '\n';
    var blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    var objectUrl = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = objectUrl; link.download = 'calaveritas-catalogo-respaldo.json';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 1000);
    announce(els.catalogStatus, 'Se descargó una copia del catálogo que está cargado en este panel.', false);
  }

  function importCatalog(file) {
    if (!file) return;
    if (file.size > 512 * 1024) { announce(els.catalogStatus, 'El respaldo supera el máximo de 512 KB.', true); return; }
    var reader = new FileReader();
    reader.onload = async function () {
      try {
        var parsed = JSON.parse(String(reader.result || ''));

        // Admite respaldos normales y snapshots completos de R2.
        var imported = parsed && parsed.catalog && typeof parsed.catalog === 'object'
          ? parsed.catalog
          : parsed;

        if (!imported ||
            !Array.isArray(imported.categories) ||
            !Array.isArray(imported.overrides) ||
            !Array.isArray(imported.items)) {
          throw new Error('El archivo no tiene la estructura de un catálogo Calaveritas');
        }
        if (!window.confirm('Importar reemplazará el catálogo completo del servidor. ¿Desea continuar?')) return;
        catalog = imported;
        markDirty('Respaldo importado al borrador. Validando y sincronizando…');
        renderPicker(); renderList();
        var first = allProducts()[0];
        if (first) { renderPicker(first.id); loadEditor(first.id); }
        await saveCatalog();
      } catch (error) { announce(els.catalogStatus, 'No se pudo importar: ' + error.message, true); }
    };
    reader.onerror = function () { announce(els.catalogStatus, 'No se pudo leer el archivo.', true); };
    reader.readAsText(file);
  }

  function attachEvents() {
    els.picker.addEventListener('change', function () { loadEditor(els.picker.value); });
    els.editForm.addEventListener('submit', saveSelected);
    els.resetEdit.addEventListener('click', function () { loadEditor(els.picker.value); announce(els.editStatus, 'Se descartaron los cambios del formulario.', false); });
    els.newForm.addEventListener('submit', addNewProduct);
    els.filter.addEventListener('input', renderList);
    els.reload.addEventListener('click', function () {
      if (dirty && !window.confirm('Hay cambios sin guardar. Recargar descartará esos cambios. ¿Continuar?')) return;
      loadCatalog(true);
    });
    els.export.addEventListener('click', downloadCatalog);
    els.import.addEventListener('change', function (event) { importCatalog(event.target.files && event.target.files[0]); event.target.value = ''; });
    [els.editName, els.editLong, els.editPrice, els.editCategory, els.editTags, els.editDescription, els.editProteins, els.editSpicy, els.editActive].forEach(function (node) {
      node.addEventListener('input', function () { if (!busy) markDirty('Hay cambios en el formulario que todavía no se han guardado.'); });
      node.addEventListener('change', function () { if (!busy) markDirty('Hay cambios en el formulario que todavía no se han guardado.'); });
    });
    window.addEventListener('beforeunload', function (event) {
      if (!dirty) return;
      event.preventDefault(); event.returnValue = '';
    });
  }

  async function startAdminWorkspace() {
    attachEvents();
    setBusy(true);
    try {
      await readBaseCatalog();
      fillCategorySelect(els.editCategory);
      fillCategorySelect(els.newCategory);
      await loadCatalog(true);
    } catch (error) {
      setBusy(false);
      els.connection.textContent = 'Error al iniciar';
      announce(els.catalogStatus, error.message || 'No se pudo preparar la herramienta de administración.', true);
    }
  }

  async function checkAdminSession() {
    var response = await fetch('/api/admin/session', { cache: 'no-store', credentials: 'same-origin' });
    var result = await response.json().catch(function () { return {}; });
    return response.ok && result.authenticated === true;
  }

  function showAdminWorkspace(authenticated) {
    $('#admin-login').hidden = authenticated;
    $('#admin-work').hidden = !authenticated;
    $('#admin-logout').hidden = !authenticated;
    if (authenticated) startAdminWorkspace();
    else {
      var password = $('#admin-password');
      if (password) { password.value = ''; password.focus(); }
    }
  }

  function attachLogin() {
    var form = $('#admin-login-form');
    var password = $('#admin-password');
    var status = $('#admin-login-status');
    var submit = $('#admin-login-submit');
    var logout = $('#admin-logout');
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      status.textContent = 'Verificando acceso…';
      status.classList.remove('is-error');
      try {
        var response = await fetch('/api/admin/login', {
          method: 'POST', cache: 'no-store', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ password: password.value })
        });
        var result = await response.json().catch(function () { return {}; });
        if (!response.ok || result.authenticated !== true) throw new Error(result.error || 'No fue posible iniciar sesión.');
        password.value = '';
        showAdminWorkspace(true);
      } catch (error) {
        status.textContent = error.message;
        status.classList.add('is-error');
        password.focus();
      } finally { submit.disabled = false; }
    });
    logout.addEventListener('click', async function () {
      logout.disabled = true;
      try {
        await fetch('/api/admin/logout', {
          method: 'POST', cache: 'no-store', credentials: 'same-origin',
          headers: { 'Accept': 'application/json' }
        });
      } finally {
        logout.disabled = false;
        showAdminWorkspace(false);
        status.textContent = 'Sesión cerrada.';
      }
    });
  }

  async function init() {
    attachLogin();
    try { showAdminWorkspace(await checkAdminSession()); }
    catch (error) {
      showAdminWorkspace(false);
      announce($('#admin-login-status'), 'No se pudo comprobar la sesión. Recargue la página.', true);
    }
  }

  init();
})();
