# ezMOD Agent Notes

## Project Overview
ezMOD is a browser-based digital logic circuit editor and simulator. Users build simple combinational circuits by dragging components onto a React Flow canvas and connecting ports, without writing code.

Current supported parts:
- `SIGNAL`: configurable input source with 1-8 boolean outputs.
- `AND`, `OR`, `NAND`, `NOR`: two-input, one-output gates.
- `NOT`: one-input, one-output gate.

The UI uses ANSI-style logic gate symbols. The simulator is purely combinational and rejects unstable feedback by detecting cycles.

## Commands
- Install dependencies: `npm install`
- Start dev server: `npm run dev -- --port 5173`
- Run tests: `npm test`
- Build: `npm run build`

In this Windows sandbox, Vite/Vitest may need approval because esbuild starts a child process.

## Code Map
- `src/App.tsx`: React Flow editor, node/edge state, drag/drop, edge rendering, inspector wiring.
- `src/components/CircuitNode.tsx`: custom React Flow node with Signal terminals and ANSI gate SVGs.
- `src/components/Palette.tsx`: draggable component library.
- `src/components/Inspector.tsx`: selected node/edge properties and Signal output editing.
- `src/simulation.ts`: pure combinational simulator and cycle detection.
- `src/connectionRules.ts`: pure connection validation for React Flow edges.
- `src/types.ts`: shared circuit and simulation types.

## Important Behavior
- Ports are named `in-0`, `in-1`, and `out-0`, `out-1`, etc.
- Only `out-* -> in-*` connections are valid.
- Each input port accepts at most one incoming wire.
- One output port may fan out to many input ports.
- Unconnected inputs default to `false`.
- Cycles are reported through `SimulationResult.errors` and rendered as red nodes/edges.

## Development Guidelines
- Keep simulator logic pure and testable; avoid coupling `simulation.ts` to React Flow types.
- Keep connection rules in `connectionRules.ts` when possible so invalid wiring stays covered by unit tests.
- Do not add persistence, clocks, registers, or Verilog parsing unless explicitly requested.
- Prefer focused tests for truth tables, connection rules, and cycle handling.
- Do not commit `node_modules/`, `dist/`, or `*.tsbuildinfo`; `.gitignore` already excludes them.
