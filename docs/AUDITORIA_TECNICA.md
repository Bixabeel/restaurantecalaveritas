# Auditoría técnica y registro de cambios — Calaveritas

> **Actualización de autenticación — 3 de diciembre de 2026:** las referencias a Cloudflare Access que aparecen en el cuerpo de esta auditoría describen la arquitectura de la revisión original. Esa dependencia fue retirada posteriormente. La implementación vigente usa un único acceso propio del Worker, secretos `ADMIN_PASSWORD` y `SESSION_SECRET`, sesiones HMAC-SHA-256 en cookie `HttpOnly`/`Secure`/`SameSite=Strict`, expiración de ocho horas y límite de cinco intentos por IP cada 15 minutos. No requiere Cloudflare Access ni Zero Trust. Consulte `docs/DESPLIEGUE_CLOUDFLARE.md` para configurar los secretos.


**Fecha:** 3 de diciembre de 2026  
**Proyecto:** `CalaveritasNew.zip`  
**Destino:** `restaurantecalaveritas.abundia.io`  
**Versión corregida:** 3.0.0

## 1. Dictamen ejecutivo

El ZIP original tenía una buena base de diseño y una carta HTML utilizable, pero no estaba listo para producción como solución administrable: los datos editados por el panel no se sincronizaban con el sitio y no existía una barrera de autenticación en el Worker. También existía una divergencia entre el dominio publicado y las URL declaradas en canonical, Open Graph y SEO.

La versión entregada incorpora una arquitectura de catálogo central, concurrencia optimista, validación server-side, controles de origen, verificación criptográfica de Cloudflare Access, respaldos R2 y ajustes SEO/rutas/privacidad. El resultado es un **candidato de producción técnicamente preparado para configuración y despliegue**, no un servicio ya desplegado y validado dentro de la cuenta real de Cloudflare.

## 2. Hallazgos del ZIP original

| Severidad | Hallazgo | Riesgo | Corrección |
|---|---|---|---|
| Crítica | El panel antiguo preparaba cambios localmente y exportaba JSON para sustituir el archivo y volver a publicar. | La dueña no tenía edición sincronizada real; el menú visible podía quedarse desactualizado. | Panel conectado a `/api/admin/catalog`; Durable Object SQLite como fuente central. |
| Crítica | No había autenticación fuerte del panel/API administrativo. | Un tercero que encontrara la ruta podía intentar alterar precios y productos. | Cloudflare Access + verificación RS256 del JWT, `iss`, `aud`, `exp`, `nbf` y lista explícita de correos autorizados. Cierre por defecto si la configuración falta. |
| Alta | Canonical, Open Graph, JSON-LD, sitemap, robots y configuración conservaban `calaveritas.abundia.io`. | Señales contradictorias para buscadores y enlaces sociales. | Dominio definitivo unificado: `restaurantecalaveritas.abundia.io`. |
| Alta | No existía un almacenamiento central con control de concurrencia. | Dos dispositivos podían partir de una misma copia y perder actualizaciones. | Revisión monotónica + `If-Match`; las revisiones obsoletas se rechazan con HTTP 409. |
| Alta | No existía copia histórica del catálogo administrado. | Recuperación manual difícil después de una edición equivocada. | Snapshot inmutable por revisión en R2 y exportación/importación JSON en panel. |
| Media | La política de privacidad describía el sitio como si no hubiera backend, sin distinguir el sistema de carta del flujo de pedidos. | Información incompleta o contradictoria para visitantes. | Texto separado: catálogo en DO/R2; datos del pedido locales y envío solo cuando el usuario decide abrir/enviar WhatsApp. |
| Media | Las URL internas apuntaban a archivos `.html`. | Redirección extra y dispersión de URL si se mezclaban variantes. | Enlaces internos migrados a rutas limpias; `drop-trailing-slash` en Static Assets. |
| Media | Enlace Waze no seguía el patrón Deep Link actual y podía depender del identificador de lugar. | Comportamiento menos predecible entre dispositivos. | Enlace oficial `https://waze.com/ul?q=...&navigate=yes&utm_source=...`. Falta comprobar destino físico en un teléfono de la dueña. |
| Media | Había un enlace público visible al panel administrativo. | Descubrimiento innecesario de la ruta de operación. | Retirado de la carta pública. El panel se conserva en `/admin-menu`, protegido por Access. |

## 3. Arquitectura entregada

```text
Navegador público
  ├── HTML/CSS/JS e imágenes (Workers Static Assets)
  ├── GET /api/catalog
  │      └── Durable Object SQLite (catálogo y revisión actual)
  └── Armador de pedido local
         └── abre WhatsApp solo por decisión del usuario

Administración
  └── Cloudflare Access
        ├── /admin-menu*
        └── /api/admin/*
              └── Worker valida JWT + correo permitido
                    └── PUT con If-Match
                          └── Durable Object SQLite (transacción)
                                └── snapshot inmutable en R2
```

