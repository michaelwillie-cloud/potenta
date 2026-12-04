/* Potenta · Importar datos comerciales desde Excel de SAP y publicarlos (cifrados) en GitHub */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const money = (n) => usd.format(Number(n) || 0);
  const int = (n) => new Intl.NumberFormat('es-EC').format(Math.round(Number(n) || 0));
  const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  const REPO_DEF = { owner: 'michaelwillie-cloud', repo: 'potenta', branch: 'main', path: 'comercial.enc.json' };
  const TKEY = 'potenta-gh-token';

  // ---------- Reglas de limpieza (las mismas del dashboard original) ----------
  const COSTA = ['Cristina Tigrero', 'Ivette Osorio', 'Kleyner Flores', 'Ma. Danila Pinargote', 'Ricardo Carranza', 'Steven Tigrero', 'Andre Fonseca', 'Andrea Sanchez'];
  const SIERRA = ['Carla Quitio', 'Fabian Lopez', 'Juan Quillupangui', 'Patricio Cevallos', 'Jhander Lluglla', 'Karina Novillo', 'Ellior Ponguillo'];
  const ALIAS = { 'Maria Pinargote': 'Ma. Danila Pinargote', 'Juan Carlos Quillupangui': 'Juan Quillupangui', 'Patricio Marcelo Cevallos Ortiz': 'Patricio Cevallos', 'Steven Tigrero Bacilio': 'Steven Tigrero' };
  const GLOBAL = ['C1', 'C2', 'C3'], FORANEA = ['C5', 'C7', 'C8'];
  function asesor(v) {
    if (v == null || String(v).trim() === '' || /ning[uú]n empleado/i.test(v)) return '(Sin propietario)';
    const x = String(v).trim();
    if (/^sucursal/i.test(x)) return 'Sucursales';
    const n = x.replace(/^AS\d+\s*-\s*/i, '').trim();
    return ALIAS[n] || n;
  }
  function cartera(v) {
    if (v == null || String(v).trim() === '') return 'Sin cartera';
    const x = String(v).trim();
    return /^-?\s*ning/i.test(x) ? 'Sin vendedor' : x;
  }
  const tipoCartera = (c) => (GLOBAL.includes(c) ? 'Global' : FORANEA.includes(c) ? 'Foránea' : 'Otras');
  function empresa(v) {
    const x = norm(v);
    if (!x) return null;
    if (x.includes('sensortec') || x === 'st') return 'ST';
    if (x.includes('instruproceso') || x === 'ip') return 'IP';
    return String(v).trim();
  }
  function fecha(v) {
    if (v == null || v === '') return null;
    let d;
    if (v instanceof Date) d = v;
    else if (typeof v === 'number') d = new Date(Math.round((v - 25569) * 86400000)); // serial de Excel
    else {
      const s = String(v).trim();
      let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/); // dd/mm/aaaa
      if (m) { const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); return iso(y, Number(m[2]), Number(m[1])); }
      m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
      d = new Date(s);
    }
    if (isNaN(d)) return null;
    // SheetJS entrega fechas a medianoche local; usar la fecha local evita correrse un día
    return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  const iso = (y, m, d) => (y > 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null);
  function numero(v) {
    if (typeof v === 'number') return v;
    if (v == null) return NaN;
    let s = String(v).replace(/[^\d,.-]/g, '');
    if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (s.includes(',')) s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
    return parseFloat(s);
  }
  const r2 = (n) => Math.round(n * 100) / 100;
  // N.º de documento: número si es solo dígitos; si trae letras o guiones se conserva como texto
  const docId = (v) => {
    if (typeof v === 'number') return v;
    const s = String(v ?? '').trim();
    return /^\d+(\.0+)?$/.test(s) ? Number(s) : s;
  };

  // ---------- Definición de cada conjunto ----------
  // campos: [clave, etiqueta, sinónimos de encabezado, posición por defecto (índice de columna en el archivo original de SAP), obligatorio]
  const DEFS = {
    facturas: {
      titulo: 'Facturas', origen: 'DATOS_SAP.xlsx · hoja Hoja11', hoja: ['hoja11', 'factura'],
      campos: [
        ['fecha', 'Fecha', ['fecha', 'fecha contabilizacion', 'fecha documento', 'docdate', 'fecha factura'], null, true],
        ['factura', 'N.º de factura', ['n documento', 'no documento', 'numero documento', 'numero de documento', 'docnum', 'factura', 'numero', 'n factura', 'no factura', 'num factura'], 1, true],
        ['cliente', 'Cliente', ['cliente', 'nombre cliente', 'nombre de cliente', 'cardname', 'razon social'], null, true],
        ['propietario', 'Propietario / asesor', ['propietario crm', 'propietario', 'asesor', 'vendedor', 'empleado de ventas', 'empleado ventas'], null, true],
        ['cartera', 'Cartera', ['cartera planta', 'cartera'], null, false],
        ['empresa', 'Empresa', ['empresa', 'compania', 'sociedad', 'base de datos'], null, true],
        ['valor', 'Valor facturado', ['valor', 'total', 'total documento', 'doctotal', 'importe', 'subtotal', 'valor factura'], 7, true],
      ],
    },
    productos: {
      titulo: 'Productos por marca', origen: 'DATOS_SAP.xlsx · hoja Hoja2', hoja: ['hoja2', 'producto', 'linea', 'articulo'],
      campos: [
        ['fecha', 'Fecha', ['fecha', 'fecha contabilizacion', 'docdate', 'fecha factura'], null, true],
        ['factura', 'N.º de factura', ['n documento', 'no documento', 'numero documento', 'docnum', 'factura', 'numero', 'n factura', 'no factura'], null, true],
        ['empresa', 'Empresa', ['empresa', 'compania', 'sociedad', 'base de datos'], null, true],
        ['marca', 'Marca', ['marca', 'grupo de articulos', 'grupo articulos', 'itmsgrpnam', 'grupo', 'fabricante'], null, true],
        ['cantidad', 'Cantidad', ['cantidad', 'quantity', 'unidades', 'cant'], null, true],
        ['valor', 'Valor sin IVA', ['total linea', 'linetotal', 'valor linea', 'valor sin iva', 'subtotal', 'valor', 'total'], null, true],
      ],
    },
    cotizaciones: {
      titulo: 'Cotizaciones', origen: 'Indicadores.xlsx · hoja Hoja2', hoja: ['cotiza', 'hoja2'],
      campos: [
        ['cotizacion', 'N.º de cotización', ['cotizacion', 'n cotizacion', 'no cotizacion', 'numero cotizacion', 'docnum', 'numero', 'n documento'], 0, true],
        ['fecha', 'Fecha', ['fecha', 'fecha cotizacion', 'docdate', 'fecha documento'], 1, true],
        ['cliente', 'Cliente', ['cliente', 'nombre cliente', 'cardname', 'razon social'], 4, true],
        ['propietario', 'Propietario / asesor', ['propietario', 'propietario crm', 'asesor', 'vendedor', 'empleado de ventas'], 5, true],
        ['valor', 'Valor', ['valor', 'total', 'doctotal', 'total documento', 'importe', 'subtotal'], 6, true],
        ['resultado', 'Resultado', ['resultado', 'estado', 'estatus'], 8, true],
        ['cierre', 'Fecha de cierre', ['fecha cierre', 'cierre', 'fecha de cierre', 'fecha pedido', 'fecha factura'], 9, false],
        ['dias', 'Días de cierre', ['dias', 'dias cierre', 'dias de cierre', 'dias para cierre'], 10, false],
        ['empresa', 'Empresa', ['empresa', 'compania', 'sociedad', 'base de datos'], 11, true],
      ],
    },
  };

  // ---------- Estado ----------
  const st = {
    clave: '', actual: null, // datos descifrados vigentes
    libros: [],              // { nombre, wb }
    sel: {},                 // por conjunto: { hoja: 'archivo::hoja', map: {campo: idx} }
    metas: [], procesos: [],
    resultado: null,         // datos nuevos procesados
    msg: '',
  };

  // ---------- Utilidades de hojas ----------
  function cargarXLSX() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = 'vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar el lector de Excel.'));
      document.head.appendChild(s);
    });
  }
  const cache = new Map();
  function filasDe(id) {
    if (!id) return null;
    if (!cache.has(id)) cache.set(id, leerHoja(id));
    return cache.get(id);
  }
  function leerHoja(id) {
    const [ln, hn] = id.split('::');
    const lib = st.libros.find((l) => l.nombre === ln);
    const ws = lib?.wb.Sheets[hn];
    if (!ws) return null;
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
    // La fila de encabezados es la primera con al menos 3 celdas de texto
    let h = aoa.findIndex((r) => r.filter((c) => typeof c === 'string' && c.trim()).length >= 3);
    if (h < 0) h = 0;
    return { encabezados: (aoa[h] || []).map((c, i) => (c == null || c === '' ? `Columna ${i + 1}` : String(c).trim())), filas: aoa.slice(h + 1) };
  }
  const hojas = () => st.libros.flatMap((l) => l.wb.SheetNames.map((h) => ({ id: `${l.nombre}::${h}`, label: `${l.nombre} › ${h}` })));

  function adivinarHoja(clave) {
    const def = DEFS[clave], todas = hojas();
    const puntaje = (h) => {
      const t = filasDe(h.id); if (!t || t.filas.length === 0) return -1;
      const enc = t.encabezados.map(norm);
      let p = def.campos.filter(([, , sin]) => sin.some((s) => enc.includes(s))).length * 10;
      const nh = norm(h.label);
      def.hoja.forEach((k, i) => { if (nh.includes(k)) p += 5 - i; });
      if (clave === 'cotizaciones' && /indicador/.test(nh)) p += 8;
      if (clave !== 'cotizaciones' && /datos sap/.test(nh)) p += 4;
      if (clave === 'productos' && enc.some((e) => /marca|grupo/.test(e))) p += 15;
      if (clave === 'cotizaciones' && enc.some((e) => /resultado|cotiza/.test(e))) p += 15;
      if (clave === 'facturas' && enc.some((e) => /propietario crm|cartera planta/.test(e))) p += 15;
      return p;
    };
    const ranking = todas.map((h) => ({ h, p: puntaje(h) })).filter((x) => x.p > 8).sort((a, b) => b.p - a.p);
    return ranking[0]?.h.id || '';
  }
  function adivinarMapa(clave, hojaId) {
    const t = filasDe(hojaId); const map = {};
    if (!t) return map;
    const enc = t.encabezados.map(norm), usadas = new Set();
    for (const [campo, , sin, pos] of DEFS[clave].campos) {
      let i = -1;
      for (const s of sin) { i = enc.findIndex((e, k) => !usadas.has(k) && e === s); if (i >= 0) break; }
      if (i < 0) for (const s of sin) { i = enc.findIndex((e, k) => !usadas.has(k) && s.length > 3 && e.includes(s)); if (i >= 0) break; }
      if (i < 0 && pos != null && pos < enc.length && !usadas.has(pos)) i = pos;
      if (i >= 0) { map[campo] = i; usadas.add(i); }
    }
    return map;
  }

  // ---------- Procesamiento ----------
  function procesar() {
    const avisos = [], errores = [];
    const regMap = new Map();
    [...(st.actual?.facturas || []), ...(st.actual?.metas || [])].forEach((r) => { if (r.region && r.region !== 'Sin asignar') regMap.set(r.asesor, r.region); });
    COSTA.forEach((a) => regMap.set(a, 'Costa')); SIERRA.forEach((a) => regMap.set(a, 'Sierra'));
    st.metas.forEach((m) => { if (m.region && m.region !== 'Sin asignar') regMap.set(m.asesor, m.region); });
    const region = (a) => regMap.get(a) || 'Sin asignar';

    const leer = (clave) => {
      const s = st.sel[clave]; if (!s?.hoja) return null;
      const t = filasDe(s.hoja); if (!t) return null;
      const faltan = DEFS[clave].campos.filter(([c, , , , ob]) => ob && s.map[c] == null).map(([, l]) => l);
      if (faltan.length) { errores.push(`${DEFS[clave].titulo}: falta elegir la columna de ${faltan.join(', ')}.`); return null; }
      return t.filas.map((r) => Object.fromEntries(Object.entries(s.map).map(([c, i]) => [c, r[i]])));
    };

    // Facturas
    let facturas = null;
    const fr = leer('facturas');
    if (fr) {
      let malas = 0; const empOtras = new Set();
      facturas = [];
      for (const r of fr) {
        const f = fecha(r.fecha), v = numero(r.valor), e = empresa(r.empresa);
        if (!f || !Number.isFinite(v)) { if (r.fecha != null || r.valor != null) malas++; continue; }
        if (e !== 'ST' && e !== 'IP') empOtras.add(e);
        const a = asesor(r.propietario), c = cartera(r.cartera);
        facturas.push({ fecha: f, anio: Number(f.slice(0, 4)), mes: Number(f.slice(5, 7)), factura: docId(r.factura),
          cliente: String(r.cliente ?? '').trim(), cartera: c, tipo: tipoCartera(c), asesor: a, region: region(a), empresa: e, valor: r2(v) });
      }
      if (malas) avisos.push(`Facturas: se omitieron ${malas} filas sin fecha o valor válidos (totales o filas vacías).`);
      if (empOtras.size) avisos.push(`Facturas: empresas no reconocidas como ST o IP: ${[...empOtras].join(', ')}.`);
      if (!facturas.length) { errores.push('Facturas: no se encontró ninguna fila válida.'); facturas = null; }
    }

    // Productos (toman asesor, región y cartera de su factura)
    let productos = null;
    const pr = leer('productos');
    if (pr) {
      const base = facturas || st.actual?.facturas || [];
      const idx = new Map(base.map((f) => [`${f.empresa}|${f.factura}`, f]));
      let sinFactura = 0, malas = 0;
      productos = [];
      for (const r of pr) {
        const f = fecha(r.fecha), v = numero(r.valor), q = numero(r.cantidad), e = empresa(r.empresa);
        if (!f || !Number.isFinite(v)) { if (r.fecha != null || r.valor != null) malas++; continue; }
        const num = docId(r.factura);
        const fa = idx.get(`${e}|${num}`);
        if (!fa) sinFactura++;
        productos.push({ anio: Number(f.slice(0, 4)), mes: Number(f.slice(5, 7)), factura: num, cartera: fa?.cartera ?? 'Sin cartera',
          asesor: fa?.asesor ?? '(Sin propietario)', region: fa?.region ?? 'Sin asignar', empresa: e, marca: String(r.marca ?? '').trim() || 'Sin marca',
          cantidad: Number.isFinite(q) ? q : 0, valor: r2(v) });
      }
      if (malas) avisos.push(`Productos: se omitieron ${malas} filas sin fecha o valor válidos.`);
      if (sinFactura) avisos.push(`Productos: ${int(sinFactura)} líneas no coinciden con ninguna factura (quedan "Sin propietario").`);
      if (!productos.length) { errores.push('Productos: no se encontró ninguna fila válida.'); productos = null; }
    }

    // Cotizaciones
    let cotizaciones = null;
    const cr = leer('cotizaciones');
    if (cr) {
      let malas = 0; const resultados = new Set();
      cotizaciones = [];
      for (const r of cr) {
        const f = fecha(r.fecha); if (!f || r.cotizacion == null) { if (r.fecha != null) malas++; continue; }
        const a = asesor(r.propietario), res = String(r.resultado ?? '').trim();
        resultados.add(res);
        const d = numero(r.dias);
        cotizaciones.push({ cotizacion: docId(r.cotizacion), fecha: f, anio: Number(f.slice(0, 4)), mes: Number(f.slice(5, 7)),
          cliente: String(r.cliente ?? '').trim(), asesor: a, region: region(a), empresa: empresa(r.empresa), valor: r2(numero(r.valor) || 0),
          resultado: res, cierre: fecha(r.cierre), dias: Number.isFinite(d) ? d : null });
      }
      const esperados = ['Ganada', 'Abierta', 'Cerrada sin venta'];
      const raros = [...resultados].filter((x) => !esperados.includes(x));
      if (raros.length) avisos.push(`Cotizaciones: resultados distintos a Ganada / Abierta / Cerrada sin venta: ${raros.slice(0, 6).join(', ')}. No contarán como ganadas.`);
      if (malas) avisos.push(`Cotizaciones: se omitieron ${malas} filas sin fecha válida.`);
      if (!cotizaciones.length) { errores.push('Cotizaciones: no se encontró ninguna fila válida.'); cotizaciones = null; }
    }

    // Metas
    const metas = st.metas.filter((m) => m.asesor && Number(m.meta) > 0).map((m) => ({ asesor: m.asesor.trim(), region: m.region || region(m.asesor.trim()), tipo: m.tipo, empresa: m.empresa, meta: Number(m.meta) }));

    const actual = st.actual || { facturas: [], productos: [], cotizaciones: [], metas: [], procesos: [] };
    st.resultado = errores.length ? null : {
      facturas: facturas || actual.facturas, productos: productos || actual.productos, cotizaciones: cotizaciones || actual.cotizaciones,
      metas, procesos: st.procesos, nuevos: { facturas: !!facturas, productos: !!productos, cotizaciones: !!cotizaciones },
    };
    return { avisos, errores };
  }

  // ---------- GitHub ----------
  async function gh(token, method, url, body) {
    const res = await fetch(`https://api.github.com${url}`, {
      method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      const m = res.status === 401 ? 'El token no es válido o expiró.' : res.status === 403 || res.status === 404 ? 'El token no tiene permiso de escritura ("Contents: Read and write") sobre el repositorio.' : j.message || `Error ${res.status}`;
      throw new Error(m);
    }
    return j;
  }
  async function publicar(token, contenido, resumen) {
    const { owner, repo, branch, path } = REPO_DEF;
    const u = `/repos/${owner}/${repo}/contents/${path}`;
    const { sha } = await gh(token, 'GET', `${u}?ref=${branch}`);
    const b64 = btoa(contenido); // el contenido es JSON ASCII
    return gh(token, 'PUT', u, { message: `Actualiza datos comerciales desde Excel (${resumen})`, content: b64, sha, branch });
  }

  // ---------- Vista ----------
  function render(root) {
    if (!st.actual) return renderClave(root);
    const todas = hojas();
    const seccion = (clave) => {
      const def = DEFS[clave], s = st.sel[clave] || {};
      const t = filasDe(s.hoja);
      const opts = t ? t.encabezados.map((h, i) => [i, h]) : [];
      const n = t ? t.filas.length : 0;
      const vigente = st.actual[clave]?.length || 0;
      return `<section class="card imp-sec" data-set="${clave}">
        <div class="card-head"><h2>${def.titulo}</h2><span class="muted" style="font-size:.85rem">Origen habitual: ${esc(def.origen)}</span></div>
        <div class="form-grid">
          <div class="full"><label>Hoja de Excel</label>
            <select data-hoja="${clave}"><option value="">— No actualizar (mantener ${int(vigente)} filas actuales) —</option>${todas.map((h) => `<option value="${esc(h.id)}" ${s.hoja === h.id ? 'selected' : ''}>${esc(h.label)}</option>`).join('')}</select></div>
          ${t ? def.campos.map(([c, l, , , ob]) => `<div><label>${esc(l)}${ob ? '' : ' <span class="muted">(opcional)</span>'}</label>
            <select data-campo="${clave}:${c}"><option value="">— Sin columna —</option>${opts.map(([i, h]) => `<option value="${i}" ${s.map?.[c] === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></div>`).join('') : ''}
        </div>
        ${t ? `<p class="muted" style="margin:10px 0 0;font-size:.85rem">${int(n)} filas en la hoja.</p>` : ''}
      </section>`;
    };
    const filasMeta = st.metas.map((m, i) => `<tr data-i="${i}">
      <td><input data-m="asesor" value="${esc(m.asesor)}" list="imp-asesores"></td>
      <td><select data-m="region">${['Costa', 'Sierra', 'Sin asignar'].map((r) => `<option ${m.region === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
      <td><select data-m="empresa">${['ST', 'IP'].map((r) => `<option ${m.empresa === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
      <td><select data-m="tipo">${['Global', 'Foránea'].map((r) => `<option ${m.tipo === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
      <td><input data-m="meta" type="number" min="0" step="0.01" value="${esc(m.meta)}" style="text-align:right"></td>
      <td><button class="icon" data-delmeta="${i}" title="Quitar">✕</button></td></tr>`).join('');
    const totalMeta = st.metas.reduce((s, m) => s + (Number(m.meta) || 0), 0);
    let token = ''; try { token = localStorage.getItem(TKEY) || ''; } catch {}

    root.innerHTML = `
      <div class="page-head"><h1>Actualizar datos comerciales</h1><a href="#comercial" class="muted">← Volver al dashboard</a></div>
      <div class="card" style="margin-bottom:16px">
        <h2>1. Archivos de Excel</h2>
        <p class="muted" style="margin-top:0">Sube los reportes de SAP: <b>DATOS_SAP.xlsx</b> (facturas y productos) e <b>Indicadores.xlsx</b> (cotizaciones). Puedes elegir varios a la vez. Los archivos se leen solo en este navegador.</p>
        <label class="drop" id="imp-drop"><input type="file" id="imp-files" accept=".xlsx,.xlsm,.xls,.csv" multiple hidden>
          <b>Elegir archivos de Excel</b> <span class="muted">o arrástralos aquí</span></label>
        ${st.libros.length ? `<p style="margin:10px 0 0">Cargados: ${st.libros.map((l) => `<span class="badge info">${esc(l.nombre)}</span>`).join(' ')} <button class="small ghost" id="imp-limpiar">Quitar</button></p>` : ''}
      </div>
      ${st.libros.length ? `<h2 style="margin:20px 0 8px">2. Revisa qué hoja y columnas usar</h2>
        <p class="muted" style="margin-top:0">Las detecté automáticamente; corrígelas si alguna no coincide. Lo que dejes en "No actualizar" conserva los datos actuales.</p>
        ${['facturas', 'productos', 'cotizaciones'].map(seccion).join('')}` : ''}
      <section class="card imp-sec">
        <div class="card-head"><h2>${st.libros.length ? '3' : '2'}. Metas mensuales por asesor</h2><span class="muted" style="font-size:.85rem">Total mensual: <b>${money(totalMeta)}</b></span></div>
        <p class="muted" style="margin-top:0">Edita aquí las metas (por mes). Se guardan junto con los datos.</p>
        <datalist id="imp-asesores">${[...new Set((st.actual.facturas || []).map((f) => f.asesor))].sort().map((a) => `<option value="${esc(a)}">`).join('')}</datalist>
        <div class="table-wrap flat"><table class="metas-tbl"><thead><tr><th class="nosort">Asesor</th><th class="nosort">Región</th><th class="nosort">Empresa</th><th class="nosort">Tipo</th><th class="nosort num">Meta mensual</th><th class="nosort"></th></tr></thead>
          <tbody>${filasMeta}</tbody></table></div>
        <button class="small" id="imp-addmeta" style="margin-top:8px">+ Agregar meta</button>
      </section>
      <section class="card imp-sec">
        <h2>${st.libros.length ? '4' : '3'}. Revisar y publicar</h2>
        <div id="imp-prev"></div>
        <div class="form-grid" style="margin-top:12px">
          <div class="full"><label for="imp-token">Token de GitHub <span class="muted">(se guarda solo en este navegador)</span></label>
            <input type="password" id="imp-token" value="${esc(token)}" placeholder="github_pat_…" autocomplete="off"></div>
        </div>
        <details style="margin-top:8px"><summary class="muted" style="cursor:pointer">¿Cómo obtengo el token?</summary>
          <ol class="muted" style="font-size:.9rem;line-height:1.6">
            <li>Entra a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com → Settings → Fine-grained tokens → Generate new token</a>.</li>
            <li>Nombre: "Potenta datos". Vencimiento: el que prefieras (p. ej. 1 año).</li>
            <li>Repository access: <b>Only select repositories</b> → <b>${REPO_DEF.owner}/${REPO_DEF.repo}</b>.</li>
            <li>Permissions → Repository permissions → <b>Contents: Read and write</b>.</li>
            <li>Genera el token, cópialo y pégalo arriba. Úsalo solo en tu equipo.</li>
          </ol></details>
        <div class="toolbar" style="margin-top:14px">
          <button class="primary" id="imp-publicar">Publicar en GitHub</button>
          <button id="imp-descargar">Solo descargar archivo cifrado</button>
          ${token ? '<button class="ghost small" id="imp-olvidar">Olvidar token</button>' : ''}
        </div>
        <p id="imp-msg" class="${st.msg.startsWith('✔') ? 'ok-msg' : 'form-error'}" ${st.msg ? '' : 'hidden'}>${esc(st.msg)}</p>
      </section>`;

    actualizarPrevia(root);
    bind(root);
  }

  function actualizarPrevia(root) {
    const box = $('#imp-prev', root); if (!box) return;
    const { avisos, errores } = procesar();
    const r = st.resultado;
    const fila = (t, arr, nuevo, total) => {
      const fs = arr.map((x) => x.fecha || (x.anio && `${x.anio}-${String(x.mes).padStart(2, '0')}`)).filter(Boolean).sort();
      return `<tr><td><b>${t}</b></td><td>${nuevo ? '<span class="badge ok">Nuevo</span>' : '<span class="badge">Se mantiene</span>'}</td><td class="num">${int(arr.length)}</td><td class="num">${total != null ? money(total) : '—'}</td><td>${fs.length ? `${esc(fs[0])} a ${esc(fs[fs.length - 1])}` : '—'}</td></tr>`;
    };
    box.innerHTML = `
      ${errores.map((e) => `<p class="form-error" style="margin:0 0 6px">✕ ${esc(e)}</p>`).join('')}
      ${r ? `<div class="table-wrap flat"><table><thead><tr><th class="nosort">Datos</th><th class="nosort">Estado</th><th class="nosort num">Filas</th><th class="nosort num">Total</th><th class="nosort">Periodo</th></tr></thead><tbody>
        ${fila('Facturas', r.facturas, r.nuevos.facturas, r.facturas.reduce((s, x) => s + x.valor, 0))}
        ${fila('Productos', r.productos, r.nuevos.productos, r.productos.reduce((s, x) => s + x.valor, 0))}
        ${fila('Cotizaciones', r.cotizaciones, r.nuevos.cotizaciones, r.cotizaciones.reduce((s, x) => s + x.valor, 0))}
        <tr><td><b>Metas</b></td><td><span class="badge info">Editadas aquí</span></td><td class="num">${int(r.metas.length)}</td><td class="num">${money(r.metas.reduce((s, x) => s + x.meta, 0))}/mes</td><td>—</td></tr>
      </tbody></table></div>` : ''}
      ${avisos.map((a) => `<p class="muted" style="margin:6px 0 0;font-size:.9rem">⚠ ${esc(a)}</p>`).join('')}`;
    const btn = $('#imp-publicar', root), dl = $('#imp-descargar', root);
    if (btn) btn.disabled = !r; if (dl) dl.disabled = !r;
  }

  function bind(root) {
    const rerender = () => { const y = scrollY; render(root); scrollTo(0, y); };
    const files = $('#imp-files', root), drop = $('#imp-drop', root);
    const leerArchivos = async (lista) => {
      if (!lista.length) return;
      drop.querySelector('b').textContent = 'Leyendo…';
      try {
        await cargarXLSX();
        for (const file of lista) {
          const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
          st.libros = st.libros.filter((l) => l.nombre !== file.name).concat({ nombre: file.name, wb });
        }
        cache.clear();
        for (const clave of Object.keys(DEFS)) {
          const h = adivinarHoja(clave);
          if (h && !st.sel[clave]?.hoja) st.sel[clave] = { hoja: h, map: adivinarMapa(clave, h) };
        }
        // Evita usar la misma hoja para dos conjuntos: gana el de mayor coincidencia
        const usadas = {};
        for (const clave of ['facturas', 'cotizaciones', 'productos']) {
          const h = st.sel[clave]?.hoja; if (!h) continue;
          if (usadas[h]) st.sel[clave] = { hoja: '', map: {} }; else usadas[h] = clave;
        }
        st.msg = '';
      } catch (e) { st.msg = `No se pudo leer el archivo: ${e.message}`; }
      rerender();
    };
    files.onchange = () => leerArchivos([...files.files]);
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('on'); };
    drop.ondragleave = () => drop.classList.remove('on');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('on'); leerArchivos([...e.dataTransfer.files]); };
    const limpiar = $('#imp-limpiar', root);
    if (limpiar) limpiar.onclick = () => { st.libros = []; st.sel = {}; cache.clear(); rerender(); };

    $$('[data-hoja]', root).forEach((s) => s.onchange = () => {
      const clave = s.dataset.hoja;
      st.sel[clave] = { hoja: s.value, map: s.value ? adivinarMapa(clave, s.value) : {} };
      rerender();
    });
    $$('[data-campo]', root).forEach((s) => s.onchange = () => {
      const [clave, campo] = s.dataset.campo.split(':');
      if (s.value === '') delete st.sel[clave].map[campo]; else st.sel[clave].map[campo] = Number(s.value);
      actualizarPrevia(root);
    });
    $$('.metas-tbl tbody tr', root).forEach((tr) => {
      const m = st.metas[Number(tr.dataset.i)];
      $$('[data-m]', tr).forEach((el) => el.oninput = el.onchange = () => { m[el.dataset.m] = el.dataset.m === 'meta' ? Number(el.value) : el.value; actualizarPrevia(root); });
    });
    $$('[data-delmeta]', root).forEach((b) => b.onclick = () => { st.metas.splice(Number(b.dataset.delmeta), 1); rerender(); });
    $('#imp-addmeta', root).onclick = () => { st.metas.push({ asesor: '', region: 'Costa', empresa: 'ST', tipo: 'Global', meta: 0 }); rerender(); };

    const mensaje = (t) => { st.msg = t; const p = $('#imp-msg', root); p.textContent = t; p.hidden = !t; p.className = t.startsWith('✔') ? 'ok-msg' : 'form-error'; };
    const preparar = async () => {
      procesar();
      if (!st.resultado) throw new Error('Corrige los errores marcados antes de continuar.');
      return window.PotentaComercial.cifrar(st.clave, st.resultado);
    };
    $('#imp-descargar', root).onclick = async () => {
      try {
        const contenido = await preparar();
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([contenido], { type: 'application/json' })); a.download = 'comercial.enc.json';
        document.body.appendChild(a); a.click(); a.remove();
        mensaje('✔ Archivo cifrado descargado. Súbelo al repositorio reemplazando comercial.enc.json.');
      } catch (e) { mensaje(e.message); }
    };
    $('#imp-publicar', root).onclick = async (ev) => {
      const btn = ev.currentTarget, token = $('#imp-token', root).value.trim();
      if (!token) return mensaje('Pega el token de GitHub para publicar.');
      btn.disabled = true; btn.textContent = 'Publicando…';
      try {
        const contenido = await preparar();
        const r = st.resultado;
        const resumen = `${int(r.facturas.length)} facturas, ${int(r.cotizaciones.length)} cotizaciones, ${int(r.productos.length)} líneas`;
        await publicar(token, contenido, resumen);
        try { localStorage.setItem(TKEY, token); } catch {}
        window.PotentaComercial.usar({ generado: new Date().toISOString(), facturas: r.facturas, productos: r.productos, cotizaciones: r.cotizaciones, metas: r.metas, procesos: r.procesos }, st.clave);
        st.actual = { ...st.actual, ...r };
        mensaje(`✔ Publicado (${resumen}). El equipo lo verá en el enlace en 1 a 10 minutos, cuando GitHub termine de actualizar la página.`);
        btn.textContent = 'Publicado ✔';
      } catch (e) { mensaje(`No se pudo publicar: ${e.message}`); btn.disabled = false; btn.textContent = 'Publicar en GitHub'; }
    };
    const olvidar = $('#imp-olvidar', root);
    if (olvidar) olvidar.onclick = () => { try { localStorage.removeItem(TKEY); } catch {} rerender(); };
  }

  function renderClave(root, msg = '') {
    root.innerHTML = `
      <div class="page-head"><h1>Actualizar datos comerciales</h1></div>
      <form class="card lock" id="imp-login">
        <div class="lock-icon"><img src="assets/potenta-icono.svg" alt="Potenta"></div>
        <h2>Solo administradores</h2>
        <p class="muted">Ingresa la contraseña del dashboard comercial. Con ella se cifran los datos nuevos antes de subirlos.</p>
        <label for="imp-pass">Contraseña</label>
        <input type="password" id="imp-pass" required autocomplete="current-password">
        <p class="form-error" ${msg ? '' : 'hidden'}>${esc(msg)}</p>
        <button class="primary" type="submit" id="imp-entrar" style="width:100%;margin-top:12px">Continuar</button>
      </form>`;
    $('#imp-pass', root).focus();
    $('#imp-login', root).onsubmit = async (e) => {
      e.preventDefault();
      const clave = $('#imp-pass', root).value, btn = $('#imp-entrar', root);
      btn.disabled = true; btn.textContent = 'Verificando…';
      try {
        st.actual = await window.PotentaComercial.descifrar(clave);
        st.clave = clave;
        st.metas = st.actual.metas.map((m) => ({ ...m }));
        st.procesos = st.actual.procesos;
        if (location.hash === '#importar') render(root);
      } catch (err) { if (location.hash === '#importar') renderClave(root, err.message); }
    };
  }

  window.renderImportar = (root) => render(root);
})();
