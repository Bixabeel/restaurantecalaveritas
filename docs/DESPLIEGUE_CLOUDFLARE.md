# Despliegue en Cloudflare — Calaveritas 3.0

Este manual es para la persona que administra la cuenta `abundia.io`. El ZIP no contiene credenciales. La publicación productiva depende de preparar los servicios de Cloudflare y de cortar el hostname actual al Worker de forma controlada.

## 0. Antes de tocar producción

1. Hacer un respaldo descargable del sitio que hoy está publicado.
2. Confirmar en Cloudflare DNS dónde apunta `restaurantecalaveritas.abundia.io` y qué producto lo sirve (Pages, Worker, servicio externo, etc.).
3. Confirmar quién administra el dominio, el DNS y la zona `abundia.io`.
4. No borrar el servicio actual. Preparar una ventana de cambio y una vía de reversión.
5. Confirmar la dirección exacta, horario, precios y datos comerciales con la dueña.

`wrangler.jsonc` registra la ruta `restaurantecalaveritas.abundia.io/*` en la zona `abundia.io`. Una ruta de Worker puede cambiar qué servicio responde por ese hostname. No desplegarla a ciegas sobre un hostname que ya tenga Pages, otro Worker o una regla de enrutamiento.

## 1. Instalar y autenticar Wrangler

Desde PowerShell 7 en la raíz del proyecto:

```powershell
node --version
npm --version
npm install
npx wrangler login
npx wrangler whoami
```

Se fijó Wrangler en `4.59.3` en `package.json`. El login debe corresponder a la cuenta Cloudflare propietaria de `abundia.io`.

## 2. Crear el bucket de R2

```powershell
npx wrangler r2 bucket create calaveritas-catalog-archive
npx wrangler r2 bucket list
```

El nombre debe coincidir exactamente con `bucket_name` de `wrangler.jsonc`. Mantenga el bucket **privado**: no habilite dominio público, r2.dev público ni un Worker público que exponga sus objetos. El sitio solo usa el binding privado `CATALOG_ARCHIVE`.

Los snapshots se escriben bajo `revisions/` con un prefijo numérico de ocho dígitos, por ejemplo `revisions/00000001-...json`. No son archivos de clientes; solo contienen el catálogo comercial.

## 3. Configurar Cloudflare Access

El panel y la API de escritura deben quedar protegidos por la misma aplicación/política de Access. La aplicación debe cubrir dos destinos:

```text
https://restaurantecalaveritas.abundia.io/admin-menu*
https://restaurantecalaveritas.abundia.io/api/admin/*
```

`/admin-menu*` cubre `/admin-menu`, `/admin-menu.html` y rutas que empiecen con ese prefijo. `/api/admin/*` protege la lectura y escritura administrativas. **No proteja `/api/catalog`**: es el endpoint público que necesita la carta.

Pasos recomendados:

1. Dashboard → Zero Trust → Access → Applications → Add application → Self-hosted.
2. Agregue las dos rutas anteriores como destinos de la misma aplicación. La API de Cloudflare Access admite múltiples `destinations` para una aplicación; si el asistente de dashboard no permite agregar el segundo destino en esa app, use la gestión de aplicaciones de Access API o la funcionalidad equivalente del dashboard para tener ambos bajo la misma aplicación y el mismo AUD.
3. Cree una política **Allow** que incluya únicamente el correo autorizado de la persona administradora. No use “Everyone”.
4. La aplicación debe permanecer en denegación por defecto para cualquier identidad que no coincida con la política Allow.
5. Habilite un proveedor de identidad (por ejemplo, One-time PIN al correo o Google) y complete la prueba con una cuenta autorizada y otra no autorizada.
6. En la configuración de esa aplicación, copie el **Application Audience (AUD) Tag**.
7. Copie el subdominio del equipo, por ejemplo `mi-equipo` de `https://mi-equipo.cloudflareaccess.com`.

La misma aplicación es importante porque el Worker valida un `ACCESS_AUD`. No cree una segunda app con otro AUD salvo que primero adapte y pruebe el Worker para aceptar esa segunda audiencia.

## 4. Configurar valores en `wrangler.jsonc`

Edite la sección `vars`:

```jsonc
"vars": {
  "ENVIRONMENT": "production",
  "ACCESS_TEAM_DOMAIN": "mi-equipo",
  "ACCESS_AUD": "AUD_TAG_REAL_DE_LA_APP",
  "ADMIN_EMAILS": "correo-autorizado@dominio.com"
}
```

- `ACCESS_TEAM_DOMAIN`: nombre del equipo de Cloudflare, sin `https://` ni ruta; se admite también el hostname completo `mi-equipo.cloudflareaccess.com`.
- `ACCESS_AUD`: Audience Tag copiado de la aplicación Access.
- `ADMIN_EMAILS`: correo exacto del administrador. Para varios, separar por coma.
- No deje `REEMPLAZAR...` ni valores de ejemplo. La aplicación falla cerrada hasta que se configuren.

