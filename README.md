# Edimburgo

PWA de asistente para el viaje a Glasgow y Edimburgo (12 a 17 de diciembre de 2026). HTML, CSS y JS sin backend, basada en la app de la Ruta Norte. Funciona sin conexión (salvo los mosaicos del mapa) y se instala en la pantalla de inicio.

- **Hoy**: siguiente evento con cuenta atrás y línea de tiempo del día.
- **Días**: planning por días, editable; avisa de márgenes y solapes. Exportar e importar JSON.
- **Mapa**: recorrido de cada día en orden, con botón «Ir» a Google Maps, y los trayectos.
- **Reservas**: billetes, reservas de actividades (vouchers, pase del castillo) y alojamientos.
- **Pendiente**: lo que queda por hacer, con plazos, y consejos.
- **Ciudad**: Glasgow, Edimburgo y Highlands.

Todas las horas son de Escocia (UTC en diciembre), salvo las marcadas como hora de España.

## Datos privados

El repositorio solo tiene información general. Localizadores, PDF, pase de Wallet, alojamientos y nombre van en `viaje-privado.json`, que se genera en local y se importa desde el móvil (Reservas → Importar datos privados). Se guarda solo en el dispositivo (IndexedDB).

```
node tools/empaquetar-privado.js   # lee privado/datos.json y sus archivos, crea viaje-privado.json
```

`privado/`, `viaje-privado.json`, `*.pdf` y `*.pkpass` están en `.gitignore`.

Mapa: [Leaflet](https://leafletjs.com) con mosaicos de © OpenStreetMap y © CARTO.
