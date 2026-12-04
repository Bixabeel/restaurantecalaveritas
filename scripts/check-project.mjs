import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const host = 'restaurantecalaveritas.abundia.io';
const errors = [];
const warnings = [];
const ok = (message) => console.log(`✓ ${message}`);
const fail = (message) => errors.push(message);

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}
function read(file) { return fs.readFileSync(file, 'utf8'); }
function mapPublicPath(urlPath) {
  let pathname = urlPath.split(/[?#]/)[0];
  try { pathname = decodeURIComponent(pathname); } catch { return null; }
  if (pathname === '/') return path.join(pub, 'index.html');
  const direct = path.join(pub, pathname.replace(/^\//, ''));
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  const html = path.join(pub, pathname.replace(/^\//, '') + '.html');
  if (fs.existsSync(html)) return html;
  return null;
}

const files = listFiles(pub);
const htmlFiles = files.filter((f) => f.endsWith('.html'));
for (const file of htmlFiles) {
  const name = path.basename(file);
  const html = read(file);
  if (name === '404.html') continue;
  if (name === 'admin-menu.html') {
    if (!/<meta[^>]+name=["']robots["'][^>]+content=["']noindex\s*,\s*nofollow\s*,\s*noarchive/i.test(html)) fail('admin-menu.html debe conservar meta robots noindex,nofollow,noarchive');
    continue;
  }
  const canonical = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1]
    || html.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical/i)?.[1];
  if (!canonical) { fail(`${name}: falta canonical`); continue; }
  const expectedPath = name === 'index.html' ? '/' : `/${name.replace(/\.html$/, '')}`;
  const expected = `https://${host}${expectedPath}`;
  if (canonical !== expected) fail(`${name}: canonical ${canonical} != ${expected}`);
  const ogUrl = html.match(/<meta\b[^>]*property=["']og:url["'][^>]*content=["']([^"']+)/i)?.[1]
    || html.match(/<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:url/i)?.[1];
  if (ogUrl !== expected) fail(`${name}: og:url no coincide con canonical`);
  const title = html.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim();
  if (!title) fail(`${name}: falta title`);
  const description = html.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']+)/i)?.[1]
    || html.match(/<meta\b[^>]*content=["']([^"']+)["'][^>]*name=["']description/i)?.[1];
  if (!description || description.length < 40 || description.length > 300) fail(`${name}: description SEO ausente o de longitud extraña`);
  const ldScripts = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  if (!ldScripts.length) fail(`${name}: no contiene JSON-LD`);
  for (const [, raw] of ldScripts) {
    try {
      const data = JSON.parse(raw);
      const restaurant = data['@graph']?.find((x) => x['@type'] === 'Restaurant');
      if (!restaurant) fail(`${name}: JSON-LD no contiene entidad Restaurant en @graph`);
      else if (restaurant.url !== `https://${host}/`) fail(`${name}: URL del Restaurant en JSON-LD incorrecta`);
    } catch (e) { fail(`${name}: JSON-LD no parsea (${e.message})`); }
  }

  // Internal page links should use the clean canonical path, not incur a .html redirect.
  for (const [, value] of html.matchAll(/\bhref=["']([^"']+)["']/gi)) {
    if (!/^(?:https?:|mailto:|tel:|data:|javascript:|#|\/\/)/i.test(value) && /(?:^|\/)\w[\w-]*\.html(?:[#?]|$)/i.test(value)) {
      fail(`${name}: enlace interno aún apunta a .html: ${value}`);
    }
  }
  if (name !== 'admin-menu.html' && /href=["'][^"']*admin-menu/i.test(html)) fail(`${name}: el panel administrativo no debe enlazarse desde contenido público`);

  // Check local src/href references. Extensionless page requests resolve to .html under Workers Static Assets.
  for (const [, attr, value] of html.matchAll(/\b(href|src)=["']([^"']+)["']/gi)) {
    if (!value || /^(?:https?:|mailto:|tel:|data:|javascript:|#|\/\/)/i.test(value)) continue;
    const resolved = new URL(value, `https://${host}/${name === 'index.html' ? '' : name}`);
    const local = mapPublicPath(resolved.pathname);
    if (!local && !value.endsWith('#')) fail(`${name}: referencia local rota: ${value}`);
  }
}
ok(`Inspeccionadas ${htmlFiles.length} páginas HTML`);

const allText = files.filter((f) => /\.(html|js|json|txt|xml|jsonc|md)$/.test(f)).map(read).join('\n');
if (allText.includes('https://calaveritas.abundia.io')) fail('Quedaron referencias al dominio antiguo https://calaveritas.abundia.io');
if (allText.includes('restauranterestaurantecalaveritas')) fail('Se detectó un dominio mal concatenado');
else ok('No hay referencias al dominio antiguo en los archivos públicos');

const catalogPath = path.join(pub, 'assets/data/menu-extra.json');
let catalog;
try { catalog = JSON.parse(read(catalogPath)); }
catch (e) { fail(`menu-extra.json inválido: ${e.message}`); }
if (catalog) {
  for (const key of ['categories', 'overrides', 'items']) if (!Array.isArray(catalog[key])) fail(`El catálogo inicial necesita ${key} como arreglo`);
  const ids = new Set();
  for (const item of catalog.items || []) {
    if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(item.id || '')) fail(`ID inválido en producto nuevo: ${item.id}`);
    if (ids.has(item.id)) fail(`ID duplicado en productos nuevos: ${item.id}`);
    ids.add(item.id);
    if (!Number.isSafeInteger(item.price) || item.price < 1) fail(`Precio inválido en ${item.id}`);
  }
  const overrideIds = new Set();
  for (const item of catalog.overrides || []) {
    if (overrideIds.has(item.id)) fail(`Override duplicado: ${item.id}`);
    overrideIds.add(item.id);
  }
  ok(`Catálogo JSON parseado: ${(catalog.overrides || []).length} overrides, ${(catalog.items || []).length} productos adicionales`);
}

const robots = read(path.join(pub, 'robots.txt'));
if (!robots.includes(`Sitemap: https://${host}/sitemap.xml`)) fail('robots.txt no apunta al sitemap canónico');
if (!robots.includes('Disallow: /admin-menu')) fail('robots.txt no excluye el panel');
const sitemap = read(path.join(pub, 'sitemap.xml'));
if (!sitemap.includes(`https://${host}/`)) fail('sitemap.xml no incluye la raíz canónica');
if (sitemap.includes('.html')) fail('sitemap.xml contiene URL con extensión .html');
if (sitemap.includes('/admin-menu')) fail('sitemap.xml no debe incluir el panel privado');
ok('robots.txt y sitemap.xml comprobados');

const location = read(path.join(pub, 'ubicacion.html'));
const uiSource = read(path.join(pub, 'assets/js/ui.js'));
if (uiSource.includes('new IntersectionObserver') && uiSource.indexOf('new IntersectionObserver') > uiSource.indexOf('function initMapa')) {
  // Other page modules may use observers; only the map bootstrap must avoid implicit Google iframe loading.
  const mapBlock = uiSource.match(/function initMapa\(\) \{([\s\S]*?)\n  \}/)?.[1] || '';
  if (mapBlock.includes('IntersectionObserver')) fail('El mapa de Google debe requerir acción explícita del visitante');
}
if (!/solo se carga cuando usted pulsa/.test(location)) fail('El texto del mapa debe explicar la carga bajo demanda');
const privacy = read(path.join(pub, 'privacidad.html'));
if (!privacy.includes('Durable Object') || !privacy.includes('R2') || !privacy.includes('Wikimedia Commons')) fail('La política debe describir catálogo/respaldos y logotipos de terceros');
const waze = location.match(/href=["'](https:\/\/waze\.com\/ul\?[^"']+)/i)?.[1];
if (!waze) fail('La página de ubicación no contiene un Waze Deep Link oficial');
else {
  const u = new URL(waze);
  if (!u.searchParams.get('q') || u.searchParams.get('navigate') !== 'yes' || !u.searchParams.get('utm_source')) fail('Waze debe incluir q, navigate=yes y utm_source');
  else ok('Waze Deep Link validado con parámetros documentados');
}

const worker = read(path.join(root, 'src/index.js'));
if (!worker.includes('verifyAdminSession') || !worker.includes('crypto.subtle.verify') || !worker.includes('SameSite=Strict')) fail('El Worker no valida sesiones administrativas firmadas y seguras');
if (!worker.includes('/api/admin/login') || !worker.includes('/api/admin/logout') || !worker.includes('/auth/attempt')) fail('El Worker no incluye login, logout y límite de intentos');
if (worker.includes('cf-access-jwt-assertion') || worker.includes('ACCESS_AUD')) fail('El Worker conserva dependencias de Cloudflare Access');
if (!worker.includes('If-Match') && !worker.includes("get('if-match')")) fail('No se encontró control de concurrencia If-Match');
if (!worker.includes('ctx.storage.transaction')) fail('El Durable Object no usa transacciones de almacenamiento');
if (!worker.includes('CATALOG_ARCHIVE.put')) fail('No se encontró almacenamiento de snapshots R2');
if (!worker.includes('MAX_CATALOG_BYTES')) fail('No hay límite de tamaño del catálogo');
ok('Worker: autenticación, control de concurrencia, transacciones y respaldo presentes');

const wrangler = read(path.join(root, 'wrangler.jsonc'));
if (!wrangler.includes('"name": "restaurantecalaveritas"')) fail('wrangler.jsonc: el nombre debe coincidir con el Worker existente');
if (wrangler.includes('ACCESS_')) fail('wrangler.jsonc: no debe requerir variables de Cloudflare Access');
for (const required of ['restaurantecalaveritas.abundia.io/*', 'CatalogStore', 'CATALOG_ARCHIVE', 'html_handling', 'run_worker_first']) {
  if (!wrangler.includes(required)) fail(`wrangler.jsonc: falta ${required}`);
}
ok('Bindings y rutas de Wrangler configurados');

for (const file of files.filter((f) => f.endsWith('.json'))) {
  try { JSON.parse(read(file)); } catch (e) { fail(`${path.relative(root, file)} no es JSON válido: ${e.message}`); }
}

for (const file of [
  'src/index.js',
  'public/assets/js/config.js',
  'public/assets/js/menu.js',
  'public/assets/js/cart.js',
  'public/assets/js/ui.js',
  'public/assets/js/menu-admin.js'
]) {
  try { execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'pipe' }); }
  catch (e) { fail(`${file}: error de sintaxis JavaScript (${e.stderr?.toString() || e.message})`); }
}
ok('Sintaxis JavaScript verificada con Node.js');

if (warnings.length) warnings.forEach((w) => console.warn(`! ${w}`));
if (errors.length) {
  errors.forEach((e) => console.error(`✗ ${e}`));
  console.error(`\nCHECK FAILED: ${errors.length} error(es)`);
  process.exit(1);
}
console.log('\nCHECK PASSED: sin errores estáticos detectados.');
