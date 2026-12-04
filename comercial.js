/* Potenta · Dashboard comercial (datos SAP cifrados con AES-GCM, se descifran en el navegador) */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const money = (n) => usd.format(Number(n) || 0);
  const int = (n) => new Intl.NumberFormat('es-EC').format(Math.round(Number(n) || 0));
  const pct = (n) => (n == null ? '—' : `${new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 }).format(n)}%`);
  const sum = (a, f) => a.reduce((s, r) => s + (f(r) || 0), 0);
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const PROCS = ['Instrumentación', 'Automatización', 'Líder comercial'];
  const estado = (v) => (v == null ? ['Sin meta', ''] : v >= 100 ? ['Cumple', 'ok'] : v >= 80 ? ['Cerca', 'info'] : v >= 60 ? ['En riesgo', 'warn'] : ['Crítico', 'bad']);
  const SKEY = 'potenta-comercial-clave';

  let data = null; // datos descifrados (solo en memoria)
  const f = { anio: null, meses: [], region: 'Todas', empresa: 'Ambas', proceso: 'Todos', asesor: '', orden: 'facturado', marcaVista: 'valor' };

  // ---------- Descifrado ----------
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function descifrar(clave) {
    const res = await fetch('comercial.enc.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('No se encontró el archivo de datos.');
    const enc = await res.json();
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(enc.salt), iterations: enc.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    let plano;
    try { plano = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(enc.iv) }, key, b64(enc.data)); }
    catch { const e = new Error('Contraseña incorrecta.'); e.clave = true; throw e; }
    const stream = new Blob([plano]).stream().pipeThrough(new DecompressionStream('gzip'));
    const json = JSON.parse(await new Response(stream).text());
    const filas = ({ cols, rows }) => rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
    return {
      generado: json.generado,
      facturas: filas(json.facturas), cotizaciones: filas(json.cotizaciones), metas: filas(json.metas),
      productos: filas(json.productos), procesos: filas(json.procesos),
    };
  }

  // ---------- Filtros ----------
  const procSet = () => (f.proceso === 'Todos' ? null : new Set(data.procesos.filter((r) => r.proceso === f.proceso).map((r) => r.asesor)));
  const mesesDisp = () => [...new Set(data.facturas.filter((r) => r.anio === f.anio).map((r) => r.mes))].sort((a, b) => a - b);
  const mesesEf = () => { const d = mesesDisp(); return f.meses.length ? d.filter((m) => f.meses.includes(m)) : d; };
  function pasa(r, { ignorarAsesor = false } = {}) {
    const ps = procSet();
    return (f.region === 'Todas' || r.region === f.region) && (f.empresa === 'Ambas' || r.empresa === f.empresa) &&
      (ignorarAsesor || !f.asesor || r.asesor === f.asesor) && (!ps || ps.has(r.asesor));
  }
  const metasFiltradas = () => data.metas.filter((x) => pasa(x));

  // ---------- Render ----------
  function render(root) {
    if (!data) return renderLogin(root);
    if (f.anio == null) f.anio = Math.max(...data.facturas.map((r) => r.anio));
    const ms = mesesEf();
    const base = data.facturas.filter((r) => r.anio === f.anio && pasa(r));
    const periodo = base.filter((r) => ms.includes(r.mes));
    // La meta es mensual: se multiplica por la cantidad de meses del periodo
    const nM = ms.length;
    const metas = metasFiltradas().map((x) => ({ ...x, meta: x.meta * nM }));
    const facturado = sum(periodo, (r) => r.valor);
    const meta = sum(metas, (x) => x.meta);
    const cumpl = meta > 0 ? (facturado / meta) * 100 : null;
    const clientes = new Set(periodo.map((r) => r.cliente)).size;
    const [estTxt, estCls] = estado(cumpl);
    const periodoTxt = ms.length === 1 ? `${MESES_L[ms[0] - 1]} ${f.anio}` : ms.length === mesesDisp().length ? `${f.anio} completo (${MESES_L[ms[0] - 1]}–${MESES_L[ms[ms.length - 1] - 1]})` : `${ms.map((m) => MESES[m - 1]).join(', ')} ${f.anio}`;

    // Mensual
    const totMes = new Map(); base.forEach((r) => totMes.set(r.mes, (totMes.get(r.mes) || 0) + r.valor));
    const mensual = ms.map((m) => { const v = totMes.get(m) || 0, a = totMes.get(m - 1); return { mes: m, v, varr: a > 0 ? ((v - a) / a) * 100 : null }; });
    const maxMes = Math.max(1, ...mensual.map((m) => m.v));

    // Por empresa / región
    const grupo = (campo, valores) => valores.map((g) => {
      const fa = sum(periodo.filter((r) => r[campo] === g), (r) => r.valor);
      const me = sum(metas.filter((x) => x[campo] === g), (x) => x.meta);
      return { g, fa, me, p: me > 0 ? (fa / me) * 100 : null };
    });
    const porEmpresa = grupo('empresa', ['ST', 'IP'].filter((e) => f.empresa === 'Ambas' || f.empresa === e));
    const porRegion = grupo('region', ['Costa', 'Sierra', 'Sin asignar'].filter((g) => f.region === 'Todas' || f.region === g));

    // Por asesor
    const am = new Map();
    const get = (a, reg) => { if (!am.has(a)) am.set(a, { asesor: a, region: reg, fa: 0, me: 0, n: 0 }); return am.get(a); };
    periodo.forEach((r) => { const o = get(r.asesor, r.region); o.fa += r.valor; o.n++; });
    metas.forEach((x) => { get(x.asesor, x.region).me += x.meta; });
    let asesores = [...am.values()].map((o) => ({ ...o, p: o.me > 0 ? (o.fa / o.me) * 100 : null }));
    asesores.sort(f.orden === 'pct' ? (a, b) => (b.p ?? -1) - (a.p ?? -1) : f.orden === 'nombre' ? (a, b) => a.asesor.localeCompare(b.asesor, 'es') : (a, b) => b.fa - a.fa);
    const maxAs = Math.max(1, ...asesores.map((a) => Math.max(a.fa, a.me)));

    // Costa por proceso (sin filtro de región / proceso / asesor)
    const eq = new Set(data.procesos.map((r) => r.asesor));
    const costa = data.facturas.filter((r) => eq.has(r.asesor) && r.anio === f.anio && ms.includes(r.mes) && (f.empresa === 'Ambas' || r.empresa === f.empresa));
    const procAs = data.procesos.map((r) => {
      const fa = sum(costa.filter((x) => x.asesor === r.asesor), (x) => x.valor);
      const me = sum(data.metas.filter((x) => x.asesor === r.asesor && (f.empresa === 'Ambas' || x.empresa === f.empresa)), (x) => x.meta) * nM;
      return { ...r, fa, me, p: me > 0 ? (fa / me) * 100 : null };
    });
    const porProc = PROCS.map((pr) => { const a = procAs.filter((r) => r.proceso === pr); const fa = sum(a, (r) => r.fa), me = sum(a, (r) => r.me); return { pr, fa, me, p: me > 0 ? (fa / me) * 100 : null, a }; });

    // Cotizaciones
    const cot = data.cotizaciones.filter((r) => r.anio === f.anio && ms.includes(r.mes) && pasa(r));
    const resumen = (rows) => {
      const g = rows.filter((r) => r.resultado === 'Ganada'); const d = g.map((r) => r.dias).filter((v) => v != null);
      const vc = sum(rows, (r) => r.valor), vg = sum(g, (r) => r.valor);
      return { env: rows.length, gan: g.length, ab: rows.filter((r) => r.resultado === 'Abierta').length, per: rows.filter((r) => r.resultado === 'Cerrada sin venta').length,
        conv: rows.length ? (g.length / rows.length) * 100 : null, convV: vc ? (vg / vc) * 100 : null, vc, vg, dias: d.length ? sum(d, (x) => x) / d.length : null };
    };
    const ck = resumen(cot);
    const cotAs = [...new Set(cot.map((r) => r.asesor))].map((a) => ({ asesor: a, ...resumen(cot.filter((r) => r.asesor === a)) })).sort((a, b) => b.env - a.env);

    // Marcas
    const lineas = data.productos.filter((r) => r.anio === f.anio && ms.includes(r.mes) && pasa(r));
    const mm = new Map(); const totLin = sum(lineas, (r) => r.valor);
    lineas.forEach((r) => { if (!mm.has(r.marca)) mm.set(r.marca, { marca: r.marca, u: 0, v: 0, fs: new Set() }); const o = mm.get(r.marca); o.u += r.cantidad; o.v += r.valor; o.fs.add(r.empresa + r.factura); });
    const marcas = [...mm.values()].sort(f.marcaVista === 'valor' ? (a, b) => b.v - a.v : (a, b) => b.u - a.u);

    // Top clientes
    const cm = new Map(); periodo.forEach((r) => cm.set(r.cliente, (cm.get(r.cliente) || 0) + r.valor));
    const topCli = [...cm.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

    const asesorOpts = [...new Set([...data.facturas, ...data.metas].filter((r) => pasa(r, { ignorarAsesor: true })).map((r) => r.asesor))].sort((a, b) => a.localeCompare(b, 'es'));
    const disp = mesesDisp();
    const chip = (attr, val, cur, label = val) => `<button class="chip ${cur ? 'on' : ''}" data-${attr}="${esc(val)}">${esc(label)}</button>`;
    const barra = (fa, me, max) => `<div class="pbar" title="Facturado ${money(fa)} · Meta ${money(me)}">${me > 0 ? `<span class="pm" style="width:${(me / max) * 100}%"></span>` : ''}<span class="pf ${me > 0 && fa >= me ? 'ok' : ''}" style="width:${(fa / max) * 100}%"></span></div>`;
    const grupoCard = (titulo, rows) => `<div class="card"><h2>${titulo}</h2><table class="mini"><thead><tr><th class="nosort"></th><th class="nosort num">Facturado</th><th class="nosort num">Meta</th><th class="nosort num">Cumpl.</th></tr></thead><tbody>${
      rows.map((r) => `<tr><td><b>${esc(r.g)}</b></td><td class="num">${money(r.fa)}</td><td class="num muted">${r.me ? money(r.me) : '—'}</td><td class="num">${r.p == null ? '—' : `<span class="badge ${estado(r.p)[1]}">${pct(r.p)}</span>`}</td></tr>`).join('')}</tbody></table></div>`;

    root.innerHTML = `
      <div class="page-head"><h1>Dashboard comercial</h1>
        <span class="muted" style="font-size:.85rem">Datos SAP hasta el ${esc(new Date(data.facturas.reduce((m, r) => (r.fecha > m ? r.fecha : m), '') + 'T12:00').toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }))} <a class="small-btn" href="#importar" title="Subir un Excel nuevo de SAP">⬆ Actualizar desde Excel</a> <button class="small ghost" id="c-salir" title="Bloquear de nuevo">🔒 Bloquear</button></span>
      </div>

      <div class="card filtros">
        <div class="frow"><span class="flabel">Meses</span><div class="chips">
          ${chip('atajo', 'todo', !f.meses.length, 'Todo el año')}${chip('atajo', 'ult3', false, 'Últimos 3')}
          ${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => `<button class="chip ${f.meses.length && f.meses.includes(m) ? 'on' : ''}" data-mes="${m}" ${disp.includes(m) ? '' : 'disabled'}>${MESES[m - 1]}</button>`).join('')}
        </div></div>
        <div class="frow"><span class="flabel">Región</span><div class="chips">${['Todas', 'Costa', 'Sierra', 'Sin asignar'].map((r) => chip('region', r, f.region === r)).join('')}</div></div>
        <div class="frow"><span class="flabel">Empresa</span><div class="chips">${[['Ambas', 'Ambas'], ['ST', 'ST · Sensortecsa'], ['IP', 'IP · Instruprocesos']].map(([v, l]) => chip('empresa', v, f.empresa === v, l)).join('')}</div></div>
        <div class="frow"><span class="flabel">Proceso</span><div class="chips">${['Todos', ...PROCS].map((p) => chip('proceso', p, f.proceso === p)).join('')}</div></div>
        <div class="frow"><span class="flabel">Asesor</span><select id="c-asesor" style="max-width:320px"><option value="">Todos los asesores</option>${asesorOpts.map((a) => `<option ${f.asesor === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
          <button class="small" id="c-reset">Quitar filtros</button></div>
      </div>

      <p class="lead">${meta > 0
        ? `<b>${esc(periodoTxt)}</b>: se facturaron <b>${money(facturado)}</b>, el <b>${pct(cumpl)}</b> de la meta de <b>${money(meta)}</b>${nM > 1 ? ` (${nM} meses × ${money(meta / nM)})` : ''}. <span class="badge ${estCls}">${estTxt}</span>`
        : `<b>${esc(periodoTxt)}</b>: se facturaron <b>${money(facturado)}</b>. Con estos filtros no hay meta cargada.`}</p>

      <div class="kpis">
        <div class="card kpi"><div class="label">Facturado</div><div class="value">${money(facturado)}</div><div class="sub">${int(periodo.length)} facturas</div></div>
        <div class="card kpi"><div class="label">Cumplimiento de meta</div><div class="value">${pct(cumpl)}</div><div class="sub">Meta ${meta ? money(meta) : '—'}${meta ? (facturado >= meta ? ` · superada por ${money(facturado - meta)}` : ` · faltan ${money(meta - facturado)}`) : ''}</div></div>
        <div class="card kpi"><div class="label">Clientes atendidos</div><div class="value">${int(clientes)}</div><div class="sub">Ticket promedio ${money(periodo.length ? facturado / periodo.length : 0)}</div></div>
        <div class="card kpi"><div class="label">Conversión de cotizaciones</div><div class="value">${pct(ck.conv)}</div><div class="sub">${int(ck.gan)} ganadas de ${int(ck.env)} · ${pct(ck.convV)} en valor</div></div>
      </div>

      <div class="grid-2">${grupoCard('Por empresa', porEmpresa)}${grupoCard('Por región', porRegion)}</div>

      <div class="card" style="margin-bottom:16px">
        <h2>Facturado por mes</h2>
        <div class="bars tall">${mensual.map((m) => `
          <div class="bar" title="${MESES_L[m.mes - 1]}: ${money(m.v)}${m.varr != null ? ` (${m.varr >= 0 ? '+' : ''}${pct(m.varr)} vs. mes anterior)` : ''}">
            <span class="v">${m.v ? new Intl.NumberFormat('es-EC', { notation: 'compact', maximumFractionDigits: 1 }).format(m.v) : ''}</span>
            <div class="fill" style="height:${(m.v / maxMes) * 100}%"></div>
            <span class="x">${MESES[m.mes - 1]}</span>
            <span class="d ${m.varr == null ? '' : m.varr >= 0 ? 'up' : 'down'}">${m.varr == null ? '' : `${m.varr >= 0 ? '▲' : '▼'}${Math.abs(Math.round(m.varr))}%`}</span>
          </div>`).join('')}
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-head"><h2>Asesores frente a su meta</h2>
          <select id="c-orden" style="width:auto"><option value="facturado" ${f.orden === 'facturado' ? 'selected' : ''}>Ordenar por facturado</option><option value="pct" ${f.orden === 'pct' ? 'selected' : ''}>Ordenar por cumplimiento</option><option value="nombre" ${f.orden === 'nombre' ? 'selected' : ''}>Ordenar por nombre</option></select></div>
        <p class="muted" style="margin-top:0;font-size:.85rem">La barra clara es la meta; el relleno, lo facturado en los meses elegidos. La meta es mensual y se multiplica por los meses elegidos (${nM} ${nM === 1 ? 'mes' : 'meses'}).</p>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Asesor</th><th class="nosort">Región</th><th class="nosort" style="min-width:160px"></th><th class="nosort num">Facturado</th><th class="nosort num">Meta</th><th class="nosort num">Cumpl.</th><th class="nosort">Estado</th></tr></thead>
          <tbody>${asesores.map((a) => { const [t, c] = estado(a.p); return `<tr><td><b>${esc(a.asesor)}</b></td><td class="muted">${esc(a.region)}</td><td>${barra(a.fa, a.me, maxAs)}</td><td class="num">${money(a.fa)}</td><td class="num muted">${a.me ? money(a.me) : '—'}</td><td class="num">${pct(a.p)}</td><td><span class="badge ${c}">${t}</span></td></tr>`; }).join('') || '<tr><td colspan="7" class="empty">Sin datos con estos filtros.</td></tr>'}</tbody>
        </table></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <h2>Región Costa por proceso</h2>
        <div class="kpis" style="margin-bottom:12px">${porProc.map((p) => `<div class="kpi tile"><div class="label">${esc(p.pr)}</div><div class="value" style="font-size:1.25rem">${money(p.fa)}</div><div class="sub">${p.me ? `${pct(p.p)} de ${money(p.me)}` : 'Sin meta'}</div></div>`).join('')}</div>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Asesor</th><th class="nosort">Proceso</th><th class="nosort num">Facturado</th><th class="nosort num">Meta</th><th class="nosort num">Cumpl.</th><th class="nosort">Estado</th></tr></thead>
          <tbody>${porProc.flatMap((p) => p.a.sort((x, y) => y.fa - x.fa)).map((a) => { const [t, c] = estado(a.p); return `<tr><td><b>${esc(a.asesor)}</b>${a.rol !== 'Asesor' ? ` <span class="muted">(${esc(a.rol)})</span>` : ''}</td><td>${esc(a.proceso)}</td><td class="num">${money(a.fa)}</td><td class="num muted">${a.me ? money(a.me) : '—'}</td><td class="num">${pct(a.p)}</td><td><span class="badge ${c}">${t}</span></td></tr>`; }).join('')}</tbody>
        </table></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <h2>Gestión comercial: cotizaciones</h2>
        <div class="kpis" style="margin-bottom:12px">
          <div class="kpi tile"><div class="label">Enviadas</div><div class="value" style="font-size:1.25rem">${int(ck.env)}</div><div class="sub">${money(ck.vc)} cotizado</div></div>
          <div class="kpi tile"><div class="label">Ganadas</div><div class="value" style="font-size:1.25rem">${int(ck.gan)}</div><div class="sub">${money(ck.vg)} ganado</div></div>
          <div class="kpi tile"><div class="label">Abiertas / sin venta</div><div class="value" style="font-size:1.25rem">${int(ck.ab)} / ${int(ck.per)}</div><div class="sub">&nbsp;</div></div>
          <div class="kpi tile"><div class="label">Días promedio de cierre</div><div class="value" style="font-size:1.25rem">${ck.dias == null ? '—' : ck.dias.toFixed(1)}</div><div class="sub">de las ganadas</div></div>
        </div>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Asesor</th><th class="nosort num">Enviadas</th><th class="nosort num">Ganadas</th><th class="nosort num">Conversión</th><th class="nosort num">Conv. en valor</th><th class="nosort num">Valor ganado</th><th class="nosort num">Días cierre</th></tr></thead>
          <tbody>${cotAs.map((a) => `<tr><td><b>${esc(a.asesor)}</b></td><td class="num">${int(a.env)}</td><td class="num">${int(a.gan)}</td><td class="num">${pct(a.conv)}</td><td class="num">${pct(a.convV)}</td><td class="num">${money(a.vg)}</td><td class="num">${a.dias == null ? '—' : a.dias.toFixed(1)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Sin cotizaciones con estos filtros.</td></tr>'}</tbody>
        </table></div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-head"><h2>Ventas por marca</h2>
            <select id="c-mvista" style="width:auto"><option value="valor" ${f.marcaVista === 'valor' ? 'selected' : ''}>Por valor</option><option value="unidades" ${f.marcaVista === 'unidades' ? 'selected' : ''}>Por unidades</option></select></div>
          <p class="muted" style="margin-top:0;font-size:.85rem">${int(marcas.length)} marcas · ${money(totLin)} sin IVA · ${int(sum(marcas, (m) => m.u))} unidades</p>
          <div class="table-wrap flat scroll"><table>
            <thead><tr><th class="nosort">Marca</th><th class="nosort num">Unidades</th><th class="nosort num">Valor sin IVA</th><th class="nosort num">Part.</th></tr></thead>
            <tbody>${marcas.map((m) => `<tr><td><b>${esc(m.marca)}</b></td><td class="num">${int(m.u)}</td><td class="num">${money(m.v)}</td><td class="num muted">${pct(totLin ? (m.v / totLin) * 100 : null)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Sin ventas.</td></tr>'}</tbody>
          </table></div>
        </div>
        <div class="card">
          <h2>Principales clientes</h2>
          ${topCli.length ? `<ul class="list">${topCli.map(([c, v]) => `<li><span>${esc(c)}</span><b>${money(v)}</b></li>`).join('')}</ul>` : '<p class="muted">Sin facturas con estos filtros.</p>'}
        </div>
      </div>`;

    // Eventos
    const rerender = () => render(root);
    $$('[data-mes]', root).forEach((b) => b.onclick = () => {
      const m = Number(b.dataset.mes);
      if (!f.meses.length) f.meses = [m];
      else f.meses = f.meses.includes(m) ? f.meses.filter((x) => x !== m) : [...f.meses, m].sort((a, c) => a - c);
      if (f.meses.length === disp.length) f.meses = [];
      rerender();
    });
    $$('[data-atajo]', root).forEach((b) => b.onclick = () => { f.meses = b.dataset.atajo === 'ult3' ? disp.slice(-3) : []; rerender(); });
    $$('[data-region]', root).forEach((b) => b.onclick = () => { f.region = b.dataset.region; f.asesor = ''; if (f.region !== 'Costa' && f.region !== 'Todas') f.proceso = 'Todos'; rerender(); });
    $$('[data-empresa]', root).forEach((b) => b.onclick = () => { f.empresa = b.dataset.empresa; rerender(); });
    $$('[data-proceso]', root).forEach((b) => b.onclick = () => { f.proceso = b.dataset.proceso; f.asesor = ''; if (f.proceso !== 'Todos') f.region = 'Costa'; rerender(); });
    $('#c-asesor', root).onchange = (e) => { f.asesor = e.target.value; rerender(); };
    $('#c-orden', root).onchange = (e) => { f.orden = e.target.value; rerender(); };
    $('#c-mvista', root).onchange = (e) => { f.marcaVista = e.target.value; rerender(); };
    $('#c-reset', root).onclick = () => { Object.assign(f, { meses: [], region: 'Todas', empresa: 'Ambas', proceso: 'Todos', asesor: '' }); rerender(); };
    $('#c-salir', root).onclick = () => { data = null; try { sessionStorage.removeItem(SKEY); } catch {} rerender(); };
  }

  function renderLogin(root, msg = '') {
    root.innerHTML = `
      <div class="page-head"><h1>Dashboard comercial</h1></div>
      <form class="card lock" id="c-login">
        <div class="lock-icon"><img src="assets/potenta-icono.svg" alt="Potenta"></div>
        <h2>Contenido protegido</h2>
        <p class="muted">Los datos comerciales están cifrados. Ingresa la contraseña del equipo para verlos.</p>
        <label for="c-pass">Contraseña</label>
        <input type="password" id="c-pass" autocomplete="current-password" required>
        <p class="form-error" id="c-err" ${msg ? '' : 'hidden'}>${esc(msg)}</p>
        <button class="primary" type="submit" id="c-btn" style="width:100%;margin-top:12px">Ver dashboard</button>
      </form>`;
    const form = $('#c-login', root);
    $('#c-pass', root).focus();
    form.onsubmit = async (e) => {
      e.preventDefault();
      const clave = $('#c-pass', root).value;
      await abrir(root, clave);
    };
  }

  async function abrir(root, clave) {
    const btn = $('#c-btn', root);
    if (btn) { btn.disabled = true; btn.textContent = 'Descifrando…'; }
    try {
      data = await descifrar(clave);
      try { sessionStorage.setItem(SKEY, clave); } catch {}
      if (location.hash === '#comercial') render(root);
    } catch (err) {
      try { sessionStorage.removeItem(SKEY); } catch {}
      if (location.hash === '#comercial') renderLogin(root, err.message || 'No se pudo abrir.');
    }
  }

  window.renderComercial = (root) => {
    if (data) return render(root);
    let guardada = null;
    try { guardada = sessionStorage.getItem(SKEY); } catch {}
    if (guardada) { root.innerHTML = '<div class="page-head"><h1>Dashboard comercial</h1></div><p class="muted">Abriendo…</p>'; abrir(root, guardada); }
    else renderLogin(root);
  };

  // ---------- Cifrado (lo usa el importador de Excel) ----------
  const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  async function cifrar(clave, datos) {
    const columnar = (rows, cols) => ({ cols, rows: rows.map((r) => cols.map((c) => r[c] ?? null)) });
    const payload = {
      generado: new Date().toISOString(),
      facturas: columnar(datos.facturas, ['fecha', 'anio', 'mes', 'factura', 'cliente', 'cartera', 'tipo', 'asesor', 'region', 'empresa', 'valor']),
      cotizaciones: columnar(datos.cotizaciones, ['cotizacion', 'fecha', 'anio', 'mes', 'cliente', 'asesor', 'region', 'empresa', 'valor', 'resultado', 'cierre', 'dias']),
      metas: columnar(datos.metas, ['asesor', 'region', 'tipo', 'empresa', 'meta']),
      productos: columnar(datos.productos, ['anio', 'mes', 'factura', 'cartera', 'asesor', 'region', 'empresa', 'marca', 'cantidad', 'valor']),
      procesos: columnar(datos.procesos, ['asesor', 'proceso', 'rol', 'region']),
    };
    const gz = new Blob([JSON.stringify(payload)]).stream().pipeThrough(new CompressionStream('gzip'));
    const plano = new Uint8Array(await new Response(gz).arrayBuffer());
    const iter = 600000;
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const enc = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plano));
    return JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter, salt: toB64(salt), iv: toB64(iv), data: toB64(enc) });
  }

  window.PotentaComercial = {
    descifrar,
    cifrar,
    datos: () => data,
    claveGuardada: () => { try { return sessionStorage.getItem(SKEY); } catch { return null; } },
    async desbloquear(clave) {
      data = await descifrar(clave);
      try { sessionStorage.setItem(SKEY, clave); } catch {}
      return data;
    },
    bloquear() { data = null; try { sessionStorage.removeItem(SKEY); } catch {} },
    // Muestra de inmediato los datos recién importados en este navegador
    usar(nuevos, clave) { data = nuevos; f.anio = null; f.meses = []; try { sessionStorage.setItem(SKEY, clave); } catch {} },
  };
})();
