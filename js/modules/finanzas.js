/*
===========================================
Importadora A&N
Módulo: Finanzas — experiencia mobile-first
Fuente de verdad: ventas, detalle_ventas y liquidaciones_proveedor.
Los agregados mensuales se consultan mediante RPC con paginación completa
para movimientos; este módulo no escribe ni modifica datos financieros.
===========================================
*/

let context = null;
let loaded = false;
let loadingPromise = null;
let allSales = [];
let allSettlements = [];
let monthlyHistory = [];
let historicalSummary = null;
let selectedMonth = '';
let activeView = 'overview';
let searchTerm = '';
let eventsBound = false;

const $ = selector => document.querySelector(selector);

export function initializeFinance(options) {
  context = options;
  selectedMonth = currentMonthKey();
  bindEvents();
}

export function invalidateFinance() {
  loaded = false;
}

export function openFinance() {
  ensureLoaded();
}

function bindEvents() {
  if (eventsBound) return;
  eventsBound = true;

  document.querySelectorAll('[data-finance-view]').forEach(button => {
    button.addEventListener('click', () => setView(button.dataset.financeView));
  });

  $('#finance-refresh')?.addEventListener('click', () => {
    loaded = false;
    ensureLoaded();
  });

  $('#finance-month')?.addEventListener('change', event => {
    selectedMonth = event.target.value || 'all';
    renderMovements();
  });

  $('#finance-search')?.addEventListener('input', event => {
    searchTerm = event.target.value.trim().toLocaleLowerCase('es-BO');
    renderSalesList();
  });

  $('#finance-export-csv')?.addEventListener('click', exportMonthlyCsv);
  $('#finance-export-pdf')?.addEventListener('click', exportMonthlyPdf);
  $('#finance-detail-close')?.addEventListener('click', closeSaleDetail);
  $('#finance-detail-modal')?.addEventListener('click', event => {
    if (event.target.id === 'finance-detail-modal') closeSaleDetail();
  });
}

