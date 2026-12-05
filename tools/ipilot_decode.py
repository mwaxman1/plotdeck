#!/usr/bin/env python3
"""Strict, offline decoder for Android btsnoop (HCI H4) captures of the
Minn Kota i-Pilot control link.

Audited conventions (WP-00, verified against TShark 4.2.2 on the evidence):

* Direction (BT-A1): the Android snoop writer sets record flag bit 0 for
  INCOMING packets.  flag&1 == 1 -> received by the phone, 0 -> sent by the
  phone.  The earlier research decoder had this backwards, which is why the
  mapped button frames were once labeled "motor -> phone"; they are SENT by
  the phone.  Frame numbers are 1-based record indexes and match
  `frame.number` in tshark; a fragmented L2CAP SDU is attributed to the
  record of its completing fragment, as tshark does.
* Clock (BT-A4): btsnoop timestamps are microseconds since 0000-01-01;
  Android writes unix_us + 0x00dcddb30f2f8000.  Subtracting that constant
  gives the capture clock in UTC.  The phone's capture clock actually reads
  local wall time labelled as UTC (a measured ~+4 h residual vs the tap
  log); tools/verify_protocol.py measures that residual per run instead of
  matching time-of-day.
* Reassembly (BT-A2): L2CAP fragments are reassembled per (HCI handle,
  connection epoch, direction).  Handle values are reused across
  connections; the epoch counter increments on each HCI Disconnection
  Complete.  A fragment still in flight at a disconnect, or at end of
  capture, is a decode error, not a silent drop.
* RFCOMM (BT-A3): frame boundaries, 1/2-byte lengths, the P/F credit octet
  and the FCS are all validated.  UIH FCS covers address+control only;
  other frames cover address+control+length.
* App frames: UIH payloads on the vendor DLCI are a sequence of
  `50 <type> <len:le16> <body>` frames.  Type 0x01 bodies carry
  `<seq> 15|f3 <code> <5 zero bytes>`; byte 2 is the button/status code.

The decoder never emits device addresses or remote names (redacted by
design).  It is a read-only analysis tool; it cannot send anything.
"""

from __future__ import annotations

import argparse
import collections
import dataclasses
import datetime as dt
import struct
import sys
import zipfile
from pathlib import Path

BT_LOG_IN_ZIP = "FS/data/log/bt/btsnoop_hci.log"

MAGIC = b"btsnoop\x00"
SUPPORTED_VERSION = 1
H4_DATALINK = 1002
# Microseconds between 0000-01-01 and 1970-01-01 (Android snoop epoch).
SNOOP_EPOCH_US = 0x00DCDDB30F2F8000
MAX_RECORD_BYTES = 0x100000
MAX_BACKWARD_JITTER_US = 60 * 1_000_000  # larger back-jump = corrupt file

H4_ACL, H4_EVENT = 0x02, 0x04
EV_CONN_COMPLETE, EV_DISCONN_COMPLETE, EV_LE_META = 0x03, 0x05, 0x3E
MAX_ACL_HANDLE = 0x0EFF

MAPPED_CODES = {
    0x11: "steer_left", 0x22: "steer_right", 0x33: "speed_up",
    0x44: "speed_down", 0x55: "prop_toggle", 0x69: "speed_preset",
    0x99: "anchor", 0xBB: "heading_n",
}
IDLE_CODE, STEER_MODIFIER_CODE, STATUS_CODE_BYTE = 0xF1, 0xFF, 0xF3
# DLCI of the vendor i-Pilot RFCOMM channel as observed in every capture
# session (dynamic L2CAP CIDs, always this DLCI).  UIH data frames on this
# DLCI must follow the app grammar; a violation is never silently skipped.
VENDOR_DLCI = 54

# Observed app-frame shapes: type -> {(direction, body length)}.  A frame
# outside these shapes is a decode error: fail visibly, never guess.
APP_SHAPES = {
    0x01: {("sent", 8)},
    0x02: {("rcvd", 1)},
    0x03: {("rcvd", 20)},
    0x04: {("sent", 0), ("sent", 20), ("rcvd", 128)},
    0x05: {("rcvd", 16)},
}


