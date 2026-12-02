/* ClubLedger — core logic tests
   Runs under Node (node tests/core.test.js) and under QuickJS
   (tests/run_core.js) — no dependencies either way. */
'use strict';

var core = (typeof module !== 'undefined' && module.exports)
  ? require('../app.js')
  : (typeof ClubLedger !== 'undefined' ? ClubLedger.core : globalThis.ClubLedger.core);

var assert = (typeof module !== 'undefined' && module.exports)
  ? require('node:assert')
  : (function () {
    function fail(m) { var e = new Error(m); e.name = 'AssertionError'; throw e; }
    return {
      strictEqual: function (a, b, m) { if (a !== b) fail((m || '') + ' expected ' + JSON.stringify(b) + ' but got ' + JSON.stringify(a)); },
      notStrictEqual: function (a, b, m) { if (a === b) fail((m || '') + ' expected values to differ'); },
      ok: function (v, m) { if (!v) fail(m || 'expected truthy, got ' + JSON.stringify(v)); },
      deepStrictEqual: function (a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) fail((m || '') + ' expected ' + JSON.stringify(b) + ' but got ' + JSON.stringify(a)); },
      fail: fail
    };
  })();

var passed = 0;
var failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (err) {
    failures.push({ name: name, err: err });
    console.log('  XX  ' + name + '\n        ' + (err && err.message));
  }
}
function group(title) { console.log('\n# ' + title); }
function near(a, b, m) { assert.ok(Math.abs(a - b) < 0.005, (m || '') + ' ' + a + ' != ' + b); }

/* ================= money ================= */
group('parseAmount');
test('plain number string', function () { assert.strictEqual(core.parseAmount('1234.56'), 1234.56); });
test('comma thousands', function () { assert.strictEqual(core.parseAmount('1,234.56'), 1234.56); });
test('dollar prefix', function () { assert.strictEqual(core.parseAmount('$1,234.56'), 1234.56); });
test('parentheses negative', function () { assert.strictEqual(core.parseAmount('($50.00)'), -50); });
test('leading minus', function () { assert.strictEqual(core.parseAmount('-50.00'), -50); });
test('trailing minus', function () { assert.strictEqual(core.parseAmount('50.00-'), -50); });
test('trailing DR is negative', function () { assert.strictEqual(core.parseAmount('50.00 DR'), -50); });
test('trailing CR is positive', function () { assert.strictEqual(core.parseAmount('1,200.00 CR'), 1200); });
test('euro style 1.234,56', function () { assert.strictEqual(core.parseAmount('€1.234,56'), 1234.56); });
test('space thousands 1 234,56', function () { assert.strictEqual(core.parseAmount('1 234,56'), 1234.56); });
test('currency code prefix', function () { assert.strictEqual(core.parseAmount('USD 99.90'), 99.9); });
test('numeric input passes through', function () { assert.strictEqual(core.parseAmount(150), 150); });
test('empty is null', function () { assert.strictEqual(core.parseAmount(''), null); });
test('blank is null', function () { assert.strictEqual(core.parseAmount('   '), null); });
test('text is null', function () { assert.strictEqual(core.parseAmount('n/a'), null); });
test('zero stays zero', function () { assert.strictEqual(core.parseAmount('0.00'), 0); });
test('thousands dot 1.234', function () { assert.strictEqual(core.parseAmount('1.234'), 1234); });
test('one decimal comma 12,50', function () { assert.strictEqual(core.parseAmount('12,50'), 12.5); });

/* ================= dates ================= */
group('parseDateValue');
test('YYYY-MM-DD', function () {
  var d = core.parseDateValue('2026-11-03');
  assert.strictEqual(d.getFullYear(), 2026);
  assert.strictEqual(d.getMonth(), 10);
  assert.strictEqual(d.getDate(), 3);
});
test('ISO with time', function () {
  var d = core.parseDateValue('2026-11-03T14:22:31Z');
  assert.strictEqual(d.getHours(), 14);
  assert.strictEqual(d.getMinutes(), 22);
});
test('MM/DD/YYYY', function () {
  var d = core.parseDateValue('11/03/2026');
  assert.strictEqual(d.getMonth(), 10);
  assert.strictEqual(d.getDate(), 3);
});
test('MM/DD/YY', function () {
  var d = core.parseDateValue('11/03/26');
  assert.strictEqual(d.getFullYear(), 2026);
});
test('day-first when first part > 12', function () {
  var d = core.parseDateValue('25/12/2026');
  assert.strictEqual(d.getMonth(), 11);
  assert.strictEqual(d.getDate(), 25);
});
test('Dec 1, 2026', function () {
  var d = core.parseDateValue('Dec 1, 2026');
  assert.strictEqual(d.getMonth(), 11);
  assert.strictEqual(d.getDate(), 1);
});
test('03 Nov 2026', function () {
  var d = core.parseDateValue('03 Nov 2026');
  assert.strictEqual(d.getMonth(), 10);
});
test('excel serial', function () {
  var serial = (Date.UTC(2026, 10, 3) - Date.UTC(1899, 11, 30)) / 86400000;
  var d = core.parseDateValue(serial);
  assert.strictEqual(d.getFullYear(), 2026);
  assert.strictEqual(d.getDate(), 3);
});
test('Date object passes through', function () {
  var input = new Date(2026, 10, 3);
  assert.strictEqual(core.parseDateValue(input).getTime(), input.getTime());
});
test('junk is null', function () {
  assert.strictEqual(core.parseDateValue('opening balance'), null);
  assert.strictEqual(core.parseDateValue(''), null);
});

