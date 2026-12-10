/* Información general del viaje: horarios, plan por días, lugares y reservas.
   Los datos personales (localizadores, PDF, nombre, alojamientos, referencias) NO están aquí:
   se importan en el móvil desde un JSON privado y se guardan solo en el dispositivo.
   El plan es el plan final cerrado del 8 de diciembre. Todas las horas son de Escocia
   (en diciembre, una hora menos que en España), salvo donde se indica. */
'use strict';

const SEED_VERSION = 1;

const TRIP = {
  title: 'Edimburgo',
  start: '2026-12-12',
  end: '2026-12-17',
  month: 'diciembre',
};

/* Alojamientos: solo ciudad y horarios. Nombre, dirección, teléfono y confirmación
   llegan con el JSON privado. access = minutos aprox. entre alojamiento y estación/parada. */
const STAYS = {
  glasgow:   { city: 'glasgow',   checkinDay: '2026-12-12', checkinFrom: '14:00', checkinTo: '22:00', checkoutDay: '2026-12-13', checkoutBy: '12:00', access: 10 },
  edimburgo: { city: 'edimburgo', checkinDay: '2026-12-13', checkinFrom: '12:00', checkinTo: '23:59', checkoutDay: '2026-12-17', checkoutBy: '10:30', access: 15,
    checkinNote: 'Check-in de 12:00 a 01:00.' },
};