class DecodeError(ValueError):
    """Malformed or incomplete capture: the decoder refuses to guess."""


# --------------------------------------------------------------------------- #
# RFCOMM FCS: CRC-8, poly 0x07 (reflected table), init 0xFF, final 0xFF-fcs.
# --------------------------------------------------------------------------- #
def _fcs_table():
    tbl = []
    for i in range(256):
        b = i
        for _ in range(8):
            b = (b >> 1) ^ 0xE0 if b & 1 else b >> 1
        tbl.append(b)
    return tbl


_FCS_TABLE = _fcs_table()


def fcs8(data: bytes) -> int:
    f = 0xFF
    for b in data:
        f = _FCS_TABLE[f ^ b]
    return (0xFF - f) & 0xFF


# --------------------------------------------------------------------------- #
# btsnoop file layer
# --------------------------------------------------------------------------- #
@dataclasses.dataclass
class Record:
    index: int          # 0-based record index
    frame_number: int   # == index + 1, matches tshark frame.number
    byte_offset: int
    raw_ts: int
    unix_us: int
    flags: int
    direction: str      # 'sent' | 'rcvd'
    drops: int
    payload: bytes


@dataclasses.dataclass
class Capture:
    records: list
    version: int
    datalink: int
    stats: dict

    @property
    def first_unix_us(self):
        return self.records[0].unix_us

    @property
    def last_unix_us(self):
        return self.records[-1].unix_us


def extract_from_bugreport(zip_path: str) -> bytes:
    """Pull the btsnoop log out of an `adb bugreport` zip (offline file)."""
    z = zipfile.ZipFile(zip_path)
    cand = [n for n in z.namelist() if n.endswith("btsnoop_hci.log")]
    if not cand:
        raise SystemExit(
            "no btsnoop_hci.log in bugreport.\n"
            "Snoop was not armed when Bluetooth last started; it must be FULL\n"
            "(FILTERED, the usual default, omits ACL payloads entirely)."
        )
    name = max(cand, key=lambda n: z.getinfo(n).file_size)
    return z.read(name)


def parse_btsnoop(data: bytes) -> Capture:
    """Strictly parse a btsnoop file.  Any structural defect raises."""
    if len(data) < 16:
        raise DecodeError("file shorter than the btsnoop header")
    if data[:8] != MAGIC:
        raise DecodeError(f"bad magic {data[:8]!r}, not a btsnoop file")
    version, datalink = struct.unpack_from(">II", data, 8)
    if version != SUPPORTED_VERSION:
        raise DecodeError(f"unsupported btsnoop version {version}")
    if datalink != H4_DATALINK:
        raise DecodeError(f"unsupported datalink {datalink}, want HCI H4 (1002)")

    records = []
    warnings = []
    h4_mix = collections.Counter()
    max_back_us = 0
    prev_us = None
    o, n = 16, len(data)
    while o < n:
        if o + 24 > n:
            raise DecodeError(f"truncated record header at byte {o}")
        orig_len, incl_len, flags, drops = struct.unpack_from(">IIII", data, o)
        raw_ts = struct.unpack_from(">q", data, o + 16)[0]
        if incl_len > orig_len:
            raise DecodeError(f"record {len(records)}: included length "
                              f"{incl_len} exceeds original length {orig_len}")
        if orig_len > MAX_RECORD_BYTES:
            raise DecodeError(f"record {len(records)}: implausible length {orig_len}")
        if o + 24 + incl_len > n:
            raise DecodeError(f"record {len(records)}: truncated payload "
                              f"(want {incl_len} bytes at {o + 24}, file ends at {n})")
        if drops != 0:
            raise DecodeError(f"record {len(records)}: {drops} cumulative "
                               "dropped records before this one; evidence is incomplete")
        payload = data[o + 24:o + 24 + incl_len]
        unix_us = raw_ts - SNOOP_EPOCH_US
        if prev_us is not None:
            back = prev_us - unix_us
            if back > 0:
                max_back_us = max(max_back_us, back)
                if back > MAX_BACKWARD_JITTER_US:
                    raise DecodeError(f"record {len(records)}: timestamp jumps "
                                      f"{back / 1e6:.1f}s backwards; file is corrupt")
        prev_us = unix_us
        rec = Record(len(records), len(records) + 1, o + 24, raw_ts, unix_us,
                     flags, "rcvd" if flags & 1 else "sent", drops, payload)
        h4_mix[hex(payload[0]) if payload else "empty"] += 1
        records.append(rec)
        o += 24 + incl_len
    if o != n:
        raise DecodeError(f"{n - o} trailing bytes after the last record")
    if not records:
        raise DecodeError("no records in capture")
    if max_back_us:
        warnings.append(f"timestamps not strictly monotonic; max back-jump "
                        f"{max_back_us}us (logger jitter, below the {MAX_BACKWARD_JITTER_US}us error threshold)")
    stats = {
        "records": len(records), "bytes": n, "dropped_records": 0,
        "truncated": False, "trailing_bytes": 0,
        "h4_class_mix": dict(sorted(h4_mix.items())),
        "max_backward_ts_jump_us": max_back_us, "warnings": warnings,
    }
    return Capture(records, version, datalink, stats)


