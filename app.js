/* Potenta · Gestión interna — app estática, datos en localStorage */
(() => {
  'use strict';

  // ---------- Utilidades ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const money = new Intl.NumberFormat('es', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
  const fmtMoney = (n) => money.format(Number(n) || 0);
  const fmtNum = (n) => new Intl.NumberFormat('es').format(Number(n) || 0);
  const today = () => new Date().toISOString().slice(0, 10);
  const fmtDate = (d) => {
    if (!d) return '—';
    const [y, m, day] = d.split('-');
    return `${day}/${m}/${y}`;
  };
  const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  const ORDER_STATES = {
    pendiente: { label: 'Pendiente', cls: 'warn' },
    proceso: { label: 'En proceso', cls: 'info' },
    enviado: { label: 'Enviado', cls: 'info' },
    entregado: { label: 'Entregado', cls: 'ok' },
    cancelado: { label: 'Cancelado', cls: 'bad' },
  };
  const PAY_STATES = { pendiente: { label: 'Por cobrar', cls: 'warn' }, pagado: { label: 'Pagado', cls: 'ok' } };
  const TASK_STATES = { pendiente: 'Por hacer', progreso: 'En progreso', revision: 'En revisión', hecho: 'Hecho' };
  const PRIORITIES = { alta: { label: 'Alta', cls: 'bad' }, media: { label: 'Media', cls: 'warn' }, baja: { label: 'Baja', cls: '' } };

  // ---------- Estado / persistencia ----------
  const KEY = 'potenta-data-v1';
  const empty = () => ({ products: [], orders: [], tasks: [], seq: 1 });
  let db = load();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      return validate(JSON.parse(raw));
    } catch { return null; }
  }
  function validate(d) {
    if (!d || typeof d !== 'object') throw new Error('Formato inválido');
    return {
      products: Array.isArray(d.products) ? d.products : [],
      orders: Array.isArray(d.orders) ? d.orders : [],
      tasks: Array.isArray(d.tasks) ? d.tasks : [],
      seq: Number(d.seq) || 1,
    };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch { toast('No se pudo guardar en este navegador. Exporta un respaldo.'); }
  }

  // ---------- UI comunes ----------
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  const dlg = $('#dlg');
  let dlgSubmit = null;
  function openDialog({ title, body, ok = 'Guardar', onSubmit, onOpen }) {
    $('#dlg-title').textContent = title;
    $('#dlg-body').innerHTML = body;
    $('#dlg-ok').textContent = ok;
    $('#dlg-error').hidden = true;
    dlgSubmit = onSubmit;
    dlg.showModal();
    onOpen?.($('#dlg-body'));
    const first = $('#dlg-body input, #dlg-body select, #dlg-body textarea');
    first?.focus();
  }
  $('#dlg-cancel').addEventListener('click', () => dlg.close());
  $('#dlg-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!dlgSubmit) return dlg.close();
    const fd = Object.fromEntries(new FormData(e.target));
    const err = dlgSubmit(fd, $('#dlg-body'));
    if (err) { const p = $('#dlg-error'); p.textContent = err; p.hidden = false; return; }
    dlg.close(); save(); render();
  });
  function confirmDialog(title, text, onYes, ok = 'Eliminar') {
    openDialog({ title, body: `<p>${esc(text)}</p>`, ok, onSubmit: () => { onYes(); } });
  }

  const field = (name, label, value = '', opts = {}) => {
    const { type = 'text', full, required, attrs = '', options } = opts;
    let input;
    if (options) {
      input = `<select name="${name}" id="f-${name}" ${required ? 'required' : ''} ${attrs}>${
        Object.entries(options).map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    } else if (type === 'textarea') {
      input = `<textarea name="${name}" id="f-${name}" ${attrs}>${esc(value)}</textarea>`;
    } else {
      input = `<input type="${type}" name="${name}" id="f-${name}" value="${esc(value)}" ${required ? 'required' : ''} ${attrs}>`;
    }
    return `<div class="${full ? 'full' : ''}"><label for="f-${name}">${esc(label)}</label>${input}</div>`;
  };
  const badge = (text, cls = '') => `<span class="badge ${cls}">${esc(text)}</span>`;

  // Ordenación de tablas
  const sortState = {};
  function sortRows(view, rows, getters) {
    const s = sortState[view];
    if (!s || !getters[s.key]) return rows;
    const g = getters[s.key];
    return [...rows].sort((a, b) => {
      const x = g(a), y = g(b);
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es', { numeric: true });
      return s.dir * r;
    });
  }
  function th(view, key, label, cls = '') {
    const s = sortState[view];
    const arrow = s?.key === key ? (s.dir > 0 ? ' ▲' : ' ▼') : '';
    return `<th class="${cls}" data-sort="${key}">${esc(label)}${arrow}</th>`;
  }
  function bindSort(view) {
    $$(`#app th[data-sort]`).forEach((h) => h.addEventListener('click', () => {
      const key = h.dataset.sort;
      const s = sortState[view];
      sortState[view] = { key, dir: s?.key === key ? -s.dir : 1 };
      render();
    }));
  }

  // Filtros por vista (persisten mientras la pestaña está abierta)
  const filters = { pedidos: { q: '', estado: '', pago: '' }, inventario: { q: '', cat: '', bajo: '' }, tareas: { q: '', resp: '', prio: '' } };
  function bindFilters(view) {
    $$('#app [data-filter]').forEach((el) => {
      const ev = el.tagName === 'INPUT' ? 'input' : 'change';
      el.addEventListener(ev, () => {
        filters[view][el.dataset.filter] = el.value;
        const pos = el.selectionStart;
        render();
        const again = $(`#app [data-filter="${el.dataset.filter}"]`);
        if (again && el.tagName === 'INPUT') { again.focus(); try { again.setSelectionRange(pos, pos); } catch {} }
      });
    });
  }

  // CSV de la vista actual
  let currentCsv = null; // { name, rows: [[...]] }
  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function toCsv(rows) {
    return '﻿' + rows.map((r) => r.map((c) => {
      const s = String(c ?? '');
      return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(';')).join('\n');
  }

  // ---------- Lógica de negocio ----------
  const productById = (id) => db.products.find((p) => p.id === id);
  const orderTotal = (o) => (o.items || []).reduce((s, it) => s + num(it.cantidad) * num(it.precio), 0);
  const isActive = (o) => o && o.estado !== 'cancelado';
  const isLow = (p) => num(p.stock) <= num(p.minimo);

  // Calcula el efecto en el inventario de pasar de oldOrder a newOrder; devuelve error o aplica.
  function applyStock(oldOrder, newOrder, dryRun = false) {
    const delta = {};
    if (isActive(oldOrder)) for (const it of oldOrder.items) if (it.productId) delta[it.productId] = (delta[it.productId] || 0) + num(it.cantidad);
    if (isActive(newOrder)) for (const it of newOrder.items) if (it.productId) delta[it.productId] = (delta[it.productId] || 0) - num(it.cantidad);
    for (const [pid, d] of Object.entries(delta)) {
      const p = productById(pid);
      if (p && num(p.stock) + d < 0) return `Stock insuficiente de "${p.nombre}": disponible ${fmtNum(num(p.stock) + (isActive(oldOrder) ? (oldOrder.items.filter((i) => i.productId === pid).reduce((s, i) => s + num(i.cantidad), 0)) : 0))}.`;
    }
    if (!dryRun) for (const [pid, d] of Object.entries(delta)) { const p = productById(pid); if (p) p.stock = num(p.stock) + d; }
    return null;
  }

  // ---------- Vistas ----------
  const views = { resumen: renderResumen, pedidos: renderPedidos, inventario: renderInventario, tareas: renderTareas, comercial: () => window.renderComercial($('#app')), importar: () => window.renderImportar($('#app')), usuarios: () => window.renderUsuarios($('#app')) };
  function currentView() { const v = location.hash.slice(1); return views[v] ? v : 'resumen'; }

  function render() {
    const A = window.PotentaAuth;
    document.body.classList.toggle('sin-sesion', !A.sesion());
    if (!A.sesion()) { window.renderLogin($('#app'), () => { location.hash = '#resumen'; render(); }); return; }
    actualizarMenuSesion();
    actualizarAviso();
    const v = currentView();
    $$('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.view === v));
    // En pantallas angostas, desplaza la barra de pestañas para que la activa quede visible
    const act = $('#tabs a.active'), tabBar = $('#tabs');
    if (act && tabBar.scrollWidth > tabBar.clientWidth) tabBar.scrollLeft = act.offsetLeft - (tabBar.clientWidth - act.offsetWidth) / 2;
    currentCsv = null;
    if (A.esAsesor() && ['pedidos', 'inventario', 'importar', 'usuarios'].includes(v)) { location.hash = '#resumen'; return; }
    if (['comercial', 'importar', 'usuarios', 'tareas'].includes(v)) { views[v](); return; }
    if (!db && v !== 'resumen') { renderWelcome(); return; }
    views[v]();
  }

  function renderWelcome() {
    $('#app').innerHTML = `
      <div class="page-head"><h1>Bienvenido a Potenta</h1></div>
      <div class="card">
        <p>Esta herramienta te ayuda a llevar <b>pedidos</b>, <b>inventario</b> y <b>tareas</b> del equipo. Los datos se guardan en este navegador.</p>
        <div class="toolbar">
          <button class="primary" id="w-empty">Empezar en blanco</button>
          <button id="w-demo">Ver con datos de ejemplo</button>
          <button id="w-import">Importar respaldo…</button>
        </div>
      </div>`;
    $('#w-empty').onclick = () => { db = empty(); save(); render(); };
    $('#w-demo').onclick = () => { db = demoData(); save(); render(); toast('Datos de ejemplo cargados'); };
    $('#w-import').onclick = () => $('#file-import').click();
  }

  // ----- Resumen (datos SAP del dashboard comercial, protegidos con contraseña) -----
  const MES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const usd0 = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const m0 = (n) => usd0.format(Number(n) || 0);
  const pct1 = (n) => (n == null ? '—' : `${new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 }).format(n)}%`);
  const estadoMeta = (v) => (v == null ? '' : v >= 100 ? 'ok' : v >= 80 ? 'info' : v >= 60 ? 'warn' : 'bad');
  function renderResumen() {
    const sap = window.PotentaAuth.datos();
    if (sap && sap.facturas.length) return renderResumenSAP(sap);
    $('#app').innerHTML = `<div class="page-head"><h1>Resumen</h1></div>${avisoTareas()}${renderResumenLocal()}`;
  }

  function renderResumenSAP(d) {
    const sum = (a, f) => a.reduce((s, r) => s + (f(r) || 0), 0);
    const fac = d.facturas;
    const ultFecha = d.corte || fac.reduce((m, r) => (r.fecha > m ? r.fecha : m), '');
    const anio = Number(ultFecha.slice(0, 4)), mes = Number(ultFecha.slice(5, 7));
    const delMes = (a, y, m) => a.filter((r) => r.anio === y && r.mes === m);
    const prev = mes === 1 ? [anio - 1, 12] : [anio, mes - 1];
    const fMes = delMes(fac, anio, mes);
    const ventasMes = sum(fMes, (r) => r.valor), ventasPrev = sum(delMes(fac, ...prev), (r) => r.valor);
    const varMes = ventasPrev > 0 ? ((ventasMes - ventasPrev) / ventasPrev) * 100 : null;
    const metaMes = sum(d.metas, (x) => x.meta);
    const cumplMes = metaMes > 0 ? (ventasMes / metaMes) * 100 : null;
    const fAnio = fac.filter((r) => r.anio === anio);
    const ventasAnio = sum(fAnio, (r) => r.valor);
    const mesesAnio = new Set(fAnio.map((r) => r.mes)).size;
    const abiertas = d.cotizaciones.filter((r) => r.resultado === 'Abierta');
    const cotAnio = d.cotizaciones.filter((r) => r.anio === anio);
    const conv = cotAnio.length ? (cotAnio.filter((r) => r.resultado === 'Ganada').length / cotAnio.length) * 100 : null;

    // Últimos 6 meses con su meta
    const meses = [];
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(anio, mes - 1 - i, 1), y = dt.getFullYear(), m = dt.getMonth() + 1;
      meses.push({ y, m, v: sum(delMes(fac, y, m), (r) => r.valor) });
    }
    const max = Math.max(1, metaMes, ...meses.map((x) => x.v));
    const compact = new Intl.NumberFormat('es-EC', { notation: 'compact', maximumFractionDigits: 1 });

    // Marcas del año
    const mm = new Map();
    d.productos.filter((r) => r.anio === anio).forEach((r) => mm.set(r.marca, (mm.get(r.marca) || 0) + r.valor));
    const marcas = [...mm.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const totMarcas = [...mm.values()].reduce((s, v) => s + v, 0);

    // Asesores con meta, en el mes
    const metaAs = new Map(); d.metas.forEach((x) => metaAs.set(x.asesor, (metaAs.get(x.asesor) || 0) + x.meta));
    const asesores = [...metaAs.entries()].map(([a, me]) => { const fa = sum(fMes.filter((r) => r.asesor === a), (r) => r.valor); return { a, fa, me, p: me > 0 ? (fa / me) * 100 : null }; })
      .sort((x, y) => y.fa - x.fa);

    // Clientes del mes
    const cm = new Map(); fMes.forEach((r) => cm.set(r.cliente, (cm.get(r.cliente) || 0) + r.valor));
    const clientes = [...cm.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

    const nombreMes = MES_L[mes - 1];
    $('#app').innerHTML = `
      <div class="page-head"><h1>Resumen</h1><span class="muted">Datos SAP hasta el ${esc(new Date(ultFecha + 'T12:00').toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }))}</span></div>
      <div class="card promo">
        <div><h2 style="margin:0">Dashboard comercial</h2><p class="muted">${window.PotentaAuth.esAsesor() ? 'Tus ventas por mes, empresa y región; tus cotizaciones, marcas y clientes en detalle.' : 'Filtra por mes, región, empresa, proceso y asesor; cotizaciones y marcas en detalle.'}</p></div>
        <a class="btn" href="#comercial">Ver dashboard completo →</a>
      </div>
      ${avisoTareas()}
      <div class="kpis">
        <div class="card kpi"><div class="label">Ventas de ${nombreMes}</div><div class="value">${m0(ventasMes)}</div>
          <div class="sub">${int0(fMes.length)} facturas${varMes != null ? ` · <span style="color:var(--${varMes >= 0 ? 'ok' : 'bad'})">${varMes >= 0 ? '▲' : '▼'} ${pct1(Math.abs(varMes))}</span> vs ${MES_L[prev[1] - 1]}` : ''}</div></div>
        <div class="card kpi"><div class="label">Cumplimiento de meta (${nombreMes})</div><div class="value">${pct1(cumplMes)}</div>
          <div class="sub">Meta mensual ${m0(metaMes)} · ${ventasMes >= metaMes ? `superada por ${m0(ventasMes - metaMes)}` : `faltan ${m0(metaMes - ventasMes)}`}</div></div>
        <div class="card kpi"><div class="label">Ventas ${anio}</div><div class="value">${m0(ventasAnio)}</div>
          <div class="sub">${pct1(metaMes ? (ventasAnio / (metaMes * mesesAnio)) * 100 : null)} de la meta de ${mesesAnio} meses</div></div>
        <div class="card kpi"><div class="label">Cotizaciones abiertas</div><div class="value">${int0(abiertas.length)}</div>
          <div class="sub">${m0(sum(abiertas, (r) => r.valor))} por cerrar · conversión ${anio} ${pct1(conv)}</div></div>
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="card-head"><h2>Ventas últimos 6 meses</h2>${metaMes ? `<span class="muted legend-meta"><i></i> Meta mensual ${m0(metaMes)}</span>` : ''}</div>
          <div class="bars tall meta-bars">
            ${meses.map((x) => `
            <div class="bar" title="${MES_L[x.m - 1]} ${x.y}: ${m0(x.v)}${metaMes ? ` (${pct1((x.v / metaMes) * 100)} de la meta)` : ''}">
              <div class="track"><div class="fill" style="height:${(x.v / max) * 100}%"></div><span class="v" style="bottom:calc(${(x.v / max) * 100}% + 3px)">${x.v ? compact.format(x.v) : ''}</span>${metaMes ? `<div class="tick" style="bottom:${(metaMes / max) * 100}%"></div>` : ''}</div>
              <span class="x">${MES_C[x.m - 1]}</span>
            </div>`).join('')}
          </div>
        </div>
        <div class="card">
          <h2>Marcas más vendidas ${anio}</h2>
          ${marcas.length ? `<ul class="list">${marcas.map(([n, v]) => `<li><span>${esc(n)} <span class="muted">${pct1(totMarcas ? (v / totMarcas) * 100 : null)}</span></span><b>${m0(v)}</b></li>`).join('')}</ul>` : '<p class="muted">Sin ventas por marca.</p>'}
        </div>
      </div>
      <div class="grid-2">
        <div class="card">
          <h2>${window.PotentaAuth.esAsesor() ? `Tu meta de ${nombreMes}` : `Asesores en ${nombreMes} frente a su meta`}</h2>
          <ul class="list">${asesores.map((x) => `<li><span>${esc(x.a)} <span class="muted">${m0(x.fa)} de ${m0(x.me)}</span></span>${badge(pct1(x.p), estadoMeta(x.p))}</li>`).join('')}</ul>
        </div>
        <div class="card">
          <h2>Principales clientes de ${nombreMes}</h2>
          ${clientes.length ? `<ul class="list">${clientes.map(([c, v]) => `<li><span>${esc(c)}</span><b>${m0(v)}</b></li>`).join('')}</ul>` : '<p class="muted">Sin facturas este mes.</p>'}
        </div>
      </div>
      ${renderResumenLocal()}`;
  }
  const int0 = (n) => new Intl.NumberFormat('es-EC').format(Math.round(Number(n) || 0));

  // Inventario y tareas propios (solo si se cargaron en este navegador)
  function renderResumenLocal() {
    const L = db || empty();
    const low = window.PotentaAuth.esAsesor() ? [] : L.products.filter(isLow);
    const pend = window.PotentaAuth.tareas().filter((t) => t.estado !== 'hecho').sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999')).slice(0, 6);
    if (!low.length && !pend.length) return '';
    return `<div class="grid-2">
      ${low.length ? `<div class="card"><h2>Reponer inventario</h2><ul class="list">${low.map((p) => `<li><span>${esc(p.nombre)} <span class="muted">${esc(p.sku || '')}</span></span><span>${badge(`${fmtNum(p.stock)} / mín. ${fmtNum(p.minimo)}`, num(p.stock) <= 0 ? 'bad' : 'warn')}</span></li>`).join('')}</ul></div>` : ''}
      ${pend.length ? `<div class="card"><h2>${window.PotentaAuth.esAsesor() ? 'Mis tareas pendientes' : 'Próximas tareas'}</h2><ul class="list">${pend.map((t) => `<li><span>${esc(t.titulo)} <span class="muted">· ${esc(t.responsable || 'Sin asignar')}</span></span><span>${badge(fmtDate(t.vence), t.vence && t.vence < today() ? 'bad' : '')}</span></li>`).join('')}</ul></div>` : ''}
    </div>`;
  }

  // ----- Pedidos -----
  function renderPedidos() {
    const f = filters.pedidos;
    const q = norm(f.q);
    let rows = db.orders.filter((o) =>
      (!q || norm(`${o.numero} ${o.cliente} ${o.notas} ${o.items.map((i) => i.nombre).join(' ')}`).includes(q)) &&
      (!f.estado || o.estado === f.estado) &&
      (!f.pago || (o.pago || 'pendiente') === f.pago));
    if (!sortState.pedidos) sortState.pedidos = { key: 'fecha', dir: -1 };
    rows = sortRows('pedidos', rows, {
      numero: (o) => o.numero, fecha: (o) => o.fecha || '', cliente: (o) => o.cliente, total: orderTotal, estado: (o) => o.estado, pago: (o) => o.pago || '',
    });
    const sum = rows.filter(isActive).reduce((s, o) => s + orderTotal(o), 0);

    currentCsv = { name: 'pedidos', rows: [['Número', 'Fecha', 'Cliente', 'Productos', 'Total', 'Estado', 'Pago', 'Notas'],
      ...rows.map((o) => [o.numero, o.fecha, o.cliente, o.items.map((i) => `${i.cantidad} x ${i.nombre}`).join(', '), orderTotal(o).toFixed(2), ORDER_STATES[o.estado]?.label, PAY_STATES[o.pago || 'pendiente'].label, o.notas])] };

    $('#app').innerHTML = `
      <div class="page-head"><h1>Pedidos</h1><button class="primary" id="new-order">+ Nuevo pedido</button></div>
      <div class="toolbar">
        <input type="search" placeholder="Buscar por cliente, número o producto…" data-filter="q" value="${esc(f.q)}">
        <select data-filter="estado"><option value="">Todos los estados</option>${Object.entries(ORDER_STATES).map(([k, v]) => `<option value="${k}" ${f.estado === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
        <select data-filter="pago"><option value="">Cobro: todos</option>${Object.entries(PAY_STATES).map(([k, v]) => `<option value="${k}" ${f.pago === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
      </div>
      <div class="table-wrap"><table>
        <thead><tr>${th('pedidos', 'numero', 'N.º')}${th('pedidos', 'fecha', 'Fecha')}${th('pedidos', 'cliente', 'Cliente')}<th class="nosort">Productos</th>${th('pedidos', 'total', 'Total', 'num')}${th('pedidos', 'estado', 'Estado')}${th('pedidos', 'pago', 'Cobro')}<th class="nosort"></th></tr></thead>
        <tbody>${rows.length ? rows.map((o) => `
          <tr data-id="${o.id}">
            <td><b>${esc(o.numero)}</b></td>
            <td>${fmtDate(o.fecha)}</td>
            <td>${esc(o.cliente)}</td>
            <td class="wrap muted">${esc(o.items.map((i) => `${fmtNum(i.cantidad)} × ${i.nombre}`).join(', '))}</td>
            <td class="num">${fmtMoney(orderTotal(o))}</td>
            <td><select class="status" data-act="estado">${Object.entries(ORDER_STATES).map(([k, v]) => `<option value="${k}" ${o.estado === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></td>
            <td><button class="small" data-act="pago">${badge(PAY_STATES[o.pago || 'pendiente'].label, PAY_STATES[o.pago || 'pendiente'].cls)}</button></td>
            <td class="row-actions"><button class="icon" data-act="edit" title="Editar">✎</button><button class="icon" data-act="del" title="Eliminar">🗑</button></td>
          </tr>`).join('') : `<tr><td colspan="8" class="empty">${db.orders.length ? 'Ningún pedido coincide con el filtro.' : 'Aún no hay pedidos. Crea el primero con “Nuevo pedido”.'}</td></tr>`}
        </tbody>
        ${rows.length ? `<tfoot><tr><td colspan="4" class="muted">${rows.length} pedidos (sin cancelados en el total)</td><td class="num"><b>${fmtMoney(sum)}</b></td><td colspan="3"></td></tr></tfoot>` : ''}
      </table></div>`;

    $('#new-order').onclick = () => orderForm();
    bindSort('pedidos'); bindFilters('pedidos');
    $$('#app tbody tr[data-id]').forEach((tr) => {
      const o = db.orders.find((x) => x.id === tr.dataset.id);
      $('[data-act="edit"]', tr).onclick = () => orderForm(o);
      $('[data-act="del"]', tr).onclick = () => confirmDialog('Eliminar pedido', `¿Eliminar el pedido ${o.numero}? Si no estaba cancelado, el stock se devolverá al inventario.`, () => {
        applyStock(o, null); db.orders = db.orders.filter((x) => x !== o); toast('Pedido eliminado');
      });
      $('[data-act="pago"]', tr).onclick = () => { o.pago = o.pago === 'pagado' ? 'pendiente' : 'pagado'; save(); render(); };
      $('[data-act="estado"]', tr).onchange = (e) => {
        const next = { ...o, estado: e.target.value };
        const err = applyStock(o, next);
        if (err) { toast(err); e.target.value = o.estado; return; }
        o.estado = next.estado; save(); render(); toast(`Pedido ${o.numero}: ${ORDER_STATES[o.estado].label}`);
      };
    });
  }

  function orderForm(order) {
    const isNew = !order;
    const o = order || { numero: `P-${String(db.seq).padStart(4, '0')}`, fecha: today(), cliente: '', estado: 'pendiente', pago: 'pendiente', items: [], notas: '' };
    const productOpts = (sel) => `<option value="">— Producto —</option>${db.products.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.nombre)} (${fmtNum(p.stock)} disp.)</option>`).join('')}<option value="__libre" ${sel === '__libre' ? 'selected' : ''}>Otro (sin inventario)…</option>`;
    const itemRow = (it = {}) => `
      <div class="item-row">
        <div>
          <select class="it-prod">${productOpts(it.productId || (it.nombre ? '__libre' : ''))}</select>
          <input class="it-name" placeholder="Descripción" value="${esc(it.productId ? '' : it.nombre || '')}" ${it.productId || !it.nombre ? 'hidden' : ''} style="margin-top:4px">
        </div>
        <input class="it-qty" type="number" min="1" step="1" value="${esc(it.cantidad ?? 1)}" aria-label="Cantidad">
        <input class="it-price" type="number" min="0" step="0.01" value="${esc(it.precio ?? '')}" placeholder="Precio" aria-label="Precio unitario">
        <button type="button" class="icon it-del" title="Quitar">✕</button>
      </div>`;

    openDialog({
      title: isNew ? 'Nuevo pedido' : `Editar pedido ${o.numero}`,
      body: `
        <div class="form-grid">
          ${field('numero', 'Número', o.numero, { required: true })}
          ${field('fecha', 'Fecha', o.fecha, { type: 'date', required: true })}
          ${field('cliente', 'Cliente', o.cliente, { required: true, full: true, attrs: 'list="clientes" autocomplete="off"' })}
          <datalist id="clientes">${[...new Set(db.orders.map((x) => x.cliente))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
          ${field('estado', 'Estado', o.estado, { options: Object.fromEntries(Object.entries(ORDER_STATES).map(([k, v]) => [k, v.label])) })}
          ${field('pago', 'Cobro', o.pago || 'pendiente', { options: Object.fromEntries(Object.entries(PAY_STATES).map(([k, v]) => [k, v.label])) })}
          <div class="full">
            <label>Productos</label>
            <div class="items" id="items">${(o.items.length ? o.items : [{}]).map(itemRow).join('')}</div>
            <button type="button" class="small" id="add-item" style="margin-top:8px">+ Agregar producto</button>
            <div class="total-row"><span>Total</span><span id="o-total">${fmtMoney(orderTotal(o))}</span></div>
          </div>
          ${field('notas', 'Notas', o.notas, { type: 'textarea', full: true })}
        </div>`,
      onOpen: (body) => {
        const box = $('#items', body);
        const recalc = () => {
          let t = 0;
          $$('.item-row', box).forEach((r) => { t += num($('.it-qty', r).value) * num($('.it-price', r).value); });
          $('#o-total', body).textContent = fmtMoney(t);
        };
        box.addEventListener('change', (e) => {
          if (e.target.classList.contains('it-prod')) {
            const r = e.target.closest('.item-row');
            const p = productById(e.target.value);
            $('.it-name', r).hidden = e.target.value !== '__libre';
            if (p) $('.it-price', r).value = num(p.precio);
            recalc();
          }
        });
        box.addEventListener('input', recalc);
        box.addEventListener('click', (e) => {
          if (e.target.classList.contains('it-del')) {
            e.target.closest('.item-row').remove();
            if (!$('.item-row', box)) box.insertAdjacentHTML('beforeend', itemRow());
            recalc();
          }
        });
        $('#add-item', body).onclick = () => { box.insertAdjacentHTML('beforeend', itemRow()); recalc(); };
      },
      onSubmit: (fd, body) => {
        const items = [];
        for (const r of $$('.item-row', body)) {
          const pid = $('.it-prod', r).value;
          const qty = num($('.it-qty', r).value);
          const price = num($('.it-price', r).value);
          if (!pid) continue;
          if (qty <= 0) return 'La cantidad debe ser mayor que cero.';
          if (pid === '__libre') {
            const n = $('.it-name', r).value.trim();
            if (!n) return 'Escribe la descripción del producto libre.';
            items.push({ productId: null, nombre: n, cantidad: qty, precio: price });
          } else {
            const p = productById(pid);
            items.push({ productId: pid, nombre: p ? p.nombre : 'Producto', cantidad: qty, precio: price });
          }
        }
        if (!items.length) return 'Agrega al menos un producto.';
        if (db.orders.some((x) => x !== order && x.numero === fd.numero.trim())) return 'Ya existe un pedido con ese número.';
        const next = { ...o, numero: fd.numero.trim(), fecha: fd.fecha, cliente: fd.cliente.trim(), estado: fd.estado, pago: fd.pago, notas: fd.notas.trim(), items };
        const err = applyStock(order, next, true);
        if (err) return err;
        applyStock(order, next);
        if (isNew) { next.id = uid(); db.orders.push(next); db.seq++; toast('Pedido creado'); }
        else { Object.assign(order, next); toast('Pedido actualizado'); }
      },
    });
  }

  // ----- Inventario -----
  function renderInventario() {
    const f = filters.inventario;
    const q = norm(f.q);
    const cats = [...new Set(db.products.map((p) => p.categoria).filter(Boolean))].sort();
    let rows = db.products.filter((p) =>
      (!q || norm(`${p.nombre} ${p.sku} ${p.categoria}`).includes(q)) &&
      (!f.cat || p.categoria === f.cat) &&
      (!f.bajo || isLow(p)));
    if (!sortState.inventario) sortState.inventario = { key: 'nombre', dir: 1 };
    rows = sortRows('inventario', rows, {
      sku: (p) => p.sku || '', nombre: (p) => p.nombre, categoria: (p) => p.categoria || '', stock: (p) => num(p.stock), minimo: (p) => num(p.minimo), costo: (p) => num(p.costo), precio: (p) => num(p.precio), valor: (p) => num(p.stock) * num(p.costo),
    });
    currentCsv = { name: 'inventario', rows: [['SKU', 'Producto', 'Categoría', 'Stock', 'Mínimo', 'Costo', 'Precio', 'Valor en stock'],
      ...rows.map((p) => [p.sku, p.nombre, p.categoria, p.stock, p.minimo, num(p.costo).toFixed(2), num(p.precio).toFixed(2), (num(p.stock) * num(p.costo)).toFixed(2)])] };

    $('#app').innerHTML = `
      <div class="page-head"><h1>Inventario</h1><button class="primary" id="new-prod">+ Nuevo producto</button></div>
      <div class="toolbar">
        <input type="search" placeholder="Buscar por nombre, SKU o categoría…" data-filter="q" value="${esc(f.q)}">
        <select data-filter="cat"><option value="">Todas las categorías</option>${cats.map((c) => `<option ${f.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <select data-filter="bajo"><option value="">Todo el stock</option><option value="1" ${f.bajo ? 'selected' : ''}>Solo stock bajo</option></select>
      </div>
      <div class="table-wrap"><table>
        <thead><tr>${th('inventario', 'sku', 'SKU')}${th('inventario', 'nombre', 'Producto')}${th('inventario', 'categoria', 'Categoría')}${th('inventario', 'stock', 'Stock', 'num')}${th('inventario', 'minimo', 'Mínimo', 'num')}${th('inventario', 'costo', 'Costo', 'num')}${th('inventario', 'precio', 'Precio', 'num')}${th('inventario', 'valor', 'Valor', 'num')}<th class="nosort"></th></tr></thead>
        <tbody>${rows.length ? rows.map((p) => `
          <tr data-id="${p.id}">
            <td class="muted">${esc(p.sku || '—')}</td>
            <td><b>${esc(p.nombre)}</b></td>
            <td>${esc(p.categoria || '—')}</td>
            <td class="num">${isLow(p) ? badge(fmtNum(p.stock), num(p.stock) <= 0 ? 'bad' : 'warn') : fmtNum(p.stock)}</td>
            <td class="num muted">${fmtNum(p.minimo)}</td>
            <td class="num">${fmtMoney(p.costo)}</td>
            <td class="num">${fmtMoney(p.precio)}</td>
            <td class="num">${fmtMoney(num(p.stock) * num(p.costo))}</td>
            <td class="row-actions"><button class="small" data-act="adj" title="Entrada o salida de stock">± Stock</button><button class="icon" data-act="edit" title="Editar">✎</button><button class="icon" data-act="del" title="Eliminar">🗑</button></td>
          </tr>`).join('') : `<tr><td colspan="9" class="empty">${db.products.length ? 'Ningún producto coincide con el filtro.' : 'Aún no hay productos. Agrega el primero con “Nuevo producto”.'}</td></tr>`}
        </tbody>
      </table></div>`;

    $('#new-prod').onclick = () => productForm();
    bindSort('inventario'); bindFilters('inventario');
    $$('#app tbody tr[data-id]').forEach((tr) => {
      const p = productById(tr.dataset.id);
      $('[data-act="edit"]', tr).onclick = () => productForm(p);
      $('[data-act="adj"]', tr).onclick = () => stockForm(p);
      $('[data-act="del"]', tr).onclick = () => confirmDialog('Eliminar producto', `¿Eliminar "${p.nombre}"? Los pedidos existentes conservarán su descripción.`, () => {
        db.products = db.products.filter((x) => x !== p);
        for (const o of db.orders) for (const it of o.items) if (it.productId === p.id) it.productId = null;
        toast('Producto eliminado');
      });
    });
  }

  function productForm(prod) {
    const p = prod || { sku: '', nombre: '', categoria: '', stock: 0, minimo: 0, costo: 0, precio: 0 };
    const cats = [...new Set(db.products.map((x) => x.categoria).filter(Boolean))];
    openDialog({
      title: prod ? 'Editar producto' : 'Nuevo producto',
      body: `<div class="form-grid">
        ${field('nombre', 'Nombre', p.nombre, { required: true, full: true })}
        ${field('sku', 'SKU / código', p.sku)}
        ${field('categoria', 'Categoría', p.categoria, { attrs: 'list="cats" autocomplete="off"' })}
        <datalist id="cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
        ${field('stock', 'Stock actual', p.stock, { type: 'number', attrs: 'min="0" step="1"' })}
        ${field('minimo', 'Stock mínimo (alerta)', p.minimo, { type: 'number', attrs: 'min="0" step="1"' })}
        ${field('costo', 'Costo unitario', p.costo, { type: 'number', attrs: 'min="0" step="0.01"' })}
        ${field('precio', 'Precio de venta', p.precio, { type: 'number', attrs: 'min="0" step="0.01"' })}
      </div>`,
      onSubmit: (fd) => {
        const sku = fd.sku.trim();
        if (sku && db.products.some((x) => x !== prod && (x.sku || '').toLowerCase() === sku.toLowerCase())) return 'Ya existe un producto con ese SKU.';
        if (num(fd.stock) < 0) return 'El stock no puede ser negativo.';
        const next = { nombre: fd.nombre.trim(), sku, categoria: fd.categoria.trim(), stock: num(fd.stock), minimo: num(fd.minimo), costo: num(fd.costo), precio: num(fd.precio) };
        if (prod) {
          Object.assign(prod, next);
          for (const o of db.orders) for (const it of o.items) if (it.productId === prod.id) it.nombre = prod.nombre;
          toast('Producto actualizado');
        } else { db.products.push({ id: uid(), ...next }); toast('Producto creado'); }
      },
    });
  }

  function stockForm(p) {
    openDialog({
      title: `Ajustar stock · ${p.nombre}`,
      ok: 'Aplicar',
      body: `<p class="muted">Stock actual: <b>${fmtNum(p.stock)}</b></p><div class="form-grid">
        ${field('tipo', 'Movimiento', 'entrada', { options: { entrada: 'Entrada (compra / reposición)', salida: 'Salida (merma / ajuste)' } })}
        ${field('cantidad', 'Cantidad', '', { type: 'number', required: true, attrs: 'min="1" step="1"' })}
      </div>`,
      onSubmit: (fd) => {
        const q = num(fd.cantidad);
        if (q <= 0) return 'Indica una cantidad mayor que cero.';
        const next = num(p.stock) + (fd.tipo === 'entrada' ? q : -q);
        if (next < 0) return 'El stock no puede quedar negativo.';
        p.stock = next; toast(`Stock de ${p.nombre}: ${fmtNum(next)}`);
      },
    });
  }

  // ----- Tareas (compartidas y cifradas en GitHub) -----
  // Administrador: ve y edita todas. Asesor: ve, crea y edita las suyas. Lector: ve todas, sin editar.
  const PA = () => window.PotentaAuth;
  const yo = () => PA().sesion()?.usuario || '';
  const mismo = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

  // Avisos: tareas asignadas a mí que todavía no vi en este navegador
  const VKEY = () => `potenta-vistas|${yo().toLowerCase()}`;
  function vistas() { try { return JSON.parse(localStorage.getItem(VKEY()) || '[]'); } catch { return []; } }
  function marcarVistas(ids) { if (!ids.length) return; try { localStorage.setItem(VKEY(), JSON.stringify([...new Set([...vistas(), ...ids])].slice(-1000))); } catch {} }
  function tareasNuevas() { const v = new Set(vistas()); return PA().tareas().filter((t) => mismo(t.responsable, yo()) && t.estado !== 'hecho' && !v.has(t.id)); }
  function actualizarAviso() {
    const n = tareasNuevas().length, a = $('#tabs a[data-view="tareas"]');
    if (a) a.innerHTML = `Tareas${n ? ` <span class="tab-count" title="${n} nueva${n > 1 ? 's' : ''}">${n}</span>` : ''}`;
  }
  function avisoTareas() {
    const nuevas = tareasNuevas();
    if (!nuevas.length) return '';
    return `<div class="card alerta">
      <div><h2>🔔 Tienes ${nuevas.length === 1 ? 'una tarea nueva' : `${nuevas.length} tareas nuevas`}</h2>
        <ul>${nuevas.slice(0, 5).map((t) => `<li><b>${esc(t.titulo)}</b>${t.vence ? ` <span class="muted">· vence ${esc(fmtDate(t.vence))}</span>` : ''}${t.creadoPor ? ` <span class="muted">· de ${esc(t.creadoPor)}</span>` : ''}</li>`).join('')}${nuevas.length > 5 ? `<li class="muted">y ${nuevas.length - 5} más…</li>` : ''}</ul></div>
      <a class="btn" href="#tareas">Ver mis tareas →</a>
    </div>`;
  }

  let publicandoTareas = false;
  // cambiar(lista) → lista nueva. Si alguien guardó al mismo tiempo, se reaplica sobre lo más reciente.
  async function guardarTareas(cambiar, mensaje, ok) {
    if (!puedeCrearTareas()) { toast('Tu usuario solo puede ver las tareas.'); return false; }
    if (!PA().tareasActivas() && !PA().token()) { toast('Falta el token de GitHub: pégalo en Menú → Usuarios.'); return false; }
    publicandoTareas = true; render();
    try { await PA().guardarTareas(cambiar, mensaje, PA().token()); toast(ok); return true; }
    catch (e) { toast(`No se pudo guardar: ${e.message}`); return false; }
    finally { publicandoTareas = false; render(); }
  }
  const puedeCrearTareas = () => PA().esAdmin() || (PA().esAsesor() && PA().tareasActivas());

  function renderTareas() {
    const f = filters.tareas;
    const q = norm(f.q);
    const A = PA(), admin = A.esAdmin(), asesor = A.esAsesor(), puede = puedeCrearTareas() && !publicandoTareas;
    const todas = A.tareas();
    const people = personas();
    const rows = todas.filter((t) =>
      (!q || norm(`${t.titulo} ${t.descripcion} ${t.responsable}`).includes(q)) &&
      (!f.resp || t.responsable === f.resp) &&
      (!f.prio || t.prioridad === f.prio));
    const prioOrder = { alta: 0, media: 1, baja: 2 };
    rows.sort((a, b) => (prioOrder[a.prioridad] ?? 3) - (prioOrder[b.prioridad] ?? 3) || (a.vence || '9999').localeCompare(b.vence || '9999'));
    currentCsv = { name: 'tareas', rows: [['Tarea', 'Descripción', 'Responsable', 'Estado', 'Prioridad', 'Vence'],
      ...rows.map((t) => [t.titulo, t.descripcion, t.responsable, TASK_STATES[t.estado], PRIORITIES[t.prioridad]?.label, t.vence])] };
    const nuevas = new Set(tareasNuevas().map((t) => t.id));
    const locales = admin ? (db?.tasks || []) : [];

    $('#app').innerHTML = `
      <div class="page-head"><h1>${asesor ? 'Mis tareas' : 'Tareas'}</h1>
        ${puedeCrearTareas() ? `<span>${publicandoTareas ? '<span class="muted">Guardando…</span> ' : ''}<button class="primary" id="new-task" ${puede ? '' : 'disabled'}>+ Nueva tarea</button></span>` : ''}</div>
      ${locales.length ? `<div class="card alerta"><div><h2>Tareas guardadas solo en este navegador</h2><p class="muted" style="margin:0">Hay ${locales.length} tarea${locales.length > 1 ? 's' : ''} de antes de que las tareas fueran compartidas. Publícalas para que el equipo las vea.</p></div>
        <span class="toolbar" style="margin:0"><button class="primary" id="t-migrar" ${puede ? '' : 'disabled'}>Publicarlas</button><button id="t-descartar" ${puede ? '' : 'disabled'}>Descartar</button></span></div>` : ''}
      <div class="toolbar">
        <input type="search" placeholder="Buscar tareas…" data-filter="q" value="${esc(f.q)}">
        ${asesor ? '' : `<select data-filter="resp"><option value="">Todos los responsables</option>${people.map((r) => `<option ${f.resp === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>`}
        <select data-filter="prio"><option value="">Todas las prioridades</option>${Object.entries(PRIORITIES).map(([k, v]) => `<option value="${k}" ${f.prio === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
      </div>
      <p class="muted" style="margin-top:0">${admin ? 'Arrastra las tarjetas entre columnas para cambiar su estado. Cada cambio se guarda para el equipo; la persona asignada verá un aviso en menos de un minuto.'
        : asesor ? (A.tareasActivas() ? 'Tus tareas: puedes crearlas, editarlas y moverlas entre columnas. Los cambios los ve el administrador.' : 'Estas son las tareas asignadas a ti. El administrador aún no activó la edición para todos.')
        : 'Puedes ver todas las tareas. Solo los administradores y cada asesor (con las suyas) pueden modificarlas.'}</p>
      <div class="board">${Object.entries(TASK_STATES).map(([k, label]) => {
        const list = rows.filter((t) => t.estado === k);
        return `<section class="col" data-state="${k}"><h3><span>${label}</span><span>${list.length}</span></h3>${list.map((t) => taskCard(t, puede && A.puedeEditarTarea(t), nuevas.has(t.id), admin)).join('') || ''}</section>`;
      }).join('')}</div>`;

    bindFilters('tareas');
    marcarVistas([...nuevas]); // ya las vio: el aviso desaparece la próxima vez
    if (nuevas.size) actualizarAviso();
    if (!puedeCrearTareas()) return;
    $('#new-task').onclick = () => taskForm();
    const mig = $('#t-migrar');
    if (mig) {
      mig.onclick = async () => {
        const extra = locales.map((t) => ({ ...t, id: t.id || uid(), creado: t.creado || new Date().toISOString(), creadoPor: t.creadoPor || yo() }));
        if (await guardarTareas((l) => [...l, ...extra], `Publica ${locales.length} tareas`, 'Tareas publicadas para el equipo')) { db.tasks = []; save(); render(); }
      };
      $('#t-descartar').onclick = () => confirmDialog('Descartar tareas locales', `Se borrarán ${locales.length} tareas guardadas solo en este navegador.`, () => { db.tasks = []; }, 'Descartar');
    }
    if (!puede) return;
    $$('.task').forEach((el) => {
      const t = todas.find((x) => x.id === el.dataset.id);
      if (!A.puedeEditarTarea(t)) return;
      el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; });
      $('[data-act="edit"]', el).onclick = () => taskForm(t);
      const del = $('[data-act="del"]', el);
      if (del) del.onclick = () => confirmDialog('Eliminar tarea', `¿Eliminar "${t.titulo}"? Esta acción no se puede deshacer.`, () => {
        guardarTareas((l) => l.filter((x) => x.id !== t.id), `Elimina tarea: ${t.titulo}`, 'Tarea eliminada');
      });
      $('[data-act="move"]', el).onchange = (e) => mover(t, e.target.value);
    });
    $$('.col').forEach((col) => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drop'); });
      col.addEventListener('dragleave', () => col.classList.remove('drop'));
      col.addEventListener('drop', (e) => {
        e.preventDefault(); col.classList.remove('drop');
        const t = todas.find((x) => x.id === e.dataTransfer.getData('text/plain'));
        if (t && t.estado !== col.dataset.state && A.puedeEditarTarea(t)) mover(t, col.dataset.state);
      });
    });
  }
  function mover(t, estado) {
    guardarTareas((l) => l.map((x) => (x.id === t.id ? { ...x, estado } : x)), `Tarea "${t.titulo}" → ${TASK_STATES[estado]}`, `Movida a ${TASK_STATES[estado]}`);
  }

  function taskCard(t, puede, nueva, borrar) {
    const overdue = t.estado !== 'hecho' && t.vence && t.vence < today();
    const pr = PRIORITIES[t.prioridad] || PRIORITIES.media;
    return `<article class="task ${overdue ? 'overdue' : ''} ${nueva ? 'nueva' : ''} ${puede ? '' : 'solo-ver'}" ${puede ? 'draggable="true"' : ''} data-id="${esc(t.id)}">
      <div class="t">${nueva ? '<span class="badge info">Nueva</span> ' : ''}${esc(t.titulo)}</div>
      ${t.descripcion ? `<div class="muted" style="font-size:.85rem;margin-bottom:6px">${esc(t.descripcion)}</div>` : ''}
      <div class="meta">${badge(pr.label, pr.cls)}${t.vence ? badge((overdue ? 'Vencida · ' : '') + fmtDate(t.vence), overdue ? 'bad' : '') : ''}</div>
      <div class="foot-row">
        <span class="muted" style="font-size:.85rem">👤 ${esc(t.responsable || 'Sin asignar')}</span>
        ${puede ? `<select class="status" data-act="move" aria-label="Mover a">${Object.entries(TASK_STATES).map(([k, v]) => `<option value="${k}" ${t.estado === k ? 'selected' : ''}>${v}</option>`).join('')}</select>` : ''}
      </div>
      ${puede ? `<div class="task-acts">
        <button class="small" data-act="edit" title="Editar esta tarea">✎ Editar</button>
        ${borrar ? '<button class="small danger" data-act="del" title="Eliminar esta tarea">🗑 Eliminar</button>' : ''}
      </div>` : ''}
    </article>`;
  }

  // Responsables: los usuarios de la app (Menú → Usuarios) más los ya usados en tareas anteriores
  function personas(extra) {
    const cuentas = PA().cuentas().map((c) => c.usuario);
    return [...new Set([...cuentas, ...PA().tareas().map((x) => x.responsable), extra].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  }

  function taskForm(task) {
    const asesor = PA().esAsesor();
    const t = task || { titulo: '', descripcion: '', responsable: asesor ? yo() : '', estado: 'pendiente', prioridad: 'media', vence: '' };
    // El asesor solo se asigna tareas a sí mismo
    const opcResp = asesor ? { [yo()]: yo() } : { '': 'Sin asignar', ...Object.fromEntries(personas(t.responsable).map((p) => [p, p])) };
    openDialog({
      title: task ? 'Editar tarea' : 'Nueva tarea',
      ok: 'Guardar',
      body: `<div class="form-grid">
        ${field('titulo', 'Título', t.titulo, { required: true, full: true })}
        ${field('descripcion', 'Descripción', t.descripcion, { type: 'textarea', full: true })}
        ${field('responsable', 'Responsable', t.responsable, { options: opcResp })}
        ${field('vence', 'Fecha límite', t.vence, { type: 'date' })}
        ${field('estado', 'Estado', t.estado, { options: TASK_STATES })}
        ${field('prioridad', 'Prioridad', t.prioridad, { options: Object.fromEntries(Object.entries(PRIORITIES).map(([k, v]) => [k, v.label])) })}
      </div>`,
      onSubmit: (fd) => {
        const next = { titulo: fd.titulo.trim(), descripcion: fd.descripcion.trim(), responsable: fd.responsable.trim(), vence: fd.vence, estado: fd.estado, prioridad: fd.prioridad };
        if (!next.titulo) return 'El título es obligatorio.';
        const para = next.responsable ? ` para ${next.responsable}` : '';
        if (task) {
          // Si se reasigna a otra persona, cuenta como tarea nueva para ella (nuevo id → nuevo aviso)
          const reasignada = !mismo(task.responsable, next.responsable) && next.responsable;
          const nuevoId = reasignada ? uid() : task.id;
          // Solo los campos que se cambiaron en el formulario: así no se pisa lo que otra persona
          // haya cambiado mientras tanto (p. ej. el asesor movió la tarea a "En progreso")
          const cambios = Object.fromEntries(Object.entries(next).filter(([k, v]) => String(task[k] ?? '') !== String(v ?? '')));
          guardarTareas((l) => l.map((x) => (x.id === task.id ? { ...x, ...cambios, id: nuevoId, ...(reasignada ? { creadoPor: yo() } : {}) } : x)),
            `Edita tarea${para}: ${next.titulo}`, 'Tarea actualizada');
        } else {
          const nueva = { id: uid(), ...next, creado: new Date().toISOString(), creadoPor: yo() };
          if (mismo(next.responsable, yo())) marcarVistas([nueva.id]); // la creé yo: no es "nueva" para mí
          guardarTareas((l) => [...l, nueva], `Asigna tarea${para}: ${next.titulo}`,
            next.responsable && !mismo(next.responsable, yo()) ? `Tarea asignada a ${next.responsable}` : 'Tarea creada');
        }
      },
    });
  }

  // ---------- Menú de datos ----------
  const menu = $('#menu');
  $('#btn-menu').onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; };
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) menu.hidden = true; });
  menu.addEventListener('click', (e) => {
    const act = e.target.dataset.act; if (!act) return;
    menu.hidden = true;
    if (act === 'export') {
      downloadFile(`potenta-respaldo-${today()}.json`, JSON.stringify(db || empty(), null, 2), 'application/json');
      toast('Respaldo descargado');
    } else if (act === 'import') {
      $('#file-import').click();
    } else if (act === 'usuarios') {
      location.hash = '#usuarios';
    } else if (act === 'salir') {
      window.PotentaAuth.salir(); location.hash = ''; render(); toast('Sesión cerrada');
    } else if (act === 'excel-comercial') {
      location.hash = '#importar';
    } else if (act === 'csv') {
      if (!currentCsv) return toast('Abre Pedidos, Inventario o Tareas para exportar su tabla.');
      downloadFile(`potenta-${currentCsv.name}-${today()}.csv`, toCsv(currentCsv.rows), 'text/csv;charset=utf-8');
    } else if (act === 'demo') {
      confirmDialog('Cargar datos de ejemplo', 'Esto reemplazará los datos actuales por datos de ejemplo. Exporta un respaldo antes si quieres conservarlos.', () => { db = demoData(); toast('Datos de ejemplo cargados'); }, 'Reemplazar');
    } else if (act === 'reset') {
      confirmDialog('Borrar todos los datos', 'Se eliminarán todos los pedidos, productos y tareas de este navegador. Esta acción no se puede deshacer.', () => { db = empty(); toast('Datos borrados'); }, 'Borrar todo');
    }
  });
  $('#file-import').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const data = validate(JSON.parse(await file.text()));
      db = data; save(); render(); toast('Respaldo importado');
    } catch { toast('El archivo no es un respaldo válido de Potenta.'); }
  });

  // Tema
  const THEME_KEY = 'potenta-theme';
  try { const th = localStorage.getItem(THEME_KEY); if (th) document.documentElement.dataset.theme = th; } catch {}
  $('#btn-theme').onclick = () => {
    const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch {}
  };

  // Sincroniza si se edita en otra pestaña
  window.addEventListener('storage', (e) => { if (e.key === KEY) { db = load(); render(); } });

  // ---------- Datos de ejemplo ----------
  function demoData() {
    const d = empty();
    const P = (nombre, sku, categoria, stock, minimo, costo, precio) => { const p = { id: uid(), nombre, sku, categoria, stock, minimo, costo, precio }; d.products.push(p); return p; };
    const ps = [
      P('Taladro percutor 750W', 'HER-001', 'Herramientas', 18, 5, 42, 69.9),
      P('Juego de destornilladores x12', 'HER-002', 'Herramientas', 40, 10, 8.5, 17.5),
      P('Cable eléctrico 2.5mm (100 m)', 'ELE-010', 'Eléctrico', 6, 8, 38, 59),
      P('Interruptor doble', 'ELE-011', 'Eléctrico', 120, 30, 1.9, 4.5),
      P('Pintura látex blanca 4L', 'PIN-100', 'Pinturas', 3, 6, 14, 24.9),
      P('Rodillo profesional 9"', 'PIN-101', 'Pinturas', 25, 8, 3.2, 7.9),
      P('Guantes de seguridad', 'SEG-200', 'Seguridad', 60, 20, 1.5, 3.9),
      P('Casco de obra', 'SEG-201', 'Seguridad', 0, 5, 6, 12.5),
    ];
    const clientes = ['Constructora Andina', 'Ferretería El Puente', 'María López', 'Obras del Valle', 'Inmobiliaria Sur'];
    const states = ['entregado', 'entregado', 'entregado', 'enviado', 'proceso', 'pendiente', 'cancelado'];
    const now = new Date();
    let n = 0;
    for (let m = 5; m >= 0; m--) {
      const count = 3 + ((m * 7) % 4);
      for (let k = 0; k < count; k++) {
        const day = Math.min(28, 2 + k * 6 + (m % 3));
        const date = new Date(now.getFullYear(), now.getMonth() - m, day);
        if (date > now) continue;
        const items = [];
        const a = ps[(n * 3) % ps.length], b = ps[(n * 5 + 2) % ps.length];
        items.push({ productId: a.id, nombre: a.nombre, cantidad: 1 + (n % 4), precio: a.precio });
        if (n % 2 === 0 && b !== a) items.push({ productId: b.id, nombre: b.nombre, cantidad: 2 + (n % 3), precio: b.precio });
        const estado = m > 0 ? (n % 9 === 4 ? 'cancelado' : 'entregado') : states[n % states.length];
        n++;
        d.orders.push({
          id: uid(), numero: `P-${String(n).padStart(4, '0')}`, fecha: date.toISOString().slice(0, 10),
          cliente: clientes[n % clientes.length], estado, pago: estado === 'entregado' && n % 5 !== 0 ? 'pagado' : 'pendiente',
          items, notas: '',
        });
      }
    }
    d.seq = n + 1;
    const addDays = (x) => { const t = new Date(); t.setDate(t.getDate() + x); return t.toISOString().slice(0, 10); };
    const T = (titulo, responsable, estado, prioridad, vence, descripcion = '') => d.tasks.push({ id: uid(), titulo, descripcion, responsable, estado, prioridad, vence });
    T('Reponer pintura látex', 'Carlos', 'pendiente', 'alta', addDays(2), 'Pedir 20 unidades al proveedor.');
    T('Pedir cascos de obra', 'Carlos', 'progreso', 'alta', addDays(-1));
    T('Cotización Constructora Andina', 'Ana', 'revision', 'media', addDays(4), 'Herramientas para nueva obra.');
    T('Inventario físico de bodega', 'Luis', 'pendiente', 'media', addDays(10));
    T('Actualizar lista de precios', 'Ana', 'progreso', 'baja', addDays(7));
    T('Cobrar facturas pendientes', 'Sofía', 'pendiente', 'alta', addDays(1));
    T('Capacitación de seguridad', 'Luis', 'hecho', 'baja', addDays(-5));
    return d;
  }

  // Menú de sesión: usuario actual y opciones de administrador
  function actualizarMenuSesion() {
    const A = window.PotentaAuth, s = A.sesion();
    $('#menu-usuario').textContent = s ? `${s.usuario} · ${{ admin: 'Administrador', lector: 'Lector', asesor: `Asesor (${s.asesor})` }[s.rol] || s.rol}` : '';
    $$('#menu [data-admin]').forEach((el) => { el.hidden = !A.esAdmin(); });
    $$('#menu [data-local]').forEach((el) => { el.hidden = A.esAsesor(); });
    $$('#tabs a[data-view="pedidos"], #tabs a[data-view="inventario"]').forEach((el) => { el.hidden = A.esAsesor(); });
  }

  window.openDialog = openDialog;
  window.addEventListener('hashchange', render);
  $('#app').innerHTML = '<p class="muted" style="margin-top:32px">Cargando…</p>';
  window.PotentaAuth.restaurar().finally(render);
  let ultimoRefresco = Date.now();
  async function refrescar() {
    if (document.hidden || publicandoTareas || dlg.open || Date.now() - ultimoRefresco < 20000) return;
    ultimoRefresco = Date.now();
    if (await window.PotentaAuth.refrescar()) render();
  }
  document.addEventListener('visibilitychange', refrescar);
  setInterval(refrescar, 40000); // revisa novedades cada 40 s: los cambios llegan en menos de un minuto
})();