/* Lugares del recorrido (coordenadas aproximadas). */
const PLACES = {
  gla:         { name: 'Aeropuerto de Glasgow (GLA)', lat: 55.8691, lng: -4.4351 },
  queenst:     { name: 'Glasgow Queen Street', lat: 55.8622, lng: -4.2510 },
  rabhas:      { name: 'Alojamiento en Merchant City', lat: 55.8590, lng: -4.2470, stay: 'glasgow' },
  mackintosh:  { name: 'The Mackintosh House (Hunterian)', lat: 55.8731, lng: -4.2884, q: 'The Mackintosh House, Hunterian Art Gallery, Glasgow' },
  claustros:   { name: 'Claustros de la Universidad de Glasgow', lat: 55.8716, lng: -4.2885, q: 'University of Glasgow Cloisters' },
  tearooms:    { name: 'The Mackintosh Tearooms', lat: 55.8655, lng: -4.2601, q: 'The Mackintosh Tearooms, 217 Sauchiehall Street, Glasgow' },
  stenoch:     { name: 'Winter Wonderland, St Enoch Square', lat: 55.8573, lng: -4.2559, q: 'St Enoch Square, Glasgow' },
  necropolis:  { name: 'Necrópolis de Glasgow', lat: 55.8625, lng: -4.2318, q: 'Glasgow Necropolis' },
  catedralgla: { name: 'Catedral de Glasgow', lat: 55.8629, lng: -4.2342, q: 'Glasgow Cathedral' },
  mungo:       { name: 'Mural de St Mungo', lat: 55.8597, lng: -4.2390, q: 'St Mungo mural, High Street, Glasgow' },
  waverley:    { name: 'Edinburgh Waverley', lat: 55.9520, lng: -3.1895 },
  averon:      { name: 'Alojamiento en Gilmore Place', lat: 55.9405, lng: -3.2040, stay: 'edimburgo' },
  magic:       { name: 'Museum of Magic, Fortune-telling & Witchcraft', lat: 55.9506, lng: -3.1852, q: 'Museum of Magic Fortune-telling and Witchcraft, 81 High Street, Edinburgh' },
  xmas:        { name: 'Mercado de Navidad (East Princes St Gardens)', lat: 55.9518, lng: -3.1925, q: 'Edinburgh Christmas Market, East Princes Street Gardens' },
  fishmarket:  { name: '190 High Street (Old Fishmarket Close)', lat: 55.9496, lng: -3.1898, q: 'Old Fishmarket Close, 190 High Street, Edinburgh' },
  castillo:    { name: 'Castillo de Edimburgo', lat: 55.9486, lng: -3.1999, q: 'Edinburgh Castle' },
  witches:     { name: "Witches' Well", lat: 55.9490, lng: -3.1966, q: "Witches' Well, Castlehill, Edinburgh" },
  grassmarket: { name: 'Grassmarket y Armstrongs Vintage', lat: 55.9474, lng: -3.1955, q: 'Armstrongs Vintage, Grassmarket, Edinburgh' },
  nms:         { name: 'National Museum of Scotland', lat: 55.9469, lng: -3.1893, q: 'National Museum of Scotland' },
  lighthouse:  { name: 'Lighthouse Bookshop', lat: 55.9450, lng: -3.1853, q: 'Lighthouse Bookshop, West Nicolson Street, Edinburgh' },
  marykings:   { name: "Real Mary King's Close", lat: 55.9500, lng: -3.1906, q: "The Real Mary King's Close, Edinburgh" },
  busstation:  { name: 'Edinburgh Bus Station (puertas J y K)', lat: 55.9558, lng: -3.1910, q: 'Edinburgh Bus Station, St Andrew Square' },
  kelpies:     { name: 'The Kelpies', lat: 56.0192, lng: -3.7550, q: 'The Kelpies, Falkirk' },
  rannoch:     { name: 'Rannoch Moor', lat: 56.6300, lng: -4.7700, q: 'Rannoch Moor' },
  glencoe:     { name: 'Glencoe', lat: 56.6826, lng: -5.1023, q: 'Glencoe' },
  fortaugustus:{ name: 'Fort Augustus · crucero por el Lago Ness', lat: 57.1448, lng: -4.6806, q: 'Fort Augustus' },
  dean:        { name: 'Dean Village', lat: 55.9527, lng: -3.2186, q: 'Dean Village, Edinburgh' },
  stockbridge: { name: 'Stockbridge y Circus Lane', lat: 55.9576, lng: -3.2045, q: 'Circus Lane, Edinburgh' },
  charlotte:   { name: 'Charlotte Square y George Street', lat: 55.9521, lng: -3.2075, q: 'Charlotte Square, Edinburgh' },
  portrait:    { name: 'Scottish National Portrait Gallery', lat: 55.9553, lng: -3.1934, q: 'Scottish National Portrait Gallery' },
  calton:      { name: 'Calton Hill', lat: 55.9553, lng: -3.1826, q: 'Calton Hill, Edinburgh' },
  cameo:       { name: 'Cameo Picturehouse', lat: 55.9433, lng: -3.2036, q: 'Cameo Picturehouse, Home Street, Edinburgh' },
  haymarket:   { name: 'Parada de tranvía de Haymarket', lat: 55.9457, lng: -3.2185, q: 'Haymarket tram stop, Edinburgh' },
  edi:         { name: 'Aeropuerto de Edimburgo (EDI)', lat: 55.9500, lng: -3.3725 },
};

/* Datos fijos de cada trayecto (sin localizadores).
   depTz / arrTz = diferencia en horas con Escocia de la hora indicada (España = +1).
   highlights.at = minutos desde la salida. */
