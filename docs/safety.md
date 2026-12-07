# Safety — motor control

This software controls a machine that produces **80–112 lb of thrust**. It can
injure or kill someone in the water, and it can put a boat somewhere the operator
did not intend.

## Rules for anything built in this repo

1. **No unattended actuation.** Do not build a path where the motor can be
   commanded with nobody physically at the controls. Convenience is not worth an
   unattended propeller.
2. **Confirm clear before actuating.** Before any development or test sequence
   that sends a real motor command, confirm the propeller is out of the water or
   the boat is clear of people, and record that confirmation.
3. **Never blind-fire.** The vendor app renders its control surface in a
   `SurfaceView`, so there are no accessible controls to target; taps are blind
   coordinates. Always verify the app is foreground and the motor is still
   connected **before every single tap**, and verify the resulting state
   afterward. An incoming call can background the app mid-sequence and the
   remaining taps go nowhere.
4. **Verify, don't assume.** `adb shell input tap` reports success whether or not
   it hit anything. Screenshot-diff the region that should change; identical
   bytes means the tap missed.
5. **Leave the motor safe.** End every session with the prop confirmed off in the
   app's own status readout.
6. **Test on the trailer or with the prop clear**, not on the water under load.

## What is and is not acceptable

| Acceptable | Not acceptable |
|---|---|
| Decoding and documenting the protocol | Automating actuation with nobody present |
| Driving the **vendor's own app** via taps, with the prop clear | A headless script that commands the motor directly |
| Reading state (speed, prop status, position) | Any timer/cron that can move the motor |
| Test harnesses that require an explicit human-armed flag | Fail-open gates on real-world actuation |

## On navigation claims

Do not position this app as a replacement for a certified chartplotter for
navigation-dependent operation. A consumer phone is not a primary navigation
system; a dead battery or a backgrounded app must never be the reason a boat
runs aground.

## Provenance of the safety-relevant finding

Item 5 above is not theoretical: during mapping, an incoming spam call
backgrounded the vendor app mid-sequence and the remaining taps silently went
nowhere — no error, no exception, just no motor response. A run that does not
guard for this will report success and have done nothing.
