/*
===========================================
Importadora A&N
Módulo: Panel administrativo
Autor: Codex + Daniel
Versión: 0.9.7
Última modificación: 2026-10-25
Descripción: Navegación, productos, configuración,
rentabilidad y conexión con el dashboard.
===========================================
*/
import { db } from './supabase-client.js';
import { WHATSAPP } from './config.js';
import { initializeDashboard, refreshDashboard } from './modules/dashboard.js';
import { initializeSales, openSales } from './modules/ventas.js';
import { initializeCatalogPdf } from './catalog-pdf.js';
const adminView = document.querySelector('#admin-view');
let currentRole = null;
let currentProfile = null;
const list = document.querySelector('#admin-products');
const status = document.querySelector('#admin-status');
const productSearch = document.querySelector('#product-search');
const clearProductSearch = document.querySelector('#clear-product-search');
const searchResultCount = document.querySelector('#search-result-count');
const noSearchResults = document.querySelector('#no-search-results');
const DEFAULT_TEMPLATE = `*{nombre}*\n\n{descripcion}\n\n*Incluye y presentación:*\n{detalle}\n\n*Precio:* {precio}\n*Disponibilidad:* {disponibilidad}\n*Código:* {codigo}\n\n{enlace}`;
let shareTemplate = DEFAULT_TEMPLATE;
let catalogConfig = { nombre_empresa:'Importadora A&N', mostrar_precios:false, mostrar_costo_admin:false, logo_url:null };
let profitabilityRows = [];
let productsLoaded = false;
let productsLoading = null;
let publicProducts = [];
let catalogPdfInitialized = false;

document.querySelector('#logout').addEventListener('click', async () => { await db.auth.signOut(); location.reload(); });

const PANEL_TITLES = {
  'dashboard-panel': 'Inicio',
  'products-panel': 'Productos',
  'sales-panel': 'Ventas',
  'profitability-panel': 'Inventario',
  'finance-panel': 'Finanzas',
  'users-panel': 'Usuarios',
  'catalog-settings-panel': 'Configuración',
  'whatsapp-panel': 'WhatsApp'
};

