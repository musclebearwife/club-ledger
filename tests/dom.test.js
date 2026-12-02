/* ClubLedger — DOM-level tests (run in the QuickJS harness, tests/dom_shim.js).
   Exercises the real UI code: rendering, the report matrix, receipt review,
   the category manager, deletes/undo, search, currency and the .xlsx export. */
'use strict';

var assert = (function () {
  function fail(m) { var e = new Error(m); e.name = 'AssertionError'; throw e; }
  return {
    strictEqual: function (a, b, m) { if (a !== b) fail((m || '') + ' expected ' + JSON.stringify(b) + ' but got ' + JSON.stringify(a)); },
    ok: function (v, m) { if (!v) fail(m || 'expected truthy'); },
    includes: function (hay, needle, m) { if (String(hay).indexOf(needle) === -1) fail((m || '') + ' expected to contain "' + needle + '"'); }
  };
})();

var passed = 0;
var failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { failures.push(name + ': ' + (e && e.message)); console.log('  XX  ' + name + '\n        ' + (e && e.message)); }
}
function group(t) { console.log('\n# ' + t); }
function el(id) { return document.getElementById(id); }
function text(id) { return document.getElementById(id).textContent; }
function fire(target, type, ev) { return target.dispatch(type, ev); }
function flush(maxDelay) {
  var limit = maxDelay === undefined ? 0 : maxDelay;
  if (window.__dom && window.__dom.flush) window.__dom.flush(limit);
}

var L = ClubLedger;
var OUT = (typeof __OUT_DIR__ !== 'undefined') ? __OUT_DIR__ : 'tests/out';

/* ---------------- 1. boot ---------------- */
group('boot');
test('core is exposed', function () { assert.ok(typeof L.core.parseAmount === 'function'); });
test('ui hooks are exposed', function () { assert.ok(typeof L.ui.handleReceiptText === 'function'); });
test('workspace starts hidden', function () { assert.ok(el('workspace').classList.contains('is-hidden')); });
test('report starts empty', function () { assert.strictEqual(L.ui.state().txs.length, 0); });
test('category list rendered', function () {
  assert.includes(el('catList').innerHTML, 'Membership Dues');
  assert.includes(el('catList').innerHTML, 'Beginning Balance');
});
test('donate button opens Ko-fi in a new tab', function () {
  assert.strictEqual(el('donateBtn').href, 'https://ko-fi.com/clubledger');
  assert.strictEqual(el('donateBtn').target, '_blank');
  assert.includes(el('donateBtn').rel, 'noopener');
  assert.includes(el('donateBtn').rel, 'noreferrer');
  assert.includes(text('donateNote'), 'Ko-fi');
});

/* ---------------- 2. sample ---------------- */
group('sample data');
fire(el('sampleBtn'), 'click');
test('workspace shown', function () { assert.ok(!el('workspace').classList.contains('is-hidden')); });
test('beginning balance separated', function () {
  assert.strictEqual(text('sumOpening'), '$2,500.00');
  assert.includes(text('sumOpeningNote'), 'Carried over');
});
test('total income excludes carryover', function () { assert.strictEqual(text('sumIncome'), '$1,410.00'); });
test('total expenses', function () { assert.strictEqual(text('sumExpense'), '$1,488.55'); });
test('ending balance', function () { assert.strictEqual(text('sumClosing'), '$2,421.45'); });
test('transaction count', function () { assert.strictEqual(text('sumCount'), '15'); });
test('org auto-filled', function () { assert.strictEqual(el('orgInput').value, 'Riverside Run Club'); });
test('period auto-filled', function () { assert.strictEqual(el('periodInput').value, 'Nov 1–28, 2026'); });
test('no mismatch warning', function () { assert.ok(el('mismatchNote').classList.contains('is-hidden')); });
test('table has 15 rows', function () {
  assert.strictEqual((el('tableBody').innerHTML.match(/<tr /g) || []).length, 15);
});
test('carryover row is tagged', function () { assert.includes(el('tableBody').innerHTML, 'carryover — not income'); });