/* ================= CSV ================= */
group('parseDelimitedText');
test('tab separated', function () {
  assert.deepStrictEqual(core.parseDelimitedText('a\tb\tc\n1\t2\t3'), [['a', 'b', 'c'], ['1', '2', '3']]);
});
test('quoted comma survives', function () {
  var rows = core.parseDelimitedText('a,b\n"1,000.00",2');
  assert.deepStrictEqual(rows[1], ['1,000.00', '2']);
});
test('escaped quotes', function () {
  var rows = core.parseDelimitedText('a\n"he said ""hi"""');
  assert.strictEqual(rows[1][0], 'he said "hi"');
});
test('CRLF and blank lines', function () {
  assert.strictEqual(core.parseDelimitedText('a,b\r\n\r\n1,2\r\n').length, 2);
});
test('semicolon delimiter detected', function () {
  assert.strictEqual(core.detectDelimiter('a;b;c\n1;2;3'), ';');
});
test('BOM stripped', function () {
  assert.strictEqual(core.parseDelimitedText('\uFEFFDate,Amount\n2026-01-01,5')[0][0], 'Date');
});

/* ================= header mapping ================= */
group('header detection');
test('Chase style headers', function () {
  var head = core.findHeaderRow([
    ['Transaction Date', 'Description', 'Category', 'Type', 'Amount', 'Balance'],
    ['01/02/2026', 'STARBUCKS', 'Food', 'DEBIT', '-12.40', '100.00']
  ]);
  assert.strictEqual(head.index, 0);
  assert.strictEqual(head.map.date, 0);
  assert.strictEqual(head.map.desc, 1);
  assert.strictEqual(head.map.amount, 4);
  assert.strictEqual(head.map.balance, 5);
});
test('debit / credit headers', function () {
  var head = core.findHeaderRow([
    ['Date', 'Description', 'Debit', 'Credit', 'Balance'],
    ['2026-01-02', 'Dues', '', '60.00', '60.00']
  ]);
  assert.strictEqual(head.map.withdrawal, 2);
  assert.strictEqual(head.map.deposit, 3);
});
test('headers after a few intro lines', function () {
  var head = core.findHeaderRow([
    ['Statement period 11/01/2026 - 11/30/2026'],
    [],
    ['Posting Date', 'Payee', 'Amount', 'Running Balance'],
    ['11/02/2026', 'Membership dues', '60.00', '60.00']
  ]);
  assert.strictEqual(head.index, 2);
});
test('no table at all', function () {
  assert.strictEqual(core.findHeaderRow([['hello'], ['world']]), null);
});