const PANEL_PATHS = {
  'dashboard-panel': 'inicio',
  'products-panel': 'productos',
  'sales-panel': 'ventas',
  'profitability-panel': 'inventario',
  'finance-panel': 'finanzas',
  'users-panel': 'usuarios',
  'catalog-settings-panel': 'configuracion',
  'whatsapp-panel': 'whatsapp'
};
function panelFromHash() {
  const slug = decodeURIComponent(location.hash.replace(/^#\/?/, '').split('?')[0]).toLowerCase();
  return Object.keys(PANEL_PATHS).find(key => PANEL_PATHS[key] === slug) || 'dashboard-panel';
}
function openAdminPanel(target, updateAddress = true) {
  if (!Object.hasOwn(PANEL_PATHS, target)) target = 'dashboard-panel';
  if (updateAddress) {
    const nextHash = '#/' + PANEL_PATHS[target];
    if (location.hash !== nextHash) history.pushState({ panel: target }, '', nextHash);
  }
  document.querySelectorAll('[data-admin-panel]').forEach(item => item.classList.toggle('active', item.dataset.adminPanel === target));
  document.querySelectorAll('[data-panel-section]').forEach(section => { section.hidden = section.id !== target; });
  document.querySelector('#admin-title').textContent = PANEL_TITLES[target] || 'Panel';
  closeMobileMore();
  if (target === 'dashboard-panel') refreshDashboard();
  if (target === 'sales-panel') openSales();
  if ((target === 'products-panel' || target === 'profitability-panel' || target === 'catalog-settings-panel') && !productsLoaded) ensureProductsLoaded();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

document.querySelectorAll('[data-admin-panel]').forEach(button => button.addEventListener('click', () => openAdminPanel(button.dataset.adminPanel)));
document.querySelectorAll('[data-open-panel]').forEach(button => button.addEventListener('click', () => openAdminPanel(button.dataset.openPanel)));
document.querySelector('#admin-menu-toggle')?.addEventListener('click', () => {
  const menu = document.querySelector('#admin-menu');
  const open = menu.classList.toggle('open');
  document.querySelector('#admin-menu-toggle').setAttribute('aria-expanded', String(open));
});

export async function initializeAdminPanel(role, profile) {
  currentRole = role;
  currentProfile = profile;
  applyRoleUI();
  initializeDashboard({ db, profile, openPanel: openAdminPanel });
  initializeSales({ db, role, profile, openPanel: openAdminPanel, onSaleRegistered: () => { productsLoaded = false; refreshDashboard(); } });
  initializeMobileMoreMenu();
  openAdminPanel(panelFromHash(), false);
  window.addEventListener('hashchange', () => openAdminPanel(panelFromHash(), false));
  window.addEventListener('popstate', () => openAdminPanel(panelFromHash(), false));
  // Productos e inventario se cargan únicamente cuando el usuario abre esos módulos.
}


function withTimeout(promise, milliseconds, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} superó ${milliseconds / 1000} segundos`)), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function ensureProductsLoaded() {
  if (productsLoaded) return Promise.resolve();
  if (productsLoading) return productsLoading;
  productsLoading = loadProducts()
    .then(() => { productsLoaded = true; })
    .catch(error => {
      console.error('No se pudo cargar el inventario:', error);
      status.hidden = false;
      status.innerHTML = `No se pudo cargar el inventario. <button id="retry-products" class="text-button" type="button">Reintentar</button>`;
      document.querySelector('#retry-products')?.addEventListener('click', () => { productsLoading = null; ensureProductsLoaded(); });
    })
    .finally(() => { productsLoading = null; });
  return productsLoading;
}

function initializeMobileMoreMenu() {
  const sheet = document.querySelector('#mobile-more-sheet');
  const options = document.querySelector('#mobile-more-options');
  const sourceButtons = [...document.querySelectorAll('.app-sidebar [data-admin-panel]')].slice(3);
  if (!sheet || !options) return;
  options.innerHTML = sourceButtons.map(button => `<button class="mobile-more-option" type="button" data-more-target="${button.dataset.adminPanel}"><span>${button.querySelector('span')?.textContent || '•'}</span><strong>${button.querySelector('strong')?.textContent || ''}</strong><small>${button.querySelector('small')?.textContent || ''}</small></button>`).join('');
  const menuButton = document.querySelector('#mobile-more-button');
  menuButton?.setAttribute('aria-expanded', 'false');
  menuButton?.addEventListener('click', () => {
    sheet.hidden = false;
    menuButton.setAttribute('aria-expanded', 'true');
    document.body.classList.add('more-open');
  });
  sheet.querySelectorAll('[data-close-more]').forEach(button => button.addEventListener('click', closeMobileMore));
  sheet.querySelectorAll('[data-more-target]').forEach(button => button.addEventListener('click', () => openAdminPanel(button.dataset.moreTarget)));
}

function closeMobileMore() {
  const sheet = document.querySelector('#mobile-more-sheet');
  if (sheet) sheet.hidden = true;
  document.querySelector('#mobile-more-button')?.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('more-open');
}

function applyRoleUI() {
  const labels = { administrador:'Administrador', editor:'Editor', solo_lectura:'Solo lectura' };
  const userName = currentProfile?.nombre || 'Usuario';
  const roleLabel = labels[currentRole] || 'Usuario';
  const nameElement = document.querySelector('#current-user-name');
  const roleElement = document.querySelector('#current-user-role');
  const avatarElement = document.querySelector('#current-user-avatar');
  if (nameElement) nameElement.textContent = userName;
  if (roleElement) roleElement.textContent = roleLabel;
  if (avatarElement) avatarElement.textContent = userName.trim().charAt(0).toUpperCase() || 'U';
  const profileElement = document.querySelector('#current-user-badge');
  if (profileElement) profileElement.setAttribute('aria-label', `${userName}, ${roleLabel}`);
  document.querySelector('#dashboard-user-name').textContent = userName;
  document.querySelectorAll('[data-role-only="administrador"]').forEach(element => {
    element.hidden = currentRole !== 'administrador';
  });
  adminView.dataset.role = currentRole;
}

async function loadProducts() {
  status.hidden = false; status.textContent = 'Cargando inventario…';
  const [{ data: products, error: publicError }, { data: inventory, error: privateError }, { data: config }] = await Promise.all([
    withTimeout(db.from('productos_publicos').select('*').order('orden'), 15000, 'Productos públicos'),
    withTimeout(db.from('inventario_privado').select('*'), 15000, 'Inventario privado'),
    withTimeout(db.from('configuracion_publica').select('*').eq('id', 'catalogo').single(), 15000, 'Configuración')
  ]);
  if (publicError || privateError) { status.textContent = 'Esta cuenta no tiene autorización o no se pudo cargar el inventario.'; return; }
  shareTemplate = config?.plantilla_whatsapp?.trim() || DEFAULT_TEMPLATE;
  catalogConfig = {
    nombre_empresa: config?.nombre_empresa?.trim() || 'Importadora A&N',
    mostrar_precios: config?.mostrar_precios === true,
    mostrar_costo_admin: config?.mostrar_costo_admin === true,
    logo_url: config?.logo_url || null
  };
  document.querySelector('#company-name').value = catalogConfig.nombre_empresa;
  document.querySelector('#show-prices').checked = catalogConfig.mostrar_precios;
  document.querySelector('#show-admin-cost').checked = catalogConfig.mostrar_costo_admin;
  document.querySelector('#brand-logo-preview').src = catalogConfig.logo_url || '../assets/logo.png';
  document.querySelector('#admin-company-name').textContent = catalogConfig.nombre_empresa;
  document.querySelector('#admin-sidebar-company').textContent = catalogConfig.nombre_empresa;
  document.querySelector('#admin-header-logo').src = catalogConfig.logo_url || '../assets/logo.png';
  document.querySelector('#admin-sidebar-logo').src = catalogConfig.logo_url || '../assets/logo.png';
  document.querySelector('#share-template').value = shareTemplate;
  updateTemplatePreview();
  publicProducts = products || [];
  initializeCatalogPdf({ products: publicProducts, config: catalogConfig });
  catalogPdfInitialized = true;
  const privateMap = new Map(inventory.map(i => [i.sku, i]));
  profitabilityRows = products.map(p => buildProfitabilityRow(p, privateMap.get(p.sku) || {}));
  renderProfitability();
  list.innerHTML = products.map(p => editor(p, privateMap.get(p.sku) || {})).join(''); status.hidden = true;
  list.querySelectorAll('.admin-card').forEach(bindCard);
  applyProductSearch();
  applyRoleRestrictions();
  refreshDashboard();
}


function applyRoleRestrictions() {
  const readOnly = currentRole === 'solo_lectura';
  document.querySelectorAll('#products-panel input, #products-panel textarea, #products-panel select, #products-panel [contenteditable="true"]').forEach(control => {
    if (control.hasAttribute('contenteditable')) control.setAttribute('contenteditable', String(!readOnly));
    else if (control.name !== 'sku') control.disabled = readOnly;
  });
  document.querySelectorAll('#products-panel [type="submit"], #products-panel [data-remove-photo]').forEach(button => {
    button.hidden = readOnly;
    button.disabled = readOnly;
  });
  document.querySelectorAll('#products-panel [data-copy], #products-panel [data-share], #products-panel [data-toggle-cost]').forEach(button => {
    button.disabled = false;
  });
  document.querySelectorAll('#products-panel details > summary span').forEach(label => {
    if (readOnly && label.textContent.trim() === 'Editar producto') label.textContent = 'Ver producto';
  });
  if (readOnly) {
    status.hidden = false;
    status.textContent = 'Modo solo lectura: puedes consultar la información, pero no modificarla.';
  }
}

function normalizeAdminHex(value, fallback = '') {
  const hex = String(value || '').trim();
  return /^#[0-9a-f]{6}$/i.test(hex) ? hex.toUpperCase() : fallback;
}

function bindColorControl(form, type) {
  const picker = form[`color_${type}_picker`];
  const hex = form[`color_${type}_hex`];
  const button = form.querySelector(`[data-eyedropper="${type}"]`);
  if (!picker || !hex) return;

  const syncFromPicker = () => { hex.value = picker.value.toUpperCase(); };
  const syncFromHex = () => {
    const valid = normalizeAdminHex(hex.value);
    hex.setCustomValidity(hex.value && !valid ? 'Usa el formato #RRGGBB, por ejemplo #74D2E7.' : '');
    if (valid) picker.value = valid;
  };
  picker.addEventListener('input', syncFromPicker);
  hex.addEventListener('input', syncFromHex);
  syncFromHex();

  if (!button) return;
  if (!('EyeDropper' in window)) {
    button.hidden = true;
    return;
  }
  button.addEventListener('click', async () => {
    button.disabled = true;
    const original = button.textContent;
    button.textContent = 'Selecciona un punto…';
    try {
      const result = await new EyeDropper().open();
      picker.value = result.sRGBHex;
      syncFromPicker();
    } catch (error) {
      if (error?.name !== 'AbortError') console.error('No se pudo tomar el color:', error);
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  });
}

function getModelImageOptions(product) {
  const modelCode = String(product.codigo_modelo || '').trim();
  const related = modelCode
    ? publicProducts.filter(item => String(item.codigo_modelo || '').trim() === modelCode)
    : [product];
  const seen = new Set();
  const options = [];
  related.forEach(item => {
    (item.imagenes || []).forEach((url, index) => {
      const cleanUrl = String(url || '').trim();
      if (!cleanUrl || seen.has(cleanUrl)) return;
      seen.add(cleanUrl);
      const exterior = String(item.color_caja || '').replace(/^caja\s+/i, '').trim();
      options.push({
        url: cleanUrl,
        label: exterior || item.sku || `Imagen ${index + 1}`,
        sku: item.sku || ''
      });
    });
  });
  return options;
}

function sanitizeRichHtml(value) {
  const source = String(value ?? '');
  if (!source) return '';
  if (!/<\/?(?:b|strong|i|em|u|s|br|p|ul|ol|li)(?:\s|>)/i.test(source)) return source.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>');
  const parser = new DOMParser();
  const doc = parser.parseFromString(source, 'text/html');
  const allowed = new Set(['B','STRONG','I','EM','U','S','BR','P','UL','OL','LI']);
  const walk = node => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        if (!allowed.has(child.tagName)) {
          const fragment = document.createDocumentFragment();
          while (child.firstChild) fragment.appendChild(child.firstChild);
          child.replaceWith(fragment);
        } else {
          [...child.attributes].forEach(attribute => child.removeAttribute(attribute.name));
          walk(child);
        }
      } else if (child.nodeType === Node.COMMENT_NODE) child.remove();
    });
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

function richEditorMarkup(name, label, value) {
  const safe = sanitizeRichHtml(value);
  return `<div class="rich-field" data-rich-field="${name}">
    <div class="rich-toolbar" role="toolbar" aria-label="Formato de ${label}">
      <button type="button" data-rich-command="bold" title="Negrita"><b>B</b></button>
      <button type="button" data-rich-command="italic" title="Cursiva"><i>I</i></button>
      <button type="button" data-rich-command="underline" title="Subrayado"><u>U</u></button>
      <span class="rich-toolbar-divider" aria-hidden="true"></span>
      <button type="button" data-rich-command="insertUnorderedList" title="Lista con viñetas">• Lista</button>
      <button type="button" data-rich-command="insertOrderedList" title="Lista numerada">1. Lista</button>
      <span class="rich-toolbar-divider" aria-hidden="true"></span>
      <button type="button" data-rich-command="removeFormat" title="Quitar formato">Tx</button>
    </div>
    <div class="rich-editor" contenteditable="true" spellcheck="true" data-rich-editor="${name}" aria-label="${label}">${safe}</div>
    <input type="hidden" name="${name}" value="${attr(safe)}">
    <small class="rich-help">Puedes usar negrita, cursiva, subrayado y listas.</small>
  </div>`;
}

function syncRichEditor(form, name) {
  const editor = form.querySelector(`[data-rich-editor="${name}"]`);
  const hidden = form.querySelector(`input[name="${name}"]`);
  if (!editor || !hidden) return;
  hidden.value = sanitizeRichHtml(editor.innerHTML);
}

function bindRichEditors(form) {
  form.querySelectorAll('[data-rich-editor]').forEach(editor => {
    const name = editor.dataset.richEditor;
    const hidden = form.querySelector(`input[name="${name}"]`);
    if (hidden) hidden.value = sanitizeRichHtml(editor.innerHTML);
    editor.addEventListener('input', () => syncRichEditor(form, name));
    editor.addEventListener('blur', () => syncRichEditor(form, name));
    editor.closest('.rich-field')?.querySelectorAll('[data-rich-command]').forEach(button => {
      button.addEventListener('mousedown', event => event.preventDefault());
      button.addEventListener('click', () => {
        editor.focus();
        document.execCommand(button.dataset.richCommand, false, null);
        syncRichEditor(form, name);
      });
    });
  });
}

function richText(value) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = sanitizeRichHtml(value);
  return (wrapper.innerText || wrapper.textContent || '').replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function editor(p, i) {
  const firstImage = (p.imagenes || [])[0] || '';
  const coverImage = p.imagen_portada || '';
  
  const thumbnail = firstImage || coverImage || '../assets/logo.png';
  const stock = Number(i.stock || 0);
  const baseValue = i.precio_base ?? '';
  const costFactor = i.factor_costo ?? 2.6;
  const acquisitionFactor = i.factor_adquisicion ?? 2.2;
  const ownCostValue = i.costo_propio ?? calculateOwnCost(baseValue, costFactor);
  const wholesaleValue = i.precio_mayorista ?? '';
  const retailValue = i.precio_minorista ?? '';
  const providerProfit = calculateProfit(ownCostValue, Number(baseValue) * Number(i.factor_adquisicion ?? 2.2));
  const wholesaleProfit = calculateProfit(wholesaleValue, ownCostValue);
  const retailProfit = calculateProfit(retailValue, ownCostValue);
  const wholesaleMultiplier = calculateMultiplier(baseValue, wholesaleValue, i.multiplicador_mayorista);
  const retailMultiplier = calculateMultiplier(baseValue, retailValue, i.multiplicador_minorista);
  const rawCategory = String(p.categoria || '').trim();
  const categoryValue = /^dama$/i.test(rawCategory) ? 'Mujer' : /^caballero$/i.test(rawCategory) ? 'Hombre' : /^(hogar|para el hogar|decoración|decoracion)$/i.test(rawCategory) ? 'Hogar' : rawCategory;
  const knownCategories = ['Mujer', 'Hombre', 'Hogar'];
  const categoryOptions = [
    `<option value="" ${!categoryValue ? 'selected' : ''}>Sin asignar</option>`,
    ...[['Mujer','Para ella'],['Hombre','Para él'],['Hogar','Para el hogar']].map(([value,label]) => `<option value="${value}" ${categoryValue === value ? 'selected' : ''}>${label}</option>`),
    ...(categoryValue && !knownCategories.includes(categoryValue) ? [`<option value="${attr(categoryValue)}" selected>${text(categoryValue)}</option>`] : [])
  ].join('');
  const searchText = normalizeSearch([p.sku, p.codigo_modelo, p.nombre, p.color_caja, p.color_interior, p.descripcion, p.detalle_distintivo].filter(Boolean).join(' '));
  return `<article class="admin-card" data-sku="${attr(p.sku)}" data-first-image="${attr(firstImage)}" data-search="${attr(searchText)}">
    <header class="admin-card-summary">
      <div class="admin-product-heading">
        <img class="admin-thumb" src="${attr(thumbnail)}" alt="Miniatura de ${attr(p.nombre)}">
        <div class="admin-product-copy">
          <small data-card-sku>${text(p.sku)}</small>
          <h2 data-card-name>${text(p.nombre)}</h2>
          <span data-card-color>${text(p.color_caja || '')}${p.color_interior ? ` · Interior ${text(p.color_interior)}` : ''}</span>
        </div>
      </div>
      <div class="admin-card-metrics" aria-label="Resumen comercial">
        <span class="metric-tile stock-tile ${stock > 0 ? '' : 'out'}"><small>Stock</small><strong data-card-stock>${stock}</strong></span>
        <span class="metric-tile cost-tile ${catalogConfig.mostrar_costo_admin ? 'cost-visible' : 'cost-hidden'}"><small>Proveedor recibe</small><strong data-card-cost data-cost-value="${attr(ownCostValue)}">${catalogConfig.mostrar_costo_admin ? formatAdminPrice(ownCostValue) : '••••••'}</strong><em>Proveedor gana <b data-card-provider-profit>${formatAdminPrice(providerProfit)}</b></em><button class="cost-visibility-button" type="button" data-toggle-cost aria-label="${catalogConfig.mostrar_costo_admin ? 'Ocultar monto del proveedor' : 'Mostrar monto del proveedor'}">${catalogConfig.mostrar_costo_admin ? 'Ocultar' : 'Mostrar'}</button></span>
        <span class="metric-tile wholesale-pill"><small>Mayorista</small><strong data-card-wholesale>${formatAdminPrice(wholesaleValue)}</strong><em>Ganas <b data-card-wholesale-profit>${formatAdminPrice(wholesaleProfit)}</b></em></span>
        <span class="metric-tile retail-pill"><small>Minorista</small><strong data-card-retail>${formatAdminPrice(retailValue)}</strong><em>Ganas <b data-card-retail-profit>${formatAdminPrice(retailProfit)}</b></em></span>
      </div>
    </header>
    <details>
      <summary><span>Editar producto</span><small>Stock, precios, información y fotos</small></summary>
      <form>
        <input name="costo_propio" type="hidden" value="${ownCostValue}">
        <section class="admin-form-section commercial-section" aria-labelledby="commercial-${attr(p.sku)}">
          <div class="admin-section-heading"><div><span class="section-step">1</span><div><h3 id="commercial-${attr(p.sku)}">Stock, costos y precios</h3><p>Primero se calcula tu costo; luego puedes definir cada precio o su multiplicador.</p></div></div></div>
          <label class="stock-field">Stock disponible<input name="stock" type="number" min="0" value="${i.stock ?? 0}"></label>
          <div class="cost-calculation-box">
            <div class="price-box-title"><strong>Cálculo de mi costo</strong><span>Información interna</span></div>
            <div class="field-grid cost-fields">
              <label>Precio base (Bs)<input name="precio_base" type="number" min="0" step="0.01" inputmode="decimal" value="${baseValue}" autocomplete="off"><small>Lo que costó originalmente el producto a tu proveedor.</small></label>
              <label>Factor de adquisición<input name="factor_adquisicion" type="number" min="0.01" step="0.01" inputmode="decimal" value="${acquisitionFactor}"><small>Costo de adquisición del proveedor; se conserva históricamente al vender.</small></label><label>Factor de costo<input name="factor_costo" type="number" min="0" step="0.01" inputmode="decimal" value="${costFactor}"><small>Puedes modificarlo cuando corresponda.</small></label>
            </div>
            <div class="own-cost-result" aria-live="polite"><span>Proveedor recibe</span><strong data-own-cost>${formatAdminPrice(ownCostValue)}</strong><small>Precio base × factor de costo</small><em>Ganancia del proveedor: <b data-provider-profit>${formatAdminPrice(providerProfit)}</b></em></div>
          </div>
          <div class="sale-price-grid">
            <div class="price-box wholesale"><div class="price-box-title"><strong>Venta mayorista</strong><span>Por cantidad</span></div><label>Precio final (Bs)<input name="precio_mayorista" type="number" min="0" step="0.01" inputmode="decimal" value="${wholesaleValue}"></label><p class="profit-line">Ganas <strong data-wholesale-profit>${formatAdminPrice(wholesaleProfit)}</strong> por unidad</p><label class="multiplier-field">Multiplicador<input name="multiplicador_mayorista" type="number" min="0" step="0.0001" inputmode="decimal" value="${wholesaleMultiplier ?? ''}"></label></div>
            <div class="price-box retail"><div class="price-box-title"><strong>Venta minorista</strong><span>Unidad</span></div><label>Precio final (Bs)<input name="precio_minorista" type="number" min="0" step="0.01" inputmode="decimal" value="${retailValue}"></label><p class="profit-line">Ganas <strong data-retail-profit>${formatAdminPrice(retailProfit)}</strong> por unidad</p><label class="multiplier-field">Multiplicador<input name="multiplicador_minorista" type="number" min="0" step="0.0001" inputmode="decimal" value="${retailMultiplier ?? ''}"></label></div>
          </div>
        </section>

        <div class="admin-secondary-grid">
          <details class="form-accordion">
            <summary><span><b>2</b> Datos del producto</span><small>Nombre, modelo y colores</small></summary>
            <section class="admin-form-section identity-section" aria-labelledby="identity-${attr(p.sku)}">
              <div class="admin-section-heading"><div><div><h3 id="identity-${attr(p.sku)}">Información del producto</h3><p>Abre esta sección solo cuando necesites cambiar los datos visibles.</p></div></div></div>
              <label>Nombre del producto<input name="nombre" value="${attr(p.nombre)}" required></label>
              <label>Nombre del modelo (aparece en la portada del catálogo)<input name="nombre_modelo" value="${attr(p.nombre_modelo || '')}" placeholder="${attr(p.nombre || '')}"><small>Se comparte entre todas las presentaciones con el mismo código de modelo. Si lo dejas vacío, se usa el nombre de la presentación más antigua (comportamiento anterior).</small></label>
              <label>Línea del catálogo<select name="categoria">${categoryOptions}</select><small>Se comparte con todas las presentaciones del mismo modelo. Elige Para ella, Para él o Para el hogar.</small></label>
              <label>Resumen del producto — visible en la portada<textarea name="contenido_set" rows="3" placeholder="Ej.: Reloj · Billetera · Bolígrafo o diseño floral dorado">${attr(p.contenido_set || '')}</textarea><small>Escribe una descripción breve de lo que distingue al producto. Se comparte con las presentaciones del mismo modelo. Déjalo vacío para ocultarlo en la portada.</small></label>
              <div class="field-grid">
                <label>SKU<input name="sku" class="sku-input locked-input" value="${attr(p.sku)}" readonly aria-readonly="true"><small>Identificador protegido; no se modifica.</small></label>
                <label>Código de modelo<input name="codigo_modelo" value="${attr(p.codigo_modelo || '')}" required></label>
                <div class="color-editor">
                  <label>Color exterior / presentación<input name="color_caja" value="${attr(p.color_caja || '')}" placeholder="Ej.: Azul Tiffany"></label>
                  <div class="color-picker-row">
                    <label class="color-well">Muestra<input name="color_exterior_picker" type="color" value="${attr(normalizeAdminHex(p.color_exterior_hex, '#587991'))}" aria-label="Elegir color exterior"></label>
                    <label>Hexadecimal<input name="color_exterior_hex" class="hex-input" value="${attr(normalizeAdminHex(p.color_exterior_hex, ''))}" placeholder="#74D2E7" maxlength="7" pattern="^#[0-9A-Fa-f]{6}$"></label>
                    <button class="button secondary eyedropper-button" type="button" data-eyedropper="exterior">Tomar de la imagen</button>
                  </div>
                  <small>El nombre describe la variante y el hexadecimal controla la muestra visual.</small>
                </div>
                <div class="color-editor">
                  <label>Color interior<input name="color_interior" value="${attr(p.color_interior || '')}" placeholder="Ej.: Beige"><small>Déjalo vacío para ocultarlo en el catálogo.</small></label>
                  <div class="color-picker-row">
                    <label class="color-well">Muestra<input name="color_interior_picker" type="color" value="${attr(normalizeAdminHex(p.color_interior_hex, '#d4c3a3'))}" aria-label="Elegir color interior"></label>
                    <label>Hexadecimal<input name="color_interior_hex" class="hex-input" value="${attr(normalizeAdminHex(p.color_interior_hex, ''))}" placeholder="#DCCFB7" maxlength="7" pattern="^#[0-9A-Fa-f]{6}$"></label>
                    <button class="button secondary eyedropper-button" type="button" data-eyedropper="interior">Tomar de la imagen</button>
                  </div>
                  <small>En navegadores compatibles podrás tomar el tono directamente de la fotografía visible.</small>
                </div>
              </div>
            </section>
          </details>

          <details class="form-accordion">
            <summary><span><b>3</b> Descripción</span><small>Texto que verá el cliente</small></summary>
            <section class="admin-form-section content-section" aria-labelledby="content-${attr(p.sku)}">
              <div class="admin-section-heading"><div><div><h3 id="content-${attr(p.sku)}">Contenido del catálogo</h3><p>Edita únicamente cuando cambie la presentación o su contenido.</p></div></div></div>
              <label>Descripción general${richEditorMarkup('descripcion', 'Descripción general', p.descripcion)}</label>
              <label>Contenido de esta presentación${richEditorMarkup('detalle_distintivo', 'Contenido de esta presentación', p.detalle_distintivo)}</label>
            </section>
          </details>

          <details class="form-accordion">
            <summary><span><b>4</b> Fotografías</span><small>${(p.imagenes || []).length} imagen(es)</small></summary>
            <section class="admin-form-section photos-section" aria-labelledby="photos-${attr(p.sku)}">
              <div class="admin-section-heading"><div><div><h3 id="photos-${attr(p.sku)}">Imágenes de la presentación</h3><p>Estas fotografías cambian cuando el cliente selecciona esta variante.</p></div></div></div>
              <div class="photo-gallery-intro"><strong>Galería de fotografías</strong><small>La imagen marcada con ★ es la portada del modelo. Elige otra desde esta misma galería y pulsa Guardar cambios.</small></div>
              <div class="photo-gallery-upload"><label>Agregar fotografías <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><div class="selected-files-info" data-files-info hidden></div><details class="special-cover-upload"><summary>Subir una portada especial (opcional)</summary><label>Imagen exclusiva para la portada del modelo<input name="cover_photo" type="file" accept="image/jpeg,image/png,image/webp"></label></details></div>
              <input name="imagen_portada_actual" type="hidden" value="${attr(coverImage)}">
              <div class="photo-gallery-toolbar"><button type="button" data-select-all-photos aria-pressed="false">☑ Seleccionar</button><div class="gallery-bulk-actions" hidden><span data-selection-count>0 seleccionadas</span><button type="button" data-check-all>Seleccionar todas</button><button type="button" data-delete-selected-photos disabled>🗑 Eliminar</button><button type="button" data-cancel-selection>Cancelar</button></div></div>
              <div class="photo-list gallery-v2">${(p.imagenes || []).map((url, n) => `<figure class="gallery-photo ${coverImage === url ? 'is-cover' : ''}" data-photo-url="${attr(url)}"><div class="gallery-photo-frame"><a href="${attr(url)}" target="_blank" rel="noopener" title="Ver fotografía completa"><img src="${attr(url)}" alt="Foto ${n+1}" loading="lazy"></a><span class="gallery-cover-badge" ${coverImage === url ? '' : 'hidden'}>★ Portada</span><label class="gallery-photo-check" hidden><input type="checkbox" data-select-photo aria-label="Seleccionar foto ${n+1}"></label></div><div class="gallery-photo-actions"><button type="button" class="gallery-cover-action" data-set-cover-photo ${coverImage === url ? 'disabled' : ''}>${coverImage === url ? '★ Portada actual' : '☆ Usar como portada'}</button><div class="gallery-photo-tools"><button type="button" data-move-photo="-1" title="Mover antes" aria-label="Mover fotografía antes">←</button><button type="button" data-move-photo="1" title="Mover después" aria-label="Mover fotografía después">→</button><button type="button" data-remove-photo="${attr(url)}" class="gallery-delete-icon" title="Eliminar fotografía" aria-label="Eliminar fotografía">🗑</button></div></div></figure>`).join('') || '<div class="gallery-empty"><img src="../assets/logo.png" alt="Logo Importadora A y N"><p>Este producto aún no tiene fotografías.</p></div>'}</div>
            </section>
          </details>
        </div>

        <div class="upload-progress" data-upload-progress hidden role="status" aria-live="polite"><strong data-upload-text>Preparando fotografías…</strong><progress data-upload-bar value="0" max="1"></progress></div><p class="form-message" data-message></p>
        <div class="admin-actions sticky-save-actions"><button class="button primary" type="submit">Guardar cambios</button><button class="button secondary" type="button" data-copy>Copiar descripción</button><button class="button whatsapp" type="button" data-share>Compartir</button></div>
      </form>
    </details>
  </article>`;
}
function bindCard(card) {
  const form = card.querySelector('form');
  bindColorControl(form, 'exterior');
  bindColorControl(form, 'interior');
  bindRichEditors(form);
  const refreshCoverGallery = () => {
    const selected = form.imagen_portada_actual.value;
    form.querySelectorAll('.gallery-photo').forEach(figure => {
      const isCover = figure.dataset.photoUrl === selected;
      figure.classList.toggle('is-cover', isCover);
      const badge = figure.querySelector('.gallery-cover-badge');
      if (badge) badge.hidden = !isCover;
      const button = figure.querySelector('[data-set-cover-photo]');
      if (button) { button.disabled = isCover; button.textContent = isCover ? '★ Portada actual' : '☆ Usar como portada'; }
    });
  };
  form.cover_photo?.addEventListener('change', () => {
    if (form.cover_photo.files?.length) {
      form.imagen_portada_actual.value = '';
      refreshCoverGallery();
    }
  });
  form.photos.addEventListener('change', () => {
    const count = form.photos.files.length;
    const info = form.querySelector('[data-files-info]');
    info.hidden = count === 0;
    info.textContent = count ? `${count} fotografías seleccionadas. Pulsa «Guardar cambios» para comenzar a subirlas.` : '';
  });
  const updateHeader = () => {
    const name = form.nombre.value.trim() || 'Producto sin nombre';
    const sku = card.dataset.sku;
    const color = form.color_caja.value.trim();
    const interior = form.color_interior.value.trim();
    card.querySelector('[data-card-name]').textContent = name;
    card.querySelector('[data-card-sku]').textContent = sku;
    card.querySelector('[data-card-color]').textContent = [color, interior ? `Interior ${interior}` : ''].filter(Boolean).join(' · ');
    card.dataset.search = normalizeSearch([sku, form.codigo_modelo.value, name, color, interior, form.descripcion.value, form.detalle_distintivo.value].filter(Boolean).join(' '));
    applyProductSearch();
  };

  const updatePriceFromMultiplier = type => {
    const base = Number(form.precio_base.value);
    const multiplier = Number(form[`multiplicador_${type}`].value);
    const priceInput = form[`precio_${type}`];
    priceInput.value = base > 0 && multiplier >= 0 ? roundPrice(base * multiplier) : '';
    updatePriceBadges();
  };

  const updateMultiplierFromPrice = type => {
    const base = Number(form.precio_base.value);
    const price = Number(form[`precio_${type}`].value);
    const multiplierInput = form[`multiplicador_${type}`];
    multiplierInput.value = base > 0 && price >= 0 ? roundMultiplier(price / base) : '';
    updatePriceBadges();
  };

  const updatePriceBadges = () => {
    const costDisplay = card.querySelector('[data-card-cost]');
    costDisplay.dataset.costValue = form.costo_propio.value;
    if (card.querySelector('.cost-tile').classList.contains('cost-visible')) costDisplay.textContent = formatAdminPrice(form.costo_propio.value);
    const ownCost = form.costo_propio.value;
    const providerProfit = calculateProfit(ownCost, Number(form.precio_base.value) * Number(form.factor_adquisicion.value));
    const wholesaleProfit = calculateProfit(form.precio_mayorista.value, ownCost);
    const retailProfit = calculateProfit(form.precio_minorista.value, ownCost);
    card.querySelector('[data-card-wholesale]').textContent = formatAdminPrice(form.precio_mayorista.value);
    card.querySelector('[data-card-retail]').textContent = formatAdminPrice(form.precio_minorista.value);
    card.querySelector('[data-card-provider-profit]').textContent = formatAdminPrice(providerProfit);
    card.querySelector('[data-card-wholesale-profit]').textContent = formatAdminPrice(wholesaleProfit);
    card.querySelector('[data-card-retail-profit]').textContent = formatAdminPrice(retailProfit);
    card.querySelector('[data-provider-profit]').textContent = formatAdminPrice(providerProfit);
    card.querySelector('[data-wholesale-profit]').textContent = formatAdminPrice(wholesaleProfit);
    card.querySelector('[data-retail-profit]').textContent = formatAdminPrice(retailProfit);
  };

  const recalculatePricesFromMultipliers = () => {
    updatePriceFromMultiplier('mayorista');
    updatePriceFromMultiplier('minorista');
  };

  const updateOwnCost = () => {
    const ownCost = calculateOwnCost(form.precio_base.value, form.factor_costo.value);
    form.costo_propio.value = ownCost === '' ? '' : ownCost;
    card.querySelector('[data-own-cost]').textContent = formatAdminPrice(ownCost);
    const costTile = card.querySelector('.cost-tile');
    const cardCost = card.querySelector('[data-card-cost]');
    cardCost.dataset.costValue = ownCost;
    cardCost.textContent = costTile.classList.contains('cost-visible') ? formatAdminPrice(ownCost) : '••••••';
    recalculatePricesFromMultipliers();
    updatePriceBadges();
  };

  const updateStock = () => {
    const stock = Math.max(0, Number(form.stock.value) || 0);
    const badge = card.querySelector('.admin-card-metrics .stock-tile');
    card.querySelector('[data-card-stock]').textContent = stock;
    badge.classList.toggle('out', stock <= 0);
  };

  form.precio_base.addEventListener('input', updateOwnCost);
  form.factor_costo.addEventListener('input', updateOwnCost);
  form.factor_adquisicion.addEventListener('input', updatePriceBadges);
  form.precio_mayorista.addEventListener('input', () => updateMultiplierFromPrice('mayorista'));
  form.precio_minorista.addEventListener('input', () => updateMultiplierFromPrice('minorista'));
  form.multiplicador_mayorista.addEventListener('input', () => updatePriceFromMultiplier('mayorista'));
  form.multiplicador_minorista.addEventListener('input', () => updatePriceFromMultiplier('minorista'));
  form.stock.addEventListener('input', updateStock);
  ['nombre','codigo_modelo','color_caja','color_interior','color_exterior_hex','color_interior_hex'].forEach(name => form[name].addEventListener('input', updateHeader));
  form.querySelectorAll('[data-rich-editor]').forEach(editor => editor.addEventListener('input', updateHeader));
  form.addEventListener('submit', e => save(e, card.dataset.sku));
  form.querySelector('[data-copy]').addEventListener('click', () => navigator.clipboard.writeText(descriptionText(form, card.dataset.sku)));
  form.querySelector('[data-share]').addEventListener('click', () => share(descriptionText(form, card.dataset.sku), card.dataset.firstImage, form.nombre.value));
  card.querySelector('[data-toggle-cost]').addEventListener('click', event => toggleCardCost(card, event.currentTarget));
  const gallery = form.querySelector('.photo-list');
  gallery?.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const figure = button.closest('figure');
    if (button.hasAttribute('data-move-photo')) {
      const sibling = button.dataset.movePhoto === '-1' ? figure.previousElementSibling : figure.nextElementSibling;
      if (sibling) gallery.insertBefore(button.dataset.movePhoto === '-1' ? figure : sibling, button.dataset.movePhoto === '-1' ? sibling : figure);
    }
    if (button.hasAttribute('data-set-cover-photo')) {
      form.imagen_portada_actual.value = figure.dataset.photoUrl;
      if (form.cover_photo) form.cover_photo.value = '';
      refreshCoverGallery();
      form.querySelector('[data-message]').textContent = 'Portada seleccionada. Pulsa Guardar cambios para aplicarla.';
    }
    if (button.hasAttribute('data-remove-photo')) await removePhotos(card, [figure.dataset.photoUrl]);
  });
  const selectButton = form.querySelector('[data-select-all-photos]');
  const bulkActions = form.querySelector('.gallery-bulk-actions');
  const deleteSelected = form.querySelector('[data-delete-selected-photos]');
  const checkboxes = () => [...gallery.querySelectorAll('[data-select-photo]')];
  const updateSelection = () => {
    const count = checkboxes().filter(input => input.checked).length;
    form.querySelector('[data-selection-count]').textContent = `${count} seleccionada${count === 1 ? '' : 's'}`;
    deleteSelected.disabled = count === 0;
    gallery.querySelectorAll('.gallery-photo').forEach(figure => figure.classList.toggle('is-selected', !!figure.querySelector('[data-select-photo]')?.checked));
  };
  const setSelectionMode = enabled => {
    selectButton.hidden = enabled;
    selectButton.setAttribute('aria-pressed', String(enabled));
    bulkActions.hidden = !enabled;
    gallery.classList.toggle('is-selecting', enabled);
    gallery.querySelectorAll('.gallery-photo-check').forEach(label => {
      label.hidden = !enabled;
      label.querySelector('input').checked = false;
    });
    updateSelection();
  };
  selectButton.addEventListener('click', () => setSelectionMode(true));
  form.querySelector('[data-cancel-selection]').addEventListener('click', () => setSelectionMode(false));
  form.querySelector('[data-check-all]').addEventListener('click', () => {
    const all = checkboxes();
    const shouldCheck = all.some(input => !input.checked);
    all.forEach(input => { input.checked = shouldCheck; });
    updateSelection();
  });
  gallery.addEventListener('change', event => {
    if (event.target.matches('[data-select-photo]')) updateSelection();
  });
  gallery.addEventListener('click', event => {
    if (!gallery.classList.contains('is-selecting')) return;
    const anchor = event.target.closest('.gallery-photo-frame a');
    if (!anchor) return;
    event.preventDefault();
    const checkbox = anchor.closest('figure').querySelector('[data-select-photo]');
    checkbox.checked = !checkbox.checked;
    updateSelection();
  });
  deleteSelected.addEventListener('click', async () => {
    const urls = [...gallery.querySelectorAll('figure[data-photo-url]')].filter(figure => figure.querySelector('[data-select-photo]')?.checked).map(figure => figure.dataset.photoUrl);
    if (urls.length) {
      await removePhotos(card, urls);
      setSelectionMode(false);
    }
  });
}

function toggleCardCost(card, button) {
  const tile = card.querySelector('.cost-tile');
  const value = card.querySelector('[data-card-cost]');
  const show = tile.classList.contains('cost-hidden');
  tile.classList.toggle('cost-hidden', !show);
  tile.classList.toggle('cost-visible', show);
  value.textContent = show ? formatAdminPrice(value.dataset.costValue) : '••••••';
  button.textContent = show ? 'Ocultar' : 'Mostrar';
  button.setAttribute('aria-label', show ? 'Ocultar monto del proveedor' : 'Mostrar monto del proveedor');
}

async function save(event, sku) {
  event.preventDefault(); const form = event.currentTarget; const message = form.querySelector('[data-message]');
  message.textContent = 'Preparando guardado…';
  const progressBox = form.querySelector('[data-upload-progress]');
  const progressBar = form.querySelector('[data-upload-bar]');
  const progressText = form.querySelector('[data-upload-text]');
  const saveButton = form.querySelector('button[type="submit"]');
  const selectedFiles = [...form.photos.files];
  saveButton.disabled = true;
  const showProgress = (completed, total, filename = '') => {
    progressBox.hidden = false;
    progressBar.max = Math.max(total, 1);
    progressBar.value = completed;
    progressText.textContent = completed < total
      ? `Subiendo fotografía ${completed + 1} de ${total}${filename ? ': ' + filename : ''}`
      : `${completed} de ${total} fotografías subidas. Guardando producto…`;
  };
  if (selectedFiles.length) showProgress(0, selectedFiles.length);
  const fixedSku = sku;
  let images = [...form.querySelectorAll('.photo-list figure[data-photo-url]')].map(figure => figure.dataset.photoUrl);
  let coverUrl = form.imagen_portada_actual?.value || null;
  try {
    images = images.concat(await uploadPhotos(fixedSku, selectedFiles, images.length, (completed, total, filename) => showProgress(completed, total, filename)));
    const coverFile = form.cover_photo?.files?.[0];
    if (coverFile) coverUrl = await uploadModelCover(form.codigo_modelo.value.trim() || fixedSku, coverFile);
  }
  catch (e) { message.textContent = e.message; saveButton.disabled = false; progressBox.hidden = true; return; }
  const retailPrice = nullableNumber(form.precio_minorista.value);
  const modelName = form.nombre_modelo.value.trim() || null;
  const setContents = form.contenido_set.value.trim() || null;
  const productCategory = form.categoria.value || null;
  const publicData = { nombre: form.nombre.value.trim(), nombre_modelo: modelName, categoria: productCategory, contenido_set: setContents, codigo_modelo: form.codigo_modelo.value.trim(), color_caja:form.color_caja.value.trim(), color_interior:form.color_interior.value.trim() || null, color_exterior_hex: normalizeAdminHex(form.color_exterior_hex.value) || null, color_interior_hex: normalizeAdminHex(form.color_interior_hex.value) || null, descripcion: sanitizeRichHtml(form.descripcion.value), detalle_distintivo: sanitizeRichHtml(form.detalle_distintivo.value), precio_minorista: retailPrice, imagenes: images, imagen_portada: coverUrl, actualizado_en:new Date().toISOString() };
  const privateData = { stock: Number(form.stock.value), precio_base: nullableNumber(form.precio_base.value), factor_costo: nullableNumber(form.factor_costo.value), factor_adquisicion: nullableNumber(form.factor_adquisicion.value), costo_propio: nullableNumber(form.costo_propio.value), multiplicador_mayorista: nullableNumber(form.multiplicador_mayorista.value), multiplicador_minorista: nullableNumber(form.multiplicador_minorista.value), actualizado_en:new Date().toISOString() };
  const modelCode = form.codigo_modelo.value.trim();
  const updates = [
    db.from('productos_publicos').update(publicData).eq('sku', sku),
    db.from('inventario_privado').update(privateData).eq('sku', sku)
  ];
  if (modelCode && coverUrl) updates.push(db.from('productos_publicos').update({ imagen_portada: coverUrl, actualizado_en:new Date().toISOString() }).eq('codigo_modelo', modelCode));
  if (modelCode && modelName) updates.push(db.from('productos_publicos').update({ nombre_modelo: modelName, actualizado_en:new Date().toISOString() }).eq('codigo_modelo', modelCode));
  if (modelCode) updates.push(db.from('productos_publicos').update({ categoria: productCategory, actualizado_en:new Date().toISOString() }).eq('codigo_modelo', modelCode));
  if (modelCode) updates.push(db.from('productos_publicos').update({ contenido_set: setContents, actualizado_en:new Date().toISOString() }).eq('codigo_modelo', modelCode));
  const results = await Promise.all(updates);
  const failed = results.find(result => result.error)?.error;
  if (failed) { message.textContent = `No se guardó: ${failed.message}`; saveButton.disabled = false; progressBox.hidden = true; return; }
  // Actualizar únicamente esta tarjeta, conservando el acordeón y la posición de lectura.
  const card = form.closest('.admin-card');
  const openSections = [...card.querySelectorAll('details')].map(section => section.open);
  const scrollBefore = window.scrollY;
  const [{ data: savedPublic, error: publicReadError }, { data: savedPrivate, error: privateReadError }] = await Promise.all([
    db.from('productos_publicos').select('*').eq('sku', sku).single(),
    db.from('inventario_privado').select('*').eq('sku', sku).single()
  ]);
  if (publicReadError || privateReadError) {
    message.textContent = 'Cambios guardados. Actualiza la página para ver las fotos nuevas.';
    saveButton.disabled = false;
    progressBox.hidden = true;
    return;
  }
  publicProducts = publicProducts.map(product => product.sku === sku ? savedPublic : (modelCode && product.codigo_modelo === modelCode ? { ...product, contenido_set: setContents, categoria: productCategory } : product));
  if (modelCode) document.querySelectorAll('.admin-card form').forEach(otherForm => {
    if (otherForm !== form && otherForm.codigo_modelo?.value.trim() === modelCode) { if (otherForm.contenido_set) otherForm.contenido_set.value = setContents || ''; if (otherForm.categoria) otherForm.categoria.value = productCategory || ''; }
  });
  const wrapper = document.createElement('div');
  wrapper.innerHTML = editor(savedPublic, savedPrivate);
  const refreshed = wrapper.firstElementChild;
  card.replaceWith(refreshed);
  refreshed.querySelectorAll('details').forEach((section, index) => { section.open = openSections[index] || false; });
  bindCard(refreshed);
  applyRoleRestrictions();
  applyProductSearch();
  refreshed.querySelector('[data-message]').textContent = 'Cambios guardados correctamente.';
  window.scrollTo({ top: scrollBefore, behavior: 'instant' });
}

async function uploadModelCover(modelCode, file) {
  const blob = await compress(file);
  const safeModel = String(modelCode || 'modelo').replace(/[^a-z0-9_-]+/gi, '-');
  const path = `portadas/${safeModel}/portada-${Date.now()}.jpg`;
  const { error } = await db.storage.from('productos').upload(path, blob, { contentType:'image/jpeg' });
  if (error) throw error;
  return db.storage.from('productos').getPublicUrl(path).data.publicUrl;
}

async function uploadPhotos(sku, files, existing, onProgress = () => {}) {
  
  const urls = [];
  for (let index = 0; index < files.length; index++) {
    onProgress(index, files.length, files[index].name);
    const blob = await compress(files[index]);
    const path = `${sku}/${Date.now()}-${index}.jpg`;
    const { error } = await db.storage.from('productos').upload(path, blob, { contentType:'image/jpeg' });
    if (error) throw error;
    urls.push(db.storage.from('productos').getPublicUrl(path).data.publicUrl);
    onProgress(index + 1, files.length);
  }
  return urls;
}

function compress(file) {
  return new Promise((resolve, reject) => { const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const scale = Math.min(1, 1600 / Math.max(img.width, img.height)); const canvas = document.createElement('canvas'); canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale); canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height); canvas.toBlob(blob => { URL.revokeObjectURL(url); blob ? resolve(blob) : reject(new Error('No se pudo procesar la fotografía.')); }, 'image/jpeg', .82); };
    img.onerror = () => reject(new Error('La fotografía no es válida.')); img.src = url;
  });
}

document.querySelector('#company-logo').addEventListener('change', event => {
  const file = event.target.files[0];
  if (!file) return;
  document.querySelector('#brand-logo-preview').src = URL.createObjectURL(file);
});

document.querySelector('#catalog-settings-form').addEventListener('submit', async event => {
  event.preventDefault();
  const message = document.querySelector('#catalog-settings-message');
  const name = document.querySelector('#company-name').value.trim();
  const logoFile = document.querySelector('#company-logo').files[0];
  message.textContent = 'Guardando configuración…';
  let logoUrl = catalogConfig.logo_url;
  try {
    if (logoFile) {
      const blob = await compress(logoFile);
      const path = `marca/logo-${Date.now()}.jpg`;
      const { error: uploadError } = await db.storage.from('productos').upload(path, blob, { contentType:'image/jpeg' });
      if (uploadError) throw uploadError;
      logoUrl = db.storage.from('productos').getPublicUrl(path).data.publicUrl;
    }
    const update = { nombre_empresa:name, logo_url:logoUrl, mostrar_precios:document.querySelector('#show-prices').checked, mostrar_costo_admin:document.querySelector('#show-admin-cost').checked, actualizado_en:new Date().toISOString() };
    const { error } = await db.from('configuracion_publica').update(update).eq('id','catalogo');
    if (error) throw error;
    catalogConfig = update;
    document.querySelector('#admin-company-name').textContent = name;
    document.querySelector('#brand-logo-preview').src = logoUrl || '../assets/logo.png';
    document.querySelector('#company-logo').value = '';
    message.textContent = 'Configuración guardada. El catálogo ya fue actualizado.';
    initializeCatalogPdf({ products: publicProducts, config: catalogConfig });
  } catch (error) { message.textContent = `No se guardó: ${error.message}`; }
});

async function removePhotos(card, urls) {
  const sku = card.dataset.sku;
  const message = card.querySelector('[data-message]');
  if (!urls.length || !confirm(`¿Eliminar ${urls.length} fotografía(s)?`)) return;
  const { data, error: readError } = await db.from('productos_publicos').select('imagenes,imagen_portada').eq('sku', sku).single();
  if (readError) { message.textContent = readError.message; return; }
  const remaining = (data.imagenes || []).filter(url => !urls.includes(url));
  const coverRemoved = urls.includes(data.imagen_portada);
  const nextCover = coverRemoved ? (remaining[0] || null) : data.imagen_portada;
  const { error: updateError } = await db.from('productos_publicos').update({ imagenes: remaining, imagen_portada: nextCover }).eq('sku', sku);
  if (updateError) { message.textContent = updateError.message; return; }
  urls.forEach(url => card.querySelectorAll('.photo-list figure').forEach(figure => {
    if (figure.dataset.photoUrl === url) figure.remove();
  }));
  const gallery = card.querySelector('.photo-list');
  if (!remaining.length && gallery && !gallery.querySelector('.gallery-empty')) gallery.innerHTML = '<div class="gallery-empty"><img src="../assets/logo.png" alt="Logo Importadora A y N"><p>Este producto aún no tiene fotografías.</p></div>';

  const photoCount = card.querySelector('.photos-section')?.closest('details')?.querySelector('summary small');
  if (photoCount) photoCount.textContent = `${remaining.length} imagen(es)`;
  card.dataset.firstImage = remaining[0] || '';
  card.querySelector('.admin-thumb').src = remaining[0] || nextCover || '../assets/logo.png';
  card.querySelector('input[name="imagen_portada_actual"]').value = nextCover || '';
  const coverPreview = card.querySelector('[data-cover-preview]');
  if (coverPreview) coverPreview.src = nextCover || '../assets/logo.png';
  const { data: references, error: referenceError } = await db.from('productos_publicos').select('imagenes,imagen_portada');
  if (referenceError) { message.textContent = 'Fotos retiradas del producto. No se pudo comprobar su eliminación física.'; return; }
  const referenced = new Set(references.flatMap(item => [...(item.imagenes || []), item.imagen_portada].filter(Boolean)));
  const paths = urls.filter(url => !referenced.has(url)).map(url => {
    try {
      const parsed = new URL(url);
      const marker = '/storage/v1/object/public/productos/';
      return parsed.pathname.includes(marker) ? decodeURIComponent(parsed.pathname.split(marker)[1]) : null;
    } catch { return null; }
  }).filter(Boolean);
  if (paths.length) {
    const { error: storageError } = await db.storage.from('productos').remove(paths);
    if (storageError) { message.textContent = 'Fotos retiradas del producto; Storage requiere revisión: ' + storageError.message; return; }
  }
  card.querySelectorAll('.gallery-photo').forEach(figure => {
    const isCover = figure.dataset.photoUrl === (nextCover || '');
    figure.classList.toggle('is-cover', isCover);
    figure.querySelector('.gallery-cover-badge').hidden = !isCover;
    const btn = figure.querySelector('[data-set-cover-photo]');
    btn.disabled = isCover;
    btn.textContent = isCover ? '★ Portada actual' : '☆ Usar como portada';
  });
  message.textContent = 'Fotografías eliminadas. La galería permanece abierta.';
}

function descriptionText(form, sku) {
  const retailPrice = Number(form.precio_minorista.value);
  const price = retailPrice > 0 ? `Bs ${formatNumber(retailPrice)}` : 'Consultar precio';
  const availability = Number(form.stock.value) > 0 ? 'Disponible' : 'Agotado';
  return applyTemplate(shareTemplate, {
    nombre: form.nombre.value.trim(), descripcion: richText(form.descripcion.value),
    detalle: richText(form.detalle_distintivo.value), precio: price,
    disponibilidad: availability, codigo: sku,
    enlace: new URL('../', location.href).href
  });
}

function applyTemplate(template, values) {
  return template.replace(/\{(nombre|descripcion|detalle|precio|disponibilidad|codigo|enlace)\}/g, (_match, key) => values[key] ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

function updateTemplatePreview() {
  const template = document.querySelector('#share-template').value;
  document.querySelector('#template-preview').textContent = applyTemplate(template, {
    nombre:'Set Ejecutivo TOMI para Hombre', descripcion:'Un set de estilo sobrio y funcional.',
    detalle:'Incluye reloj de pulsera, billetera y bolígrafo.', precio:'Bs 180',
    disponibilidad:'Disponible', codigo:'GFT-M-003-NE', enlace:new URL('../', location.href).href
  });
}

document.querySelector('#share-template').addEventListener('input', updateTemplatePreview);
document.querySelectorAll('[data-variable]').forEach(button => button.addEventListener('click', () => {
  const textarea = document.querySelector('#share-template');
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  textarea.setRangeText(button.dataset.variable, start, end, 'end');
  textarea.focus();
  updateTemplatePreview();
}));
document.querySelector('#reset-template').addEventListener('click', () => {
  document.querySelector('#share-template').value = DEFAULT_TEMPLATE;
  updateTemplatePreview();
});
document.querySelector('#template-form').addEventListener('submit', async event => {
  event.preventDefault();
  const message = document.querySelector('#template-message');
  const template = document.querySelector('#share-template').value.trim();
  if (!template) { document.querySelector('#share-template').value = DEFAULT_TEMPLATE; updateTemplatePreview(); message.textContent = 'Se restauró el texto original porque el mensaje no puede quedar vacío.'; return; }
  message.textContent = 'Guardando…';
  const { error } = await db.from('configuracion_publica').update({ plantilla_whatsapp: template, actualizado_en: new Date().toISOString() }).eq('id', 'catalogo');
  if (error) message.textContent = `No se guardó: ${error.message}`;
  else { shareTemplate = template; message.textContent = 'Plantilla guardada.'; }
});
updateTemplatePreview();
async function share(value, imageUrl, productName) {
  if (navigator.share && imageUrl) {
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      const extension = blob.type === 'png' ? 'png' : blob.type === 'webp' ? 'webp' : 'jpg';
      const safeName = productName.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
      const file = new File([blob], `${safeName}.${extension}`, { type: blob.type || 'image/jpeg' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title: productName, text: value, files: [file] });
        return;
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  if (navigator.share) {
    try { await navigator.share({ title: productName, text: value }); return; }
    catch (error) { if (error?.name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(value)}`, '_blank', 'noopener');
}
function attr(v) { return String(v ?? '').replace(/[&"]/g, c => c === '&' ? '&amp;' : '&quot;'); }
function text(v) { return String(v ?? '').replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }

function calculateOwnCost(baseValue, factorValue) {
  const base = Number(baseValue);
  const factor = Number(factorValue);
  return base >= 0 && factor >= 0 && Number.isFinite(base) && Number.isFinite(factor) ? roundPrice(base * factor) : '';
}

function calculateProfit(totalValue, costValue) {
  const total = Number(totalValue);
  const cost = Number(costValue);
  return Number.isFinite(total) && Number.isFinite(cost) ? roundPrice(total - cost) : '';
}

function calculateMultiplier(baseValue, priceValue, fallbackValue = null) {
  const base = Number(baseValue);
  const price = Number(priceValue);
  if (base > 0 && Number.isFinite(price)) return roundMultiplier(price / base);
  const fallback = Number(fallbackValue);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : null;
}

function roundPrice(value) { return Math.round((Number(value) + Number.EPSILON) * 100) / 100; }
function roundMultiplier(value) {
  return Math.round(Number(value) * 10000) / 10000;
}

function formatMultiplier(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? `${amount.toFixed(2)}×` : '—';
}

function nullableNumber(value) {
  return value === '' ? null : Number(value);
}

function formatNumber(value) {
  return new Intl.NumberFormat('es-BO', { maximumFractionDigits: 2 }).format(Number(value));
}

function normalizeSearch(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function formatAdminPrice(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 'Bs —';
  if (amount < 0) return `-Bs ${Math.abs(Math.round(amount))}`;
  return `Bs ${Math.round(amount)}`;
}


function buildProfitabilityRow(product, inventory) {
  const stock = Math.max(0, Number(inventory.stock) || 0);
  const base = Number(inventory.precio_base) || 0;
  const factor = Number(inventory.factor_costo ?? 2.6) || 0;
  const providerReceives = Number(inventory.costo_propio) || calculateOwnCost(base, factor) || 0;
  const wholesalePrice = Number(inventory.precio_mayorista) || 0;
  const retailPrice = Number(inventory.precio_minorista) || 0;
  const providerProfit = calculateProfit(providerReceives, base * Number(inventory.factor_adquisicion ?? 2.2)) || 0;
  const wholesaleProfit = calculateProfit(wholesalePrice, providerReceives) || 0;
  const retailProfit = calculateProfit(retailPrice, providerReceives) || 0;
  return {
    sku: product.sku,
    name: product.nombre || 'Producto sin nombre',
    color: [product.color_caja, product.color_interior ? `Interior ${product.color_interior}` : ''].filter(Boolean).join(' · '),
    image: (product.imagenes || [])[0] || '../assets/logo.png',
    stock,
    providerReceives,
    providerProfit,
    wholesalePrice,
    wholesaleProfit,
    retailPrice,
    retailProfit,
    search: normalizeSearch([product.sku, product.codigo_modelo, product.nombre, product.color_caja, product.color_interior].filter(Boolean).join(' '))
  };
}

function renderProfitability() {
  const summary = document.querySelector('#profitability-summary');
  const detail = document.querySelector('#profitability-detail');
  if (!summary || !detail) return;
  const totals = profitabilityRows.reduce((acc, row) => {
    acc.units += row.stock;
    acc.providerReceives += row.providerReceives * row.stock;
    acc.providerProfit += row.providerProfit * row.stock;
    acc.wholesaleProfit += row.wholesaleProfit * row.stock;
    acc.retailProfit += row.retailProfit * row.stock;
    return acc;
  }, { units:0, providerReceives:0, providerProfit:0, wholesaleProfit:0, retailProfit:0 });
  summary.innerHTML = `
    <article class="profit-summary-card"><small>Unidades disponibles</small><strong>${totals.units}</strong><span>Stock total registrado</span></article>
    <article class="profit-summary-card internal"><small>Proveedor recibe</small><strong>${formatAdminPrice(totals.providerReceives)}</strong><span>Total según stock</span></article>
    <article class="profit-summary-card"><small>Ganancia del proveedor</small><strong>${formatAdminPrice(totals.providerProfit)}</strong><span>Potencial según stock</span></article>
    <article class="profit-summary-card wholesale"><small>Tu ganancia mayorista</small><strong>${formatAdminPrice(totals.wholesaleProfit)}</strong><span>Potencial según stock</span></article>
    <article class="profit-summary-card retail"><small>Tu ganancia minorista</small><strong>${formatAdminPrice(totals.retailProfit)}</strong><span>Potencial según stock</span></article>`;
  applyProfitabilitySearch();
}

function profitabilityRowMarkup(row) {
  return `<article class="profitability-row" data-profit-search="${attr(row.search)}">
    <div class="profit-product-cell" data-label="Producto">
      <img src="${attr(row.image)}" alt="Miniatura de ${attr(row.name)}">
      <div><strong>${text(row.name)}</strong><small>${text(row.sku)}</small><span>${text(row.color)}</span></div>
    </div>
    <div class="profit-cell stock" data-label="Stock"><strong>${row.stock}</strong><small>unidades</small></div>
    <div class="profit-cell" data-label="Proveedor recibe"><strong>${formatAdminPrice(row.providerReceives)}</strong><small>${formatAdminPrice(row.providerReceives * row.stock)} total</small></div>
    <div class="profit-cell" data-label="Gana proveedor"><strong>${formatAdminPrice(row.providerProfit)}</strong><small>${formatAdminPrice(row.providerProfit * row.stock)} total</small></div>
    <div class="profit-cell wholesale" data-label="Mayorista"><strong>${formatAdminPrice(row.wholesalePrice)}</strong><small>Ganas ${formatAdminPrice(row.wholesaleProfit)}</small><em>${formatAdminPrice(row.wholesaleProfit * row.stock)} total</em></div>
    <div class="profit-cell retail" data-label="Minorista"><strong>${formatAdminPrice(row.retailPrice)}</strong><small>Ganas ${formatAdminPrice(row.retailProfit)}</small><em>${formatAdminPrice(row.retailProfit * row.stock)} total</em></div>
  </article>`;
}

function applyProfitabilitySearch() {
  const input = document.querySelector('#profitability-search');
  const clear = document.querySelector('#clear-profitability-search');
  const count = document.querySelector('#profitability-result-count');
  const empty = document.querySelector('#profitability-empty');
  const detail = document.querySelector('#profitability-detail');
  if (!input || !detail) return;
  const query = normalizeSearch(input.value);
  const rows = profitabilityRows.filter(row => !query || row.search.includes(query));
  detail.innerHTML = `<div class="profitability-table-head" aria-hidden="true"><span>Producto</span><span>Stock</span><span>Proveedor recibe</span><span>Gana proveedor</span><span>Mayorista</span><span>Minorista</span></div>${rows.map(profitabilityRowMarkup).join('')}`;
  clear.hidden = !query;
  count.textContent = query ? `${rows.length} de ${profitabilityRows.length} productos` : `${profitabilityRows.length} productos`;
  empty.hidden = rows.length > 0 || profitabilityRows.length === 0;
}

const profitabilitySearch = document.querySelector('#profitability-search');
const clearProfitabilitySearch = document.querySelector('#clear-profitability-search');
if (profitabilitySearch) profitabilitySearch.addEventListener('input', applyProfitabilitySearch);
if (clearProfitabilitySearch) clearProfitabilitySearch.addEventListener('click', () => {
  profitabilitySearch.value = '';
  applyProfitabilitySearch();
  profitabilitySearch.focus();
});

function applyProductSearch() {
  const cards = [...list.querySelectorAll('.admin-card')];
  const query = normalizeSearch(productSearch.value);
  let visible = 0;
  cards.forEach(card => {
    const matches = !query || card.dataset.search.includes(query);
    card.hidden = !matches;
    if (matches) visible += 1;
  });
  clearProductSearch.hidden = !query;
  noSearchResults.hidden = visible > 0 || cards.length === 0;
  searchResultCount.textContent = query ? `${visible} de ${cards.length} productos` : `${cards.length} productos`;
}

productSearch.addEventListener('input', applyProductSearch);
clearProductSearch.addEventListener('click', () => {
  productSearch.value = '';
  applyProductSearch();
  productSearch.focus();
});
