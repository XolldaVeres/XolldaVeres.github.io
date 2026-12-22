import { stages, money, itemsForStage, summarize, filterItems, validateOrder } from './model.js';

const $ = id => document.getElementById(id);
const set = (id, value) => { $(id).textContent = value; };
const create = (tag, className = '', value = '') => { const el = document.createElement(tag); if (className) el.className = className; if (value) el.textContent = value; return el; };
let order, stageIndex = 1, filter = 'all';

function render() {
  const stage = stages[stageIndex];
  const items = itemsForStage(order, stage);
  const summary = summarize(items);
  set('order-title', `Заявка № ${order.number}`);
  document.title = `Заявка № ${order.number} · Кабинет покупателя`;
  set('progress-title', stage.title);
  set('processing-badge', stage.badge);
  $('processing-badge').dataset.stage = stage.key;
  set('action-title', stage.next);
  const counts = `Подобрано ${summary.matched} из ${summary.count}. `;
  set('action-detail', stage.hasMatches ? counts + stage.detail : stage.detail);
  $('next-action').dataset.stage = stage.key;
  const stepEls = stages.map((step, index) => {
    const partial = step.key === 'matching' && index < stageIndex && summary.pending > 0;
    const li = create('li', partial ? 'partial' : index < stageIndex ? 'complete' : index === stageIndex ? 'current' : 'future');
    if (index === stageIndex) li.setAttribute('aria-current', 'step');
    const marker = create('span', 'step-marker', partial ? '◐' : index < stageIndex ? '✓' : String(index + 1)); marker.setAttribute('aria-hidden', 'true');
    const name = create('span', 'step-name', step.label);
    const status = create('span', 'step-status', partial ? `${summary.matched} из ${summary.count} · частично` : index < stageIndex ? 'Завершено' : index === stageIndex ? 'Текущий этап' : 'Далее');
    const labels = create('div', 'step-labels'); labels.append(name, status); li.append(marker, labels); return li;
  });
  $('steps').replaceChildren(...stepEls);
  set('items-subtitle', `${summary.count} позиций в заявке · исходные и предложенные товары`);
  set('matched-count', `${summary.matched} из ${summary.count} подобрано`);
  const percent = Math.round(summary.matched / summary.count * 100);
  $('match-progress').setAttribute('aria-valuemax', String(summary.count));
  $('match-progress').setAttribute('aria-valuenow', String(summary.matched));
  $('progress-fill').style.width = `${percent}%`; set('progress-percent', `${percent}%`);
  set('count-all', String(summary.count)); set('count-matched', String(summary.matched)); set('count-pending', String(summary.pending));
  set('summary-label', stage.key === 'invoice' ? 'Сумма по учебному счёту' : 'Предварительный итог по подобранным позициям');
  set('order-total', summary.matched ? money(summary.total) : 'Не рассчитано');
  set('picked-summary', `${summary.matched} из ${summary.count}`); set('pending-summary', String(summary.pending));
  set('total-note', summary.matched ? (summary.pending ? 'Ожидающие позиции не включены в итог. Сумма всей заявки может измениться после подбора.' : 'Все позиции включены в итог.') : 'Стоимость появится после подбора товаров. Ожидающие позиции не считаются бесплатными.');
  set('payment-status', order.paymentStatus === 'unpaid' ? 'Не оплачено' : 'Статус неизвестен');
  set('invoice-number', stage.invoiceAvailable ? `№ ${order.invoice.number} · PDF` : 'Документ пока недоступен');
  const link = $('invoice-link'); link.hidden = !stage.invoiceAvailable;
  set('invoice-link-label', stage.key === 'invoice' ? 'Скачать учебный счёт' : 'Скачать образец счёта');
  const invoiceScope = `Позиций в документе: ${summary.matched} из ${summary.count}.`;
  set('invoice-note', stage.invoiceAvailable ? (stage.key === 'invoice' ? invoiceScope + ' Только согласованная часть.' : invoiceScope + ' Образец не подтверждает выставление счёта.') : 'Документ появится после подбора товаров.');
  set('payer-name', order.payer.name);
  const fields = [['ИНН', order.payer.inn], ['КПП', order.payer.kpp], ['Адрес', order.payer.address], ['Электронная почта', order.payer.email]];
  $('payer-details').replaceChildren(...fields.map(([name, value]) => { const el = create('div'); el.append(create('dt', '', name), create('dd', '', value)); return el; }));
  renderItems();
}
function cell(label, value, className = '') { const el = create('td', className, value); el.dataset.label = label; return el; }
function renderItems() {
  const source = itemsForStage(order, stages[stageIndex]);
  const visible = filterItems(source, filter, $('search').value);
  $('items-body').replaceChildren(...visible.map(item => {
    const pending = item.status === 'pending';
    const row = create('tr', pending ? 'pending-row' : '');
    const id = cell('Позиция', String(item.id), 'row-num');
    const desc = cell('Товар', '', 'product-cell');
    desc.append(create('span','item-label','Запрошено'), create('span','requested-name',item.clientName));
    const supplier = create('div', 'supplier');
    supplier.append(create('span','item-label','Предложение поставщика'), create('span', pending ? 'pending-text' : 'supplier-name', pending ? 'Ожидает подбора' : item.supplierName));
    if (!pending) supplier.append(create('span','sku',`Арт. ${item.supplierSku}`));
    desc.append(supplier);
    const price = item.unitPriceKopecks === null ? '—' : money(item.unitPriceKopecks);
    const amount = item.lineTotalKopecks === null ? '—' : money(item.lineTotalKopecks);
    const eta = item.shippingEta ?? 'Уточняется';
    row.append(id, desc, cell('Количество', `${item.quantity} ${item.unit}`, 'numeric'), cell('Цена за ед.', price, pending?'numeric unknown':'numeric'), cell('Сумма', amount, pending?'numeric unknown':'numeric amount'), cell('Отгрузка', eta, 'eta'));
    return row;
  }));
  $('empty').hidden = visible.length > 0;
  set('shown-count', `Показано ${visible.length} из ${source.length}`); set('filter-count', `Найдено позиций: ${visible.length} из ${source.length}`);
  document.querySelectorAll('.filter').forEach(button => { const active = button.dataset.filter === filter; button.classList.toggle('active', active); button.setAttribute('aria-pressed',String(active)); });
}
function resetFilters() { filter = 'all'; $('search').value = ''; }
async function load() {
  $('loading').hidden = false; $('error').hidden = true; $('portal').hidden = true; $('scenario').disabled = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(new URL('../assets/order.json', import.meta.url), { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    order = validateOrder(await response.json());
    render(); $('loading').hidden = true; $('portal').hidden = false; $('scenario').disabled = false;
  } catch (error) { console.error('Unable to load order:', error.message); $('loading').hidden = true; $('error').hidden = false; } finally { clearTimeout(timeout); }
}
$('scenario').replaceChildren(...stages.map((s, i) => { const opt = create('option','',s.label); opt.value = String(i); return opt; }));
$('scenario').value = String(stageIndex);
$('scenario').addEventListener('change', () => { stageIndex = Number($('scenario').value); resetFilters(); render(); });
document.querySelectorAll('.filter').forEach(button => button.addEventListener('click', () => { filter = button.dataset.filter; renderItems(); }));
$('search').addEventListener('input', renderItems);
$('clear-filters').addEventListener('click', () => { resetFilters(); renderItems(); $('search').focus(); });
$('retry').addEventListener('click', load);
load();
