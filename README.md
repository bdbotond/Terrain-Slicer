# Miniature Base Editor


I made this project because I hate that I can't put my army or my Kill Team on one base together. I can only paint the bases and put them on a larger scene. My goal was to create an "app" that I can use to lower/sink the basic 32 and 40mm bases into a larger scene, putting my army into small dioramas. It now creates 2 pieces: one cut for the base and one cut to cover the hole, in my opinion the cover is not worth to print it, but I will try to fix it by giving it a more height and a better fitting connecting part. The app can cut removable miniature base sockets into terrain pieces or any **STL, OBJ, GLB, or embedded glTF** model.

See the resuts for the printed version of the first base.

Next, I want to add a part when ypu can print only the base tooer part of the model and use your own bases to reduce filament usage and print time. Then add place for magnets into the parts, and some 'locking' to stop them from spinning, on their place.


## Todo

- [ ] Add option to print only the base topper part.
- [ ] Add magnet holes.
- [ ] Add parts to prevent spinning.
- [ ] Fix the cover to make a better fit.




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


## Demo Video

![Demo](demo/demo.gif)

## Demo Screenshots

| | | |
|---|---|---|
| ![Screenshot 1](demo/demo_img1.png) | ![Screenshot 2](demo/demo_img2.png) | ![Screenshot 3](demo/demo_img3.png) |


# Demo resutls

I think it not worth to print the cover, it will be very thin and fragile. But the other parts it look good.

| | | |
|---|---|---|
| ![Screenshot 1](demo/parts.jpg) | ![Screenshot 2](demo/base.jpg) | ![Screenshot 3](demo/full_base.jpg) |
