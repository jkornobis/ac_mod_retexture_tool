# Smoke test, by hand, on Le Mans (`sx_lemans`)

Run after any change to the Replace window. Ten minutes. Note the step number of anything that
looks wrong.

1. Open the mod. `acf_ac_crew.kn5` shows 10 textures, not 20.
2. In the sidebar pick the archive `sx_lemans_obj.kn5` (a different one from step 1), find
   `barr_lman_pitwall_sign_combine_004_diff.dds` and open Replace. It opens on "A part of it".
   (The same texture also sits in `sx_lemans_2024.kn5`, `sx_lemans_rceday.kn5` and
   `seek_lm\extension\seek_lm_sponsors.kn5`; use `sx_lemans_obj.kn5` for the test.)
3. The chosen part has a red and white outline. Click another part on the picture: it is chosen.
4. Pick a banner, then set Fit to Fill. Drag the picture: the banner moves inside the part only.
5. Arrow keys move it too, Shift for bigger steps. Size and Centre work.
6. Keep this part, go to the next, keep it. "Use the kept parts" applies both.
7. Open Replace again, go to "Whole texture". One banner fills the whole texture.
8. "My own box": click a sign, the box fits itself. Drag to make a second box. Ctrl+Z removes it,
   Ctrl+Shift+Z brings it back.
9. Move a box by its body, resize it by its white squares. Switch "Dragging moves" to
   "The picture inside", choose a banner with Fit inside, drag: the picture moves, the box stays.
10. Scroll the logo list: the options above it stay in view. Each logo shows a percentage.
11. Apply, close the app, open it again, open the texture: the boxes are back.
12. "New banner" opens the Studio at this texture's size. Drag the preview to move the logo.