/* ---------------- 3. report matrix ---------------- */
group('report matrix');
test('week columns rendered', function () {
  var html = el('matrixHost').innerHTML;
  assert.includes(html, 'Week 1');
  assert.includes(html, 'Week 4');
  assert.ok(html.indexOf('Week 5') === -1, 'week 5 should be trimmed');
});
test('total column rendered', function () { assert.includes(el('matrixHost').innerHTML, 'class="num total-col"'); });
test('income and expense sections', function () {
  assert.includes(el('matrixHost').innerHTML, '>Income<');
  assert.includes(el('matrixHost').innerHTML, '>Expenses<');
});
test('subtotals and net shown', function () {
  var html = el('matrixHost').innerHTML;
  assert.includes(html, 'Total income');
  assert.includes(html, 'Total expenses');
  assert.includes(html, 'Net change');
  assert.includes(html, 'Ending balance');
});
test('week 1 income total is 1,410.00', function () {
  assert.includes(el('matrixHost').innerHTML, '1,410.00');
});
test('month toggle shows months', function () {
  fire(el('periodMonthBtn'), 'click');
  var html = el('matrixHost').innerHTML;
  assert.includes(html, '>Nov<');
  assert.ok(html.indexOf('Week 2') === -1, 'no week columns in month mode');
});
test('back to weeks', function () {
  fire(el('periodWeekBtn'), 'click');
  assert.includes(el('matrixHost').innerHTML, 'Week 2');
});
test('matrix row labels match categories', function () {
  assert.includes(el('matrixHost').innerHTML, 'Membership Dues');
  assert.includes(el('matrixHost').innerHTML, 'Food &amp; Events');
});
test('clicking a matrix row filters the table', function () {
  var tr = { dataset: { cat: 'dues' } };
  fire(el('matrixHost'), 'click', { target: { closest: function (s) { return s === 'tr[data-cat]' ? tr : null; } } });
  assert.strictEqual(L.ui.state().filterCat, 'dues');
  var html = el('tableBody').innerHTML;
  assert.includes(html, 'Membership dues');
  assert.ok(html.indexOf('Zoom Pro') === -1, 'other categories hidden');
  fire(el('filterChip'), 'click');
  assert.strictEqual(L.ui.state().filterCat, null);
  assert.includes(el('tableBody').innerHTML, 'Zoom Pro');
});

/* ---------------- 4. table interactions ---------------- */
group('table interactions');
var st = L.ui.state();
var duesTx = st.txs.filter(function (t) { return t.desc.indexOf('Alex Chen') !== -1; })[0];
test('category select changes the row', function () {
  var sel = { value: 'tickets', closest: function (s) { return s === 'tr' ? { dataset: { id: duesTx.id } } : null; } };
  fire(el('tableBody'), 'change', { target: { closest: function (s) { return s === '.cat-select' ? sel : null; } } });
  assert.strictEqual(duesTx.category, 'tickets');
  assert.includes(el('tableBody').innerHTML, 'selected>Event Tickets');
  assert.strictEqual(text('sumOpening'), '$2,500.00');
});
test('search filters rows', function () {
  el('searchInput').value = 'Zoom';
  fire(el('searchInput'), 'input');
  assert.strictEqual(text('rowCount'), '1 shown / 15 total');
  el('searchInput').value = '';
  fire(el('searchInput'), 'input');
  assert.strictEqual(text('rowCount'), '15 transactions');
});
test('delete removes a row and offers undo', function () {
  var tr = { dataset: { id: st.txs[2].id } };
  var btn = { closest: function (s) { return s === 'tr' ? tr : null; } };
  fire(el('tableBody'), 'click', { target: { closest: function (s) { return s === '.row-del' ? btn : null; } } });
  assert.strictEqual(st.txs.length, 14);
  var toast = el('toastHost').children[el('toastHost').children.length - 1];
  var undo = toast.children[1];
  assert.strictEqual(undo.textContent, 'Undo');
  fire(undo, 'click');
  assert.strictEqual(st.txs.length, 15);
});

