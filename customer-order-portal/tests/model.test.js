import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stages, summarize, filterItems, itemsForStage, validateOrder, money } from '../src/model.js';
const order = JSON.parse(readFileSync(new URL('../assets/order.json', import.meta.url), 'utf8'));
test('Исходные данные: 10 позиций, 9 подобраны, 13178600 копеек', () => { validateOrder(order); assert.deepEqual(summarize(order.items), {matched:9,pending:1,total:13178600,count:10}); });
test('В каждой подобранной позиции сумма равна количеству × цене', () => { for(const x of order.items.filter(x=>x.status==='matched')) assert.equal(x.lineTotalKopecks,x.quantity*x.unitPriceKopecks); });
test('Последняя позиция не бесплатная: цена и сумма null', () => { const item = order.items[9]; assert.equal(item.status,'pending'); assert.equal(item.unitPriceKopecks,null); assert.equal(item.lineTotalKopecks,null); assert.equal(item.quantity,4); });
test('Сценарий принятой заявки скрывает будущие предложения без изменения исходника', () => { const result=itemsForStage(order,stages[0]); assert.deepEqual(summarize(result), {matched:0,pending:10,total:0,count:10}); assert.equal(order.items[0].status,'matched'); assert.equal(stages[0].invoiceAvailable,false); });
test('Остальные сценарии используют те же фактические данные; без выдуманных цен', () => { for(const stage of stages.slice(1)) assert.deepEqual(summarize(itemsForStage(order,stage)), {matched:9,pending:1,total:13178600,count:10}); });
test('Поиск по названию клиента, поставщику и артикулу; фильтры', () => { assert.equal(filterItems(order.items,'all','demo-009')[0].id,9); assert.equal(filterItems(order.items,'all','Sinikon')[0].id,1); assert.equal(filterItems(order.items,'pending','тройник')[0].id,10); assert.equal(filterItems(order.items,'matched').length,9); assert.equal(filterItems(order.items,'all','not-present').length,0); });
test('Проверка данных не допускает неверной суммы, дублирующихся ID или цены ожидающей позиции', () => { let x=structuredClone(order); x.items[0].lineTotalKopecks++; assert.throws(()=>validateOrder(x)); x=structuredClone(order); x.items[9].id=1; assert.throws(()=>validateOrder(x)); x=structuredClone(order); x.items[9].unitPriceKopecks=0; assert.throws(()=>validateOrder(x)); });
test('Счёт — настоящий PDF, а не ссылка-заглушка', () => { const b=readFileSync(new URL('../assets/invoice-demo.pdf',import.meta.url)); assert.equal(b.subarray(0,5).toString(),'%PDF-'); assert.ok(b.length>1000); });
test('Формат суммы локализован',()=>assert.match(money(13178600),/131\s786,00\s₽/));
test('Отклоняет пустую заявку и повреждённые типы строк', () => {
  for (const mutate of [x=>{x.items=[];x.totalCount=0;x.processedCount=0;x.totalKopecks=0}, x=>{x.items[0].clientName=123}, x=>{x.items[0]=null}, x=>{x.items[0].supplierSku=null}, x=>{x.items[0].shippingEta={}}, x=>{x.items[0].id=0}]) {
    const x=structuredClone(order); mutate(x); assert.throws(()=>validateOrder(x));
  }
});
test('Отклоняет повреждённые реквизиты учебного плательщика и счёта', () => {
  for (const mutate of [x=>{x.payer=null}, x=>{x.payer.name=123}, x=>{x.payer.isFictional=false}, x=>{x.invoice={}}, x=>{x.invoice.filename='other.pdf'}, x=>{x.invoice.isTraining=false}, x=>{x.currency='USD'}, x=>{x.paymentStatus='paid'}]) {
    const x=structuredClone(order); mutate(x); assert.throws(()=>validateOrder(x));
  }
});
test('Ожидающая позиция не может содержать известный артикул или срок', () => {
  for (const key of ['supplierSku','shippingEta']) { const x=structuredClone(order); x.items[9][key]='unexpected'; assert.throws(()=>validateOrder(x)); }
});
