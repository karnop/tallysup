#!/usr/bin/env python3
"""
Bank Statement PDF -> JSON extractor (HDFC + header-detected Indian bank statements).
Usage: PDF_PASSWORD="..." python3 parse_hdfc.py /path/to/statement.pdf
Outputs strict JSON on stdout; diagnostic logs go to stderr.
"""

import io
import json
import os
import re
import sys
import pdfplumber
import pikepdf

DATE_RE = re.compile(
    r"^(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}[\s-][A-Za-z]{3}[\s-]\d{2,4})\b"
)
AMOUNT_RE = re.compile(r"^\s*-?[\d,]+\.\d{2}(?:\s*(?:Dr|Cr))?\s*$", re.IGNORECASE)
OPENING_PHRASES = ("balanceforward", "openingbalance", "broughtforward", "balanceb/f", "b/f")
TOTAL_PHRASES = ("total", "closingbalance", "statementsummary", "grandtotal")
STOP_PHRASES = (
    "statementsummary",
    "contentsofthisstatement",
    "hdfcbanklimited",
    "registeredoffice",
    "closingbalanceincludes",
    "pageno",
    "endofstatement",
    "accountbranch",
    "thisisacomputergenerated",
    "generatedon",
    "datenarration",
    "datevaluedate",
    "stateaccountbranchgstn",
    "hdfcbankgstin",
)

LOGS = []


def log(msg: str) -> None:
    LOGS.append(msg)
    print(f"[parse_hdfc] {msg}", file=sys.stderr)


def fail(code: str, message: str) -> None:
    log(f"ERROR {code}: {message}")
    print(json.dumps({"error": code, "message": message, "debug": LOGS[-25:]}))
    sys.exit(1)


def unlock_pdf(pdf_path: str, password: str) -> io.BytesIO:
    try:
        with pikepdf.open(pdf_path, password=password) as pdf:
            buf = io.BytesIO()
            pdf.save(buf)
            buf.seek(0)
            log(f"Opened PDF via pikepdf (encrypted={pdf.is_encrypted})")
            return buf
    except pikepdf.PasswordError:
        if not password:
            fail("PASSWORD_REQUIRED", "This PDF is password-protected. Please enter the password.")
        fail("INVALID_PASSWORD", "Incorrect PDF password. Please try again.")
    except Exception as exc:
        fail("PARSE_ERROR", f"Failed to open PDF: {exc}")


def clean_cell(val) -> str:
    if val is None:
        return ""
    return re.sub(r"\s+", " ", str(val)).strip()


def compact(text: str) -> str:
    return re.sub(r"\s+", "", text.lower())


def is_stop_line(text: str) -> bool:
    c = compact(text)
    if not c or c.startswith("***") or c.startswith("---"):
        return True
    return any(p in c for p in STOP_PHRASES)


def detect_columns_from_header(row):
    """Detect column indices from a header row containing Date, Description/Narration, and Balance."""
    cells = [compact(c) for c in row]
    joined = " ".join(cells)
    if "date" not in joined or "balance" not in joined:
        return None
    if not any(k in joined for k in ("narration", "description", "particulars", "remarks")):
        return None

    col_map = {"date": None, "narr": None, "wdl": None, "dep": None, "bal": None}
    for i, c in enumerate(cells):
        if col_map["date"] is None and "date" in c and "value" not in c:
            col_map["date"] = i
        elif col_map["narr"] is None and any(k in c for k in ("narration", "description", "particulars", "remarks")):
            col_map["narr"] = i
        elif col_map["wdl"] is None and any(k in c for k in ("withdrawal", "debit", "dr")):
            col_map["wdl"] = i
        elif col_map["dep"] is None and any(k in c for k in ("deposit", "credit", "cr")):
            col_map["dep"] = i
        elif col_map["bal"] is None and "balance" in c:
            col_map["bal"] = i

    if None not in col_map.values():
        return col_map
    return None


def rows_from_vlines(page, vlines):
    """Bucket words into vertical column spans by y-line; immune to TableFinder right-edge clipping."""
    words = page.extract_words(keep_blank_chars=False, use_text_flow=False)
    lines = {}
    for w in words:
        y = round(w["top"] / 3) * 3
        lines.setdefault(y, []).append(w)

    ncols = len(vlines) - 1
    out = []
    for _, lwords in sorted(lines.items()):
        cells = [[] for _ in range(ncols)]
        for w in sorted(lwords, key=lambda x: x["x0"]):
            cx = (w["x0"] + w["x1"]) / 2.0
            for c in range(ncols):
                if vlines[c] <= cx < vlines[c + 1]:
                    cells[c].append(w["text"])
                    break
        row = [" ".join(c).strip() for c in cells]
        if any(row):
            out.append(row)
    return out


