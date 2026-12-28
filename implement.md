# Paper Plane Countryside — Implementation Roadmap (`implement.md`)

A stylized low-poly / faceted-PBR Three.js flight prototype inspired directly by [paper-plane-concept.png](paper-plane-concept.png). **Iteration 1** focuses on achieving reference-grade graphics, lighting, atmosphere, environmental storytelling, and a smooth playable glide loop over the English countryside valley before expanding into deeper arcade gameplay systems in later iterations.

---

## 1. Visual Contract (Matched to `paper-plane-concept.png`)

| Dimension | Target Specification |
| --- | --- |
| **Art Direction** | Bright, warm late-morning stylized low-poly / faceted PBR pastoral English countryside. Crisp sunlit facets with smooth warm-cool color contrast, never flat untextured clay and never muddy photorealism. |
| **Hero Subject** | Classic dart-folded crisp white paper plane (`~1.6 m` wingspan) positioned slightly below viewport center, gliding forward into the valley. Distinct central V-keel crease shadow (`#9db4d4`), subtle procedural paper fiber/tooth relief, **two parallel crimson stripes (`#d92d20`)** near the right wingtip, backlit edge warmth, and **two translucent curved wingtip vortex ribbon trails**. |
| **Camera Composition** | 35–42° FOV chase / reference camera positioned behind and slightly above the plane (`~3.4 m` back, `~1.05 m` up), looking slightly downward into the winding river valley so the horizon sits at ~72% screen height. Foreground framing uses an overhanging backlit top-left leafy branch plus soft close foliage masses at bottom-left and bottom-right. |
| **Lighting & Color** | Strong warm golden directional sun (`#fff1cc`) from upper-left casting crisp soft-edged shadows (`PCFShadowMap`, 2048×2048 texel-snapped) down-right across meadows and riverbanks; sky-ground `HemisphereLight` (`#8fd0ff` / `#5d7a2d`) + sky-matched PMREM environment reflections; coherent sky-to-horizon aerial perspective (`#1898e8` zenith → `#bde8fa` horizon → hazy blue-slate distant ridges `#7eaed0`). |
| **Focal Landmarks** | 1) Winding sparkling teal-cerulean river with sun glints downstream of a **twin-arch rustic stone bridge**; 2) **Left midground Cotswold village** (3 stone cottages with terracotta tiled roofs, glowing windows, smoking chimneys, flower gardens, dry-stone walls, wooden gate) + **square crenellated church bell tower** behind the trees; 3) **Pastoral paddock with grazing white sheep**; 4) **Right midground grassy/rocky hill crowned by a stone tower windmill** with rotating wooden lattice sails; 5) **Sweeping golden waving wheat fields** on the right foreground and distant hillside patchwork. |
| **Performance Budget** | Desktop target: `<= 300` draw calls, `<= 750k` triangles, `<= 300` geometries, `<= 60` textures, `<= 2` shadow-casting lights, DPR capped at `2` (desktop) / `1.5` (mobile), solid 60 FPS with instanced foliage, wheat, clouds, flowers, rocks, and sheep. |
| **Validation Gates** | Deterministic seed (`42`), no-post baseline parity, field/biome/normal debug views, desktop (`1280×720`) + mobile (`390×844`) captures via `npm run inspect:canvas`, zero console/page errors, visual scorecard average `>= 2.3` (no category `< 2`). |

---

## 2. Routed Three.js Skills Matrix

All available local Three.js specialist skills from the shared library are mapped explicitly to the systems they govern:

