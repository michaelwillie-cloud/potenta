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

## Inicio de sesión y datos cifrados

La app pide **usuario y contraseña**. No hay servidor: `comercial.enc.json` guarda los datos de SAP cifrados
con una llave aleatoria (AES-256-GCM) y, por cada usuario, esa llave cifrada con su contraseña
(PBKDF2-SHA256, 600.000 iteraciones). Sin un usuario válido los datos son ilegibles. Los nombres de usuario y
sus roles van dentro de la parte cifrada; afuera solo hay un identificador (hash) por usuario.

- **Administrador**: ve todo, gestiona usuarios (**Menú → Usuarios**) y actualiza datos desde Excel.
- **Lector**: consulta todo.
- **Asesor**: se vincula a un asesor de SAP y solo ve sus propias ventas, metas, cotizaciones, productos y tareas.
  Su porción de datos va cifrada con una llave distinta; su contraseña no abre la parte general.
  Pasar a alguien de Lector a Asesor (o al revés) exige una contraseña nueva. Si antes era Lector, las
  versiones anteriores del archivo en el historial de Git siguen siendo legibles con su contraseña anterior.

### Tareas compartidas

- **Administrador**: ve, crea, edita, mueve y elimina todas las tareas.
- **Asesor**: ve, crea, edita y mueve solo las suyas (no elimina ni asigna a otros).
- **Lector**: ve todas, sin editar.

Las tareas se guardan en un repositorio aparte, `<repositorio>-tareas` (privado), con un archivo cifrado por
asesor (con la llave de su porción) y uno general (con la llave general). Ese repositorio usa su propio token
*fine-grained* (solo **Contents: Read and write** sobre él), que el administrador pega en **Menú → Usuarios →
Tareas: edición para todos**; viaja cifrado a cada usuario. Con ese token solo se pueden alterar tareas: no la app
ni los datos comerciales. Si dos personas guardan a la vez, la app vuelve a leer y combina los cambios.

Cuando alguien tiene tareas asignadas que no ha visto, aparece un aviso en Resumen y un contador rojo en la pestaña
Tareas. La app revisa novedades al volver a la pestaña y cada 40 segundos, leyendo directo de la API de GitHub
(si GitHub limita las consultas, usa la copia de GitHub Pages, que puede tardar unos minutos más).

Los cambios (usuarios o datos) se publican en GitHub con un token *fine-grained* del administrador con permiso
**Contents: Read and write** solo sobre este repositorio. El token se guarda únicamente en su navegador.

**Quitar acceso**: impide que esa persona vuelva a iniciar sesión. Ten en cuenta que las versiones anteriores del
archivo siguen en el historial de Git, cifradas con su llave antigua: alguien que ya tuvo acceso podría leer los
datos que existían mientras tenía acceso, pero no los que se publiquen después de crear una llave nueva.

### Actualizar desde Excel

En la app: **Menú → Actualizar comercial desde Excel…** (solo administradores).

1. Sube `DATOS_SAP.xlsx` (Hoja11: facturas, Hoja2: productos) e `Indicadores.xlsx` (Hoja2: cotizaciones).
   Las hojas y columnas se detectan solas y se pueden corregir.
2. Ajusta las metas mensuales si cambiaron.
3. Pulsa **Publicar en GitHub**.

Los Excel se leen y se cifran en el navegador; a GitHub solo llega `comercial.enc.json` cifrado.
El lector de Excel es [SheetJS](https://sheetjs.com) (`vendor/xlsx.full.min.js`, licencia Apache 2.0).

### Desde la línea de comandos

Crea el archivo desde cero con un único administrador (con los JSON en una carpeta fuera del repositorio):

```bash
POTENTA_USUARIO='admin' POTENTA_CLAVE='la-contraseña' node herramientas/cifrar-datos.mjs /ruta/a/carpeta comercial.enc.json
```
