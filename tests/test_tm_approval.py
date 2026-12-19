"""Synthetic-only tests for the local Brandex print packet generator."""
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from pypdf import PdfReader
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("tm_approval", ROOT / "scripts/tm-approval/generate.py")
assert SPEC and SPEC.loader
app = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(app)


def case(form="TM-57", **overrides):
    return dict(pdf="700001.pdf", form=form, tm="700001", **{"class": "44"},
                mark="EXAMPLE MARK", applicant="EXAMPLE OWNER", client="X-000", case="001",
                address="Example Business Address", demand_note_ref="TM/REG/000001/2026",
                demand_note_date="2026-04-01") | overrides


def print_fixture(path, form="TM-57", tm="700001", category="44", applicant="EXAMPLE OWNER",
                  ref="TM/REG/000001/2026", issue="01 APRIL 2026"):
    doc = canvas.Canvas(str(path), pagesize=(842, 1191))
    doc.setFillColorRGB(1, 1, 1)
    doc.rect(29, 28, 784, 1134, fill=1, stroke=0)
    doc.setFillColorRGB(0, 0, 0)
    doc.drawString(25, 1171, "12/19/26, 1:57 AM")
    doc.drawString(382, 1133, f"TM {form[-2:]} (ONLINE)")
    doc.drawString(29, 1050, f"I {applicant}, request that Trade Mark No. {tm} in class {category} be processed.")
    if form == "TM-57":
        doc.drawString(29, 1020, f"The reasons for making the application are as under :- DEMAND NOTE {ref}")
        doc.drawString(29, 1004, f"DATED {issue} WAS RECEIVED. RESTORATION IS REQUESTED TO PROCEED WITH FORM TM-11.")
    doc.drawString(29, 959, "Name of signatory: EXAMPLE SIGNATORY")
    doc.drawString(24, 22, "https://example.invalid/ipo-print")
    doc.drawRightString(818, 22, "1/1")
    doc.showPage()
    doc.save()


class ApprovalTest(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)
        self.pdf = self.path / "700001.pdf"

    def generate(self, rows):
        manifest = self.path / "manifest.json"
        manifest.write_text(json.dumps(rows), encoding="utf-8")
        out = self.path / "out"
        return app.run(manifest, out), out

    def test_both_forms_and_blank_approval(self):
        print_fixture(self.pdf)
        second = self.path / "700002.pdf"
        print_fixture(second, "TM-11", "700002")
        code, out = self.generate([case(), case("TM-11", pdf=second.name, tm="700002")])
        self.assertEqual(code, 0)
        pack = PdfReader(out / "Brandex-A4-Print-Pack.pdf")
        self.assertEqual(len(pack.pages), 2)
        page = pack.pages[0]
        self.assertAlmostEqual(float(page.mediabox.height), app.H, places=3)
        self.assertIn("APPROVED BY CEO", page.extract_text())
        self.assertIn("EXAMPLE SIGNATORY", page.extract_text())

    def test_filename_matches_but_print_does_not(self):
        print_fixture(self.pdf, tm="700002")
        with self.assertRaisesRegex(ValueError, "Printed TM number or class"):
            app.packet(case(), self.pdf)

    def test_class_and_applicant_mismatch(self):
        print_fixture(self.pdf, category="35")
        with self.assertRaisesRegex(ValueError, "Printed TM number or class"):
            app.packet(case(), self.pdf)
        print_fixture(self.pdf, applicant="DIFFERENT OWNER")
        with self.assertRaisesRegex(ValueError, "Printed applicant"):
            app.packet(case(), self.pdf)

    def test_stale_demand_note_reference_or_date(self):
        for options in [{"ref": "TM/REG/000002/2026"}, {"issue": "02 APRIL 2026"}]:
            with self.subTest(options=options):
                print_fixture(self.pdf, **options)
                with self.assertRaisesRegex(ValueError, "Current Demand Note"):
                    app.packet(case(), self.pdf)

    def test_bad_case_does_not_stop_batch(self):
        print_fixture(self.pdf)
        second = self.path / "700002.pdf"
        print_fixture(second, tm="700003")
        code, out = self.generate([case(pdf=second.name, tm="700002"), case()])
        self.assertEqual(code, 1)
        self.assertEqual(len(PdfReader(out / "Brandex-A4-Print-Pack.pdf").pages), 1)
        self.assertFalse((out / "TM-57_700002.pdf").exists())

    def test_duplicate_cannot_overwrite(self):
        print_fixture(self.pdf)
        code, out = self.generate([case(), case()])
        self.assertEqual(code, 1)
        self.assertEqual(list(out.iterdir()), [])

    def test_existing_output_directory_is_untouched(self):
        manifest = self.path / "manifest.json"
        manifest.write_text(json.dumps([case()]), encoding="utf-8")
        with self.assertRaises(FileExistsError):
            app.run(manifest, self.path)


if __name__ == "__main__":
    unittest.main()
