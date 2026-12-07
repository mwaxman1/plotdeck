# Evidence

This directory held the raw evidence behind the protocol notes: Android Bluetooth HCI snoop logs
(`ipilot.btsnoop`, `map.btsnoop`, `verify.btsnoop`) recorded from the author's own phone operating
the author's own motor through the vendor app, plus `tap_log.jsonl`, a labelled log of the taps
made during those recordings.

The `.btsnoop` files are withheld from the public repository because they contain the Bluetooth
addresses and device names of the phone and the motor. `tap_log.jsonl` is kept.

The frame formats derived from the captures are documented in `docs/protocol.md` and checked by
unit tests that build synthetic captures. Checks that need the real captures
(`tools/verify_replay_table.py`, `tools/motor_command.py --self-test`, and the matching Python
tests) print a SKIP message and pass when the files are absent. If the files are present they run
and assert as before.
