#!/usr/bin/env node
/* Genera viaje-privado.json (datos personales + PDF, pases y QR en base64) para importarlo en el móvil.
   Uso: node tools/empaquetar-privado.js
   Lee privado/datos.json y los archivos que cita. El resultado NO se sube al repositorio (.gitignore). */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const src = path.join(root, 'privado', 'datos.json');
const out = path.join(root, 'viaje-privado.json');
const TYPES = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.pkpass': 'application/vnd.apple.pkpass' };

const data = JSON.parse(fs.readFileSync(src, 'utf8'));
data.tipo = 'viaje-edimburgo-privado';
const paths = new Set();
const grab = obj => Object.values(obj || {}).forEach(x => ['pdf', 'qr', 'pkpass'].forEach(k => x[k] && paths.add(x[k])));
grab(data.alojamientos); grab(data.billetes); grab(data.reservas);

data.files = {};
let missing = 0;
for (const p of paths) {
  const f = path.join(root, p);
  if (!fs.existsSync(f)) { console.warn('Falta el archivo:', p); missing++; continue; }
  data.files[p] = { type: TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream', b64: fs.readFileSync(f).toString('base64') };
}
data.generado = new Date().toISOString();
fs.writeFileSync(out, JSON.stringify(data));
const n = t => Object.values(data.files).filter(x => x.type === t).length;
const mb = (fs.statSync(out).size / 1048576).toFixed(1);
console.log(`viaje-privado.json: ${n('application/pdf')} PDF, ${n('application/vnd.apple.pkpass')} pase(s), ${n('image/png')} QR, ${mb} MB${missing ? `, faltan ${missing}` : ''}`);
