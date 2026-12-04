/**
 * Calaveritas production edge application.
 * Static Assets + same-origin catalog API + SQLite Durable Object + R2 snapshots.
 * The Durable Object is the single-writer authority; R2 stores immutable backups.
 */

const CANONICAL_HOST = 'restaurantecalaveritas.abundia.io';
const CATALOG_KEY = 'catalog:current:v2';
const MAX_CATALOG_BYTES = 512 * 1024;
const BASE_CATEGORIES = new Set([
  'antojerias', 'tacos', 'nachos', 'taquiza', 'fuertes', 'ejecutivos',
  'especialidades', 'sopas', 'gustitos', 'keto', 'infantil', 'menu', 'bebidas'
]);

let jwksCache = null;
let jwksCacheTeam = '';
let jwksExpiresAt = 0;
let jwksPending = null;
let jwksPendingTeam = '';

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store, max-age=0',
      'pragma': 'no-cache',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'cross-origin-resource-policy': 'same-origin',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      ...extraHeaders
    }
  });
}

function plain(message, status = 400, extraHeaders = {}) {
  return new Response(message, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store, max-age=0',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'cross-origin-resource-policy': 'same-origin',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      ...extraHeaders
    }
  });
}

function crDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cleanString(value, max, field, required = false) {
  if (typeof value !== 'string') throw new Error(`Campo inválido: ${field}`);
  const clean = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (required && !clean) throw new Error(`El campo ${field} es obligatorio`);
  if (clean.length > max) throw new Error(`El campo ${field} supera ${max} caracteres`);
  return clean;
}

function validId(value, field = 'id') {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{1,59}$/.test(value)) {
    throw new Error(`Identificador inválido en ${field}`);
  }
  return value;
}

function validPrice(value, field) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 10000000) {
    throw new Error(`Precio inválido en ${field}: use un entero entre 1 y 10.000.000`);
  }
  return value;
}

function stringArray(value, field, maxItems, maxLength) {
  if (!Array.isArray(value) || value.length > maxItems) throw new Error(`Lista inválida: ${field}`);
  const out = value.map((item, i) => cleanString(item, maxLength, `${field}[${i}]`, true));
  if (new Set(out.map(x => x.toLocaleLowerCase('es-CR'))).size !== out.length) {
    throw new Error(`La lista ${field} contiene valores repetidos`);
  }
  return out;
}