def find_header_y_and_vlines(page):
    """Find vertical column boundaries from drawn table edges or header word positions."""
    words = page.extract_words(keep_blank_chars=False, use_text_flow=False)
    lines = {}
    for w in words:
        key = round(w["top"] / 3) * 3
        lines.setdefault(key, []).append(w)

    header_top = None
    header_words = None
    for y, lwords in sorted(lines.items()):
        joined = compact(" ".join(w["text"] for w in lwords))
        if "date" in joined and "balance" in joined and any(k in joined for k in ("narration", "description", "particulars")):
            header_top = y
            header_words = sorted(lwords, key=lambda w: w["x0"])
            break

    # 1. Prefer drawn vertical edges in the table region (below header_top)
    if header_top is not None:
        vxs = sorted(
            set(
                round(e["x0"], 1)
                for e in page.edges
                if e["orientation"] == "v" and e["bottom"] > header_top + 10
            )
        )
        dedup = []
        for x in vxs:
            if not dedup or x - dedup[-1] > 10:
                dedup.append(x)
        if len(dedup) >= 6:
            # Ensure left/right outer edges cover full table text
            vlines = [0.0] + dedup[1:-1] + [float(page.width)]
            if dedup[0] > 5:
                vlines = [max(0.0, dedup[0] - 2.0)] + dedup[1:-1] + [float(page.width)]
            return vlines

    # 2. Fallback for borderless PDFs: infer column cuts from header word positions
    if header_words:
        def find_word(*substrs):
            for w in header_words:
                cw = compact(w["text"])
                if any(s in cw for s in substrs):
                    return w
            return None

        w_narr = find_word("narration", "description", "particulars")
        w_chq = find_word("chq", "cheque", "ref")
        w_val = find_word("value")
        w_wdl = find_word("withdrawal", "debit")
        w_dep = find_word("deposit", "credit")
        if w_narr and w_chq and w_val and w_wdl and w_dep:
            val_x1 = w_val["x1"]
            wdl_x1 = w_wdl["x1"]
            dep_x1 = w_dep["x1"]
            for w in header_words:
                cw = compact(w["text"])
                if w_val["x0"] < w["x0"] < w_wdl["x0"] and cw.startswith("dt"):
                    val_x1 = max(val_x1, w["x1"])
                if w_wdl["x0"] < w["x0"] < w_dep["x0"] and "amt" in cw:
                    wdl_x1 = max(wdl_x1, w["x1"])
                if w["x0"] > w_dep["x0"] and "amt" in cw and "balance" not in cw:
                    dep_x1 = max(dep_x1, w["x1"])
            return [
                0.0,
                max(0.0, w_narr["x0"] - 3),
                max(0.0, w_chq["x0"] - 3),
                max(0.0, w_val["x0"] - 3),
                val_x1 + 3,
                wdl_x1 + 3,
                dep_x1 + 3,
                float(page.width),
            ]
    return None


def extract_page_rows(page, page_idx: int, cached_vlines, has_col_map: bool):
    # 1. If we already locked onto word-bucketed vlines from an earlier page, reuse them consistently
    if cached_vlines is not None:
        vlines = find_header_y_and_vlines(page) or cached_vlines
        rows = rows_from_vlines(page, vlines)
        log(f"Page {page_idx}: strategy=vlines+words rows={len(rows)} cols={len(vlines)-1}")
        return rows, vlines

    # 2. Try vertical_strategy=lines + horizontal_strategy=text ONLY if header has all columns (or col_map already locked)
    tbl = page.extract_table({"vertical_strategy": "lines", "horizontal_strategy": "text"})
    if tbl:
        cleaned = [[clean_cell(c) for c in row] for row in tbl if row and len(row) >= 5]
        header_ok = has_col_map or any(detect_columns_from_header(r) is not None for r in cleaned)
        has_dates = any(DATE_RE.match(r[0]) for r in cleaned if r)
        if cleaned and header_ok and has_dates:
            log(f"Page {page_idx}: strategy=lines+text rows={len(cleaned)} cols={len(cleaned[0])}")
            return cleaned, None

    # 3. Drawn edges / header word positions + word bucketing (fixes clipped ClosingBalance & borderless HDFC)
    vlines = find_header_y_and_vlines(page)
    if vlines:
        rows = rows_from_vlines(page, vlines)
        log(f"Page {page_idx}: strategy=vlines+words rows={len(rows)} cols={len(vlines)-1}")
        return rows, vlines

    # 4. Last-resort text table fallback
    tbl = page.extract_table({"vertical_strategy": "text", "horizontal_strategy": "text"})
    if tbl:
        cleaned = [[clean_cell(c) for c in row] for row in tbl if row]
        log(f"Page {page_idx}: strategy=text+text rows={len(cleaned)}")
        return cleaned, None

    log(f"Page {page_idx}: no table extracted by any strategy")
    return [], None


def extract_opening_balance_from_text(full_text: str) -> str:
    m = re.search(r"Opening\s*Balance\s*[:\-]?\s*([0-9,]+\.\d{2})", full_text, re.IGNORECASE)
    if m:
        return m.group(1)
    lines = [ln.strip() for ln in full_text.splitlines() if ln.strip()]
    for i, ln in enumerate(lines[:-1]):
        cln = compact(ln)
        if "openingbalance" in cln and "closing" in cln:
            nums = re.findall(r"[0-9,]+\.\d{2}", lines[i + 1])
            if nums:
                return nums[0]
    return ""


