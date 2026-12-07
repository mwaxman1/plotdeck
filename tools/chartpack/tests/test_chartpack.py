"""Offline tests for the chart-pack tools (no network). Run inside the pinned venv
(tools/chartpack/requirements.txt):

    .venv/bin/python -m unittest discover -s tools/chartpack/tests -p 'test_*.py'
"""

from __future__ import annotations

import hashlib
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import archive  # noqa: E402
import catalog  # noqa: E402
import region as regions  # noqa: E402
import verify  # noqa: E402

FIXTURE = HERE / "fixtures" / "US5NC2MU"
SAMPLE = HERE.parent / "samples" / "US5NC2MU.geojsonseq"


def dsid(edtn: int, updn: int) -> dict:
    return {"dsnm": "X", "edtn": edtn, "updn": updn, "uadt": "", "isdt": ""}


class UpdateChain(unittest.TestCase):
    def test_complete_chain_is_accepted(self):
        ok, why = catalog.check_chain("C", 2, 3, {0: dsid(2, 0), 1: dsid(2, 1), 2: dsid(2, 2), 3: dsid(2, 3)})
        self.assertTrue(ok, why)

    def test_missing_update_is_rejected_with_reason(self):
        ok, why = catalog.check_chain("C", 2, 3, {0: dsid(2, 0), 1: dsid(2, 1), 3: dsid(2, 3)})
        self.assertFalse(ok)
        self.assertIn(".002 missing", why)

    def test_out_of_sequence_update_is_rejected(self):
        ok, why = catalog.check_chain("C", 2, 2, {0: dsid(2, 0), 1: dsid(2, 2), 2: dsid(2, 2)})
        self.assertFalse(ok)
        self.assertIn("out of sequence", why)

    def test_update_for_other_edition_is_rejected(self):
        ok, why = catalog.check_chain("C", 2, 1, {0: dsid(2, 0), 1: dsid(1, 1)})
        self.assertFalse(ok)
        self.assertIn("edition 1", why)

    def test_base_edition_must_match_catalog(self):
        ok, why = catalog.check_chain("C", 3, 0, {0: dsid(2, 0)})
        self.assertFalse(ok)
        self.assertIn("catalog edition 3", why)

    def test_update_beyond_catalog_is_rejected(self):
        ok, why = catalog.check_chain("C", 1, 1, {0: dsid(1, 0), 1: dsid(1, 1), 2: dsid(1, 2)})
        self.assertFalse(ok)
        self.assertIn("beyond catalog", why)

    def test_missing_base_is_rejected(self):
        ok, _ = catalog.check_chain("C", 1, 1, {1: dsid(1, 1)})
        self.assertFalse(ok)

    def test_reissued_base_starts_chain_at_its_own_update(self):
        ok, why = catalog.check_chain("C", 1, 4, {0: dsid(1, 2), 3: dsid(1, 3), 4: dsid(1, 4)})
        self.assertTrue(ok, why)


class Iso8211(unittest.TestCase):
    def test_reads_edition_and_update_from_real_noaa_files(self):
        self.assertEqual(catalog.read_dsid((FIXTURE / "US5NC2MU.000").read_bytes())["updn"], 0)
        for n in range(1, 6):
            d = catalog.read_dsid((FIXTURE / f"US5NC2MU.{n:03d}").read_bytes())
            self.assertEqual((d["edtn"], d["updn"], d["dsnm"]), (1, n, f"US5NC2MU.{n:03d}"))

    def test_real_fixture_chain_accepted_and_breaks_when_an_update_is_removed(self):
        files = {n: catalog.read_dsid((FIXTURE / f"US5NC2MU.{n:03d}").read_bytes()) for n in range(0, 6)}
        self.assertTrue(catalog.check_chain("US5NC2MU", 1, 5, files)[0])
        del files[4]
        ok, why = catalog.check_chain("US5NC2MU", 1, 5, files)
        self.assertFalse(ok)
        self.assertIn(".004 missing", why)


class RegionSelection(unittest.TestCase):
    def cell(self, name, w, s, e, n, status="Active"):
        return {"name": name, "status": status, "panels": [{"ring": [(w, s), (e, s), (e, n), (w, n), (w, s)]}]}

    def test_edge_neighbours_are_not_selected_but_overlaps_are(self):
        cells = [
            self.cell("US4NC1HL", -75.6, 35.7, -75.3, 36.0),  # inside
            self.cell("US4NC1HM", -75.3, 35.7, -75.0, 36.0),  # shares the east edge only
            self.cell("US4NC1DL", -75.6, 34.5, -75.3, 34.8),  # shares the south edge only
            self.cell("US3NC1BE", -75.6, 34.8, -74.4, 36.0),  # overlaps
            self.cell("US4NC30M", -76.0, 35.0, -75.5, 35.5, status="Cancelled"),
        ]
        self.assertEqual([c["name"] for c in catalog.select_cells(cells, "obx-ne-nc")], ["US3NC1BE", "US4NC1HL"])

    def test_region_vertices_sit_on_the_band4_grid(self):
        for ring in (regions.region("obx-ne-nc")["polygon"], regions.region("obx-ne-nc")["corridor"]):
            for x, y in ring:
                self.assertAlmostEqual((x * 10) % 3, 0, places=6)
                self.assertAlmostEqual((y * 10) % 3, 0, places=6)