/** Strict allow-list schema; prevents malformed catalog data entering the public menu. */
function normalizeCatalog(input) {
  if (!isPlainObject(input)) throw new Error('El catálogo debe ser un objeto JSON');
  if (!Array.isArray(input.categories) || !Array.isArray(input.overrides) || !Array.isArray(input.items)) {
    throw new Error('El catálogo requiere categories, overrides e items como arreglos');
  }
  if (input.categories.length > 40 || input.overrides.length > 300 || input.items.length > 300) {
    throw new Error('El catálogo supera los límites permitidos');
  }

  const categories = input.categories.map((c, i) => {
    if (!isPlainObject(c)) throw new Error(`Categoría ${i + 1} inválida`);
    const id = validId(c.id, `categories[${i}].id`);
    return {
      id,
      name: cleanString(c.name, 60, `categories[${i}].name`, true),
      description: c.description === undefined ? '' : cleanString(c.description, 180, `categories[${i}].description`),
      number: c.number === undefined ? '' : cleanString(String(c.number), 8, `categories[${i}].number`)
    };
  });
  const categoryIds = new Set(categories.map(c => c.id));
  if (categoryIds.size !== categories.length) throw new Error('Hay categorías duplicadas');
  const allowedCategories = new Set([...BASE_CATEGORIES, ...categoryIds]);

  const overridesSeen = new Set();
  const overrides = input.overrides.map((o, i) => {
    if (!isPlainObject(o)) throw new Error(`Modificación ${i + 1} inválida`);
    const id = validId(o.id, `overrides[${i}].id`);
    if (overridesSeen.has(id)) throw new Error(`Modificación duplicada: ${id}`);
    overridesSeen.add(id);
    const out = { id };
    if (o.name !== undefined) out.name = cleanString(o.name, 70, `${id}.name`, true);
    if (o.longName !== undefined) out.longName = cleanString(o.longName, 100, `${id}.longName`);
    if (o.description !== undefined) out.description = cleanString(o.description, 500, `${id}.description`);
    if (o.category !== undefined) {
      const category = validId(o.category, `${id}.category`);
      if (!allowedCategories.has(category)) throw new Error(`Categoría desconocida en ${id}: ${category}`);
      out.category = category;
    }
    if (o.price !== undefined) out.price = validPrice(o.price, `${id}.price`);
    if (o.prices !== undefined) {
      if (!isPlainObject(o.prices) || Object.keys(o.prices).length > 20) throw new Error(`Precios por variante inválidos en ${id}`);
      out.prices = {};
      for (const [variantId, price] of Object.entries(o.prices)) {
        validId(variantId, `${id}.prices`);
        out.prices[variantId] = validPrice(price, `${id}.${variantId}`);
      }
    }
    if (o.proteins !== undefined) out.proteins = stringArray(o.proteins, `${id}.proteins`, 20, 50);
    if (o.picante !== undefined) {
      if (typeof o.picante !== 'boolean') throw new Error(`picante debe ser booleano en ${id}`);
      out.picante = o.picante;
    }
    if (o.tags !== undefined) out.tags = stringArray(o.tags, `${id}.tags`, 8, 40);
    if (o.active !== undefined) {
      if (typeof o.active !== 'boolean') throw new Error(`active debe ser booleano en ${id}`);
      out.active = o.active;
    }
    return out;
  });

  const itemIds = new Set();
  const items = input.items.map((item, i) => {
    if (!isPlainObject(item)) throw new Error(`Producto ${i + 1} inválido`);
    const id = validId(item.id, `items[${i}].id`);
    if (itemIds.has(id) || overridesSeen.has(id)) throw new Error(`ID de producto duplicado: ${id}`);
    itemIds.add(id);
    const category = validId(item.category, `${id}.category`);
    if (!allowedCategories.has(category)) throw new Error(`Categoría desconocida en ${id}: ${category}`);
    const out = {
      id,
      category,
      name: cleanString(item.name, 70, `${id}.name`, true),
      price: validPrice(item.price, `${id}.price`),
      description: item.description === undefined ? '' : cleanString(item.description, 500, `${id}.description`)
    };
    if (item.longName !== undefined) out.longName = cleanString(item.longName, 100, `${id}.longName`);
    if (item.proteins !== undefined) out.proteins = stringArray(item.proteins, `${id}.proteins`, 20, 50);
    if (item.picante !== undefined) {
      if (typeof item.picante !== 'boolean') throw new Error(`picante debe ser booleano en ${id}`);
      out.picante = item.picante;
    }
    if (item.tag !== undefined && item.tag !== '') out.tag = cleanString(item.tag, 40, `${id}.tag`);
    if (item.active !== undefined) {
      if (typeof item.active !== 'boolean') throw new Error(`active debe ser booleano en ${id}`);
      out.active = item.active;
    }
    return out;
  });

  return {
    version: 2,
    lastUpdated: typeof input.lastUpdated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.lastUpdated) ? input.lastUpdated : crDate(),
    categories,
    overrides,
    items
  };
}