def fmt_ts(unix_us: int) -> str:
    return dt.datetime.fromtimestamp(unix_us / 1e6, dt.timezone.utc).strftime(
        "%Y-%m-%dT%H:%M:%S.%fZ")


# --------------------------------------------------------------------------- #
# HCI connection epochs + L2CAP reassembly
# --------------------------------------------------------------------------- #
@dataclasses.dataclass
class Sdu:
    frame_number: int      # completing record (tshark convention)
    first_frame_number: int
    byte_offset: int
    unix_us: int
    handle: int
    epoch: int
    direction: str
    cid: int
    fragments: int
    data: bytes


def _event_conn_handle(payload: bytes):
    """Handle from HCI Connection Complete (BR/EDR 0x03 or LE meta 0x3E/0x01)."""
    if len(payload) < 3 or payload[0] != H4_EVENT:
        return None
    ev = payload[1]
    if ev == EV_CONN_COMPLETE and len(payload) >= 6:
        return struct.unpack_from("<H", payload, 4)[0] & 0x0FFF
    if ev == EV_LE_META and len(payload) >= 7 and payload[3] == 0x01:
        return struct.unpack_from("<H", payload, 5)[0] & 0x0FFF
    return None


def _event_disc_handle(payload: bytes):
    if len(payload) < 6 or payload[0] != H4_EVENT or payload[1] != EV_DISCONN_COMPLETE:
        return None
    return struct.unpack_from("<H", payload, 4)[0] & 0x0FFF


