> [!WARNING]
> This project is purely vibecoded. There has not been any human involvement in coding or writing other than this sentence here whatsoever.


# PCB Arcade

[Play in your browser](https://ozelhd.github.io/pcb-arcade/)

Explore the **eos-Taks-PCB** demo, walk underneath a connector, fly a loop, or surf the copper traces. The desktop-style tracker also has a build checklist, inventory, shopping list and CSV export.

## Play

| Action | Control |
| --- | --- |
| Open Explorer | Explore or F7 |
| Walk | WASD, Shift to run, C to crouch, Space to jump |
| Fly | F, mouse or arrows to steer, Q/A for throttle, E to roll, O to loop |
| Surf | T, then W to launch and A/D to steer |
| Fire | Click, keys 1–3 to switch weapons |
| Return to walking or respawn | L or R |
| Release mouse | Esc or M |
| Party Mode | F8, Space for fireworks |

Use Help → Using EOS Tracker for the complete controls. A desktop browser with WebGL 2, keyboard and mouse works best.

## Open a board

1. Choose **Link KiCad folder** and select a project folder or parent directory. You can also select one or more layouts under **File → Open board files**.
2. Choose a board in Project Explorer. The reader uses the layout file, so the folder and project can have any name.
3. Click **Explore** or **Party Mode**. Use **File → Unlink & show demo** to return to the example.

The browser reads modern KiCad S-expression layouts, including top and bottom tracks, arcs, vias, pads and footprint properties. Without a model it estimates package shapes and silkscreen from the layout. Complex pads, cutouts and mechanical details may differ from KiCad. Surfing needs routed outer-layer traces. Review the layout-derived component list against the schematic before buying parts.

For more accurate geometry, export a binary glTF from KiCad with pads, silkscreen and the default origin. Place it next to the layout with the same base name, such as `radio.glb` alongside `radio.kicad_pcb`. An example command is `kicad-cli pcb export glb --include-pads --include-silkscreen --subst-models --output radio.glb radio.kicad_pcb`.

### Build a complete folder of models

Choose **Project → KiCad 3D models** to download [the optional local exporter](export_models.py). Run it on the computer with KiCad 10, Python 3.10+ and the relevant KiCad libraries. Open it and choose the same project folder as in the browser, or run `python export_models.py "path/to/your/folder"`. Refresh the linked folder after it finishes.

The exporter works on temporary copies and creates a **PCB Arcade Models** directory inside the chosen folder. It mirrors each layout's path in this directory. A matching GLB beside a layout takes precedence over the cache. The exporter can resolve moved files by unique model filename within the folder. Check the terminal for missing models and export warnings. Use `--force` to regenerate the cache after installing new libraries. Only process projects you trust.

## Storage

The site ships as static files. It reads selected files locally and has no board upload service. Tracker edits are local to this browser. On browsers supporting directory handles, the site remembers the selected handle and checks for changes every 30 seconds while idle. The browser may ask you to reconnect. Other browsers use a snapshot that you can refresh by selecting the folder again.

Unlinking drops the folder connection. Tracker entries remain in the browser until you clear site data. Use File → Download backup to save a separate copy.

## Development

Serve the directory at localhost with `python -m http.server 8080 --bind 127.0.0.1`. Run `node --test` for importer tests. The included Three.js distribution is covered by [its MIT license](THREE-LICENSE.txt).