function b64urlToBytes(segment) {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJwtPart(segment) {
  const bytes = b64urlToBytes(segment);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function accessJwks(team) {
  const now = Date.now();
  if (jwksCache && jwksCacheTeam === team && now < jwksExpiresAt) return jwksCache;
  if (jwksPending && jwksPendingTeam === team) return jwksPending;
  jwksPendingTeam = team;
  jwksPending = (async () => {
    const endpoint = `https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`;
    const response = await fetch(endpoint, { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error('No se pudieron consultar las claves públicas de Cloudflare Access');
    const data = await response.json();
    if (!Array.isArray(data.keys) || !data.keys.length) throw new Error('El documento JWKS de Access no contiene claves');
    jwksCache = data.keys;
    jwksCacheTeam = team;
    jwksExpiresAt = Date.now() + 6 * 60 * 60 * 1000;
    return jwksCache;
  })();
  const pending = jwksPending;
  try { return await pending; }
  finally { if (jwksPending === pending) { jwksPending = null; jwksPendingTeam = ''; } }
}

function bytesToB64url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function constantTimeEqualString(left, right) {
  const a = new TextEncoder().encode(String(left)), b = new TextEncoder().encode(String(right));
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}
function adminCookieValue(request) {
  const entry = (request.headers.get('cookie') || '').split(';').map(x => x.trim()).find(x => x.startsWith('calaveritas_admin='));
  return entry ? entry.slice('calaveritas_admin='.length) : '';
}
async function sessionSigningKey(secret) {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function createAdminSession(env) {
  const now = Math.floor(Date.now() / 1000);
  const payload = bytesToB64url(new TextEncoder().encode(JSON.stringify({ iat: now, exp: now + 28800 })));
  const key = await sessionSigningKey(env.SESSION_SECRET);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)));
  return payload + '.' + bytesToB64url(signature);
}
async function verifyAdminSession(request, env) {
  if (env.ENVIRONMENT === 'development') return { email: 'local-development@localhost', development: true };
  const password = String(env.ADMIN_PASSWORD || ''), secret = String(env.SESSION_SECRET || '');
  const passwordBytes = new TextEncoder().encode(password).length, secretBytes = new TextEncoder().encode(secret).length;
  if (passwordBytes < 32 || passwordBytes > 256 || secretBytes < 32 || secretBytes > 256) return { error: 'La autenticación administrativa aún no está configurada en Cloudflare' };
  const parts = adminCookieValue(request).split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { error: 'Se requiere iniciar sesión' };
  try {
    const key = await sessionSigningKey(secret);
    if (!await crypto.subtle.verify('HMAC', key, b64urlToBytes(parts[1]), new TextEncoder().encode(parts[0]))) return { error: 'La sesión no es válida' };
    const claims = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) || claims.iat > now + 60 || claims.exp <= now || claims.exp - claims.iat !== 28800) return { error: 'La sesión expiró; vuelva a iniciar sesión' };
    return { email: 'administrador' };
  } catch { return { error: 'La sesión no es válida' }; }
}
async function authRateKey(request) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}
async function consumeLoginAttempt(request, env, reset = false) {
  const stub = catalogStub(env);
  const response = await stub.fetch('https://catalog.internal/auth/attempt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: await authRateKey(request), reset }) });
  if (!response.ok) throw new Error('No se pudo comprobar el límite de intentos');
  return response.json();
}
async function handleAdminAuth(request, env, pathname) {
  if (pathname === '/api/admin/session') {
    if (request.method !== 'GET') return json({ error: 'Método no permitido' }, 405, { allow: 'GET' });
    return json({ authenticated: !(await verifyAdminSession(request, env)).error });
  }
  if (pathname === '/api/admin/login') {
    if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405, { allow: 'POST' });
    if (!sameOrigin(request, env)) return json({ error: 'Origen no autorizado' }, 403);
    const expected = String(env.ADMIN_PASSWORD || ''), secret = String(env.SESSION_SECRET || '');
    const pLen = new TextEncoder().encode(expected).length, sLen = new TextEncoder().encode(secret).length;
    if (pLen < 32 || pLen > 256 || sLen < 32 || sLen > 256) return json({ error: 'Configure ADMIN_PASSWORD y SESSION_SECRET como secretos del Worker.' }, 503);
    const declared = Number(request.headers.get('content-length') || 0);
    if (declared > 2048) return json({ error: 'Solicitud demasiado grande' }, 413);
    let body;
    try {
      const raw = await request.text();
      if (new TextEncoder().encode(raw).length > 2048) return json({ error: 'Solicitud demasiado grande' }, 413);
      body = JSON.parse(raw);
    } catch { return json({ error: 'Solicitud de acceso inválida' }, 400); }
    if (!body || typeof body.password !== 'string' || body.password.length > 256) return json({ error: 'Solicitud de acceso inválida' }, 400);
    let attempt;
    try { attempt = await consumeLoginAttempt(request, env); }
    catch (error) {
      console.error('[Calaveritas] Falló el control de intentos:', error && error.message);
      return json({ error: 'El acceso no está disponible temporalmente' }, 503);
    }
    if (!attempt.allowed) return json({ error: 'Demasiados intentos. Espere 15 minutos antes de volver a intentar.' }, 429, { 'retry-after': '900' });
    if (!constantTimeEqualString(body.password, expected)) return json({ error: 'Contraseña incorrecta' }, 401);
    try {
      await consumeLoginAttempt(request, env, true);
      const token = await createAdminSession(env);
      return json({ authenticated: true }, 200, { 'set-cookie': 'calaveritas_admin=' + token + '; Path=/; Max-Age=28800; HttpOnly; Secure; SameSite=Strict' });
    } catch (error) {
      console.error('[Calaveritas] No se pudo crear la sesión:', error && error.message);
      return json({ error: 'No fue posible iniciar la sesión' }, 503);
    }
  }
  if (pathname === '/api/admin/logout') {
    if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405, { allow: 'POST' });
    if (!sameOrigin(request, env)) return json({ error: 'Origen no autorizado' }, 403);
    return json({ authenticated: false }, 200, { 'set-cookie': 'calaveritas_admin=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict' });
  }
  return null;
}