def reassemble_l2cap(capture: Capture):
    """Rebuild L2CAP SDUs keyed by (handle, connection epoch, direction).

    Returns (sdus, connections, anomalies) where anomalies counts non-L2CAP
    ACL traffic skipped on purpose (vendor diagnostic packets with handles
    above the HCI range or payloads overshooting their L2CAP length).
    Anything that could hide vendor traffic is a DecodeError instead.
    """
    epoch = collections.defaultdict(int)
    pending = {}
    sdus = []
    connections = []
    anomalies = collections.Counter()
    recs = capture.records

    def drop_pending(handle, ep, why):
        for key in [k for k in pending if k[0] == handle and k[1] == ep]:
            raise DecodeError(f"handle {handle} epoch {ep}: L2CAP fragment still "
                               f"in flight at {why}; SDU would be lost")

    for rec in recs:
        p = rec.payload
        if not p:
            continue
        if p[0] == H4_EVENT:
            h = _event_conn_handle(p)
            if h is not None:
                connections.append({"handle": h, "epoch": epoch[h],
                                    "connected": True, "frame_number": rec.frame_number,
                                    "unix_us": rec.unix_us})
                continue
            h = _event_disc_handle(p)
            if h is not None:
                drop_pending(h, epoch[h], "disconnect")
                connections.append({"handle": h, "epoch": epoch[h],
                                    "connected": False, "frame_number": rec.frame_number,
                                    "unix_us": rec.unix_us})
                epoch[h] += 1
            continue
        if p[0] != H4_ACL or len(p) < 5:
            continue
        hf = struct.unpack_from("<H", p, 1)[0]
        handle = hf & 0x0FFF
        pb = (hf >> 12) & 0x3
        acl_len = struct.unpack_from("<H", p, 3)[0]
        data = p[5:5 + acl_len]
        if len(data) != acl_len:
            raise DecodeError(f"frame {rec.frame_number}: ACL payload shorter "
                              f"than its length field ({len(data)} < {acl_len})")
        if handle > MAX_ACL_HANDLE:
            anomalies["acl_handle_out_of_range"] += 1
            continue
        ep = epoch[handle]
        key = (handle, ep, rec.direction)

        if pb in (0b00, 0b10):  # first fragment
            if acl_len < 4:
                anomalies["acl_too_short_for_l2cap"] += 1
                continue
            l2len, cid = struct.unpack_from("<HH", data, 0)
            body = data[4:]
            if l2len == 0 and cid == 0:
                anomalies["empty_acl_keepalive"] += 1
                continue
            if len(body) > l2len:
                # Not a valid L2CAP fragment (observed only in vendor
                # diagnostic packets on non-motor handles).  Never silently
                # truncated: the whole packet is skipped and counted.
                anomalies["l2cap_length_overshoot"] += 1
                continue
            if key in pending:
                raise DecodeError(f"frame {rec.frame_number}: new L2CAP PDU on "
                                  f"{key} while a fragment is still in flight")
            if len(body) == l2len:
                sdus.append(Sdu(rec.frame_number, rec.frame_number, rec.byte_offset,
                                rec.unix_us, handle, ep, rec.direction, cid, 1, body))
            else:
                pending[key] = [rec, l2len, bytearray(body), cid]
        elif pb == 0b01:  # continuation
            st = pending.get(key)
            if st is None:
                raise DecodeError(f"frame {rec.frame_number}: continuation "
                                   f"fragment without a first fragment on {key}")
            st[2] += data
            if len(st[2]) >= st[1]:
                if len(st[2]) > st[1]:
                    raise DecodeError(f"frame {rec.frame_number}: continuation "
                                      f"overshoots the L2CAP length on {key}")
                sdus.append(Sdu(rec.frame_number, st[0].frame_number, rec.byte_offset,
                                rec.unix_us, handle, ep, rec.direction, st[3], 2,
                                bytes(st[2][:st[1]])))
                del pending[key]
        else:  # PB == 0b11, not a legal BR/EDR fragment flag
            anomalies["acl_invalid_pb_flags"] += 1

    if pending:
        raise DecodeError(f"{len(pending)} L2CAP PDU(s) still in flight at end "
                          "of capture; capture is truncated or incomplete")
    # fragment counts >2
    for s in sdus:
        if s.first_frame_number != s.frame_number:
            s.fragments = s.frame_number - s.first_frame_number + 1
    return sdus, connections, dict(anomalies)


# --------------------------------------------------------------------------- #
# RFCOMM layer
# --------------------------------------------------------------------------- #
@dataclasses.dataclass
class RfcommFrame:
    channel: tuple        # (handle, epoch, cid, direction)
    frame_number: int
    byte_offset: int
    unix_us: int
    addr: int
    ctrl: int
    ctrl_type: str       # UIH / SABM / UA / DISC / DM
    dlci: int
    length: int
    credits: int | None
    payload: bytes
    fcs: int
    fcs_valid: bool


