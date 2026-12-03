/* =========================================================================
   CALAVERITAS · DATOS DEL RESTAURANTE
   Contacto, horarios, entregas, mensajes y mesas sugeridas.
   La carta base (platillos y variantes) vive en carta.html. Los cambios de
   precios y disponibilidad vienen del catálogo central /api/catalog.
   ========================================================================= */
window.CAL = window.CAL || {};

CAL.config = {

  marca: 'Calaveritas',
  dominio: 'https://restaurantecalaveritas.abundia.io',

  contacto: {
    waNumero: '50688222000',               /* código de país + número, solo dígitos */
    waDisplay: '+506 8822-2000',
    correo: 'restcalaveritasesc@gmail.com',
    instagram: 'https://www.instagram.com/calaveritas.cr/',
    instagramDisplay: '@calaveritas.cr',
    direccion: 'Avenida 7, Orietta Kopper, Barrio Escalante, San José 10101, Costa Rica',
    /* Texto que se usa para buscar en Google Maps (mapa y «Cómo llegar") */
    mapaQuery: 'Calaveritas, Avenida 7, Barrio Escalante, San José, Costa Rica'
  },

  /* Zona horaria del local. El estado «Abierto / Cerrado» se calcula con la
     hora de Costa Rica, no con la del visitante. */
  zonaHoraria: 'America/Costa_Rica',
  utcOffsetRespaldo: -6,                    /* solo si el navegador no soporta Intl */

  /* Horario por día. 0 = domingo … 6 = sábado. null = cerrado.
     Debe coincidir con openingHoursSpecification del JSON-LD de las páginas públicas. */
  horario: {
    0: ['12:00', '18:00'],
    1: null,
    2: null,
    3: ['12:00', '21:00'],
    4: ['12:00', '21:00'],
    5: ['12:00', '23:00'],
    6: ['13:00', '23:00']
  },
  dias: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],

  /* Niveles de picante. El predeterminado se puede cambiar en la carta
     («Mi picante») y cada platillo puede tener el suyo. */
  picantes: [
    { id: 'suave',  nombre: 'Suave' },
    { id: 'medio',  nombre: 'Medio' },
    { id: 'fuerte', nombre: 'Fuerte' }
  ],
  picantePredeterminado: 'medio',

  /* Modalidades de entrega. Sin tarifas ni tiempos: los confirma el restaurante.
     campos: datos que se piden; obligatorios: los que bloquean el envío. */
  entregas: [
    { id: 'uber', nombre: 'Uber Flash',
      nota: 'Le enviamos el seguimiento por WhatsApp cuando el pedido salga',
      campos: ['nombre', 'telefono', 'direccion', 'referencia'], obligatorios: ['nombre', 'telefono', 'direccion'] },
    { id: 'privada', nombre: 'Entrega privada (moto de la casa)',
      nota: 'Le confirmamos cobertura y costo del express antes de indicarle el total y los datos de pago',
      campos: ['nombre', 'telefono', 'direccion', 'referencia'], obligatorios: ['nombre', 'telefono', 'direccion'] },
    { id: 'recoger', nombre: 'Recoger en el local',
      nota: 'Avenida 7, Barrio Escalante Le avisamos cuando esté listo',
      campos: ['nombre', 'telefono', 'hora'], obligatorios: ['nombre', 'telefono'] }
  ],


  /* Métodos disponibles por modalidad. No se guardan números de cuenta ni
     credenciales bancarias en el sitio; el restaurante los comparte por WhatsApp. */
  pagos: {
    sinpe: 'SINPE Móvil (pago anticipado)',
    transferencia: 'Transferencia bancaria (pago anticipado)',
    efectivo: 'Efectivo en el local, antes de iniciar preparación',
    visa: 'Visa en el local, antes de iniciar preparación',
    mastercard: 'Mastercard en el local, antes de iniciar preparación'
  },

  /* Mesas sugeridas. Son sugerencias de consumo, NO paquetes con descuento:
     el precio que se muestra es la suma de los platillos con sus precios
     actuales. id = data-plat de index.html; v = data-var (si tiene tamaños).
     Si un id deja de existir, la mesa no se muestra y se avisa en consola. */
  combos: [
    { id: 'noche-birria', nombre: 'Noche de birria', lema: 'Para dos, sin protocolo', color: 'cempasuchil',
      texto: 'Tacos de birria para empezar, una gringa para cortar y quesadillas de cierre',
      items: [ { id: 'tacos-birria', q: 2 }, { id: 'gringa', q: 1 }, { id: 'quesadillas', q: 1 } ] },
    { id: 'mesa-compartida', nombre: 'Mesa compartida', lema: 'Cuatro personas, todo al centro', color: 'jade',
      texto: 'Nachos y guacamole al centro, birria, gringa, quesadillas y un burrito para repartir',
      items: [ { id: 'mega-nachos', q: 1 }, { id: 'guacamole', q: 1 }, { id: 'tacos-birria', q: 2 }, { id: 'gringa', q: 1 }, { id: 'quesadillas', q: 1 }, { id: 'mega-burrito', q: 1 } ] },
    { id: 'domingo-largo', nombre: 'Domingo largo', lema: 'Almuerzo que se alarga', color: 'magenta',
      texto: 'Sopa Azteca pequeña para abrir, chilaquiles y una gringa de respaldo',
      items: [ { id: 'sopa-azteca', v: 'pequena', q: 1 }, { id: 'chilaquiles', q: 1 }, { id: 'gringa', q: 1 } ] },
    { id: 'doble-fuerte', nombre: 'Doble fuerte', lema: 'Cuando el hambre viene en serio', color: 'copal',
      texto: 'Corvina Veracruzana y Lomito a la Jalapeña de 200 gramos Dos platos de cocina',
      items: [ { id: 'corvina-veracruzana', q: 1 }, { id: 'lomito-jalapena', v: '200-g', q: 1 } ] },
    { id: 'taquiza-casa', nombre: 'Taquiza en casa', lema: 'Para la oficina o la familia', color: 'oro',
      texto: 'Taquiza de 15 tacos con guacamole y frijoles al lado',
      items: [ { id: 'taquiza', v: '8-tacos', q: 1 }, { id: 'guacamole', q: 1 }, { id: 'frijoles', q: 1 } ] }
  ],

  /* Mensajes precargados de los botones de WhatsApp (data-wa="clave") */
  mensajes: {
    general: '¡Hola, Calaveritas Vengo de la web y quisiera información',
    reserva: '¡Hola, Calaveritas Quisiera reservar mesa Día: ___ · Hora: ___ · Personas: ___',
    evento:  '¡Hola, Calaveritas Quisiera cotizar un pedido grande o un evento Fecha: ___ · Personas: ___',
    error:   '¡Hola, Calaveritas Tuve un problema haciendo el pedido desde la web, ¿me ayudan'
  },

  /* Texto del pedido armado */
  pedido: {
    saludo: '¡Hola, Calaveritas Quiero solicitar este pedido desde la web:',
    aviso: 'Subtotal estimado de platillos El restaurante confirma disponibilidad, total final y costo de envío antes del pago',
    cierre: 'Por favor confirmen disponibilidad, total final y datos de pago La preparación solo debe iniciar después de que el restaurante verifique el pago ¡Gracias',
    prefijoCodigo: 'CAL'
  }
};
