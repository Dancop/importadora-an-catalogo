# Importadora A&N

Sistema web para catálogo, productos, inventario, ventas, finanzas, usuarios y configuración.

## Versión actual
**0.9.7 — Navegación persistente y galería administrativa mejorada**

## Actualización del catálogo público — tres líneas comerciales

La portada y los filtros del catálogo incorporan tres líneas: **Para ella**, **Para él** y **Para el hogar**. La categoría interna nueva es `Hogar`; se puede asignar desde el panel administrativo y se guarda en `productos_publicos.categoria`. La categoría se aplica a todas las presentaciones que comparten el mismo `codigo_modelo`.

- El catálogo usa lenguaje genérico de productos y deja de asumir que todo el inventario son sets.
- Se conserva la identidad editorial, la tipografía, la paleta cálida y el tratamiento fotográfico existente.
- Las categorías históricas `Dama` y `Caballero` siguen siendo compatibles y se normalizan como `Mujer` y `Hombre`.
- **No requiere migración SQL**: reutiliza la columna existente `productos_publicos.categoria`.
- La línea Hogar no incorpora modelos ni fotografías de muestra a la base de datos. Los artículos reales deben cargarse desde el panel, con datos e imágenes verificados.



### Novedades de v0.9.7
- El administrador conserva la sección al actualizar y permite enlaces como `#/productos`.
- Galería con selección múltiple contextual, portada destacada, orden manual y eliminación segura.
- Subida de fotografías con progreso individual (por ejemplo, 5 de 13) y aviso móvil de archivos seleccionados.
- Guardado sin recargar todo el inventario; logo de respaldo cuando no hay imágenes.
- Sin migraciones SQL. Detalles en [CHANGELOG](docs/CHANGELOG.md).

> **Nota de versionado:** las entradas históricas v0.10.0 y v0.10.1 corresponden a una línea de trabajo del inventario que quedó pendiente de finalizar. Se conservan en el historial como trabajo pendiente, no como versiones funcionales aprobadas. La serie activa continúa desde v0.9.6.

### Novedades de v0.9.6
- Nuevo campo "Nombre del modelo (aparece en la portada del catálogo)" en el panel administrativo, dentro de **2. Datos del producto**.
- Antes, el nombre mostrado en la portada de cada modelo se tomaba implícitamente del campo "Nombre del producto" de la presentación con el `orden` más bajo, sin ninguna indicación en la interfaz. Ahora es un campo explícito, independiente del nombre de cada presentación.
- El valor se comparte automáticamente entre todas las presentaciones del mismo código de modelo (igual que la imagen de portada).
- Si el campo se deja vacío, el catálogo sigue funcionando como antes (usa el nombre de la presentación más antigua).
- Requiere ejecutar `docs/06_nombre_modelo_v0.9.6.sql` en Supabase (incluye backfill automático para modelos existentes).

### Novedades de v0.9.5
- Ordena automáticamente los modelos públicos del catálogo según las ventas completadas de los últimos 60 días.
- Agrupa las ventas por `codigo_modelo`, por lo que las distintas presentaciones/SKU de un mismo modelo contribuyen al mismo posicionamiento.
- Mantiene `productos_publicos.orden` como criterio de desempate y como respaldo cuando la RPC de popularidad no está disponible.
- La RPC pública `obtener_orden_catalogo_por_ventas()` devuelve únicamente el modelo y su posición; no expone unidades vendidas, importes, clientes ni fechas comerciales.
- Añade índices para acelerar el cálculo del ranking.
- Requiere ejecutar `docs/05_orden_catalogo_por_ventas_v0.9.5.sql` en Supabase.

### Novedades de v0.9.4
- Añade la sección **Catálogo PDF** dentro de **Configuración → Identidad y precios**.
- Permite generar un catálogo A4 directamente desde el navegador usando los productos y fotografías actuales de `productos_publicos`.
- El administrador puede decidir si incluir SKU, descripción, contenido/presentación, precio minorista, disponibilidad y productos agotados.
- El precio está desactivado por defecto en el PDF para facilitar el uso como catálogo comercial externo.
- El PDF no se almacena en Supabase; se genera y descarga localmente.
- No requiere cambios en la base de datos.
- Se incorporó `js/catalog-pdf.js` y se actualizó la documentación de arquitectura, UX, seguridad y roadmap.

### Historial anterior

### Novedades de v0.9.2
- La galería se recorre de forma continua: portada → fotografías de la primera presentación → fotografías de la siguiente presentación.
- Las flechas y el gesto lateral usan la misma navegación.
- Las flechas están disponibles también en móvil.
- Se eliminan las etiquetas redundantes de disponibilidad del catálogo y del selector de presentaciones.
- No se requiere SQL nuevo.

### Novedades de v0.9.1
- Al abrir un producto se muestra únicamente la portada; ninguna presentación queda seleccionada automáticamente.
- Descripción y características de la presentación usan una escala tipográfica consistente.
- El visor ocupa todo el ancho y alto disponible en escritorio y móvil.
- Las fotografías se muestran completas mediante `object-fit: contain` para evitar recortes.
- Las tarjetas de presentación son más compactas en móvil y dejan visible la siguiente opción.
- Cada presentación puede compartirse mediante un enlace profundo propio.
- Los enlaces pueden abrir directamente el producto con la presentación correspondiente seleccionada.
- No se requiere SQL nuevo.

