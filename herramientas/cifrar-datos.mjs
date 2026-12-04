// Cifra los datos comerciales para la pestaña "Comercial".
// Uso: POTENTA_CLAVE='...' node herramientas/cifrar-datos.mjs <carpeta-con-json> comercial.enc.json
// La carpeta debe tener facturas.json, cotizaciones.json, metas.json, productos.json y procesos.json
// (formato { rows: [...] }). NUNCA subas esos JSON sin cifrar al repositorio.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { webcrypto as crypto } from 'node:crypto';

const [dir, out] = process.argv.slice(2);
const clave = process.env.POTENTA_CLAVE;
if (!dir || !out || !clave) { console.error('Uso: POTENTA_CLAVE=... node cifrar-datos.mjs <carpeta> <salida>'); process.exit(1); }

const leer = (n) => { const d = JSON.parse(readFileSync(`${dir}/${n}.json`, 'utf8')); return Array.isArray(d) ? d : d.rows; };
// Formato columnar para reducir tamaño: { cols: [...], rows: [[...], ...] }
const columnar = (rows, cols) => ({ cols, rows: rows.map((r) => cols.map((c) => r[c] ?? null)) });
const payload = {
  generado: new Date().toISOString(),
  facturas: columnar(leer('facturas'), ['fecha', 'anio', 'mes', 'factura', 'cliente', 'cartera', 'tipo', 'asesor', 'region', 'empresa', 'valor']),
  cotizaciones: columnar(leer('cotizaciones'), ['cotizacion', 'fecha', 'anio', 'mes', 'cliente', 'asesor', 'region', 'empresa', 'valor', 'resultado', 'cierre', 'dias']),
  metas: columnar(leer('metas'), ['asesor', 'region', 'tipo', 'empresa', 'meta']),
  productos: columnar(leer('productos'), ['anio', 'mes', 'factura', 'cartera', 'asesor', 'region', 'empresa', 'marca', 'cantidad', 'valor']),
  procesos: columnar(leer('procesos'), ['asesor', 'proceso', 'rol', 'region']),
};

const plano = gzipSync(Buffer.from(JSON.stringify(payload)), { level: 9 });
const iter = 600000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plano));
const b64 = (u) => Buffer.from(u).toString('base64');
writeFileSync(out, JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter, salt: b64(salt), iv: b64(iv), data: b64(cifrado) }));
console.log(`Listo: ${out} (${(cifrado.length / 1024).toFixed(0)} KB cifrados)`);
