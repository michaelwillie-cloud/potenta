# Potenta · Gestión interna

Aplicativo web estático (HTML + CSS + JavaScript, sin dependencias) para gestionar:

- **Resumen**: ventas del mes, pedidos abiertos, cuentas por cobrar, stock bajo y tareas próximas.
- **Pedidos**: clientes, productos, estados (pendiente → entregado / cancelado) y cobro. Descuenta stock automáticamente y lo devuelve al cancelar o eliminar.
- **Inventario**: productos, SKU, categorías, costo, precio, stock mínimo y ajustes de entrada/salida.
- **Tareas**: tablero por estados con responsables, prioridad y fecha límite.
- **Comercial** (con contraseña): facturación, cumplimiento de metas por asesor, empresa, región y proceso, cotizaciones y ventas por marca, con datos de SAP.

Los datos se guardan en el navegador (`localStorage`). Usa **Datos → Exportar respaldo** para copiarlos a otro equipo, y **Exportar vista actual (.csv)** para abrir tablas en Excel.

## Publicar en GitHub Pages

Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.

## Datos comerciales cifrados

`comercial.enc.json` contiene los datos de SAP cifrados con AES-256-GCM (clave derivada con PBKDF2-SHA256, 600.000 iteraciones).
Se descifran solo en el navegador de quien escribe la contraseña. **Nunca subas los JSON sin cifrar a este repositorio.**

Para actualizarlos, con los JSON (`facturas`, `cotizaciones`, `metas`, `productos`, `procesos`) en una carpeta fuera del repositorio:

```bash
POTENTA_CLAVE='la-contraseña' node herramientas/cifrar-datos.mjs /ruta/a/carpeta comercial.enc.json
```

Para cambiar la contraseña, vuelve a cifrar con la nueva.
