/*
===========================================
Importadora A&N
Módulo: Finanzas, Reporte Mensual y Ganancias Históricas
Descripción: Resumen histórico acumulado, evolución por mes,
detalle mensual de ventas/ganancias, liquidaciones al proveedor
y exportación en CSV/PDF.
===========================================
*/

import { formatSaleDate, formatRegistrationTimestamp } from './sale-date-format.js?v=20261221-sales-date-unified-1';

let context = null;
let loaded = false;
let loadingPromise = null;
let allSales = [];
let allSettlements = [];
let monthlyHistory = [];
let historicalSummary = null;
let selectedMonth = '';
const visibleFinanceSeries = new Set(['gain']);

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
  const monthInput = $('#finance-month');
  if (monthInput && !monthInput.value) monthInput.value = selectedMonth || currentMonthKey();
  ensureLoaded();
}

function bindEvents() {
  $('#finance-month')?.addEventListener('change', event => {
    selectedMonth = event.target.value || currentMonthKey();
    renderMonthSection();
  });
  $('#finance-current-month')?.addEventListener('click', () => setSelectedMonth(currentMonthKey()));
  $('#finance-prev-month')?.addEventListener('click', () => setSelectedMonth(shiftMonthKey(selectedMonth || currentMonthKey(), -1)));
  $('#finance-next-month')?.addEventListener('click', () => setSelectedMonth(shiftMonthKey(selectedMonth || currentMonthKey(), 1)));
  $('#finance-series-controls')?.addEventListener('click', event => {
    const button = event.target.closest('[data-finance-series]');
    if (!button) return;
    const series = button.dataset.financeSeries;
    if (visibleFinanceSeries.has(series)) visibleFinanceSeries.delete(series);
    else visibleFinanceSeries.add(series);
    if (!visibleFinanceSeries.size) visibleFinanceSeries.add('gain');
    renderMonthlyChart();
  });
  $('#finance-refresh')?.addEventListener('click', () => {
    loaded = false;
    ensureLoaded();
  });
  $('#finance-show-month-sales')?.addEventListener('click', event => {
    event.preventDefault();
    const details = event.currentTarget.closest('#finance-panel')?.querySelector('.finance-disclosure');
    if (details) details.open = true;
    $('#finance-month-sales')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#finance-export-csv')?.addEventListener('click', exportMonthlyCsv);
  $('#finance-export-pdf')?.addEventListener('click', exportMonthlyPdf);
}

function setSelectedMonth(monthKey) {
  selectedMonth = monthKey;
  const input = $('#finance-month');
  if (input) input.value = monthKey;
  renderMonthSection();
  renderMonthlyChart();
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
    withTimeout(
      context.db
        .from('ventas')
        .select('id,numero,fecha,creado_en,cliente_nombre,metodo_pago,estado,total_venta,total_costo_proveedor,total_otros_gastos,total_ganancia')
        .eq('estado', 'completada')
        .order('fecha', { ascending: false })
        .limit(2000),
      15000
    ),
    withTimeout(
      context.db
        .from('liquidaciones_proveedor')
        .select('id,fecha,monto,metodo_pago,referencia,observacion,estado')
        .order('fecha', { ascending: false })
        .limit(500),
      15000
    ),
    withTimeout(
      context.db.rpc('obtener_resumen_financiero', { p_desde: null, p_hasta: null }),
      12000
    ),
    withTimeout(context.db.rpc('obtener_historial_financiero_mensual'), 12000)
  ]).then(([salesResult, settlementsResult, summaryResult, monthlyResult]) => {
    if (salesResult.error) throw salesResult.error;
    if (settlementsResult.error) throw settlementsResult.error;

    allSales = salesResult.data || [];
    allSettlements = (settlementsResult.data || []).filter(item => item.estado !== 'anulada');
    historicalSummary = summaryResult?.data?.[0] || null;
    if (monthlyResult.error) throw monthlyResult.error;
    monthlyHistory = monthlyResult.data || [];

    if (!selectedMonth) selectedMonth = currentMonthKey();
    const input = $('#finance-month');
    if (input) input.value = selectedMonth;

    loaded = true;
    if (status) status.hidden = true;
    renderAll();
  }).catch(error => {
    console.error('Error al cargar finanzas:', error);
    if (status) {
      status.hidden = false;
      status.textContent = 'No se pudo cargar el reporte financiero. Intenta actualizar.';
    }
  }).finally(() => {
    loadingPromise = null;
  });

  return loadingPromise;
}

