# Calaveritas · Sitio web y catálogo sincronizado

Versión de entrega: **3.0.0 · 3 de diciembre de 2026**  
Dominio canónico: **https://restaurantecalaveritas.abundia.io/**

Este proyecto combina páginas HTML estáticas con un Worker de Cloudflare que publica una API de catálogo. El objetivo es que el restaurante pueda cambiar precios, textos y disponibilidad sin volver a desplegar todo el sitio.

## Qué incluye

- Sitio público: inicio, carta, experiencia, eventos, pedidos, ubicación, preguntas frecuentes y privacidad.
- URLs limpias: `/carta`, `/ubicacion`, etc. Los enlaces internos apuntan ya a las rutas canónicas.
- Metadatos por página, Open Graph, Twitter Cards, JSON-LD `Restaurant`, `robots.txt` y `sitemap.xml`.
- Enlaces a Google Maps y Waze.
- Armador de pedidos en el navegador y envío voluntario por WhatsApp. No hay pasarela de pago ni almacenamiento de pedidos en el backend.
- Panel privado para editar la carta, protegido por autenticación propia con contraseña y sesión firmada.
- Catálogo central en un Durable Object SQLite con revisión y escritura optimista (`If-Match`).
- Copias inmutables de cada revisión en un bucket privado de R2.
- Cabeceras HTTP de seguridad y reglas de caché para assets estáticos.
- Pruebas automatizadas estáticas y de integración del Worker.

## Requisitos locales

- Node.js 20 o 22 LTS.
- Una cuenta de Cloudflare con el dominio `abundia.io` activo en la cuenta donde se desplegará el Worker.
- Cloudflare Workers, Durable Objects y R2 habilitados para la cuenta.
- Dos secretos de Worker configurados en Cloudflare: `ADMIN_PASSWORD` y `SESSION_SECRET` (ambos de 32 a 256 bytes; use valores aleatorios largos y distintos).

## Comprobación local

En PowerShell 7, desde la carpeta donde se descomprimió el ZIP:

```powershell
npm install
npm run check
npm test
npm run dev
```

Abra `http://localhost:8787/`. En modo local, el Worker permite el panel sin iniciar sesión para facilitar pruebas; **ese bypass solo se activa con `ENVIRONMENT=development` y no debe desplegarse en producción**. En producción, el panel exige una cookie `HttpOnly`, `Secure` y `SameSite=Strict`, firmada con HMAC-SHA-256. El login limita los intentos por IP. La configuración de producción viene en `wrangler.jsonc`.

`npm run check` verifica HTML, canonicals, metadatos, JSON-LD, sitemap, Waze, catálogo, rutas y sintaxis JS. `npm test` ejecuta las pruebas del Worker con dobles locales para Durable Objects y R2. Estas pruebas no equivalen a una prueba en la cuenta real de Cloudflare.

## Despliegue

Seguir obligatoriamente `docs/DESPLIEGUE_CLOUDFLARE.md`. No ejecutar `npm run deploy` antes de:

1. Crear el bucket R2 `calaveritas-catalog-archive`.
2. Crear los secretos `ADMIN_PASSWORD` y `SESSION_SECRET` en el Worker desde Cloudflare Dashboard → Workers y Pages → `restaurantecalaveritas` → Settings → Variables and Secrets. No introducirlos en `wrangler.jsonc`, GitHub ni el chat.
3. Confirmar que el Worker mantiene el nombre `restaurantecalaveritas` y que los secretos están guardados antes del despliegue.
4. Confirmar cómo se hará el corte desde el alojamiento actual para evitar una colisión con Pages, un Worker anterior o el DNS.
5. Verificar precios, horario, dirección, métodos de pago y canales oficiales con la dueña.

## Catálogo: cómo trabaja

- La carta HTML contiene los productos base y sus variantes.
- El catálogo central contiene categorías nuevas, productos añadidos y modificaciones a los productos base.
- El panel permite editar productos existentes, sus precios o variantes ya definidas, textos, categoría y disponibilidad. También permite añadir productos simples, ocultarlos, eliminar los productos adicionales, importar un respaldo JSON y descargarlo.
- Los cambios se guardan en el servidor y se reflejan en la carta pública al cargarla de nuevo.
- Cada escritura necesita la revisión actual. Si otro dispositivo guardó antes, el servidor devuelve `409 Conflict` y evita sobrescribir silenciosamente cambios recientes.
- Cada revisión se intenta guardar en R2 con una clave inmutable. Si R2 falla, el catálogo ya guardado sigue disponible, pero el panel advierte que falta ese respaldo.

**Límite funcional deliberado:** los nuevos productos se crean como producto simple con un solo precio. Los productos base conservan sus variantes existentes (por ejemplo, pequeño/grande), cuyos precios sí se pueden modificar; el panel no permite definir nuevas variantes para un producto adicional.

## Documentación

- `docs/AUDITORIA_TECNICA.md`: hallazgos, severidad, solución y validaciones.
- `docs/DESPLIEGUE_CLOUDFLARE.md`: configuración de Workers, R2, Durable Objects, autenticación administrativa y corte de dominio.
- `docs/OPERACION_CATALOGO.md`: uso del panel, revisión, importación, exportación y recuperación.
- `docs/PRELANZAMIENTO.md`: comprobaciones que debe aprobar el restaurante antes de abrir pedidos.

## Propiedad y servicios

El ZIP entrega los archivos del sitio y su código fuente. El subdominio bajo `abundia.io`, el Worker y el alojamiento gratuito son servicios de Abundia, no activos que el restaurante pueda transferir. El restaurante puede migrar el sitio a su propio dominio y proveedor de alojamiento; la API de catálogo y el panel sincronizado descritos aquí requieren desplegar también el Worker, su Durable Object, el bucket R2 y su configuración de acceso.

Las licencias de tipografías y cualquier activo de terceros conservan sus condiciones. Las licencias OFL de las fuentes se incluyen junto a los archivos tipográficos.
