// Crea comercial.enc.json (formato v2, con usuarios) desde JSON exportados de SAP.
// Uso:
//   POTENTA_USUARIO='admin' POTENTA_CLAVE='...' node herramientas/cifrar-datos.mjs <carpeta-con-json> comercial.enc.json
// La carpeta debe tener facturas.json, cotizaciones.json, metas.json, productos.json y procesos.json
// (formato { rows: [...] } o una lista). Se crea un único usuario administrador; el resto se agrega
// desde la app (Menú → Usuarios). NUNCA subas los JSON sin cifrar al repositorio.
//
// Formato: los datos van cifrados con una llave aleatoria (AES-256-GCM). Cada usuario guarda esa
// llave cifrada con su contraseña (PBKDF2-SHA256, 600.000 iteraciones). Debe coincidir con auth.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { webcrypto as crypto } from 'node:crypto';

const [dir, out] = process.argv.slice(2);
const usuario = process.env.POTENTA_USUARIO, clave = process.env.POTENTA_CLAVE;
if (!dir || !out || !usuario || !clave) {
  console.error("Uso: POTENTA_USUARIO=admin POTENTA_CLAVE=... node cifrar-datos.mjs <carpeta> <salida>");
  process.exit(1);
}
const ITER = 600000;
const COLS = {
  facturas: ['fecha', 'anio', 'mes', 'factura', 'cliente', 'cartera', 'tipo', 'asesor', 'region', 'empresa', 'valor'],
  cotizaciones: ['cotizacion', 'fecha', 'anio', 'mes', 'cliente', 'asesor', 'region', 'empresa', 'valor', 'resultado', 'cierre', 'dias'],
  metas: ['asesor', 'region', 'tipo', 'empresa', 'meta'],
  productos: ['anio', 'mes', 'factura', 'cartera', 'asesor', 'region', 'empresa', 'marca', 'cantidad', 'valor'],
  procesos: ['asesor', 'proceso', 'rol', 'region'],
};
const b64 = (u) => Buffer.from(u).toString('base64');
const leer = (n) => { const d = JSON.parse(readFileSync(`${dir}/${n}.json`, 'utf8')); return Array.isArray(d) ? d : d.rows; };
const columnar = (rows, cols) => ({ cols, rows: rows.map((r) => cols.map((c) => r[c] ?? null)) });

const payload = {
  generado: new Date().toISOString(),
  cuentas: [{ usuario: usuario.trim(), rol: 'admin', creado: new Date().toISOString().slice(0, 10) }],
  ...Object.fromEntries(Object.entries(COLS).map(([n, cols]) => [n, columnar(leer(n), cols)])),
};

const raw = crypto.getRandomValues(new Uint8Array(32)); // llave de datos
const kData = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
const iv = crypto.getRandomValues(new Uint8Array(12));
const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kData, gzipSync(Buffer.from(JSON.stringify(payload)), { level: 9 })));

async function envolver(clave) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), ivu = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  return { salt: b64(salt), iter: ITER, iv: b64(ivu), llave: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: ivu }, k, raw))) };
}
const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`potenta|${usuario.trim().toLowerCase()}`)));
const id = [...h.slice(0, 16)].map((x) => x.toString(16).padStart(2, '0')).join('');

writeFileSync(out, JSON.stringify({ v: 2, cifrado: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', usuarios: { [id]: await envolver(clave) }, iv: b64(iv), data: b64(data) }));
console.log(`Listo: ${out} (${(data.length / 1024).toFixed(0)} KB cifrados, administrador "${usuario.trim()}")`);