_KNOWN_CTRL = {0x2F: "SABM", 0x3F: "SABM", 0x63: "UA", 0x73: "UA",
               0x43: "DISC", 0x53: "DISC", 0x0F: "DM", 0x1F: "DM",
               0xEF: "UIH", 0xFF: "UIH"}


def parse_rfcomm_sdu(sdu: bytes):
    """Strictly parse one L2CAP SDU as a sequence of RFCOMM frames.

    Raises DecodeError on any boundary, credit or FCS violation.  Callers
    use failure to classify a channel as non-RFCOMM (e.g. SDP) rather than
    trusting a partial parse.
    """
    frames = []
    i = 0
    while i < len(sdu):
        start = i
        if i + 3 > len(sdu):
            raise DecodeError(f"truncated RFCOMM header at {i}")
        addr, ctrl, lb = sdu[i], sdu[i + 1], sdu[i + 2]
        if not addr & 0x01:
            raise DecodeError(f"RFCOMM address 0x{addr:02x} missing EA bit")
        if ctrl not in _KNOWN_CTRL:
            raise DecodeError(f"unknown RFCOMM control 0x{ctrl:02x}")
        i += 3
        if lb & 0x01:
            length = lb >> 1
            lbytes = 1
        else:
            if i >= len(sdu):
                raise DecodeError("truncated 2-byte RFCOMM length")
            length = (lb >> 1) | (sdu[i] << 7)
            i += 1
            lbytes = 2
        is_uih = (ctrl & 0xEF) == 0xEF
        credits = None  # present only when P/F is set on a UIH frame
        if is_uih and (ctrl & 0x10):
            if i >= len(sdu):
                raise DecodeError("truncated RFCOMM credit octet")
            credits = sdu[i]
            i += 1
        if i + length + 1 > len(sdu):
            raise DecodeError(f"RFCOMM payload of {length} bytes overruns the SDU")
        payload = sdu[i:i + length]
        fcs = sdu[i + length]
        calc = fcs8(sdu[start:start + 2]) if is_uih else fcs8(sdu[start:start + 2 + lbytes])
        if fcs != calc:
            raise DecodeError(f"RFCOMM FCS mismatch: got 0x{fcs:02x}, "
                               f"computed 0x{calc:02x}")
        frames.append((addr, ctrl, _KNOWN_CTRL[ctrl], (addr >> 2) & 0x3F,
                       length, credits, payload, fcs))
        i += length + 1
    if not frames:
        raise DecodeError("empty RFCOMM SDU")
    return frames


# --------------------------------------------------------------------------- #
# App frame layer
# --------------------------------------------------------------------------- #
@dataclasses.dataclass
class AppFrame:
    type: int
    body: bytes
    frame: RfcommFrame


def parse_app_frames(payload: bytes):
    """Parse a UIH payload as a sequence of `50 <type> <len:le16> <body>`."""
    frames = []
    i = 0
    while i < len(payload):
        if i + 4 > len(payload) or payload[i] != 0x50:
            raise DecodeError(f"app frame does not start with the 0x50 magic at byte {i}")
        ftype = payload[i + 1]
        length = struct.unpack_from("<H", payload, i + 2)[0]
        if i + 4 + length > len(payload):
            raise DecodeError(f"app frame type 0x{ftype:02x} body of {length} "
                              "bytes overruns the payload")
        frames.append((ftype, payload[i + 4:i + 4 + length]))
        i += 4 + length
    if not frames:
        raise DecodeError("empty app payload")
    return frames


@dataclasses.dataclass
class Event:
    kind: str            # 'mapped' | 'idle' | 'modifier' | 'status'
    code: int
    code_label: str
    seq: int
    unix_us: int
    frame_number: int
    first_frame_number: int
    byte_offset: int
    direction: str
    handle: int
    epoch: int
    cid: int
    dlci: int
    payload_hex: str
    capture_frame_number: int = 0  # set by callers that merge captures


