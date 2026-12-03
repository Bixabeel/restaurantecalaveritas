import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';
import { CatalogStore } from '../src/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = path.join(root, 'public/assets/data/menu-extra.json');
const memory = new Map();
const snapshots = new Map();
const ctx = {
  storage: {
    async get(key) { return structuredClone(memory.get(key)); },
    async put(key, value) { memory.set(key, structuredClone(value)); },
    async transaction(callback) {
      return callback({
        async get(key) { return structuredClone(memory.get(key)); },
        async put(key, value) { memory.set(key, structuredClone(value)); }
      });
    }
  }
};
const durable = new CatalogStore(ctx, {});
const stub = { fetch: (url, init = {}) => durable.fetch(new Request(url, init)) };
const env = {
  ENVIRONMENT: 'development',
  CATALOG_STORE: { idFromName: () => 'calaveritas-primary-catalog', get: () => stub },
  CATALOG_ARCHIVE: { async put(key, value, options) { snapshots.set(key, { value, options }); } },
  ASSETS: {
    async fetch(request) {
      const pathname = new URL(request.url).pathname;
      if (pathname === '/assets/data/menu-extra.json') return new Response(fs.readFileSync(dataPath), { headers: { 'content-type': 'application/json' } });
      if (pathname === '/admin-menu' || pathname === '/admin-menu.html') return new Response('<!doctype html><title>Panel</title>', { headers: { 'content-type': 'text/html' } });
      return new Response('Not found', { status: 404 });
    }
  }
};

function assert(condition, message) {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`✓ ${message}`);
}

const first = await worker.fetch(new Request('http://localhost/api/catalog'), env);
assert(first.status === 200, 'GET público inicializa y devuelve el catálogo');
const record1 = await first.json();
assert(record1.revision === 1, 'El primer catálogo queda en revisión 1');
assert(record1.catalog.items.length > 0, 'El catálogo inicial conserva productos adicionales');
assert([...snapshots.keys()].some((key) => key.startsWith('revisions/00000001-')), 'La revisión inicial se respalda en R2');
assert(first.headers.get('cache-control')?.includes('no-store'), 'La API impide cachear el catálogo dinámico');

const edited = structuredClone(record1.catalog);
const target = edited.overrides.find((item) => item.id === 'tacos-birria');
assert(Boolean(target), 'Existe el override de Tacos de Birria en el catálogo original');
target.name = 'Tacos de Birria · prueba';
const updateRequest = new Request('http://localhost/api/admin/catalog', {
  method: 'PUT',
  headers: { origin: 'http://localhost', 'content-type': 'application/json', 'if-match': '1' },
  body: JSON.stringify(edited)
});
const updatedResponse = await worker.fetch(updateRequest, env);
assert(updatedResponse.status === 200, 'PUT autenticado en modo desarrollo guarda el catálogo');
const updated = await updatedResponse.json();
assert(updated.revision === 2, 'La escritura incrementa revisión a 2');
assert(updated.backup?.ok === true, 'El servidor confirma la copia histórica R2');
assert([...snapshots.keys()].some((key) => key.startsWith('revisions/00000002-')), 'R2 contiene una revisión inmutable 2');

const staleResponse = await worker.fetch(new Request('http://localhost/api/admin/catalog', {
  method: 'PUT', headers: { origin: 'http://localhost', 'content-type': 'application/json', 'if-match': '1' }, body: JSON.stringify(record1.catalog)
}), env);
assert(staleResponse.status === 409, 'La revisión obsoleta se rechaza con HTTP 409');

const afterConflict = await worker.fetch(new Request('http://localhost/api/catalog'), env);
const current = await afterConflict.json();
assert(current.revision === 2 && current.catalog.overrides.find((x) => x.id === 'tacos-birria').name === 'Tacos de Birria · prueba', 'El conflicto no sobrescribe la última versión guardada');

const crossOrigin = await worker.fetch(new Request('http://localhost/api/admin/catalog', {
  method: 'PUT', headers: { origin: 'http://evil.example', 'content-type': 'application/json', 'if-match': '2' }, body: JSON.stringify(current.catalog)
}), env);
assert(crossOrigin.status === 403, 'El servidor bloquea escrituras desde otro origen');

const oversized = JSON.stringify({ padding: 'x'.repeat(513 * 1024) });
const oversizedResponse = await worker.fetch(new Request('http://localhost/api/admin/catalog', {
  method: 'PUT', headers: { origin: 'http://localhost', 'content-type': 'application/json', 'if-match': '2' }, body: oversized
}), env);
assert(oversizedResponse.status === 400, 'El servidor rechaza cuerpos que superan 512 KB');

