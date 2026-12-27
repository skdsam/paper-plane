# Paper Plane — Countryside Glide

A stylized low-poly / faceted-PBR Three.js paper-plane gliding game inspired by [paper-plane-concept.png](paper-plane-concept.png).

![Paper Plane Countryside Concept](paper-plane-concept.png)

## Current Status — Iteration 1 (Graphics & Free-Glide Prototype)
- **Hero Paper Plane**: Folded double-bottom-fold origami dart mesh with physical paper thickness, procedural cotton-rag fiber/tooth relief, dual crimson right-wingtip stripes, and curved double-filament wingtip vortex trails.
- **English Countryside World**: Smooth velvety sunlit meadows with instanced grass carpet & wildflowers, winding reflective river with analytic ripples and sun sparkles, twin-arch rustic stone bridge, Cotswold stone cottages with smoking chimneys, dry-stone garden walls & flowers, crenellated church bell tower, grazing sheep, waving golden wheat fields, hilltop stone windmill with rotating lattice sails, and 24 top-sunlit drifting cumulus cloud formations.
- **Roadmap**: See [implement.md](implement.md) for the full multi-iteration roadmap (thermals, wind-ring course, procedural Web Audio, and automated QA).

## Controls
- **WASD / Arrow Keys**: Launch glide, steer/bank, pitch climb/dive
- **Space / Shift**: Breeze speed boost
- **V**: Cycle camera modes (`Reference`, `Glide`, `Orbit`)
- **R**: Reset to launch grove
- **P**: Toggle No-Post baseline
- **G**: Toggle `lil-gui` Graphics Inspector

## Development

```bash
npm install
npm run dev
```

### Build & Visual Inspection

```bash
npm run build
npm run preview -- --port 5188
npm run inspect:canvas -- --manifest artifacts/evidence.json --url http://127.0.0.1:5188 --seed 42
```
