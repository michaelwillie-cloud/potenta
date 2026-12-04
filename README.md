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

### Actualizar desde Excel (recomendado)

En la app: **Datos → Actualizar comercial desde Excel…** (o el botón "Actualizar desde Excel" del dashboard).

1. Escribe la contraseña del dashboard comercial.
2. Sube `DATOS_SAP.xlsx` (Hoja11: facturas, Hoja2: productos) e `Indicadores.xlsx` (Hoja2: cotizaciones). Las hojas y columnas se detectan solas y se pueden corregir.
3. Ajusta las metas mensuales si cambiaron.
4. Pega un token de GitHub *fine-grained* con permiso **Contents: Read and write** solo sobre este repositorio y pulsa **Publicar en GitHub**.

Los Excel se leen y se cifran en el navegador; a GitHub solo llega `comercial.enc.json` cifrado.
El lector de Excel es [SheetJS](https://sheetjs.com) (`vendor/xlsx.full.min.js`, licencia Apache 2.0).

### Desde la línea de comandos

Con los JSON (`facturas`, `cotizaciones`, `metas`, `productos`, `procesos`) en una carpeta fuera del repositorio:

```bash
POTENTA_CLAVE='la-contraseña' node herramientas/cifrar-datos.mjs /ruta/a/carpeta comercial.enc.json
```

Para cambiar la contraseña, vuelve a cifrar con la nueva.