/* ---------------- 5. receipt review ---------------- */
group('receipt scanning');
var RECEIPT = [
  'BLUE BOTTLE COFFEE',
  '3150 18th Street',
  '12/01/2026  09:42 AM',
  'Latte            4.75',
  'Drip Coffee      3.25',
  'SUBTOTAL        8.00',
  'TAX             0.70',
  'TOTAL          $8.70',
  'VISA ****1234'
].join('\n');

L.ui.handleReceiptText(RECEIPT, 88);
test('review card opens', function () { assert.ok(!el('receiptReview').classList.contains('is-hidden')); });
test('merchant filled', function () { assert.strictEqual(el('rvMerchant').value, 'Blue Bottle Coffee'); });
test('amount filled', function () { assert.strictEqual(el('rvAmount').value, '8.70'); });
test('date filled', function () { assert.strictEqual(el('rvDate').value, '2026-12-01'); });
test('category guessed', function () { assert.strictEqual(el('rvCategory').value, 'food'); });
test('confidence shown', function () { assert.includes(text('rvConfidence'), '88%'); });
test('direction defaults to out', function () { assert.strictEqual(el('rvDirection').value, 'out'); });

var before = st.txs.length;
fire(el('rvAddBtn'), 'click');
test('receipt added to the ledger', function () {
  assert.strictEqual(st.txs.length, before + 1);
  var added = st.txs.filter(function (t) { return t.desc === 'Blue Bottle Coffee'; })[0];
  assert.ok(!!added, 'transaction present');
  assert.strictEqual(added.amount, 8.7);
  assert.strictEqual(added.direction, 'out');
  assert.strictEqual(added.category, 'food');
});
test('expenses grew by the receipt', function () { assert.strictEqual(text('sumExpense'), '$1,497.25'); });
test('review closes after adding', function () { assert.ok(el('receiptReview').classList.contains('is-hidden')); });
test('receipt appears in the table', function () { assert.includes(el('tableBody').innerHTML, 'Blue Bottle Coffee'); });

test('bad scan falls back to manual entry', function () {
  L.ui.handleReceiptText('||||\n???', 22);
  assert.ok(!el('receiptReview').classList.contains('is-hidden'));
  assert.strictEqual(el('rvAmount').value, '');
  assert.includes(text('rvWarnings'), 'No total');
  fire(el('rvDiscardBtn'), 'click');
});

/* ---------------- 6. category manager ---------------- */
group('category manager');
fire(el('catManageBtn'), 'click');
test('modal opens', function () { assert.ok(!el('catModal').classList.contains('is-hidden')); });
test('lists every category', function () {
  assert.includes(el('catList').innerHTML, 'Membership Dues');
  assert.includes(el('catList').innerHTML, 'Other Expense');
});
test('fallback category is locked', function () {
  assert.includes(el('catList').innerHTML, 'locked');
});

test('add a category', function () {
  el('catNewName').value = 'Bake Sale';
  el('catNewType').value = 'income';
  el('catNewKeywords').value = 'bake sale, cake stall';
  fire(el('catAddForm'), 'submit');
  var added = L.ui.state().categories.filter(function (c) { return c.name === 'Bake Sale'; })[0];
  assert.ok(!!added, 'category exists');
  assert.strictEqual(added.type, 'income');
  assert.ok(localStorage.getItem('clubledger.categories.v2').indexOf('Bake Sale') !== -1, 'persisted');
  assert.includes(el('catList').innerHTML, 'Bake Sale');
});

test('new keyword catches a transaction after re-applying rules', function () {
  var rows = [
    ['Date', 'Description', 'Amount'],
    ['2026-11-05', 'Bake sale proceeds', '80.00']
  ];
  // put a matching transaction into the ledger through the paste flow
  el('pasteArea').value = 'Date,Description,Amount\n2026-11-05,Bake sale proceeds,80.00';
  fire(el('pasteParseBtn'), 'click');
  var tx = L.ui.state().txs[0];
  assert.strictEqual(tx.category, L.ui.state().categories.filter(function (c) { return c.name === 'Bake Sale'; })[0].id);
  assert.includes(el('matrixHost').innerHTML, 'Bake Sale');
});

