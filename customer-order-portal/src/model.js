export const stages = [
  { key: 'received', label: 'Заявка получена', title: 'Заявка получена', badge: 'Принята', next: 'Действий от вас не требуется', detail: 'Мы получили список товаров. Следующий этап — подбор подходящих предложений поставщиков.', hasMatches: false, invoiceAvailable: false },
  { key: 'matching', label: 'Подбор товаров', title: 'Подбираем товары', badge: 'В работе', next: 'Действий от вас не требуется', detail: 'Подбор продолжается; стоимость пока предварительная.', hasMatches: true, invoiceAvailable: true },
  { key: 'proposal', label: 'Предложение', title: 'Предложение готово', badge: 'Нужно решение', next: 'Проверьте состав предложения', detail: 'Можно согласовать подобранную часть отдельно или дождаться завершения подбора. В демо согласование не отправляется.', hasMatches: true, invoiceAvailable: true },
  { key: 'invoice', label: 'Счёт выставлен', title: 'Учебный счёт выставлен', badge: 'Счёт готов', next: 'Ознакомьтесь со счётом', detail: 'Счёт охватывает только согласованную часть. Документ учебный — оплачивать его нельзя.', hasMatches: true, invoiceAvailable: true }
];
export const money = (kopecks) => new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(kopecks / 100);
export function itemsForStage(order, stage) {
  if (stage.hasMatches) return order.items;
  return order.items.map((item) => ({ ...item, supplierName: null, supplierSku: null, unitPriceKopecks: null, lineTotalKopecks: null, shippingEta: null, status: 'pending' }));
}
export function summarize(items) {
  const matched = items.filter(item => item.status === 'matched');
  return { matched: matched.length, pending: items.length - matched.length, total: matched.reduce((sum, item) => sum + item.lineTotalKopecks, 0), count: items.length };
}
export function filterItems(items, filter = 'all', query = '') {
  const needle = query.trim().toLocaleLowerCase('ru');
  return items.filter(item => (filter === 'all' || item.status === filter) && (!needle || [item.clientName, item.supplierName, item.supplierSku].some(value => value && value.toLocaleLowerCase('ru').includes(needle))));
}
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;
export function validateOrder(order) {
  if (!record(order) || !nonempty(order.number) || order.currency !== 'RUB' ||
      order.paymentStatus !== 'unpaid' || !Array.isArray(order.items) || !order.items.length ||
      !Number.isSafeInteger(order.totalKopecks) || order.totalKopecks < 0 ||
      !positiveInteger(order.totalCount) || !Number.isSafeInteger(order.processedCount) ||
      order.processedCount < 0) throw new Error('Invalid order');
  if (!record(order.payer) || !['name', 'inn', 'kpp', 'address', 'email'].every(k => nonempty(order.payer[k])) ||
      order.payer.isFictional !== true) throw new Error('Invalid payer metadata');
  if (!record(order.invoice) || !nonempty(order.invoice.number) ||
      order.invoice.filename !== 'invoice-demo.pdf' || order.invoice.isTraining !== true)
    throw new Error('Invalid invoice metadata');

  const ids = new Set();
  for (const item of order.items) {
    if (!record(item) || !positiveInteger(item.id) || !nonempty(item.clientName) ||
        !positiveInteger(item.quantity) || !nonempty(item.unit)) throw new Error('Invalid item');
    if (ids.has(item.id)) throw new Error('Duplicate item IDs');
    ids.add(item.id);
    if (item.status === 'matched') {
      if (!nonempty(item.supplierName) || !nonempty(item.supplierSku) ||
          (item.shippingEta !== null && !nonempty(item.shippingEta)) ||
          !Number.isSafeInteger(item.unitPriceKopecks) || item.unitPriceKopecks < 0 ||
          !Number.isSafeInteger(item.lineTotalKopecks) ||
          item.lineTotalKopecks !== item.quantity * item.unitPriceKopecks) throw new Error('Invalid matched item');
    } else if (item.status !== 'pending' ||
        ['unitPriceKopecks','lineTotalKopecks','supplierName','supplierSku','shippingEta'].some(k => item[k] !== null))
      throw new Error('Invalid pending item');
  }
  const summary = summarize(order.items);
  if (!Number.isSafeInteger(summary.total) || summary.total !== order.totalKopecks ||
      summary.matched !== order.processedCount || summary.count !== order.totalCount)
    throw new Error('Inconsistent totals');
  return order;
}