function renderAll() {
  renderHistoricalSummary();
  renderMonthlyChart();
  renderMonthlyHistory();
  renderMonthSection();
}

function renderHistoricalSummary() {
  const container = $('#finance-historical-cards');
  if (!container) return;

  const totals = allSales.reduce((acc, sale) => {
    acc.ventas += 1;
    acc.ingresos += Number(sale.total_venta) || 0;
    acc.proveedor += Number(sale.total_costo_proveedor) || 0;
    acc.ganancia += Number(sale.total_ganancia) || 0;
    return acc;
  }, { ventas: 0, ingresos: 0, proveedor: 0, ganancia: 0 });

  const totalLiquidado = allSettlements.reduce((sum, item) => sum + (Number(item.monto) || 0), 0);
  const pendiente = historicalSummary?.saldo_pendiente_proveedor != null
    ? Number(historicalSummary.saldo_pendiente_proveedor)
    : Math.max(0, totals.proveedor - totalLiquidado);

  const margin = totals.ingresos > 0 ? (totals.ganancia / totals.ingresos) * 100 : 0;

  container.innerHTML = [
    kpiCard('Ventas históricas', String(totals.ventas), `${money(totals.ingresos)} cobrados en total`),
    kpiCard('A devolver al proveedor', money(totals.proveedor), `${money(totalLiquidado)} ya liquidados`, 'provider'),
    kpiCard('Saldo pendiente proveedor', money(pendiente), 'Por entregar acumulado', pendiente > 0 ? 'warning' : ''),
    kpiCard('Nuestra ganancia histórica', money(totals.ganancia), `Margen promedio ${margin.toFixed(1)}%`, 'positive')
  ].join('');
}

function groupByMonth() {
  const months = new Map();

  const ensure = key => {
    if (!months.has(key)) {
      months.set(key, { key, count: 0, ingresos: 0, proveedor: 0, ganancia: 0, liquidado: 0 });
    }
    return months.get(key);
  };

  for (const sale of allSales) {
    const key = monthKeyFromIso(sale.fecha);
    if (!key) continue;
    const entry = ensure(key);
    entry.count += 1;
    entry.ingresos += Number(sale.total_venta) || 0;
    entry.proveedor += Number(sale.total_costo_proveedor) || 0;
    entry.ganancia += Number(sale.total_ganancia) || 0;
  }

  for (const item of allSettlements) {
    const key = monthKeyFromIso(item.fecha);
    if (!key) continue;
    ensure(key).liquidado += Number(item.monto) || 0;
  }

  return [...months.values()].sort((a, b) => b.key.localeCompare(a.key));
}


