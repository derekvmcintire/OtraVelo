# Cycling Companion engineering standards

Use these rules for new code. An accepted architecture decision record (ADR) can override a specific rule. Follow the nearest conforming example for details left open.

## Put each decision in one place

| Under `src/` | Owns | May import from |
|---|---|---|
| `domain/` | Pure calculations, validation and state transitions | Domain only |
| `application/` | Use cases, effect ordering and ports | Application, domain |
| `adapters/` | Bluetooth, simulated devices, clocks, files and storage | Adapters, application ports, domain |
| `ui/` | Rendering, input, formatting and temporary form state | UI, application API, domain types |
| `bootstrap/` | Wiring real or simulated implementations | All layers |

Keep `main.tsx` limited to startup. Do not introduce import cycles. Define a port at an actual I/O boundary. Start with a function in the owning module. Extract shared code when two callers need the same rule.

For example, `domain/workout/` resolves 88% of a 250 W FTP to 220 W. Preview and live execution call the same function. The trainer adapter only translates the resolved command.

## Write predictable TypeScript

- Use strict TypeScript, named exports and explicit return types on public functions. Use `unknown` for untrusted input and narrow it before use.
- Use PascalCase for types and React components. Use camelCase for other values and functions. Name files in kebab-case except for PascalCase component files. Let repository tools own formatting and import order.
- Validate external data at the adapter boundary. Enforce business invariants in the domain. Return expected failures through a shared result type, `{ ok: true, value } | { ok: false, error }`, with a stable `error.code`. Translate codes into messages in the UI.
- Name quantities with units, such as `powerW`, `distanceM`, `speedMps`, `massKg` and `durationMs`. Use `gradeRatio = 0.10` for 10% grade and `intensityPct = 85` for 85% intensity. Convert at boundaries. Round only for display or device precision.

## Protect ride behavior

- Give the session core explicit state, events and elapsed time. Return the next state and requested effects. Use monotonic time for elapsed intervals and UTC for timestamps. Keep workout time independent of simulated distance.
- Keep measured power, target power and simulated values distinct. Preserve real zeroes. Represent missing samples as `null` and track freshness separately.
- One application coordinator owns trainer commands. Check capability and validated limits. Track requested and acknowledged modes separately. Surface unknown state on lost confirmation. Never replay stale commands after reconnection.
- Preserve source files and session snapshots. Version persisted formats. Retrying finalization must produce one recorded activity per session.

## Verify the change

- Test changed behavior at the lowest useful layer. Cover the normal case and a relevant boundary or failure. For a bug, first reproduce it with a failing test.
- Mirror the owning module under `tests/unit/` or `tests/integration/` using `*.test.ts`. Use `tests/browser/*.spec.ts` for user journeys. Use synthetic fixtures.
- For ride simulations, use a manual clock and fake devices. Exercise the shortest scenario that proves the rule. Never sleep through a ride. Keep hardware tests opt-in and outside CI.
- Run affected tests and configured type, lint and build checks before handoff. Check changed screens at 1280 × 720 when the browser environment is available. If infrastructure prevents browser verification, record the limitation and the specific checks deferred to review. Report failures and skipped checks.

Record an ADR in `docs/decisions/` for changes to layer boundaries, persistent formats, trainer safety policy or project-wide conventions. Include the decision, reason and consequences. Routine changes need no separate design document.