/* ================= rows → transactions ================= */
group('rowsToTransactions');
test('debit / credit columns', function () {
  var r = core.rowsToTransactions([
    ['Date', 'Description', 'Debit', 'Credit', 'Balance'],
    ['2026-11-01', 'Membership dues', '', '60.00', '2,560.00'],
    ['2026-11-02', 'Sunrise Cafe', '12.40', '', '2,547.60']
  ]);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.transactions.length, 2);
  assert.strictEqual(r.transactions[0].direction, 'in');
  assert.strictEqual(r.transactions[0].amount, 60);
  assert.strictEqual(r.transactions[1].direction, 'out');
  assert.strictEqual(r.transactions[1].amount, 12.4);
  assert.strictEqual(r.transactions[1].balance, 2547.6);
});
test('single signed amount column', function () {
  var r = core.rowsToTransactions([
    ['Date', 'Description', 'Amount'],
    ['2026-11-01', 'Grant', '750.00'],
    ['2026-11-02', 'Zoom', '-149.90']
  ]);
  assert.strictEqual(r.transactions[1].direction, 'out');
  assert.strictEqual(r.transactions[1].amount, 149.9);
});
test('amount + type column', function () {
  var r = core.rowsToTransactions([
    ['Date', 'Description', 'Type', 'Amount'],
    ['2026-11-01', 'Refund', 'Credit', '20.00'],
    ['2026-11-02', 'Catering', 'Payment', '600.00']
  ]);
  assert.strictEqual(r.transactions[0].direction, 'in');
  assert.strictEqual(r.transactions[1].direction, 'out');
});
test('total lines are skipped', function () {
  var r = core.rowsToTransactions([
    ['Date', 'Description', 'Amount'],
    ['2026-11-01', 'Dues', '60.00'],
    ['', '', ''],
    ['Total', '', '60.00'],
    ['2026-11-02', 'Coffee', '-4.50']
  ]);
  assert.strictEqual(r.transactions.length, 2);
});
test('undated row inherits the previous date', function () {
  var r = core.rowsToTransactions([
    ['Date', 'Description', 'Amount'],
    ['2026-11-01', 'Dues', '60.00'],
    ['', 'Coffee', '-4.50']
  ]);
  assert.strictEqual(r.transactions[1].date.getDate(), 1);
});
test('sorted by date', function () {
  var r = core.rowsToTransactions([
    ['Date', 'Description', 'Amount'],
    ['2026-11-10', 'Later', '-1.00'],
    ['2026-11-01', 'Earlier', '-2.00']
  ]);
  assert.strictEqual(r.transactions[0].desc, 'Earlier');
});
test('warns about unreadable rows', function () {
  var r = core.rowsToTransactions([
    ['Date', 'Description', 'Amount'],
    ['2026-11-01', 'Dues', '60.00'],
    ['2026-11-02', 'Mystery', 'n/a']
  ]);
  assert.strictEqual(r.transactions.length, 1);
  assert.ok(r.warnings.length > 0);
});
test('no table means needsMapping', function () {
  var r = core.rowsToTransactions([['one'], ['two']]);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.needsMapping, true);
});
test('explicit column map', function () {
  var rows = [
    ['My bank export'],
    ['When', 'Who', 'Value'],
    ['2026-11-03', 'Cafe', '-9.00']
  ];
  var r = core.rowsToTransactions(rows, core.DEFAULT_CATEGORIES, { headerIndex: 1, map: { date: 0, desc: 1, amount: 2 } });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.transactions[0].amount, 9);
});

/* ================= sample ================= */
group('sample data');
var sampleRows = core.buildSampleRows();
var sample = core.rowsToTransactions(sampleRows, core.DEFAULT_CATEGORIES);
test('parses', function () { assert.strictEqual(sample.ok, true); });
test('15 rows', function () { assert.strictEqual(sample.transactions.length, 15); });
var sSummary = core.summarize(sample.transactions, { categories: core.DEFAULT_CATEGORIES });
test('carryover is separated from income', function () {
  assert.strictEqual(sSummary.opening, 2500);
  assert.strictEqual(sSummary.openingSource, 'rows');
});
test('income excludes the carryover', function () { assert.strictEqual(sSummary.income, 1410); });
test('expenses', function () { assert.strictEqual(sSummary.expense, 1488.55); });
test('net change', function () { assert.strictEqual(sSummary.net, -78.55); });
test('ending balance matches the last running balance', function () {
  assert.strictEqual(sSummary.closing, 2421.45);
  assert.strictEqual(sSummary.fileBalance, 2421.45);
  assert.strictEqual(sSummary.mismatch, false);
});
test('counts', function () {
  assert.strictEqual(sSummary.count, 15);
  assert.strictEqual(sSummary.openingRowCount, 1);
});
test('beginning balance can be overridden', function () {
  var s = core.summarize(sample.transactions, { categories: core.DEFAULT_CATEGORIES, opening: 1000 });
  assert.strictEqual(s.openingSource, 'manual');
  assert.strictEqual(s.closing, 921.45);
  assert.strictEqual(s.mismatch, true);
});
test('beginning balance detected from a running balance when no carryover row', function () {
  var rows = core.buildSampleRows(); // header kept, Beginning balance row removed
  rows.splice(1, 1);
  var parsed = core.rowsToTransactions(rows, core.DEFAULT_CATEGORIES);
  var s = core.summarize(parsed.transactions, { categories: core.DEFAULT_CATEGORIES });
  assert.strictEqual(s.openingSource, 'balance');
  assert.strictEqual(s.opening, 2500);
  assert.strictEqual(s.income, 1410);
});