test('rename a category updates the matrix', function () {
  var stub = { dataset: { catName: 'dues' }, value: 'Member Fees' };
  fire(el('catList'), 'input', {
    target: { closest: function (s) { return s.indexOf('data-cat-name') !== -1 ? stub : null; } }
  });
  flush(300);
  var dues = L.ui.state().categories.filter(function (c) { return c.id === 'dues'; })[0];
  assert.strictEqual(dues.name, 'Member Fees');
});

group('rename reflects in the report');
fire(el('sampleBtn'), 'click');
test('matrix uses the new name', function () {
  assert.includes(el('matrixHost').innerHTML, 'Member Fees');
  assert.ok(el('matrixHost').innerHTML.indexOf('Membership Dues') === -1, 'old name gone');
});
test('table select uses the new name', function () { assert.includes(el('tableBody').innerHTML, 'Member Fees'); });

test('delete asks for confirmation then reassigns', function () {
  var deleteBtn = { dataset: { catDel: 'tickets' } };
  fire(el('catList'), 'click', { target: { closest: function (s) { return s === '[data-cat-del]' ? deleteBtn : null; } } });
  assert.includes(el('catList').innerHTML, 'will move to Other Income');

  var confirmBtn = { dataset: { confirmDel: 'tickets' } };
  fire(el('catList'), 'click', { target: { closest: function (s) { return s === '[data-confirm-del]' ? confirmBtn : null; } } });

  var cats = L.ui.state().categories;
  assert.ok(!cats.filter(function (c) { return c.id === 'tickets'; }).length, 'category removed');
  var moved = L.ui.state().txs.filter(function (t) { return t.category === 'other_income'; });
  assert.ok(moved.length > 0, 'transactions reassigned');
  assert.ok(el('matrixHost').innerHTML.indexOf('Event Tickets') === -1, 'row gone from the matrix');
  assert.includes(el('matrixHost').innerHTML, 'Other Income');
});

test('fallback category cannot be deleted', function () {
  var cats = L.ui.state().categories;
  var before = cats.length;
  var bad = { dataset: { catDel: 'other_income' } };
  fire(el('catList'), 'click', { target: { closest: function (s) { return s === '[data-cat-del]' ? bad : null; } } });
  var yes = { dataset: { confirmDel: 'other_income' } };
  fire(el('catList'), 'click', { target: { closest: function (s) { return s === '[data-confirm-del]' ? yes : null; } } });
  assert.strictEqual(L.ui.state().categories.length, before);
});

test('reset restores defaults', function () {
  fire(el('catResetBtn'), 'click');
  var names = L.ui.state().categories.map(function (c) { return c.name; });
  assert.ok(names.indexOf('Membership Dues') !== -1, 'default name back');
  assert.ok(names.indexOf('Bake Sale') === -1, 'custom category gone');
});
fire(el('catDoneBtn'), 'click');
test('modal closes', function () { assert.ok(el('catModal').classList.contains('is-hidden')); });

/* ---------------- 7. currency ---------------- */
group('currency');
fire(el('sampleBtn'), 'click');
var curButtons = document.querySelectorAll('.cur-btn');
fire(curButtons[1], 'click');
test('EUR switches the symbol', function () { assert.strictEqual(text('sumIncome'), '€1,410.00'); });
fire(curButtons[2], 'click');
test('GBP switches the symbol', function () { assert.strictEqual(text('sumExpense'), '£1,488.55'); });
fire(curButtons[0], 'click');
test('back to USD', function () { assert.strictEqual(text('sumClosing'), '$2,421.45'); });

