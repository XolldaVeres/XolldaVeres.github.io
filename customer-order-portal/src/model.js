export const stages = [
  { key: 'received', label: 'Заявка получена', title: 'Заявка получена', badge: 'Принята', next: 'Действий от вас не требуется', detail: 'Мы получили список товаров. Следующий этап — подбор подходящих предложений поставщиков.', hasMatches: false, invoiceAvailable: false },
  { key: 'matching', label: 'Подбор товаров', title: 'Подбираем товары', badge: 'В работе', next: 'Действий от вас не требуется', detail: '9 из 10 позиций уже подобраны. Продолжаем поиск оставшегося товара; стоимость пока предварительная.', hasMatches: true, invoiceAvailable: true },
  { key: 'proposal', label: 'Предложение', title: 'Предложение на 9 позиций готово', badge: 'Нужно решение', next: 'Проверьте состав предложения', detail: 'Можно согласовать подобранные позиции отдельно или дождаться подбора последней. В демо согласование не отправляется.', hasMatches: true, invoiceAvailable: true },
  { key: 'invoice', label: 'Счёт выставлен', title: 'Учебный счёт на 9 позиций выставлен', badge: 'Счёт готов', next: 'Ознакомьтесь со счётом', detail: 'Счёт охватывает только согласованные 9 позиций. Десятая пока не входит в него. Документ учебный — оплачивать его нельзя.', hasMatches: true, invoiceAvailable: true }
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
export function validateOrder(order) {
  if (!order || !order.number || !order.payer || !order.invoice || !Array.isArray(order.items)) throw new Error('Invalid order');
  if (new Set(order.items.map(item => item.id)).size !== order.items.length) throw new Error('Duplicate item IDs');
  for (const item of order.items) {
    if (!item.clientName || !Number.isSafeInteger(item.quantity) || item.quantity <= 0 || !item.unit) throw new Error('Invalid item');
    if (item.status === 'matched') {
      if (!item.supplierName || !Number.isSafeInteger(item.unitPriceKopecks) || item.unitPriceKopecks < 0 || !Number.isSafeInteger(item.lineTotalKopecks) || item.lineTotalKopecks !== item.quantity * item.unitPriceKopecks) throw new Error('Invalid matched item');
    } else if (item.status !== 'pending' || item.unitPriceKopecks !== null || item.lineTotalKopecks !== null || item.supplierName !== null) throw new Error('Invalid pending item');
  }
  const summary = summarize(order.items);
  if (summary.total !== order.totalKopecks || summary.matched !== order.processedCount || summary.count !== order.totalCount) throw new Error('Inconsistent totals');
  return order;
}