/* ================= categories ================= */
group('auto-categorization');
function catOf(desc, direction) {
  return core.categorize({ desc: desc, counterparty: '', memo: '', direction: direction || 'out' }, core.DEFAULT_CATEGORIES);
}
test('dues', function () { assert.strictEqual(catOf('Membership dues — Alex Chen', 'in'), 'dues'); });
test('grant', function () { assert.strictEqual(catOf('Community grant — Riverside Foundation', 'in'), 'donations'); });
test('tickets', function () { assert.strictEqual(catOf('Fall mixer tickets — Eventbrite', 'in'), 'tickets'); });
test('coffee is food', function () { assert.strictEqual(catOf('Sunrise Cafe — planning coffee'), 'food'); });
test('room hire is venue', function () { assert.strictEqual(catOf('Riverside Community Hall — room hire'), 'venue'); });
test('longest keyword wins (event supplies beats costco)', function () { assert.strictEqual(catOf('Costco — event supplies'), 'supplies'); });
test('same-length keywords tie to the earlier category', function () { assert.strictEqual(catOf('Costco — catering supplies'), 'food'); });
test('restaurant', function () { assert.strictEqual(catOf("Bella's Kitchen — event catering"), 'food'); });
test('software', function () { assert.strictEqual(catOf('Zoom Pro annual plan'), 'software'); });
test('canva', function () { assert.strictEqual(catOf('Canva Teams subscription'), 'software'); });
test('rideshare is travel', function () { assert.strictEqual(catOf('Uber — speaker pickup'), 'travel'); });
test('printing is supplies', function () { assert.strictEqual(catOf('Printing — name tags and banner'), 'supplies'); });
test('account fee is fees', function () { assert.strictEqual(catOf('Monthly account fee'), 'fees'); });
test('carryover phrase', function () { assert.strictEqual(catOf('Beginning balance', 'in'), 'opening'); });
test('opening balance variant', function () { assert.strictEqual(catOf('Balance brought forward'), 'opening'); });
test('unknown expense falls back', function () { assert.strictEqual(catOf('ZZZ unknown merchant'), 'other_expense'); });
test('unknown income falls back', function () { assert.strictEqual(catOf('ZZZ unknown deposit', 'in'), 'other_income'); });
test('word boundary: current is not rent', function () {
  var cat = catOf('Current account interest');
  assert.notStrictEqual(cat, 'venue');
});
test('counterparty is used too', function () {
  assert.strictEqual(core.categorize({ desc: 'Card payment', counterparty: 'Staples', memo: '', direction: 'out' }, core.DEFAULT_CATEGORIES), 'supplies');
});
test('mid-word match does not fire (grand for grant)', function () {
  assert.notStrictEqual(catOf('Grand Hotel'), 'donations');
});
test('warehouse club receipt is supplies, not groceries', function () {
  assert.strictEqual(catOf('Costco Wholesale'), 'supplies');
  assert.strictEqual(catOf('COSTCO WHSE #1234'), 'supplies');
});

/* ================= export file name ================= */
group('exportFileName');
test('single-month period keeps the day range readable', function () {
  assert.strictEqual(core.exportFileName('Riverside Run Club', 'Nov 1–28, 2026'),
    'ClubLedger_Riverside_Run_Club_Nov_1-28,_2026.xlsx');
});
test('cross-month period gets one hyphen per dash', function () {
  assert.strictEqual(core.exportFileName('Riverside Run Club', 'Nov 1 – Nov 30, 2026'),
    'ClubLedger_Riverside_Run_Club_Nov_1-Nov_30,_2026.xlsx');
});
test('characters an OS forbids are dropped, org falls back to Club', function () {
  assert.strictEqual(core.exportFileName('a/b:c', ''), 'ClubLedger_abc.xlsx');
  assert.strictEqual(core.exportFileName('', ''), 'ClubLedger_Club.xlsx');
});

