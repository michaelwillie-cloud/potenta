/* Potenta · Administración de usuarios (solo administradores) */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ROLES = { admin: 'Administrador', lector: 'Lector' };
  let msg = '';

  function render(root) {
    const A = window.PotentaAuth;
    if (!A.esAdmin()) {
      root.innerHTML = '<div class="page-head"><h1>Usuarios</h1></div><p class="muted">Solo un administrador puede gestionar usuarios.</p>';
      return;
    }
    const yo = A.sesion().usuario.toLowerCase();
    const cs = A.cuentas().sort((a, b) => (a.rol === b.rol ? a.usuario.localeCompare(b.usuario, 'es') : a.rol === 'admin' ? -1 : 1));
    root.innerHTML = `
      <div class="page-head"><h1>Usuarios</h1><span class="muted">${cs.length} con acceso</span></div>
      <div class="card" style="margin-bottom:16px">
        <h2>Quién tiene acceso</h2>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Usuario</th><th class="nosort">Rol</th><th class="nosort">Desde</th><th class="nosort"></th></tr></thead>
          <tbody>${cs.map((c) => `<tr data-u="${esc(c.usuario)}">
            <td><b>${esc(c.usuario)}</b>${c.usuario.toLowerCase() === yo ? ' <span class="muted">(tú)</span>' : ''}</td>
            <td><select data-rol ${c.usuario.toLowerCase() === yo ? 'disabled title="No puedes cambiar tu propio rol"' : ''}>${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${c.rol === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
            <td class="muted">${esc(c.creado || '—')}</td>
            <td class="row-actions"><button class="small" data-reset>Cambiar contraseña</button> ${c.usuario.toLowerCase() === yo ? '' : '<button class="small danger" data-del>Quitar acceso</button>'}</td>
          </tr>`).join('')}</tbody>
        </table></div>
        <p class="muted" style="font-size:.85rem;margin:10px 0 0"><b>Administrador:</b> ve todo, actualiza datos desde Excel y gestiona usuarios. <b>Lector:</b> solo consulta.</p>
      </div>

      <form class="card" id="u-alta" style="margin-bottom:16px">
        <h2>Agregar usuario</h2>
        <div class="form-grid">
          <div><label for="u-nombre">Usuario</label><input id="u-nombre" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="p. ej. ivette.osorio"></div>
          <div><label for="u-rol">Rol</label><select id="u-rol">${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${k === 'lector' ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div><label for="u-clave">Contraseña</label><input id="u-clave" type="password" required minlength="8" autocomplete="new-password"></div>
          <div><label for="u-clave2">Repetir contraseña</label><input id="u-clave2" type="password" required minlength="8" autocomplete="new-password"></div>
        </div>
        <button class="primary" type="submit" style="margin-top:12px">Agregar y publicar</button>
      </form>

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

    $('#u-alta', root).onsubmit = (e) => {
      e.preventDefault();
      const u = $('#u-nombre', root).value.trim(), c1 = $('#u-clave', root).value, c2 = $('#u-clave2', root).value, rol = $('#u-rol', root).value;
      const err = validar(u, c1, c2); if (err) return aviso(err);
      if (A.cuentas().some((c) => c.usuario.toLowerCase() === u.toLowerCase())) return aviso('Ese usuario ya existe. Usa "Cambiar contraseña" si quieres restablecerla.');
      ejecutar({ altas: [{ usuario: u, clave: c1, rol }] }, `Agrega usuario ${u}`, `Usuario "${u}" agregado.`, e.submitter);
    };
    $$('tr[data-u]', root).forEach((tr) => {
      const u = tr.dataset.u;
      const rol = $('[data-rol]', tr);
      rol.onchange = () => ejecutar({ altas: [{ usuario: u, rol: rol.value }] }, `Cambia rol de ${u}`, `Rol de "${u}" actualizado.`);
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
