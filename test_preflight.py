import csv
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

SCRIPT = Path(__file__).with_name("preflight.py")


class PreflightTests(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)
        self.source = self.root / "source"
        self.source.mkdir()
        self.destination = self.root / "output"

    def fixture(self):
        photo = Image.new("RGBA", (200, 200))
        photo.paste("red", (60, 60, 140, 140))
        photo.save(self.source / "shoe.webp", lossless=True)

    def cli(self, *args):
        return subprocess.run([sys.executable, str(SCRIPT), str(self.source),
                               str(self.destination), *args], capture_output=True, text=True)

    def rows(self):
        with (self.destination / "report.csv").open(encoding="utf-8", newline="") as fp:
            return list(csv.DictReader(fp))

    def test_review_reports_small_transparent_subject(self):
        self.fixture()
        self.assertEqual(self.cli("--side", "200").returncode, 0)
        row = self.rows()[0]
        self.assertEqual(row["fill_percent"], "40.0")
        self.assertEqual(row["status"], "review")
        self.assertEqual(row["converted_file"], "")
        self.assertIn("data:image/jpeg;base64,", (self.destination / "report.html").read_text())

    def test_png_is_square_transparent_and_preserves_original(self):
        self.fixture()
        original = (self.source / "shoe.webp").read_bytes()
        self.assertEqual(self.cli("--side", "200", "--format", "png").returncode, 0)
        with Image.open(self.destination / "photo-0001.png") as photo:
            self.assertEqual(photo.size, (200, 200))
            self.assertEqual(photo.getpixel((0, 0))[3], 0)
            self.assertEqual(photo.getpixel((100, 100)), (255, 0, 0, 255))
        self.assertEqual((self.source / "shoe.webp").read_bytes(), original)

    def test_jpeg_uses_requested_matte(self):
        self.fixture()
        self.assertEqual(self.cli("--side", "200", "--format", "jpg", "--background", "#ffffff").returncode, 0)
        with Image.open(self.destination / "photo-0001.jpg") as photo:
            self.assertEqual(photo.mode, "RGB")
            self.assertGreater(min(photo.getpixel((0, 0))), 248)

    def test_exif_orientation_precedes_measurement(self):
        photo = Image.new("RGB", (80, 160), "blue")
        exif = photo.getexif()
        exif[274] = 6
        photo.save(self.source / "portrait.jpg", exif=exif)
        self.assertEqual(self.cli().returncode, 0)
        self.assertEqual((self.rows()[0]["width"], self.rows()[0]["height"]), ("160", "80"))

    def test_animated_file_is_not_silently_flattened(self):
        photo = Image.new("RGBA", (32, 32), "red")
        photo.save(self.source / "spin.webp", save_all=True,
                   append_images=[Image.new("RGBA", (32, 32), "blue")], duration=100)
        self.assertEqual(self.cli("--format", "png").returncode, 1)
        self.assertIn("Animated", self.rows()[0]["notes"])
        self.assertFalse(list(self.destination.glob("*.png")))

    def test_corrupt_file_skipped_but_other_file_converted(self):
        self.fixture()
        (self.source / "<broken>.png").write_bytes(b"not an image")
        self.assertEqual(self.cli("--format", "jpg").returncode, 1)
        self.assertEqual(len(list(self.destination.glob("*.jpg"))), 1)
        self.assertIn("&lt;broken&gt;.png", (self.destination / "report.html").read_text())

    def test_existing_output_is_refused(self):
        self.fixture()
        self.destination.mkdir()
        self.assertEqual(self.cli().returncode, 2)

    def test_csv_dangerous_prefix_is_escaped(self):
        Image.new("RGB", (128, 128)).save(self.source / "=1+1.png")
        self.assertEqual(self.cli().returncode, 0)
        self.assertEqual(self.rows()[0]["file"], "'=1+1.png")


if __name__ == "__main__":
    unittest.main()