/* ================= matrix ================= */
group('report matrix');
var mxWeek = core.buildMatrix(sample.transactions, core.DEFAULT_CATEGORIES, sSummary, 'week');
test('week columns cover the data', function () {
  assert.strictEqual(mxWeek.mode, 'week');
  assert.strictEqual(mxWeek.columns.length, 4);
  assert.strictEqual(mxWeek.columns[0].label, 'Week 1');
  assert.strictEqual(mxWeek.columns[1].label, 'Week 2');
});
test('row totals equal the sum of their cells', function () {
  mxWeek.incomeRows.concat(mxWeek.expenseRows).forEach(function (r) {
    var sum = r.cells.reduce(function (a, v) { return a + v; }, 0);
    near(sum, r.total, r.name);
  });
});
test('income columns sum to the income total row', function () {
  var sum = mxWeek.incomeRows.reduce(function (a, r) { return a + r.total; }, 0);
  near(sum, mxWeek.incomeTotal);
  near(sum, sSummary.income);
});
test('expense columns sum to the expense total row', function () {
  var sum = mxWeek.expenseRows.reduce(function (a, r) { return a + r.total; }, 0);
  near(sum, mxWeek.expenseTotal);
  near(sum, sSummary.expense);
});
test('column totals equal the sum of the rows above them', function () {
  for (var i = 0; i < mxWeek.columns.length; i++) {
    var inc = mxWeek.incomeRows.reduce(function (a, r) { return a + r.cells[i]; }, 0);
    var exp = mxWeek.expenseRows.reduce(function (a, r) { return a + r.cells[i]; }, 0);
    near(inc, mxWeek.incomeTotals[i], 'income col ' + i);
    near(exp, mxWeek.expenseTotals[i], 'expense col ' + i);
    near(inc - exp, mxWeek.net[i], 'net col ' + i);
  }
});
test('per-week ending balances match the statement running balance', function () {
  var expected = [3910.00, 2814.85, 2517.65, 2421.45];
  mxWeek.closing.forEach(function (v, i) { near(v, expected[i], 'week ' + (i + 1)); });
});
test('beginning balance only appears in the total column', function () {
  assert.strictEqual(mxWeek.opening, 2500);
  assert.strictEqual(mxWeek.openingCells.filter(function (v) { return v !== null; }).length, 0);
});
test('week 1 income is dues + grant + tickets', function () {
  var week1 = mxWeek.incomeTotals[0];
  near(week1, 1410);
});
test('month mode collapses into one column', function () {
  var mxMonth = core.buildMatrix(sample.transactions, core.DEFAULT_CATEGORIES, sSummary, 'month');
  assert.strictEqual(mxMonth.columns.length, 1);
  assert.strictEqual(mxMonth.columns[0].label, 'Nov');
  near(mxMonth.incomeTotal, 1410);
  near(mxMonth.expenseTotal, 1488.55);
});
test('auto mode picks weeks inside one month', function () {
  assert.strictEqual(core.suggestPeriodMode(sample.transactions), 'week');
});
test('auto mode picks months across months', function () {
  var rows = [
    ['Date', 'Description', 'Amount'],
    ['2026-10-20', 'Dues', '40.00'],
    ['2026-11-02', 'Coffee', '-5.00']
  ];
  var parsed = core.rowsToTransactions(rows, core.DEFAULT_CATEGORIES);
  assert.strictEqual(core.suggestPeriodMode(parsed.transactions), 'month');
  var s = core.summarize(parsed.transactions, { categories: core.DEFAULT_CATEGORIES });
  var mx = core.buildMatrix(parsed.transactions, core.DEFAULT_CATEGORIES, s, 'month');
  assert.strictEqual(mx.columns.length, 2);
  assert.strictEqual(mx.columns[0].label, 'Oct');
  assert.strictEqual(mx.columns[1].label, 'Nov');
  near(mx.incomeTotals[0], 40);
  near(mx.expenseTotals[1], 5);
  near(mx.closing[0], 40);
  near(mx.closing[1], 35);
});
test('custom category appears as its own row', function () {
  var cats = core.DEFAULT_CATEGORIES.concat([
    { id: 'bake', name: 'Bake Sale', short: 'Bake', type: 'income', color: '#123456', keywords: ['bake sale'] }
  ]);
  var rows = [
    ['Date', 'Description', 'Amount'],
    ['2026-11-05', 'Bake sale proceeds', '80.00']
  ];
  var parsed = core.rowsToTransactions(rows, cats);
  assert.strictEqual(parsed.transactions[0].category, 'bake');
  var s = core.summarize(parsed.transactions, { categories: cats });
  var mx = core.buildMatrix(parsed.transactions, cats, s, 'week');
  assert.strictEqual(mx.incomeRows.length, 1);
  assert.strictEqual(mx.incomeRows[0].name, 'Bake Sale');
});
test('renaming a category renames the matrix row', function () {
  var cats = core.DEFAULT_CATEGORIES.map(function (c) {
    return { id: c.id, name: c.id === 'dues' ? 'Member Fees' : c.name, type: c.type, color: c.color, keywords: c.keywords.slice() };
  });
  var parsed = core.rowsToTransactions(core.buildSampleRows(), cats);
  var s = core.summarize(parsed.transactions, { categories: cats });
  var mx = core.buildMatrix(parsed.transactions, cats, s, 'week');
  var row = mx.incomeRows.filter(function (r) { return r.id === 'dues'; })[0];
  assert.strictEqual(row.name, 'Member Fees');
});