const adminPage = await worker.fetch(new Request('http://localhost/admin-menu'), env);
assert(adminPage.status === 200, 'La ruta limpia del panel pasa por el Worker');
assert(adminPage.headers.get('x-robots-tag')?.includes('noindex'), 'El panel lleva X-Robots-Tag noindex');
assert(adminPage.headers.get('cache-control')?.includes('no-store'), 'El panel no se almacena en caché');
const adminHtmlPath = await worker.fetch(new Request('http://localhost/admin-menu.html'), env);
assert(adminHtmlPath.status === 200, 'La ruta con extensión HTML también pasa por la protección del Worker');

const prodEnv = { ...env, ENVIRONMENT: 'production' };
const prodAdmin = await worker.fetch(new Request('https://restaurantecalaveritas.abundia.io/admin-menu'), prodEnv);
assert(prodAdmin.status === 403, 'La ruta del panel falla cerrada en producción sin Access configurado');
const prodAdminHtml = await worker.fetch(new Request('https://restaurantecalaveritas.abundia.io/admin-menu.html'), prodEnv);
assert(prodAdminHtml.status === 403, 'La ruta .html del panel también falla cerrada en producción');
const prodAdminApi = await worker.fetch(new Request('https://restaurantecalaveritas.abundia.io/api/admin/catalog'), prodEnv);
assert(prodAdminApi.status === 403, 'La API administrativa falla cerrada en producción sin Access');
const prodPublicApi = await worker.fetch(new Request('https://restaurantecalaveritas.abundia.io/api/catalog'), prodEnv);
assert(prodPublicApi.status === 200, 'La API pública de la carta permanece disponible en producción');

const noContentType = await worker.fetch(new Request('http://localhost/api/admin/catalog', {
  method: 'PUT', headers: { origin: 'http://localhost', 'if-match': String(current.revision) }, body: JSON.stringify(current.catalog)
}), env);
assert(noContentType.status === 415, 'El endpoint requiere Content-Type application/json');
const noRevision = await worker.fetch(new Request('http://localhost/api/admin/catalog', {
  method: 'PUT', headers: { origin: 'http://localhost', 'content-type': 'application/json' }, body: JSON.stringify(current.catalog)
}), env);
assert(noRevision.status === 428, 'El endpoint exige una revisión If-Match');
const invalidCatalog = structuredClone(current.catalog);
invalidCatalog.items[0].price = 0;
const invalidPrice = await worker.fetch(new Request('http://localhost/api/admin/catalog', {
  method: 'PUT', headers: { origin: 'http://localhost', 'content-type': 'application/json', 'if-match': String(current.revision) }, body: JSON.stringify(invalidCatalog)
}), env);
assert(invalidPrice.status === 400, 'El servidor rechaza precios inválidos antes de persistir');

// A failed R2 archival must be visible, but must not pretend the committed SQLite write rolled back.
const beforeArchiveFailure = await (await worker.fetch(new Request('http://localhost/api/catalog'), env)).json();
env.CATALOG_ARCHIVE = { async put() { throw new Error('simulated R2 outage'); } };
const archiveFailureCatalog = structuredClone(beforeArchiveFailure.catalog);
archiveFailureCatalog.overrides.find((item) => item.id === 'tacos-birria').name = 'Tacos de Birria · R2 prueba';
const archiveFailureResponse = await worker.fetch(new Request('http://localhost/api/admin/catalog', {
  method: 'PUT', headers: { origin: 'http://localhost', 'content-type': 'application/json', 'if-match': String(beforeArchiveFailure.revision) }, body: JSON.stringify(archiveFailureCatalog)
}), env);
const archiveFailureRecord = await archiveFailureResponse.json();
assert(archiveFailureResponse.status === 200 && archiveFailureRecord.backup?.ok === false, 'Una caída de R2 se informa sin ocultar el guardado confirmado del catálogo');
const afterArchiveFailure = await (await worker.fetch(new Request('http://localhost/api/catalog'), env)).json();
assert(afterArchiveFailure.revision === beforeArchiveFailure.revision + 1, 'El catálogo continúa disponible tras el fallo de backup');

env.CATALOG_ARCHIVE = { async put(key, value, options) { snapshots.set(key, { value, options }); } };

const wrongHost = await worker.fetch(new Request('https://example.com/api/catalog'), prodEnv);
assert(wrongHost.status === 421, 'El Worker rechaza hosts no autorizados');

console.log('\nWORKER TESTS PASSED.');