function renderMonthlyChart() {
  const container = $('#finance-monthly-chart');
  if (!container) return;
  const selected = selectedMonth || currentMonthKey();
  const byMonth = new Map(groupByMonth().map(row => [row.key, {
    ingresos: row.ingresos,
    costo_proveedor_generado: row.proveedor,
    ganancia_real: row.ganancia
  }]));
  monthlyHistory.forEach(row => byMonth.set(String(row.mes || '').slice(0, 7), row));
  const rows = Array.from({ length: 6 }, (_, index) => {
    const key = shiftMonthKey(selected, index - 5);
    const source = byMonth.get(key) || {};
    return { key, ingresos: Number(source.ingresos) || 0, proveedor: Number(source.costo_proveedor_generado) || 0, ganancia: Number(source.ganancia_real) || 0 };
  });
  const definitions = [
    { key: 'gain', field: 'ganancia', label: 'Ganancia', tone: 'gain' },
    { key: 'income', field: 'ingresos', label: 'Ingresos', tone: 'income' },
    { key: 'cost', field: 'proveedor', label: 'Costo proveedor', tone: 'cost' }
  ];
  const active = definitions.filter(item => visibleFinanceSeries.has(item.key));
  const maxValue = Math.max(...rows.flatMap(row => active.map(item => row[item.field])), 1);
  container.innerHTML = `
    <div class="finance-chart-axis" aria-hidden="true"><span>${money(maxValue)}</span><span>${money(maxValue / 2)}</span><span>Bs 0</span></div>
    <div class="finance-chart-plot"><div class="finance-chart-gridlines" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="finance-chart-months">${rows.map(row => {
        const month = formatMonthLabel(row.key).split(' ')[0].slice(0, 3);
        const bars = active.map(item => {
          const value = row[item.field], height = value > 0 ? Math.max(2, value / maxValue * 100) : 0;
          return `<span class="finance-chart-bar ${item.tone}" style="height:${height}%" role="img" aria-label="${escapeHtml(item.label)}: ${escapeHtml(money(value))}" title="${escapeHtml(item.label)}: ${escapeHtml(money(value))}"></span>`;
        }).join('');
        return `<button class="finance-chart-month ${row.key === selected ? 'is-selected' : ''}" type="button" data-chart-month="${escapeHtml(row.key)}" aria-pressed="${row.key === selected}" aria-label="Ver ${escapeHtml(formatMonthLabel(row.key))}"><span class="finance-chart-bar-group">${bars}</span><span class="finance-chart-month-label">${escapeHtml(month)}</span></button>`;
      }).join('')}</div>
    </div>`;
  container.querySelectorAll('[data-chart-month]').forEach(button => button.addEventListener('click', () => setSelectedMonth(button.dataset.chartMonth)));
  document.querySelectorAll('[data-finance-series]').forEach(button => {
    const activeSeries = visibleFinanceSeries.has(button.dataset.financeSeries);
    button.setAttribute('aria-pressed', String(activeSeries));
    button.classList.toggle('is-active', activeSeries);
  });
}

function renderMonthlyHistory() {
  const container = $('#finance-monthly-history');
  if (!container) return;

  const rows = groupByMonth();
  if (!rows.length) {
    container.innerHTML = '<div class="dashboard-empty">Todavía no hay ventas completadas registradas.</div>';
    return;
  }

  container.innerHTML = `
    <div class="finance-table-wrap">
      <table class="finance-table">
        <thead>
          <tr>
            <th>Mes</th>
            <th>Ventas</th>
            <th>Total vendido</th>
            <th>A devolver (Proveedor)</th>
            <th>Nuestra ganancia</th>
            <th>Liquidado</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(row => {
            const active = row.key === selectedMonth;
            const margin = row.ingresos > 0 ? (row.ganancia / row.ingresos) * 100 : 0;
            return `<tr class="${active ? 'is-selected' : ''}" data-select-month="${escapeHtml(row.key)}" tabindex="0">
              <td data-label="Mes"><strong>${escapeHtml(formatMonthLabel(row.key))}</strong></td>
              <td data-label="Ventas">${row.count}</td>
              <td data-label="Total vendido">${money(row.ingresos)}</td>
              <td data-label="A devolver">${money(row.proveedor)}</td>
              <td data-label="Nuestra ganancia" class="tone-positive"><strong>${money(row.ganancia)}</strong> <small>(${margin.toFixed(1)}%)</small></td>
              <td data-label="Liquidado">${money(row.liquidado)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;

  container.querySelectorAll('[data-select-month]').forEach(row => {
    const select = () => setSelectedMonth(row.dataset.selectMonth);
    row.addEventListener('click', select);
    row.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select();
      }
    });
  });
}

function getMonthData(monthKey) {
  const sales = allSales.filter(sale => monthKeyFromIso(sale.fecha) === monthKey);
  const settlements = allSettlements.filter(item => monthKeyFromIso(item.fecha) === monthKey);
  const summary = sales.reduce((acc, sale) => {
    acc.ingresos += Number(sale.total_venta) || 0;
    acc.proveedor += Number(sale.total_costo_proveedor) || 0;
    acc.ganancia += Number(sale.total_ganancia) || 0;
    return acc;
  }, { ingresos: 0, proveedor: 0, ganancia: 0 });
  const liquidado = settlements.reduce((sum, item) => sum + (Number(item.monto) || 0), 0);
  return { sales, settlements, summary, liquidado };
}