| Stage / System | Governing Skills | Concrete Contributions |
| --- | --- | --- |
| **Orchestration & Architecture** | `threejs-skill-router`, `threejs-game-director`, `threejs-gameplay-systems` | Strict system boundaries (`core/`, `world/`, `entities/`, `systems/`, `assets/`, `ui/`), deterministic seeded RNG, fixed-step update loop, testable hooks. |
| **Renderer, Materials & Shadows** | `threejs-materials-lighting`, `threejs-shadow-systems`, `threejs-aaa-graphics-builder` | r184+ physically based intensities, ACES Filmic tone mapping, PMREM sky IBL, texel-snapped moving directional shadow frustum, shared semantic `MaterialLibrary` + procedural canvas PBR maps. |
| **Sky, Clouds & Aerial Haze** | `3d-sky-background`, `threejs-atmosphere-aerial-perspective` | Camera-relative gradient sky dome with aligned upper-left sun disc/halo, shared horizon haze & distant mountain aerial perspective, sculpted faceted cumulus cloud bands. |
| **Terrain & Shared Fields** | `threejs-procedural-fields` | Single deterministic `WorldFields` source of truth (valley height, winding river centerline/width/bed depth, hill ridge, biome weights, slope) shared across terrain mesh, instanced flora, landmarks, water, and flight clearance. |
| **River Optics** | `threejs-water-optics` | Analytic multi-wave normal perturbation with derivative anti-aliasing, Fresnel sky/cloud reflection, Beer-Lambert teal depth absorption, crisp sparkling sun glints downstream of the bridge, bank foam edge. |
| **Architecture & Landmarks** | `threejs-procedural-architecture`, `threejs-procedural-geometry` | Dimensioned procedural kits: twin-arch stone bridge (voussoirs, cutwater pier, parapet), Cotswold stone cottages (terracotta roof tiles, chimneys, timber windows, stone walls, gate), crenellated church tower, rocky-hill tower windmill with rotating lattice sails. |
| **Vegetation & Wheat Fields** | `threejs-procedural-vegetation` | Instanced multi-lobe faceted low-poly trees with warm-sunlit-to-cool-shaded vertex gradients, leafy hedgerows, dense waving golden wheat stalks with rooted circular-arc wind shader, wildflowers, foreground depth-framing branches/foliage. |
| **Paper Plane & Paper Shader** | `threejs-procedural-geometry`, `3d-paper-material`, `threejs-procedural-vfx` | Exact multi-surface folded dart mesh with thickness & crisp central keel crease, procedural fiber/tooth normal + canvas texture with dual red right-wingtip stripes, backlit sheen, continuous wingtip vortex ribbon trails, chimney smoke wisps. |
| **Camera & Flight Controls** | `threejs-camera-direction`, `threejs-procedural-animation` | Scale-aware damped chase camera with banking horizon feel, exact Reference Shot inspection mode, smooth mode handoffs, responsive arcade glider physics. |
| **Post-Processing & Color** | `threejs-image-pipeline`, `threejs-bloom`, `threejs-exposure-color-grading` | Ordered HDR `EffectComposer`: `RenderPass` → high-threshold selective `UnrealBloomPass` (water glints & sun rim) → subtle warm sunlight grading/vignette → `OutputPass` (single tone-map/sRGB owner) + clean No-Post baseline toggle. |
| **HUD, QA & Visual Validation** | `threejs-game-ui-designer`, `threejs-visual-validation`, `threejs-qa-release` | Clean non-intrusive pastoral HUD, `lil-gui` visual debug modes, `artifacts/evidence.json` manifest, Playwright canvas pixel & render-budget verification, 10-category visual scorecard. |

---

## 3. Staged Implementation Plan

### Iteration 1 — Reference-Quality Graphics & Playable Flight Prototype *(Active Focus)*

- **Stage 1A — Project Foundation & Skill Architecture**
  - Scaffold Vite + TypeScript + Three.js (`three`, `lil-gui`, `@playwright/test`, `pngjs`).
  - Link project-local Three.js skills under `.agents/skills/`.
  - Implement deterministic seeded PRNG (`src/utils/random.ts`), disposal utilities, fixed-timestep loop (`src/core/Loop.ts`), and `window.__THREE_GAME_TEST_HOOKS__` / `window.__THREE_GAME_DIAGNOSTICS__`.
- **Stage 1B — Renderer, Lighting Rig, Sky Dome & Faceted Clouds**
  - Configure `WebGLRenderer` (ACES Filmic, sRGB, DPR cap, `PCFShadowMap`), sky-matched PMREM `RoomEnvironment`/sky bounce, warm upper-left key `DirectionalLight` with texel-snapped follow frustum, and cool-sky/warm-meadow `HemisphereLight`.
  - Build camera-relative procedural sky dome (`3d-sky-background`) with coherent aerial haze and upper-left sun glow.
  - Build layered sculpted low-poly cumulus cloud clusters with warm cream tops and cool lavender-blue undersides slowly drifting across the valley.
