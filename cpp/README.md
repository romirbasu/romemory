# The C++ engine

This folder is the plugin's computation, written in C++17 and compiled to WebAssembly so it runs inside
RemNote. It's small (about 400 lines), so it's a good place to learn the language. Read it in this order.

| File | What it does | C++ ideas you'll meet |
|---|---|---|
| `include/autopilot/memory.hpp`, `src/memory.cpp` | The memory model: how stability and difficulty change after each answer, and the chance you remember a card on a given day | `namespace`, `struct`, `enum class`, `constexpr`, `std::array`, `std::optional`, `std::clamp`, `<cmath>` |
| `include/autopilot/scoring.hpp`, `src/scoring.cpp` | Turns a card's RemNote history into a status (new, weak, shaky, solid), recall, and exam-day projections | `std::vector`, range-for, lambdas, `std::count_if`, `std::stable_sort`, `static_cast` |
| `include/autopilot/plan.hpp`, `src/plan.cpp` | Today's plan: reviews due, new cards paced to the exam, weakest topics first | `std::iota`, sorting indices instead of objects, integer vs floating-point division, `std::ceil` |
| `include/autopilot/replay.hpp`, `src/replay.cpp` | Readiness at past moments, for the "readiness over time" chart | NaN as "no value" (`std::numeric_limits`, `std::isnan`), `reserve` |
| `bindings/embind.cpp` | The bridge to JavaScript: converts JS arrays and objects to the structs above, and back | Emscripten's `embind`: `emscripten::val`, `EMSCRIPTEN_BINDINGS` |
| `tests/engine_test.cpp` | Native tests: hand-written checks, then the 400 golden cases from TypeScript | `<fstream>`, `std::istringstream`, `main` with `argc`/`argv` |

## How it fits together

```
RemNote ──SDK──▶ TypeScript (src/lib/tracker.ts) ──plain objects──▶ engine.ts ──▶ C++ via WebAssembly
                                                                       └──────▶ TypeScript fallback
```

- **Headers (`.hpp`) declare and sources (`.cpp`) define.** Other files only `#include` the header,
  so they know the function exists and what it takes; the linker joins the pieces.
- **No RemNote or JavaScript types in the engine.** Only `bindings/embind.cpp` knows about JavaScript.
  That's why the same code compiles with plain g++ for the native tests.
- **Times are milliseconds** (like JavaScript's `Date.now()`) and travel as `double`, which holds them exactly.

## Build and test

```powershell
npm run test:cpp     # g++ build of src/ + tests/, runs the checks (no Emscripten needed)
npm run build:wasm   # Emscripten build → public/engine/autopilot_engine.mjs + .wasm
npm test             # includes a WebAssembly-vs-TypeScript comparison once the .wasm exists
```

When you change the behaviour on purpose, change the TypeScript copy in `src/lib/engine.ts` and
`src/lib/memory.ts` too, then run `npm run golden` to regenerate `tests/golden.txt`.

## Ideas to try

- Add a `Grade` for "too early" and see what has to change (the enum, `toAnswer`, the tests).
- Make the weights configurable: pass a `std::array<double, 19>` into `nextState` instead of the constant.
- Profile `readinessSeries`: it replays every card from scratch for each day. Can you replay each card
  once and sample it at every time?
