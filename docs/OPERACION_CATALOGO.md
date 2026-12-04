# Operación del catálogo — Calaveritas

## Entrar al panel

1. Abra `https://restaurantecalaveritas.abundia.io/admin-menu`.
2. Abra `/admin-menu` e ingrese la contraseña administrativa configurada como secreto `ADMIN_PASSWORD` en Cloudflare. La sesión se mantiene durante ocho horas.
3. Confirme el texto `Conectado · sincronización activa` y el número de revisión.

El panel no está enlazado desde la navegación pública. No comparta el enlace con clientes ni permita acceso de correos no autorizados.

## Editar un producto existente

1. Use el selector o el filtro para encontrar el producto.
2. Modifique únicamente los campos que correspondan.
3. Para productos con presentaciones, cada presentación muestra un campo independiente de precio.
4. Marque/desmarque `Disponible en la carta pública` para ocultarlo o reactivarlo sin perder su configuración.
5. Guarde y espere la confirmación de revisión nueva.
6. Abra `/carta` en otra pestaña o dispositivo para comprobar cómo se ve.

El panel permite editar metadatos comerciales y precios; no cambia fotografías del sitio ni la estructura de diseño de la carta.

## Agregar un producto

El formulario de alta crea un producto simple con un solo precio. Defina categoría, nombre, precio, descripción y opciones si el platillo necesita elegir proteína o nivel de picante. Después de guardar, revise el resultado en la carta y pruebe el armador de pedidos.

Para un producto que requiera tamaños/precios distintos, no simule esa función con texto en descripción. Solicite una mejora del modelo de variantes y de la interfaz administrativa antes de publicarlo.

## Ocultar y eliminar

- Un producto base se conserva y se puede ocultar/reactivar.
- Un producto adicional puede ocultarse o eliminarse definitivamente.
- La eliminación de un producto adicional no borra snapshots históricos R2 anteriores.

## Concurrencia y revisión 409

Cada panel carga una revisión numérica. Si otra persona guarda después, la primera sesión conserva una revisión antigua y el backend rechaza su siguiente escritura con HTTP 409. Esto es intencional y protege el trabajo más reciente.

Ante un conflicto:

1. Exporte el borrador local, si necesita conservarlo.
2. Pulse Recargar catálogo.
3. Compare el contenido actual con su borrador exportado.
4. Aplique manualmente únicamente los cambios que aún deban hacerse.

No fuerce una escritura con una revisión vieja.

## Respaldos

- Cada guardado intenta crear un objeto nuevo en `calaveritas-catalog-archive/revisions/`.
- El panel debe confirmar `Respaldo R2 confirmado`.
- Si el catálogo se guardó, pero R2 falló, el panel muestra una advertencia. El menú central sigue actualizado, pero hay que revisar el bucket y generar un respaldo exportando el JSON desde el panel.
- Mantenga además una copia manual periódica fuera de Cloudflare (por ejemplo, descarga mensual o antes de cambios grandes).

Para recuperación desde un snapshot:

1. En Cloudflare Dashboard → R2 → `calaveritas-catalog-archive` → `revisions/`, identifique la clave con el número de revisión mayor (o use la fecha/contexto del cambio).
2. Descargue el objeto JSON y revise que sea el catálogo esperado.
3. Inicie sesión en el panel y use Importar respaldo.
4. Confirme la importación. El backend valida el esquema y crea una revisión nueva; la secuencia no retrocede.
5. Compruebe la nueva revisión, el respaldo R2 y la carta pública.

**Nunca habilite el acceso público al bucket para facilitar descargas.**

## Información sensible prohibida

No introduzca en el catálogo ni en los campos de descripción datos de clientes, números de tarjetas, contraseñas, claves SINPE, documentos, direcciones de entrega, teléfonos personales ni credenciales. El catálogo es información de productos para publicación pública.

## Qué no hace este sistema

- No procesa pagos ni confirma transferencias.
- No crea órdenes en una base de datos.
- No envía pedidos automáticamente al restaurante.
- No incluye panel de analítica ni historial de ventas.
- No crea variantes avanzadas nuevas para los productos adicionales.

El pedido se compone en el navegador y la persona decide enviarlo por WhatsApp. El restaurante confirma disponibilidad, costo de envío, total y pago por sus propios canales.
