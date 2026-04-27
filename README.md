# ezMOD

ezMOD is a lightweight browser-based digital logic simulator. It lets users drag logic components onto a canvas, connect ports visually, and immediately see `0/1` signal propagation.

## Features

- Drag-and-drop circuit editor built with React Flow.
- ANSI-style logic gate symbols for `AND`, `OR`, `NAND`, `NOR`, and `NOT`.
- Configurable `Signal` source with 1-8 boolean outputs.
- Click-and-drag port wiring with validation.
- Live wire and port values.
- Cycle detection for unsupported combinational feedback.
- Unit tests for gate simulation and connection rules.

## Tech Stack

- Vite
- React
- TypeScript
- React Flow (`@xyflow/react`)
- Vitest

## Getting Started

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev -- --port 5173
```

Open:

```text
http://localhost:5173
```

Run tests:

```bash
npm test
```

Build for production:

```bash
npm run build
```

## How To Use

1. Drag a component from the left palette onto the canvas.
2. Drag from a green output port to a gray input port to create a wire.
3. Select a `Signal` node and use the right inspector to change its output count and `0/1` values.
4. Watch wire labels, wire colors, and port badges update automatically.
5. Select nodes or wires and press `Delete` or `Backspace` to remove them.

## Current Rules

- Valid wires must go from `out-*` ports to `in-*` ports.
- One input port can only receive one wire.
- One output port can connect to multiple inputs.
- Unconnected inputs are treated as `0`.
- Feedback loops are detected and marked as errors instead of simulated.

## Project Structure

```text
src/
  App.tsx                    React Flow editor and app state
  components/
    CircuitNode.tsx          Custom Signal and logic gate node rendering
    Inspector.tsx            Selected node/wire properties
    Palette.tsx              Draggable component palette
  connectionRules.ts         Wire validation rules
  simulation.ts              Pure combinational simulation
  types.ts                   Shared circuit types
```

## Roadmap Ideas

- Save/load circuit JSON.
- Import/export project files.
- Add clocks, flip-flops, and registers.
- Add truth table or waveform views.
- Move large simulations into a Web Worker.