/* ================= report sheet ================= */
group('buildSummaryAOA');
var aoa = core.buildSummaryAOA({
  org: 'Riverside Run Club', period: 'Nov 1 – Nov 30, 2026', written: 'Dec 1, 2026',
  summary: sSummary, matrix: mxWeek, currency: core.currencyByCode('USD')
});
function rowStartingWith(rows, label) {
  for (var i = 0; i < rows.length; i++) if (rows[i][0] === label) return rows[i];
  return null;
}
test('title row', function () { assert.strictEqual(aoa[0][0], 'ClubLedger — Financial Report'); });
test('org and period', function () {
  assert.strictEqual(rowStartingWith(aoa, 'Organization')[1], 'Riverside Run Club');
  assert.strictEqual(rowStartingWith(aoa, 'Period')[1], 'Nov 1 – Nov 30, 2026');
});
test('cash summary block', function () {
  assert.strictEqual(rowStartingWith(aoa, 'Beginning balance')[1], 2500);
  assert.strictEqual(rowStartingWith(aoa, 'Total income')[1], 1410);
  assert.strictEqual(rowStartingWith(aoa, 'Total expenses')[1], 1488.55);
  assert.strictEqual(rowStartingWith(aoa, 'Net change')[1], -78.55);
  assert.strictEqual(rowStartingWith(aoa, 'Ending balance')[1], 2421.45);
});
test('matrix header row', function () {
  var header = rowStartingWith(aoa, 'Category');
  assert.deepStrictEqual(header, ['Category', 'Week 1', 'Week 2', 'Week 3', 'Week 4', 'Total']);
});
test('income and expense group rows exist', function () {
  assert.ok(rowStartingWith(aoa, 'INCOME'));
  assert.ok(rowStartingWith(aoa, 'EXPENSES'));
});
test('matrix totals rows', function () {
  function lastRow(label) {
    var found = null;
    aoa.forEach(function (r) { if (r[0] === label) found = r; });
    return found;
  }
  var inc = lastRow('Total income');
  var exp = lastRow('Total expenses');
  near(inc[inc.length - 1], 1410);
  near(exp[exp.length - 1], 1488.55);
  assert.strictEqual(inc.length, mxWeek.columns.length + 2);
});
test('beginning balance row has no period cells', function () {
  var open = aoa.filter(function (r) { return r[0] === 'Beginning balance'; })[1]; // the matrix one
  assert.strictEqual(open.length, mxWeek.columns.length + 2);
  assert.deepStrictEqual(open.slice(1, -1), mxWeek.columns.map(function () { return ''; }));
  near(open[open.length - 1], 2500);
});
test('ending balance row totals match', function () {
  var rows = aoa.filter(function (r) { return r[0] === 'Ending balance'; });
  var matrixEnd = rows[rows.length - 1];
  near(matrixEnd[matrixEnd.length - 1], 2421.45);
});
test('every matrix row is internally consistent', function () {
  aoa.forEach(function (r) {
    if (!r.length || typeof r[1] !== 'number') return;
    var name = r[0];
    if (['Beginning balance', 'Total income', 'Total expenses', 'Net change', 'Ending balance'].indexOf(name) === -1 &&
      name !== 'Category' && r.length === mxWeek.columns.length + 2) {
      var cells = r.slice(1, -1).map(function (v) { return typeof v === 'number' ? v : 0; });
      near(cells.reduce(function (a, v) { return a + v; }, 0), r[r.length - 1], name);
    }
  });
});
test('transactions sheet shape', function () {
  var tx = core.buildTransactionsAOA(sample.transactions, core.DEFAULT_CATEGORIES);
  assert.strictEqual(tx.length, 16);
  assert.deepStrictEqual(tx[0], ['#', 'Date', 'Description', 'Counterparty', 'Memo', 'Money in', 'Money out', 'Balance', 'Category']);
  assert.strictEqual(tx[1][1], '2026-11-01');
  assert.strictEqual(tx[1][5], 2500);
  assert.strictEqual(tx[1][6], '');
});

/* ================= receipts ================= */
group('parseReceiptText');
var RECEIPT_COFFEE = [
  'BLUE BOTTLE COFFEE',
  '3150 18th Street',
  'San Francisco, CA 94110',
  'Tel: 415-555-0134',
  '12/01/2026  09:42 AM',
  'Cashier: Maria',
  '',
  'Latte              4.75',
  'Drip Coffee        3.25',
  'Almond Croissant   4.50',
  'SUBTOTAL          12.50',
  'TAX                1.09',
  'TOTAL            $13.59',
  '',
  'VISA ****1234',
  'Thank you!'
].join('\n');

var RECEIPT_STAPLES = [
  'STAPLES #1123',
  '245 Market Street',
  'Philadelphia PA 19106',
  'Date: 11/24/2026',
  '',
  'Copy Paper 500      $8.99',
  'Ink Cartridge      $42.50',
  'Binder Clips        $3.49',
  '-------------------------',
  'Subtotal           $54.98',
  'Sales Tax (8%)      $4.40',
  'TOTAL              $59.38',
  'Card: **** 4412'
].join('\n');

