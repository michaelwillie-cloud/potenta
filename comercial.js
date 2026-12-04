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
  let data = null; // datos descifrados de la sesión (PotentaAuth)
  const f = { anio: null, meses: [], region: 'Todas', empresa: 'Ambas', proceso: 'Todos', asesor: '', orden: 'facturado', marcaVista: 'valor' };
  let ultimos = null;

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
    data = window.PotentaAuth.datos();
    if (!data) { root.innerHTML = '<p class="muted">Inicia sesión para ver el dashboard.</p>'; return; }
    if (!data.facturas.length) { root.innerHTML = '<div class="page-head"><h1>Dashboard comercial</h1></div><div class="card"><p class="muted" style="margin:0">Todavía no hay ventas registradas a tu nombre en los datos de SAP.</p></div>'; return; }
    const asesor = window.PotentaAuth.esAsesor();
    if (data !== ultimos) { ultimos = data; f.anio = null; f.meses = []; } // datos nuevos (p. ej. tras importar un Excel)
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

    // Por cartera: tipo (Global / Foránea / Otras, con su meta) y detalle de cada cartera
    const porTipo = grupo('tipo', ['Global', 'Foránea', 'Otras']).filter((r) => r.fa || r.me);
    const cam = new Map();
    periodo.forEach((r) => {
      if (!cam.has(r.cartera)) cam.set(r.cartera, { c: r.cartera, tipo: r.tipo, fa: 0, n: 0, cli: new Set() });
      const o = cam.get(r.cartera); o.fa += r.valor; o.n++; o.cli.add(r.cliente);
    });
    const carteras = [...cam.values()].sort((a, b) => b.fa - a.fa);
    const maxCa = Math.max(1, ...carteras.map((c) => c.fa));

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

    const corte = new Date((data.corte || data.facturas.reduce((m, r) => (r.fecha > m ? r.fecha : m), '')) + 'T12:00').toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' });
    root.innerHTML = `
      <div class="print-head">
        <img src="assets/potenta-icono.svg" alt="" width="34" height="37">
        <div><div class="ph-name">POTENTA</div><div class="ph-sub">Informe comercial</div></div>
        <div class="ph-meta">Generado el ${esc(new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }))}<br>Datos SAP hasta el ${esc(corte)}</div>
      </div>
      <div class="page-head"><h1>${asesor ? `Mis ventas · ${esc(window.PotentaAuth.sesion().asesor)}` : 'Dashboard comercial'}</h1>
        <span class="muted head-actions" style="font-size:.85rem"><span class="no-print">Datos SAP hasta el ${esc(corte)}</span> <button class="small-btn" id="c-pdf" title="Descargar este informe en PDF con los filtros actuales">⬇ Descargar PDF</button>${window.PotentaAuth.esAdmin() ? '<a class="small-btn" href="#importar" title="Subir un Excel nuevo de SAP">⬆ Actualizar desde Excel</a>' : ''}</span>
      </div>
      <p class="print-filtros"><b>Periodo:</b> ${esc(periodoTxt)} · <b>Región:</b> ${esc(f.region)} · <b>Empresa:</b> ${esc(f.empresa === 'Ambas' ? 'ST e IP' : f.empresa)} · <b>Proceso:</b> ${esc(f.proceso)} · <b>Asesor:</b> ${esc(f.asesor || 'Todos')}</p>

      <div class="card filtros">
        <div class="frow"><span class="flabel">Meses</span><div class="chips">
          ${chip('atajo', 'todo', !f.meses.length, 'Todo el año')}${chip('atajo', 'ult3', false, 'Últimos 3')}
          ${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => `<button class="chip ${f.meses.length && f.meses.includes(m) ? 'on' : ''}" data-mes="${m}" ${disp.includes(m) ? '' : 'disabled'}>${MESES[m - 1]}</button>`).join('')}
        </div></div>
        <div class="frow"><span class="flabel">Región</span><div class="chips">${['Todas', 'Costa', 'Sierra', 'Sin asignar'].map((r) => chip('region', r, f.region === r)).join('')}</div></div>
        <div class="frow"><span class="flabel">Empresa</span><div class="chips">${[['Ambas', 'Ambas'], ['ST', 'ST · Sensortecsa'], ['IP', 'IP · Instruprocesos']].map(([v, l]) => chip('empresa', v, f.empresa === v, l)).join('')}</div></div>
        <div class="frow"><span class="flabel">Proceso</span><div class="chips">${['Todos', ...PROCS].map((p) => chip('proceso', p, f.proceso === p)).join('')}</div></div>
        <div class="frow" ${asesor ? 'hidden' : ''}><span class="flabel">Asesor</span><select id="c-asesor" style="max-width:320px"><option value="">Todos los asesores</option>${asesorOpts.map((a) => `<option ${f.asesor === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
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
        <h2>Ventas por cartera</h2>
        <p class="muted" style="margin-top:0;font-size:.85rem">Global: C1, C2 y C3 · Foránea: C5, C7 y C8 · Otras: el resto. La meta por tipo es la que se carga en las metas mensuales.</p>
        <div class="kpis" style="margin-bottom:12px">${porTipo.map((t) => { const [, c] = estado(t.p); return `<div class="kpi tile"><div class="label">Cartera ${esc(t.g)}</div><div class="value" style="font-size:1.25rem">${money(t.fa)}</div><div class="sub">${t.me ? `<span class="badge ${c}">${pct(t.p)}</span> de ${money(t.me)}` : `${pct(facturado ? (t.fa / facturado) * 100 : null)} del total · sin meta`}</div></div>`; }).join('')}</div>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Cartera</th><th class="nosort">Tipo</th><th class="nosort" style="min-width:140px"></th><th class="nosort num">Facturado</th><th class="nosort num">Part.</th><th class="nosort num">Facturas</th><th class="nosort num">Clientes</th></tr></thead>
          <tbody>${carteras.map((c) => `<tr><td><b>${esc(c.c)}</b></td><td class="muted">${esc(c.tipo)}</td><td><div class="pbar"><span class="pf" style="width:${(c.fa / maxCa) * 100}%"></span></div></td><td class="num">${money(c.fa)}</td><td class="num muted">${pct(facturado ? (c.fa / facturado) * 100 : null)}</td><td class="num">${int(c.n)}</td><td class="num">${int(c.cli.size)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Sin facturas con estos filtros.</td></tr>'}</tbody>
        </table></div>
      </div>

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
          <div class="table-wrap flat scroll print-full"><table>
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
    $('#c-pdf', root).onclick = descargarPDF;
    $('#c-reset', root).onclick = () => { Object.assign(f, { meses: [], region: 'Todas', empresa: 'Ambas', proceso: 'Todos', asesor: '' }); rerender(); };
  }

  // PDF: usa la impresión del navegador ("Guardar como PDF") con una hoja de estilos para papel.
  // Se fuerza el tema claro y se pone un nombre de archivo con el periodo.
  function descargarPDF() {
    const html = document.documentElement, tema = html.getAttribute('data-theme'), titulo = document.title;
    const per = (document.querySelector('.print-filtros') || {}).textContent || '';
    html.setAttribute('data-theme', 'light');
    document.title = `Informe comercial Potenta - ${per.replace(/^Periodo:\s*/, '').split(' · ')[0]}`.replace(/[\\/:*?"<>|]/g, '-');
    const fin = () => {
      if (tema == null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', tema);
      document.title = titulo;
      window.removeEventListener('afterprint', fin);
    };
    window.addEventListener('afterprint', fin);
    setTimeout(() => window.print(), 50);
  }

  window.renderComercial = (root) => render(root);
})();
