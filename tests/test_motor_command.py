"""Offline button-frame encoder: byte-exact reproduction, guards, and the no-I/O import rule."""

import ast
import os
import subprocess
import sys
import unittest

sys.path.insert(0, "tools")
import ipilot_decode as d  # noqa: E402
import motor_command as mc  # noqa: E402

BANNED = {"socket", "bluetooth", "serial", "ssl", "select", "selectors", "asyncio", "urllib",
          "http", "requests", "subprocess", "ctypes", "bleak", "usb", "pty"}
SELF = "tools/motor_command.py"
CAPTURES = all(os.path.exists(f"evidence/{n}.btsnoop") for n in ("ipilot", "map", "verify"))
NEED = unittest.skipUnless(CAPTURES, "evidence/{ipilot,map,verify}.btsnoop are withheld from the public tree")


class EncoderTest(unittest.TestCase):
    @NEED
    def test_every_button_code_matches_a_recorded_frame(self):
        seen = {}
        for name in ("ipilot", "map", "verify"):
            dec = d.decode_capture(open(f"evidence/{name}.btsnoop", "rb").read())
            for a in dec["app_frames"]:
                if a.type == 1 and a.frame.channel[3] == "sent" and a.body[2] in d.MAPPED_CODES \
                        and a.body[1] == 0x15:
                    seen.setdefault(a.body[2], (a.body[0], mc.wire_bytes(a.frame)))
        self.assertEqual(set(seen), set(d.MAPPED_CODES))
        for code, (seq, raw) in seen.items():
            self.assertEqual(mc.encode_button(code, seq), raw, hex(code))

    def test_fcs_is_the_decoders_and_covers_address_control_only(self):
        for code in d.MAPPED_CODES:
            f = mc.encode_button(code, 0)
            self.assertEqual(f[-1], d.fcs8(f[:2]))
            self.assertEqual(f[-1], mc.encode_button(code, 3)[-1])  # UIH FCS ignores payload
        self.assertNotEqual(d.fcs8(bytes([0xDB ^ 1, 0xFF])), mc.encode_button(0x11, 0)[-1])
        self.assertIs(mc.fcs8, d.fcs8)

    def test_unknown_codes_raise(self):
        for code in (0x00, 0xF1, 0xFF, 0xF3, 0x12):
            with self.assertRaises(ValueError):
                mc.encode_button(code, 0)
        with self.assertRaises(ValueError):
            mc.encode_button(0x11, 4)

    def test_sequence_cycles_in_range(self):
        s = mc.Sequence()
        got = [s.next() for _ in range(9)]
        self.assertEqual(got, [0, 1, 2, 3, 0, 1, 2, 3, 0])

    def test_marker_is_0x15(self):
        self.assertEqual(mc.encode_button(0x11, 0)[9], 0x15)

    def test_module_has_no_network_serial_or_bluetooth_imports(self):
        names = set()
        for n in ast.walk(ast.parse(open(SELF).read())):
            if isinstance(n, ast.Import):
                names |= {a.name.split(".")[0] for a in n.names}
            elif isinstance(n, ast.ImportFrom):
                names.add((n.module or "").split(".")[0])
        self.assertFalse(names & BANNED, names & BANNED)

    @NEED
    def test_self_test_passes_on_full_corpus(self):
        r = subprocess.run([sys.executable, SELF, "--self-test"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("7164", r.stdout)
        self.assertIn("56/56", r.stdout)


if __name__ == "__main__":
    unittest.main()