function sameOrigin(request, env) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const originUrl = new URL(origin);
    const requestUrl = new URL(request.url);
    const expectedProtocol = env.ENVIRONMENT === 'development' ? ['http:', 'https:'] : ['https:'];
    const allowedHost = env.ENVIRONMENT === 'development' || requestUrl.hostname === CANONICAL_HOST;
    return originUrl.origin === requestUrl.origin && allowedHost && expectedProtocol.includes(requestUrl.protocol);
  } catch { return false; }
}

async function parseCatalogBody(request) {
  const declaredHeader = request.headers.get('content-length');
  if (declaredHeader && (!/^\d+$/.test(declaredHeader) || Number(declaredHeader) > MAX_CATALOG_BYTES)) {
    throw new Error('El catálogo supera el máximo de 512 KB o declara un tamaño inválido');
  }
  const contentEncoding = (request.headers.get('content-encoding') || 'identity').toLowerCase();
  if (contentEncoding !== 'identity') throw new Error('No se admite compresión en el envío del catálogo');
  if (!request.body) throw new Error('El cuerpo JSON está vacío');

  // Enforce the limit while streaming; Content-Length may be absent or forged.
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_CATALOG_BYTES) {
        await reader.cancel('Payload too large');
        throw new Error('El catálogo supera el máximo de 512 KB');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error('El cuerpo debe ser texto UTF-8 válido'); }
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('El cuerpo enviado no es JSON válido'); }
  return normalizeCatalog(parsed);
}

function catalogStub(env) {
  const id = env.CATALOG_STORE.idFromName('calaveritas-primary-catalog');
  return env.CATALOG_STORE.get(id);
}

async function loadCatalog(request, env) {
  const stub = catalogStub(env);
  let current = await stub.fetch('https://catalog.internal/current');
  if (current.status === 404) {
    const assetUrl = new URL('/assets/data/menu-extra.json', request.url);
    const asset = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET' }));
    if (!asset.ok) throw new Error('No se pudo cargar el catálogo inicial de assets/data/menu-extra.json');
    const initial = normalizeCatalog(await asset.json());
    const seeded = await stub.fetch('https://catalog.internal/seed', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(initial)
    });
    if (!seeded.ok && seeded.status !== 409) throw new Error('No se pudo inicializar el catálogo central');
    if (seeded.status === 201) {
      const initialRecord = await seeded.json();
      try { await archiveRevision(env, initialRecord); }
      catch (error) { console.error('[Calaveritas] No se pudo respaldar la revisión inicial en R2:', error && error.message); }
    }
    current = await stub.fetch('https://catalog.internal/current');
  }
  if (!current.ok) throw new Error('El catálogo central no está disponible');
  return current.json();
}