def parse_pdf(pdf_path: str, password: str) -> dict:
    buf = unlock_pdf(pdf_path, password)
    rows = []
    full_text_parts = []
    total_chars = 0
    cached_vlines = None
    col_map = None
    opening_balance = ""
    last_date = ""
    in_summary = False

    with pdfplumber.open(buf) as pdf:
        if not pdf.pages:
            fail("PARSE_ERROR", "PDF has no pages.")

        for page in pdf.pages:
            text = page.extract_text() or ""
            full_text_parts.append(text)
            total_chars += len(re.sub(r"\s+", "", text))

        avg_chars = total_chars / len(pdf.pages)
        log(f"Loaded {len(pdf.pages)} pages, avg_chars_per_page={avg_chars:.1f}")
        if avg_chars < 50:
            fail(
                "SCANNED_PDF_UNSUPPORTED",
                f"Scanned PDF not supported in Phase 1 ({int(avg_chars)} chars/page detected).",
            )

        for idx, page in enumerate(pdf.pages, start=1):
            raw_rows, cached_vlines = extract_page_rows(page, idx, cached_vlines, col_map is not None)
            for raw in raw_rows:
                if len(raw) < 5:
                    continue

                detected = detect_columns_from_header(raw)
                if detected:
                    if col_map != detected:
                        col_map = detected
                        log(f"Page {idx}: detected header column map={col_map} from {raw}")
                    continue

                active_map = col_map
                if active_map is None:
                    if len(raw) == 6:
                        active_map = {"date": 0, "narr": 1, "wdl": 3, "dep": 4, "bal": 5}
                    else:
                        active_map = {"date": 0, "narr": 1, "wdl": 4, "dep": 5, "bal": 6}

                if max(active_map.values()) >= len(raw):
                    continue

                date_s = raw[active_map["date"]]
                narr_s = raw[active_map["narr"]]
                wdl_s = raw[active_map["wdl"]]
                dep_s = raw[active_map["dep"]]
                bal_s = raw[active_map["bal"]]

                joined = " ".join(raw)
                joined_c = compact(joined)
                narr_c = compact(narr_s)

                if "statementsummary" in joined_c:
                    in_summary = True
                    log(f"Page {idx}: reached statement summary, stopping transaction scan")
                    continue
                if in_summary:
                    continue

                if any(p in narr_c for p in OPENING_PHRASES):
                    m_open = DATE_RE.match(date_s)
                    if m_open:
                        last_date = m_open.group(1)
                    if not opening_balance and AMOUNT_RE.match(bal_s) and not rows:
                        opening_balance = bal_s
                        log(f"Page {idx}: captured opening_balance={opening_balance} from '{narr_s}'")
                    else:
                        log(f"Page {idx}: skipped carried-forward row '{narr_s}' (last_date={last_date})")
                    continue

                if narr_c in TOTAL_PHRASES or narr_c.startswith("total"):
                    log(f"Page {idx}: skipped summary row '{narr_s}'")
                    continue

                has_wdl = bool(AMOUNT_RE.match(wdl_s))
                has_dep = bool(AMOUNT_RE.match(dep_s))
                has_bal = bool(AMOUNT_RE.match(bal_s))

                m = DATE_RE.match(date_s)
                if m:
                    last_date = m.group(1)
                    if has_wdl or has_dep or has_bal:
                        rows.append({
                            "date": last_date,
                            "narration": narr_s,
                            "withdrawal": wdl_s if has_wdl else "",
                            "deposit": dep_s if has_dep else "",
                            "balance": bal_s if has_bal else "",
                        })
                elif last_date and (has_wdl or has_dep) and has_bal and not is_stop_line(joined):
                    rows.append({
                        "date": last_date,
                        "narration": narr_s,
                        "withdrawal": wdl_s if has_wdl else "",
                        "deposit": dep_s if has_dep else "",
                        "balance": bal_s,
                    })
                elif rows:
                    if not (has_wdl or has_dep or has_bal) and narr_s and not is_stop_line(joined):
                        rows[-1]["narration"] = (rows[-1]["narration"] + " " + narr_s).strip()

    if not rows:
        sample_lines = [ln.strip() for ln in "\n".join(full_text_parts).splitlines() if ln.strip()][:15]
        log(f"Sample first lines: {sample_lines}")
        fail("NO_TRANSACTIONS_FOUND", "No transaction rows were found in this PDF.")

    if not opening_balance:
        opening_balance = extract_opening_balance_from_text("\n".join(full_text_parts))
        if opening_balance:
            log(f"Captured opening_balance={opening_balance} from summary text")

    log(f"Extracted {len(rows)} transaction rows (opening_balance='{opening_balance}')")
    return {"opening_balance": opening_balance, "rows": rows}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        fail("PARSE_ERROR", "Missing PDF path argument.")
    pdf_file = sys.argv[1]
    pdf_pass = os.environ.get("PDF_PASSWORD", "")
    result = parse_pdf(pdf_file, pdf_pass)
    print(json.dumps(result, ensure_ascii=False))