### Novedades de v0.9.0
- Editor enriquecido para las descripciones de productos: negrita, cursiva, subrayado y listas.
- HTML de las descripciones limitado a etiquetas seguras y sanitizado antes de guardarse y mostrarse.
- Las descripciones públicas conservan su formato y se convierten a texto limpio al compartir por WhatsApp.
- El formulario de edición en escritorio aprovecha el ancho disponible; las descripciones ya no quedan confinadas a una columna estrecha.
- Las categorías visibles del catálogo pasan de **Dama/Caballero** a **Mujer/Hombre**, manteniendo compatibilidad con registros antiguos.
- La galería pública ahora trabaja por presentación: al seleccionar una presentación se muestran sus fotografías completas, no solo la primera.
- La portada del modelo se mantiene como entrada inicial de la galería.
- Los botones de navegación de la galería quedan centrados verticalmente y se mejora el comportamiento en móvil.
- Las acciones **Consultar por WhatsApp** y **Compartir** permanecen accesibles al desplazarse en móvil.
- Se eliminan barras de desplazamiento visualmente innecesarias dentro del visor móvil.

### Base de datos
**No requiere SQL nuevo.** La versión 0.9.0 utiliza las columnas existentes de `productos_publicos`, incluyendo `imagenes`, `imagen_portada`, `descripcion` y `detalle_distintivo`.

### UX de presentaciones
El producto continúa agrupado por `codigo_modelo`. La portada representa al modelo completo y cada presentación conserva su propia galería. Al elegir una presentación, el visor cambia a las imágenes de esa variante y actualiza sus datos, precio, disponibilidad, características y WhatsApp. Este patrón sigue la lógica habitual de los marketplaces con variantes/SKU: la selección de una variante puede estar vinculada a imágenes específicas de esa variante.

Más detalles en `docs/UX_GALERIA_PRESENTACIONES_v0.9.0.md`.

---


## v0.8.6 — Galería móvil y portada por modelo

- Portada independiente para cada modelo, pensada para mostrar todas las presentaciones juntas.
- Miniaturas compactas con el nombre del color sobre la imagen.
- Selección inmediata de presentación: actualiza imagen, precio, SKU, disponibilidad, características y WhatsApp.
- Diseño móvil tipo marketplace, con imagen grande, flechas, deslizamiento y primer pantallazo optimizado.
- El precio se oculta sin dejar espacios ni deformar el diseño cuando `mostrar_precios` está desactivado.
- Requiere ejecutar `docs/04_portadas_modelo_v0.8.6.sql` en Supabase.

Más detalles en `docs/UX_GALERIA_PORTADA_v0.8.6.md`.


## Actualización requerida
Ejecutar en Supabase SQL Editor, en este orden si aún no fueron aplicados:

1. `docs/02_edicion_ventas_v0.8.2.sql`
2. `docs/03_colores_presentaciones_v0.8.4.sql`

**v0.8.5 no requiere un nuevo SQL.**

## v0.8.5 — Experiencia móvil y selector visual de presentaciones

- Prioriza la navegación desde celulares.
- Convierte las presentaciones en un carrusel horizontal con miniaturas.
- Añade flechas para avanzar y retroceder entre presentaciones.
- Al tocar una opción actualiza fotografía, precio, detalle, SKU y WhatsApp.
- En escritorio, la columna de información tiene desplazamiento independiente.
- En celular, el botón de WhatsApp permanece accesible en la parte inferior.
- Corrige la distribución cuando los precios están ocultos.
- Cuando `mostrar_precios` está desactivado, no se reserva espacio para un precio inexistente ni se desarma la tarjeta.

Más detalles en `docs/UX_PRESENTACIONES_v0.8.5.md`.

## v0.8.4 — Presentaciones y selector de colores

- Agrupa las variantes por `codigo_modelo` sin unir productos que tengan el código vacío.
- Muestra al cliente las presentaciones disponibles con color exterior e interior.
- Permite elegir cada presentación y actualiza fotografías, descripción, SKU, precio y WhatsApp.
- Añade paleta visual y entrada hexadecimal para exterior e interior.
- En navegadores compatibles permite tomar un color directamente de la fotografía con `EyeDropper`.
- Los colores surtidos usan una muestra multicolor y los colores sin hexadecimal ya no generan un círculo gris inventado.
- Refuerza la carga pública para que un error no deje el catálogo detenido en “Cargando productos…”.

## Autor
Codex + Daniel

## Novedades de v0.8.7

- El catálogo público muestra **“Incluye X artículos”** en lugar de “Piezas”, para no confundir la composición del set con el stock.
- La portada puede seleccionarse desde las fotografías ya subidas de todas las presentaciones que comparten el mismo `codigo_modelo`.
- También se mantiene la posibilidad de subir una portada nueva cuando se desea una fotografía general del modelo.
- La portada seleccionada se comparte entre todas las variantes del modelo y tiene prioridad sobre la imagen automática de respaldo.
- En el panel administrativo móvil vuelve a estar visible el acceso directo al catálogo público.
- Esta versión no requiere ejecutar SQL adicional si la actualización de v0.8.6 ya fue aplicada.
