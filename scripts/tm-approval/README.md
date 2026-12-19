# TM-11 / TM-57 A4 approval packets

This local **Generate & Preview** tool is for existing trademark cases, after staff have downloaded the original IPO Review prints. It does not create a case. The live **Create Case** page (Initial Trademark) and its Save & Open HTML Doc Studio action are unchanged. For future UI integration, the intended entry point is an existing case in Records, with a link to Doc Studio if preview is useful. The local tool does not access IPO, Drive, the database, or any network service.

## Run

Use Python 3.10 or later. Install the local tool's dependencies in a virtual environment, then run with paths outside the checkout:

```sh
python -m venv .venv
# Activate .venv before installing the dependencies.
python -m pip install -r scripts/tm-approval/requirements.txt
python scripts/tm-approval/generate.py /path/to/private/batch.json --out /path/to/private/new-print-run
```

Keep input PDFs, manifests, and output PDFs outside the Git checkout. Enter case fields from verified records; the script does not assign a case number or determine Trading As. Put source PDFs next to the manifest or under it. This synthetic one-case manifest illustrates the required format:

```json
[
  {
    "pdf": "IPO-700001.pdf",
    "form": "TM-57",
    "tm": "700001",
    "class": "44",
    "mark": "EXAMPLE MARK",
    "applicant": "EXAMPLE OWNER",
    "trading_as": "EXAMPLE BUSINESS",
    "address": "EXAMPLE BUSINESS ADDRESS",
    "client": "X-000",
    "case": "001",
    "demand_note_ref": "TM/REG/000001/2026",
    "demand_note_date": "2026-04-01",
    "publication": "Trade Marks Journal No. 000 | April 2026"
  }
]
```

- Supply only verified journal information; omit the publication field to show that it was not verified. TM-11 may omit both Demand Note fields. TM-57 requires both to match **inside the original printed restoration reason**. Do not substitute an abandonment-letter date for a Demand Note date.
- Each source must be a current, single-page, text-selectable IPO browser print, up to 20 MiB, with its print timestamp. Scans, pre-cropped, encrypted and rotated prints are not supported. A named TM number, if present in the filename, must agree with the printed number. Applicant and class are checked against the actual PDF. The branded cover currently supports Latin characters.
- Each successful row produces `TM-11_<TM>.pdf` or `TM-57_<TM>.pdf`; a second PDF combines all successful rows in manifest order. Mismatches are skipped individually. A nonzero exit means the combined pack may be partial; check the skipped rows before using it as a complete batch. The output directory must be new to prevent silent replacement.
- Print on **A4, Actual Size (100%)**. The center cut line separates the Brandex cover from the unchanged IPO artwork, which stays vector/text. The CEO boxes, date and signature are blank. Nothing generated here proves payment or submission; staff review the output and handle filing and Drive placement separately.

## Verify

```sh
python -m unittest discover -s tests -p test_tm_approval.py
```

The synthetic tests cover both forms, a mismatched number and applicant, stale TM-57 references/dates, duplicate cases, and a partial batch. No production case data or IPO files are included in the repo.
