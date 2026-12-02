# ClubLedger

**1-Second Financial Report for Clubs, Nonprofits & Small Teams**

Turn messy bank CSVs into a clean club financial report in 1 second — 100% in your browser, zero data uploaded.

- **No build step, no server, no account.** `index.html`, `app.js`, `styles.css` and one vendored library are the whole app.
- **Bank export in, treasurer-ready report out**: automatic categories, a period-by-period report matrix, Excel (.xlsx) and a print/PDF page.
- **Carryover stays out of income.** A beginning balance is shown on its own line and never counted as income — the mistake that makes most club reports wrong.
- **Receipts too.** Drop a photo of a receipt and the text is read on your device (Tesseract.js), then you confirm the amount before it is added.
- **Your own rules.** Add, rename, re-type and delete categories; changes flow straight into the report and the Excel sheet.

Everything runs client-side. The statement, the receipts and the numbers never leave the tab.

---

## 1. Run it

No build. Open `index.html`, or serve the folder:

```bash
cd projects/club-ledger
python3 -m http.server 8080
# http://localhost:8080
```

`file://` works for everything except the bundled Excel library's stricter file access in some browsers — a tiny local server is the safe way.

## 2. Publish on GitHub Pages

```bash
cd deploy/club-ledger
git remote add origin https://github.com/<you>/club-ledger.git   # once
git push -u origin main
```

Then **Settings → Pages → Source: Deploy from a branch → `main` / `/ (root)`**.
The site appears at `https://<you>.github.io/club-ledger/`. All paths are relative, so it works from a subfolder. `.nojekyll` is included.

## 3. What it reads

**Bank file** (`.csv`, `.xlsx`, `.xls`, `.txt`, up to 8 MB, first sheet) with a header row somewhere in the first 25 lines. Recognised column names include:

| Meaning | Example headers |
| --- | --- |
| Date | `Date`, `Posting Date`, `Transaction Date`, `Posted Date`, `Value Date` |
| Description | `Description`, `Payee`, `Details`, `Merchant`, `Narrative`, `Memo` |
| Money in | `Credit`, `Deposit`, `Amount In`, `Money In`, `Paid In` |
| Money out | `Debit`, `Withdrawal`, `Amount Out`, `Money Out`, `Paid Out` |
| Single amount | `Amount`, `Transaction Amount`, `Net Amount` |
| Direction | `Type`, `Debit/Credit`, `Dr/Cr` |
| Balance | `Balance`, `Running Balance`, `Available Balance` |
| Other | `Memo`, `Category`, `Counterparty`, `Notes` |

- Amounts: `$1,234.56`, `(50.00)`, `-50.00`, `1.234,56`, `50.00 DR`, `1 250,00`
- Dates: `2026-11-03`, `11/03/2026`, `11/3/26`, `03 Nov 2026`, `Nov 3, 2026`, Excel serial numbers
- Total/summary lines are skipped; a dated "Beginning balance" line is kept **as carryover**, not income
- Unusual layout? **Map the columns yourself** under the file drop zone (pick the header row, then which column is which, with a live preview)

**Paste** a table straight from Excel or a bank page (tabs, commas, semicolons).

**Receipt photo** (`.jpg`, `.png`, `.webp`): OCR runs in the tab with Tesseract.js. The first scan downloads the engine (~5 MB) once; after that it works offline. If the engine can't load, the review card still opens so the receipt can be typed in by hand.

## 4. Beginning balance and ending balance

| Source | What happens |
| --- | --- |
| A row that reads like *Beginning balance / Opening balance / Carryover / Balance brought forward* | Counted as carryover, shown separately, **never** added to income |
| No such row, but the file has a running balance | Detected from the first line (`first balance − first amount`) and labelled "Detected from the running balance" |
| Nothing at all | You can type a beginning balance in the report header; the badge switches to `manual` |

`Ending balance = beginning balance + income − expenses`. When the file's running balance disagrees, a warning appears instead of silently producing a wrong report.

## 5. The report matrix

Rows are categories grouped into **Income** and **Expenses**, with subtotals, a **Net change** row and a running **Ending balance** row. Columns are periods, not weekdays:

- **By week** — `Week 1` (days 1–7), `Week 2` (8–14), `Week 3` (15–21), `Week 4` (22–28), `Week 5` (29–end)
- **By month** — `Jan … Dec`

The mode is chosen automatically (weeks when the data sits in one calendar month, months when it spans several) and can be switched with one click. Every row ends in a **Total** column. Empty leading/trailing periods are trimmed so a two-month report is two columns, not twelve.

## 6. Categories and rules

