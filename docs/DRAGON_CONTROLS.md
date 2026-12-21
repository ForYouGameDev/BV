# Dragon flight controls

## Coordinate convention (src/dragons/sim.js header)
- Model forward = -z. Heading = (-sin yaw, -cos yaw). **yaw > 0 = turn LEFT**, yaw < 0 = RIGHT.
- Input: `strafe` +1 = RIGHT (D / stick right), -1 = LEFT. `forward` +1 = up / W.
- **bank > 0 = LEFT wing down** (three.js rotation.z > 0 on a -z model). The dragon banks INTO the turn.
- Camera rolls with the dragon (`rotateZ(+bank*0.25)`), never against it.

## What the bug was
Bank was computed as `-yawRate`, so a left turn produced a negative bank = right wing down (and the camera
roll was tuned to that). Fixed in the sim (bank sign) and the camera roll; no animation value was flipped
at random. Held A/D now also add a steady bank (`-strafe*0.35`).

## Dragon HUD (separate from the player HUD)
While riding, `body.riding` hides Break/Place/Jump/Sprint/Crouch/hotbar/crosshair and shows: Ascend, Descend,
Boost, Glide (toggle, holds ~55% speed), Dismount. Stick = steer/throttle, drag = look. On mount/dismount all held
touch and key states are released. Pause menu > "Dragon controls": look sensitivity, bank strength, invert Y,
button size/opacity, buttons on the left. Saved in localStorage `bv.dragonCfg`.

## Tests
`tests/dragons.test.mjs` (flight direction section): left/right yaw + bank signs, exact mirror, bank decays with no input,
pitch climb/descend, keyboard vs stick equality, proportional stick, bank strength, glide.
Browser check (scratch, not shipped): mounting swaps HUD (jump/hotbar hidden, dragon HUD shown), no console errors.
NOT verified: feel on a real phone, multitouch with several fingers on a device.