### 3.1 Catálogo y concurrencia

Un Durable Object nombrado `calaveritas-primary-catalog` conserva el registro actual. La primera lectura inicializa el catálogo desde `public/assets/data/menu-extra.json`. La escritura ocurre dentro de una transacción; la revisión solo avanza si coincide con `If-Match`. Esto impide la sobrescritura ciega cuando dos sesiones editan a la vez.

Las escrituras se limitan a 512 KiB incluso cuando `Content-Length` falta o no es fiable. Se exige JSON UTF-8, sin compresión de entrada, se validan categorías/IDs/precios/listas y se rechazan duplicados. El endpoint administrativo también valida origen y HTTPS en producción.

### 3.2 R2

Cada versión se guarda con una clave inmutable bajo `revisions/`, incluyendo el número de revisión. No se usa un `latest.json` mutable: se evitó para no permitir que una operación de backup lenta sobrescriba el puntero de una revisión más nueva. La revisión mayor se identifica por el prefijo numérico ordenable.

Si una escritura SQLite se confirma, pero la copia R2 falla, el catálogo sigue siendo la versión vigente y el panel muestra una advertencia. La operación no se revierte porque son dos sistemas distintos. El restaurante debe vigilar el mensaje de respaldo y revisar la salud del bucket.

### 3.3 Administración

El editor permite:
- editar nombre, nombre para pedido, descripción, categoría, etiquetas, proteínas, picante y disponibilidad;
- editar el precio de un producto simple;
- editar los precios de variantes predefinidas de productos base;
- añadir productos simples;
- ocultar o reactivar productos base o adicionales;
- eliminar productos adicionales;
- descargar/importar una copia JSON completa.

No permite crear tipos nuevos de variante para los productos adicionales ni editar los rótulos/IDs de variantes base. Es una limitación declarada para proteger la consistencia de la lógica del carrito.

## 4. Seguridad

- **Access:** el Worker exige el encabezado firmado `Cf-Access-Jwt-Assertion` y verifica RS256 contra las claves públicas del equipo, emisor, Audience (AUD), fechas y correo permitido. La ruta administrativa falla cerrada cuando faltan variables de configuración.
- **Cobertura de rutas:** el Worker intercepta `/admin-menu`, `/admin-menu.html` y `/admin-menu/`; Wrangler invoca primero el Worker para `/admin-menu*` y `/api/*`. La aplicación Access debe proteger `/admin-menu*` y `/api/admin/*` dentro de la misma aplicación/política.
- **CSRF/origen:** las escrituras requieren `Origin` idéntico al origen de la petición; en producción se exige HTTPS.
- **Validación:** allow-list de los campos del catálogo, topes de longitud/cantidad, IDs seguros, precios enteros y límites de payload.
- **Cabeceras:** CSP, HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP y directivas de caché.
- **API:** JSON dinámico con `Cache-Control: no-store`; cabeceras establecidas directamente en el Worker. `_headers` solo afecta las respuestas de assets estáticos.
- **Panel:** `noindex`, `noarchive`, `private, no-store`.

## 5. SEO y navegación

Se normalizaron los canonicals, `og:url`, URLs JSON-LD, imagen social 1200×630, sitemap y `robots.txt`. El grafo JSON-LD identifica `WebSite`, `Restaurant` y `WebPage`, reutilizando un `@id` estable. Incluye información de contacto, dirección, cocina, menú, mapa y horario conocido.

No se inventaron coordenadas geográficas. Tampoco se añade marcado de puntuaciones o reseñas de terceros como si las hubiera capturado el propio restaurante. El precio de carta no se duplicó en JSON-LD estático porque los precios operativos ahora pueden cambiar desde el panel; un precio estructurado que no se actualice automáticamente podría quedar desfasado.

El `robots.txt` permite rastreo público y excluye rutas administrativas. El sitemap solo contiene páginas públicas y rutas canónicas sin `.html`.

El Waze Deep Link usa el esquema documentado de búsqueda y navegación. `q` utiliza la dirección comercial disponible; la dueña debe confirmar que Waze selecciona la entrada correcta del local al abrirlo en iOS y Android.

## 6. Privacidad y flujo de pedidos

El armador guarda un borrador en `localStorage` del navegador y forma el texto de WhatsApp en el dispositivo. No envía los datos de cliente a `/api/catalog` ni los almacena en Durable Objects/R2. El usuario es quien decide cuándo abrir WhatsApp y enviar el mensaje.

El catálogo sí se almacena en el Durable Object y las revisiones en R2. Cloudflare puede procesar registros y metadatos técnicos de conexión. La página de privacidad se actualizó para separar estos tratamientos.

La política no queda jurídicamente certificada por esta auditoría. Requiere la revisión del responsable del restaurante, en particular identificación legal del responsable, correo para derechos, conservación de chats, WhatsApp Business/Meta, proveedores y transferencias internacionales bajo la legislación aplicable de Costa Rica.

