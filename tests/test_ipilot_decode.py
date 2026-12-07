"""Synthetic-fixture tests for the strict offline decoder.

All fixtures are generated here from the protocol grammar; no raw capture
payloads are copied.  Every test exercises behaviour through the decoder's
public functions, not its source text.
"""

import struct
import sys
import unittest

sys.path.insert(0, "tools")
import ipilot_decode as d  # noqa: E402

BASE_US = 1_700_000_000_000_000  # arbitrary fixed epoch, µs


def snoop_bytes(records):
    """records: iterable of (unix_us, flags, payload)."""
    out = d.MAGIC + struct.pack(">II", 1, d.H4_DATALINK)
    for unix_us, flags, payload in records:
        out += struct.pack(">IIIIq", len(payload), len(payload), flags, 0,
                           unix_us + d.SNOOP_EPOCH_US)
        out += payload
    return out


def h4_conn(handle):
    return bytes([d.H4_EVENT, 0x03, 11, 0x00]) + struct.pack("<H", handle) + b"\x01" * 8


def h4_disc(handle):
    return bytes([d.H4_EVENT, 0x05, 4, 0x00]) + struct.pack("<H", handle) + b"\x13"


def h4_acl(handle, pb, data, flags=0):
    hf = (handle & 0x0FFF) | (pb << 12)
    return bytes([d.H4_ACL]) + struct.pack("<HH", hf, len(data)) + data


def l2_sdu(cid, payload, offset=0):
    return struct.pack("<HH", len(payload), cid) + payload


def rfcomm_uih(dlci, payload, credits=1, cr=1, with_pf=True):
    addr = (dlci << 2) | (cr << 1) | 0x01
    ctrl = 0xEF | (0x10 if with_pf else 0)
    lb = (len(payload) << 1) | 0x01
    frame = bytes([addr, ctrl, lb])
    if with_pf:
        frame += bytes([credits if credits is not None else 1])
    frame += payload
    return frame + bytes([d.fcs8(frame[:2])])


def rfcomm_non_uih(dlci, ctrl, payload=b""):
    # non-UIH FCS covers address+control+length, not the payload
    addr = (dlci << 2) | 0x03
    lb = (len(payload) << 1) | 0x01
    hdr = bytes([addr, ctrl, lb])
    return hdr + payload + bytes([d.fcs8(hdr)])


def app_button(code, seq=0x01, marker=0x15):
    return bytes([0x50, 0x01, 0x08, 0x00, seq, marker, code, 0, 0, 0, 0, 0])


def button_record(unix_us, code, handle=5, flags=0, seq=0x01, marker=0x15, dlci=54):
    """A complete record carrying one button/status event."""
    return (unix_us, flags,
            h4_acl(handle, 0b10, l2_sdu(0x0066, rfcomm_uih(dlci, app_button(code, seq, marker)))))