const TRIPS = {
  f1: {
    operator: 'easyjet', dep: { code: 'BCN', city: 'Barcelona', station: 'Aeropuerto' }, arr: { code: 'GLA', city: 'Glasgow', station: 'Aeropuerto' },
    mode: 'flight', from: 'Barcelona (BCN)', to: 'Glasgow (GLA)', service: 'easyJet EZY3102', depTz: 1, gate: '09:50',
    cancel: 'Sale a las 10:20 hora de España; la puerta cierra a las 09:50. Llega hacia las 12:25 hora de Escocia.',
    route: 'Cruza Francia y entra en Gran Bretaña por el sur de Inglaterra.',
  },
  b1: {
    operator: 'first', dep: { code: 'GLA', city: 'Aeropuerto', station: 'Glasgow' }, arr: { code: 'QST', city: 'Queen Street', station: 'Glasgow centro' },
    mode: 'local', from: 'Aeropuerto de Glasgow', to: 'Queen Street Station', service: 'Bus 500 Glasgow Airport Express',
    cancel: '£2, pago sin contacto. Sale cada 10 minutos; unos 25 minutos de trayecto.',
    route: 'Por la M8 hasta el centro.',
  },
  t1: {
    operator: 'scotrail', dep: { code: 'GLQ', city: 'Glasgow', station: 'Queen Street' }, arr: { code: 'EDB', city: 'Edinburgh', station: 'Waverley' },
    mode: 'train', from: 'Glasgow Queen Street', to: 'Edinburgh Waverley', service: 'ScotRail Y49483 · Anytime Day Single',
    cancel: 'Hay que sacar el billete antes en una máquina «Tickets on Departure» de Queen Street, con el código de recogida de 8 dígitos y la tarjeta con la que pagaste. El justificante no es el billete.',
    route: 'La línea directa entre las dos ciudades, por el centro de Escocia. Viajas a mediodía, con luz.',
    highlights: [
      { at: 3, text: 'Salida por el túnel de Queen Street' },
      { at: 22, text: 'Falkirk High' },
      { at: 30, text: 'Linlithgow: atento por si ves el palacio y el lago junto a la vía' },
      { at: 42, text: 'Haymarket y entrada en Edimburgo bajo el castillo' },
    ],
  },
  tr1: {
    operator: 'trams', dep: { code: 'HYM', city: 'Haymarket', station: 'Edimburgo' }, arr: { code: 'EDI', city: 'Aeropuerto', station: 'Edimburgo' },
    mode: 'local', from: 'Haymarket', to: 'Aeropuerto de Edimburgo', service: 'Edinburgh Trams · Airport Single',
    cancel: '£7,50 comprado online antes (£7,90 en el momento). Unos 30 minutos. Desde el alojamiento, unos 15 minutos andando hasta Haymarket.',
    route: 'Por el oeste de la ciudad hasta el aeropuerto.',
  },
  f2: {
    operator: 'ryanair', dep: { code: 'EDI', city: 'Edimburgo', station: 'Aeropuerto' }, arr: { code: 'BCN', city: 'Barcelona', station: 'Aeropuerto' },
    mode: 'flight', from: 'Edimburgo (EDI)', to: 'Barcelona (BCN)', service: 'Ryanair FR6266', arrTz: 1,
    cancel: 'Sale a las 13:10 hora de Escocia y llega a las 16:50 hora de España. Estar en el aeropuerto hacia las 11:00.',
    route: 'Baja por Inglaterra y Francia hasta Barcelona.',
  },
};

/* Reservas de actividades (lo público). Referencias y PDF llegan con el JSON privado. */
const RESERVAS = {
  fantasmas: {
    title: 'Free tour de fantasmas y misterios de la Royal Mile', who: 'Civitatis · Viajar por Escocia, en español',
    day: '2026-12-13', time: '19:00', meet: '18:45', place: 'fishmarket', dur: '2 h',
    where: '190 High Street, a la entrada de Old Fishmarket Close. El guía lleva un paraguas blanco con el logo de Viajar por Escocia.',
    price: 'Gratis + propina al final (recomiendan 10–15 €; el guía acepta tarjeta).',
  },
  castillo: {
    title: 'Castillo de Edimburgo', who: 'Historic Environment Scotland',
    day: '2026-12-14', time: '09:30', place: 'castillo', dur: 'Hasta las 11:30',
    where: 'Entrada entre las 9:30 y las 10:00. Sal hacia las 11:30 para llegar al tour de Harry Potter.',
    price: '£23,50, pagado. El pase está en Apple Wallet.',
  },
  hp: {
    title: 'Free tour de Harry Potter', who: 'Civitatis · Viajar por Escocia, en español',
    day: '2026-12-14', time: '12:00', meet: '11:45', place: 'fishmarket', dur: '1 h 30 min (a veces 2 h)',
    where: '190 High Street, entrada de Old Fishmarket Close, junto a la plaza del Parlamento; unos 10 minutos bajando desde el castillo. Paraguas blanco con la bandera de España y «Free Tour». Pasa por Victoria Street, Greyfriars y Elephant House, y acaba en George Heriot\'s School.',
    price: 'Gratis + propina (10–15 €, tarjeta o efectivo).',
  },
  rabbies: {
    title: "Rabbie's · Loch Ness, Glencoe & the Highlands", who: 'Con crucero de 50 minutos por el Lago Ness',
    day: '2026-12-15', time: '07:45', meet: '07:30', place: 'busstation', dur: 'Vuelta hacia las 20:00',
    where: 'Edinburgh Bus Station (St Andrew Square), puertas J y K. No esperan: preséntate a las 7:30. Sal de Gilmore Place hacia las 7:10.',
    price: '£77,50 pagado (£56 + £21,50 del crucero).',
  },
};

