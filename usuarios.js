/* Potenta · Administración de usuarios (solo administradores) */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ROLES = { admin: 'Administrador', lector: 'Lector', asesor: 'Asesor' };
  const ORDEN = { admin: 0, lector: 1, asesor: 2 };
  let msg = '';

  function render(root) {
    const A = window.PotentaAuth;
    if (!A.esAdmin()) {
      root.innerHTML = '<div class="page-head"><h1>Usuarios</h1></div><p class="muted">Solo un administrador puede gestionar usuarios.</p>';
      return;
    }
    const yo = A.sesion().usuario.toLowerCase();
    const cs = A.cuentas().sort((a, b) => (ORDEN[a.rol] - ORDEN[b.rol]) || a.usuario.localeCompare(b.usuario, 'es'));
    const asesores = A.asesoresSAP();
    const optsAsesor = (sel) => `<option value="">Elige el asesor de SAP…</option>${asesores.map((x) => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;
    root.innerHTML = `
      <div class="page-head"><h1>Usuarios</h1><span class="muted">${cs.length} con acceso</span></div>
      <div class="card" style="margin-bottom:16px">
        <h2>Quién tiene acceso</h2>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Usuario</th><th class="nosort">Rol</th><th class="nosort">Ve los datos de</th><th class="nosort">Desde</th><th class="nosort"></th></tr></thead>
          <tbody>${cs.map((c) => `<tr data-u="${esc(c.usuario)}">
            <td><b>${esc(c.usuario)}</b>${c.usuario.toLowerCase() === yo ? ' <span class="muted">(tú)</span>' : ''}</td>
            <td><select data-rol ${c.usuario.toLowerCase() === yo ? 'disabled title="No puedes cambiar tu propio rol"' : ''}>${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${c.rol === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
            <td>${c.rol === 'asesor' ? `<select data-asesor>${optsAsesor(c.asesor)}</select>` : '<span class="muted">Toda la empresa</span>'}</td>
            <td class="muted">${esc(c.creado || '—')}</td>
            <td class="row-actions"><button class="small" data-reset>Cambiar contraseña</button> ${c.usuario.toLowerCase() === yo ? '' : '<button class="small danger" data-del>Quitar acceso</button>'}</td>
          </tr>`).join('')}</tbody>
        </table></div>
        <p class="muted" style="font-size:.85rem;margin:10px 0 0"><b>Administrador:</b> ve todo, actualiza datos desde Excel, gestiona usuarios y asigna tareas. <b>Lector:</b> consulta todo. <b>Asesor:</b> solo ve sus propias ventas, metas, cotizaciones, clientes y tareas; sus datos van cifrados aparte, así que no puede ver los de los demás.</p>
      </div>

      <form class="card" id="u-alta" style="margin-bottom:16px">
        <h2>Agregar usuario</h2>
        <div class="form-grid">
          <div><label for="u-nombre">Usuario</label><input id="u-nombre" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="p. ej. ivette.osorio"></div>
          <div><label for="u-rol">Rol</label><select id="u-rol">${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${k === 'asesor' ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div id="u-asesor-box"><label for="u-asesor">Asesor de SAP</label><select id="u-asesor">${optsAsesor('')}</select></div>
          <div><label for="u-clave">Contraseña</label><input id="u-clave" type="password" required minlength="8" autocomplete="new-password"></div>
          <div><label for="u-clave2">Repetir contraseña</label><input id="u-clave2" type="password" required minlength="8" autocomplete="new-password"></div>
        </div>
        <button class="primary" type="submit" style="margin-top:12px">Agregar y publicar</button>
      </form>

      <div class="card" style="margin-bottom:16px" id="u-tareas">
        <h2>Tareas: edición para todos ${A.tareasActivas() ? '<span class="badge ok">Activada</span>' : '<span class="badge warn">Sin activar</span>'}</h2>
        <p class="muted" style="margin-top:0">${A.tareasActivas()
          ? `Las tareas se guardan cifradas en <b>${esc(A.repoTareas.owner)}/${esc(A.repoTareas.repo)}</b>. Los asesores crean y editan las suyas; los lectores solo las ven. Si cambias el token, pega el nuevo aquí.`
          : `Para que los asesores puedan editar sus tareas: 1) en GitHub crea el repositorio <b>${esc(A.repoTareas.repo)}</b> en <b>${esc(A.repoTareas.owner)}</b> (privado, marca "Add a README file"); 2) crea un token <i>fine-grained</i> con acceso <b>solo</b> a ese repositorio y permiso <b>Contents: Read and write</b>; 3) pégalo aquí. Ese token solo sirve para las tareas: no puede tocar la app ni los datos comerciales.`}</p>
        <div class="toolbar" style="margin:0"><input type="password" id="u-ttoken" placeholder="github_pat_… (token del repositorio de tareas)" autocomplete="off" style="flex:1">
          <button class="primary" id="u-tact">${A.tareasActivas() ? 'Cambiar token' : 'Activar'}</button></div>
      </div>

      <div class="card">
        <h2>Token de GitHub</h2>
        <p class="muted" style="margin-top:0">Los cambios de usuarios se publican en GitHub. Usa el mismo token del importador de Excel; se guarda solo en este navegador.</p>
        <input type="password" id="u-token" value="${esc(A.token())}" placeholder="github_pat_…" autocomplete="off">
        <p id="u-msg" class="${msg.startsWith('✔') ? 'ok-msg' : 'form-error'}" ${msg ? '' : 'hidden'}>${esc(msg)}</p>
      </div>`;

    const token = () => $('#u-token', root).value.trim();
    const aviso = (t) => { msg = t; const p = $('#u-msg', root); p.textContent = t; p.hidden = !t; p.className = t.startsWith('✔') ? 'ok-msg' : 'form-error'; p.scrollIntoView({ block: 'nearest' }); };
    const ejecutar = async (cambios, mensaje, ok, btn) => {
      const txt = btn?.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Publicando…'; }
      try { await A.publicar(cambios, mensaje, token()); msg = `✔ ${ok} Los demás lo verán en 1 a 10 minutos.`; render(root); }
      catch (e) { aviso(`No se pudo publicar: ${e.message}`); if (btn) { btn.disabled = false; btn.textContent = txt; } }
    };
    const validar = (u, c1, c2) => {
      if (!/^[a-zA-Z0-9._@-]{3,40}$/.test(u)) return 'El usuario debe tener de 3 a 40 caracteres: letras, números, punto, guion o @ (sin espacios).';
      if (c1.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
      if (c1 !== c2) return 'Las contraseñas no coinciden.';
      return '';
    };

    $('#u-tact', root).onclick = async (e) => {
      const tt = $('#u-ttoken', root).value.trim(), btn = e.currentTarget;
      if (!tt) return aviso('Pega el token del repositorio de tareas.');
      if (!token()) return aviso('Pega también abajo el token de GitHub del repositorio principal.');
      btn.disabled = true; btn.textContent = 'Comprobando…';
      try { await A.configurarTareas(tt, token()); msg = '✔ Edición de tareas activada: los asesores ya pueden crear y editar las suyas.'; render(root); }
      catch (ex) { aviso(`No se pudo activar: ${ex.message}`); btn.disabled = false; btn.textContent = A.tareasActivas() ? 'Cambiar token' : 'Activar'; }
    };
    $('#u-alta', root).onsubmit = (e) => {
      e.preventDefault();
      const u = $('#u-nombre', root).value.trim(), c1 = $('#u-clave', root).value, c2 = $('#u-clave2', root).value, rol = $('#u-rol', root).value;
      const asesor = rol === 'asesor' ? $('#u-asesor', root).value : undefined;
      const err = validar(u, c1, c2); if (err) return aviso(err);
      if (rol === 'asesor' && !asesor) return aviso('Elige a qué asesor de SAP corresponde este usuario.');
      if (A.cuentas().some((c) => c.usuario.toLowerCase() === u.toLowerCase())) return aviso('Ese usuario ya existe. Usa "Cambiar contraseña" si quieres restablecerla.');
      ejecutar({ altas: [{ usuario: u, clave: c1, rol, asesor }] }, `Agrega usuario ${u}`, `Usuario "${u}" agregado.`, e.submitter);
    };
    const verAsesor = () => { $('#u-asesor-box', root).hidden = $('#u-rol', root).value !== 'asesor'; };
    $('#u-rol', root).onchange = verAsesor; verAsesor();
    $$('tr[data-u]', root).forEach((tr) => {
      const u = tr.dataset.u;
      const rol = $('[data-rol]', tr);
      const antes = A.cuentas().find((c) => c.usuario === u);
      rol.onchange = () => {
        const nuevo = rol.value;
        if ((antes.rol === 'asesor') === (nuevo === 'asesor')) {
          return ejecutar({ altas: [{ usuario: u, rol: nuevo }] }, `Cambia rol de ${u}`, `Rol de "${u}" actualizado.`);
        }
        // Cambia la llave que abre sus datos: hace falta una contraseña nueva
        rol.value = antes.rol;
        window.openDialog({
          title: `Cambiar a ${ROLES[nuevo]}: ${u}`,
          ok: 'Guardar y publicar',
          body: `<p class="muted" style="margin-top:0">${nuevo === 'asesor' ? 'Desde ahora solo verá sus propios datos.' : 'Desde ahora verá los datos de toda la empresa.'} Por seguridad, este cambio requiere definir una contraseña nueva para el usuario.</p>
            <div class="form-grid">
              ${nuevo === 'asesor' ? `<div class="full"><label for="ra">Asesor de SAP</label><select id="ra" name="asesor" required>${optsAsesor(antes.asesor)}</select></div>` : ''}
              <div><label for="r1">Nueva contraseña</label><input id="r1" name="c1" type="password" required minlength="8" autocomplete="new-password"></div>
              <div><label for="r2">Repetir</label><input id="r2" name="c2" type="password" required minlength="8" autocomplete="new-password"></div>
            </div>`,
          onSubmit: (fd) => {
            const err = validar(u, fd.c1, fd.c2); if (err) return err;
            if (nuevo === 'asesor' && !fd.asesor) return 'Elige el asesor de SAP.';
            ejecutar({ altas: [{ usuario: u, rol: nuevo, clave: fd.c1, asesor: fd.asesor }] }, `Cambia rol de ${u}`, `"${u}" ahora es ${ROLES[nuevo]}.`);
          },
        });
      };
      const selA = $('[data-asesor]', tr);
      if (selA) selA.onchange = () => { if (selA.value) ejecutar({ altas: [{ usuario: u, asesor: selA.value }] }, `Cambia asesor de ${u}`, `"${u}" ahora ve los datos de ${selA.value}.`); };
      $('[data-reset]', tr).onclick = () => {
        window.openDialog({
          title: `Nueva contraseña para ${u}`,
          ok: 'Guardar y publicar',
          body: '<div class="form-grid"><div><label for="r1">Nueva contraseña</label><input id="r1" name="c1" type="password" required minlength="8" autocomplete="new-password"></div><div><label for="r2">Repetir</label><input id="r2" name="c2" type="password" required minlength="8" autocomplete="new-password"></div></div>',
          onSubmit: (fd) => {
            const err = validar(u, fd.c1, fd.c2); if (err) return err;
            ejecutar({ altas: [{ usuario: u, clave: fd.c1 }] }, `Cambia contraseña de ${u}`, `Contraseña de "${u}" cambiada.`);
          },
        });
      };
      const del = $('[data-del]', tr);
      if (del) del.onclick = () => window.openDialog({
        title: 'Quitar acceso', ok: 'Quitar acceso',
        body: `<p>¿Quitar el acceso de <b>${esc(u)}</b>? Ya no podrá iniciar sesión.</p>`,
        onSubmit: () => { ejecutar({ bajas: [u] }, `Quita acceso a ${u}`, `"${u}" ya no tiene acceso.`); },
      });
    });
  }

  window.renderUsuarios = (root) => render(root);
})();
