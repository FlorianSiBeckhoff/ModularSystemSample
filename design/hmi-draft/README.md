# HMI draft: cup filling line in 3D

Open `cup-line-hmi.html` in Chrome or Edge. It is one file and works without internet.

- Click a device in the model: its status panel appears next to it.
- Click the status panel: the controls open on the right. They work in **Manual** mode only
  (stop the machine first, then switch the mode in the bar at the bottom).
- The bar at the bottom is the machine control. It is always visible.
- Messages appear top right. The bell shows all of them.
- The flask button simulates faults. It exists only in this draft.

Everything moves by a simulation in the page. In the real HMI the values come from `Hmi.Devices[n]`
(`HmiDevice`), `Hmi.Machine`, `Hmi.Modules[n]` and the TwinCAT event logger.

## Rebuild

| What | Command | Result |
|---|---|---|
| 3D model (Blender 4.2 or newer) | `blender\build.ps1` (`-Cups 12` for the preview, `-Render` for a picture) | `build\cup-line.glb`, `cup-line-preview.glb`, `.blend`, `.png` |
| Page | `cd web; npm install; npm run build` | `cup-line-hmi.html` |
| three.js and the model for the TwinCAT HMI | `cd web; npm run tchmi` | `HMI\Lib\three-cupline.js`, `HMI\Imports\Models\cup-line.glb` |

The model is made by code: `blender\build_line.py`. Every device is an empty with the extras
`device`, `name`, `module`, `kind` and `cup`. Its moving parts hang below an empty with `moving` and `stroke`
(the offset at full stroke). The page finds devices through these names.

## One model for 1 to 12 cups in a row

`cup-line.glb` fits every `CUPS_PER_ROW`. The TwinCAT HMI (`HMI/CodeBehind/CupLine3D.js`, `buildForCups`)
puts it together when it starts, for `Hmi.Line.CupsPerRow`:

| In the model | What the HMI does with it |
|---|---|
| Parts with the extra `lane` = 1 (magazine, suction cup, nozzle, load cell, heater ring, press pad, gripper, sensors). They are made for one cup in the middle | Copies them to every cup, 150 mm apart |
| A device with `cup` = 1, e.g. `FillMain.FillValve.1` | The copies become `FillMain.FillValve.2` ... with `cup` = 2 ... It finds the PLC device by `ModuleNumber`, `Name` and `Cup` |
| All other parts are drawn for 2 cups. Each point has the attribute `_SHIFT`: -1 at the front, +1 at the rear, 0 in the middle | Moves each point by `_SHIFT` × (cups − 1) × 75 mm − 75 mm (not below 0): the machine gets deeper |
| The plate template (`Plate`, material `Aluminium`) with `plateLength`, `plateThickness`, `plateMargin`, `holeRadius` | Makes the plate again, with one hole per cup |

In `build_line.py`: make a part that exists once per cup inside `with lane():`, at `y = 0`, and give its device
`cup=1`. Everything else is drawn for 2 cups as before; the build adds `_SHIFT`.

`cup-line-preview.glb`, `.blend` and `.png` show the model put together in Blender for `-Cups` (default 2).
The draft page uses the preview.
