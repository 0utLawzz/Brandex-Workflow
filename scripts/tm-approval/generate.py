#!/usr/bin/env python3
"""Make internal A4 review packets from local, text-selectable IPO prints."""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import date, datetime
import io
import json
from pathlib import Path
import re
import sys

import pymupdf
import pdfplumber
from pypdf import PdfReader, PdfWriter
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

W, H = A4
MAX_PDF = 20 * 1024 * 1024
TM = re.compile(r"\bTrade Mark No\.\s*(\d+)\s+in class\s*(\d+)\b", re.I)
STAMP = re.compile(r"\b(\d{1,2}/\d{1,2}/\d{2,4}),\s*(\d{1,2}:\d{2}\s*[AP]M)\b", re.I)
MON = "January February March April May June July August September October November December".split()


def normal(text):
    return " ".join(text.split())


def text_field(row, key, *, required=True):
    value = row.get(key, "")
    if not isinstance(value, str) or any(ord(c) < 32 for c in value):
        raise ValueError(f"Invalid {key}")
    value = normal(value)
    if (required and not value) or len(value) > 240:
        raise ValueError(f"Missing or oversize {key}")
    return value


def verified(row, path, text):
    form = text_field(row, "form")
    number = text_field(row, "tm")
    category = text_field(row, "class")
    applicant = text_field(row, "applicant")
    if form not in {"TM-11", "TM-57"} or not re.fullmatch(r"[0-9]{5,8}", number):
        raise ValueError("Invalid form or TM number")
    if not re.fullmatch(r"[0-9]{1,2}", category) or not 1 <= int(category) <= 45:
        raise ValueError("Invalid trademark class")
    in_name = set(re.findall(r"(?<!\d)\d{5,8}(?!\d)", path.stem))
    if in_name and in_name != {number}:
        raise ValueError("Filename TM number does not match the manifest")
    if set(re.findall(r"\bTM\s*(11|57)\s*\(ONLINE\)", text, re.I)) != {form[-2:]}:
        raise ValueError("IPO form does not match")
    if set(TM.findall(text)) != {(number, category)}:
        raise ValueError("Printed TM number or class does not match")
    if not re.search(r"\b(?:We|I)\s+" + re.escape(applicant) + r"\s*[,;]", text, re.I):
        raise ValueError("Printed applicant does not match")
    ref = text_field(row, "demand_note_ref", required=False)
    issued = text_field(row, "demand_note_date", required=False)
    if bool(ref) != bool(issued):
        raise ValueError("Provide both Demand Note reference and issue date, or neither")
    if ref and not re.fullmatch(r"TM/REG/[0-9]+/[0-9]{4}", ref, re.I):
        raise ValueError("Invalid Demand Note reference")
    day = date.fromisoformat(issued) if issued else None
    if form == "TM-57":
        if not day:
            raise ValueError("Current TM-57 needs a verified Demand Note reference and date")
        printed_date = f"{day.day:02d} {MON[day.month - 1]} {day.year}"
        reason = re.split(r"reasons for making the application are as under\s*[:\-]*", text, maxsplit=1, flags=re.I)
        reason = re.split(r"name of signatory\b", reason[1], maxsplit=1, flags=re.I)[0] if len(reason) == 2 else ""
        if not re.search(r"\bDemand Note\s+" + re.escape(ref) + r"\s+dated\s+" + re.escape(printed_date) + r"\b", reason, re.I):
            raise ValueError("Current Demand Note reference/date not found in TM-57 reason")
    stamp = STAMP.search(text)
    if not stamp:
        raise ValueError("IPO print timestamp not found")
    date_part, time_part = stamp.groups()
    parsed = datetime.strptime(date_part + " " + time_part.upper(),
                               "%m/%d/" + ("%Y" if len(date_part.rsplit("/", 1)[1]) == 4 else "%y") + " %I:%M %p")
    return form, number, category, applicant, ref, day, parsed