Default income categories: Membership Dues, Donations & Grants, Event Tickets, Other Income.
Default expenses: Venue & Rent, Food & Events, Supplies & Equipment, Software & Subscriptions, Travel & Transport, Bank & Platform Fees, Other Expense.
Plus **Beginning Balance**, the carryover row, which is never income.

**Manage categories & rules** (button under the matrix):

- rename any category (every transaction, the matrix, the print view and the Excel sheet follow immediately)
- change a category's type (Income ↔ Expense) — its row moves between the two sections
- edit its auto-match keywords; the **longest matching keyword wins**, and matching is word-based (`current` never matches `rent`)
- **add** a category with its own keywords
- **delete** a category — transactions using it move to Other Income / Other Expense after an inline confirmation. The two fallbacks and the carryover row are locked.
- **Reset rules** restores the defaults (custom categories are removed and their transactions reassigned)

Everything is saved in `localStorage`; statements and receipts are never saved. **Re-apply rules** re-categorizes the current statement with your rules; newly imported files and receipts always use the current rules.

## 7. Receipts → entries

1. **Receipt photo** tab → drop or choose an image.
2. The status line shows progress while the text is read locally.
3. A review card appears with **Date**, **Merchant**, **Amount**, **Direction** and **Category**, all editable, plus the OCR confidence and any warnings ("no total found", "date filled in", …).
4. **Add to ledger** appends it to the report; **Discard** throws it away.

`parseReceiptText` picks the total from `GRAND TOTAL` / `TOTAL DUE` / `AMOUNT DUE` / `BALANCE DUE` / `TOTAL` (never `SUBTOTAL`, `TAX`, `TIP` or `CHANGE`), the date from `MM/DD/YYYY`, `MM-DD-YY`, `YYYY-MM-DD`, `Dec 1, 2026` or `01 Dec 2026` (today if absent), and the merchant from the first meaningful line, with receipt noise (`Thank you`, `Tel:`, `Cashier:`, `****`) skipped.

## 8. Exports

- **Excel**: two sheets, `Summary` (cash summary block + the full period matrix with row/column totals, Net change and Ending balance) and `Transactions` (every row with its category). Numbers use `#,##0.00`.
- **Print / PDF**: the same summary and matrix plus the transaction list, with signature lines. Paper size follows the printer (Letter in the US, A4 elsewhere).

## 9. Tests

Three suites, all runnable without Node:

```bash
python3 tests/run_core_test.py     # 131 assertions on parsing, dates, money, rules, totals, matrix, receipts
python3 tests/run_dom_test.py      #  67 assertions driving the real UI (sample, matrix, receipts, categories, export, print)
python3 tests/verify_xlsx.py                          # 49 checks on the generated weekly workbook
python3 tests/verify_xlsx.py tests/out/clubledger-export-month.xlsx --mode=month   # 37 checks, monthly columns
```

- `tests/core.test.js` also runs under Node: `node tests/core.test.js`
- `tests/run_core_test.py` executes the same file in QuickJS, so no Node install is needed.
- `tests/dom.test.js` runs the **real** `app.js` UI against `tests/dom_shim.js`, a small DOM (elements, events, timers, localStorage, Blob). It loads the real SheetJS, produces a genuine `.xlsx`, and writes it to `tests/out/`.
- `tests/verify_xlsx.py` then opens that workbook with `openpyxl` and re-derives every number from the `Transactions` sheet: row totals, column totals, Net change, the running Ending balance, and that the final balance equals the last running balance in the file.

`tests/out/` holds the generated workbooks from the last run.

## 10. Money

`app.js`, top of the file:

```js
var SITE = {
  donateUrl: 'https://ko-fi.com/clubledger',  // opens in a new tab
  contactEmail: '',   // e.g. 'hello@example.com'
  siteUrl: ''
};
```

The Ko-fi tip jar is wired up: the "Buy me a coffee on Ko-fi" card opens the page in a new tab, so a supporter keeps the report they were working on. Empty values never create a broken link — with `donateUrl` empty the card says the link is a placeholder instead of pointing nowhere.

## 11. Known limits

- One account per report. Combine accounts by reporting them separately.
- Data lives in memory only: refreshing clears the statement (which is also why nothing is stored).
- Excel reading/writing uses the bundled SheetJS (`vendor/xlsx.full.min.js`, v0.20.3) — fully offline.
- Receipt OCR needs the engine's first download (CDN) and English text; handwriting and crumpled thermal paper will need manual fixes.
- The report matrix is a presentation of your categorisation — not an audit. Check it before you file it.

---

© 2026 ClubLedger · All calculations and file handling happen in your browser.