class TestBtsnoopFileLayer(unittest.TestCase):
    def test_direction_flags_zero_and_one(self):
        data = snoop_bytes([(BASE_US, 0, h4_acl(1, 0b10, l2_sdu(1, b"\x00\x01"))),
                            (BASE_US + 1000, 1, h4_acl(1, 0b10, l2_sdu(1, b"\x00\x02")))])
        cap = d.parse_btsnoop(data)
        self.assertEqual([r.direction for r in cap.records], ["sent", "rcvd"])
        self.assertEqual([r.frame_number for r in cap.records], [1, 2])

    def test_clock_conversion_roundtrip(self):
        data = snoop_bytes([(BASE_US, 0, h4_conn(3))])
        cap = d.parse_btsnoop(data)
        self.assertEqual(cap.records[0].unix_us, BASE_US)
        self.assertEqual(cap.records[0].raw_ts, BASE_US + d.SNOOP_EPOCH_US)

    def test_bad_magic(self):
        with self.assertRaises(d.DecodeError):
            d.parse_btsnoop(b"notnoop\x00" + struct.pack(">II", 1, 1002))

    def test_bad_version_and_datalink(self):
        good = b"btsnoop\x00" + struct.pack(">II", 1, 1002) + b"\x00" * 24
        with self.assertRaises(d.DecodeError):
            d.parse_btsnoop(b"btsnoop\x00" + struct.pack(">II", 2, 1002))
        with self.assertRaises(d.DecodeError):
            d.parse_btsnoop(b"btsnoop\x00" + struct.pack(">II", 1, 1001))

    def test_cumulative_drops_fail(self):
        body = b"btsnoop\x00" + struct.pack(">II", 1, 1002)
        body += struct.pack(">IIIIq", 1, 1, 0, 2, BASE_US + d.SNOOP_EPOCH_US) + b"\x02"
        with self.assertRaises(d.DecodeError):
            d.parse_btsnoop(body)

    def test_included_exceeds_original_fails(self):
        body = b"btsnoop\x00" + struct.pack(">II", 1, 1002)
        body += struct.pack(">IIIIq", 1, 2, 0, 0, BASE_US + d.SNOOP_EPOCH_US) + b"\x02\x03"
        with self.assertRaises(d.DecodeError):
            d.parse_btsnoop(body)

    def test_truncated_payload_and_trailing_bytes_fail(self):
        head = b"btsnoop\x00" + struct.pack(">II", 1, 1002)
        with self.assertRaises(d.DecodeError):
            d.parse_btsnoop(head + struct.pack(">IIIIq", 5, 5, 0, 0,
                                               BASE_US + d.SNOOP_EPOCH_US) + b"\x01\x02")
        good = snoop_bytes([(BASE_US, 0, h4_conn(1))])
        with self.assertRaises(d.DecodeError):
            d.parse_btsnoop(good + b"\x00")
        with self.assertRaises(d.DecodeError):
            d.parse_btsnoop(good[:-1])

    def test_large_backwards_timestamp_jump_fails(self):
        data = snoop_bytes([(BASE_US, 0, h4_conn(1)),
                            (BASE_US - 120_000_000, 0, h4_conn(2))])
        with self.assertRaises(d.DecodeError):
            d.parse_btsnoop(data)