Estos valores no son contraseñas, pero se recomienda mantener control de cambios del archivo. No agregue claves privadas ni tokens en el repositorio/ZIP.

## 5. Probar el proyecto local

```powershell
npm run check
npm test
npm run dev
```

Abra `http://localhost:8787/`, revise la carta y entre a `http://localhost:8787/admin-menu`. El comando `npm run dev` fuerza el entorno de desarrollo y por eso desactiva la verificación de Access únicamente dentro del preview local. No publique nunca una variable `ENVIRONMENT=development`.

Cambie un precio de prueba, guarde y vuelva a cargar la carta. En el modo local, Durable Objects y R2 son emulados/locales; esta prueba valida el flujo, no el bucket ni la base de datos de producción.

## 6. Despliegue

Después de completar R2, Access y variables:

```powershell
npm run check
npm test
npx wrangler deploy
```

Wrangler aplicará la migración `v1` para crear la clase Durable Object SQLite `CatalogStore`. Mantenga el mismo nombre y la misma migración en despliegues posteriores; no borre ni cambie el namespace productivo como forma de “reiniciar” el menú.

### Corte del hostname

Antes de activar la ruta, confirme en el dashboard qué recurso responde actualmente por `restaurantecalaveritas.abundia.io`. El proyecto actual que el usuario compartió ya está publicado en ese hostname. Puede haber un vínculo de Pages, una ruta Worker o un CNAME proxied. La transición debe coordinarse para que el Worker nuevo sea el servicio que atiende el hostname y no compita con el servicio anterior.

Una vez activado, pruebe inmediatamente:

| URL | Resultado esperado |
|---|---|
| `/` | Página de inicio HTTP 200 |
| `/carta` | Carta HTTP 200 y consulta a `/api/catalog` |
| `/api/catalog` | JSON con `catalog` y `revision`; `Cache-Control: no-store` |
| `/admin-menu` sin sesión | Redirección/login de Access; no debe mostrar el panel |
| `/admin-menu` con sesión permitida | Panel conectado y revisión visible |
| `/api/admin/catalog` sin JWT | HTTP 403 del Worker/Access |
| `/api/admin/catalog` con sesión autorizada | JSON del catálogo |
| `/robots.txt` | Sitemap en dominio canónico y exclusión de admin |
| `/sitemap.xml` | Ocho páginas públicas, sin `.html` ni panel |
| `/ubicacion` | Google Maps y Waze abren el sitio correcto |

La API `/api/catalog` es pública por diseño. La API `/api/admin/catalog` no lo es.

## 7. Prueba funcional de la carta

En staging/producción con el panel protegido:

1. Edite un nombre de prueba y guárdelo.
2. Abra `/carta` en una ventana privada o dispositivo distinto y compruebe que el cambio aparece.
3. Edite el precio de una variante existente y repita la verificación.
4. Cree un producto adicional simple, muéstrelo y luego oculte/elimine ese producto de prueba.
5. Abra dos sesiones de administración. Guarde una desde la sesión A y luego intente guardar desde la B sin recargar. La B debe obtener un conflicto HTTP 409; vuelva a cargar y replique solo lo necesario.
6. Exporte el JSON y guárdelo fuera de Cloudflare como respaldo operativo.
7. Revise que el panel muestre `Respaldo R2 confirmado` después de guardar.

## 8. Reversión

La reversión no debe borrar el Durable Object ni el bucket R2.

- Si el problema es una versión del sitio, vuelva a desplegar la versión de Worker anterior/rollback desde el historial de despliegues de Cloudflare, manteniendo el namespace DO y el bucket.
- Si el problema es el catálogo, use una exportación JSON válida o descargue el snapshot más reciente del bucket y restáurelo a través de **Importar respaldo** en `/admin-menu`. La importación se valida y crea una nueva revisión; no reescribe ni destruye la historia anterior.
- Si el Worker no puede atender el host, revierta temporalmente el enrutamiento/DNS/Pages según el esquema que estaba activo antes del cambio. Conserve el hostname y los registros previos documentados.

## 9. Operación y coste

El catálogo se lee públicamente y cada guardado administrativo escribe en Durable Objects y en R2. El catálogo es pequeño; aun así, el consumo depende del tráfico, frecuencia de cambios y tarifas de la cuenta. No se ha hecho una proyección de coste ni se puede prometer coste cero. Revise los paneles de facturación/uso de Workers, Durable Objects y R2 después del primer mes.

No añada analytics, pixels, bases de reservas, pagos o integraciones de terceros sin actualizar privacidad, CSP, permisos, pruebas y documentación.
