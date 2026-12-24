# Terrace Miniature Base Editor

Open `index.html` directly (offline) or serve the folder on any static host (online). No build step or external APIs required.

## Load Model
- Starts on the baked default terrace (`assets/terrace.stl`, 21,264 welded triangles, `160 × 184 × 139 mm`).
- Drop a file onto the page or use **Model → File** for any watertight STL (binary or ASCII up to 40 MB), OBJ, GLB, or embedded uncompressed glTF.
- Set **Up axis** (`Z up` / `Y up`) and **Longest side (mm)**. Click **Use terrace** to return to the default model.
- Identical vertices are welded directly into Manifold. Non-manifold meshes are rejected with open and non-manifold edge counts.

## Place Bases
- Click anywhere whose centre is on the model. Drag to move or edit **X** (+right) and **Y** (+rear, −front).
- Openings may touch (`0 mm` gap) but cannot overlap. Deep cuts punch through `Z = 0` and may split parts.
- Select any base to edit its own **Bottom Ø**, **Top Ø**, **Depth**, and **Clearance** separately; clicking empty space adds a new base using the current inputs.
- **Fit settings (mm):**
  - **Bottom Ø** (`> 0`): insert diameter at seat floor.
  - **Top Ø** (`> 0`): insert diameter at `floor + depth` and above.
  - **Depth** (`> 0`): thickness below the lowest surface point inside the widest opening.
  - **Clearance** (`≥ 0`): radial allowance per side.
- Terrain openings are straight cylinders matching `max(Bottom Ø, Top Ø) + 2 × Clearance` from floor to top.
- Each hole also exports a connected 1 mm shell cover plate (`plate-*.stl`) that follows steps and slopes in one piece (ring when diameters differ, full cap when equal).

## Inspect 3D
Switch between **Open sockets**, **Fitted bases**, **Exploded view**, and **Selected insert**. Drag to orbit and scroll to zoom. Uses WebGL with automatic 2D canvas fallback.

## Export
- **Export terrain + bases (.zip):** cut terrain STL, `insert-*.stl`, `plate-*.stl`, editable `.scad`, and `*-uncut.stl` when referenced.
- **Save editable OpenSCAD:** downloads `.scad` directly.
- **Save parts to a folder…:** writes files directly where supported.
- **Local export (Windows offline/localhost only):** copy layout JSON into `Export layout.cmd` to save under `exports/`.

## Tests
```powershell
node src/selftest.cjs
```