/* Itinerario editable. tipos: flight, train, bus, local, checkin, checkout, visit, tour, meal, note */
const SEED_EVENTS = [
  // Sáb 12 · Glasgow: Mackintosh y Navidad
  { id: 'e101', day: '2026-12-12', start: '10:20', end: '12:25', type: 'flight', title: 'Vuelo a Glasgow', trip: 'f1', place: 'gla', note: 'Hora de salida de España (puerta 09:50)' },
  { id: 'e102', day: '2026-12-12', start: '12:45', end: '13:10', type: 'local', title: 'Bus 500 a Queen Street', trip: 'b1', place: 'queenst' },
  { id: 'e103', day: '2026-12-12', start: '13:15', end: '', type: 'note', title: 'Sacar el billete de tren del domingo', place: 'queenst', note: 'Máquina «Tickets on Departure»: código de recogida + tarjeta' },
  { id: 'e104', day: '2026-12-12', start: '13:30', end: '', type: 'note', title: 'Dejar la maleta en el alojamiento', place: 'rabhas', note: 'Check-in desde las 14:00: pregunta si te la guardan' },
  { id: 'e105', day: '2026-12-12', start: '14:15', end: '16:00', type: 'visit', title: 'The Mackintosh House', place: 'mackintosh', note: 'Subway de Buchanan Street a Hillhead. £12 en la puerta, última entrada 16:15. Tu imprescindible' },
  { id: 'e106', day: '2026-12-12', start: '16:00', end: '16:15', type: 'visit', title: 'Claustros de la universidad', place: 'claustros', note: 'Góticos, rollo Hogwarts. Gratis' },
  { id: 'e107', day: '2026-12-12', start: '16:30', end: '17:30', type: 'meal', title: 'Merienda en The Mackintosh Tearooms', place: 'tearooms', note: 'Opcional: si estás cansado, te lo saltas' },
  { id: 'e108', day: '2026-12-12', start: '18:00', end: '21:00', type: 'visit', title: 'Winter Wonderland y Merchant City iluminada', place: 'stenoch', note: 'Abre hasta las 21:00. Cena street food. George Square está cerrada este año' },
  { id: 'e109', day: '2026-12-12', start: '21:00', end: '', type: 'checkin', title: 'Check-in en Glasgow', stay: 'glasgow', place: 'rabhas', note: 'Si no lo hiciste al dejar la maleta' },
  // Dom 13 · Glasgow gótico → Edimburgo
  { id: 'e201', day: '2026-12-13', start: '08:30', end: '09:00', type: 'meal', title: 'Desayuno en el alojamiento', place: 'rabhas' },
  { id: 'e202', day: '2026-12-13', start: '09:15', end: '10:45', type: 'visit', title: 'Necrópolis, catedral y mural de St Mungo', place: 'necropolis', extra: ['catedralgla', 'mungo'], note: 'Unos 15 min andando. Gratis' },
  { id: 'e203', day: '2026-12-13', start: '11:00', end: '', type: 'checkout', title: 'Check-out y a Queen Street', stay: 'glasgow', place: 'rabhas' },
  { id: 'e204', day: '2026-12-13', start: '12:00', end: '12:47', type: 'train', title: 'Tren a Edimburgo', trip: 't1', place: 'queenst' },
  { id: 'e205', day: '2026-12-13', start: '13:15', end: '', type: 'checkin', title: 'Check-in en Edimburgo', stay: 'edimburgo', place: 'averon', note: 'Bus de Lothian (£2,40) hacia Gilmore Place' },
  { id: 'e206', day: '2026-12-13', start: '14:30', end: '15:45', type: 'visit', title: 'Museum of Magic, Fortune-telling & Witchcraft', place: 'magic', note: '2 Chalmers Close, 81 High Street. Abre de 10:00 a 18:00. Precio sin confirmar' },
  { id: 'e207', day: '2026-12-13', start: '16:00', end: '18:15', type: 'visit', title: 'Mercado de Navidad al anochecer', place: 'xmas', note: 'East Princes Street Gardens, 10:00–22:00, entrada libre' },
  { id: 'e208', day: '2026-12-13', start: '19:00', end: '21:00', type: 'tour', title: 'Free tour de fantasmas', res: 'fantasmas', place: 'fishmarket', note: 'Estar a las 18:45. Paraguas blanco' },
  // Lun 14 · Old Town: castillo, Potter y diseño
  { id: 'e301', day: '2026-12-14', start: '09:30', end: '11:30', type: 'tour', title: 'Castillo de Edimburgo', res: 'castillo', place: 'castillo', extra: ['witches'], note: 'Entrada 9:30–10:00. Al salir, el Witches\' Well en la explanada' },
  { id: 'e302', day: '2026-12-14', start: '12:00', end: '13:30', type: 'tour', title: 'Free tour de Harry Potter', res: 'hp', place: 'fishmarket', note: 'Estar a las 11:45' },
  { id: 'e303', day: '2026-12-14', start: '14:00', end: '15:00', type: 'meal', title: 'Comida rápida en el Grassmarket y Armstrongs Vintage', place: 'grassmarket', note: 'Horario de Armstrongs sin confirmar' },
  { id: 'e304', day: '2026-12-14', start: '15:00', end: '16:30', type: 'visit', title: 'National Museum of Scotland', place: 'nms', note: 'Gratis. Grand Gallery y salas de diseño y artes decorativas' },
  { id: 'e305', day: '2026-12-14', start: '16:30', end: '17:00', type: 'visit', title: 'Lighthouse Bookshop', place: 'lighthouse', note: 'Librería radical con mucha sección queer' },
  { id: 'e306', day: '2026-12-14', start: '19:00', end: '', type: 'note', title: 'Noche libre', place: 'marykings', note: 'Si te apetece: Real Mary King\'s Close, desde £25, abierto hasta tarde' },
  // Mar 15 · Glencoe y Highlands
  { id: 'e401', day: '2026-12-15', start: '07:10', end: '', type: 'note', title: 'Salir de Gilmore Place', place: 'averon', note: 'Lleva comida para el bus, abrigo e impermeable' },
  { id: 'e402', day: '2026-12-15', start: '07:45', end: '20:00', type: 'tour', title: 'Excursión a Glencoe y Lago Ness', res: 'rabbies', place: 'busstation', extra: ['kelpies', 'rannoch', 'glencoe', 'fortaugustus'], note: 'Estar a las 7:30. Kelpies, Rannoch Moor, Glencoe y crucero en Fort Augustus' },
  { id: 'e403', day: '2026-12-15', start: '20:30', end: '', type: 'note', title: 'Noche libre y cena sencilla' },
  // Mié 16 · Dean Village, New Town y cine
  { id: 'e501', day: '2026-12-16', start: '10:00', end: '12:00', type: 'visit', title: 'Dean Village, Water of Leith, Stockbridge y Circus Lane', place: 'dean', extra: ['stockbridge'], note: 'Cuesta abajo' },
  { id: 'e502', day: '2026-12-16', start: '12:00', end: '13:00', type: 'visit', title: 'New Town georgiano', place: 'charlotte', extra: ['portrait'], note: 'Charlotte Square, George Street y St Andrew Square. Opcional: 15 min en el vestíbulo de la Portrait Gallery (gratis)' },
  { id: 'e503', day: '2026-12-16', start: '13:15', end: '14:30', type: 'meal', title: 'Comida en restaurante escocés', note: 'Haggis, cullen skink… Estimado £20–30' },
  { id: 'e504', day: '2026-12-16', start: '15:00', end: '16:00', type: 'visit', title: 'Calton Hill al anochecer', place: 'calton', note: 'Desde Princes Street, escaleras cortas' },
  { id: 'e505', day: '2026-12-16', start: '16:15', end: '17:30', type: 'visit', title: 'Despedida en el mercado navideño', place: 'xmas', note: 'Si te apetece' },
  { id: 'e506', day: '2026-12-16', start: '19:00', end: '21:30', type: 'visit', title: 'Cine en el Cameo', place: 'cameo', note: 'A 5 min del alojamiento. Hora según la sesión que reserves (~£10–12)' },
  // Jue 17 · Vuelta
  { id: 'e601', day: '2026-12-17', start: '08:30', end: '09:15', type: 'meal', title: 'Desayuno', place: 'averon' },
  { id: 'e602', day: '2026-12-17', start: '09:50', end: '', type: 'checkout', title: 'Check-out en Edimburgo', stay: 'edimburgo', place: 'averon', note: 'Límite 10:30' },
  { id: 'e603', day: '2026-12-17', start: '10:25', end: '11:00', type: 'local', title: 'Tranvía al aeropuerto', trip: 'tr1', place: 'haymarket' },
  { id: 'e604', day: '2026-12-17', start: '13:10', end: '16:50', type: 'flight', title: 'Vuelo a Barcelona', trip: 'f2', place: 'edi', note: 'Llega a las 16:50 hora de España' },
];