/* ---------------- 8. print + export ---------------- */
group('print and export');
fire(el('printBtn'), 'click');
flush(100);
test('print report built', function () {
  assert.strictEqual(window.__printCount, 1);
  assert.includes(el('printReport').innerHTML, 'FINANCIAL REPORT');
  assert.includes(el('printReport').innerHTML, 'Riverside Run Club');
  assert.includes(el('printReport').innerHTML, 'Total income');
  assert.includes(el('printReport').innerHTML, 'Week 1');
});

fire(el('exportXlsxBtn'), 'click');
flush(10);
test('workbook blob produced', function () {
  assert.ok(!!window.__lastBlob, 'blob created');
  assert.ok(window.__lastBlob.parts[0].byteLength > 1000, 'has bytes');
});
test('download toast shown', function () {
  var toast = el('toastHost').children[el('toastHost').children.length - 1];
  assert.strictEqual(toast.children[0].textContent.indexOf('Report downloaded'), 0);
});
if (typeof __writeXlsx === 'function') {
  __writeXlsx(OUT + '/clubledger-export.xlsx', window.__dom.hex(window.__lastBlob.parts[0]));
}

group('month-mode export');
fire(el('periodMonthBtn'), 'click');
var beforeMonth = window.__lastBlob;
fire(el('exportXlsxBtn'), 'click');
flush(10);
test('month-mode workbook produced', function () {
  assert.ok(window.__lastBlob !== beforeMonth, 'new blob');
  assert.ok(window.__lastBlob.parts[0].byteLength > 1000);
});
if (typeof __writeXlsx === 'function') {
  __writeXlsx(OUT + '/clubledger-export-month.xlsx', window.__dom.hex(window.__lastBlob.parts[0]));
}

/* ---------------- 9. clear ---------------- */
group('clear');
fire(el('resetBtn'), 'click');
test('workspace hidden again', function () { assert.ok(el('workspace').classList.contains('is-hidden')); });
test('rows cleared', function () { assert.strictEqual(L.ui.state().txs.length, 0); });


/* ---------------- 10. cross-month import + opening override ---------------- */
group('cross-month import');
fire(el('tabPaste'), 'click');
el('pasteArea').value = 'Date,Description,Amount\n2026-10-20,Membership dues,40.00\n2026-11-02,Sunrise Cafe,-5.00';
fire(el('pasteParseBtn'), 'click');
test('two transactions loaded', function () { assert.strictEqual(L.ui.state().txs.length, 2); });
test('month mode chosen automatically', function () {
  assert.ok(el('periodMonthBtn').classList.contains('is-active'));
  assert.ok(!el('periodWeekBtn').classList.contains('is-active'));
});
test('matrix has one column per month', function () {
  var html = el('matrixHost').innerHTML;
  assert.includes(html, '>Oct<');
  assert.includes(html, '>Nov<');
  assert.ok(html.indexOf('Week 1') === -1, 'no week columns');
});
test('income and expense land in the right month', function () {
  assert.strictEqual(text('sumIncome'), '$40.00');
  assert.strictEqual(text('sumExpense'), '$5.00');
  assert.strictEqual(text('sumCount'), '2');
});

group('beginning balance override');
el('openingInput').value = '1000';
fire(el('openingInput'), 'input');
test('opening balance applied', function () {
  assert.strictEqual(text('sumOpening'), '$1,000.00');
  assert.strictEqual(el('openingBadge').textContent, 'manual');
});
test('ending balance follows the override', function () { assert.strictEqual(text('sumClosing'), '$1,035.00'); });
fire(el('periodWeekBtn'), 'click');
test('manual week toggle works across months', function () {
  var html = el('matrixHost').innerHTML;
  assert.includes(html, 'Week 1');
  assert.includes(html, 'Week 3');
  assert.ok(el('periodWeekBtn').classList.contains('is-active'));
});

console.log('\n' + '----------------------------------------------');
console.log('DOM passed ' + passed + ' / ' + (passed + failures.length) + (failures.length ? ' — FAILED ' + failures.length : ' — all green'));
globalThis.__DOM_RESULT__ = { passed: passed, failed: failures.length, failures: failures };
