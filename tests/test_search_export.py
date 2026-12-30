"""Check the interactive search export without requiring a browser in CI."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from export_web_epub import build


class SearchExportTests(unittest.TestCase):
    def test_finder_stays_out_of_print_and_epub_input(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            docs = root / "docs"
            docs.mkdir()
            (docs / "SUMMARY.md").write_text("- [第一节](README.md)\n", encoding="utf8")
            (docs / "README.md").write_text("# 第一节\n\n正文", encoding="utf8")
            dest = root / "out"
            build(docs, dest, with_epub=False)
            html = (dest / "html/index.html").read_text(encoding="utf8")
            self.assertIn('id="book-finder"', html)
            self.assertIn('src="search.js"', html)
            self.assertEqual((dest / "html/search.js").read_bytes(),
                             (ROOT / "export-assets/search.js").read_bytes())
            static = (dest / "book-export.html").read_text(encoding="utf8")
            self.assertNotIn("book-finder", static)
            self.assertNotIn("search.js", static)

    @unittest.skipUnless(shutil.which("node"), "Node.js is required for browser search logic")
    def test_search_logic(self):
        subprocess.run(["node", "--test", "tests/offline-search.test.cjs"], cwd=ROOT, check=True)