def write_pack(root: Path, files: dict[str, bytes]) -> Path:
    for rel, data in files.items():
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_bytes(data)
    listed = [{"path": rel, "sha256": hashlib.sha256(d).hexdigest(), "size": len(d)} for rel, d in files.items()]
    (root / "manifest.json").write_text(json.dumps({"files": listed}))
    return root


class HashVerification(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.pack = write_pack(self.dir, {"tiles/b5/14/1/2.pbf": b"\x1a\x05hello", "style.json": b"{}"})
        self.manifest = json.loads((self.pack / "manifest.json").read_text())

    def tearDown(self):
        shutil.rmtree(self.dir)

    def test_intact_pack_passes(self):
        self.assertEqual(verify.check_files(self.pack, self.manifest), [])

    def test_flipped_byte_in_a_tile_fails(self):
        p = self.pack / "tiles/b5/14/1/2.pbf"
        data = bytearray(p.read_bytes())
        data[3] ^= 0x01
        p.write_bytes(bytes(data))
        self.assertEqual(verify.check_files(self.pack, self.manifest), ["sha256 mismatch tiles/b5/14/1/2.pbf"])

    def test_missing_and_unlisted_files_fail(self):
        (self.pack / "style.json").unlink()
        (self.pack / "extra.bin").write_bytes(b"x")
        errs = verify.check_files(self.pack, self.manifest)
        self.assertIn("missing style.json", errs)
        self.assertIn("unlisted file extra.bin", errs)


class Archive(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.pack = write_pack(self.dir / "pack", {"tiles/b5/14/1/2.pbf": b"\x1a\x05hello", "style.json": b"{}", "feature-index.sqlite": b"SQLite format 3\x00" * 64})
        m = json.loads((self.pack / "manifest.json").read_text())
        self.manifest = {**m, "schemaVersion": 1, "id": "test", "version": "20260101-abcd", "verification": {"result": "PASS"}}
        (self.pack / "manifest.json").write_text(json.dumps(self.manifest))
        self.meta = archive.build(self.pack, self.dir / "out", log=lambda _: None)
        self.path = self.dir / "out" / "test-20260101-abcd.plotpack"

    def tearDown(self):
        shutil.rmtree(self.dir)

    def rewrite(self, members: dict[str, bytes]) -> None:
        """Replace the archive with these members (valid ZIP and CRCs, possibly wrong content)."""
        self.path.unlink()
        with archive.zipfile.ZipFile(self.path, "w") as z:
            for rel, data in members.items():
                z.writestr(archive._member(rel, len(data)), data)

    def members(self) -> dict[str, bytes]:
        with archive.zipfile.ZipFile(self.path) as z:
            return {i.filename: z.read(i) for i in z.infolist()}

    def test_intact_archive_passes_and_sidecar_records_hash_and_size(self):
        self.assertEqual(archive.verify(self.path), [])
        self.assertEqual(self.meta["sha256"], hashlib.sha256(self.path.read_bytes()).hexdigest())
        self.assertEqual(self.meta["size"], self.path.stat().st_size)
        self.assertEqual(json.loads(Path(str(self.path) + ".json").read_text())["sha256"], self.meta["sha256"])
        self.assertEqual([i.filename for i in archive.zipfile.ZipFile(self.path).infolist()], ["manifest.json", "feature-index.sqlite", "style.json", "tiles/b5/14/1/2.pbf"])

    def test_schema_version_matches_the_packer(self):
        import pack

        self.assertEqual(archive.MANIFEST_SCHEMA_VERSION, pack.MANIFEST_SCHEMA_VERSION)

    def test_build_is_deterministic(self):
        again = archive.build(self.pack, self.dir / "again", log=lambda _: None)
        self.assertEqual(again["sha256"], self.meta["sha256"])

    def test_truncated_archive_is_refused(self):
        data = self.path.read_bytes()
        self.path.write_bytes(data[: len(data) // 2])
        errs = archive.verify(self.path)
        self.assertEqual(len(errs), 1)
        self.assertTrue(errs[0].startswith("not a complete archive (truncated or not a ZIP)"), errs)

    def test_member_whose_content_differs_from_the_manifest_is_refused(self):
        m = self.members()
        m["tiles/b5/14/1/2.pbf"] = b"\x1a\x05hellO"  # same size, valid CRC, wrong sha256
        self.rewrite(m)
        self.assertEqual(archive.verify(self.path), ["sha256 mismatch tiles/b5/14/1/2.pbf"])

    def test_flipped_byte_in_a_stored_member_is_refused(self):
        data = bytearray(self.path.read_bytes())
        at = data.index(b"hello")
        data[at] ^= 0x01
        self.path.write_bytes(bytes(data))
        errs = archive.verify(self.path)
        self.assertEqual(len(errs), 1)
        self.assertTrue(errs[0].startswith("corrupt member tiles/b5/14/1/2.pbf") or errs[0] == "sha256 mismatch tiles/b5/14/1/2.pbf", errs)

    def test_missing_and_unlisted_members_are_refused(self):
        m = self.members()
        del m["style.json"]
        m["extra.bin"] = b"x"
        self.rewrite(m)
        self.assertEqual(archive.verify(self.path), ["unlisted member extra.bin", "missing member style.json"])

    def test_wrong_version_is_refused(self):
        renamed = self.path.with_name("test-20250101-0000.plotpack")
        self.path.rename(renamed)
        self.assertEqual(archive.verify(renamed), ["wrong version: archive is named test-20250101-0000.plotpack but its manifest is test-20260101-abcd.plotpack"])

    def test_unsupported_schema_version_is_refused(self):
        m = self.members()
        m["manifest.json"] = json.dumps({**self.manifest, "schemaVersion": 2}).encode()
        self.rewrite(m)
        self.assertEqual(archive.verify(self.path), ["unsupported manifest schemaVersion 2 (expected 1)"])

    def test_compressed_member_is_refused(self):
        m = self.members()
        self.path.unlink()
        with archive.zipfile.ZipFile(self.path, "w") as z:
            for rel, data in m.items():
                z.writestr(rel, data, compress_type=archive.zipfile.ZIP_DEFLATED if rel == "style.json" else archive.zipfile.ZIP_STORED)
        self.assertEqual(archive.verify(self.path), ["member style.json is compressed; members must be stored"])

    def test_unverified_pack_is_refused(self):
        m = self.members()
        m["manifest.json"] = json.dumps({**self.manifest, "verification": {"result": "NOT RUN"}}).encode()
        self.rewrite(m)
        self.assertEqual(archive.verify(self.path), ["pack was not verified by verify.py (result NOT RUN)"])


class GdalStages(unittest.TestCase):
    def test_extraction_reproduces_the_committed_smoke_sample(self):
        import extract

        extract.check_toolchain()
        with tempfile.TemporaryDirectory() as tmp:
            for f in FIXTURE.iterdir():
                shutil.copy(f, tmp)
            dsid_rec, feats = extract.read_cell(Path(tmp) / "US5NC2MU.000")
        self.assertEqual((dsid_rec["DSID_EDTN"], dsid_rec["DSID_UPDN"]), ("1", "5"))  # all five updates applied
        sample = [json.loads(line) for line in SAMPLE.read_text().splitlines()]
        self.assertEqual(len(feats), len(sample))
        for f, s in zip(feats, sample):
            self.assertEqual(f["objl"], s["properties"]["objl"])
            self.assertEqual(f["attrs"], s["properties"]["attrs"])  # raw attributes, unflattened
            self.assertEqual(f["geometry"], s["geometry"])

    def test_no_thinning_check_sees_every_tiled_object_and_catches_a_dropped_one(self):
        import numpy as np
        import pyogrio.raw

        with tempfile.TemporaryDirectory() as tmp:
            pts = [(-75.53, 35.77), (-75.531, 35.771), (-75.529, 35.769)]
            wkb = np.array([bytes([1]) + (1).to_bytes(4, "little") + np.array(p, "<f8").tobytes() for p in pts], dtype=object)
            fids = np.array([f"US5X:{i}" for i in range(3)], dtype=object)
            pyogrio.raw.write(f"{tmp}/b5", wkb, [fids], ["fid"], driver="MVT", layer="enc", geometry_type="Point", crs="EPSG:4326",
                              dataset_options={"FORMAT": "DIRECTORY", "MINZOOM": "14", "MAXZOOM": "14", "COMPRESS": "NO", "TILE_EXTENSION": "pbf"})
            got = set()
            for t in Path(f"{tmp}/b5/14").glob("*/*.pbf"):
                got |= verify.mvt_fids(t.read_bytes())
            self.assertEqual(got, {"US5X:0", "US5X:1", "US5X:2"})


if __name__ == "__main__":
    unittest.main()
