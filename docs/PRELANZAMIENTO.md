# Lista de aprobación previa al lanzamiento

Esta lista requiere revisión de la dueña o persona responsable de Calaveritas. Los valores del proyecto se conservaron del ZIP de origen; no se interpretan como verificados por Abundia.

## Datos del negocio

- [ ] Nombre comercial exacto y razón social (si corresponde).
- [ ] Dirección: Avenida 7, Orietta Kopper, Barrio Escalante, San José 10101, Costa Rica.
- [ ] Número de WhatsApp: +506 8822-2000.
- [ ] Correo: restcalaveritasesc@gmail.com.
- [ ] Instagram: @calaveritas.cr.
- [ ] Horarios: domingo 12:00–18:00; lunes y martes cerrado; miércoles y jueves 12:00–21:00; viernes 12:00–23:00; sábado 13:00–23:00.
- [ ] Confirmar festivos, horarios temporales y pausas de cocina.
- [ ] Comprobar que el marcador de Google Maps coincide con la puerta del restaurante.
- [ ] Comprobar Waze en iOS y Android; confirmar la ruta final hacia la entrada correcta.

## Carta y precios

- [ ] Cada producto se vende actualmente y tiene la descripción correcta.
- [ ] Todos los precios coinciden con el menú en el local.
- [ ] Precios de productos con presentaciones/tamaños revisados.
- [ ] Taquizas: confirmar las tres opciones y sus precios; en el material de origen aparecen opciones con precio igual, pero se requiere confirmación comercial.
- [ ] Confirmar qué productos permiten elegir proteína y qué nombres de opciones usa cocina.
- [ ] Confirmar nivel de picante, ingredientes, alérgenos y restricciones con el equipo de cocina.
- [ ] Confirmar que no se muestran productos agotados ni promociones vencidas.
- [ ] El restaurante entiende que el panel puede cambiar texto/precios/disponibilidad, no imágenes ni diseño.

## Pedidos y pagos

- [ ] Probar una orden para recoger en local.
- [ ] Probar una orden por Uber Flash.
- [ ] Probar una orden por entrega privada de la casa.
- [ ] Confirmar qué métodos de pago acepta realmente cada modalidad.
- [ ] Confirmar si Visa/Mastercard se reciben solo en el local.
- [ ] Confirmar que el texto del pedido informa que el restaurante valida disponibilidad, costo de entrega y total final.
- [ ] Confirmar que una orden no se interpreta como pagada o aceptada hasta la respuesta del restaurante.
- [ ] Probar el enlace WhatsApp en teléfono real, con WhatsApp instalado y con navegador de escritorio.

## Seguridad y privacidad

- [ ] Correo(s) de administración autorizados en Cloudflare Access.
- [ ] Acceso denegado para otras cuentas.
- [ ] Panel y API administrativa protegidos con la misma política Access.
- [ ] No hay enlace público al panel.
- [ ] Bucket R2 sin acceso público.
- [ ] Dueña revisa la política de privacidad y confirma quién es el responsable legal de datos.
- [ ] Definir canal, procedimiento y plazo para atender solicitudes de acceso/rectificación/supresión.
- [ ] Definir conservación de conversaciones y pedidos recibidos por WhatsApp.
- [ ] Revisar si aplica algún registro/obligación adicional ante PRODHAB con asesoría legal local.

## Prueba técnica final

- [ ] `npm run check` aprobado.
- [ ] `npm test` aprobado.
- [ ] Worker desplegado en la cuenta correcta.
- [ ] Durable Object `CatalogStore` creado en producción.
- [ ] Bucket `calaveritas-catalog-archive` creado y enlazado.
- [ ] Guardado prueba confirma nueva revisión y backup R2.
- [ ] Edición simultánea produce conflicto controlado.
- [ ] Sitemap accesible y enviado a Google Search Console.
- [ ] Datos estructurados validados con herramientas oficiales.
- [ ] Lighthouse móvil revisado en la versión publicada.
- [ ] Prueba de regresión en Chrome Android, Safari iOS y desktop.
- [ ] Procedimiento de rollback y restauración ensayado.

## Aceptación

Responsable del restaurante: ______________________________  
Fecha: ____________________  
Aprobación carta/precios: _________________________________  
Aprobación pedidos/pagos: _________________________________  
Aprobación privacidad: ____________________________________
