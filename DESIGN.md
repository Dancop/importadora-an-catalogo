# DESIGN.md — Importadora A&N

Sistema de diseño oficial del catálogo público de **Importadora A&N** (`aynimportadora.com`).  
Síntesis editorial de **Oura** (calidez en papel crema, jerarquía tipográfica serif/sans, ritmo pausado, banda oscura de cierre y disciplina de color de conversión) y **Saint Laurent / YSL** (contenedores de producto *packshot* sin bordes redondeados, divisores *hairline* de 1 px, etiquetas en mayúsculas y protagonismo absoluto de la fotografía).

---

## 1. Principios de marca y dirección artística

1. **Lujo discreto y calidez comercial**: El catálogo no parece una plantilla genérica de e-commerce ni un dashboard SaaS. Se presenta como un catálogo editorial impreso en papel cálido (`--paper`), pensado para regalar con buen gusto.
2. **Fotografía protagonista**: Las imágenes de producto se muestran completas (`object-fit: contain`) sobre un fondo *packshot* neutro cálido (`--packshot`), sin recortes forzados, sin sombras decorativas ni marcos redondeados excesivos.
3. **Disciplina cromática**: La interfaz descansa sobre neutros cálidos (`--paper`, `--surface`, `--stone`, `--ink-warm`). El color verde de WhatsApp (`--whatsapp`) se reserva **exclusivamente** para los botones de consulta/conversión directa, evitando competir con las fotografías.
4. **Claridad inmediata**: El usuario accede directamente a la selección (*Para ella* / *Para él*) y al catálogo completo sin atravesar una *landing page* extensa.
5. **Cobertura de entregas explícita**: La portada comunica literalmente **«Envíos a toda Bolivia»** para dejar clara la cobertura nacional, sin alterar el tono sobrio del encabezado. La sección de entregas precisa que los envíos se coordinan previamente.

---

## 2. Tokens de color

| Token CSS | Valor | Uso |
|---|---|---|
| `--paper` | `#f7f1e8` | Lienzo principal de la página, header y superficies editoriales |
| `--paper-alt` | `#eee7db` | Franja de ubicación y estados hover sutiles |
| `--surface` | `#ffffff` | Superficies elevadas, panel de detalles del modal y tarjetas de presentación |
| `--packshot` | `#f8f7f5` | Fondo neutro cálido exclusivo para contenedores de fotografía de producto |
| `--hairline` | `#e1dcd3` | Divisores de 1 px, bordes sutiles y separadores estructurales |
| `--stone` | `#4a4741` | Texto secundario de navegación, bordes de filtros y neutros de marca |
| `--ink-warm` | `#1c1b1a` | Tinta principal: títulos, nombres de producto, precios y estado activo |
| `--muted` | `#666057` | Descripciones breves, resúmenes de set y metadatos |
| `--gold` | `#a58043` | Acento editorial discreto (cejas/eyebrows, indicadores de foco y detalles) |
| `--ink-band` | `#19191c` | Banda oscura de cierre (*footer*), contraste alto con texto claro |
| `--whatsapp` | `#167a49` | Único color de acción de conversión (CTAs de WhatsApp); hover `#10643b` |

### Reglas de uso del color
- **Nunca** usar `--whatsapp` en enlaces informativos, badges o decoración.
- **Nunca** usar `--packshot` fuera de áreas de fotografía de producto.
- Mantener contraste WCAG AA (≥ 4.5:1) en todos los textos y botones.

---

## 3. Sistema tipográfico

- **Display / Editorial Serif**: `'Playfair Display', Georgia, serif`
  - `h1` principal: `clamp(32px, 3.8vw, 48px)`, peso `600`, `line-height: 1.12`, `letter-spacing: -0.02em`.
  - `h2` de sección y título en modal: `clamp(26px, 3vw, 36px)`, peso `600`.
