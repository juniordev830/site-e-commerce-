from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from package import ROOT, pack

class PackageTests(unittest.TestCase):
    def test_existing_output_preserved(self):
        with TemporaryDirectory() as folder:
            target = Path(folder) / "existing.zip"
            target.write_bytes(b"previous")
            with self.assertRaises(FileExistsError):
                pack(target)
            self.assertEqual(target.read_bytes(), b"previous")

    def test_reject_internal(self):
        with self.assertRaises(ValueError):
            pack(ROOT / "README.md")

    def test_reject_link_ancestor(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "link").symlink_to(root, target_is_directory=True)
            with self.assertRaises(ValueError):
                pack(root / "link" / "output.zip")
            self.assertFalse((root / "output.zip").exists())

if __name__ == "__main__":
    unittest.main()