class TestReassembly(unittest.TestCase):
    def capture(self, records):
        return d.parse_btsnoop(snoop_bytes(records))

    def test_reconnect_and_handle_reuse_tracks_epochs(self):
        recs = [
            (BASE_US, 0, h4_conn(5)),
            button_record(BASE_US + 1_000_000, 0x11, handle=5),
            (BASE_US + 2_000_000, 1, h4_disc(5)),
            (BASE_US + 3_000_000, 0, h4_conn(5)),
            button_record(BASE_US + 4_000_000, 0x22, handle=5),
        ]
        decoded = d.decode_capture(snoop_bytes(recs))
        mapped = [e for e in decoded["events"] if e.kind == "mapped"]
        self.assertEqual([(e.code, e.epoch, e.handle) for e in mapped],
                         [(0x11, 0, 5), (0x22, 1, 5)])

    def test_interleaved_opposite_direction_fragments(self):
        sent_pdu = l2_sdu(0x0066, rfcomm_uih(54, app_button(0x33)))
        rcvd_pdu = l2_sdu(0x005F, rfcomm_uih(54, bytes([0x50, 0x02, 0x01, 0x00, 0x01])))
        # a sent fragment, then a rcvd fragment, then the sent completion,
        # then the rcvd completion: a single shared buffer would corrupt both
        recs = [
            (BASE_US, 0, h4_acl(7, 0b10, sent_pdu[:8])),
            (BASE_US + 1000, 1, h4_acl(7, 0b10, rcvd_pdu[:8])),
            (BASE_US + 2000, 0, h4_acl(7, 0b01, sent_pdu[8:])),
            (BASE_US + 3000, 1, h4_acl(7, 0b01, rcvd_pdu[8:])),
        ]
        decoded = d.decode_capture(snoop_bytes(recs))
        mapped = [e for e in decoded["events"] if e.kind == "mapped"]
        self.assertEqual(len(mapped), 1)
        self.assertEqual((mapped[0].code, mapped[0].direction), (0x33, "sent"))

    def test_orphan_continuation_fails(self):
        recs = [(BASE_US, 0, h4_acl(7, 0b01, b"\x01\x02\x03"))]
        with self.assertRaises(d.DecodeError):
            d.decode_capture(snoop_bytes(recs))

    def test_new_pdu_while_pending_fails(self):
        first = l2_sdu(0x0066, b"\x00" * 6)
        recs = [
            (BASE_US, 0, h4_acl(7, 0b10, first[:5])),
            (BASE_US + 1000, 0, h4_acl(7, 0b10, first)),
        ]
        with self.assertRaises(d.DecodeError):
            d.decode_capture(snoop_bytes(recs))

    def test_fragment_in_flight_at_disconnect_fails(self):
        first = l2_sdu(0x0066, b"\x00" * 6)
        recs = [(BASE_US, 0, h4_acl(7, 0b10, first[:5])),
                (BASE_US + 1000, 1, h4_disc(7))]
        with self.assertRaises(d.DecodeError):
            d.decode_capture(snoop_bytes(recs))

    def test_pending_at_end_of_capture_fails(self):
        first = l2_sdu(0x0066, b"\x00" * 6)
        recs = [(BASE_US, 0, h4_acl(7, 0b10, first[:5]))]
        with self.assertRaises(d.DecodeError):
            d.decode_capture(snoop_bytes(recs))

    def test_acl_length_mismatch_fails(self):
        bad = bytes([d.H4_ACL]) + struct.pack("<HH", 0x0007, 10) + b"\x01\x02"
        with self.assertRaises(d.DecodeError):
            d.decode_capture(snoop_bytes([(BASE_US, 0, bad)]))

    def test_three_fragment_split_and_coalesced_app_frames(self):
        # one RFCOMM frame with a 2-byte (extended) length, split over three
        # ACL fragments, carrying two coalesced app frames in its payload
        a1 = app_button(0x44)
        a2 = bytes([0x50, 0x01, 0x08, 0x00, 0x02, 0x15, 0xBB, 0, 0, 0, 0, 0])
        payload = a1 + a2
        addr, ctrl = 0xDB, 0xFF
        b0 = ((len(payload) & 0x7F) << 1) & 0xFE  # EA=0: extended length
        b1 = len(payload) >> 7
        sdu = bytes([addr, ctrl, b0, b1, 0x01]) + payload
        sdu += bytes([d.fcs8(bytes([addr, ctrl]))])
        pdu = l2_sdu(0x0066, sdu)
        f1, f2, f3 = pdu[:8], pdu[8:16], pdu[16:]
        recs = [(BASE_US + i * 1000, 0, h4_acl(7, pb, part))
                for i, (pb, part) in enumerate([(0b10, f1), (0b01, f2), (0b01, f3)])]
        decoded = d.decode_capture(snoop_bytes(recs))
        mapped = [e for e in decoded["events"] if e.kind == "mapped"]
        self.assertEqual([e.code for e in mapped], [0x44, 0xBB])
        self.assertEqual(decoded["frames"][0].credits, 0x01)
        self.assertEqual(decoded["frames"][0].length, len(payload))


class TestRfcommLayer(unittest.TestCase):
    def test_uih_fcs_and_credits(self):
        frame = rfcomm_uih(54, b"hello", credits=3)
        parsed = d.parse_rfcomm_sdu(frame)
        self.assertEqual(len(parsed), 1)
        addr, ctrl, ctype, dlci, length, credits, payload, fcs = parsed[0]
        self.assertEqual((ctype, dlci, length, credits), ("UIH", 54, 5, 3))
        self.assertEqual(payload, b"hello")

    def test_uih_without_pf_has_no_credit_octet(self):
        frame = rfcomm_uih(54, b"xy", with_pf=False)
        (addr, ctrl, ctype, dlci, length, credits, payload, fcs), = d.parse_rfcomm_sdu(frame)
        self.assertIsNone(credits)

    def test_corrupt_fcs_fails(self):
        frame = bytearray(rfcomm_uih(54, b"hello"))
        frame[-1] ^= 0xFF
        with self.assertRaises(d.DecodeError):
            d.parse_rfcomm_sdu(bytes(frame))

    def test_non_uih_fcs_covers_length_byte(self):
        frame = rfcomm_non_uih(0, 0x63, b"\x01\x02")  # UA on the mux channel
        (addr, ctrl, ctype, dlci, length, credits, payload, fcs), = d.parse_rfcomm_sdu(frame)
        self.assertEqual((ctype, dlci, length), ("UA", 0, 2))

    def test_address_missing_ea_bit_fails(self):
        with self.assertRaises(d.DecodeError):
            d.parse_rfcomm_sdu(bytes([0xDA, 0xFF, 0x05]))

    def test_multiple_rfcomm_frames_in_one_sdu(self):
        sdu = rfcomm_uih(0, b"\x01\x02") + rfcomm_uih(54, b"abcd") + \
            rfcomm_non_uih(0, 0x63)
        frames = d.parse_rfcomm_sdu(sdu)
        self.assertEqual([f[3] for f in frames], [0, 54, 0])
        self.assertEqual(frames[1][6], b"abcd")

    def test_malformed_frame_mixed_with_clean_on_channel_fails(self):
        good = rfcomm_uih(54, app_button(0x11))
        bad = bytes([0xDB, 0xFF, 0x05, 0x01, 0xAA])  # truncated UIH
        recs = [button_record(BASE_US, 0x11),
                (BASE_US + 1000, 0,
                 h4_acl(5, 0b10, l2_sdu(0x0066, bad)))]
        with self.assertRaises(d.DecodeError):
            d.decode_capture(snoop_bytes(recs))

    def test_channel_that_never_parses_is_counted_not_fatal(self):
        # SDP-shaped SDU on its own channel: not RFCOMM, reported as such
        sdp = bytes.fromhex("0a0005000100000024") + b"\x00" * 20
        recs = [(BASE_US, 0, h4_acl(5, 0b10, l2_sdu(0x0040, sdp))),
                button_record(BASE_US + 1000, 0x55)]
        decoded = d.decode_capture(snoop_bytes(recs))
        self.assertEqual(len(decoded["frames"]), 1)
        non_rf = [c for c in decoded["channels"] if not c["rfcomm"]]
        self.assertEqual(len(non_rf), 1)


