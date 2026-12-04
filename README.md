# Potenta · Gestión interna

Aplicativo web estático (HTML + CSS + JavaScript, sin dependencias) para gestionar:

- **Resumen**: ventas del mes, pedidos abiertos, cuentas por cobrar, stock bajo y tareas próximas.
- **Pedidos**: clientes, productos, estados (pendiente → entregado / cancelado) y cobro. Descuenta stock automáticamente y lo devuelve al cancelar o eliminar.
- **Inventario**: productos, SKU, categorías, costo, precio, stock mínimo y ajustes de entrada/salida.
- **Tareas**: tablero por estados con responsables, prioridad y fecha límite.

Los datos se guardan en el navegador (`localStorage`). Usa **Datos → Exportar respaldo** para copiarlos a otro equipo, y **Exportar vista actual (.csv)** para abrir tablas en Excel.

## Publicar en GitHub Pages

Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.