/* Lo que queda por hacer. due en UTC (= hora de Escocia en diciembre). */
const SEED_TASKS = [
  { id: 'k1', text: "Preguntar al alojamiento de Glasgow si te guardan la maleta el sábado (antes de las 14:00) y el domingo tras el check-out.", due: '2026-12-11T20:00:00Z', private: 'tel' },
  { id: 'k2', text: 'Cine en el Cameo (mié 16 por la noche): mirar la cartelera, que se publica desde el viernes 11, y reservar.', due: '2026-12-14T20:00:00Z', link: 'https://www.picturehouses.com/cinema/5', linkText: 'Cartelera' },
  { id: 'k3', text: 'Sacar el billete de tren del domingo en Queen Street (máquina «Tickets on Departure»: código de recogida de 8 dígitos + la tarjeta con la que pagaste).', due: '2026-12-12T13:15:00Z', link: 'https://www.scotrail.co.uk/tod', linkText: 'Cómo funciona' },
  { id: 'k4', text: 'Comprar el tranvía al aeropuerto online (Airport Single, £7,50; en el día cuesta £7,90).', due: '2026-12-16T22:00:00Z', link: 'https://tickets.edinburghtrams.com/tickets/adult-airport-single', linkText: 'Comprar' },
];

/* Cosas que conviene tener a mano. */
const TIPS = [
  'Luz: amanece hacia las 8:40 y anochece hacia las 15:40. Exteriores por la mañana; interiores e iluminación, por la tarde.',
  'Escocia va una hora por detrás de España. Todas las horas de la app son de Escocia, salvo donde pone «hora de España».',
  "Rabbie's no espera: a las 7:30 en Edinburgh Bus Station, puertas J y K.",
  'Free tours: propina al final, 10–15 € por tour; los guías aceptan tarjeta.',
  'Bus en Glasgow (500) £2 y en Edimburgo (Lothian) £2,40: se paga sin contacto.',
  'Sin reserva: Mackintosh House (£12 en la puerta), museo de brujería, mercados, National Museum y Greyfriars.',
];