def decode_capture(data: bytes):
    """Full strict decode of one capture: file, HCI, L2CAP, RFCOMM, app.

    Returns a dict with capture stats, channels, frames and extracted
    button/status events.  Raises DecodeError on any structural defect or
    on any frame that violates the audited protocol shape.
    """
    capture = parse_btsnoop(data)
    sdus, connections, anomalies = reassemble_l2cap(capture)

    # Classify each (handle, epoch, cid, direction) as RFCOMM or not.  A
    # channel that ever parses cleanly must always parse cleanly.
    by_channel = collections.defaultdict(list)
    for s in sdus:
        by_channel[(s.handle, s.epoch, s.cid, s.direction)].append(s)
    chan_stats = []
    frames = []
    for key, chan_sdus in sorted(by_channel.items()):
        ok = fail = 0
        for s in chan_sdus:
            try:
                rf = parse_rfcomm_sdu(s.data)
            except DecodeError:
                fail += 1
                continue
            ok += 1
            for (addr, ctrl, ctype, dlci, length, credits, payload, fcs) in rf:
                frames.append(RfcommFrame(key, s.frame_number, s.byte_offset,
                                          s.unix_us, addr, ctrl, ctype, dlci,
                                          length, credits, payload, fcs, True))
        if ok and fail:
            raise DecodeError(f"channel {key}: {fail} malformed RFCOMM SDU(s) "
                              f"mixed with {ok} clean ones; required frames are corrupt")
        chan_stats.append({"channel": key, "sdus": len(chan_sdus),
                           "rfcomm": bool(ok), "clean": ok, "failed": fail})
    # A channel carrying vendor traffic that never parses is reported, not
    # hidden; the verifier treats unexplained non-RFCOMM channels on motor
    # handles as a failure signal via its own accounting.

    # App frames: group RFCOMM UIH data frames by (channel, dlci); a group
    # with any clean app payload must be clean throughout.
    groups = collections.defaultdict(list)
    for f in frames:
        if f.ctrl_type == "UIH" and f.dlci != 0 and f.length > 0:
            groups[(f.channel, f.dlci)].append(f)
    app_frames = []
    app_dlci = set()
    for key, fl in groups.items():
        ok = fail = 0
        for f in fl:
            try:
                if key[1] == VENDOR_DLCI and f.ctrl_type == "UIH":
                    # vendor channel: the grammar is mandatory, so a bad
                    # payload fails even with no clean frame to compare to
                    parse_app_frames(f.payload)
                parsed = parse_app_frames(f.payload)
                for (ftype, body) in parsed:
                    shapes = APP_SHAPES.get(ftype)
                    if shapes is None:
                        raise DecodeError(f"unknown app frame type 0x{ftype:02x}")
                    if (f.channel[3], len(body)) not in shapes:
                        raise DecodeError(
                            f"app frame type 0x{ftype:02x}: unobserved shape "
                            f"(dir={f.channel[3]}, len={len(body)})")
                ok += 1
                for (ftype, body) in parsed:
                    app_frames.append(AppFrame(ftype, body, f))
            except DecodeError:
                fail += 1
        if fail and (ok or key[1] == VENDOR_DLCI):
            raise DecodeError(f"app group {key[0]} dlci {key[1]}: {fail} malformed "
                              f"payload(s) mixed with {ok} clean ones")
        if ok:
            app_dlci.add(key[1])

    # Button/status events from type-01 frames.
    events = []
    v_values = collections.Counter()
    type_census = collections.Counter()
    for af in app_frames:
        f = af.frame
        type_census[(f.channel[3], af.type, len(af.body))] += 1
        if af.type == 0x02:
            v_values[af.body[0]] += 1
        if af.type != 0x01:
            continue
        if len(af.body) != 8:
            raise DecodeError("type 0x01 app frame with unobserved body length")
        marker, code = af.body[1], af.body[2]
        if marker == STATUS_CODE_BYTE:
            kind, label = "status", f"status_{code:02x}"
        elif marker == 0x15:
            if code in MAPPED_CODES:
                kind, label = "mapped", MAPPED_CODES[code]
            elif code == IDLE_CODE:
                kind, label = "idle", "idle_poll"
            elif code == STEER_MODIFIER_CODE:
                kind, label = "modifier", "steer_active"
            else:
                raise DecodeError(f"unknown button code 0x{code:02x} in frame "
                                  f"{f.frame_number}; nothing may be guessed")
        else:
            raise DecodeError(f"unknown type-01 marker 0x{marker:02x} in frame "
                               f"{f.frame_number}")
        events.append(Event(kind, code, label, af.body[0], f.unix_us,
                            f.frame_number, f.frame_number, f.byte_offset,
                            f.channel[3], f.channel[0], f.channel[1], f.channel[2],
                            f.dlci, f.payload.hex()))

    fragmented = sum(1 for s in sdus if s.fragments > 1)
    return {
        "capture": capture,
        "stats": dict(capture.stats,
                      l2_sdus=len(sdus), fragmented_l2_sdus=fragmented,
                      acl_anomalies=anomalies,
                      rfcomm_data_frames=sum(1 for f in frames
                                             if f.ctrl_type == "UIH" and f.dlci != 0),
                      connections=[{**c, "time": fmt_ts(c["unix_us"])}
                                   for c in connections]),
        "channels": chan_stats,
        "frames": frames,
        "app_frames": app_frames,
        "events": events,
        "app_type_census": {f"{d}|0x{t:02x}|{l}": n
                            for (d, t, l), n in sorted(type_census.items())},
        "state_v_values": {f"0x{v:02x}": n for v, n in sorted(v_values.items())},
        "app_dlci": sorted(app_dlci),
    }


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #
def report(decoded, dump_events: bool) -> None:
    st = decoded["stats"]
    cap = decoded["capture"]
    print("=" * 68)
    print(f"records {st['records']:,}  span {fmt_ts(cap.first_unix_us)} .. "
          f"{fmt_ts(cap.last_unix_us)}")
    print(f"H4 mix {st['h4_class_mix']}")
    if st["warnings"]:
        for w in st["warnings"]:
            print(f"[warning] {w}")
    print(f"L2CAP SDUs {st['l2_sdus']:,} (fragmented: {st['fragmented_l2_sdus']:,}) "
          f"ACL anomalies {st['acl_anomalies']}")
    print(f"RFCOMM data frames {st['rfcomm_data_frames']:,} "
          f"(all FCS valid) app DLCIs {decoded['app_dlci']}")
    print(f"app frame census {decoded['app_type_census']}")
    print(f"state-report V values {decoded['state_v_values']}")
    print(f"connections: {len(st['connections'])}")
    for c in st["connections"]:
        print(f"  frame {c['frame_number']:6d} {c['time']}  handle {c['handle']:3d} "
              f"epoch {c['epoch']} {'connected' if c['connected'] else 'disconnected'}")
    kinds = collections.Counter(e.kind for e in decoded["events"])
    print(f"events: {dict(sorted(kinds.items()))}")
    if dump_events:
        for e in decoded["events"]:
            if e.kind != "idle":
                print(f"  {fmt_ts(e.unix_us)} {e.direction:4s} frame {e.frame_number:6d} "
                      f"handle {e.handle} epoch {e.epoch} dlci {e.dlci} "
                      f"code 0x{e.code:02x} {e.kind} ({e.code_label}) {e.payload_hex}")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--bugreport", metavar="ZIP")
    src.add_argument("--log", metavar="BTSNOOP_HCI_LOG")
    ap.add_argument("--events", action="store_true",
                    help="list non-idle decoded events")
    args = ap.parse_args(argv)

    if args.bugreport:
        data = extract_from_bugreport(args.bugreport)
    else:
        data = Path(args.log).read_bytes()
    try:
        decoded = decode_capture(data)
    except DecodeError as e:
        print(f"DECODE FAILED: {e}", file=sys.stderr)
        return 1
    report(decoded, args.events)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