## 7. Rendimiento y disponibilidad

- Se mantienen imágenes WebP y `srcset` existentes.
- Las imágenes usan caché moderada; las fuentes usan caché de 7 días con stale-while-revalidate (sin `immutable`, porque sus nombres no están versionados por hash); CSS/JS revalidan periódicamente; el catálogo JSON estático de inicio se revalida con frecuencia.
- La carta consulta la API con `no-store`, evitando que un caché antiguo se convierta en la fuente de verdad.
- Si la API pública falla, se usa el JSON estático como respaldo visual y aparece un aviso claro: precios y disponibilidad deben confirmarse por WhatsApp. Este modo evita que una caída impida consultar por completo la carta, pero no sustituye la recuperación del backend.
- No se incluyó analítica ni píxeles de terceros.

No se publicó una cifra de Lighthouse, Core Web Vitals, carga concurrente ni coste mensual: no se ejecutó una prueba real en el dominio/Cloudflare con credenciales de producción. Las reglas de caché y la estructura se dejaron preparadas; los indicadores reales deben medirse tras publicar.

## 8. Verificaciones ejecutadas

| Prueba | Resultado |
|---|---|
| Parseo de las 10 páginas HTML | Aprobado |
| Canonical y `og:url` por página | Aprobado |
| Parseo JSON-LD | Aprobado |
| Dominio anterior en archivos públicos | No encontrado |
| Catálogo inicial: 15 overrides y 7 productos adicionales | Aprobado |
| Robots y sitemap canónicos | Aprobado |
| Estructura Waze Deep Link | Aprobado |
| Sintaxis JS del Worker y scripts del sitio | Aprobado |
| GET inicial y bootstrap catálogo revisión 1 | Aprobado |
| Snapshot inicial R2 simulado | Aprobado |
| PUT de actualización y revisión 2 | Aprobado |
| Snapshot R2 simulado de revisión 2 | Aprobado |
| Escritura con revisión obsoleta | HTTP 409; sin pérdida de la última versión |
| Escritura desde otro origen | Bloqueada |
| Payload mayor de 512 KiB | Bloqueado |
| Panel: noindex y no-store | Aprobado en pruebas Worker |
| Host no autorizado | HTTP 421 |

Comandos ejecutados con éxito:

```text
npm run check  -> CHECK PASSED
npm test       -> WORKER TESTS PASSED (28 comprobaciones)
```

Las pruebas de integración usan dobles locales para el Durable Object y R2. No confirman conexión real, facturación, permisos ni restauración del Cloudflare R2/DO del cliente.

La prueba automatizada de navegador no pudo ejecutarse en este entorno: Chromium bloqueó la conexión al preview local con `ERR_BLOCKED_BY_ADMINISTRATOR`. La interfaz sí pasó validación sintáctica y pruebas de ruta/Worker, pero se recomienda completar el smoke test de navegador tras desplegar en staging.

## 9. Pendientes obligatorios antes de marcar producción

1. Crear el bucket real `calaveritas-catalog-archive`.
2. Crear Cloudflare Access para ambas rutas privadas y validar login con un correo real autorizado.
3. Sustituir variables provisionales del archivo Wrangler.
4. Desplegar Worker y comprobar el routing/DNS del hostname sin conflictos con Workers Routes o Pages existentes.
5. Probar menú, pedido completo y WhatsApp en iOS/Android y escritorio.
6. Probar Waze y Maps físicamente hasta la entrada correcta.
7. Confirmar por escrito precios, disponibilidad inicial, presentación de taquizas, métodos de pago, horario, dirección, número y correo.
8. Revisar legalmente la política de privacidad y quién responde a solicitudes.
9. Probar la recuperación de una revisión exportada; confirmar que la lectura de backups R2 y su restauración están documentadas y que el acceso al bucket permanece privado.
10. Ejecutar Lighthouse móvil y validar el resultado de JSON-LD con Rich Results Test / Schema Validator y sitemap en Google Search Console.

## 10. Fuentes técnicas consultadas

- Cloudflare Workers Static Assets: binding, `run_worker_first` y routing.
- Cloudflare HTML handling: canonicalización con `drop-trailing-slash`.
- Cloudflare `_headers`: las reglas estáticas no se aplican automáticamente a respuestas generadas desde el Worker.
- Cloudflare Access: verificación del JWT firmado, issuer, audience, expiración y `nbf`.
- Cloudflare Durable Objects SQLite: transacciones y consistencia fuerte.
- Cloudflare R2 Workers API: binding, lectura/escritura de objetos.
- Google Search Central: propiedades y directrices de LocalBusiness/Restaurant.
- Waze Deep Links: `q`, `navigate=yes` y `utm_source`.

El ZIP contiene el proyecto final y esta auditoría; no contiene claves ni tokens de Cloudflare.