/* Fichas de ciudad. Lo que ver y dónde comer sale del plan; historia y curiosidades son generales. */
const CITIES = {
  glasgow: {
    name: 'Glasgow', days: 'Sáb 12 y dom 13 por la mañana', stay: ['glasgow'],
    see: ['The Mackintosh House (Hunterian)', 'Claustros de la Universidad de Glasgow', 'The Mackintosh Tearooms', 'Winter Wonderland de St Enoch Square', 'Merchant City', 'Necrópolis de Glasgow', 'Catedral de Glasgow', 'Mural de St Mungo'],
    eat: ['Street food en Winter Wonderland (St Enoch Square)', 'Merienda en The Mackintosh Tearooms', 'Meal deals de supermercado'],
    history: [
      'San Mungo fundó aquí una iglesia en el siglo VI. La catedral actual es medieval y es de las pocas de Escocia que sobrevivieron casi intactas a la Reforma.',
      'En el siglo XVIII se hizo rica con el comercio del tabaco. Merchant City debe su nombre a aquellos comerciantes.',
      'Charles Rennie Mackintosh (1868–1928) creó aquí el «Glasgow Style». La Mackintosh House reconstruye el interior de su casa con sus muebles.',
    ],
    facts: [
      'El Subway, de 1896, es el tercer metro más antiguo del mundo y tiene una sola línea circular. Lo llaman «Clockwork Orange».',
      'La estatua del duque de Wellington, frente a la GoMA, lleva un cono de tráfico en la cabeza desde los años 80.',
      'La Necrópolis se abrió en 1833 sobre una colina junto a la catedral, inspirada en el Père-Lachaise de París.',
    ],
  },
  edimburgo: {
    name: 'Edimburgo', days: 'Dom 13 a jue 17', stay: ['edimburgo'],
    see: ['Castillo de Edimburgo', "Witches' Well", 'Royal Mile y Old Fishmarket Close', 'Museum of Magic, Fortune-telling & Witchcraft', 'Mercado de Navidad de East Princes Street Gardens', 'Victoria Street y Grassmarket', 'National Museum of Scotland', 'Lighthouse Bookshop', 'Dean Village', 'Circus Lane', 'Charlotte Square', 'Scottish National Portrait Gallery', 'Calton Hill', "Real Mary King's Close (opcional)", 'Cameo Picturehouse'],
    eat: ['Comida rápida en el Grassmarket', 'Puestos del mercado de Navidad', 'Restaurante con cocina escocesa: haggis, cullen skink', 'Meal deals de supermercado'],
    history: [
      'El castillo se levanta sobre Castle Rock, un volcán extinguido.',
      'Entre los siglos XVI y XVIII Escocia juzgó por brujería a miles de personas. El Witches\' Well recuerda a las que fueron ejecutadas en Castlehill.',
      'El New Town georgiano se construyó desde 1767 según el plan de James Craig. Old Town y New Town son Patrimonio de la Humanidad desde 1995.',
    ],
    facts: [
      'Desde el castillo se dispara el One O\'Clock Gun todos los días a la una, salvo los domingos.',
      'J. K. Rowling escribió parte de Harry Potter en cafés de la ciudad, como The Elephant House.',
      'La estación de Waverley toma el nombre de las novelas de Walter Scott, cuyo monumento está al lado.',
      'El Cameo abrió en 1914 y es uno de los cines en funcionamiento más antiguos de Escocia.',
    ],
  },
  highlands: {
    name: 'Highlands', days: 'Mar 15, excursión de día', stay: [],
    see: ['The Kelpies', 'Rannoch Moor', 'Glencoe', 'Fort Augustus y crucero por el Lago Ness'],
    eat: ['Lleva comida para el bus', 'Paradas con cafetería durante la ruta'],
    history: [
      'En 1692 tuvo lugar en Glencoe la masacre de los MacDonald a manos de soldados a los que habían dado hospitalidad.',
      'Fort Augustus nació como fuerte militar tras las rebeliones jacobitas del siglo XVIII.',
    ],
    facts: [
      'En Glencoe se rodaron escenas de Harry Potter y de Skyfall.',
      'El Lago Ness guarda más agua dulce que todos los lagos de Inglaterra y Gales juntos.',
      'Los Kelpies son dos cabezas de caballo de acero de 30 metros de alto, de Andy Scott.',
    ],
  },
};