def cover(row, identity):
    form, number, category, applicant, ref, day, stamp = identity
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf, pagesize=A4)

    def label(x, y, value, size=10, font="Helvetica", color="#182631", limit=None):
        if limit:
            while stringWidth(value, font, size) > limit and size > 8:
                size -= 0.5
            if stringWidth(value, font, size) > limit:
                raise ValueError("A cover field will not fit the print layout")
        if any(ord(c) > 255 for c in value):
            raise ValueError("The print cover currently supports Latin text only")
        pdf.setFillColor(HexColor(color))
        pdf.setFont(font, size)
        pdf.drawString(x, H - y, value)

    def line(x1, y1, x2, y2, color="#D6DCDC"):
        pdf.setStrokeColor(HexColor(color))
        pdf.setLineWidth(0.65)
        pdf.line(x1, H - y1, x2, H - y2)

    label(32, 48, "BRANDEX LAW ASSOCIATES", 12, "Helvetica-Bold")
    label(449, 48, f"{form} / REVIEW", 10, "Courier")
    line(32, 60, 563, 60, "#C69065")
    label(32, 111, text_field(row, "mark").upper(), 37, "Helvetica-Bold", "#155955", 397)
    label(32, 166, "TM", 13, "Helvetica-Bold")
    label(65, 166, number, 40, "Helvetica-Bold", "#155955", 183)
    label(258, 162, "CLASS " + category, 13, "Courier")
    client = text_field(row, "client")
    if not re.fullmatch(r"[A-Z]-[A-Z0-9]+", client):
        raise ValueError("Client reference must include its verified prefix, e.g. X-000")
    label(441, 108, "CLIENT", 10, "Courier")
    label(440, 157, client[0], 37, "Helvetica-Bold", "#A82C35")
    label(470, 155, client[1:], 25, "Helvetica-Bold", limit=93)
    label(440, 178, "CASE " + text_field(row, "case"), 10, "Courier", limit=123)

    rows = (
        ("APPLICANT", applicant),
        ("TRADING AS", text_field(row, "trading_as", required=False) or "Not recorded"),
        ("ADDRESS", text_field(row, "address")),
        ("DEMAND NOTE", f"{ref} | {day:%d-%m-%Y}" if day else "Not verified"),
        ("PUBLICATION", text_field(row, "publication", required=False) or "Journal reference not verified"),
    )
    for index, (key, value) in enumerate(rows):
        y = 195 + index * 22
        line(32, y, 563, y)
        label(34, y + 15, key, 9, "Courier")
        label(148, y + 15, value, 10, limit=415)
    line(32, 305, 563, 305)
    label(32, 377, "IPO DRAFT PRINT", 9, "Courier")
    label(32, 396, stamp.strftime("%d-%m-%Y | %I:%M %p").replace("| 0", "| "), 12, "Helvetica-Bold")
    label(331, 328, "APPROVED BY CEO", 10, "Helvetica-Bold")
    label(514, 328, "MARK ONE", 8, "Courier")
    for x, word, color in [(332, "APPROVED", "#24734E"), (446, "REJECTED", "#A82C35")]:
        pdf.setStrokeColor(HexColor(color))
        pdf.rect(x, H - 350, 8, 8, fill=0)
        label(x + 14, 350, word, 9, "Helvetica-Bold", color)
    label(331, 369, "Approval confirms payment terms and authorizes the next step.", 7.5)
    line(332, 391, 467, 391, "#627077")
    line(481, 391, 563, 391, "#627077")
    label(332, 404, "Signature", 8)
    label(481, 404, "Date", 8)
    pdf.setDash(3, 3)
    line(51, H / 2, 563, H / 2, "#8D9699")
    pdf.setDash()
    pdf.setStrokeColor(HexColor("#667176"))
    for dy in (-2.6, 2.6):
        pdf.circle(36, H / 2 + dy, 2.5, fill=0)
    line(38, H / 2 - 2, 48, H / 2 + 4, "#667176")
    line(38, H / 2 + 2, 48, H / 2 - 4, "#667176")
    pdf.showPage()
    pdf.save()
    buf.seek(0)
    return buf


def source_bands(page):
    """Crop only empty margins and an empty gap before the footer."""
    boxes = [(o["x0"], o["top"], o["x1"], o["bottom"])
             for k in ("char", "rect", "line", "curve", "image") for o in page.objects.get(k, ())
             if not (k == "rect" and o.get("fill") and not o.get("stroke")
                     and o.get("non_stroking_color") in (1, (1,), (1, 1, 1)))]
    if not boxes or any(l < -0.5 or t < -0.5 or r > page.width + 0.5 or b > page.height + 0.5
                       for l, t, r, b in boxes):
        raise ValueError("Printed artwork falls outside the page")
    merged = []
    for top, bottom in sorted((t, b) for _, t, _, b in boxes):
        if merged and top <= merged[-1][1] + 0.75:
            merged[-1][1] = max(merged[-1][1], bottom)
        else:
            merged.append([top, bottom])
    left, right = max(0, min(b[0] for b in boxes) - 5), min(page.width, max(b[2] for b in boxes) + 5)
    top, bottom = max(0, merged[0][0] - 4), min(page.height, merged[-1][1] + 4)
    gaps = [(n[0] - p[1], p[1], n[0]) for p, n in zip(merged, merged[1:], strict=False)
            if n[0] >= page.height * 0.85 and n[0] - p[1] >= 50]
    if not gaps:
        return [(left, top, right, bottom)]
    _, before, after = max(gaps)
    return [(left, top, right, before + 4), (left, after - 4, right, bottom)]