function setView(view) {
  activeView = view;
  document.querySelectorAll('.finance-view-switch [data-finance-view]').forEach(button => {
    const active = button.dataset.financeView === view;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('[data-finance-view-panel]').forEach(panel => {
    panel.hidden = panel.dataset.financeViewPanel !== view;
  });
  if (view === 'movements') renderMovements();
  if (view === 'provider') renderProvider();
}

async function fetchAllRows(buildQuery, pageSize = 500) {
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await withTimeout(
      buildQuery().range(offset, offset + pageSize - 1),
      15000
    );
    if (error) throw error;
    const page = data || [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

function ensureLoaded() {
  if (loaded) {
    renderAll();
    return Promise.resolve();
  }
  if (loadingPromise) return loadingPromise;

  const status = $('#finance-status');
  if (status) {
    status.hidden = false;
    status.textContent = 'Cargando información financiera…';
  }

  loadingPromise = Promise.all([
    fetchAllRows(() => context.db
      .from('ventas')
      .select('id,numero,fecha,cliente_nombre,cliente_telefono,metodo_pago,observacion,estado,total_venta,total_costo_proveedor,total_otros_gastos,total_ganancia')
      .eq('estado', 'completada')
      .order('fecha', { ascending: false })
      .order('numero', { ascending: false })),
    fetchAllRows(() => context.db
      .from('liquidaciones_proveedor')
      .select('id,fecha,monto,metodo_pago,referencia,observacion,comprobante_url,estado')
      .order('fecha', { ascending: false })),
    withTimeout(context.db.rpc('obtener_resumen_financiero', {
      p_desde: null,
      p_hasta: null
    }), 12000),
    withTimeout(context.db.rpc('obtener_historial_financiero_mensual'), 12000)
  ]).then(([sales, settlements, summaryResult, monthlyResult]) => {
    if (summaryResult.error) throw summaryResult.error;
    if (monthlyResult.error) throw monthlyResult.error;

    allSales = sales;
    allSettlements = settlements.filter(item => item.estado === 'registrada');
    historicalSummary = Array.isArray(summaryResult.data)
      ? (summaryResult.data[0] || null)
      : summaryResult.data;
    monthlyHistory = monthlyResult.data || [];

    const monthExists = monthlyHistory.some(item => monthKeyFromDate(item.mes) === selectedMonth);
    if (!monthExists && selectedMonth !== 'all') selectedMonth = 'all';

    const monthInput = $('#finance-month');
    if (monthInput) monthInput.value = selectedMonth;

    loaded = true;
    if (status) status.hidden = true;
    renderAll();
  }).catch(error => {
    console.error('Error al cargar finanzas:', error);
    loaded = false;
    if (status) {
      status.hidden = false;
      status.textContent = 'No se pudo cargar el reporte completo. No se mostrarán cifras parciales. Intenta actualizar.';
    }
  }).finally(() => {
    loadingPromise = null;
  });

  return loadingPromise;
}

function renderAll() {
  renderSummary();
  renderMonthlyHistory();
  renderMonthlyChart();
  renderMovements();
  renderProvider();
}

function renderSummary() {
  const container = $('#finance-historical-cards');
  if (!container) return;

  const summary = historicalSummary || {};
  const income = Number(summary.ingresos) || 0;
  const gain = Number(summary.ganancia_real) || 0;
  const providerGenerated = Number(summary.costo_proveedor_generado) || 0;
  const paid = Number(summary.pagado_proveedor) || 0;
  const pending = Number(summary.saldo_pendiente_proveedor) || 0;
  const salesCount = Number(summary.ventas_completadas) || 0;
  const margin = income > 0 ? (gain / income) * 100 : 0;

  container.innerHTML = [
    kpiCard('Ingresos históricos', money(income), `${salesCount} ventas completadas`),
    kpiCard('Nuestra ganancia', money(gain), `Margen histórico ${margin.toFixed(1)}%`, 'positive'),
    kpiCard('Costo generado proveedor', money(providerGenerated), `${money(paid)} ya liquidado`, 'provider'),
    kpiCard('Pendiente proveedor', money(pending), 'Saldo acumulado por entregar', pending > 0 ? 'warning' : '')
  ].join('');

  const recent = $('#finance-recent-sales');
  if (recent) {
    recent.innerHTML = allSales.slice(0, 3).map(sale => compactSaleCard(sale, false)).join('')
      || emptyState('Todavía no hay ventas completadas.');
  }

  const latestPayment = $('#finance-last-settlement');
  if (latestPayment) {
    const item = allSettlements[0];
    latestPayment.innerHTML = item
      ? settlementCard(item)
      : emptyState('Todavía no hay liquidaciones registradas al proveedor.');
  }
}

function renderMonthlyHistory() {
  const container = $('#finance-monthly-history');
  if (!container) return;

  if (!monthlyHistory.length) {
    container.innerHTML = emptyState('Todavía no hay movimientos financieros por mes.');
    return;
  }

  container.innerHTML = monthlyHistory.map(row => {
    const key = monthKeyFromDate(row.mes);
    const margin = Number(row.ingresos) > 0
      ? (Number(row.ganancia_real) / Number(row.ingresos)) * 100
      : 0;
    return `
      <button class="finance-month-card" type="button" data-finance-month="${escapeHtml(key)}">
        <span class="finance-month-card-heading">
          <strong>${escapeHtml(formatMonthLabel(key))}</strong>
          <small>${Number(row.ventas_completadas) || 0} ventas <span aria-hidden="true">›</span></small>
        </span>
        <span class="finance-month-card-metrics">
          <span><small>Vendido</small><strong>${money(row.ingresos)}</strong></span>
          <span><small>Ganancia</small><strong class="tone-positive">${money(row.ganancia_real)}</strong></span>
          <span><small>Proveedor</small><strong>${money(row.costo_proveedor_generado)}</strong></span>
        </span>
        <span class="finance-month-card-footer">
          <span>Liquidado: ${money(row.liquidado)}</span>
          <span>Margen: ${margin.toFixed(1)}%</span>
        </span>
      </button>`;
  }).join('');

  container.querySelectorAll('[data-finance-month]').forEach(button => {
    button.addEventListener('click', () => {
      selectedMonth = button.dataset.financeMonth;
      const monthInput = $('#finance-month');
      if (monthInput) monthInput.value = selectedMonth;
      setView('movements');
    });
  });
}


function renderMonthlyChart() {
  const container = $('#finance-monthly-chart');
  if (!container) return;

  const rows = monthlyHistory.slice(0, 6).reverse();
  if (!rows.length) {
    container.innerHTML = emptyState('Aún no hay datos suficientes para mostrar la evolución mensual.');
    return;
  }

  const values = rows.flatMap(row => [
    Number(row.ingresos) || 0,
    Number(row.costo_proveedor_generado) || 0,
    Number(row.ganancia_real) || 0
  ]);
  const maxValue = Math.max(...values, 1);

  container.innerHTML = `
    <div class="finance-chart-axis" aria-hidden="true">
      <span>${money(maxValue)}</span>
      <span>${money(maxValue / 2)}</span>
      <span>Bs 0</span>
    </div>
    <div class="finance-chart-plot">
      <div class="finance-chart-gridlines" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="finance-chart-months">
        ${rows.map(row => {
          const key = monthKeyFromDate(row.mes);
          const income = Number(row.ingresos) || 0;
          const cost = Number(row.costo_proveedor_generado) || 0;
          const gain = Number(row.ganancia_real) || 0;
          const month = formatMonthLabel(key).split(' ')[0].slice(0, 3);
          const bar = (value, label, tone) => `
            <span class="finance-chart-bar ${tone}" style="height:${Math.max(value > 0 ? 2 : 0, (value / maxValue) * 100)}%"
              role="img" aria-label="${escapeHtml(label)}: ${escapeHtml(money(value))}"
              title="${escapeHtml(label)}: ${escapeHtml(money(value))}"></span>`;
          return `
            <button class="finance-chart-month" type="button" data-finance-month="${escapeHtml(key)}"
              aria-label="Ver detalle de ${escapeHtml(formatMonthLabel(key))}">
              <span class="finance-chart-bar-group">
                ${bar(income, 'Ingresos', 'income')}
                ${bar(cost, 'Costo proveedor', 'cost')}
                ${bar(gain, 'Ganancia', 'gain')}
              </span>
              <span class="finance-chart-month-label">${escapeHtml(month)}</span>
            </button>`;
        }).join('')}
      </div>
    </div>`;

  container.querySelectorAll('[data-finance-month]').forEach(button => {
    button.addEventListener('click', () => {
      selectedMonth = button.dataset.financeMonth;
      const monthInput = $('#finance-month');
      if (monthInput) monthInput.value = selectedMonth;
      setView('movements');
    });
  });
}

function renderMovements() {
  const monthInput = $('#finance-month');
  if (!monthInput) return;

  const currentValue = selectedMonth || 'all';
  monthInput.innerHTML = [
    '<option value="all">Todos los meses</option>',
    ...monthlyHistory.map(row => {
      const key = monthKeyFromDate(row.mes);
      return `<option value="${escapeHtml(key)}">${escapeHtml(formatMonthLabel(key))}</option>`;
    })
  ].join('');
  monthInput.value = currentValue;

  const sales = getPeriodSales();
  const settlements = getPeriodSettlements();
  const totals = sales.reduce((acc, sale) => {
    acc.income += Number(sale.total_venta) || 0;
    acc.provider += Number(sale.total_costo_proveedor) || 0;
    acc.gain += Number(sale.total_ganancia) || 0;
    return acc;
  }, { income: 0, provider: 0, gain: 0 });
  const paid = settlements.reduce((sum, item) => sum + (Number(item.monto) || 0), 0);
  const count = sales.length;
  const margin = totals.income > 0 ? (totals.gain / totals.income) * 100 : 0;

  const title = $('#finance-period-title');
  if (title) title.textContent = selectedMonth === 'all'
    ? 'Historial completo'
    : formatMonthLabel(selectedMonth);

  const cards = $('#finance-period-cards');
  if (cards) {
    cards.innerHTML = [
      kpiCard('Ventas', String(count), money(totals.income) + ' vendidos'),
      kpiCard('Ganancia', money(totals.gain), `Margen ${margin.toFixed(1)}%`, 'positive'),
      kpiCard('Costo proveedor', money(totals.provider), 'Generado por estas ventas', 'provider'),
      kpiCard('Liquidado', money(paid), `${settlements.length} pagos registrados`)
    ].join('');
  }

  renderSalesList();
  const paymentList = $('#finance-period-settlements');
  if (paymentList) {
    paymentList.innerHTML = settlements.length
      ? settlements.map(settlementCard).join('')
      : emptyState('No hay liquidaciones registradas en este período.');
  }
}

function getPeriodSales() {
  return selectedMonth === 'all'
    ? allSales
    : allSales.filter(sale => monthKeyFromIso(sale.fecha) === selectedMonth);
}

function getPeriodSettlements() {
  return selectedMonth === 'all'
    ? allSettlements
    : allSettlements.filter(item => monthKeyFromIso(item.fecha) === selectedMonth);
}

function renderSalesList() {
  const container = $('#finance-sales-list');
  if (!container) return;

  const sales = getPeriodSales().filter(sale => {
    if (!searchTerm) return true;
    const searchable = [
      sale.numero,
      sale.cliente_nombre,
      sale.cliente_telefono,
      sale.metodo_pago,
      formatDate(sale.fecha)
    ].join(' ').toLocaleLowerCase('es-BO');
    return searchable.includes(searchTerm);
  });

  container.innerHTML = sales.length
    ? sales.map(sale => compactSaleCard(sale, true)).join('')
    : emptyState(searchTerm ? 'No se encontraron ventas con esa búsqueda.' : 'No hay ventas en este período.');

  container.querySelectorAll('[data-sale-detail]').forEach(button => {
    button.addEventListener('click', () => showSaleDetail(button.dataset.saleDetail));
  });
}

function compactSaleCard(sale, showDetailsButton = true) {
  return `
    <article class="finance-sale-card">
      <div class="finance-sale-card-top">
        <div><strong>Venta #${escapeHtml(sale.numero || '—')}</strong><small>${escapeHtml(formatDate(sale.fecha))}</small></div>
        <strong class="finance-sale-total">${money(sale.total_venta)}</strong>
      </div>
      <div class="finance-sale-card-client">
        <span>${escapeHtml(sale.cliente_nombre || 'Cliente general')}</span>
        <small>${escapeHtml(sale.metodo_pago || 'Pago no especificado')}</small>
      </div>
      <div class="finance-sale-card-bottom">
        <span>Proveedor: ${money(sale.total_costo_proveedor)}</span>
        <strong>Ganancia: ${money(sale.total_ganancia)}</strong>
      </div>
      ${showDetailsButton ? `<button class="finance-detail-link" type="button" data-sale-detail="${escapeHtml(sale.id)}">Ver detalle de venta <span aria-hidden="true">›</span></button>` : ''}
    </article>`;
}

function renderProvider() {
  const cards = $('#finance-provider-cards');
  const summary = historicalSummary || {};
  if (cards) {
    cards.innerHTML = [
      kpiCard('Costo generado', money(summary.costo_proveedor_generado), 'Suma de ventas completadas', 'provider'),
      kpiCard('Pagado al proveedor', money(summary.pagado_proveedor), 'Liquidaciones registradas'),
      kpiCard('Saldo pendiente', money(summary.saldo_pendiente_proveedor), 'Generado menos liquidado', Number(summary.saldo_pendiente_proveedor) > 0 ? 'warning' : '')
    ].join('');
  }

  const list = $('#finance-provider-payments');
  if (list) {
    list.innerHTML = allSettlements.length
      ? allSettlements.map(settlementCard).join('')
      : emptyState('Aún no hay pagos registrados. Cuando registres una liquidación, aparecerá aquí.');
  }
}

function settlementCard(item) {
  return `
    <article class="finance-settlement-card">
      <div class="finance-settlement-card-top">
        <strong>${money(item.monto)}</strong>
        <small>${escapeHtml(formatDate(item.fecha))}</small>
      </div>
      <p>${escapeHtml(item.metodo_pago || 'Método no especificado')}${item.referencia ? ` · Ref. ${escapeHtml(item.referencia)}` : ''}</p>
      ${item.observacion ? `<small>${escapeHtml(item.observacion)}</small>` : ''}
    </article>`;
}

async function showSaleDetail(saleId) {
  const sale = allSales.find(item => item.id === saleId);
  if (!sale) return;

  const modal = $('#finance-detail-modal');
  const title = $('#finance-detail-title');
  const meta = $('#finance-detail-meta');
  const items = $('#finance-detail-items');
  const totals = $('#finance-detail-totals');
  if (!modal || !items || !totals) return;

  title.textContent = `Venta #${sale.numero || '—'}`;
  meta.textContent = `${formatDate(sale.fecha)} · ${sale.cliente_nombre || 'Cliente general'}`;
  items.innerHTML = '<p class="finance-loading-inline">Cargando productos…</p>';
  totals.innerHTML = '';
  modal.hidden = false;

  try {
    const { data, error } = await withTimeout(
      context.db.from('detalle_ventas')
        .select('producto_nombre,codigo_modelo,color_caja,cantidad,precio_venta_unitario,subtotal,costo_proveedor_total,ganancia_real')
        .eq('venta_id', sale.id)
        .order('creado_en', { ascending: true }),
      12000
    );
    if (error) throw error;

    items.innerHTML = (data || []).map(item => `
      <div class="finance-detail-product">
        <div><strong>${escapeHtml(item.producto_nombre)}</strong><small>${escapeHtml([item.codigo_modelo, item.color_caja].filter(Boolean).join(' · '))}</small></div>
        <span>${Number(item.cantidad) || 0} × ${money(item.precio_venta_unitario)}</span>
        <strong>${money(item.subtotal)}</strong>
      </div>`).join('') || emptyState('No se encontraron productos asociados a esta venta.');

    totals.innerHTML = `
      <div><span>Total venta</span><strong>${money(sale.total_venta)}</strong></div>
      <div><span>Costo proveedor</span><strong>${money(sale.total_costo_proveedor)}</strong></div>
      <div><span>Nuestra ganancia</span><strong class="tone-positive">${money(sale.total_ganancia)}</strong></div>
      ${sale.observacion ? `<p>${escapeHtml(sale.observacion)}</p>` : ''}`;
  } catch (error) {
    console.error('Error al consultar detalle de venta:', error);
    items.innerHTML = emptyState('No se pudo cargar el detalle. Intenta nuevamente.');
  }
}

function closeSaleDetail() {
  const modal = $('#finance-detail-modal');
  if (modal) modal.hidden = true;
}

function exportMonthlyCsv() {
  const sales = getPeriodSales();
  const settlements = getPeriodSettlements();
  const periodLabel = selectedMonth === 'all' ? 'Historial completo' : formatMonthLabel(selectedMonth);
  const totals = sales.reduce((acc, sale) => {
    acc.income += Number(sale.total_venta) || 0;
    acc.provider += Number(sale.total_costo_proveedor) || 0;
    acc.gain += Number(sale.total_ganancia) || 0;
    return acc;
  }, { income: 0, provider: 0, gain: 0 });
  const paid = settlements.reduce((sum, item) => sum + (Number(item.monto) || 0), 0);

  const rows = [
    ['Reporte financiero', periodLabel],
    ['Ventas completadas', String(sales.length)],
    ['Total vendido (Bs)', totals.income.toFixed(2)],
    ['Costo proveedor generado (Bs)', totals.provider.toFixed(2)],
    ['Nuestra ganancia (Bs)', totals.gain.toFixed(2)],
    ['Liquidado al proveedor (Bs)', paid.toFixed(2)],
    [],
    ['Número', 'Fecha', 'Cliente', 'Teléfono', 'Método de pago', 'Total venta', 'Costo proveedor', 'Ganancia']
  ];

  for (const sale of sales) {
    rows.push([
      `#${sale.numero || ''}`,
      formatDate(sale.fecha),
      sale.cliente_nombre || 'Cliente general',
      sale.cliente_telefono || '',
      sale.metodo_pago || '',
      Number(sale.total_venta || 0).toFixed(2),
      Number(sale.total_costo_proveedor || 0).toFixed(2),
      Number(sale.total_ganancia || 0).toFixed(2)
    ]);
  }

  rows.push([], ['LIQUIDACIONES AL PROVEEDOR'], ['Fecha', 'Monto', 'Método', 'Referencia', 'Observación']);
  for (const item of settlements) {
    rows.push([formatDate(item.fecha), Number(item.monto || 0).toFixed(2), item.metodo_pago || '', item.referencia || '', item.observacion || '']);
  }

  const csv = rows.map(line => line.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  downloadBlob(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }), `finanzas-${selectedMonth === 'all' ? 'historial' : selectedMonth}.csv`);
}

function exportMonthlyPdf() {
  const JsPdf = window.jspdf?.jsPDF;
  if (!JsPdf) {
    alert('No se pudo cargar el generador PDF en este navegador.');
    return;
  }

  const sales = getPeriodSales();
  const settlements = getPeriodSettlements();
  const periodLabel = selectedMonth === 'all' ? 'Historial completo' : formatMonthLabel(selectedMonth);
  const totals = sales.reduce((acc, sale) => {
    acc.income += Number(sale.total_venta) || 0;
    acc.provider += Number(sale.total_costo_proveedor) || 0;
    acc.gain += Number(sale.total_ganancia) || 0;
    return acc;
  }, { income: 0, provider: 0, gain: 0 });
  const paid = settlements.reduce((sum, item) => sum + (Number(item.monto) || 0), 0);
  const doc = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Importadora A&N — Reporte financiero', 14, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Período: ${periodLabel}`, 14, 26);
  doc.text(`Ventas completadas: ${sales.length}`, 14, 33);
  doc.text(`Total vendido: ${money(totals.income)}`, 14, 40);
  doc.text(`Costo proveedor generado: ${money(totals.provider)}`, 14, 47);
  doc.text(`Nuestra ganancia: ${money(totals.gain)}`, 14, 54);
  doc.text(`Liquidado al proveedor: ${money(paid)}`, 14, 61);

  let y = 72;
  doc.setFont('helvetica', 'bold');
  doc.text('Venta', 14, y);
  doc.text('Fecha', 38, y);
  doc.text('Cliente', 68, y);
  doc.text('Total', 130, y);
  doc.text('Ganancia', 164, y);
  y += 7;
  doc.setFont('helvetica', 'normal');

  for (const sale of sales) {
    if (y > 280) {
      doc.addPage();
      y = 18;
    }
    doc.text(`#${sale.numero || '—'}`, 14, y);
    doc.text(formatDate(sale.fecha).slice(0, 16), 38, y);
    doc.text(String(sale.cliente_nombre || 'Cliente general').slice(0, 28), 68, y);
    doc.text(money(sale.total_venta), 130, y);
    doc.text(money(sale.total_ganancia), 164, y);
    y += 6;
  }

  if (settlements.length) {
    if (y > 260) {
      doc.addPage();
      y = 18;
    }
    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.text('Liquidaciones al proveedor', 14, y);
    y += 7;
    doc.setFont('helvetica', 'normal');
    for (const item of settlements) {
      if (y > 280) {
        doc.addPage();
        y = 18;
      }
      doc.text(formatDate(item.fecha), 14, y);
      doc.text(money(item.monto), 70, y);
      doc.text(String(item.metodo_pago || '—').slice(0, 28), 110, y);
      doc.text(String(item.referencia || '').slice(0, 30), 150, y);
      y += 6;
    }
  }

  doc.save(`finanzas-${selectedMonth === 'all' ? 'historial' : selectedMonth}.pdf`);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function kpiCard(label, value, helper, tone = '') {
  return `<article class="dashboard-card ${tone}"><small>${escapeHtml(label)}</small><strong>${escapeHtml(value)}</strong><span>${escapeHtml(helper)}</span></article>`;
}

function emptyState(message) {
  return `<div class="finance-empty-state">${escapeHtml(message)}</div>`;
}

function currentMonthKey() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}`;
}

function monthKeyFromIso(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}`;
}

function monthKeyFromDate(value) {
  if (!value) return '';
  return String(value).slice(0, 7);
}

function formatMonthLabel(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, (month || 1) - 1, 1, 12));
  const label = new Intl.DateTimeFormat('es-BO', {
    month: 'long',
    year: 'numeric',
    timeZone: 'America/La_Paz'
  }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function money(value) {
  return `Bs ${new Intl.NumberFormat('es-BO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(Number(value) || 0)}`;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Fecha no disponible'
    : new Intl.DateTimeFormat('es-BO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'America/La_Paz'
    }).format(date);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[character]));
}

function withTimeout(promise, milliseconds) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Tiempo de espera agotado')), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
