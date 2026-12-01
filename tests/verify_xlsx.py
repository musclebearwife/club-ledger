#!/usr/bin/env python3
"""Verify the .xlsx the ClubLedger UI generated, from the transactions up.

Checks (all against the real workbook, not the source data):
  * two sheets: Summary + Transactions
  * the matrix header, group rows and subtotal rows exist
  * every category row: sum(cells) == row Total
  * every column: sum(category rows) == the Total income / Total expenses row
  * Net change row == Total income - Total expenses, per column and overall
  * Ending balance row == beginning + cumulative net, final == opening + net
  * the Summary totals equal the Transactions sheet sums
  * the final ending balance equals the last running balance in the file

Usage: python3 tests/verify_xlsx.py [path]
"""
import os
import sys

from openpyxl import load_workbook

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT = os.path.join(ROOT, "tests", "out", "clubledger-export.xlsx")

checks = 0
fails = []


def check(name, cond, extra=""):
    global checks
    checks += 1
    if cond:
        print("  ok  " + name)
    else:
        fails.append(name + (" → " + extra if extra else ""))
        print("  XX  " + name + (" → " + extra if extra else ""))


def num(v):
    return float(v) if isinstance(v, (int, float)) else 0.0


def close(a, b, tol=0.005):
    return abs(a - b) <= tol