def packet(row, path):
    if path.suffix.lower() != ".pdf" or not path.is_file() or path.stat().st_size > MAX_PDF:
        raise ValueError("Expected a local PDF up to 20 MiB")
    reader = PdfReader(path)
    if reader.is_encrypted or len(reader.pages) != 1:
        raise ValueError("Expected an unencrypted, single-page IPO print")
    source = reader.pages[0]
    if source.rotation != 0 or tuple(source.cropbox) != tuple(source.mediabox) or tuple(source.mediabox)[:2] != (0, 0):
        raise ValueError("Rotated or pre-cropped IPO print is not supported")
    with pdfplumber.open(path) as ipo:
        page = ipo.pages[0]
        original = normal(page.extract_text() or "")
        identity = verified(row, path, original)
        bands = source_bands(page)

    available = H / 2 - 46
    gap = 8
    scale = min((W - 50) / (bands[0][2] - bands[0][0]),
                (available - gap * (len(bands) - 1)) / sum(b[3] - b[1] for b in bands))
    if scale < 0.48:
        raise ValueError("IPO print will be too small on half A4")
    dst_top = H / 2 + 20
    with pymupdf.open(path) as original_pdf, pymupdf.open(stream=cover(row, identity), filetype="pdf") as output:
        page = output[0]
        for left, top, right, bottom in bands:
            width = (right - left) * scale
            x = (W - width) / 2
            height = (bottom - top) * scale
            clip = pymupdf.Rect(left, top, right, bottom)
            target = pymupdf.Rect(x, dst_top, x + width, dst_top + height)
            page.show_pdf_page(target, original_pdf, 0, clip=clip)
            dst_top += height + gap
        source_words = Counter(normal(original_pdf[0].get_text()).split())
        lower = pymupdf.Rect(0, H / 2 + 3, W, H)
        if Counter(normal(page.get_text(clip=lower)).split()) != source_words:
            raise ValueError("Placed IPO text does not match original")
        data = output.tobytes(garbage=4, deflate=True)
    return identity[:2], data


def run(manifest, out):
    if manifest.stat().st_size > 1024 * 1024:
        raise ValueError("Manifest exceeds 1 MiB")
    rows = json.loads(manifest.read_text(encoding="utf-8"))
    if not isinstance(rows, list) or not 1 <= len(rows) <= 64:
        raise ValueError("Manifest must be a JSON array of 1 to 64 cases")
    # Always use a fresh directory so a run cannot overwrite an older packet.
    out.mkdir(parents=True, exist_ok=False)
    identities = Counter((r.get("form"), r.get("tm")) for r in rows if isinstance(r, dict)
                         and isinstance(r.get("form"), str) and isinstance(r.get("tm"), str))
    errors = 0
    pack = PdfWriter()
    for index, row in enumerate(rows, 1):
        try:
            if not isinstance(row, dict):
                raise ValueError("Expected a case object")
            key = (text_field(row, "form"), text_field(row, "tm"))
            if identities[key] != 1:
                raise ValueError("Duplicate or invalid form/TM pair")
            relative = Path(text_field(row, "pdf"))
            if relative.is_absolute() or ".." in relative.parts:
                raise ValueError("PDF path must be relative to the manifest folder")
            path = (manifest.parent / relative).resolve()
            if not path.is_relative_to(manifest.parent.resolve()):
                raise ValueError("PDF path escapes the manifest folder")
            (form, tm), data = packet(row, path)
            name = f"{form}_{tm}.pdf"
            (out / name).write_bytes(data)
            pack.append(PdfReader(io.BytesIO(data)))
            print(f"OK row {index}: {name}")
        except (ValueError, OSError) as err:
            print(f"Skipped row {index}: {err}", file=sys.stderr)
            errors += 1
        except Exception as err:
            # Third-party parsers can include PDF contents or local paths in messages.
            print(f"Skipped row {index}: PDF processing failed ({type(err).__name__})", file=sys.stderr)
            errors += 1
    if pack.pages:
        pack.write(out / "Brandex-A4-Print-Pack.pdf")
    return 1 if errors else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--out", type=Path, required=True, help="new private output directory")
    args = parser.parse_args()
    try:
        return run(args.manifest, args.out)
    except (ValueError, OSError) as err:
        parser.exit(2, f"Cannot generate packets: {err}\n")


if __name__ == "__main__":
    raise SystemExit(main())
