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
| 3D model (Blender 4.2 or newer) | `blender\build.ps1` (`-Render` for a picture) | `build\cup-line.glb`, `.blend`, `.png` |
| Page | `cd web; npm install; npm run build` | `cup-line-hmi.html` |
| three.js and the model for the TwinCAT HMI | `cd web; npm run tchmi` | `HMI\Lib\three-cupline.js`, `HMI\Imports\Models\cup-line.glb` |

The model is made by code: `blender\build_line.py`. Every device is an empty with the extras
`device`, `name`, `module`, `kind`. Its moving parts hang below an empty with `moving` and `stroke`
(the offset at full stroke). The page finds devices through these names.
