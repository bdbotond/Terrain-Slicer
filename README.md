# Terrace Miniature Base Editor

Cut removable miniature base sockets into the default **Terrace Ruins** terrain or any watertight **STL, OBJ, GLB, or embedded glTF** model.

[![Watch demo video](demo/Screenshot%202026-12-24%20181102.png)](demo/demo.mp4)

[Watch demo (MP4)](demo/demo.mp4)

## Screenshots

| | | |
|---|---|---|
| ![Screenshot 1](demo/Screenshot%202026-12-24%20181102.png) | ![Screenshot 2](demo/Screenshot%202026-12-24%20181113.png) | ![Screenshot 3](demo/Screenshot%202026-12-24%20181127.png) |

## Quick Start
- **Online:** Open the hosted page.
- **Offline:** Open `index.html` directly (or double-click `Start editor.cmd` on Windows).

## How to Use
1. **Load a model:** Uses `terrace.stl` by default. Drag a file onto the page or use **Model → File** for your own model. Set **Up axis** (`Z up` / `Y up`) and **Longest side (mm)**.
2. **Place bases:** Click anywhere on the model to add a base. Drag to move, or edit **X / Y** coordinates.
3. **Adjust fit settings (mm):** Select a base to edit only that base, or set defaults for the next one:
   - **Bottom Ø / Top Ø:** Insert diameters at the floor and top.
   - **Depth:** Socket depth below the surface.
   - **Clearance:** Radial gap per side.
4. **Inspect 3D:** Switch between **Open sockets**, **Fitted bases**, **Exploded view**, and **Selected insert**.
5. **Export:** Click **Export terrain + bases (.zip)** to download the cut terrain, `insert-*.stl`, 1 mm connected `plate-*.stl` cover plates, and editable `.scad` file.