async function archiveRevision(env, record) {
  const payload = JSON.stringify(record, null, 2) + '\n';
  const dateKey = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const versionKey = `revisions/${String(record.revision).padStart(8, '0')}-${dateKey}.json`;
  const metadata = {
    httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'private, no-store' },
    customMetadata: { revision: String(record.revision), updatedAt: record.updatedAt, updatedBy: record.updatedBy || 'unknown' }
  };
  // Immutable revision objects avoid a race where concurrent uploads overwrite a latest.json pointer out of order.
  await env.CATALOG_ARCHIVE.put(versionKey, payload, metadata);
  return versionKey;
}

async function handleCatalogApi(request, env) {
  const url = new URL(request.url);
  const authResponse = await handleAdminAuth(request, env, url.pathname);
  if (authResponse) return authResponse;

  if (url.pathname === '/api/catalog') {
    if (request.method !== 'GET') return json({ error: 'Método no permitido' }, 405, { allow: 'GET' });
    try {
      const record = await loadCatalog(request, env);
      return json(record, 200, { etag: `"${record.revision}"` });
    } catch (error) {
      console.error('[Calaveritas] Error al servir el catálogo:', error && error.message);
      return json({ error: 'No se pudo cargar la carta en este momento' }, 503);
    }
  }

  if (url.pathname === '/api/admin/catalog') {
    if (!['GET', 'PUT'].includes(request.method)) return json({ error: 'Método no permitido' }, 405, { allow: 'GET, PUT' });
    const identity = await verifyAdminSession(request, env);
    if (identity.error) return json({ error: identity.error }, 401);
    if (request.method === 'GET') {
      try {
        const record = await loadCatalog(request, env);
        return json(record, 200, { etag: `"${record.revision}"` });
      } catch (error) {
        console.error('[Calaveritas] Error al cargar administración:', error && error.message);
        return json({ error: 'No se pudo cargar el catálogo central' }, 503);
      }
    }
    if (!sameOrigin(request, env)) return json({ error: 'Origen no autorizado' }, 403);
    if (!(request.headers.get('content-type') || '').toLowerCase().includes('application/json')) {
      return json({ error: 'Se requiere Content-Type application/json' }, 415);
    }
    const expectedHeader = request.headers.get('if-match');
    const expectedRevision = Number(String(expectedHeader || '').replaceAll('"', ''));
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
      return json({ error: 'Falta If-Match con la versión actual del catálogo' }, 428);
    }
    let catalog;
    try { catalog = await parseCatalogBody(request); }
    catch (error) { return json({ error: error.message || 'Catálogo inválido' }, 400); }

    const stub = catalogStub(env);
    const update = await stub.fetch('https://catalog.internal/current', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'if-match': String(expectedRevision), 'x-catalog-actor': identity.email },
      body: JSON.stringify(catalog)
    });
    const updated = await update.json().catch(() => ({}));
    if (update.status === 409) return json(updated, 409, { etag: `"${updated.revision || 0}"` });
    if (!update.ok) return json(updated, update.status || 500);

    let backup = { ok: false, key: '' };
    try {
      backup.key = await archiveRevision(env, updated);
      backup.ok = true;
    } catch (error) {
      console.error('[Calaveritas] El catálogo se guardó, pero falló el respaldo R2:', error && error.message);
    }
    return json({ ...updated, backup }, 200, { etag: `"${updated.revision}"` });
  }

  return json({ error: 'Ruta API no encontrada' }, 404);
}