- **Stage 1C — Shared Countryside Fields, Rolling Terrain & Distant Mountains**
  - Author `src/world/WorldFields.ts` defining exact valley topography: foreground meadow slope, left village terrace, grazing paddock, winding river channel carving under the bridge, right golden wheat hillside, windmill knoll with rocky outcrop face, far patchwork valley, and distant layered blue-slate mountain ranges.
  - Compile faceted low-poly terrain mesh with vertex-colored grass/meadow stripes, golden wheat field zones, damp mossy riverbanks, and subtle AO grounding.
  - Add distant atmospheric mountain ring blended seamlessly into the horizon haze.
- **Stage 1D — Winding Sparkling River & Twin-Arch Stone Bridge**
  - Build river surface mesh conforming to the winding river channel curve with custom `threejs-water-optics` shader: multi-band derivative-filtered ripples, Fresnel sky reflection, Beer-Lambert teal depth color, bridge-shadow modulation, sparkling specular sun glints, and soft bank foam.
  - Build authored twin-arch stone bridge (`src/world/landmarks/StoneBridge.ts`): semicircular arch vaults, voussoir stones, central cutwater pier, cobbled road surface, stepped parapet walls, and procedural weathered stone PBR texture.
- **Stage 1E — English Village, Church Tower, Hillside Windmill & Pastoral Sheep**
  - **Cotswold Cottages** (`src/world/landmarks/VillageKit.ts`): 3 pitched terracotta-roofed stone cottages with stone chimneys, animated rising smoke wisps, recessed doors, timber-mullioned windows, lush pink/yellow garden flower bushes, low dry-stone perimeter walls, and wooden paddock gate.
  - **Church Tower**: Square weathered limestone tower with battlements, buttresses, and Gothic belfry arches rising above the left background trees.
  - **Hillside Windmill** (`src/world/landmarks/Windmill.ts`): Tapered plastered/stone tower, terracotta conical cap, embedded rocky hillside outcrop boulders, and 4 rotating wooden lattice sails.
  - **Grazing Sheep**: Instanced/grouped sculpted low-poly sheep with subtle idle head-bob grazing animations in the fenced left paddock.
- **Stage 1F — Instanced Foliage, Hedgerows, Waving Golden Wheat & Foreground Framing**
  - **Low-Poly Trees**: Multi-lobe faceted canopy archetypes with sunlit yellow-green tops & deep emerald shaded undersides on sculpted tapered brown trunks, instanced across valley groves, riverbanks, and distant hedgerows.
  - **Leafy Hedgerows**: Faceted undulating hedgerow segments outlining paddocks, village walls, riverbanks, and wheat borders.
  - **Waving Golden Wheat Field**: Dense `InstancedMesh` wheat clusters across the foreground-right slope with rooted circular-arc wind gust waves and warm golden stalk shading.
  - **Meadow Details**: Instanced white/yellow wildflowers, river reeds, and faceted gray boulders.
  - **Cinematic Foreground Depth Framing**: Overhanging sunlit top-left branch with backlit leaf clusters + soft-framing foreground corner canopies matching the reference composition (gracefully transitioning out as the plane flies forward into free flight).
- **Stage 1G — Hero Paper Plane, Wingtip Vortex Trails & Flight Prototype**
  - **Paper Plane** (`src/entities/PaperPlane.ts`): Custom folded `BufferGeometry` with realistic dart proportions, crisp V-keel fold, beveled paper edge thickness, procedural paper tooth/fiber bump + canvas albedo featuring fold shading and **two crisp red stripes near the right wingtip**, plus subtle backlit wing translucency.
  - **Wingtip Air Trails**: Dynamic dual ribbon trails streaming smoothly from left and right wingtips with curved ribbon geometry and smooth alpha fade, plus subtle air-stream motes and soft dynamic ground shadow.
  - **Playable Glider Mechanics**: Smooth WASD / Arrow / Mouse-tilt flight physics (banked turns, pitch climb/dive trading altitude for airspeed, gentle stall recovery, terrain collision bounce/reset, plus seamless toggle between **Reference Shot Mode** and **Free Glide Mode**).
- **Stage 1H — Finishing Pipeline, Minimal Pastoral HUD & Visual Validation**
  - Assemble ordered `EffectComposer` (HDR `RenderPass` → subtle `UnrealBloomPass` → subtle warm sunlight grading/vignette → `OutputPass`) with one-click No-Post baseline toggle.
  - Add clean, minimal pastoral HUD (airspeed, altitude, camera/mode pills, subtle control hint) that auto-hides for clean reference captures, plus `lil-gui` graphics debug drawer (`G` key).
  - Run `npm run build` + `npm run inspect:canvas` against `artifacts/evidence.json`, visually inspect every screenshot against `paper-plane-concept.png`, iterate on visual polish, and record the 10-category scorecard in `artifacts/final-evidence.md`.