function renderMonthSection() {
  const monthKey = selectedMonth || currentMonthKey();
  const title = $('#finance-month-title');
  if (title) title.textContent = formatMonthLabel(monthKey);

  const { sales, settlements, summary, liquidado } = getMonthData(monthKey);
  const margin = summary.ingresos > 0 ? (summary.ganancia / summary.ingresos) * 100 : 0;
  const featured = $('#finance-featured-profit');
  if (featured) featured.textContent = money(summary.ganancia);
  const featuredTitle = $('#finance-featured-period');
  if (featuredTitle) featuredTitle.textContent = formatMonthLabel(monthKey);
  const featuredMeta = $('#finance-featured-meta');
  if (featuredMeta) featuredMeta.textContent = sales.length ? `${sales.length} ${sales.length === 1 ? 'venta completada' : 'ventas completadas'}` : 'Sin ventas completadas registradas en este período';
  const selectedLabel = $('#finance-selected-month-label');
  if (selectedLabel) selectedLabel.textContent = formatMonthLabel(monthKey);
  const selectedGain = $('#finance-selected-month-gain');
  if (selectedGain) selectedGain.textContent = money(summary.ganancia);
  const nextButton = $('#finance-next-month');
  if (nextButton) nextButton.setAttribute('aria-label', `Ir a ${formatMonthLabel(shiftMonthKey(monthKey, 1))}`);
  const previousButton = $('#finance-prev-month');
  if (previousButton) previousButton.setAttribute('aria-label', `Ir a ${formatMonthLabel(shiftMonthKey(monthKey, -1))}`);

  const cards = $('#finance-month-cards');
  if (cards) {
    cards.innerHTML = [
      kpiCard('Ventas del mes', String(sales.length), `${money(summary.ingresos)} cobrados`),
      kpiCard('A devolver al proveedor', money(summary.proveedor), 'Costo proveedor del mes', 'provider'),
      kpiCard('Nuestra ganancia del mes', money(summary.ganancia), `Margen ${margin.toFixed(1)}%`, 'positive'),
      kpiCard('Liquidado en el mes', money(liquidado), `${settlements.length} ${settlements.length === 1 ? 'pago' : 'pagos'} registrados`)
    ].join('');
  }

  const salesList = $('#finance-month-sales');
  if (salesList) {
    if (!sales.length) {
      salesList.innerHTML = '<div class="dashboard-empty">No hay ventas completadas en este mes.</div>';
    } else {
      salesList.innerHTML = `
        <div class="finance-table-wrap">
          <table class="finance-table">
            <thead>
              <tr>
                <th>Venta</th>
                <th>Fecha</th>
                <th>Cliente / Pago</th>
                <th>Total</th>
                <th>Proveedor</th>
                <th>Nuestra ganancia</th>
              </tr>
            </thead>
            <tbody>
              ${sales.map(sale => `<tr>
                <td data-label="Venta"><strong>#${escapeHtml(sale.numero || '—')}</strong></td>
                <td data-label="Fecha">${escapeHtml(formatSaleDate(sale.fecha))} · ${escapeHtml(formatRegistrationTimestamp(sale.fecha, sale.creado_en))}</td>
                <td data-label="Cliente / Pago">${escapeHtml(sale.cliente_nombre || 'Cliente general')}${sale.metodo_pago ? ` <small>· ${escapeHtml(sale.metodo_pago)}</small>` : ''}</td>
                <td data-label="Total">${money(sale.total_venta)}</td>
                <td data-label="Proveedor" class="tone-provider">${money(sale.total_costo_proveedor)}</td>
                <td data-label="Nuestra ganancia" class="tone-positive"><strong>${money(sale.total_ganancia)}</strong></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    }
  }

  const settlementsList = $('#finance-month-settlements');
  if (settlementsList) {
    if (!settlements.length) {
      settlementsList.innerHTML = '<div class="dashboard-empty">No hay liquidaciones al proveedor registradas en este mes.</div>';
    } else {
      settlementsList.innerHTML = settlements.map(item => `
        <div class="finance-settlement-item">
          <div>
            <strong>${money(item.monto)}</strong>
            <small>${escapeHtml(formatDate(item.fecha))}${item.metodo_pago ? ` · ${escapeHtml(item.metodo_pago)}` : ''}${item.referencia ? ` · Ref: ${escapeHtml(item.referencia)}` : ''}</small>
            ${item.observacion ? `<p>${escapeHtml(item.observacion)}</p>` : ''}
          </div>
        </div>`).join('');
    }
  }

  renderMonthlyHistory();
  renderMonthlyChart();
}

