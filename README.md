# ezMOD

ezMOD is a lightweight browser-based digital logic simulator. It lets users drag logic components onto a canvas, connect ports visually, and immediately see single-bit and multi-bit signal propagation.

## Features

- Drag-and-drop circuit editor built with React Flow.
- Grouped component palette with icons.
- ANSI-style logic gate symbols for `AND`, `OR`, `NAND`, `NOR`, and `NOT`.
- Multi-bit `Signal` sources, `Clock`, D flip-flops, registers, and edge-based bus bit extraction.
- Width-aware port wiring with validation.
- Live wire and port values, including bus labels such as `8'b10101100`.
- Global gate-delay mode that allows feedback loops for experimentation.
- Box selection, copy selection, and session-only custom module templates.
- Unit tests for gate simulation, bus propagation, clocked elements, and connection rules.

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
3. Select a `Signal` node and use the right inspector to change output count, width, and binary values.
4. Select a wire to branch it, or select a multi-bit wire and choose a bit to create a 1-bit derived branch.
5. Add `Clock`, `DFF`, and `Register` nodes for simple rising-edge state.
6. Watch wire labels, wire colors, and port badges update automatically.
7. Box select nodes to copy them or add them to the left palette as a session-only custom module.

## Current Rules

- Valid wires must go from output ports to input ports.
- Source and target port widths must match.
- One input port can only receive one wire.
- One output port can connect to multiple inputs.
- Wires are connections between ports, not draggable components.
- Unconnected inputs are treated as zero vectors.
- Feedback loops are marked as errors when gate delay is disabled.
- Feedback loops are allowed when gate delay is enabled.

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

- Persist custom modules.
- Save/load circuit JSON.
- Import/export project files.
- Add truth table or waveform views.
- Move large simulations into a Web Worker.