- **Stage 1I — Folded Paper Message, Bedroom Intro Composer & Shareable Link** *(Core Game Hook)*
  - **Live Desk Writing in the Folding Intro**: During the 3D bedroom folding intro (`Intro.ts` / `FoldingSheet.ts`), provide a non-blocking stationery **Write a Message** panel (`To`, `Message`, `From`) alongside the flat paper sheet before Step 1. As the player types, their handwritten fountain-pen ink renders live onto the 3D `FoldingSheet` mesh with UV coordinates preserved across every clipped crease, so they watch their own note crease, fold inward, and fly out the bedroom window into the valley (while also imprinting faint ink onto the playable `PaperPlane` wing texture).
  - **Zero-Backend Shareable URL**: Encode the folded message and active flight leg (`outbound` vs. `return`) cleanly into a URL-safe hash payload (`#note=...`) with one-click **Copy Share Link** / **Copy Reply Link** right inside the intro and valley composer so anyone can send their folded paper plane game link to a friend with zero backend required.
  - **Two-Way Lakeside House & Start House Window Delivery Loop**: Widen the far end of the winding river into a sunlit countryside lake crowned by a **Lakeside Cottage** (`DeliveryHouses.ts`) with a wooden jetty, bobbing rowboat, fluttering curtains, and a recessed glowing **open upstairs bedroom window**. Flying the plane across the lake and into the Lake House window delivers and unfolds the creased cotton-rag letter; clicking **Write Reply & Fly Back** lets the recipient compose a reply, copy a return `#note=...` link, and launch straight out of the Lake House window to fly back across the valley into the matching **Start House open bedroom window** at the start point.

---

### Iteration 2 — Core Flight Loop, Aerodynamics, Animated 3D Unfold & Thermal Updrafts
- Refine glider flight model: lift/drag polar curve, energy conservation (dive for speed, pull up to trade speed for altitude), wing-tip stall feel, crosswind gusts near the hillside windmill.
- Upgrade the letter reveal with a real-time **3D vertex-animated paper plane unfolding transition** directly in the Three.js scene (unfolding the double-bottom-fold keel and wings flat toward the camera using `3d-paper-material` wicking ink & backlit paper translucency).
- Add selectable **paper stock & ink themes** (Cotton Rag, Warm Washi, Kraft; Fountain Ink, Crimson, Forest Green) persisted inside the shared `#note=` link payload.
- Add visible rising **warm thermal updraft columns** (swirling golden leaf/pollen ribbons) over sunlit wheat fields and hills that lift the paper plane when circled.
- Add ground-effect boost when skimming low over the river or under the twin stone bridge arches.

### Iteration 3 — Course Objectives, Delivery Destinations, Rings & Progression
- Design a handcrafted **Countryside Delivery Route** weaving from the village launch ridge → under the stone arch bridge → low skim over the wheat field → thermal climb around the windmill sails → delivery landing at the **Village Cottage Mailbox** or **Windmill Overlook** to open the folded message.
- Add authored floating **origami wind rings / golden pinwheels** with distance visibility, pass-through chime + burst VFX, combo chain multiplier, and breeze-boost impulse.
- Add **Send a Note (Delivery)**, **Free Flight**, and **Glide Challenge (Timed / Score Run)** modes with instant restart (`R`).

### Iteration 4 — Procedural Audio, Tactile Feel & Polish
- Web Audio procedural soundscape (`threejs-audio-generator` / Web Audio synth): velocity-mapped paper-wind rush, gentle crisp paper flutter on sharp banks, warm river babble proximity ambience, distant windmill creak, church bells chime, sheep bleats, and ring-collect chimes.
- Tactile flight juice: subtle FOV expansion during dives, gentle wing-flex oscillation in turbulence, near-miss river spray droplets & wheat-tip rustle trails.
- Responsive mobile touch controls (virtual thumbstick / tilt glide).

### Iteration 5 — Optimization, Automated Playtest & Release Packaging
- Distance LODs for far trees/cottages, frustum culling audits, GPU frame-time profiling on hardware Chromium.
- Automated Playwright bot flight test (`tests/bot-playtest.ts`) + visual regression baseline (`tests/visual.spec.ts`).
- Production bundle optimization and static hosting verification.
