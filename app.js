/* =========================================================
   ClubLedger — app.js
   Turn a messy bank CSV/Excel export into a clean club /
   nonprofit / small-team financial report, in the browser.

   100% client-side: no server, no upload, no account.
   The first half is dependency-free core logic (parsing,
   categorizing, summarizing, the report matrix, receipt text
   parsing) that also runs under Node for tests.
   The second half is the browser UI.
   ========================================================= */
(function (root) {
  'use strict';

  /* -------------------------------------------------------
     0. Site settings — fill these in before you publish.
        Everything is optional: an empty value never creates a
        broken link, the button just says so.
     ------------------------------------------------------- */
  var SITE = {
    /* ---- MONETIZATION ----------------------------------------------
       The "Buy me a coffee" card points at this URL. It opens in a new
       tab, so a supporter never loses their in-progress report.
       Left empty, the card stays disabled instead of linking nowhere.
       ---------------------------------------------------------------- */
    donateUrl: 'https://ko-fi.com/clubledger',
    contactEmail: '',   // e.g. 'hello@example.com' → turns "Get in touch" into a mailto
    siteUrl: ''         // e.g. 'https://yourname.github.io/club-ledger/'
  };

  /* -------------------------------------------------------
     1. Currency
     ------------------------------------------------------- */
  var CURRENCIES = [
    { code: 'USD', symbol: '$', label: 'USD ($)', name: 'US dollar' },
    { code: 'EUR', symbol: '€', label: 'EUR (€)', name: 'euro' },
    { code: 'GBP', symbol: '£', label: 'GBP (£)', name: 'pound sterling' }
  ];

  function currencyByCode(code) {
    for (var i = 0; i < CURRENCIES.length; i++) if (CURRENCIES[i].code === code) return CURRENCIES[i];
    return CURRENCIES[0];
  }

  /* -------------------------------------------------------
     2. Categories
        type: 'beginning' (carryover, never income) | 'income' | 'expense'
        Users can add, rename, re-type and delete every category
        except the two fallbacks and the carryover row.
     ------------------------------------------------------- */
  var DEFAULT_CATEGORIES = [
    {
      id: 'opening', name: 'Beginning Balance', short: 'Beginning', type: 'beginning', color: '#64748b', builtin: true,
      keywords: ['beginning balance', 'opening balance', 'starting balance', 'initial balance',
        'balance forward', 'balance brought forward', 'brought forward', 'brought fwd', 'carryover',
        'carry over', 'carry forward', 'carry-forward', 'prior balance', 'previous balance',
        'prev balance', 'b/f', 'start balance', 'opening cash']
    },
    {
      id: 'dues', name: 'Membership Dues', short: 'Dues', type: 'income', color: '#2f5fe0', builtin: true,
      keywords: ['dues', 'due', 'membership', 'membership fee', 'member fee', 'members', 'subscription dues',
        'joining fee', 'join fee', 'dues payment', 'club dues', 'annual membership', 'renewal', 'renewals']
    },
    {
      id: 'donations', name: 'Donations & Grants', short: 'Donations', type: 'income', color: '#12946f', builtin: true,
      keywords: ['donation', 'donations', 'donate', 'donor', 'grant', 'grants', 'fundraising', 'fundraiser',
        'sponsor', 'sponsorship', 'charity', 'gift aid', 'gift', 'foundation', 'endowment', 'bequest',
        'crowdfund', 'gofundme', 'kickstarter', 'giving']
    },
    {
      id: 'tickets', name: 'Event Tickets', short: 'Tickets', type: 'income', color: '#0e93c4', builtin: true,
      keywords: ['ticket', 'tickets', 'admission', 'event fee', 'event fees', 'entry fee', 'entry',
        'registration', 'registration fee', 'eventbrite', 'cover charge', 'door sales', 'ticket sales',
        'workshop fee', 'concert', 'rsvp']
    },
    {
      id: 'other_income', name: 'Other Income', short: 'Other income', type: 'income', color: '#5b7cfa',
      builtin: true, fallback: true, keywords: []
    },
    {
      id: 'venue', name: 'Venue & Rent', short: 'Venue', type: 'expense', color: '#d64a8b', builtin: true,
      keywords: ['venue', 'rent', 'rental', 'room hire', 'space hire', 'hall', 'hall hire', 'studio hire',
        'meeting room', 'auditorium', 'coworking', 'co-working', 'facility', 'facilities', 'church hall',
        'community centre', 'community center']
    },
    {
      id: 'food', name: 'Food & Events', short: 'Food', type: 'expense', color: '#e8721c', builtin: true,
      keywords: ['food', 'catering', 'caterer', 'restaurant', 'cafe', 'coffee', 'starbucks', 'bakery',
        'pizza', 'burgers', 'burger', 'sushi', 'tacos', 'deli', 'lunch', 'dinner', 'breakfast', 'snacks',
        'refreshments', 'drinks', 'groceries', 'grocery', 'costco', 'whole foods', 'trader joes', 'safeway',
        'kroger', 'tesco', 'sainsburys', 'aldi', 'lidl', 'doordash', 'uber eats', 'grubhub', 'instacart',
        'deliveroo', 'just eat', 'pub', 'bar tab', 'water', 'fruit', 'cake', 'potluck']
    },
    {
      id: 'supplies', name: 'Supplies & Equipment', short: 'Supplies', type: 'expense', color: '#7b5cf0', builtin: true,
      keywords: ['supplies', 'supply', 'equipment', 'office', 'office supplies', 'stationery', 'amazon',
        'costco wholesale', 'costco whse',
        'target', 'walmart', 'home depot', 'ikea', 'staples', 'printing', 'print', 'prints', 'banner',
        'signage', 'poster', 'name tags', 'lanyard', 'trophy', 'awards', 'decoration', 'decorations',
        'hardware', 'lumber', 'storage', 'batteries', 'first aid', 'sports equipment', 'kit']
    },
    {
      id: 'software', name: 'Software & Subscriptions', short: 'Software', type: 'expense', color: '#0f9d9d', builtin: true,
      keywords: ['software', 'subscription', 'subscriptions', 'saas', 'app store', 'google workspace',
        'google one', 'microsoft 365', 'office 365', 'adobe', 'canva', 'zoom', 'slack', 'notion', 'figma',
        'dropbox', 'mailchimp', 'squarespace', 'wix', 'godaddy', 'domain', 'hosting', 'website',
        'quickbooks', 'xero', 'zapier', 'github', 'atlassian', 'openai', 'chatgpt', 'spotify', 'icloud',
        'license', 'licence']
    },
    {
      id: 'travel', name: 'Travel & Transport', short: 'Travel', type: 'expense', color: '#3b82c4', builtin: true,
      keywords: ['uber', 'lyft', 'taxi', 'cab', 'train', 'amtrak', 'rail', 'flight', 'flights', 'airline',
        'airlines', 'airbnb', 'hotel', 'parking', 'gas', 'fuel', 'petrol', 'toll', 'tolls', 'transit',
        'subway', 'metro', 'bus', 'car rental', 'hertz', 'avis', 'mileage', 'luggage', 'visa fee']
    },
    {
      id: 'fees', name: 'Bank & Platform Fees', short: 'Fees', type: 'expense', color: '#c2452f', builtin: true,
      keywords: ['fee', 'fees', 'service charge', 'service fee', 'bank fee', 'wire fee', 'transaction fee',
        'processing fee', 'platform fee', 'stripe', 'paypal', 'square', 'venmo', 'patreon', 'interest charge',
        'overdraft', 'atm', 'currency conversion', 'conversion fee', 'monthly account', 'account fee',
        'chargeback', 'card fee']
    },
    {
      id: 'other_expense', name: 'Other Expense', short: 'Other expense', type: 'expense', color: '#8595ad',
      builtin: true, fallback: true, keywords: []
    }
  ];

  var CATEGORY_COLORS = ['#2f5fe0', '#12946f', '#0e93c4', '#d64a8b', '#e8721c', '#7b5cf0', '#0f9d9d',
    '#3b82c4', '#c2452f', '#8c6bf0', '#9a7b20', '#4b6b8a'];

  /* -------------------------------------------------------
     3. Sample data — Riverside Run Club, November 2026.
        15 rows with a real beginning balance and a running
        balance that adds up to the last line.
     ------------------------------------------------------- */
  var SAMPLE_ROWS = [
    ['Date', 'Description', 'Category', 'Amount', 'Balance'],
    ['2026-11-01', 'Beginning balance', 'Carryover', '2500.00', '2500.00'],
    ['2026-11-02', 'Membership dues — Alex Chen', '', '60.00', '2560.00'],
    ['2026-11-02', 'Membership dues — Priya Patel', '', '60.00', '2620.00'],
    ['2026-11-04', 'Membership dues — Marcus Lee', '', '60.00', '2680.00'],
    ['2026-11-05', 'Community grant — Riverside Foundation', '', '750.00', '3430.00'],
    ['2026-11-07', 'Fall mixer tickets — Eventbrite', '', '480.00', '3910.00'],
    ['2026-11-08', 'Sunrise Cafe — planning coffee', '', '-38.40', '3871.60'],
    ['2026-11-10', 'Riverside Community Hall — room hire', '', '-250.00', '3621.60'],
    ['2026-11-12', 'Costco — event supplies', '', '-186.75', '3434.85'],
    ['2026-11-14', "Bella's Kitchen — event catering", '', '-620.00', '2814.85'],
    ['2026-11-17', 'Zoom Pro annual plan', '', '-149.90', '2664.95'],
    ['2026-11-19', 'Canva Teams subscription', '', '-120.00', '2544.95'],
    ['2026-11-21', 'Uber — speaker pickup', '', '-27.30', '2517.65'],
    ['2026-11-24', 'Printing — name tags and banner', '', '-84.20', '2433.45'],
    ['2026-11-28', 'Monthly account fee', '', '-12.00', '2421.45']
  ];

  /* -------------------------------------------------------
     4. Header aliases — English bank exports
        (Chase, Bank of America, Mercury, Wise, PayPal, generic)
     ------------------------------------------------------- */
  var HEADER_ALIASES = {
    date: ['date', 'postingdate', 'transactiondate', 'transdate', 'posteddate', 'bookdate', 'valuedate',
      'entrydate', 'createddate', 'completeddate', 'datetime', 'timestamp', 'dateposted', 'settlementdate',
      'transactiondatetime'],
    time: ['time', 'transactiontime', 'postedtime'],
    desc: ['description', 'payee', 'details', 'merchant', 'narrative', 'particulars',
      'transactiondescription', 'transactiondetails', 'detailsdescription', 'reference', 'transaction',
      'namememo', 'extendeddetails'],
    counterparty: ['counterparty', 'beneficiary', 'originator', 'sender', 'recipient', 'payer', 'vendor',
      'paidto', 'fromto', 'name', 'otherparty'],
    deposit: ['credit', 'credits', 'deposit', 'deposits', 'amountin', 'inflow', 'moneyin', 'paidin',
      'creditamount', 'depositamount', 'received', 'cashin'],
    withdrawal: ['debit', 'debits', 'withdrawal', 'withdrawals', 'amountout', 'outflow', 'moneyout',
      'paidout', 'debitamount', 'withdrawalamount', 'cashout'],
    amount: ['amount', 'transactionamount', 'netamount', 'value', 'totalamount', 'amountusd', 'amounteur',
      'amountgbp', 'signedamount', 'net'],
    type: ['type', 'transactiontype', 'debitcredit', 'drcr', 'direction', 'creditdebit',
      'creditdebitindicator'],
    balance: ['balance', 'runningbalance', 'availablebalance', 'balanceafter', 'endingbalance',
      'closingbalance', 'remainingbalance', 'balanceinaccount', 'ledgerbalance'],
    memo: ['memo', 'note', 'notes', 'remarks', 'remark', 'comment', 'comments', 'additionalinfo',
      'category', 'transactionmemo']
  };

  var SUMMARY_LABEL_RE = /^(total|totals|subtotal|sub total|grand total|balance|closing balance|ending balance|balance forward|statement|summary)$/i;

  /* -------------------------------------------------------
     5. Small utilities
     ------------------------------------------------------- */
  function str(v) {
    if (v === null || v === undefined) return '';
    return String(v).replace(/\u00a0/g, ' ').trim();
  }

  function round2(n) {
    if (typeof n !== 'number' || !isFinite(n)) return 0;
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function isEmptyRow(row) {
    if (!row || !row.length) return true;
    for (var i = 0; i < row.length; i++) if (str(row[i]) !== '') return false;
    return true;
  }

  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ---------------- money ---------------- */
  // '$1,234.56' · '($50.00)' · '-50.00' · '1.234,56' · '€ 1 234,56' · '50.00 DR'
  function parseAmount(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return isFinite(value) ? value : null;

    var s = String(value).trim();
    if (!s) return null;

    var negative = false;
    if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1).trim(); }

    var drcr = s.match(/(cr|dr)\s*$/i);
    if (drcr) {
      if (drcr[1].toLowerCase() === 'dr') negative = true;
      s = s.slice(0, drcr.index).trim();
    }

    s = s.replace(/[$€£¥₩]/g, ' ');
    s = s.replace(/\b(usd|eur|gbp|krw|cad|aud|jpy|chf)\b/gi, ' ');
    s = s.replace(/\s+/g, '');
    if (!s) return null;

    if (/^[-\u2212\u2013]/.test(s)) { negative = true; s = s.replace(/^[-\u2212\u2013]+/, ''); }
    if (/-$/.test(s)) { negative = true; s = s.replace(/-+$/, ''); }
    if (/^\+/.test(s)) s = s.slice(1);
    if (!s) return null;

    var hasDot = s.indexOf('.') !== -1;
    var hasComma = s.indexOf(',') !== -1;

    if (hasDot && hasComma) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (hasComma) {
      if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
      else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (hasDot && /^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, '');
    }

    if (!/^\d*\.?\d+$/.test(s)) return null;
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    return negative ? -n : n;
  }

  /* ---------------- dates ---------------- */
  function makeDate(y, m, d, hh, mm, ss) {
    if (!(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return null;
    var dt = new Date(y, m - 1, d, hh || 0, mm || 0, ss || 0);
    if (isNaN(dt.getTime()) || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function toHour(h, ampm) {
    var n = +h;
    if (!ampm) return n;
    var p = ampm.toLowerCase();
    if (p === 'pm' && n < 12) n += 12;
    if (p === 'am' && n === 12) n = 0;
    return n;
  }

  function parseDateValue(value) {
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value;

    if (typeof value === 'number') {
      if (value >= 19900000 && value <= 22000000) return parseDateValue(String(value));
      if (value >= 1 && value <= 90000) {
        var ms = Math.round((value - 25569) * 86400000);
        var utc = new Date(ms);
        if (isNaN(utc.getTime())) return null;
        return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate(),
          utc.getUTCHours(), utc.getUTCMinutes(), utc.getUTCSeconds());
      }
      return null;
    }

    var s = str(value);
    if (!s) return null;
    var m;

    // 2026-11-03 · 2026-11-03T14:22:31Z · 2026/11/03 · 2026.11.03
    m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) return makeDate(+m[1], +m[2], +m[3], m[4] && +m[4], m[5] && +m[5], m[6] && +m[6]);

    // 11/03/2026 · 11/3/26 · 03/11/2026 (day-first when unambiguous)
    m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i);
    if (m) {
      var a = +m[1], b = +m[2], y = +m[3];
      if (y < 100) y += y > 50 ? 1900 : 2000;
      var mon, day;
      if (a > 12 && b <= 12) { day = a; mon = b; }
      else { mon = a; day = b; }
      return makeDate(y, mon, day, m[4] && toHour(m[4], m[7]), m[5] && +m[5], m[6] && +m[6]);
    }

    // 03 Nov 2026 · 3-Nov-26
    m = s.match(/^(\d{1,2})[\s\-.]+([A-Za-z]{3,9})[\s\-.]+(\d{2,4})/);
    if (m) {
      var mon2 = MONTHS[m[2].slice(0, 3).toLowerCase()];
      var y2 = +m[3]; if (y2 < 100) y2 += y2 > 50 ? 1900 : 2000;
      if (mon2) return makeDate(y2, mon2, +m[1], 0, 0, 0);
    }

    // Nov 3, 2026 · November 3 2026
    m = s.match(/^([A-Za-z]{3,9})\.?[\s\-.]+(\d{1,2})(?:st|nd|rd|th)?,?[\s\-.]+(\d{2,4})/);
    if (m) {
      var mon3 = MONTHS[m[1].slice(0, 3).toLowerCase()];
      var y3 = +m[3]; if (y3 < 100) y3 += y3 > 50 ? 1900 : 2000;
      if (mon3) return makeDate(y3, mon3, +m[2], 0, 0, 0);
    }

    if (/^\d{8}$/.test(s)) return makeDate(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8), 0, 0, 0);
    return null;
  }

  function parseTimeValue(value) {
    var s = str(value);
    var m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (!m) return null;
    return { h: toHour(m[1], m[4]), m: +m[2], s: m[3] ? +m[3] : 0 };
  }

  function hasTimePart(d) {
    return !!(d && (d.getHours() || d.getMinutes() || d.getSeconds()));
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function formatDateLong(d) {
    if (!d) return '';
    return MONTH_NAMES[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

  function formatDateShort(d) {
    if (!d) return '—';
    return MONTH_NAMES[d.getMonth()] + ' ' + d.getDate();
  }

  function formatDateTime(d) {
    if (!d) return '';
    var base = formatDateLong(d);
    if (hasTimePart(d)) base += ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    return base;
  }

  function isoDate(d) {
    if (!d) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }

  /* ---------------- text / CSV ---------------- */
  function detectDelimiter(text) {
    var lines = String(text).split(/\r?\n/).filter(function (l) { return l.trim() !== ''; }).slice(0, 6);
    var tabs = 0, commas = 0, semis = 0;
    lines.forEach(function (l) {
      tabs += (l.match(/\t/g) || []).length;
      commas += (l.match(/,/g) || []).length;
      semis += (l.match(/;/g) || []).length;
    });
    if (tabs > 0 && tabs >= commas && tabs >= semis) return '\t';
    if (semis > commas) return ';';
    return ',';
  }

  function parseDelimitedText(text, delimiter) {
    var delim = delimiter || detectDelimiter(text);
    var src = String(text).replace(/^\uFEFF/, '');
    var rows = [], row = [], field = '', inQuotes = false;

    for (var i = 0; i < src.length; i++) {
      var ch = src.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (src.charAt(i + 1) === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += ch;
        continue;
      }
      if (ch === '"' && field === '') inQuotes = true;
      else if (ch === delim) { row.push(field); field = ''; }
      else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (ch === '\r') { /* skip */ }
      else field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }

    return rows.filter(function (r) {
      return r.some(function (c) { return str(c) !== ''; });
    });
  }

  /* -------------------------------------------------------
     6. Header detection
     ------------------------------------------------------- */
  function normHeader(value) {
    return String(value === null || value === undefined ? '' : value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
  }

  function aliasScore(normalized, field) {
    var aliases = HEADER_ALIASES[field];
    if (!normalized) return 0;
    for (var i = 0; i < aliases.length; i++) if (normalized === aliases[i]) return 3;
    for (var j = 0; j < aliases.length; j++) if (normalized.indexOf(aliases[j]) === 0) return 2;
    for (var k = 0; k < aliases.length; k++) if (normalized.indexOf(aliases[k]) !== -1) return 1;
    return 0;
  }

  function mapHeaderRow(row) {
    var best = {};
    (row || []).forEach(function (cell, index) {
      var n = normHeader(cell);
      if (!n) return;
      var winner = { field: null, score: 0 };
      Object.keys(HEADER_ALIASES).forEach(function (field) {
        var s = aliasScore(n, field);
        if (s > winner.score) winner = { field: field, score: s };
      });
      if (!winner.field || winner.score < 2) return;
      var prev = best[winner.field];
      if (!prev || winner.score > prev.score) best[winner.field] = { index: index, score: winner.score };
    });

    var ordered = Object.keys(best).sort(function (a, b) { return best[b].score - best[a].score; });
    var used = {};
    var clean = {};
    ordered.forEach(function (f) {
      var idx = best[f].index;
      if (used[idx]) return;
      used[idx] = true;
      clean[f] = idx;
    });
    return clean;
  }

  function findHeaderRow(rows) {
    var limit = Math.min(rows.length, 25);
    var bestRow = -1, bestMap = null, bestScore = 0;

    for (var i = 0; i < limit; i++) {
      var map = mapHeaderRow(rows[i]);
      var hasDate = map.date !== undefined;
      var hasMoney = map.deposit !== undefined || map.withdrawal !== undefined || map.amount !== undefined;
      if (!hasDate || !hasMoney) continue;
      var score = Object.keys(map).length + 2;
      if (score > bestScore) { bestScore = score; bestRow = i; bestMap = map; }
    }
    return bestRow === -1 ? null : { index: bestRow, map: bestMap };
  }

  function columnLabels(row) {
    var width = Math.max((row || []).length, 1);
    var out = [];
    for (var i = 0; i < width; i++) {
      var letter = String.fromCharCode(65 + (i % 26));
      if (i >= 26) letter = 'A' + letter;
      var label = str((row || [])[i]);
      out.push({ index: i, letter: letter, label: label || '(empty)', text: letter + ' · ' + (label || '(empty)') });
    }
    return out;
  }

  function guessMap(rows, headerIndex) {
    var sample = rows.slice(headerIndex + 1, headerIndex + 21);
    var width = 0;
    sample.forEach(function (r) { width = Math.max(width, r.length); });
    var map = {};
    var numeric = [];
    for (var c = 0; c < width; c++) {
      var dateHits = 0, numHits = 0, textHits = 0;
      sample.forEach(function (r) {
        var v = r[c];
        if (parseDateValue(v)) dateHits++;
        else if (parseAmount(v) !== null) numHits++;
        else if (str(v)) textHits++;
      });
      if (map.date === undefined && dateHits >= Math.max(1, sample.length * 0.5)) map.date = c;
      else if (numHits >= Math.max(1, sample.length * 0.5)) numeric.push(c);
      else if (map.desc === undefined && textHits > 0) map.desc = c;
    }
    if (numeric.length === 1) map.amount = numeric[0];
    else if (numeric.length >= 2) {
      map.deposit = numeric[0];
      map.withdrawal = numeric[1];
      map.balance = numeric[numeric.length - 1];
    }
    if (map.desc === undefined) {
      for (var k = 0; k < width; k++) if (k !== map.date && numeric.indexOf(k) === -1) { map.desc = k; break; }
    }
    return map;
  }

  function detectColumns(rows) {
    var found = findHeaderRow(rows);
    if (found) return { headerIndex: found.index, map: found.map, detected: true, columns: columnLabels(rows[found.index]) };
    return { headerIndex: 0, map: guessMap(rows, -1), detected: false, columns: columnLabels(rows[0]) };
  }

  /* -------------------------------------------------------
     7. Rows → transactions
     ------------------------------------------------------- */
  function defaultCategoryFor(direction) {
    return direction === 'out' ? 'other_expense' : 'other_income';
  }

  function rowsToTransactions(rows, categories, options) {
    var opts = options || {};
    var cats = categories || DEFAULT_CATEGORIES;
    var result = { ok: false, transactions: [], warnings: [], error: '', headerIndex: -1, needsMapping: false };

    if (!rows || !rows.length) {
      result.error = 'No readable rows. Check that the file is a CSV or Excel export of your bank statement.';
      return result;
    }

    var head;
    if (opts.map && typeof opts.headerIndex === 'number') {
      head = { index: opts.headerIndex, map: opts.map };
    } else {
      head = findHeaderRow(rows);
      if (!head) {
        result.error = 'Couldn\'t find a transaction table. The file needs a header row with something like Date, Description and Amount (or Debit / Credit).';
        result.needsMapping = true;
        result.headerIndex = detectColumns(rows).headerIndex;
        return result;
      }
    }

    var map = head.map || {};
    var hasMoney = map.deposit !== undefined || map.withdrawal !== undefined || map.amount !== undefined;
    if (map.date === undefined || !hasMoney) {
      result.error = 'Pick the date column and at least one amount column (Debit, Credit or Amount) before building the report.';
      result.needsMapping = true;
      result.headerIndex = head.index;
      return result;
    }

    var txs = [];
    var skipped = 0;
    var carriedDate = null;
    var carriedTime = null;

    for (var i = head.index + 1; i < rows.length; i++) {
      var row = rows[i];
      if (isEmptyRow(row)) continue;

      var dateRaw = cellAt(row, map.date);
      var date = parseDateValue(dateRaw);

      if (!date) {
        var label = str(dateRaw) || str(row[0]);
        if (!isOpeningText(label) && SUMMARY_LABEL_RE.test(label)) { skipped++; continue; }
      }

      var timeRaw = map.time !== undefined ? cellAt(row, map.time) : '';
      var time = parseTimeValue(timeRaw);

      if (!date && carriedDate) date = carriedDate;
      else if (date) carriedDate = date;
      if (date && time) {
        date = new Date(date.getFullYear(), date.getMonth(), date.getDate(), time.h, time.m, time.s);
      } else if (date && carriedTime) {
        date = new Date(date.getFullYear(), date.getMonth(), date.getDate(), carriedTime.h, carriedTime.m, carriedTime.s);
      }
      if (time) carriedTime = time;

      var desc = str(cellAt(row, map.desc));
      if (/^(total|totals|subtotal|grand total)$/i.test(desc)) { skipped++; continue; }
      var counterparty = map.counterparty !== undefined && map.counterparty !== map.desc ? str(cellAt(row, map.counterparty)) : '';
      var memo = map.memo !== undefined && map.memo !== map.desc ? str(cellAt(row, map.memo)) : '';

      var deposit = map.deposit !== undefined ? parseAmount(cellAt(row, map.deposit)) : null;
      var withdrawal = map.withdrawal !== undefined ? parseAmount(cellAt(row, map.withdrawal)) : null;
      var amount = null;
      var direction = null;

      if (deposit !== null && deposit !== 0) { direction = 'in'; amount = Math.abs(deposit); }
      else if (withdrawal !== null && withdrawal !== 0) { direction = 'out'; amount = Math.abs(withdrawal); }
      else if (map.amount !== undefined) {
        var raw = parseAmount(cellAt(row, map.amount));
        if (raw === null) raw = 0;
        var typeText = map.type !== undefined ? str(cellAt(row, map.type)) : '';
        if (/credit|deposit|received|refund|inflow|\bcr\b|^in\b/i.test(typeText)) direction = 'in';
        else if (/debit|withdraw|payment|purchase|charge|\bdr\b|outflow|^out\b/i.test(typeText)) direction = 'out';
        else if (raw < 0) direction = 'out';
        else if (raw > 0) direction = 'in';
        else direction = 'out';
        amount = Math.abs(raw);
      }

      if (amount === null || amount === 0) {
        if (!desc && !counterparty) continue;
        skipped++;
        continue;
      }

      var balance = map.balance !== undefined ? parseAmount(cellAt(row, map.balance)) : null;

      txs.push({
        id: 't' + i,
        rawIndex: i,
        date: date,
        hasTime: hasTimePart(date),
        desc: desc || counterparty || '(no description)',
        counterparty: counterparty === desc ? '' : counterparty,
        memo: memo,
        direction: direction,
        amount: round2(amount),
        balance: typeof balance === 'number' ? round2(balance) : null,
        category: defaultCategoryFor(direction),
        manual: false
      });
    }

    if (!txs.length) {
      result.error = 'No transactions could be read. Check the column names and the amount format.';
      result.needsMapping = true;
      result.headerIndex = head.index;
      return result;
    }

    if (skipped > 0) result.warnings.push(skipped + ' row' + (skipped === 1 ? '' : 's') + ' without a readable amount were skipped.');
    var noDate = txs.filter(function (t) { return !t.date; }).length;
    if (noDate > 0) result.warnings.push(noDate + ' transaction' + (noDate === 1 ? '' : 's') + ' had no date and are listed at the bottom.');

    var sorted = sortByDate(txs);
    sorted = applyRules(sorted, cats);

    result.ok = true;
    result.transactions = sorted;
    result.headerIndex = head.index;
    return result;
  }

  function cellAt(row, index) {
    if (index === undefined || index === null) return '';
    return row[index];
  }

  function sortByDate(txs) {
    return txs.slice().sort(function (a, b) {
      if (a.date && b.date) return (a.date - b.date) || (a.rawIndex - b.rawIndex);
      if (a.date && !b.date) return -1;
      if (!a.date && b.date) return 1;
      return a.rawIndex - b.rawIndex;
    });
  }

  /* -------------------------------------------------------
     8. Auto-categorization
     ------------------------------------------------------- */
  function normText(s) {
    var t = String(s === null || s === undefined ? '' : s)
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/['’]s\b/g, 's')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    return t ? ' ' + t + ' ' : '';
  }

  var OPENING_PHRASES = ['beginning balance', 'opening balance', 'starting balance', 'initial balance',
    'balance forward', 'balance brought forward', 'brought forward', 'carryover', 'carry over',
    'carry forward', 'carry-forward', 'prior balance', 'previous balance', 'opening cash'];

  function isOpeningText(value) {
    var t = normText(value);
    if (!t) return false;
    for (var i = 0; i < OPENING_PHRASES.length; i++) {
      if (t.indexOf(normText(OPENING_PHRASES[i])) !== -1) return true;
    }
    return false;
  }

  function categorize(tx, categories) {
    var cats = categories || DEFAULT_CATEGORIES;
    var text = normText([tx.desc, tx.counterparty, tx.memo].filter(Boolean).join(' '));
    var fallback = defaultCategoryFor(tx.direction);
    if (!text) return fallback;

    var bestId = fallback, bestLen = 0;
    cats.forEach(function (cat) {
      (cat.keywords || []).forEach(function (kw) {
        var k = normText(kw);
        if (k.length <= 2 || k.length <= bestLen) return;
        if (text.indexOf(k) !== -1) { bestId = cat.id; bestLen = k.length; }
      });
    });
    return bestId;
  }

  function applyRules(txs, categories, options) {
    var keepManual = options && options.keepManual;
    return txs.map(function (tx) {
      if (keepManual && tx.manual) return tx;
      var copy = {};
      Object.keys(tx).forEach(function (k) { copy[k] = tx[k]; });
      copy.category = categorize(tx, categories);
      copy.manual = false;
      return copy;
    });
  }

  /* -------------------------------------------------------
     9. Totals — carryover is NOT income.
        A category's amount is signed by its own type:
        money in adds to an income category, money out adds to
        an expense category, and a refund against an expense
        category subtracts from it. Totals are built from the
        categories so the matrix and the summary always agree.
     ------------------------------------------------------- */
  function computeTotals(txs, categories) {
    var cats = categories || DEFAULT_CATEGORIES;
    var byCat = {};
    cats.forEach(function (c) { byCat[c.id] = { id: c.id, name: c.name, type: c.type, color: c.color, count: 0, amount: 0 }; });

    var opening = 0, openingCount = 0, inCount = 0, outCount = 0, count = 0;

    txs.forEach(function (t) {
      var cat = byCat[t.category];
      if (!cat) { cat = byCat[defaultCategoryFor(t.direction)]; }
      if (t.direction === 'in') inCount++; else outCount++;

      if (cat.type === 'beginning' || t.category === 'opening') {
        opening = round2(opening + (t.direction === 'out' ? -t.amount : t.amount));
        openingCount++;
        count++;
        return;
      }
      count++;
      var signed = t.direction === 'in' ? t.amount : -t.amount;
      if (cat.type === 'expense') signed = -signed;
      cat.amount = round2(cat.amount + signed);
      cat.count++;
    });

    var income = 0, expense = 0;
    cats.forEach(function (c) {
      var b = byCat[c.id];
      if (c.type === 'income') income = round2(income + b.amount);
      else if (c.type === 'expense') expense = round2(expense + b.amount);
    });

    return {
      byCat: byCat,
      opening: opening,
      openingCount: openingCount,
      income: income,
      expense: expense,
      net: round2(income - expense),
      count: count,
      inCount: inCount,
      outCount: outCount
    };
  }

  function summarize(txs, options) {
    var opts = options || {};
    var totals = computeTotals(txs, opts.categories);

    var balance = null;
    for (var i = txs.length - 1; i >= 0; i--) {
      if (typeof txs[i].balance === 'number' && isFinite(txs[i].balance)) { balance = txs[i].balance; break; }
    }

    var override = opts.opening;
    var opening, openingSource;
    if (typeof override === 'number' && isFinite(override)) {
      opening = round2(override); openingSource = 'manual';
    } else if (totals.openingCount) {
      opening = totals.opening; openingSource = 'rows';
    } else if (balance !== null && txs.length) {
      var first = txs[0];
      var firstBal = balanceOfFirst(txs);
      opening = round2(firstBal - (first.direction === 'out' ? -first.amount : first.amount));
      openingSource = 'balance';
      if (opening < 0) { opening = 0; openingSource = 'none'; }
    } else {
      opening = 0; openingSource = 'none';
    }

    var hasBalance = balance !== null;
    var closing = round2(opening + totals.net);

    return {
      opening: opening,
      openingSource: openingSource,
      openingRows: totals.opening,
      openingRowCount: totals.openingCount,
      income: totals.income,
      expense: totals.expense,
      net: totals.net,
      count: totals.count,
      inCount: totals.inCount,
      outCount: totals.outCount,
      balance: balance,
      hasBalance: hasBalance,
      closing: closing,
      fileBalance: balance,
      mismatch: hasBalance ? Math.abs(closing - round2(balance)) > 0.005 : false
    };
  }

  function balanceOfFirst(txs) {
    for (var i = 0; i < txs.length; i++) {
      if (typeof txs[i].balance === 'number' && isFinite(txs[i].balance)) return txs[i].balance;
    }
    return 0;
  }

  function categoryBreakdown(txs, categories) {
    var totals = computeTotals(txs, categories);
    var cats = categories || DEFAULT_CATEGORIES;
    var list = cats.map(function (c) {
      var b = totals.byCat[c.id];
      return { id: c.id, name: c.name, short: c.short || c.name, type: c.type, color: c.color, count: b.count, amount: b.amount };
    }).filter(function (b) { return b.count > 0 && b.type !== 'beginning'; });

    var incomeList = list.filter(function (b) { return b.type === 'income' && b.amount > 0; })
      .sort(function (a, b) { return b.amount - a.amount || a.name.localeCompare(b.name); });
    var expenseList = list.filter(function (b) { return b.type === 'expense' && b.amount > 0; })
      .sort(function (a, b) { return b.amount - a.amount || a.name.localeCompare(b.name); });

    applyShares(expenseList, totals.expense);
    applyShares(incomeList, totals.income);

    return { list: list, incomeList: incomeList, expenseList: expenseList, totals: totals };
  }

  function applyShares(list, total) {
    list.forEach(function (b) { b.share = 0; });
    if (!(total > 0) || !list.length) return;
    var raw = list.map(function (b) { return (b.amount / total) * 100; });
    var floors = raw.map(function (v) { return Math.floor(v); });
    var left = 100 - floors.reduce(function (a, v) { return a + v; }, 0);
    var order = raw.map(function (v, i) { return { i: i, frac: v - floors[i] }; })
      .sort(function (a, b) { return b.frac - a.frac; });
    for (var k = 0; k < order.length && left > 0; k++) { floors[order[k].i] += 1; left--; }
    list.forEach(function (b, i) { b.share = floors[i]; });
  }

  /* -------------------------------------------------------
     10. Report matrix — the 회계보고 style cross-tab.
         Rows: Beginning balance, income categories,
         Total income, expense categories, Total expenses,
         Net change, Ending balance.
         Columns: Week 1..5 or Jan..Dec, then Total.
     ------------------------------------------------------- */
  function weekOfMonth(d) { return Math.floor((d.getDate() - 1) / 7) + 1; }

  function bucketKey(d, mode) {
    if (mode === 'month') return 'm' + d.getFullYear() + '-' + d.getMonth();
    return 'w' + d.getFullYear() + '-' + d.getMonth() + '-' + weekOfMonth(d);
  }

  function buildPeriods(txs, mode) {
    var m = mode === 'month' ? 'month' : 'week';
    var dated = txs.filter(function (t) { return t.date && t.category !== undefined; });
    var cols = [];

    dated.forEach(function (t) {
      var key = bucketKey(t.date, m);
      for (var i = 0; i < cols.length; i++) if (cols[i].key === key) return;
      var col;
      if (m === 'month') {
        var y = t.date.getFullYear(), mo = t.date.getMonth();
        col = {
          key: key, mode: m, label: MONTH_NAMES[mo], sub: String(y),
          start: new Date(y, mo, 1), end: new Date(y, mo, daysInMonth(y, mo)),
          sortKey: y * 100 + mo
        };
      } else {
        var yy = t.date.getFullYear(), mm = t.date.getMonth(), w = weekOfMonth(t.date);
        var startDay = (w - 1) * 7 + 1;
        var endDay = Math.min(w * 7, daysInMonth(yy, mm));
        col = {
          key: key, mode: m, label: 'Week ' + w,
          sub: MONTH_NAMES[mm] + ' ' + startDay + '–' + endDay,
          start: new Date(yy, mm, startDay), end: new Date(yy, mm, endDay),
          sortKey: yy * 10000 + mm * 100 + w
        };
      }
      cols.push(col);
    });

    cols.sort(function (a, b) { return a.sortKey - b.sortKey; });
    return { mode: m, columns: cols };
  }

  function suggestPeriodMode(txs) {
    var months = {};
    var n = 0;
    txs.forEach(function (t) {
      if (!t.date) return;
      n++;
      months[t.date.getFullYear() + '-' + t.date.getMonth()] = true;
    });
    if (!n) return 'week';
    return Object.keys(months).length > 1 ? 'month' : 'week';
  }

  function buildMatrix(txs, categories, summary, mode) {
    var periods = buildPeriods(txs, mode);
    var cols = periods.columns.slice();

    var hasUndated = txs.some(function (t) { return !t.date && t.category !== 'opening'; });
    if (hasUndated) cols.push({ key: 'undated', mode: periods.mode, label: 'No date', sub: 'check these', start: null, end: null });

    var index = {};
    cols.forEach(function (c, i) { index[c.key] = i; });

    function blank() { return cols.map(function () { return 0; }); }

    var incomeRows = [], expenseRows = [];

    (categories || DEFAULT_CATEGORIES).forEach(function (cat) {
      if (cat.type === 'beginning') return;
      var cells = blank();
      var count = 0;
      var total = 0;
      txs.forEach(function (t) {
        if (t.category !== cat.id) return;
        var i = t.date ? index[bucketKey(t.date, periods.mode)] : index['undated'];
        if (i === undefined) return;
        var v = t.direction === 'in' ? t.amount : -t.amount;
        if (cat.type === 'expense') v = -v;
        cells[i] = round2(cells[i] + v);
        total = round2(total + v);
        count++;
      });
      if (!count) return;
      var row = { id: cat.id, name: cat.name, type: cat.type, color: cat.color, cells: cells, count: count, total: total };
      if (cat.type === 'income') incomeRows.push(row);
      else expenseRows.push(row);
    });

    var nCols = cols.length;
    var incomeTotals = new Array(nCols).fill(0);
    var expenseTotals = new Array(nCols).fill(0);
    incomeRows.forEach(function (r) { r.cells.forEach(function (v, i) { incomeTotals[i] = round2(incomeTotals[i] + v); }); });
    expenseRows.forEach(function (r) { r.cells.forEach(function (v, i) { expenseTotals[i] = round2(expenseTotals[i] + v); }); });

    var incomeTotal = round2(incomeRows.reduce(function (a, r) { return a + r.total; }, 0));
    var expenseTotal = round2(expenseRows.reduce(function (a, r) { return a + r.total; }, 0));

    var net = cols.map(function (c, i) { return round2(incomeTotals[i] - expenseTotals[i]); });
    var netTotal = round2(incomeTotal - expenseTotal);

    var opening = round2(summary ? summary.opening : 0);
    var closing = [];
    var running = opening;
    net.forEach(function (v) { running = round2(running + v); closing.push(running); });
    var closingTotal = round2(opening + netTotal);

    return {
      mode: periods.mode,
      columns: cols,
      incomeRows: incomeRows,
      expenseRows: expenseRows,
      incomeTotals: incomeTotals,
      expenseTotals: expenseTotals,
      incomeTotal: incomeTotal,
      expenseTotal: expenseTotal,
      net: net,
      netTotal: netTotal,
      opening: opening,
      openingCells: cols.map(function () { return null; }),
      closing: closing,
      closingTotal: closingTotal,
      count: txs.filter(function (t) { return t.category !== 'opening'; }).length
    };
  }

  /* -------------------------------------------------------
     11. Receipt text parsing (Tesseract output → entry)
     ------------------------------------------------------- */
  var RECEIPT_TOTAL_KEY = /\b(grand\s*total|total\s*due|amount\s*due|balance\s*due|total\s*paid|total\s*amount|total)\b/i;
  var RECEIPT_BETTER_TOTAL = /\b(grand\s*total|total\s*due|amount\s*due|balance\s*due|total\s*paid|total\s*amount)\b/i;
  var RECEIPT_NOT_TOTAL = /(sub\s*total|subtotal|tax|vat|gst|hst|tip|gratuity|change|cash|card|visa|mastercard|amex|debit|credit|tendered|savings|discount|coupon|item\s*count|qty|balance\s*forward|previous\s*balance|points|reward)/i;
  var RECEIPT_NOISE_LINE = /^(receipt|receipts|invoice|tax invoice|thank you|thanks|welcome|customer copy|merchant copy|duplicate|order|order\s*#|tel|phone|fax|www\.|https?:|date|time|cashier|store\s*#|store|table|server|guest|covers|customer|card\s*#|auth|ref\s*#|transaction|terminal|mid|tid|batch)\b/i;
  var RECEIPT_REFUND = /\b(refund|return|reversal|credit memo|void)\b/i;

  function moneyTokens(line, allowInt) {
    var out = [];
    var re = /(?:[$€£]\s*)?\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{2})?/g;
    var m;
    while ((m = re.exec(line)) !== null) {
      var raw = m[0];
      if (raw.indexOf('.') === -1 && raw.indexOf(',') === -1 && !/[$€£]/.test(raw) && !allowInt) continue;
      var v = parseAmount(raw);
      if (v === null || v <= 0 || v > 1e7) continue;
      if (!allowInt && /^\d{4}$/.test(raw.replace(/[^\d]/g, '')) && v >= 1900 && v <= 2100) continue;
      out.push(v);
    }
    return out;
  }

  function stripOcrNoise(s) {
    return String(s || '')
      .replace(/[|_~`]+/g, ' ')
      .replace(/[*#]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  var SMALL_WORDS = ['the', 'and', 'of', 'at', 'on', 'for', 'in', 'to', 'a', 'an'];

  function titleCaseIfShouty(s) {
    if (!/[A-Z]/.test(s) || /[a-z]/.test(s)) return s;
    return s.split(/\s+/).map(function (w, i) {
      var lower = w.toLowerCase();
      if (SMALL_WORDS.indexOf(lower) !== -1) return i === 0 ? w.charAt(0) + lower.slice(1) : lower;
      if (w.length <= 3) return w;
      return w.charAt(0) + w.slice(1).toLowerCase();
    }).join(' ');
  }

  function extractReceiptDate(lines, today) {
    var patterns = [
      function (l) {
        var m = l.match(/(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
        if (!m) return null;
        return { date: makeDate(+m[1], +m[2], +m[3], 0, 0, 0), raw: m[0] };
      },
      function (l) {
        var m = l.match(/\b(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\b/);
        if (!m) return null;
        var a = +m[1], b = +m[2], y = +m[3];
        if (y < 100) y += y > 50 ? 1900 : 2000;
        if (y < 1990 || y > 2100) return null;
        var mon = a, day = b;
        if (a > 12 && b <= 12) { day = a; mon = b; }
        return { date: makeDate(y, mon, day, 0, 0, 0), raw: m[0] };
      },
      function (l) {
        var m = l.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
        if (!m) return null;
        var mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
        if (!mo) return null;
        return { date: makeDate(+m[3], mo, +m[2], 0, 0, 0), raw: m[0] };
      },
      function (l) {
        var m = l.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/);
        if (!m) return null;
        var mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
        if (!mo) return null;
        return { date: makeDate(+m[3], mo, +m[1], 0, 0, 0), raw: m[0] };
      }
    ];

    var first = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      for (var p = 0; p < patterns.length; p++) {
        var hit = patterns[p](line);
        if (hit && hit.date) {
          var found = { date: hit.date, raw: hit.raw, index: i, dated: /\bdate\b/i.test(line) };
          if (found.dated) return found;
          if (!first) first = found;
        }
      }
    }
    if (first) return first;
    return { date: today ? new Date(today.getFullYear(), today.getMonth(), today.getDate()) : new Date(), raw: '', index: -1, dated: false, fallback: true };
  }

  function extractReceiptAmount(lines) {
    var best = null;
    lines.forEach(function (line, i) {
      var cleaned = stripOcrNoise(line);
      if (!RECEIPT_TOTAL_KEY.test(cleaned)) return;
      var better = RECEIPT_BETTER_TOTAL.test(cleaned);
      if (RECEIPT_NOT_TOTAL.test(cleaned) && !better) return;
      var tokens = moneyTokens(cleaned, false);
      if (!tokens.length) tokens = moneyTokens(cleaned, true);
      if (!tokens.length) return;
      var amount = tokens[tokens.length - 1];
      var priority = /\bgrand\s*total\b/i.test(cleaned) ? 3 : better ? 2 : 1;
      if (!best || priority > best.priority || (priority === best.priority && i > best.index)) {
        best = { amount: amount, priority: priority, index: i, raw: cleaned };
      }
    });
    if (best) return best;

    // No total line at all: take the largest money value that isn't tax/tip/change.
    var candidates = [];
    lines.forEach(function (line, i) {
      var cleaned = stripOcrNoise(line);
      if (RECEIPT_NOT_TOTAL.test(cleaned)) return;
      moneyTokens(cleaned, false).forEach(function (v) {
        if (v >= 1990 && v <= 2100) return;
        candidates.push({ amount: v, index: i });
      });
    });
    if (!candidates.length) return null;
    candidates.sort(function (a, b) { return b.amount - a.amount || b.index - a.index; });
    return { amount: candidates[0].amount, priority: 0, index: candidates[0].index, raw: '', guessed: true };
  }

  function extractReceiptMerchant(lines) {
    for (var i = 0; i < Math.min(lines.length, 8); i++) {
      var line = stripOcrNoise(lines[i]);
      if (!line) continue;
      if (line.length < 3) continue;
      if (!/[A-Za-z]{2,}/.test(line)) continue;
      if (/@|https?:|www\./i.test(line)) continue;
      if (RECEIPT_NOISE_LINE.test(line)) continue;
      if (parseDateValue(line)) continue;
      if (/^\d+([.,]\d+)*$/.test(line)) continue;
      if (RECEIPT_TOTAL_KEY.test(line)) continue;
      var clean = line
        .replace(/^[^A-Za-z0-9]+/, '')
        .replace(/\s*[-–—]\s*$/, '')
        .replace(/\s*#?\d{2,}\s*$/, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!clean || clean.length < 3) continue;
      return titleCaseIfShouty(clean);
    }
    return '';
  }

  function parseReceiptText(rawText, options) {
    var opts = options || {};
    var today = opts.today || new Date();
    var text = String(rawText === null || rawText === undefined ? '' : rawText)
      .replace(/\r\n?/g, '\n')
      .replace(/[“”]/g, '"');

    var lines = text.split('\n').map(function (l) { return stripOcrNoise(l); }).filter(function (l) { return l !== ''; });

    var dateInfo = extractReceiptDate(lines, today);
    var amountInfo = extractReceiptAmount(lines);
    var merchant = extractReceiptMerchant(lines);
    var warnings = [];

    if (dateInfo.fallback) warnings.push('No date was found on the receipt — today\'s date was filled in.');
    if (!amountInfo) warnings.push('No total was found — please type the amount in.');
    else if (amountInfo.guessed) warnings.push('No "Total" line was found; the largest amount on the receipt was used.');

    var direction = RECEIPT_REFUND.test(merchant + ' ' + text) ? 'in' : 'out';

    var category = 'other_expense';
    if (merchant) {
      category = categorize({ desc: merchant, counterparty: '', memo: '', direction: direction }, opts.categories);
      if (category === defaultCategoryFor(direction) && text.length > 0) {
        // Merchant alone didn't match: give the rest of the slip a chance.
        category = categorize({ desc: merchant, counterparty: '', memo: text.replace(/\s+/g, ' ').slice(0, 400), direction: direction }, opts.categories);
      }
    }
    if (direction === 'in' && category === 'other_expense') category = 'other_income';

    var confidence = typeof opts.confidence === 'number' ? Math.round(opts.confidence) : null;
    if (confidence !== null && confidence < 65) warnings.push('The scan was fuzzy (' + confidence + '% confidence) — check every field before adding.');

    return {
      date: dateInfo.date,
      dateFound: !dateInfo.fallback,
      dateRaw: dateInfo.raw,
      merchant: merchant,
      amount: amountInfo ? mround(amountInfo.amount) : null,
      amountRaw: amountInfo ? amountInfo.raw : '',
      amountGuessed: !!(amountInfo && amountInfo.guessed),
      direction: direction,
      category: category,
      confidence: confidence,
      warnings: warnings,
      lines: lines,
      text: text
    };
  }

  function mround(n) { return Math.round(n * 100) / 100; }

  /* -------------------------------------------------------
     12. Report data (Excel sheets + print)
     ------------------------------------------------------- */
  var TYPE_LABEL = { income: 'Income', expense: 'Expense', beginning: 'Carryover' };

  function buildSummaryAOA(input) {
    var s = input.summary;
    var mx = input.matrix;
    var cur = input.currency || currencyByCode('USD');
    var amountHeader = 'Amount (' + cur.code + ')';
    var rows = [];

    rows.push(['ClubLedger — Financial Report']);
    rows.push([]);
    rows.push(['Organization', input.org || '']);
    rows.push(['Period', input.period || '']);
    rows.push(['Currency', cur.label]);
    rows.push(['Prepared', input.written || '']);
    rows.push(['Transactions', s.count]);
    rows.push([]);
    rows.push(['Cash summary', amountHeader]);
    rows.push(['Beginning balance', s.opening]);
    rows.push(['Total income', s.income]);
    rows.push(['Total expenses', s.expense]);
    rows.push(['Net change', s.net]);
    rows.push(['Ending balance', s.closing]);
    rows.push([]);

    if (mx && mx.columns.length) {
      var header = ['Category'].concat(mx.columns.map(function (c) { return c.label; })).concat(['Total']);
      rows.push(header);

      // Beginning balance sits above the activity, in the Total column only.
      var openRow = ['Beginning balance'].concat(mx.columns.map(function () { return ''; })).concat([s.opening]);
      rows.push(openRow);

      rows.push(['INCOME']);
      mx.incomeRows.forEach(function (r) { rows.push([r.name].concat(r.cells).concat([r.total])); });
      rows.push(['Total income'].concat(mx.incomeTotals).concat([mx.incomeTotal]));

      rows.push(['EXPENSES']);
      mx.expenseRows.forEach(function (r) { rows.push([r.name].concat(r.cells).concat([r.total])); });
      rows.push(['Total expenses'].concat(mx.expenseTotals).concat([mx.expenseTotal]));

      rows.push(['Net change'].concat(mx.net).concat([mx.netTotal]));
      rows.push(['Ending balance'].concat(mx.closing).concat([mx.closingTotal]));
      rows.push([]);
    } else {
      rows.push(['Category', 'Type', 'Transactions', amountHeader]);
      mx && mx.incomeRows.concat(mx.expenseRows).forEach(function (r) {
        rows.push([r.name, TYPE_LABEL[r.type], r.count, r.total]);
      });
      rows.push(['Total income', 'Income', '', s.income]);
      rows.push(['Total expenses', 'Expense', '', s.expense]);
      rows.push([]);
    }

    rows.push(['Beginning balance is carryover from the previous period and is not counted as income.']);
    rows.push(['Period columns are ' + (mx && mx.mode === 'month' ? 'calendar months' : 'weeks of the month (days 1-7, 8-14, 15-21, 22-28, 29-end)') + '.']);
    rows.push(['Generated with ClubLedger — all data was processed in the browser and never uploaded.']);
    return rows;
  }

  function buildTransactionsAOA(txs, categories) {
    var nameById = {};
    (categories || DEFAULT_CATEGORIES).forEach(function (c) { nameById[c.id] = c.name; });

    var rows = [['#', 'Date', 'Description', 'Counterparty', 'Memo', 'Money in', 'Money out', 'Balance', 'Category']];
    txs.forEach(function (t, i) {
      rows.push([
        i + 1,
        isoDate(t.date),
        t.desc || '',
        t.counterparty || '',
        t.memo || '',
        t.direction === 'in' ? t.amount : '',
        t.direction === 'out' ? t.amount : '',
        typeof t.balance === 'number' ? t.balance : '',
        nameById[t.category] || 'Other expense'
      ]);
    });
    return rows;
  }

  function buildSampleRows() { return SAMPLE_ROWS.map(function (r) { return r.slice(); }); }

  function exportFileName(org, period) {
    var base = 'ClubLedger_' + (org || 'Club') + (period ? '_' + period : '');
    // Dashes in a period ("Nov 1–28, 2026") become a real hyphen so the
    // days never run together, then the characters an OS forbids go away.
    return base.replace(/\s*[–—]\s*/g, '-').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_') + '.xlsx';
  }

  function formatPeriod(from, to) {
    if (!from || !to) return '';
    if (from.getFullYear() === to.getFullYear() && from.getMonth() === to.getMonth()) {
      return MONTH_NAMES[from.getMonth()] + ' ' + from.getDate() + '–' + to.getDate() + ', ' + to.getFullYear();
    }
    if (from.getFullYear() === to.getFullYear()) {
      return MONTH_NAMES[from.getMonth()] + ' ' + from.getDate() + ' – ' + MONTH_NAMES[to.getMonth()] + ' ' + to.getDate() + ', ' + to.getFullYear();
    }
    return formatDateLong(from) + ' – ' + formatDateLong(to);
  }

  /* -------------------------------------------------------
     13. Core export (Node tests + browser console)
     ------------------------------------------------------- */
  var CORE = {
    SITE: SITE,
    CURRENCIES: CURRENCIES,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    SAMPLE_ROWS: SAMPLE_ROWS,
    HEADER_ALIASES: HEADER_ALIASES,
    currencyByCode: currencyByCode,
    str: str,
    round2: round2,
    parseAmount: parseAmount,
    parseDateValue: parseDateValue,
    parseTimeValue: parseTimeValue,
    detectDelimiter: detectDelimiter,
    parseDelimitedText: parseDelimitedText,
    normHeader: normHeader,
    mapHeaderRow: mapHeaderRow,
    findHeaderRow: findHeaderRow,
    detectColumns: detectColumns,
    columnLabels: columnLabels,
    rowsToTransactions: rowsToTransactions,
    sortByDate: sortByDate,
    normText: normText,
    isOpeningText: isOpeningText,
    categorize: categorize,
    applyRules: applyRules,
    computeTotals: computeTotals,
    summarize: summarize,
    categoryBreakdown: categoryBreakdown,
    buildPeriods: buildPeriods,
    suggestPeriodMode: suggestPeriodMode,
    buildMatrix: buildMatrix,
    weekOfMonth: weekOfMonth,
    parseReceiptText: parseReceiptText,
    moneyTokens: moneyTokens,
    buildSummaryAOA: buildSummaryAOA,
    buildTransactionsAOA: buildTransactionsAOA,
    buildSampleRows: buildSampleRows,
    formatDateLong: formatDateLong,
    formatDateShort: formatDateShort,
    formatDateTime: formatDateTime,
    formatPeriod: formatPeriod,
    exportFileName: exportFileName,
    isoDate: isoDate
  };

  /* -------------------------------------------------------
     14. Browser UI
     ------------------------------------------------------- */
  function cloneCategories(list) {
    return list.map(function (c) {
      return {
        id: c.id, name: c.name, short: c.short, type: c.type, color: c.color,
        keywords: (c.keywords || []).slice(), builtin: !!c.builtin, fallback: !!c.fallback
      };
    });
  }

  function init() {
    var $ = function (id) { return document.getElementById(id); };

    var dom = {
      fileInput: $('fileInput'), dropZone: $('dropZone'),
      tabFile: $('tabFile'), tabPaste: $('tabPaste'), tabReceipt: $('tabReceipt'),
      panelFile: $('panelFile'), panelPaste: $('panelPaste'), panelReceipt: $('panelReceipt'),
      pasteArea: $('pasteArea'), pasteParseBtn: $('pasteParseBtn'),
      sampleBtn: $('sampleBtn'), heroSampleBtn: $('heroSampleBtn'),
      noticeBar: $('noticeBar'), mapLink: $('mapLink'),
      mapPanel: $('mapPanel'), mapHeaderRow: $('mapHeaderRow'),
      mapFields: $('mapFields'), mapPreview: $('mapPreview'),
      mapApplyBtn: $('mapApplyBtn'), mapResetBtn: $('mapResetBtn'),
      receiptDropZone: $('receiptDropZone'), receiptInput: $('receiptInput'),
      ocrStatus: $('ocrStatus'), ocrText: $('ocrText'), ocrPct: $('ocrPct'), ocrBar: $('ocrBar'),
      receiptReview: $('receiptReview'), rvConfidence: $('rvConfidence'), rvWarnings: $('rvWarnings'),
      rvImage: $('rvImage'), rvDate: $('rvDate'), rvMerchant: $('rvMerchant'), rvAmount: $('rvAmount'),
      rvDirection: $('rvDirection'), rvCategory: $('rvCategory'),
      rvAddBtn: $('rvAddBtn'), rvDiscardBtn: $('rvDiscardBtn'),
      workspace: $('workspace'), sourceLine: $('sourceLine'),
      orgInput: $('orgInput'), periodInput: $('periodInput'),
      openingInput: $('openingInput'), openingBadge: $('openingBadge'),
      mismatchNote: $('mismatchNote'),
      sumOpening: $('sumOpening'), sumOpeningNote: $('sumOpeningNote'),
      sumIncome: $('sumIncome'), sumIncomeNote: $('sumIncomeNote'),
      sumExpense: $('sumExpense'), sumExpenseNote: $('sumExpenseNote'),
      sumClosing: $('sumClosing'), sumClosingNote: $('sumClosingNote'),
      sumCount: $('sumCount'), sumCountNote: $('sumCountNote'),
      matrixHost: $('matrixHost'), matrixHint: $('matrixHint'),
      periodWeekBtn: $('periodWeekBtn'), periodMonthBtn: $('periodMonthBtn'),
      chartList: $('chartList'), chartTotal: $('chartTotal'),
      incomeChartList: $('incomeChartList'), incomeChartTotal: $('incomeChartTotal'),
      tableBody: $('tableBody'), rowCount: $('rowCount'),
      searchInput: $('searchInput'), filterChip: $('filterChip'), filterChipLabel: $('filterChipLabel'),
      exportXlsxBtn: $('exportXlsxBtn'), printBtn: $('printBtn'),
      resetBtn: $('resetBtn'), printReport: $('printReport'),
      toastHost: $('toastHost'), footYear: $('footYear'),
      donateBtn: $('donateBtn'), donateNote: $('donateNote'), contactBtn: $('contactBtn'),
      catManageBtn: $('catManageBtn'), reapplyBtn: $('reapplyBtn'), resetRulesBtn: $('resetRulesBtn'),
      catModal: $('catModal'), catList: $('catList'), catAddForm: $('catAddForm'),
      catNewName: $('catNewName'), catNewType: $('catNewType'), catNewKeywords: $('catNewKeywords'),
      catDoneBtn: $('catDoneBtn'), catCloseBtn: $('catCloseBtn'), catResetBtn: $('catResetBtn')
    };

    var state = {
      txs: [],
      categories: loadCategories(),
      org: loadOrg(),
      currency: loadCurrency(),
      period: '',
      periodTouched: false,
      source: '',
      filterCat: null,
      query: '',
      openingOverride: null,
      periodMode: 'week',
      periodModeTouched: false,
      sourceRows: null,
      lastDeleted: null,
      revealState: null
    };
    var receiptSeq = 0;
    var pendingDelete = null;

    /* -------- persistence -------- */
    function safeStorage() {
      try { return window.localStorage; } catch (e) { return null; }
    }
    function loadCategories() {
      var store = safeStorage();
      if (store) {
        try {
          var raw = store.getItem('clubledger.categories.v2');
          if (raw) {
            var saved = JSON.parse(raw);
            if (Array.isArray(saved) && saved.length) {
              var cleaned = saved.filter(function (c) { return c && c.id && c.name && c.type; }).map(function (c) {
                return {
                  id: String(c.id), name: String(c.name), short: c.short || String(c.name),
                  type: (c.type === 'beginning' || c.type === 'income') ? c.type : 'expense',
                  color: c.color || '#8595ad', keywords: Array.isArray(c.keywords) ? c.keywords.map(String) : [],
                  builtin: !!c.builtin, fallback: !!c.fallback
                };
              });
              if (cleaned.length) return ensureFallbacks(cleaned);
            }
          }
        } catch (e) { /* fall through */ }
      }
      return cloneCategories(DEFAULT_CATEGORIES);
    }
    function ensureFallbacks(list) {
      var hasIncome = list.some(function (c) { return c.id === 'other_income'; });
      var hasExpense = list.some(function (c) { return c.id === 'other_expense'; });
      var out = list.slice();
      if (!hasIncome) out.splice(out.length - 1, 0, cloneCategories(DEFAULT_CATEGORIES.filter(function (c) { return c.id === 'other_income'; }))[0]);
      if (!hasExpense) out.push(cloneCategories(DEFAULT_CATEGORIES.filter(function (c) { return c.id === 'other_expense'; }))[0]);
      return out;
    }
    function saveCategories() {
      var store = safeStorage();
      if (!store) return;
      try { store.setItem('clubledger.categories.v2', JSON.stringify(state.categories)); } catch (e) { /* ignore */ }
    }
    function loadOrg() {
      var store = safeStorage();
      if (!store) return '';
      try { return store.getItem('clubledger.org.v1') || ''; } catch (e) { return ''; }
    }
    function saveOrg() {
      var store = safeStorage();
      if (!store) return;
      try { store.setItem('clubledger.org.v1', state.org); } catch (e) { /* ignore */ }
    }
    function loadCurrency() {
      var store = safeStorage();
      if (!store) return 'USD';
      try { return currencyByCode(store.getItem('clubledger.currency.v1')).code; } catch (e) { return 'USD'; }
    }
    function saveCurrency() {
      var store = safeStorage();
      if (!store) return;
      try { store.setItem('clubledger.currency.v1', state.currency); } catch (e) { /* ignore */ }
    }

    /* -------- formatting -------- */
    var nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    var nf0 = new Intl.NumberFormat('en-US');

    function cur() { return currencyByCode(state.currency); }
    function fmtMoney(n) {
      var v = typeof n === 'number' && isFinite(n) ? round2(n) : 0;
      return (v < 0 ? '-' : '') + cur().symbol + nf2.format(Math.abs(v));
    }
    function fmtAmount(n) {
      if (typeof n !== 'number' || !isFinite(n)) return '';
      return nf2.format(Math.abs(n));
    }
    function fmtSigned(n) {
      if (typeof n !== 'number' || !isFinite(n) || n === 0) return '—';
      return (n < 0 ? '-' : '') + nf2.format(Math.abs(n));
    }
    function fmtInt(n) { return nf0.format(Math.round(n || 0)); }
    function esc(s) {
      return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    function catById(id) {
      for (var i = 0; i < state.categories.length; i++) if (state.categories[i].id === id) return state.categories[i];
      return state.categories[state.categories.length - 1];
    }

    /* -------- toast / notices -------- */
    function toast(message, options) {
      var opts = options || {};
      var el = document.createElement('div');
      el.className = 'toast' + (opts.error ? ' is-error' : '');
      var span = document.createElement('span');
      span.textContent = message;
      el.appendChild(span);
      if (opts.actionLabel && typeof opts.onAction === 'function') {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'toast-action';
        btn.textContent = opts.actionLabel;
        btn.addEventListener('click', function () { opts.onAction(); remove(); });
        el.appendChild(btn);
      }
      dom.toastHost.appendChild(el);
      var timer = setTimeout(remove, opts.actionLabel ? 7000 : 3600);
      function remove() {
        clearTimeout(timer);
        if (el.parentNode) el.parentNode.removeChild(el);
      }
    }

    function showNotice(text, isError) {
      if (!text) { dom.noticeBar.classList.add('is-hidden'); dom.noticeBar.textContent = ''; return; }
      dom.noticeBar.classList.remove('is-hidden');
      dom.noticeBar.classList.toggle('is-error', !!isError);
      dom.noticeBar.textContent = text;
    }

    /* -------- file reading -------- */
    function decodeBytes(buffer) {
      var bytes = new Uint8Array(buffer);
      if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
        return new TextDecoder('utf-8').decode(bytes.subarray(3));
      }
      if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
      if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
      try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch (e) {
        try { return new TextDecoder('windows-1252').decode(bytes); }
        catch (e2) { return new TextDecoder('utf-8').decode(bytes); }
      }
    }

    function rowsFromHtml(text) {
      if (typeof DOMParser === 'undefined') return null;
      try {
        var doc = new DOMParser().parseFromString(text, 'text/html');
        var table = doc.querySelector('table');
        if (!table) return null;
        return Array.prototype.map.call(table.rows, function (tr) {
          return Array.prototype.map.call(tr.cells, function (td) { return (td.textContent || '').trim(); });
        });
      } catch (e) { return null; }
    }

    function readFile(file) {
      return file.arrayBuffer().then(function (buffer) {
        var b = new Uint8Array(buffer);
        var isZip = b[0] === 0x50 && b[1] === 0x4B;
        var isOle = b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0;

        if (isZip || isOle) {
          if (typeof XLSX === 'undefined') throw new Error('The Excel reader didn\'t load. Check your connection, or save your statement as CSV and paste it in.');
          var wb = XLSX.read(b, { type: 'array', cellDates: true });
          var name = wb.SheetNames[0];
          for (var i = 0; i < wb.SheetNames.length; i++) {
            var ws0 = wb.Sheets[wb.SheetNames[i]];
            if (ws0 && ws0['!ref'] && XLSX.utils.decode_range(ws0['!ref']).e.r > 1) { name = wb.SheetNames[i]; break; }
          }
          var ws = wb.Sheets[name];
          if (!ws) throw new Error('Couldn\'t read a sheet from that file.');
          return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false });
        }

        var text = decodeBytes(buffer);
        if (/<table[\s>]/i.test(text)) {
          var htmlRows = rowsFromHtml(text);
          if (htmlRows && htmlRows.length) return htmlRows;
        }
        return parseDelimitedText(text);
      });
    }

    /* -------- apply parsed data -------- */
    function applyParsed(parsed, sourceLabel, options) {
      if (!parsed.ok) { showNotice(parsed.error, true); return false; }
      state.txs = parsed.transactions;
      state.source = sourceLabel;
      state.filterCat = null;
      state.query = '';
      state.openingOverride = null;
      state.periodModeTouched = false;
      state.periodMode = suggestPeriodMode(state.txs);
      dom.searchInput.value = '';

      refreshPeriodFromData();

      if (options && options.org && !state.org) { state.org = options.org; saveOrg(); }

      showNotice(parsed.warnings.length ? parsed.warnings.join(' ') : '');
      render();
      dom.workspace.classList.remove('is-hidden');
      if (!options || options.scroll !== false) dom.workspace.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast(state.txs.length + ' transactions loaded.');
      return true;
    }

    function refreshPeriodFromData() {
      var dates = state.txs.map(function (t) { return t.date; }).filter(Boolean);
      state.period = dates.length
        ? formatPeriod(new Date(Math.min.apply(null, dates)), new Date(Math.max.apply(null, dates)))
        : '';
      state.periodTouched = false;
    }

    function handleFile(file) {
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) { toast('Please use a file under 8 MB.', { error: true }); return; }
      readFile(file).then(function (rows) {
        state.sourceRows = rows;
        var parsed = rowsToTransactions(rows, state.categories);
        if (parsed.ok) { dom.mapPanel.open = false; applyParsed(parsed, file.name); }
        else { showNotice(parsed.error, true); if (parsed.needsMapping) openMapper(rows); }
      }).catch(function (err) {
        showNotice(err && err.message ? err.message : 'That file couldn\'t be read.', true);
      });
    }

    function loadSample() {
      var rows = buildSampleRows();
      state.sourceRows = rows;
      var parsed = rowsToTransactions(rows, state.categories);
      applyParsed(parsed, 'Sample data — Riverside Run Club, Nov 2026', { org: state.org || 'Riverside Run Club' });
    }

    /* -------- manual column mapping -------- */
    var MAP_FIELDS = [
      { key: 'date', label: 'Date', hint: 'required' },
      { key: 'desc', label: 'Description', hint: 'required' },
      { key: 'deposit', label: 'Money in (credit)' },
      { key: 'withdrawal', label: 'Money out (debit)' },
      { key: 'amount', label: 'Amount (one column)' },
      { key: 'type', label: 'Debit/credit type' },
      { key: 'balance', label: 'Balance' },
      { key: 'memo', label: 'Memo / category' },
      { key: 'counterparty', label: 'Counterparty' }
    ];

    function openMapper(rows) {
      if (!rows || !rows.length) { toast('Load a file first, then map its columns.', { error: true }); return; }
      var info = detectColumns(rows);
      buildHeaderSelect(rows, info.headerIndex);
      buildFieldSelects(rows, info.headerIndex, info.map);
      dom.mapPanel.classList.remove('is-hidden');
      dom.mapPanel.open = true;
      dom.mapPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    function buildHeaderSelect(rows, selected) {
      var limit = Math.min(rows.length, 12);
      var html = '';
      for (var i = 0; i < limit; i++) {
        var label = 'Row ' + (i + 1) + ' — ' + (str(rows[i][0]).slice(0, 28) || '(empty)');
        html += '<option value="' + i + '"' + (i === selected ? ' selected' : '') + '>' + esc(label) + '</option>';
      }
      dom.mapHeaderRow.innerHTML = html;
    }
    function buildFieldSelects(rows, headerIndex, map) {
      var cols = columnLabels(rows[headerIndex]);
      dom.mapFields.innerHTML = MAP_FIELDS.map(function (f) {
        var options = '<option value="">— none —</option>' + cols.map(function (c) {
          var sel = map[f.key] === c.index ? ' selected' : '';
          return '<option value="' + c.index + '"' + sel + '>' + esc(c.text) + '</option>';
        }).join('');
        return '<label class="map-field"><span class="map-label">' + esc(f.label) +
          (f.hint ? ' <em>' + esc(f.hint) + '</em>' : '') + '</span>' +
          '<select data-field="' + f.key + '">' + options + '</select></label>';
      }).join('');

      var previewRows = rows.slice(headerIndex, headerIndex + 4);
      var prev = '<thead><tr>' + cols.map(function (c) { return '<th>' + esc(c.letter) + '</th>'; }).join('') + '</tr></thead><tbody>';
      previewRows.forEach(function (r) {
        prev += '<tr>' + cols.map(function (c) { return '<td>' + esc(str(r[c.index]).slice(0, 24)) + '</td>'; }).join('') + '</tr>';
      });
      dom.mapPreview.innerHTML = prev + '</tbody>';
    }
    function readMapFields() {
      var map = {};
      Array.prototype.forEach.call(dom.mapFields.querySelectorAll('select[data-field]'), function (sel) {
        if (sel.value !== '') map[sel.dataset.field] = parseInt(sel.value, 10);
      });
      return map;
    }
    function applyMapping() {
      if (!state.sourceRows) { toast('Load a file first.', { error: true }); return; }
      var headerIndex = parseInt(dom.mapHeaderRow.value, 10) || 0;
      var parsed = rowsToTransactions(state.sourceRows, state.categories, { headerIndex: headerIndex, map: readMapFields() });
      if (!parsed.ok) { showNotice(parsed.error, true); return; }
      if (applyParsed(parsed, state.source || 'Mapped file')) dom.mapPanel.open = false;
    }

    dom.mapHeaderRow.addEventListener('change', function () {
      buildFieldSelects(state.sourceRows, parseInt(dom.mapHeaderRow.value, 10) || 0, {});
    });
    dom.mapApplyBtn.addEventListener('click', applyMapping);
    dom.mapResetBtn.addEventListener('click', function () {
      if (!state.sourceRows) return;
      var info = detectColumns(state.sourceRows);
      buildHeaderSelect(state.sourceRows, info.headerIndex);
      buildFieldSelects(state.sourceRows, info.headerIndex, info.map);
    });
    dom.mapLink.addEventListener('click', function (e) {
      e.preventDefault();
      openMapper(state.sourceRows);
    });

    /* -------- receipt OCR -------- */
    var OCR_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
    var ocrState = { busy: false, text: '', confidence: null, parsed: null, file: null, objectUrl: null };

    function setOcrProgress(text, pct) {
      dom.ocrStatus.classList.remove('is-hidden');
      if (text) dom.ocrText.textContent = text;
      var p = Math.max(0, Math.min(100, Math.round(pct || 0)));
      dom.ocrPct.textContent = p + '%';
      dom.ocrBar.style.width = p + '%';
    }
    function hideOcrProgress() { dom.ocrStatus.classList.add('is-hidden'); }

    function loadTesseract() {
      if (root.Tesseract) return Promise.resolve(root.Tesseract);
      return new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = OCR_CDN;
        s.async = true;
        s.onload = function () {
          if (root.Tesseract) resolve(root.Tesseract);
          else reject(new Error('The OCR engine loaded but did not start.'));
        };
        s.onerror = function () { reject(new Error('The OCR engine could not be downloaded (needs a connection the first time).')); };
        document.head.appendChild(s);
      });
    }

    function handleReceiptImage(file) {
      if (!file) return;
      if (!/^image\//.test(file.type || '')) {
        toast('That isn\'t an image. Use a JPG, PNG or WEBP photo.', { error: true });
        return;
      }
      if (ocrState.busy) return;
      ocrState.busy = true;
      ocrState.file = file;
      if (ocrState.objectUrl) URL.revokeObjectURL(ocrState.objectUrl);
      ocrState.objectUrl = URL.createObjectURL(file);
      dom.rvImage.src = ocrState.objectUrl;
      dom.receiptReview.classList.add('is-hidden');
      setOcrProgress('Starting the scanner — first run downloads the OCR engine…', 0);

      loadTesseract().then(function (lib) {
        setOcrProgress('Scanning receipt locally in your browser…', 2);
        return lib.recognize(file, 'eng', {
          logger: function (m) {
            if (!m) return;
            if (m.status === 'recognizing text') {
              setOcrProgress('Scanning receipt locally in your browser…', Math.round((m.progress || 0) * 100));
            } else if (/loading|initializing|initializ/i.test(m.status || '')) {
              setOcrProgress('Loading the reader…', Math.max(2, Math.round((m.progress || 0) * 30)));
            }
          }
        });
      }).then(function (res) {
        var text = (res && res.data && res.data.text) || '';
        var conf = res && res.data && typeof res.data.confidence === 'number' ? res.data.confidence : null;
        ocrState.busy = false;
        hideOcrProgress();
        handleReceiptText(text, conf);
      }).catch(function (err) {
        ocrState.busy = false;
        hideOcrProgress();
        showReceiptFallback(err && err.message ? err.message : 'The scan didn\'t finish.');
      });
    }

    function showReceiptFallback(message) {
      openReceiptReview({
        date: new Date(), merchant: '', amount: null, direction: 'out',
        category: 'other_expense', warnings: [], confidence: null
      });
      dom.rvWarnings.classList.remove('is-hidden');
      dom.rvWarnings.textContent = (message ? message + ' ' : '') +
        'Type the receipt in by hand below — nothing was lost.';
      toast('Scanning didn\'t work — you can enter it manually.', { error: true });
    }

    function handleReceiptText(text, confidence) {
      ocrState.text = text || '';
      ocrState.confidence = typeof confidence === 'number' ? confidence : null;
      var parsed = parseReceiptText(text, { confidence: ocrState.confidence, categories: state.categories });
      openReceiptReview(parsed);
      setTab('receipt');
    }

    function openReceiptReview(parsed) {
      ocrState.parsed = parsed;

      dom.rvCategory.innerHTML = state.categories.filter(function (c) { return c.type !== 'beginning'; })
        .map(function (c) {
          return '<option value="' + esc(c.id) + '"' + (c.id === parsed.category ? ' selected' : '') + '>' +
            esc(c.name) + ' (' + (c.type === 'income' ? 'Income' : 'Expense') + ')</option>';
        }).join('');

      dom.rvCategory.value = parsed.category;
      dom.rvDate.value = parsed.date ? isoDate(parsed.date) : isoDate(new Date());
      dom.rvMerchant.value = parsed.merchant || '';
      dom.rvAmount.value = parsed.amount === null || parsed.amount === undefined ? '' : parsed.amount.toFixed(2);
      dom.rvDirection.value = parsed.direction === 'in' ? 'in' : 'out';

      var warnings = (parsed.warnings || []).slice();
      if (!parsed.merchant && warnings.indexOf('No merchant name was read — type it in.') === -1) {
        warnings.push('No merchant name was read — type it in.');
      }
      if (warnings.length) {
        dom.rvWarnings.classList.remove('is-hidden');
        dom.rvWarnings.textContent = warnings.join(' ');
      } else {
        dom.rvWarnings.classList.add('is-hidden');
        dom.rvWarnings.textContent = '';
      }

      if (typeof parsed.confidence === 'number') {
        dom.rvConfidence.classList.remove('is-hidden');
        dom.rvConfidence.textContent = 'OCR confidence ' + parsed.confidence + '%';
        dom.rvConfidence.classList.toggle('is-low', parsed.confidence < 65);
      } else {
        dom.rvConfidence.classList.add('is-hidden');
        dom.rvConfidence.textContent = '';
      }

      dom.receiptReview.classList.remove('is-hidden');
    }

    function addReceiptEntry() {
      var amount = parseAmount(dom.rvAmount.value);
      if (amount === null || amount === 0) {
        toast('Enter the amount on the receipt first.', { error: true });
        dom.rvAmount.focus();
        return;
      }
      var date = parseDateValue(dom.rvDate.value) || new Date();
      var merchant = dom.rvMerchant.value.trim() || 'Receipt';
      var tx = {
        id: 'r' + (++receiptSeq) + '-' + Date.now().toString(36),
        rawIndex: 100000 + receiptSeq,
        date: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
        hasTime: false,
        desc: merchant,
        counterparty: '',
        memo: 'Scanned receipt',
        direction: dom.rvDirection.value === 'in' ? 'in' : 'out',
        amount: Math.abs(round2(amount)),
        balance: null,
        category: dom.rvCategory.value || defaultCategoryFor(dom.rvDirection.value),
        manual: true
      };

      if (!state.txs.length) {
        state.source = 'Receipt photos';
        state.periodMode = 'week';
        state.periodModeTouched = false;
      }
      state.txs.push(tx);
      state.txs = sortByDate(state.txs);
      if (!state.periodTouched) refreshPeriodFromData();
      if (!state.periodModeTouched) state.periodMode = suggestPeriodMode(state.txs);

      dom.receiptReview.classList.add('is-hidden');
      render();
      dom.workspace.classList.remove('is-hidden');
      dom.workspace.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast('Receipt added: ' + merchant + ' ' + fmtMoney(tx.amount) + '.');

      if (ocrState.objectUrl) { URL.revokeObjectURL(ocrState.objectUrl); ocrState.objectUrl = null; }
      dom.rvImage.removeAttribute('src');
      ocrState.parsed = null;
    }

    dom.receiptDropZone.addEventListener('click', function () { dom.receiptInput.click(); });
    dom.receiptDropZone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dom.receiptInput.click(); }
    });
    dom.receiptInput.addEventListener('change', function () {
      handleReceiptImage(dom.receiptInput.files && dom.receiptInput.files[0]);
      dom.receiptInput.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (type) {
      dom.receiptDropZone.addEventListener(type, function (e) { e.preventDefault(); dom.receiptDropZone.classList.add('is-drag'); });
    });
    ['dragleave', 'drop'].forEach(function (type) {
      dom.receiptDropZone.addEventListener(type, function (e) { e.preventDefault(); dom.receiptDropZone.classList.remove('is-drag'); });
    });
    dom.receiptDropZone.addEventListener('drop', function (e) {
      handleReceiptImage(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
    });
    dom.rvAddBtn.addEventListener('click', addReceiptEntry);
    dom.rvDiscardBtn.addEventListener('click', function () {
      dom.receiptReview.classList.add('is-hidden');
      ocrState.parsed = null;
    });

    /* -------- render -------- */
    function render() {
      if (!state.txs.length) {
        dom.workspace.classList.add('is-hidden');
        renderPrint();
        return;
      }
      var s = summarize(state.txs, { opening: state.openingOverride, categories: state.categories });
      var bd = categoryBreakdown(state.txs, state.categories);
      var mode = state.periodMode === 'month' ? 'month' : 'week';
      var matrix = buildMatrix(state.txs, state.categories, s, mode);

      dom.sourceLine.textContent = state.source + ' · ' + s.count + ' transactions';
      if (document.activeElement !== dom.orgInput) dom.orgInput.value = state.org;
      if (!state.periodTouched && document.activeElement !== dom.periodInput) dom.periodInput.value = state.period;

      dom.sumOpening.textContent = fmtMoney(s.opening);
      dom.sumOpeningNote.textContent = openingSourceLabel(s);
      dom.openingBadge.textContent = s.openingSource === 'manual' ? 'manual' : 'auto';
      dom.openingBadge.classList.toggle('is-manual', s.openingSource === 'manual');
      if (document.activeElement !== dom.openingInput) {
        dom.openingInput.value = s.openingSource === 'none' ? '' : String(s.opening.toFixed(2));
      }

      dom.sumIncome.textContent = fmtMoney(s.income);
      dom.sumIncomeNote.textContent = s.inCount + ' deposit' + (s.inCount === 1 ? '' : 's') + ' · carryover excluded';
      dom.sumExpense.textContent = fmtMoney(s.expense);
      dom.sumExpenseNote.textContent = s.outCount + ' payment' + (s.outCount === 1 ? '' : 's');
      dom.sumClosing.textContent = fmtMoney(s.closing);
      dom.sumClosingNote.textContent = s.hasBalance ? 'Beginning + net · matches file' : 'Beginning + net change';
      dom.sumCount.textContent = fmtInt(s.count);
      dom.sumCountNote.textContent = s.inCount + ' in · ' + s.outCount + ' out' + (s.openingRowCount ? ' · ' + s.openingRowCount + ' carryover' : '');

      if (s.mismatch) {
        dom.mismatchNote.classList.remove('is-hidden');
        dom.mismatchNote.textContent = 'Heads up: the running balance in your file (' + fmtMoney(s.balance) +
          ') doesn\'t match beginning + net (' + fmtMoney(s.closing) + '). A transaction may be missing, or the beginning balance needs a fix.';
      } else {
        dom.mismatchNote.classList.add('is-hidden');
      }

      Array.prototype.forEach.call(document.querySelectorAll('.cur-btn'), function (btn) {
        btn.classList.toggle('is-active', btn.dataset.cur === state.currency);
        btn.setAttribute('aria-pressed', String(btn.dataset.cur === state.currency));
      });
      if (dom.periodWeekBtn) {
        dom.periodWeekBtn.classList.toggle('is-active', mode === 'week');
        dom.periodMonthBtn.classList.toggle('is-active', mode === 'month');
        dom.periodWeekBtn.setAttribute('aria-pressed', String(mode === 'week'));
        dom.periodMonthBtn.setAttribute('aria-pressed', String(mode === 'month'));
      }

      renderMatrix(matrix);
      renderChart(dom.chartList, dom.chartTotal, bd.expenseList, s.expense, 'spent');
      renderChart(dom.incomeChartList, dom.incomeChartTotal, bd.incomeList, s.income, 'received');
      renderTable();
      renderPrint(matrix);
    }

    function openingSourceLabel(s) {
      switch (s.openingSource) {
        case 'manual': return 'You set this';
        case 'rows': return 'Carried over in your file';
        case 'balance': return 'Detected from the running balance';
        default: return 'No carryover found';
      }
    }

    function renderMatrix(mx) {
      if (!mx.columns.length) {
        dom.matrixHost.innerHTML = '<p class="hint">No dated transactions yet, so there are no period columns.</p>';
        dom.matrixHint.textContent = '';
        return;
      }
      var head = '<tr><th scope="col">Category</th>' + mx.columns.map(function (c) {
        return '<th scope="col">' + esc(c.label) + (c.sub ? '<span class="col-sub">' + esc(c.sub) + '</span>' : '') + '</th>';
      }).join('') + '<th scope="col" class="total-col">Total</th></tr>';

      var body = '';

      body += '<tr class="balance-open"><td>Beginning balance</td>' +
        mx.columns.map(function () { return '<td class="num">—</td>'; }).join('') +
        '<td class="num total-col">' + fmtSigned(mx.opening) + '</td></tr>';

      body += '<tr class="group-row"><td colspan="' + (mx.columns.length + 2) + '">Income</td></tr>';
      if (!mx.incomeRows.length) {
        body += '<tr><td>No income recorded</td>' + mx.columns.map(function () { return '<td class="num">—</td>'; }).join('') + '<td class="num total-col">—</td></tr>';
      }
      mx.incomeRows.forEach(function (r) {
        body += '<tr class="is-clickable" data-cat="' + esc(r.id) + '"><td><span class="cat-dot" style="background:' + esc(r.color) + '"></span>' + esc(r.name) + '</td>' +
          r.cells.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
          '<td class="num total-col">' + fmtSigned(r.total) + '</td></tr>';
      });
      body += '<tr class="subtotal-row"><td>Total income</td>' +
        mx.incomeTotals.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
        '<td class="num total-col">' + fmtSigned(mx.incomeTotal) + '</td></tr>';

      body += '<tr class="group-row"><td colspan="' + (mx.columns.length + 2) + '">Expenses</td></tr>';
      if (!mx.expenseRows.length) {
        body += '<tr><td>No expenses recorded</td>' + mx.columns.map(function () { return '<td class="num">—</td>'; }).join('') + '<td class="num total-col">—</td></tr>';
      }
      mx.expenseRows.forEach(function (r) {
        body += '<tr class="is-clickable" data-cat="' + esc(r.id) + '"><td><span class="cat-dot" style="background:' + esc(r.color) + '"></span>' + esc(r.name) + '</td>' +
          r.cells.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
          '<td class="num total-col">' + fmtSigned(r.total) + '</td></tr>';
      });
      body += '<tr class="subtotal-row"><td>Total expenses</td>' +
        mx.expenseTotals.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
        '<td class="num total-col">' + fmtSigned(mx.expenseTotal) + '</td></tr>';

      body += '<tr class="net-row"><td>Net change</td>' +
        mx.net.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
        '<td class="num total-col">' + fmtSigned(mx.netTotal) + '</td></tr>';

      body += '<tr class="balance-close"><td>Ending balance</td>' +
        mx.closing.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
        '<td class="num total-col">' + fmtSigned(mx.closingTotal) + '</td></tr>';

      dom.matrixHost.innerHTML = '<table class="matrix-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
      dom.matrixHint.textContent = (mx.mode === 'month'
        ? 'One column per month. '
        : 'Week 1 = days 1–7, Week 2 = 8–14, and so on. ') +
        'The ending balance runs across the columns. Amounts in ' + cur().code +
        '; the beginning balance is carryover, not income.';
    }

    function renderChart(listEl, totalEl, list, total, verb) {
      if (!listEl) return;
      var max = list.reduce(function (m, b) { return Math.max(m, b.amount); }, 0);
      listEl.innerHTML = list.map(function (b) {
        var width = max > 0 ? Math.max(2, Math.round((b.amount / max) * 100)) : 0;
        return '<li class="chart-row">' +
          '<div class="chart-head">' +
          '<span class="chart-name"><span class="cat-dot" style="background:' + esc(b.color) + '"></span>' + esc(b.name) + '</span>' +
          '<span class="chart-val">' + fmtMoney(b.amount) + ' · ' + b.share + '%</span>' +
          '</div>' +
          '<div class="chart-track"><span class="chart-bar" style="width:' + width + '%;background:' + esc(b.color) + '"></span></div>' +
          '</li>';
      }).join('') || '<li class="hint">Nothing here yet.</li>';
      if (totalEl) {
        totalEl.textContent = total > 0
          ? fmtMoney(total) + ' ' + verb + ' across ' + list.reduce(function (n, b) { return n + b.count; }, 0) + ' entries'
          : 'Nothing here yet';
      }
    }

    function visibleTxs() {
      var q = state.query.trim().toLowerCase();
      return state.txs.filter(function (t) {
        if (state.filterCat && t.category !== state.filterCat) return false;
        if (!q) return true;
        var hay = (t.desc + ' ' + t.counterparty + ' ' + t.memo + ' ' + catById(t.category).name).toLowerCase();
        return hay.indexOf(q) !== -1;
      });
    }

    function renderTable() {
      var list = visibleTxs();
      var html = list.map(function (t) {
        var cat = catById(t.category);
        var sub = [t.counterparty && t.counterparty !== t.desc ? t.counterparty : '', t.memo].filter(Boolean).join(' · ');
        var options = state.categories.map(function (c) {
          return '<option value="' + esc(c.id) + '"' + (c.id === t.category ? ' selected' : '') + '>' + esc(c.name) + '</option>';
        }).join('');
        var isOpening = cat.type === 'beginning';

        return '<tr data-id="' + esc(t.id) + '"' + (isOpening ? ' class="row-opening"' : '') + '>' +
          '<td><span class="row-date" title="' + esc(formatDateTime(t.date)) + '">' +
          '<span class="d">' + esc(formatDateShort(t.date)) + '</span>' +
          (t.hasTime ? '<span class="t">' + pad2(t.date.getHours()) + ':' + pad2(t.date.getMinutes()) + '</span>' : '') +
          '</span></td>' +
          '<td><span class="row-desc"><span class="main">' + esc(t.desc) + '</span>' +
          (sub ? '<span class="sub">' + esc(sub) + '</span>' : '') +
          (isOpening ? '<span class="tag">carryover — not income</span>' : '') + '</span></td>' +
          '<td class="num ' + (t.direction === 'in' ? 'amt-in' : 'amt-zero') + '">' + (t.direction === 'in' ? fmtAmount(t.amount) : '—') + '</td>' +
          '<td class="num ' + (t.direction === 'out' ? 'amt-out' : 'amt-zero') + '">' + (t.direction === 'out' ? fmtAmount(t.amount) : '—') + '</td>' +
          '<td class="num col-bal">' + (typeof t.balance === 'number' ? fmtAmount(t.balance) : '—') + '</td>' +
          '<td><span class="cat-cell"><span class="cat-dot" style="background:' + esc(cat.color) + '"></span>' +
          '<select class="cat-select" aria-label="Category for ' + esc(t.desc) + '">' + options + '</select></span></td>' +
          '<td><button type="button" class="row-del" aria-label="Delete this transaction" title="Delete">×</button></td>' +
          '</tr>';
      }).join('');

      if (!list.length) html = '<tr class="empty-row"><td colspan="7">No transactions match that.</td></tr>';
      dom.tableBody.innerHTML = html;

      var total = state.txs.length;
      dom.rowCount.textContent = list.length === total
        ? total + ' transaction' + (total === 1 ? '' : 's')
        : list.length + ' shown / ' + total + ' total';

      if (state.filterCat) {
        dom.filterChip.classList.remove('is-hidden');
        dom.filterChipLabel.textContent = catById(state.filterCat).name;
      } else {
        dom.filterChip.classList.add('is-hidden');
      }
    }

    /* -------- print report -------- */
    function renderPrint(matrix) {
      if (!state.txs.length) { dom.printReport.innerHTML = ''; return; }
      var s = summarize(state.txs, { opening: state.openingOverride, categories: state.categories });
      var mx = matrix || buildMatrix(state.txs, state.categories, s, state.periodMode);
      var org = state.org || dom.orgInput.value || 'Your club';
      var period = dom.periodInput.value || state.period;
      var written = formatDateLong(new Date());

      var boxes = [
        ['Beginning balance', fmtMoney(s.opening)],
        ['Total income', fmtMoney(s.income)],
        ['Total expenses', fmtMoney(s.expense)],
        ['Ending balance', fmtMoney(s.closing)]
      ].map(function (b) {
        return '<div class="pr-summary-box"><span>' + esc(b[0]) + '</span><strong>' + esc(b[1]) + '</strong></div>';
      }).join('');

      var head = '<tr><th>Category</th>' + mx.columns.map(function (c) { return '<th class="num">' + esc(c.label) + '</th>'; }).join('') +
        '<th class="num total-col">Total</th></tr>';
      var body = '';
      body += '<tr class="pr-balance"><td>Beginning balance</td>' + mx.columns.map(function () { return '<td class="num">—</td>'; }).join('') +
        '<td class="num total-col">' + fmtSigned(mx.opening) + '</td></tr>';
      body += '<tr class="pr-group"><td colspan="' + (mx.columns.length + 2) + '">Income</td></tr>';
      mx.incomeRows.forEach(function (r) {
        body += '<tr><td>' + esc(r.name) + '</td>' + r.cells.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
          '<td class="num total-col">' + fmtSigned(r.total) + '</td></tr>';
      });
      body += '<tr class="pr-subtotal"><td>Total income</td>' + mx.incomeTotals.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
        '<td class="num total-col">' + fmtSigned(mx.incomeTotal) + '</td></tr>';
      body += '<tr class="pr-group"><td colspan="' + (mx.columns.length + 2) + '">Expenses</td></tr>';
      mx.expenseRows.forEach(function (r) {
        body += '<tr><td>' + esc(r.name) + '</td>' + r.cells.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
          '<td class="num total-col">' + fmtSigned(r.total) + '</td></tr>';
      });
      body += '<tr class="pr-subtotal"><td>Total expenses</td>' + mx.expenseTotals.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
        '<td class="num total-col">' + fmtSigned(mx.expenseTotal) + '</td></tr>';
      body += '<tr class="pr-net"><td>Net change</td>' + mx.net.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
        '<td class="num total-col">' + fmtSigned(mx.netTotal) + '</td></tr>';
      body += '<tr class="pr-balance"><td>Ending balance</td>' + mx.closing.map(function (v) { return '<td class="num">' + fmtSigned(v) + '</td>'; }).join('') +
        '<td class="num total-col">' + fmtSigned(mx.closingTotal) + '</td></tr>';

      var detailRows = state.txs.map(function (t, i) {
        return '<tr><td class="num">' + (i + 1) + '</td>' +
          '<td>' + esc(t.date ? isoDate(t.date) : '—') + '</td>' +
          '<td>' + esc(t.desc) + (t.counterparty && t.counterparty !== t.desc ? ' <span class="dim">(' + esc(t.counterparty) + ')</span>' : '') + '</td>' +
          '<td class="num">' + (t.direction === 'in' ? fmtAmount(t.amount) : '') + '</td>' +
          '<td class="num">' + (t.direction === 'out' ? fmtAmount(t.amount) : '') + '</td>' +
          '<td class="num">' + (typeof t.balance === 'number' ? fmtAmount(t.balance) : '') + '</td>' +
          '<td>' + esc(catById(t.category).name) + '</td></tr>';
      }).join('');

      dom.printReport.innerHTML =
        '<div class="print-report">' +
        '<header class="pr-head">' +
        '<p class="pr-kicker">FINANCIAL REPORT</p>' +
        '<h1 class="pr-title">' + esc(org) + '</h1>' +
        '<p class="pr-period">' + esc(period || 'Period not set') + '</p>' +
        '<p class="pr-meta">Prepared ' + esc(written) + ' · ' + s.count + ' transactions · ' + esc(cur().label) + ' · ClubLedger</p>' +
        '</header>' +
        '<section class="pr-section"><h2>1. Cash summary</h2><div class="pr-summary-grid">' + boxes + '</div>' +
        '<p class="pr-note-inline">' +
        (s.openingSource === 'rows' ? 'Beginning balance was carried over from the previous period and is not counted as income. '
          : s.openingSource === 'balance' ? 'Beginning balance was detected from the running balance in the statement. '
            : s.openingSource === 'manual' ? 'Beginning balance was entered manually. ' : 'No beginning balance was found; the report starts from zero. ') +
        'Ending balance = beginning balance + net change.' +
        '</p></section>' +
        '<section class="pr-section"><h2>2. Income and expenses by ' + (mx.mode === 'month' ? 'month' : 'week') + '</h2>' +
        '<table class="pr-table matrix-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>' +
        '<p class="pr-note-inline">' + (mx.mode === 'month'
          ? 'One column per calendar month.' : 'Week 1 = days 1–7, Week 2 = 8–14, Week 3 = 15–21, Week 4 = 22–28, Week 5 = 29–end.') +
        '</p></section>' +
        '<section class="pr-section"><h2>3. Transactions</h2>' +
        '<table class="pr-table"><thead><tr><th class="num">#</th><th>Date</th><th>Description</th>' +
        '<th class="num">In</th><th class="num">Out</th><th class="num">Balance</th><th>Category</th></tr></thead><tbody>' +
        detailRows + '</tbody></table></section>' +
        '<p class="pr-note">All amounts in ' + esc(cur().code) + '. Generated in the browser with ClubLedger — statement data was never uploaded.</p>' +
        '<div class="pr-sign"><span>Prepared by ____________________</span><span>Approved by ____________________</span></div>' +
        '</div>';
    }

    /* -------- Excel export -------- */
    function setNumberFormats(ws, aoa, skipCols) {
      aoa.forEach(function (row, r) {
        row.forEach(function (v, c) {
          if (typeof v !== 'number') return;
          if (skipCols && skipCols.indexOf(c) !== -1) return;
          var addr = XLSX.utils.encode_cell({ r: r, c: c });
          if (ws[addr]) ws[addr].z = '#,##0.00';
        });
      });
    }

    function exportXlsx() {
      if (!state.txs.length) { toast('There\'s nothing to export yet.', { error: true }); return; }
      if (typeof XLSX === 'undefined') { toast('The Excel writer didn\'t load. Check your connection and try again.', { error: true }); return; }
      try {
        var s = summarize(state.txs, { opening: state.openingOverride, categories: state.categories });
        var mx = buildMatrix(state.txs, state.categories, s, state.periodMode);
        var org = state.org || dom.orgInput.value || 'Club';
        var period = dom.periodInput.value || state.period;

        var wb = XLSX.utils.book_new();

        var summaryAoa = buildSummaryAOA({ org: org, period: period, written: formatDateLong(new Date()), summary: s, matrix: mx, currency: cur() });
        var wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
        var summaryCols = [{ wch: 30 }];
        for (var i = 0; i < mx.columns.length + 1; i++) summaryCols.push({ wch: 14 });
        wsSummary['!cols'] = summaryCols;
        wsSummary['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(3, mx.columns.length + 1) } }];
        setNumberFormats(wsSummary, summaryAoa, [0]);
        XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

        var txAoa = buildTransactionsAOA(state.txs, state.categories);
        var wsTx = XLSX.utils.aoa_to_sheet(txAoa);
        wsTx['!cols'] = [{ wch: 5 }, { wch: 12 }, { wch: 38 }, { wch: 20 }, { wch: 18 }, { wch: 12 }, { wch: 12 }, { wch: 13 }, { wch: 26 }];
        setNumberFormats(wsTx, txAoa, [0]);
        XLSX.utils.book_append_sheet(wb, wsTx, 'Transactions');

        var out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        var blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = exportFileName(org, period);
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        toast('Report downloaded — Summary and Transactions sheets.');
      } catch (err) {
        toast('Couldn\'t build the Excel file: ' + (err && err.message ? err.message : 'unknown error'), { error: true });
      }
    }

    /* -------- category manager -------- */
    function openCatModal() {
      renderCatList();
      dom.catModal.classList.remove('is-hidden');
      document.body.classList.add('modal-open');
      if (dom.catNewName) dom.catNewName.focus();
    }
    function closeCatModal() {
      dom.catModal.classList.add('is-hidden');
      document.body.classList.remove('modal-open');
      pendingDelete = null;
    }

    function renderCatList() {
      if (!dom.catList) return;
      var counts = {};
      state.txs.forEach(function (t) { counts[t.category] = (counts[t.category] || 0) + 1; });

      dom.catList.innerHTML = state.categories.map(function (c) {
        var used = counts[c.id] || 0;
        var locked = c.fallback || c.type === 'beginning';
        var typeCell = c.type === 'beginning'
          ? '<span class="cat-type-fixed">Carryover</span>'
          : '<select class="cat-type-select" data-cat-type="' + esc(c.id) + '"' + (c.fallback ? ' disabled' : '') + '>' +
            '<option value="income"' + (c.type === 'income' ? ' selected' : '') + '>Income</option>' +
            '<option value="expense"' + (c.type === 'expense' ? ' selected' : '') + '>Expense</option></select>';

        var actions = locked
          ? '<span class="cat-locked" title="The fallback category and the carryover row can\'t be removed">locked</span>'
          : '<button type="button" class="cat-del" data-cat-del="' + esc(c.id) + '" aria-label="Delete ' + esc(c.name) + '">Delete</button>';

        var row = '<div class="cat-row" data-id="' + esc(c.id) + '">' +
          '<span class="cat-swatch" style="background:' + esc(c.color) + '"></span>' +
          '<input type="text" data-cat-name="' + esc(c.id) + '" value="' + esc(c.name) + '" maxlength="40" aria-label="Name" />' +
          typeCell +
          '<input type="text" class="cat-kw" data-cat-kw="' + esc(c.id) + '" value="' + esc((c.keywords || []).join(', ')) + '" ' +
          (c.fallback ? 'disabled placeholder="Everything that doesn\'t match"' : 'placeholder="keywords, comma separated"') + ' />' +
          '<span class="cat-used" title="Transactions using this category">' + used + '</span>' +
          actions + '</div>';

        if (pendingDelete === c.id) {
          var fallbackName = c.type === 'income' ? 'Other Income' : 'Other Expense';
          row += '<div class="cat-confirm">' +
            '<span>' + (used ? used + ' transaction' + (used === 1 ? '' : 's') + ' will move to ' + fallbackName + ' and ' : '') +
            'the category is removed from the report. </span>' +
            '<button type="button" class="btn btn-sm cat-confirm-yes" data-confirm-del="' + esc(c.id) + '">Delete</button>' +
            '<button type="button" class="btn btn-text btn-sm" data-cancel-del="1">Cancel</button></div>';
        }
        return row;
      }).join('');
    }

    function findCat(id) {
      for (var i = 0; i < state.categories.length; i++) if (state.categories[i].id === id) return state.categories[i];
      return null;
    }

    function addCategory() {
      var name = (dom.catNewName.value || '').trim();
      if (!name) { toast('Give the new category a name first.', { error: true }); dom.catNewName.focus(); return; }
      var type = dom.catNewType.value === 'income' ? 'income' : 'expense';
      var keywords = (dom.catNewKeywords.value || '').split(',').map(function (k) { return k.trim(); }).filter(Boolean);
      var id = 'cat_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) + '_' + Math.random().toString(36).slice(2, 6);
      if (findCat(id)) id = id + '_2';

      var color = CATEGORY_COLORS[state.categories.length % CATEGORY_COLORS.length];
      var cat = { id: id, name: name, short: name, type: type, color: color, keywords: keywords, builtin: false, fallback: false };

      var insertAt = state.categories.length;
      var fallbackId = type === 'income' ? 'other_income' : 'other_expense';
      for (var i = 0; i < state.categories.length; i++) {
        if (state.categories[i].id === fallbackId) { insertAt = i; break; }
      }
      state.categories.splice(insertAt, 0, cat);
      saveCategories();
      if (!state.txs.length) { dom.catNewName.value = ''; dom.catNewKeywords.value = ''; renderCatList(); toast('Added ' + name + '.'); return; }
      state.txs = applyRules(state.txs, state.categories, { keepManual: true });
      render();
      renderCatList();
      dom.catNewName.value = '';
      dom.catNewKeywords.value = '';
      toast('Added ' + name + '. Matching transactions moved into it.');
    }

    function deleteCategory(id) {
      var cat = findCat(id);
      if (!cat) return;
      if (cat.fallback || cat.type === 'beginning') { toast('That category can\'t be deleted.', { error: true }); return; }
      var fallbackId = cat.type === 'income' ? 'other_income' : 'other_expense';
      var moved = 0;
      state.txs.forEach(function (t) {
        if (t.category === id) { t.category = fallbackId; t.manual = true; moved++; }
      });
      state.categories = state.categories.filter(function (c) { return c.id !== id; });
      pendingDelete = null;
      saveCategories();
      render();
      renderCatList();
      toast('Removed ' + cat.name + (moved ? ' — ' + moved + ' transaction' + (moved === 1 ? '' : 's') + ' moved to ' + (cat.type === 'income' ? 'Other Income' : 'Other Expense') + '.' : '.'));
    }

    function resetCategories() {
      var defaults = cloneCategories(DEFAULT_CATEGORIES);
      var ids = {};
      defaults.forEach(function (c) { ids[c.id] = true; });
      state.txs.forEach(function (t) {
        if (!ids[t.category]) { t.category = defaultCategoryFor(t.direction); t.manual = true; }
      });
      state.categories = defaults;
      pendingDelete = null;
      saveCategories();
      render();
      renderCatList();
      toast('Categories and rules are back to the defaults.');
    }

    dom.catManageBtn.addEventListener('click', openCatModal);
    dom.catDoneBtn.addEventListener('click', closeCatModal);
    dom.catCloseBtn.addEventListener('click', closeCatModal);
    dom.catModal.addEventListener('click', function (e) {
      if (e.target === dom.catModal) closeCatModal();
    });
    dom.catAddForm.addEventListener('submit', function (e) { e.preventDefault(); addCategory(); });
    dom.catResetBtn.addEventListener('click', resetCategories);

    var catNameTimer = null;
    dom.catList.addEventListener('input', function (e) {
      var nameInput = e.target.closest('input[data-cat-name]');
      if (nameInput) {
        var cat = findCat(nameInput.dataset.catName);
        if (!cat) return;
        cat.name = nameInput.value.trim() || cat.name;
        cat.short = cat.name;
        clearTimeout(catNameTimer);
        catNameTimer = setTimeout(function () {
          saveCategories();
          if (state.txs.length) render();
          else renderPrint();
        }, 250);
        return;
      }
      var kwInput = e.target.closest('input[data-cat-kw]');
      if (kwInput) {
        var cat2 = findCat(kwInput.dataset.catKw);
        if (!cat2) return;
        cat2.keywords = kwInput.value.split(',').map(function (k) { return k.trim(); }).filter(Boolean);
        clearTimeout(catNameTimer);
        catNameTimer = setTimeout(function () {
          saveCategories();
          if (state.txs.length) {
            state.txs = applyRules(state.txs, state.categories, { keepManual: true });
            render();
            renderCatList();
          }
        }, 500);
      }
    });
    dom.catList.addEventListener('change', function (e) {
      var typeSel = e.target.closest('select[data-cat-type]');
      if (!typeSel) return;
      var cat = findCat(typeSel.dataset.catType);
      if (!cat || cat.fallback) return;
      cat.type = typeSel.value === 'income' ? 'income' : 'expense';
      saveCategories();
      render();
      toast('Moved ' + cat.name + ' to ' + (cat.type === 'income' ? 'income' : 'expenses') + '.');
    });
    dom.catList.addEventListener('click', function (e) {
      var del = e.target.closest('[data-cat-del]');
      if (del) { pendingDelete = del.dataset.catDel; renderCatList(); return; }
      var yes = e.target.closest('[data-confirm-del]');
      if (yes) { deleteCategory(yes.dataset.confirmDel); return; }
      var cancel = e.target.closest('[data-cancel-del]');
      if (cancel) { pendingDelete = null; renderCatList(); }
    });

    /* -------- events -------- */
    function setTab(which) {
      var map = { file: dom.panelFile, paste: dom.panelPaste, receipt: dom.panelReceipt };
      var tabs = { file: dom.tabFile, paste: dom.tabPaste, receipt: dom.tabReceipt };
      Object.keys(map).forEach(function (k) {
        var on = k === which;
        tabs[k].classList.toggle('is-active', on);
        tabs[k].setAttribute('aria-selected', String(on));
        map[k].classList.toggle('is-hidden', !on);
      });
    }
    dom.tabFile.addEventListener('click', function () { setTab('file'); });
    dom.tabPaste.addEventListener('click', function () { setTab('paste'); });
    dom.tabReceipt.addEventListener('click', function () { setTab('receipt'); });

    dom.dropZone.addEventListener('click', function () { dom.fileInput.click(); });
    dom.dropZone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dom.fileInput.click(); }
    });
    dom.fileInput.addEventListener('change', function () {
      handleFile(dom.fileInput.files && dom.fileInput.files[0]);
      dom.fileInput.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (type) {
      dom.dropZone.addEventListener(type, function (e) { e.preventDefault(); dom.dropZone.classList.add('is-drag'); });
    });
    ['dragleave', 'drop'].forEach(function (type) {
      dom.dropZone.addEventListener(type, function (e) { e.preventDefault(); dom.dropZone.classList.remove('is-drag'); });
    });
    dom.dropZone.addEventListener('drop', function (e) {
      handleFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
    });
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) { e.preventDefault(); });

    dom.pasteParseBtn.addEventListener('click', function () {
      var text = dom.pasteArea.value;
      if (!text.trim()) { toast('Nothing was pasted yet.', { error: true }); return; }
      var rows = parseDelimitedText(text);
      state.sourceRows = rows;
      var parsed = rowsToTransactions(rows, state.categories);
      if (parsed.ok) applyParsed(parsed, 'Pasted table');
      else { showNotice(parsed.error, true); if (parsed.needsMapping) openMapper(rows); }
    });

    dom.sampleBtn.addEventListener('click', loadSample);
    dom.heroSampleBtn.addEventListener('click', loadSample);

    dom.orgInput.addEventListener('input', function () {
      state.org = dom.orgInput.value;
      saveOrg();
      renderPrint();
    });
    dom.periodInput.addEventListener('input', function () {
      state.periodTouched = true;
      state.period = dom.periodInput.value;
      renderPrint();
    });
    dom.openingInput.addEventListener('input', function () {
      var v = dom.openingInput.value.trim();
      if (!v) state.openingOverride = null;
      else {
        var n = parseAmount(v);
        state.openingOverride = n === null ? null : n;
      }
      render();
    });

    dom.resetBtn.addEventListener('click', function () {
      state.txs = [];
      state.source = '';
      state.sourceRows = null;
      state.filterCat = null;
      state.query = '';
      state.openingOverride = null;
      dom.searchInput.value = '';
      dom.pasteArea.value = '';
      showNotice('');
      render();
      toast('Cleared.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    dom.periodWeekBtn.addEventListener('click', function () {
      state.periodMode = 'week';
      state.periodModeTouched = true;
      render();
    });
    dom.periodMonthBtn.addEventListener('click', function () {
      state.periodMode = 'month';
      state.periodModeTouched = true;
      render();
    });

    dom.tableBody.addEventListener('change', function (e) {
      var sel = e.target.closest('.cat-select');
      if (!sel) return;
      var tr = sel.closest('tr');
      var tx = state.txs.filter(function (t) { return t.id === tr.dataset.id; })[0];
      if (!tx) return;
      tx.category = sel.value;
      tx.manual = true;
      render();
      if (state.filterCat) renderTable();
    });

    dom.tableBody.addEventListener('click', function (e) {
      var btn = e.target.closest('.row-del');
      if (!btn) return;
      var tr = btn.closest('tr');
      var id = tr.dataset.id;
      var index = -1;
      for (var i = 0; i < state.txs.length; i++) if (state.txs[i].id === id) { index = i; break; }
      if (index === -1) return;
      var removed = state.txs.splice(index, 1)[0];
      state.lastDeleted = { tx: removed, index: index };
      render();
      toast('Transaction removed.', {
        actionLabel: 'Undo',
        onAction: function () {
          if (!state.lastDeleted) return;
          var d = state.lastDeleted;
          state.txs.splice(Math.min(d.index, state.txs.length), 0, d.tx);
          state.lastDeleted = null;
          render();
          toast('Restored.');
        }
      });
    });

    dom.searchInput.addEventListener('input', function () {
      state.query = dom.searchInput.value;
      renderTable();
    });

    dom.filterChip.addEventListener('click', function () {
      state.filterCat = null;
      renderTable();
    });

    dom.matrixHost.addEventListener('click', function (e) {
      var tr = e.target.closest ? e.target.closest('tr[data-cat]') : null;
      if (!tr || !tr.dataset || !tr.dataset.cat) return;
      state.filterCat = state.filterCat === tr.dataset.cat ? null : tr.dataset.cat;
      renderTable();
      var table = document.getElementById('detailTitle');
      if (table && table.scrollIntoView) table.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    dom.reapplyBtn.addEventListener('click', function () {
      if (!state.txs.length) { toast('Load some transactions first.', { error: true }); return; }
      state.txs = applyRules(state.txs, state.categories, { keepManual: false });
      render();
      renderCatList();
      toast('Re-categorized everything with your rules.');
    });

    dom.resetRulesBtn.addEventListener('click', resetCategories);

    Array.prototype.forEach.call(document.querySelectorAll('.cur-btn'), function (btn) {
      btn.addEventListener('click', function () {
        state.currency = currencyByCode(btn.dataset.cur).code;
        saveCurrency();
        render();
      });
    });

    dom.exportXlsxBtn.addEventListener('click', exportXlsx);
    dom.printBtn.addEventListener('click', function () {
      if (!state.txs.length) { toast('Nothing to print yet.', { error: true }); return; }
      renderPrint();
      setTimeout(function () { window.print(); }, 60);
    });

    function setupSupportLink(el, href, noteEl, readyText) {
      if (!el) return;
      if (href) {
        el.href = href;
        if (/^https?:/.test(href)) { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
        if (/^mailto:/.test(href)) el.removeAttribute('target');
        el.classList.remove('is-pending');
        el.removeAttribute('aria-disabled');
        if (noteEl) noteEl.textContent = readyText;
      } else {
        el.href = '#support';
        el.setAttribute('aria-disabled', 'true');
        el.classList.add('is-pending');
        el.addEventListener('click', function (e) {
          e.preventDefault();
          toast('This is a placeholder — the real link is coming soon.');
        });
      }
    }
    setupSupportLink(dom.donateBtn, SITE.donateUrl, dom.donateNote, 'Opens Ko-fi in a new tab — thank you for keeping ClubLedger free.');
    setupSupportLink(dom.contactBtn, SITE.contactEmail ? 'mailto:' + SITE.contactEmail : '', null, '');

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && dom.catModal && !dom.catModal.classList.contains('is-hidden')) closeCatModal();
    });

    if (dom.footYear) dom.footYear.textContent = String(new Date().getFullYear());
    if (state.org && dom.orgInput) dom.orgInput.value = state.org;
    dom.workspace.classList.add('is-hidden');
    renderCatList();
    render();

    /* -------- hooks for automated tests -------- */
    root.ClubLedger = root.ClubLedger || {};
    root.ClubLedger.ui = {
      handleReceiptText: handleReceiptText,
      addReceiptEntry: addReceiptEntry,
      openCatModal: openCatModal,
      closeCatModal: closeCatModal,
      state: function () { return state; },
      summarize: function () { return summarize(state.txs, { opening: state.openingOverride, categories: state.categories }); },
      matrix: function () { return buildMatrix(state.txs, state.categories, summarize(state.txs, { opening: state.openingOverride, categories: state.categories }), state.periodMode); }
    };
  }

  /* -------------------------------------------------------
     15. Export / boot
     ------------------------------------------------------- */
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CORE;
  } else {
    root.ClubLedger = { core: CORE, SITE: SITE };
  }

  if (typeof document !== 'undefined' && document.getElementById && document.getElementById('importSection')) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