- **UI / Lectura Grotesque Sans**: `'DM Sans', sans-serif`
  - Títulos de tarjeta (`h3`): `13px`, peso `600`, `uppercase`, `letter-spacing: 0.04em`.
  - Cejas / etiquetas de sección (`eyebrow`): `11px–12px`, peso `700`, `uppercase`, `letter-spacing: 0.08em–0.12em`.
  - Cuerpo / resumen de set: `13px–15px`, peso `400`, `line-height: 1.55`.
  - Precios: `15px–18px`, peso `700`, `--ink-warm`.

---

## 4. Espaciado, retícula y geometría

- **Contenedor máximo**: `1180px` centrado, con gutters laterales de `24px` en escritorio y `16px` en móvil.
- **Retícula de categorías**: `2` columnas iguales (`gap: 28px` escritorio, `12px` móvil). Contenedor fotográfico `5 / 4` en escritorio y `1 / 1` en móvil para evitar bandas laterales vacías con fotos cuadradas.
- **Retícula de catálogo**:
  - Escritorio (`> 980px`): `3` columnas (`gap: 44px 28px`).
  - Tablet (`761px–980px`): `2` columnas (`gap: 36px 22px`).
  - Móvil (`≤ 760px`): `2` columnas (`gap: 28px 14px`).
- **Proporción de producto**: `aspect-ratio: 1 / 1` sobre `--packshot` con `object-fit: contain`, respetando la fotografía cuadrada real sin recortes ni franjas grises.
- **Radios de borde (`border-radius`)**:
  - `0px` (recto, estilo YSL): tarjetas de producto, contenedores *packshot*, badges de presentaciones, tarjetas de categoría, acordeones y botones de selector de presentación.
  - `999px` (píldora, estilo Oura): exclusivamente para filtros de categoría y botones primarios de conversión (`WhatsApp` / `Compartir`).

---

## 5. Componentes clave

1. **Encabezado (`site-header`)**: Fondo `--paper`, borde inferior `1px solid var(--hairline)`, marca a la izquierda, navegación sobria a la derecha + CTA WhatsApp, y franja de ubicación (`Santa Cruz de la Sierra · Envíos a toda Bolivia`).
2. **Introducción de regalo (`gift-intro`)**: Eyebrow editorial + título `¿Para quién buscas un regalo?` + dos accesos visuales directos (*Para ella*, *Para él*) que filtran y llevan al catálogo.
3. **Ficha de producto (`product-card`)**:
   - Área *packshot* `1:1` sin bordes ni sombras, con zoom sutil (`scale(1.02)`) en hover.
   - Badge de cantidad de presentaciones en esquina superior izquierda (`0px` de radio, fondo `--ink-warm`).
   - Título en mayúsculas, resumen del contenido del set, muestras de color (*swatches*) cuando existan valores hexadecimales en base de datos, precio (si `mostrar_precios` está activo) y acción `Ver opciones →` / `Ver detalles →`.
4. **Modal de producto (`#product-dialog`)**:
   - Dos columnas en escritorio (galería + selector de presentaciones a la izquierda; detalles, acordeones y acciones fijas a la derecha) y flujo vertical en móvil.
   - Barra de acciones (`.dialog-actions`) con fondo sólido (`--surface`), borde superior `1px solid var(--hairline)` y `position: sticky; bottom: 0` para evitar superposición de texto al hacer scroll.

---

## 6. Mantenimiento y compatibilidad

- **Alcance CSS**: Todos los estilos del catálogo público viven en `css/catalog-home.css` bajo `.catalog-home`. No modificar `css/styles.css` sin verificar impacto en `dmmpadmin/`.
- **Datos reales**: No inventar precios, piezas, materiales ni disponibilidad. Cualquier dato ausente en Supabase (`productos_publicos`) debe ocultarse limpiamente sin romper la jerarquía visual.
- **Comunicación de cobertura**: Mantener la expresión **«Envíos a toda Bolivia»** en la franja de ubicación y en los metadatos descriptivos de la portada. En el pie de página usar **«Entregas en Santa Cruz y envíos a toda Bolivia, previa coordinación»**. Si cambian las condiciones logísticas, actualizar estos textos para no prometer una cobertura que ya no esté vigente.