function exportMonthlyCsv() {
  const monthKey = selectedMonth || currentMonthKey();
  const { sales, summary, liquidado } = getMonthData(monthKey);
  const rows = [
    ['Reporte mensual', formatMonthLabel(monthKey)],
    ['Ventas completadas', String(sales.length)],
    ['Total vendido (Bs)', summary.ingresos.toFixed(2)],
    ['A devolver al proveedor (Bs)', summary.proveedor.toFixed(2)],
    ['Nuestra ganancia (Bs)', summary.ganancia.toFixed(2)],
    ['Liquidado al proveedor en el mes (Bs)', liquidado.toFixed(2)],
    [],
    ['Numero', 'Fecha', 'Cliente', 'Metodo de pago', 'Total venta', 'Monto proveedor', 'Nuestra ganancia']
  ];

  for (const sale of sales) {
    rows.push([
      `#${sale.numero || ''}`,
      formatDate(sale.fecha),
      sale.cliente_nombre || 'Cliente general',
      sale.metodo_pago || '',
      Number(sale.total_venta || 0).toFixed(2),
      Number(sale.total_costo_proveedor || 0).toFixed(2),
      Number(sale.total_ganancia || 0).toFixed(2)
    ]);
  }

  const csv = rows.map(line => line.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `reporte-finanzas-${monthKey}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function exportMonthlyPdf() {
  const jspdf = window.jspdf?.jsPDF;
  if (!jspdf) {
    alert('No se pudo cargar el generador PDF en este navegador.');
    return;
  }

  const monthKey = selectedMonth || currentMonthKey();
  const { sales, summary, liquidado } = getMonthData(monthKey);
  const doc = new jspdf({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Importadora A&N — Reporte Mensual', 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(`Periodo: ${formatMonthLabel(monthKey)}`, 14, 25);
  doc.text(`Ventas completadas: ${sales.length}`, 14, 32);
  doc.text(`Total vendido: ${money(summary.ingresos)}`, 14, 38);
  doc.text(`A devolver al proveedor: ${money(summary.proveedor)}`, 14, 44);
  doc.text(`Nuestra ganancia: ${money(summary.ganancia)}`, 14, 50);
  doc.text(`Liquidado en el mes: ${money(liquidado)}`, 14, 56);

  let y = 66;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Venta', 14, y);
  doc.text('Fecha', 34, y);
  doc.text('Cliente', 70, y);
  doc.text('Total', 124, y);
  doc.text('Proveedor', 150, y);
  doc.text('Ganancia', 178, y);
  y += 3;
  doc.line(14, y, 196, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  for (const sale of sales) {
    if (y > 280) {
      doc.addPage();
      y = 18;
    }
    doc.text(`#${sale.numero || '—'}`, 14, y);
    doc.text(formatDate(sale.fecha).slice(0, 16), 34, y);
    doc.text(String(sale.cliente_nombre || 'Cliente general').slice(0, 26), 70, y);
    doc.text(money(sale.total_venta), 124, y);
    doc.text(money(sale.total_costo_proveedor), 150, y);
    doc.text(money(sale.total_ganancia), 178, y);
    y += 6;
  }

  doc.save(`reporte-finanzas-${monthKey}.pdf`);
}

function kpiCard(label, value, helper, tone = '') {
  return `<article class="dashboard-card ${tone}"><small>${escapeHtml(label)}</small><strong>${escapeHtml(value)}</strong><span>${escapeHtml(helper)}</span></article>`;
}

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonthKey(monthKey, delta) {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, (month || 1) - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthKeyFromIso(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, (month || 1) - 1, 1);
  const label = new Intl.DateTimeFormat('es-BO', { month: 'long', year: 'numeric' }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function money(value) {
  return `Bs ${new Intl.NumberFormat('es-BO', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value) || 0)}`;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Fecha no disponible' : new Intl.DateTimeFormat('es-BO', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
}

function withTimeout(promise, milliseconds) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Tiempo de espera agotado')), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