var RECEIPT_UBER = [
  'Uber',
  'Nov 21, 2026 7:14 PM',
  'Trip fare          $18.60',
  'Booking Fee         $2.50',
  'Total Charged      $21.10',
  'Payment: Visa ****4242'
].join('\n');

var RECEIPT_BISTRO = [
  'THE CORNER BISTRO',
  '123 Main St',
  'Date 12/01/26',
  'Server: Alex   Table 4',
  '',
  '2x Burger          28.00',
  '1x Salad            9.50',
  '1x Lemonade         3.50',
  'Subtotal           41.00',
  'Tax                 3.28',
  'Tip                 8.00',
  'Grand Total       $52.28'
].join('\n');

var TODAY = new Date(2026, 11, 1);

var rCoffee = core.parseReceiptText(RECEIPT_COFFEE, { today: TODAY, confidence: 91, categories: core.DEFAULT_CATEGORIES });
test('coffee: merchant', function () { assert.strictEqual(rCoffee.merchant, 'Blue Bottle Coffee'); });
test('coffee: date', function () { assert.strictEqual(core.isoDate(rCoffee.date), '2026-12-01'); });
test('coffee: total beats subtotal and tax', function () { assert.strictEqual(rCoffee.amount, 13.59); });
test('coffee: category is food', function () { assert.strictEqual(rCoffee.category, 'food'); });
test('coffee: direction out', function () { assert.strictEqual(rCoffee.direction, 'out'); });
test('coffee: no warnings', function () { assert.strictEqual(rCoffee.warnings.length, 0); });
test('coffee: confidence carried', function () { assert.strictEqual(rCoffee.confidence, 91); });

var rStaples = core.parseReceiptText(RECEIPT_STAPLES, { today: TODAY, categories: core.DEFAULT_CATEGORIES });
test('staples: merchant', function () { assert.strictEqual(rStaples.merchant, 'Staples'); });
test('staples: date from labelled line', function () { assert.strictEqual(core.isoDate(rStaples.date), '2026-11-24'); });
test('staples: total', function () { assert.strictEqual(rStaples.amount, 59.38); });
test('staples: category is supplies', function () { assert.strictEqual(rStaples.category, 'supplies'); });

var rUber = core.parseReceiptText(RECEIPT_UBER, { today: TODAY, categories: core.DEFAULT_CATEGORIES });
test('uber: merchant', function () { assert.strictEqual(rUber.merchant, 'Uber'); });
test('uber: date', function () { assert.strictEqual(core.isoDate(rUber.date), '2026-11-21'); });
test('uber: total charged', function () { assert.strictEqual(rUber.amount, 21.10); });
test('uber: category is travel', function () { assert.strictEqual(rUber.category, 'travel'); });

var rBistro = core.parseReceiptText(RECEIPT_BISTRO, { today: TODAY, categories: core.DEFAULT_CATEGORIES });
test('bistro: merchant title-cased', function () { assert.strictEqual(rBistro.merchant, 'The Corner Bistro'); });
test('bistro: grand total wins over subtotal, tax and tip', function () { assert.strictEqual(rBistro.amount, 52.28); });
test('bistro: category is food', function () { assert.strictEqual(rBistro.category, 'food'); });
test('bistro: two-digit year', function () { assert.strictEqual(core.isoDate(rBistro.date), '2026-12-01'); });