class TestAppLayer(unittest.TestCase):
    def test_button_event_direction_and_provenance(self):
        recs = [button_record(BASE_US, 0x33)]
        decoded = d.decode_capture(snoop_bytes(recs))
        (e,) = [e for e in decoded["events"] if e.kind == "mapped"]
        self.assertEqual((e.code, e.code_label, e.direction), (0x33, "speed_up", "sent"))
        self.assertEqual(e.frame_number, 1)
        self.assertEqual(e.byte_offset, 16 + 24)  # header + one record header
        self.assertEqual(e.payload_hex, app_button(0x33).hex())

    def test_idle_modifier_and_status_codes_classified(self):
        recs = [button_record(BASE_US, 0xF1),
                button_record(BASE_US + 1000, 0xFF),
                button_record(BASE_US + 2000, 0x00, marker=0xF3)]
        decoded = d.decode_capture(snoop_bytes(recs))
        kinds = [(e.kind, e.code) for e in decoded["events"]]
        self.assertEqual(kinds, [("idle", 0xF1), ("modifier", 0xFF), ("status", 0x00)])

    def test_unknown_button_code_fails_visibly(self):
        with self.assertRaises(d.DecodeError):
            d.decode_capture(snoop_bytes([button_record(BASE_US, 0x77)]))

    def test_app_grammar_violation_on_vendor_channel_fails(self):
        frame = rfcomm_uih(54, bytes([0x51, 0x01, 0x08, 0x00, 0, 0x15, 0x33, 0, 0, 0, 0, 0]))
        recs = [(BASE_US, 0, h4_acl(5, 0b10, l2_sdu(0x0066, frame)))]
        with self.assertRaises(d.DecodeError):
            d.decode_capture(snoop_bytes(recs))

    def test_unobserved_app_shape_fails(self):
        frame = rfcomm_uih(54, bytes([0x50, 0x01, 0x05, 0x00, 1, 2, 3, 4, 0x15]))
        recs = [(BASE_US, 0, h4_acl(5, 0b10, l2_sdu(0x0066, frame)))]
        with self.assertRaises(d.DecodeError):
            d.decode_capture(snoop_bytes(recs))

    def test_state_report_direction_violation_fails(self):
        # a type-02 state frame must arrive from the motor (rcvd); a sent
        # one violates the audited shape and must fail visibly
        frame = rfcomm_uih(54, bytes([0x50, 0x02, 0x01, 0x00, 0x01]))
        recs = [(BASE_US, 0, h4_acl(5, 0b10, l2_sdu(0x0066, frame)))]
        with self.assertRaises(d.DecodeError):
            d.decode_capture(snoop_bytes(recs))


if __name__ == "__main__":
    unittest.main()