export class CatalogStore {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/auth/attempt' && request.method === 'POST') {
      let input;
      try { input = await request.json(); } catch { return json({ error: 'Solicitud inválida' }, 400); }
      if (!input || typeof input.key !== 'string' || !/^[a-f0-9]{64}$/.test(input.key) || typeof input.reset !== 'boolean') return json({ error: 'Solicitud inválida' }, 400);
      const storageKey = 'auth:attempt:' + input.key, now = Date.now();
      const result = await this.ctx.storage.transaction(async txn => {
        const previous = await txn.get(storageKey);
        if (input.reset) { await txn.put(storageKey, { count: 0, startedAt: now }); return { allowed: true, remaining: 5 }; }
        const active = previous && now - previous.startedAt < 900000;
        const count = active ? previous.count : 0;
        if (count >= 5) return { allowed: false, remaining: 0 };
        const next = count + 1;
        await txn.put(storageKey, { count: next, startedAt: active ? previous.startedAt : now });
        return { allowed: true, remaining: 5 - next };
      });
      return json(result);
    }

    if (url.pathname === '/current' && request.method === 'GET') {
      const record = await this.ctx.storage.get(CATALOG_KEY);
      return record ? json(record) : json({ error: 'El catálogo aún no se inicializó' }, 404);
    }

    if (url.pathname === '/seed' && request.method === 'POST') {
      const candidate = normalizeCatalog(await request.json());
      const result = await this.ctx.storage.transaction(async txn => {
        const current = await txn.get(CATALOG_KEY);
        if (current) return { current, created: false };
        const record = {
          catalog: candidate,
          revision: 1,
          updatedAt: new Date().toISOString(),
          updatedBy: 'bootstrap'
        };
        await txn.put(CATALOG_KEY, record);
        return { current: record, created: true };
      });
      return json(result.current, result.created ? 201 : 409);
    }

    if (url.pathname === '/current' && request.method === 'PUT') {
      const expected = Number(request.headers.get('if-match'));
      const actor = (request.headers.get('x-catalog-actor') || 'admin').slice(0, 160);
      const candidate = normalizeCatalog(await request.json());
      const result = await this.ctx.storage.transaction(async txn => {
        const current = await txn.get(CATALOG_KEY);
        if (!current) return { error: 'El catálogo no está inicializado', status: 503 };
        if (current.revision !== expected) return { ...current, error: 'El catálogo cambió en otro dispositivo. Recargue antes de guardar.', status: 409 };
        const record = {
          catalog: candidate,
          revision: current.revision + 1,
          updatedAt: new Date().toISOString(),
          updatedBy: actor
        };
        await txn.put(CATALOG_KEY, record);
        return { ...record, status: 200 };
      });
      const status = result.status || 200;
      delete result.status;
      return json(result, status, status === 200 ? { etag: `"${result.revision}"` } : {});
    }
    return json({ error: 'Ruta interna no encontrada' }, 404);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== CANONICAL_HOST && env.ENVIRONMENT !== 'development') {
      return plain('Host no autorizado', 421);
    }

    if (url.pathname === '/admin-menu' || url.pathname === '/admin-menu.html' || url.pathname === '/admin-menu/') {
      if (!['GET', 'HEAD'].includes(request.method)) return plain('Método no permitido', 405, { allow: 'GET, HEAD', 'x-robots-tag': 'noindex, nofollow' });
      const response = await env.ASSETS.fetch(request);
      const headers = new Headers(response.headers);
      headers.set('x-robots-tag', 'noindex, nofollow, noarchive');
      headers.set('cache-control', 'private, no-store');
      headers.set('x-content-type-options', 'nosniff');
      headers.set('x-frame-options', 'DENY');
      headers.set('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://upload.wikimedia.org; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests");
      headers.set('referrer-policy', 'strict-origin-when-cross-origin');
      headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
      headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }

    if (url.pathname.startsWith('/api/')) return handleCatalogApi(request, env);

    // For a Worker-backed static site, the assets binding applies clean URLs,
    // content negotiation, and Cloudflare's static asset handling.
    return env.ASSETS.fetch(request);
  }
};
