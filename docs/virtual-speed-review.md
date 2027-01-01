# Virtual speed review · preset version 1

**Keep the presets and offer optional direct CdA input.** The simulated steady speeds match the stated model. Launch is sensitive to the integration interval. These checks establish numerical consistency, not agreement with an individual rider outdoors.

## From power to distance

[The dashboard](../src/application/ride/ride-dashboards.ts) reads selected measured watts on each active tick. Planned workout watts and trainer resistance do not enter the calculation. A missing grade becomes flat. Terrain difficulty scales only the trainer request (0–200%, default 100%). The course keeps its signed rise/run.

[The solver](../src/domain/physics/virtual-speed.ts) adds rider and bike masses and sends 97% of measured power to the wheel, assuming a 3% drivetrain loss. For mass m in kg and grade q, opposing force in newtons at speed v in m/s is

    F(v) = m × 9.80665 × (q + Crr) / sqrt(1 + q²) + 0.5 × 1.225 × CdA × v²

Gravity assists on descents. Rolling resistance follows the normal load. Air density is fixed at 1.225 kg/m³ in still air. The solver evaluates forces at the end of each step and bisects for a nonnegative speed. Distance is the mean of initial and final speeds times elapsed seconds. It advances cumulative distance even without GPS and moves the route cursor when present.

Zero watts allows coasting and downhill acceleration. Missing power freezes distance, marks speed unavailable and leaves the next valid step starting from rest. Pauses contribute no motion. The normal tick is 0.5 s. Unlike the general subdivision guidance in the [domain model](cycling-companion-domain-model.md), a long dashboard gap advances motion for at most 1 s to avoid extrapolating stale samples. Workout time can advance farther.

## Defaults and assumptions

The dashboard fallback is a 75 kg rider on a 9 kg road bike (84 kg combined), metric display and unset FTP. A saved profile supplies independent masses. The bike type selects both coefficients below. The examples in the original one-step tests use an 8 kg bike, so they are not the fallback case.

| Preset | CdA (m²) | Crr |
| --- | ---: | ---: |
| Road | 0.32 | 0.004 |
| TT | 0.25 | 0.004 |
| Mountain | 0.50 | 0.010 |
| Gravel | 0.40 | 0.007 |
| Track | 0.28 | 0.003 |
| Fat | 0.55 | 0.015 |

## Independent checks

For steady motion, solve v F(v) = 0.97 P by Newton iteration starting at 20 m/s. With F(v) = A + Bv², subtract (v F(v) − 0.97 P) / (A + 3Bv²) each iteration. Compare the positive root with 1,200 half-second production steps from rest at constant power and grade. The [regression cases](../tests/unit/domain/physics/virtual-speed.test.ts) use independently calculated reference values. All end speeds agree within 0.00001 m/s.

| Power | Grade | Change from default | Reference m/s | Simulated m/s | Simulated km/h |
| ---: | ---: | --- | ---: | ---: | ---: |
| 100 W | 0% | — | 7.203526 | 7.203526 | 25.93 |
| 200 W | 0% | — | 9.404201 | 9.404201 | 33.86 |
| 300 W | 0% | — | 10.917176 | 10.917176 | 39.30 |
| 200 W | +6% | — | 3.523478 | 3.523478 | 12.68 |
| 200 W | −6% | — | 17.110903 | 17.110903 | 61.60 |
| 0 W | −6% | — | 15.327658 | 15.327658 | 55.18 |
| 200 W | +6% | +10 kg | 3.186540 | 3.186540 | 11.47 |
| 200 W | 0% | +10 kg | 9.337519 | 9.337519 | 33.62 |
| 200 W | 0% | TT, same Crr | 10.158604 | 10.158604 | 36.57 |

At 200 W, adding 10 kg costs 1.21 km/h on the climb and 0.24 km/h on the flat. Reducing CdA from 0.32 to 0.25 m² adds 2.72 km/h on the flat at constant mass and Crr.

For transients, integrate kinetic energy at 10 microsecond intervals. Start with E = mv²/2, compute v = sqrt(2E/m), accumulate v Δt and add (0.97 P − v F(v)) Δt to E. This independently avoids division by speed at rest.

| Flat case | Reference end speed / distance | Dashboard end speed / distance |
| --- | --- | --- |
| 200 W from rest, 1 s | 2.119 m/s · 1.418 m | 1.715 m/s · 0.961 m |
| Coast from 10 m/s, 10 s | 7.785 m/s · 88.164 m | 7.803 m/s · 88.275 m |

Launch undershoots speed by 19% and distance by 32%. End-speed force evaluation damps acceleration and the trapezoid misses the initial curvature. Coasting differs by only 0.11 m over ten seconds. Constant power immediately from rest is itself idealized. Compare shorter substeps and a torque-limited launch in a separate experiment before changing ride behavior.

## Rider controls and calibration

Keep rider mass, bike mass and bike type editable. Let riders enter a known positive finite CdA in m² or clear it to restore the preset. Snapshot the effective value with each ride. Height alone misses riding position and equipment, which influence effective drag area ([review of cycling drag measurement](https://pubmed.ncbi.nlm.nih.gov/21936289/)). Keep Crr, density and drivetrain efficiency fixed until independently calibrated.

For follow-up, compare repeated measured power and speed traces on a surveyed course in both directions, recording position, wind, air density, tire pressure, surface and power meter location. Estimate rolling losses at lower speeds and drag at higher speeds. Reserve separate runs for validation. Report speed and distance errors by grade, power, start and coast, and repeat at different tick intervals. Check missing samples and long gaps separately. No hardware or field calibration was performed.