test('amount due variant', function () {
  var r = core.parseReceiptText('CITY PARKING\n11/05/2026\nAmount Due  $75.00', { today: TODAY, categories: core.DEFAULT_CATEGORIES });
  assert.strictEqual(r.amount, 75);
});
test('balance due variant', function () {
  var r = core.parseReceiptText('OFFICE SUPPLY CO\n11/05/2026\nBalance Due: $1,250.00', { today: TODAY, categories: core.DEFAULT_CATEGORIES });
  assert.strictEqual(r.amount, 1250);
});
test('missing date falls back to today with a warning', function () {
  var r = core.parseReceiptText('RANDOM CAFE\nTotal 9.99', { today: TODAY, categories: core.DEFAULT_CATEGORIES });
  assert.strictEqual(core.isoDate(r.date), '2026-12-01');
  assert.strictEqual(r.dateFound, false);
  assert.ok(r.warnings.join(' ').indexOf('No date') !== -1);
});
test('missing total warns and leaves amount null', function () {
  var r = core.parseReceiptText('MYSTERY SHOP\n11/30/2026\nno money here', { today: TODAY, categories: core.DEFAULT_CATEGORIES });
  assert.strictEqual(r.amount, null);
  assert.ok(r.warnings.join(' ').indexOf('No total') !== -1);
});
test('largest amount used when there is no total line', function () {
  var r = core.parseReceiptText('HARDWARE STORE\n11/29/2026\nHammer 18.00\nNails 4.25', { today: TODAY, categories: core.DEFAULT_CATEGORIES });
  assert.strictEqual(r.amount, 18);
  assert.ok(r.warnings.join(' ').indexOf('largest amount') !== -1);
});
test('refund is money in', function () {
  var r = core.parseReceiptText('STAPLES\n11/29/2026\nRefund\nTotal -12.00', { today: TODAY, categories: core.DEFAULT_CATEGORIES });
  assert.strictEqual(r.direction, 'in');
});
test('noise does not become the merchant', function () {
  var r = core.parseReceiptText('*** RECEIPT ***\nThank you for your visit\nTel: 555-1212\nDOWNTOWN DELI\n11/29/2026\nTotal 6.50', { today: TODAY, categories: core.DEFAULT_CATEGORIES });
  assert.strictEqual(r.merchant, 'Downtown Deli');
});
test('letters-only OCR garbage still yields something usable', function () {
  var r = core.parseReceiptText('||||\n12/01/2026\nTOTAL 13,59', { today: TODAY, categories: core.DEFAULT_CATEGORIES });
  assert.strictEqual(r.amount, 13.59);
});

/* ================= custom categories ================= */
group('custom categories through the rules engine');
test('user keyword overrides a default category', function () {
  var cats = core.DEFAULT_CATEGORIES.map(function (c) {
    return { id: c.id, name: c.name, type: c.type, color: c.color, keywords: c.keywords.slice() };
  });
  cats.filter(function (c) { return c.id === 'food'; })[0].keywords.push('bean barn');
  var tx = { desc: 'Bean Barn', counterparty: '', memo: '', direction: 'out' };
  assert.strictEqual(core.categorize(tx, cats), 'food');
});
test('new expense category catches its keyword', function () {
  var cats = core.DEFAULT_CATEGORIES.concat([
    { id: 'prizes', name: 'Prizes', type: 'expense', color: '#000', keywords: ['trophy', 'medal'] }
  ]);
  assert.strictEqual(core.categorize({ desc: 'Medal engraving', counterparty: '', memo: '', direction: 'out' }, cats), 'prizes');
});
test('renamed category keeps its id and totals', function () {
  var cats = core.DEFAULT_CATEGORIES.map(function (c) {
    return { id: c.id, name: c.id === 'food' ? 'Food & Drink' : c.name, type: c.type, color: c.color, keywords: c.keywords.slice() };
  });
  var parsed = core.rowsToTransactions(core.buildSampleRows(), cats);
  var bd = core.categoryBreakdown(parsed.transactions, cats);
  var food = bd.list.filter(function (b) { return b.id === 'food'; })[0];
  assert.strictEqual(food.name, 'Food & Drink');
  near(food.amount, 658.4);
});
test('moving a category to the other type moves its rows', function () {
  var cats = core.DEFAULT_CATEGORIES.map(function (c) {
    return { id: c.id, name: c.name, type: c.id === 'tickets' ? 'expense' : c.type, color: c.color, keywords: c.keywords };
  });
  var parsed = core.rowsToTransactions(core.buildSampleRows(), cats);
  var s = core.summarize(parsed.transactions, { categories: cats });
  near(s.income, 930);       // dues 180 + grant 750
  near(s.expense, 1008.55);  // 1488.55 - 480: the ticket money now sits in the expense section
  near(s.net, -78.55);       // the net never changes when a category moves
  var mx = core.buildMatrix(parsed.transactions, cats, s, 'week');
  assert.strictEqual(mx.incomeRows.filter(function (r) { return r.id === 'tickets'; }).length, 0);
  assert.strictEqual(mx.expenseRows.filter(function (r) { return r.id === 'tickets'; }).length, 1);
});

/* ================= result ================= */
console.log('\n' + '----------------------------------------------');
console.log('passed ' + passed + ' / ' + (passed + failures.length) + (failures.length ? ' — FAILED ' + failures.length : ' — all green'));

if (typeof globalThis !== 'undefined') {
  globalThis.__RESULT__ = { passed: passed, failed: failures.length, failures: failures.map(function (f) { return f.name + ': ' + (f.err && f.err.message); }) };
}
if (typeof module !== 'undefined' && module.exports && failures.length) {
  failures.forEach(function (f) {
    console.log('\n[FAILED] ' + f.name);
    console.log(f.err && f.err.stack ? f.err.stack : f.err);
  });
  process.exit(1);
}
