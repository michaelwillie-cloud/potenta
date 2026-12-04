/* Potenta · Inicio de sesión con usuario y contraseña.
 *
 * Sin servidor: los datos de comercial.enc.json están cifrados con una llave de datos aleatoria
 * (AES-256-GCM). Cada usuario guarda esa llave cifrada con su propia contraseña (PBKDF2-SHA256,
 * 600.000 iteraciones). Sin un usuario y contraseña válidos, los datos son ilegibles.
 * Los nombres de usuario y sus roles van dentro de la parte cifrada; afuera solo hay un
 * identificador (hash) por usuario.
 */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const ARCHIVO = 'comercial.enc.json';
  // El repositorio se deduce de la dirección de GitHub Pages (usuario.github.io/repositorio),
  // así sigue funcionando si el repositorio se transfiere a otra cuenta u organización.
  const REPO = (() => {
    const h = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
    if (!h) return { owner: 'michaelwillie-cloud', repo: 'potenta', branch: 'main' };
    const seg = location.pathname.split('/').filter(Boolean)[0];
    const raiz = !seg || /\.(html?)$/i.test(seg);
    return { owner: h[1], repo: raiz ? `${h[1]}.github.io` : seg, branch: 'main' };
  })();
  const SKEY = 'potenta-sesion';
  const TKEY = 'potenta-gh-token';
  const ITER = 600000;
  const COLS = {
    facturas: ['fecha', 'anio', 'mes', 'factura', 'cliente', 'cartera', 'tipo', 'asesor', 'region', 'empresa', 'valor'],
    cotizaciones: ['cotizacion', 'fecha', 'anio', 'mes', 'cliente', 'asesor', 'region', 'empresa', 'valor', 'resultado', 'cierre', 'dias'],
    metas: ['asesor', 'region', 'tipo', 'empresa', 'meta'],
    productos: ['anio', 'mes', 'factura', 'cartera', 'asesor', 'region', 'empresa', 'marca', 'cantidad', 'valor'],
    procesos: ['asesor', 'proceso', 'rol', 'region'],
  };

  // ---------- Utilidades de cifrado ----------
  const enc = new TextEncoder();
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
  const normUsuario = (u) => String(u || '').trim().toLowerCase();
  async function idUsuario(u) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`potenta|${normUsuario(u)}`)));
    return [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  async function llaveDeClave(clave, salt, iter, usos) {
    const base = await crypto.subtle.importKey('raw', enc.encode(clave), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, usos);
  }
  const llaveDatos = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function envolver(raw, clave) { // cifra la llave de datos con la contraseña de un usuario
    const salt = rnd(16), iv = rnd(12);
    const k = await llaveDeClave(clave, salt, ITER, ['encrypt']);
    return { salt: toB64(salt), iter: ITER, iv: toB64(iv), llave: toB64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, raw))) };
  }
  async function desenvolver(entrada, clave) {
    const k = await llaveDeClave(clave, fromB64(entrada.salt), entrada.iter, ['decrypt']);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(entrada.iv) }, k, fromB64(entrada.llave)));
  }
  const filas = ({ cols, rows }) => rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
  const columnar = (rows, cols) => ({ cols, rows: rows.map((r) => cols.map((c) => r[c] ?? null)) });

  // ---------- Estado de la sesión ----------
  let archivo = null;   // comercial.enc.json tal como está publicado
  let raw = null;       // llave de datos (solo en memoria)
  let datos = null;     // datos descifrados
  let cuentas = [];     // [{usuario, rol, creado}]
  let sesion = null;    // {usuario, rol}

  async function bajarArchivo() {
    const res = await fetch(`${ARCHIVO}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('No se encontró el archivo de datos.');
    const j = await res.json();
    if (j.v !== 2) throw new Error('El archivo de datos tiene un formato anterior. Pide al administrador que lo vuelva a publicar.');
    return j;
  }
  async function abrirDatos(j, llave) {
    const k = await llaveDatos(llave);
    const plano = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(j.iv) }, k, fromB64(j.data));
    const json = JSON.parse(await new Response(new Blob([plano]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
    return {
      datos: { generado: json.generado, ...Object.fromEntries(Object.keys(COLS).map((n) => [n, filas(json[n])])) },
      cuentas: json.cuentas || [],
    };
  }
  function guardarSesion(usuario, recordar) {
    const v = JSON.stringify({ usuario, llave: toB64(raw) });
    try {
      sessionStorage.setItem(SKEY, v);
      if (recordar) localStorage.setItem(SKEY, v); else localStorage.removeItem(SKEY);
    } catch {}
  }
  function aplicar(j, llave, abierto, usuario) {
    const c = abierto.cuentas.find((x) => normUsuario(x.usuario) === normUsuario(usuario));
    if (!c) throw new Error('Este usuario ya no tiene acceso.');
    archivo = j; raw = llave; datos = abierto.datos; cuentas = abierto.cuentas;
    sesion = { usuario: c.usuario, rol: c.rol };
  }

  async function iniciar(usuario, clave, recordar) {
    const j = await bajarArchivo();
    const entrada = j.usuarios[await idUsuario(usuario)];
    if (!entrada) throw new Error('Usuario o contraseña incorrectos.');
    let llave;
    try { llave = await desenvolver(entrada, clave); } catch { throw new Error('Usuario o contraseña incorrectos.'); }
    aplicar(j, llave, await abrirDatos(j, llave), usuario);
    guardarSesion(sesion.usuario, recordar);
  }
  async function restaurar() {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(SKEY) || localStorage.getItem(SKEY) || 'null'); } catch {}
    if (!s) return false;
    try {
      const j = await bajarArchivo();
      if (!j.usuarios[await idUsuario(s.usuario)]) throw new Error('sin acceso');
      const llave = fromB64(s.llave);
      aplicar(j, llave, await abrirDatos(j, llave), s.usuario);
      try { sessionStorage.setItem(SKEY, JSON.stringify(s)); } catch {}
      return true;
    } catch { salir(); return false; }
  }
  function salir() {
    archivo = raw = datos = sesion = null; cuentas = [];
    try { sessionStorage.removeItem(SKEY); localStorage.removeItem(SKEY); } catch {}
  }

  // ---------- Publicar en GitHub ----------
  async function gh(token, method, url, body) {
    const res = await fetch(`https://api.github.com${url}`, {
      method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(res.status === 401 ? 'El token no es válido o expiró.'
        : res.status === 403 || res.status === 404 ? 'El token no tiene permiso de escritura ("Contents: Read and write") sobre el repositorio.'
          : res.status === 409 ? 'Alguien publicó al mismo tiempo. Recarga la página e inténtalo de nuevo.' : j.message || `Error ${res.status}`);
    }
    return j;
  }
  /**
   * Publica una nueva versión del archivo. Cambios posibles:
   *  - datos: {facturas, cotizaciones, metas, productos, procesos}
   *  - altas: [{usuario, clave, rol}] (también sirve para cambiar contraseña o rol)
   *  - bajas: [usuario]
   */
  async function publicar({ datos: nuevos, altas = [], bajas = [] }, mensaje, token) {
    if (!raw || sesion?.rol !== 'admin') throw new Error('Solo un administrador puede publicar cambios.');
    if (!token) throw new Error('Pega el token de GitHub para publicar.');
    const d = nuevos || datos;
    let cs = cuentas.map((c) => ({ ...c }));
    const usuarios = { ...archivo.usuarios };
    for (const u of bajas) {
      cs = cs.filter((c) => normUsuario(c.usuario) !== normUsuario(u));
      delete usuarios[await idUsuario(u)];
    }
    for (const a of altas) {
      const nombre = String(a.usuario).trim();
      const previa = cs.find((c) => normUsuario(c.usuario) === normUsuario(nombre));
      if (a.clave) usuarios[await idUsuario(nombre)] = await envolver(raw, a.clave);
      if (previa) previa.rol = a.rol || previa.rol;
      else cs.push({ usuario: nombre, rol: a.rol || 'lector', creado: new Date().toISOString().slice(0, 10) });
    }
    if (!cs.some((c) => c.rol === 'admin')) throw new Error('Debe quedar al menos un administrador.');
    const payload = { generado: nuevos ? new Date().toISOString() : (datos.generado || new Date().toISOString()), cuentas: cs,
      ...Object.fromEntries(Object.entries(COLS).map(([n, cols]) => [n, columnar(d[n] || [], cols)])) };
    const gz = new Uint8Array(await new Response(new Blob([JSON.stringify(payload)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    const iv = rnd(12);
    const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await llaveDatos(raw), gz));
    const nuevo = { v: 2, cifrado: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', usuarios, iv: toB64(iv), data: toB64(cifrado) };
    const contenido = JSON.stringify(nuevo);

    const u = `/repos/${REPO.owner}/${REPO.repo}/contents/${ARCHIVO}`;
    const { sha } = await gh(token, 'GET', `${u}?ref=${REPO.branch}`);
    await gh(token, 'PUT', u, { message: mensaje, content: btoa(contenido), sha, branch: REPO.branch });
    try { localStorage.setItem(TKEY, token); } catch {}
    // Actualiza el estado local de inmediato
    archivo = nuevo; cuentas = cs;
    if (nuevos) datos = { generado: payload.generado, ...nuevos };
    const yo = cs.find((c) => normUsuario(c.usuario) === normUsuario(sesion.usuario));
    if (yo) sesion.rol = yo.rol;
    return contenido;
  }

  window.PotentaAuth = {
    iniciar, restaurar, salir, publicar,
    sesion: () => sesion,
    esAdmin: () => sesion?.rol === 'admin',
    datos: () => datos,
    cuentas: () => cuentas.map((c) => ({ ...c })),
    token: () => { try { return localStorage.getItem(TKEY) || ''; } catch { return ''; } },
    olvidarToken: () => { try { localStorage.removeItem(TKEY); } catch {} },
    repo: REPO,
  };

  // ---------- Pantalla de inicio de sesión ----------
  window.renderLogin = (root, alEntrar) => {
    root.innerHTML = `
      <div class="login-wrap">
      <div class="login-brand">
        <img src="assets/potenta-icono.svg" alt="" width="56" height="61">
        <div><div class="login-name">POTENTA</div><div class="login-sub">Panel de gestión</div></div>
      </div>
      <form class="card login" id="l-form" autocomplete="on">
        <h2>Iniciar sesión</h2>
        <p class="muted">Ingresa con tu usuario y contraseña para acceder al panel.</p>
        <label for="l-user">Usuario</label>
        <input id="l-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required>
        <label for="l-pass" style="margin-top:10px">Contraseña</label>
        <input id="l-pass" name="password" type="password" autocomplete="current-password" required>
        <label class="check"><input type="checkbox" id="l-rec"> Mantener la sesión en este dispositivo</label>
        <p class="form-error" id="l-err" hidden></p>
        <button class="primary" type="submit" id="l-btn" style="width:100%;margin-top:12px">Entrar</button>
        <p class="muted" style="font-size:.8rem;margin:12px 0 0">¿Olvidaste tu contraseña? Pídele al administrador que la restablezca.</p>
      </form>
      </div>`;
    $('#l-user', root).focus();
    $('#l-form', root).onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('#l-btn', root), err = $('#l-err', root);
      btn.disabled = true; btn.textContent = 'Verificando…'; err.hidden = true;
      try {
        await iniciar($('#l-user', root).value, $('#l-pass', root).value, $('#l-rec', root).checked);
        alEntrar();
      } catch (ex) {
        err.textContent = ex.message || 'No se pudo iniciar sesión.'; err.hidden = false;
        btn.disabled = false; btn.textContent = 'Entrar';
        $('#l-pass', root).select();
      }
    };
  };
})();