def main(path, mode="week"):
    wb = load_workbook(path, data_only=True)
    check("sheet names", wb.sheetnames == ["Summary", "Transactions"], str(wb.sheetnames))

    ws = wb["Summary"]
    rows = [[c for c in r] for r in ws.iter_rows(values_only=True)]

    # ---- cash summary block
    def row_with(label, start=0):
        for i in range(start, len(rows)):
            if rows[i] and rows[i][0] == label:
                return rows[i]
        return None

    opening_row = row_with("Beginning balance")
    income_row = row_with("Total income")
    expense_row = row_with("Total expenses")
    net_row = row_with("Net change")
    close_row = row_with("Ending balance")
    check("cash summary block present", all([opening_row, income_row, expense_row, net_row, close_row]))

    # ---- matrix header
    header_idx = next(i for i, r in enumerate(rows) if r and r[0] == "Category")
    header = [c for c in rows[header_idx] if c is not None]
    check("matrix header starts with Category", header[0] == "Category", str(header))
    check("matrix header ends with Total", header[-1] == "Total", str(header))
    period_cols = header[1:-1]
    if mode == "week":
        check("period columns are weeks", len(period_cols) == 4 and period_cols[0] == "Week 1", str(period_cols))
    else:
        check("period columns are months", period_cols == ["Nov"], str(period_cols))
    width = len(header)

    body = [list(r[:width]) for r in rows[header_idx + 1:]]
    group_income = body.index(next(r for r in body if r and r[0] == "INCOME"))
    group_expense = body.index(next(r for r in body if r and r[0] == "EXPENSES"))
    total_income = next(r for r in body if r and r[0] == "Total income")
    total_expense = next(r for r in body if r and r[0] == "Total expenses")
    net = next(r for r in body if r and r[0] == "Net change")
    ending = body[-1] if body[-1] and body[-1][0] == "Ending balance" else next(r for r in body if r and r[0] == "Ending balance")

    matrix_open = next(r for r in body if r and r[0] == "Beginning balance")
    check("opening row has no period cells", all(c in (None, "") for c in matrix_open[1:-1]), str(matrix_open))
    check("opening row total is the carryover", close(num(matrix_open[-1]), 2500.0), str(matrix_open[-1]))

    income_rows = [r for r in body[group_income + 1:group_expense] if r and r[0] not in ("INCOME", "Total income")]
    expense_rows = [r for r in body[group_expense + 1:] if r and r[0] not in ("Total expenses", "Net change", "Ending balance")]

    # ---- per-row totals (category rows only, not the trailing notes)
    for r in income_rows + expense_rows:
        if not r or not r[0] or r[0] == "Beginning balance":
            continue
        if r[0] in ("Net change", "Ending balance") or len([c for c in r if c not in (None, "")]) < 2:
            continue
        cells = [num(c) for c in r[1:width - 1]]
        check("row total = sum of cells: %s" % r[0], close(sum(cells), num(r[-1])),
              "%s vs %s" % (sum(cells), r[-1]))

    # ---- column totals
    for i in range(len(period_cols)):
        inc = sum(num(r[1 + i]) for r in income_rows if r and r[0])
        exp = sum(num(r[1 + i]) for r in expense_rows if r and r[0])
        check("income column %d = subtotal" % (i + 1), close(inc, num(total_income[1 + i])),
              "%s vs %s" % (inc, total_income[1 + i]))
        check("expense column %d = subtotal" % (i + 1), close(exp, num(total_expense[1 + i])),
              "%s vs %s" % (exp, total_expense[1 + i]))
        check("net column %d = income - expenses" % (i + 1),
              close(num(total_income[1 + i]) - num(total_expense[1 + i]), num(net[1 + i])))

    total_inc = sum(num(r[-1]) for r in income_rows if r and r[0])
    total_exp = sum(num(r[-1]) for r in expense_rows if r and r[0])
    check("Total income row equals the sum of income rows", close(total_inc, num(total_income[-1])), str(total_inc))
    check("Total expenses row equals the sum of expense rows", close(total_exp, num(total_expense[-1])), str(total_exp))
    check("Total column equals the row totals", close(num(total_income[-1]), 1410.0), str(total_income[-1]))
    check("Total expenses value", close(num(total_expense[-1]), 1488.55), str(total_expense[-1]))

    # ---- running ending balance, column by column
    opening = num(matrix_open[-1])
    running = opening
    for i in range(len(period_cols)):
        running += num(net[1 + i])
        check("ending balance column %d is cumulative" % (i + 1), close(running, num(ending[1 + i])),
              "%s vs %s" % (running, ending[1 + i]))
    check("final ending balance = opening + net", close(running, num(ending[-1])), str(running))
    check("final ending balance is 2,421.45", close(num(ending[-1]), 2421.45), str(ending[-1]))

    # ---- cross-check against the Transactions sheet
    wt = wb["Transactions"]
    tx = [list(r) for r in wt.iter_rows(values_only=True)]
    head = tx[0]
    check("transactions header", head[:3] == ["#", "Date", "Description"], str(head[:3]))
    body_tx = [r for r in tx[1:] if r and r[0] is not None]
    check("transactions row count", len(body_tx) == 15, str(len(body_tx)))

    op_in = sum(num(r[5]) for r in body_tx if r and r[8] != "Beginning Balance")
    op_out = sum(num(r[6]) for r in body_tx if r and r[8] != "Beginning Balance")
    opening_tx = sum(num(r[5]) - num(r[6]) for r in body_tx if r and r[8] == "Beginning Balance")
    check("transactions: operating money in", close(op_in, num(total_income[-1])), str(op_in))
    check("transactions: operating money out", close(op_out, num(total_expense[-1])), str(op_out))
    check("transactions: carryover", close(opening_tx, opening), str(opening_tx))
    check("ending = carryover + in - out", close(opening_tx + op_in - op_out, num(ending[-1])))

    last_balance = [r[7] for r in body_tx if r and isinstance(r[7], (int, float))]
    check("ending equals the last running balance in the file", close(num(last_balance[-1]), num(ending[-1])),
          str(last_balance[-1]))

    # ---- totals in the cash summary block
    check("cash summary income", close(num(income_row[1]), num(total_income[-1])), str(income_row[1]))
    check("cash summary expenses", close(num(expense_row[1]), num(total_expense[-1])), str(expense_row[1]))
    check("cash summary net", close(num(net_row[1]), num(total_income[-1]) - num(total_expense[-1])))
    check("cash summary ending", close(num(close_row[1]), num(ending[-1])))

    print("\n%d checks, %d failed" % (checks, len(fails)))
    for f in fails:
        print("  failed:", f)
    return 0 if not fails else 1


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    path = args[0] if args else DEFAULT
    mode = "month" if "--mode=month" in sys.argv else "week"
    sys.exit(main(path, mode))
