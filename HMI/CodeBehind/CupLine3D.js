// =====================================================================================================
// CupLine3D.js - the 3D view of the cup line (code-behind of Viewer3D.content)
//
// This is the only own JavaScript of the HMI. Everything else (texts, buttons, colours, messages) is
// made with standard controls in Overview.content and can be changed in the designer.
//
// What it does:
//   - shows the Blender model Imports/Models/cup-line.glb in the HtmlHost "Viewer3DHost"
//   - puts the model together for ADS.PLC1.Hmi.Line.CupsPerRow (1 to 12 cups side by side, see buildForCups);
//     when the number changes, the view starts again
//   - moves the model with the PLC data:  ADS.PLC1.Hmi.Devices  (cylinders, axes, lamps, faults)
//                                         ADS.PLC1.Hmi.Rows     (the cups in the plates)
//   - click on a device:  writes its place in Hmi.Devices to %i%SelectedDevice%/i% (0 = first device)
//                         and shows the status card (%i%CalloutVisibility%/i% = Visible)
//   - hover over a part: shows only its name. The status is shown only after a click (status card)
//   - keeps the status card (container "DeviceCard" in Overview.content) next to the selected part
//     and draws the thin line from the part to the card; it stays right of an open module page
//   - tells the device panel which command buttons fit the device (%i%ShowCylinderCommands%/i% ...)
//     and if a value is worth showing (%i%ShowCardValue%/i%: axes and analog values)
//   - follows %i%ShowGuard%/i% (guard glass on/off) and %i%CameraView%/i% (Home, Selected or a module)
//
// three.js comes from Lib/three-cupline.js (window.CupLineThree). The model is made by
// design/hmi-draft/blender/build_line.py; the device names in the model are the PLC device names.
// =====================================================================================================
(function (TcHmi) {
    'use strict';

    const HOST_ID = 'Viewer3DHost';
    const CARD_ID = 'DeviceCard';                 // the status card, a Container in Overview.content
    const PAGE_ID = 'ModulePageRegion';           // the page of a module (Module<Name>.content), left side
    const KEEP_FREE = { top: 80, bottom: 104, side: 16 };   // the tabs and the fault bar stay visible
    // How much the 3D view may cost. Lower values make it lighter for the PC.
    const PERFORMANCE = {
        maxFps: 30,             // frames per second while something moves
        maxPixelRatio: 1.25,    // 1 = one pixel per screen pixel, also on high-dpi screens
        shadowMapSize: 2048,    // resolution of the shadows
        shadowFps: 6,           // how often the shadows of moving parts are drawn again
        plcInterval: 100,       // ms: how often the 3D view gets Hmi.Devices and Hmi.Rows. The rest of the HMI
                                // uses websocketIntervalTime (500 ms), too slow: a cylinder moves in 200 ms
    };
    // Devices and rows come in the same message (same group), so the cups and the chain fit together.
    const fast = symbol => `%s%${symbol}|Interval=${PERFORMANCE.plcInterval}|SubscriptionGroup=CupLine3D%/s%`;
    const DEVICES_SYMBOL = fast('ADS.PLC1.Hmi.Devices'), ROWS_SYMBOL = fast('ADS.PLC1.Hmi.Rows');
    // highlight colours of the parts (they glow a little in this colour)
    const HIGHLIGHT = { fault: ['#ef4949', 0.9], select: ['#2997ff', 0.55], hover: ['#ffffff', 0.12] };
    const MODEL_URL = 'Imports/Models/cup-line.glb';

    // ModuleId of the PLC (0 = machine) and where the module stands in the model (x in metres)
    const MODULES = {
        Machine: { number: 0, x: 0.3 },
        CupInfeed: { number: 1, x: 1.55 },
        Indexer: { number: 2, x: 0.1 },
        FillMain: { number: 3, x: 0.95 },
        FillAdd: { number: 4, x: 0.55 },
        Weigh: { number: 5, x: 0.15 },
        FoilSeal: { number: 6, x: -0.25 },
        LidPlace: { number: 7, x: -0.75 },
        Discharge: { number: 8, x: -1.85 },
        Conveyor: { number: 9, x: -3.3 },
    };
    const KIND = { 1: 'Cylinder', 2: 'Axis', 3: 'Motor', 4: 'Output', 5: 'Sensor', 6: 'Analog' };
    // Stroke of the axes that move a part of the model (mm at 100 %)
    const AXIS_STROKE = { 'FillMain.Dosing': 50, 'FillAdd.Dosing': 50, 'Discharge.Transfer': 800 };
    const LAMP_COLOUR = { 'Machine.RedLamp': '#ff3b30', 'Machine.YellowLamp': '#ffb000', 'Machine.GreenLamp': '#30d158' };

    // Geometry of the line (same as LineConfig: plate pitch 200 mm, 16 positions)
    const PITCH = 0.2, XE = 1.75, TOP = 0.95, RAD = 0.5 / Math.PI, PLATES = 40, LAST = 16;
    // Cups side by side: the number comes from the PLC (Hmi.Line.CupsPerRow, 1 to 12), 150 mm apart.
    const CUPS_SYMBOL = '%s%ADS.PLC1.Hmi.Line::CupsPerRow%/s%';
    const MAX_CUPS_PER_ROW = 12, LANE_PITCH = 0.15;
    const cupsOf = v => clamp(Math.round(Number(v)) || 2, 1, MAX_CUPS_PER_ROW);
    // The model is drawn for 2 cups. For more cups the machine is so much deeper on each side (metres).
    const extraOf = cups => Math.max(0, (cups - 1) * LANE_PITCH / 2 - 0.075);
    // z of cup 1 .. n (cup 1 at the operator side, +z)
    const lanesOf = cups => Array.from({ length: cups }, (_, i) => ((cups - 1) / 2 - i) * LANE_PITCH);
    const CUP_CAPACITY = (LAST + 1 + 30) * MAX_CUPS_PER_ROW;   // plates, gripper and the conveyor
    const CONVEYOR = { x0: -4.6, y: 0.95, speed: 0.12 };
    const CHAIN = { pitch: 200, speed: 600, accel: 4000 };   // mm, mm/s, mm/s²: as PlateChain in IndexerModule
    const HOME = { pos: [2.9, 2.55, 5.3], target: [-1.0, 0.95, 0] };    // for 2 cups, see homeFor

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const smooth = t => t * t * (3 - 2 * t);
    const write = (expression, value) => TcHmi.Symbol.writeEx(expression, value, null, null);

    let viewer = null, starting = false;

    // The number of cups is read first: the model is put together for it.
    function start() {
        const host = TcHmi.Controls.get(HOST_ID);
        if (viewer || starting || !host) return;
        if (!window.CupLineThree) {
            TcHmi.Log.error('[CupLine3D] Lib/three-cupline.js is missing (dependency files in tchmiconfig.json).');
            return;
        }
        starting = true;
        TcHmi.Symbol.readEx2(CUPS_SYMBOL, data => {
            starting = false;
            const h = TcHmi.Controls.get(HOST_ID);
            if (viewer || !h || (h.getIsAttached && !h.getIsAttached())) return;
            const cups = data.error === TcHmi.Errors.NONE ? cupsOf(data.value) : 2;
            const element = h.getElement()[0];
            viewer = createViewer(element.querySelector('.cupline-stage') || element, cups);
        });
    }
    // CupsPerRow has changed: start again with the new number
    function restart() {
        if (viewer) { viewer.dispose(); viewer = null; }
        start();
    }
    TcHmi.EventProvider.register(HOST_ID + '.onAttached', start);
    // the 3D view can already be on the page when this file is loaded
    const host = TcHmi.Controls.get(HOST_ID);
    if (host && host.getIsAttached && host.getIsAttached()) start();

    TcHmi.EventProvider.register(HOST_ID + '.onDetached', function () {
        if (viewer) {
            viewer.dispose();
            viewer = null;
        }
    });

    function createViewer(stage, cups) {
        const { THREE, GLTFLoader, OrbitControls, RoomEnvironment } = window.CupLineThree;
        let dirty = true;                        // something changed: draw the next frame
        let disposed = false;
        const extra = extraOf(cups);
        const home = { pos: [HOME.pos[0], HOME.pos[1] + 0.6 * extra, HOME.pos[2] + 1.6 * extra], target: HOME.target };

        // ------------------------------------------------------------------ renderer, scene, camera, light
        // Kept light on purpose: one render pass, no post processing, at most PERFORMANCE.maxFps frames a second.
        const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, PERFORMANCE.maxPixelRatio));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.shadowMap.autoUpdate = false;           // the shadows are drawn again only a few times a second
        renderer.toneMapping = THREE.AgXToneMapping;
        renderer.toneMappingExposure = 0.85;
        renderer.domElement.className = 'cupline-canvas';
        stage.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const background = new THREE.Color('#272729');
        scene.background = background;
        scene.fog = new THREE.Fog(background, 11, 26);
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
        scene.environmentIntensity = 0.7;

        const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 80);
        camera.position.fromArray(home.pos);
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.target.fromArray(home.target);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.minDistance = 0.6;
        controls.maxDistance = 14;
        controls.maxPolarAngle = 1.52;
        controls.screenSpacePanning = true;

        const sun = new THREE.DirectionalLight('#fff4e6', 2.1);
        sun.position.set(2.2, 7.5, 5.0);
        sun.target.position.set(-1.2, 0.8, 0);
        sun.castShadow = true;
        sun.shadow.mapSize.set(PERFORMANCE.shadowMapSize, PERFORMANCE.shadowMapSize);
        Object.assign(sun.shadow.camera, { left: -4.6, right: 4.6, top: 3.2 + extra, bottom: -3.2 - extra, near: 1, far: 16 });
        sun.shadow.bias = -0.0004;
        sun.shadow.normalBias = 0.02;
        scene.add(sun, sun.target);
        scene.add(new THREE.HemisphereLight('#dfe8ff', '#2a2622', 0.45));
        scene.add(makeFloor(THREE, extra));

        const guardParts = [];

        function resize() {
            const w = Math.max(stage.clientWidth, 1), h = Math.max(stage.clientHeight, 1);
            renderer.setSize(w, h);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            dirty = true;
        }
        const resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(stage);
        resize();

        // ------------------------------------------------------------------ data from the PLC
        const plc = { devices: [], rows: [] };   // last values of Hmi.Devices and Hmi.Rows
        const lanes = lanesOf(cups);             // where the cups of one row stand (z in metres, cup 1 first)
        const ui = { selected: -1, callout: 'Collapsed', panel: 'Collapsed', showGuard: true, shown: {} };
        const destroyers = [];
        const watch = (expression, callback) => {
            const symbol = new TcHmi.Symbol(expression);
            const destroyWatch = symbol.watch(data => {
                if (data.error === TcHmi.Errors.NONE) { callback(data.value); dirty = true; }
            });
            destroyers.push(() => { destroyWatch(); symbol.destroy(); });
        };
        // Which command buttons the device panel shows. Only one group is visible, and only while the panel is open.
        function updateCommandGroups() {
            const p = plc.devices[ui.selected];
            const kind = p ? KIND[p.Kind] : '';
            const open = ui.panel === 'Visible';
            const want = {
                ShowCylinderCommands: open && kind === 'Cylinder',
                ShowSwitchCommands: open && (kind === 'Output' || kind === 'Motor'),
                ShowAxisCommands: open && kind === 'Axis',
                ShowNoCommands: open && (kind === 'Sensor' || kind === 'Analog'),
                ShowCardValue: kind === 'Axis' || kind === 'Analog',
            };
            for (const name in want) {
                const value = want[name] ? 'Visible' : 'Collapsed';
                if (ui.shown[name] !== value) {
                    ui.shown[name] = value;
                    write('%i%' + name + '%/i%', value);
                }
            }
        }

        // ------------------------------------------------------------------ devices of the model
        const devices = new Map();               // model key (e.g. 'FoilSeal.SealHead') -> device
        const pickables = [];                    // meshes a click can hit (devices and the walls in front of them)
        const templates = {};
        let plateMeshes = [];
        const cupParts = {};

        // a part of the model belongs to the PLC device with the same module, name and cup (0 = the whole row)
        const isDevice = (p, d) => p.Name === d.name && p.ModuleNumber === d.moduleNumber && (p.Cup || 0) === d.cup;
        function mapDevice(d) {
            const p = plc.devices[d.index];
            if (p && isDevice(p, d)) return;
            d.index = plc.devices.findIndex(x => isDevice(x, d));
        }
        const plcOf = d => (d && d.index >= 0 ? plc.devices[d.index] : null);
        const selectedDevice = () => [...devices.values()].find(d => d.index === ui.selected && d.index >= 0);

        // ------------------------------------------------------------------ the model for this number of cups
        // The model is made for one cup in the middle (see design/hmi-draft/blender/build_line.py):
        //   - the machine is drawn for 2 cups; every point moves by its _SHIFT (-1 .. 1) times "extra"
        //   - parts with the extra "lane" exist once per cup: they are copied to every cup, a device of one
        //     cup ("cup" = 1) becomes the device of cup 2 .. n
        //   - the plate is made again, with one hole per cup
        function buildForCups(root) {
            if (extra) root.traverse(o => {
                const shift = o.isMesh && o.geometry.getAttribute('_shift');
                if (!shift) return;
                const pos = o.geometry.getAttribute('position');
                for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) - shift.getX(i) * extra);   // glTF z = -Blender y
                pos.needsUpdate = true;
                o.geometry.computeBoundingBox();
                o.geometry.computeBoundingSphere();
            });
            const laneRoots = [];
            root.traverse(o => { if (o.userData.lane && !(o.parent && o.parent.userData.lane)) laneRoots.push(o); });
            for (const r of laneRoots) {
                const z0 = r.position.z;
                lanes.forEach((z, i) => {
                    if (i === 0) return;
                    const c = r.clone(true);
                    c.position.z = z0 + z;
                    c.traverse(o => {
                        if (!o.userData.cup) return;
                        o.userData.cup = i + 1;
                        o.userData.device = String(o.userData.device).replace(/\.\d+$/, '.' + (i + 1));
                    });
                    r.parent.add(c);
                });
                r.position.z = z0 + lanes[0];
            }
            root.traverse(o => {
                if (o.userData.template !== 'Plate') return;
                const body = o.children.find(m => m.isMesh && m.material && m.material.name === 'Aluminium');
                if (!body) return;
                const u = o.userData, L = u.plateLength || 0.196, half = 0.075 + (u.plateMargin || 0.125) + extra;
                const shape = new THREE.Shape([new THREE.Vector2(-L / 2, -half), new THREE.Vector2(L / 2, -half),
                    new THREE.Vector2(L / 2, half), new THREE.Vector2(-L / 2, half)]);
                for (const z of lanes) shape.holes.push(new THREE.Path().absarc(0, z, u.holeRadius || 0.0365, 0, 2 * Math.PI, true));
                const g = new THREE.ExtrudeGeometry(shape, { depth: u.plateThickness || 0.018, bevelEnabled: false, curveSegments: 32 });
                g.rotateX(Math.PI / 2);                     // shape (x, z) -> plate top at y = 0, bottom below
                body.geometry.dispose();
                body.geometry = g;
            });
        }

        new GLTFLoader().load(MODEL_URL, gltf => {
            if (disposed) return;
            const root = gltf.scene;
            buildForCups(root);
            scene.add(root);
            const materials = new Map();
            root.traverse(o => {
                const u = o.userData;
                if (u.template) templates[u.template] = o;
                if (u.device && !devices.has(u.device)) {
                    devices.set(u.device, {
                        key: u.device, name: u.name, kind: u.kind, node: o, cup: u.cup || 0,
                        moduleNumber: MODULES[u.module] ? MODULES[u.module].number : -1,
                        index: -1, t: 0, axis: null, moving: null, stroke: null, meshes: [], glow: [], materials: [], look: '',
                    });
                }
                if (u.moving) o.userData.strokeVector = new THREE.Vector3(...String(u.stroke).split(',').map(Number));
                if (!o.isMesh) return;
                o.material = tuneMaterial(THREE, o.material, materials);
                o.castShadow = !o.material.transparent;
                o.receiveShadow = true;
                let isGuard = false, isTemplate = false;
                for (let p = o.parent; p; p = p.parent) {
                    if (p.userData.part === 'guard') isGuard = true;
                    if (p.userData.template) isTemplate = true;
                }
                if (isGuard) { guardParts.push(o); o.castShadow = false; o.raycast = () => {}; }
                if (!isGuard && !isTemplate) pickables.push(o);
            });
            for (const d of devices.values()) {
                d.node.children.forEach(c => {
                    if (c.userData.moving) { d.moving = c; d.stroke = c.userData.strokeVector; }
                });
                d.node.traverse(o => {
                    if (!o.isMesh) return;
                    let p = o.parent;
                    while (p && !p.userData.device) p = p.parent;
                    if (p === d.node) d.meshes.push(o);
                });
                ownMaterials(d);
                // lamps and the heater glow on their own; they are not tinted by the highlight
                const glowMaterial = LAMP_COLOUR[d.key] ? /Lamp/ : d.key === 'FoilSeal.Heater' ? /Copper/ : null;
                if (glowMaterial) {
                    d.glow = d.materials.filter(m => glowMaterial.test(m.name));
                    d.materials = d.materials.filter(m => !d.glow.includes(m));
                }
                mapDevice(d);
            }
            // plates and cups are drawn as instances of the templates
            for (const t of Object.values(templates)) t.visible = false;
            plateMeshes = instances('Plate', PLATES, 'Indexer.PlateChain');
            const chain = devices.get('Indexer.PlateChain');
            if (chain) plateMeshes.forEach(m => { m.material = m.material.clone(); chain.materials.push(m.material); });
            for (const n of ['Cup', 'Main', 'Add', 'Foil', 'Lid']) cupParts[n] = instances(n, CUP_CAPACITY);
            guardParts.forEach(o => (o.visible = ui.showGuard));
            stage.classList.add('loaded');
            dirty = true;
        }, undefined, error => TcHmi.Log.error('[CupLine3D] The model could not be loaded: ' + error));

        // Every device gets its own copy of its materials, so it can be highlighted alone (glow in a colour).
        function ownMaterials(d) {
            const copies = new Map();
            for (const m of d.meshes) {
                if (!copies.has(m.material)) copies.set(m.material, m.material.clone());
                m.material = copies.get(m.material);
            }
            d.materials = [...copies.values()].filter(m => m.emissive);
            d.materials.forEach(remember);
        }
        // the own glow of a material, to go back to it after a highlight (also for materials added later, e.g. the plates)
        function remember(m) {
            if (m.userData.emissive && m.userData.emissive.isColor) return;
            m.userData.emissive = m.emissive.clone();
            m.userData.emissiveIntensity = m.emissiveIntensity;
        }
        function highlight(d, look, now) {
            if (look === d.look && look !== 'fault') return false;    // only the fault blinks, the rest is set once
            d.look = look;
            const [colour, strength] = HIGHLIGHT[look] || [];
            const pulse = look === 'fault' ? 0.55 + 0.45 * Math.sin(now / 1000 * Math.PI * 1.4) : 1;
            for (const m of d.materials) {
                remember(m);
                if (colour) { m.emissive.set(colour); m.emissiveIntensity = strength * pulse; }
                else { m.emissive.copy(m.userData.emissive); m.emissiveIntensity = m.userData.emissiveIntensity; }
            }
            return true;
        }

        function instances(template, count, deviceKey) {
            const out = [];
            templates[template].traverse(o => {
                if (!o.isMesh) return;
                const m = new THREE.InstancedMesh(o.geometry, o.material, count);
                m.castShadow = template === 'Plate' || template === 'Cup';   // the small parts of a cup need no shadow
                m.receiveShadow = true;
                m.frustumCulled = false;
                m.count = 0;
                if (deviceKey) { m.userData.deviceRef = deviceKey; pickables.push(m); } else m.raycast = () => {};
                scene.add(m);
                out.push(m);
            });
            return out;
        }

        // ------------------------------------------------------------------ cups in the gripper and on the conveyor
        // The PLC knows the cups in the plates (Hmi.Rows). The cups after the plates are only drawn here:
        // the gripper takes the cups of the last position; when it lets go, they go on the conveyor.
        let gripper = [], conveyor = [];
        let gripperWasHolding = false;
        function gripperUpdate() {
            const holding = plc.devices.some(p => p.ModuleNumber === 8 && p.Name === 'Cup in the gripper' && p.On);
            if (holding && !gripperWasHolding) {
                const row = plc.rows[LAST - 1] || [];
                gripper = lanes.map((z, i) => Object.assign({ z }, row[i] || { Present: true, Filled: true, AddFilled: true }));
            }
            if (!holding && gripperWasHolding && gripper.length) {
                const transfer = devices.get('Discharge.Transfer');
                const x = px(LAST) + (transfer && transfer.stroke ? transfer.stroke.x * transfer.t : -0.8);
                gripper.forEach(c => conveyor.push(Object.assign({}, c, { x })));
                gripper = [];
            }
            gripperWasHolding = holding;
        }

        // ------------------------------------------------------------------ picking and hovering
        const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
        let hovered = null, pointerDown = null, hoverEvent = null, lastHover = 0;
        const label = document.createElement('div');
        label.className = 'cupline-label';
        stage.appendChild(label);

        function pick(e) {
            const r = renderer.domElement.getBoundingClientRect();
            ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
            ray.setFromCamera(ndc, camera);
            const hit = ray.intersectObjects(pickables, false)[0];
            if (!hit) return null;
            if (hit.object.userData.deviceRef) return devices.get(hit.object.userData.deviceRef);
            let o = hit.object;
            while (o && !o.userData.device) o = o.parent;
            return o ? devices.get(o.userData.device) : null;
        }
        const onPointerDown = e => { pointerDown = { x: e.clientX, y: e.clientY }; };
        const onPointerUp = e => {
            if (!pointerDown || Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y) > 5) return;
            const d = pick(e);
            if (d && d.index >= 0) {
                write('%i%SelectedDevice%/i%', d.index);
                if (ui.panel !== 'Visible') write('%i%CalloutVisibility%/i%', 'Visible');   // an open panel just shows the new device
            } else if (!d) {
                write('%i%CalloutVisibility%/i%', 'Collapsed');
            }
        };
        const onDoubleClick = e => { const d = pick(e); if (d) focusDevice(d); };
        const onPointerMove = e => { hoverEvent = e; dirty = true; };
        const onPointerLeave = () => { hoverEvent = null; setHover(null); };
        renderer.domElement.addEventListener('pointerdown', onPointerDown);
        renderer.domElement.addEventListener('pointerup', onPointerUp);
        renderer.domElement.addEventListener('dblclick', onDoubleClick);
        renderer.domElement.addEventListener('pointermove', onPointerMove);
        renderer.domElement.addEventListener('pointerleave', onPointerLeave);

        function setHover(d, e) {
            hovered = d;
            stage.classList.toggle('hover', !!d);
            const p = plcOf(d);
            if (!d || !e) { label.style.display = 'none'; return; }
            label.style.display = 'block';
            // only the name: the status is shown when the part is clicked (status card)
            label.textContent = p ? (p.Cup ? `${p.Name} · cup ${p.Cup}` : p.Name) : d.name;
            const r = stage.getBoundingClientRect();
            label.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 14}px)`;
        }

        // ------------------------------------------------------------------ status card next to the selected part
        // The card is a normal Container of Overview.content, on the same place as the 3D view; only its Left and Top are set here.
        const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        lines.setAttribute('class', 'cupline-lines');
        stage.appendChild(lines);
        const cardBox = new THREE.Box3(), cardPoint = new THREE.Vector3(), cardCentre = new THREE.Vector3();
        let cardAt = null, cardFor = null;
        function placeCard() {
            const d = ui.callout === 'Visible' && ui.panel !== 'Visible' ? selectedDevice() : null;
            const card = d ? TcHmi.Controls.get(CARD_ID) : null;
            if (!card) {
                if (lines.firstChild) lines.innerHTML = '';
                cardAt = null;
                return;
            }
            // where the part is on the screen (its centre is measured once per selection)
            if (cardFor !== d) { cardBox.setFromObject(d.node).getCenter(cardCentre); cardFor = d; }
            cardPoint.copy(cardCentre).project(camera);
            const r = stage.getBoundingClientRect();
            const sx = (cardPoint.x + 1) / 2 * r.width, sy = (1 - cardPoint.y) / 2 * r.height;
            const onScreen = cardPoint.z < 1 && sx >= 0 && sx <= r.width && sy >= 0 && sy <= r.height;
            // up and to the right of the part, like the draft; to the left if there is no room
            const w = card.getWidth() || 300, h = card.getHeight() || 176;
            // an open module page (ModulePageRegion) covers the left side: the card stays right of it
            const page = TcHmi.Controls.get(PAGE_ID);
            const left = page && page.getVisibility() === 'Visible' ? page.getLeft() + page.getWidth() + 16 : KEEP_FREE.side;
            let x = sx + 60, y = sy - h - 50;
            if (x + w > r.width - KEEP_FREE.side) x = sx - w - 60;
            if (y < KEEP_FREE.top) y = sy + 50;
            x = clamp(x, left, r.width - w - KEEP_FREE.side);
            y = clamp(y, KEEP_FREE.top, r.height - h - KEEP_FREE.bottom);
            if (!cardAt || Math.abs(cardAt.x - x) > 0.5 || Math.abs(cardAt.y - y) > 0.5) {
                card.setLeft(Math.round(x));
                card.setTop(Math.round(y));
                cardAt = { x, y };
            }
            // the line from the part to the nearest edge of the card
            const ex = sx < x ? x : sx > x + w ? x + w : clamp(sx, x + 18, x + w - 18);
            const ey = sy < y ? y + 18 : sy > y + h ? y + h - 18 : (sy < y + h / 2 ? y : y + h);
            lines.innerHTML = onScreen
                ? `<line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="rgba(255,255,255,.55)" stroke-width="1.2"/>` +
                  `<circle cx="${sx}" cy="${sy}" r="7" fill="rgba(41,151,255,.45)"/><circle cx="${sx}" cy="${sy}" r="3.5" fill="#fff"/>`
                : '';
        }

        // ------------------------------------------------------------------ camera moves
        let fly = null;
        function flyTo(target, position, distance) {
            let p1 = position;
            if (!p1) {
                const dir = camera.position.clone().sub(controls.target).normalize();
                dir.y = Math.max(dir.y, 0.35);
                p1 = target.clone().addScaledVector(dir.normalize(), distance || 1.6);
            }
            fly = { k: 0, t0: controls.target.clone(), p0: camera.position.clone(), t1: target.clone(), p1 };
        }
        function focusDevice(d) {
            const box = new THREE.Box3().setFromObject(d.node);
            const size = box.getSize(new THREE.Vector3()).length();
            flyTo(box.getCenter(new THREE.Vector3()), null, clamp(size * 3.2, 1.4, 3.6));
        }

        // ------------------------------------------------------------------ drawing
        const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), V2 = new THREE.Vector3();
        const ONE = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1);
        const px = k => XE - k * PITCH;

        // position on the plate chain loop (s in metres from position 1) -> x, y, angle
        function loopAt(s) {
            let d = (((s + PITCH) % 8) + 8) % 8, a;
            if (d < 3.5) return [XE - d, TOP, 0];
            d -= 3.5;
            if (d < 0.5) { a = d / RAD; return [-XE - RAD * Math.sin(a), TOP - RAD + RAD * Math.cos(a), a]; }
            d -= 0.5;
            if (d < 3.5) return [-XE + d, TOP - 2 * RAD, Math.PI];
            d -= 3.5;
            a = Math.PI + d / RAD;
            return [XE - RAD * Math.sin(a), TOP - RAD + RAD * Math.cos(a), a];
        }

        // New values come every PERFORMANCE.plcInterval ms. Between them the axes go on with their speed.
        function axisValue(d, now) {
            if (!d.axis) return 0;
            let v = d.axis.value + d.axis.speed * (now - d.axis.time) / 1000;
            if (d.key === 'Indexer.PlateChain' && d.axis.speed > 0) {
                v = Math.min(v, Math.floor(d.axis.value / 200 + 1e-6) * 200 + 200);   // not past the next position
            }
            return v;
        }

        function drawDevices(dt, now) {
            const sel = ui.callout === 'Visible' || ui.panel === 'Visible' ? selectedDevice() : null;
            let moving = false;
            for (const d of devices.values()) {
                const p = plcOf(d);
                if (!p) continue;
                if (highlight(d, p.Fault ? 'fault' : d === sel ? 'select' : d === hovered ? 'hover' : '', now)) moving = true;
                const before = d.t;
                if (d.kind === 'Cylinder') {
                    const target = p.On ? 1 : 0;
                    d.t += clamp(target - d.t, -dt / 0.25, dt / 0.25);
                    if (!p.Moving) d.t = p.Signals[0] ? 1 : p.Signals[1] ? 0 : d.t;   // the end switches win
                } else if (d.kind === 'Axis' && AXIS_STROKE[d.key]) {
                    const goal = clamp(axisValue(d, now) / AXIS_STROKE[d.key], 0, 1);
                    d.t += (goal - d.t) * Math.min(1, dt * 12);
                }
                if (d.t !== before) moving = true;
                if (d.moving && d.stroke) d.moving.position.copy(d.stroke).multiplyScalar(d.t);
                if (LAMP_COLOUR[d.key]) {
                    for (const m of d.glow) { m.emissive.set(p.On ? LAMP_COLOUR[d.key] : '#000'); m.emissiveIntensity = p.On ? 7 : 0; }
                }
                if (d.key === 'FoilSeal.Heater') {
                    const temp = plcOf(devices.get('FoilSeal.HeadTemperature'));
                    const glow = temp ? clamp((temp.Value - 80) / 100, 0, 1) * 1.6 : 0;
                    for (const m of d.glow) { m.emissive.set('#ff4d00'); m.emissiveIntensity = glow; }
                }
            }
            return moving;
        }

        // ------------------------------------------------------------------ the plate chain
        // The position comes only every PERFORMANCE.plcInterval ms. So the chain is not drawn at the last
        // value: it drives there itself, with the speed and acceleration of the real axis. It is a little
        // late, but it moves smoothly.
        const chainView = { pos: null, v: 0, rowsAt: 0 };   // drawn position (mm), speed (mm/s), see rowsPosition
        function followChain(chain, dt, now) {
            if (!chain || !chain.axis) return false;
            const goal = axisValue(chain, now);
            if (chainView.pos === null || Math.abs(goal - chainView.pos) > 3 * CHAIN.pitch) {   // start, or moved far by hand
                chainView.pos = goal; chainView.v = 0;
                return true;
            }
            const before = goal - chainView.pos;
            if (Math.abs(before) < 0.05 && Math.abs(chainView.v) < 5) { chainView.pos = goal; chainView.v = 0; return false; }
            const want = Math.sign(before) * Math.min(CHAIN.speed, Math.sqrt(2 * CHAIN.accel * Math.abs(before)));
            chainView.v += clamp(want - chainView.v, -CHAIN.accel * dt, CHAIN.accel * dt);
            chainView.pos += chainView.v * dt;
            if (Math.sign(goal - chainView.pos) !== Math.sign(before)) { chainView.pos = goal; chainView.v = 0; }   // never past the goal
            return true;
        }
        // Hmi.Rows belongs to a chain position: the PLC shifts the rows in the cycle in which a move reaches its
        // target. While the chain moves, they still belong to the position it started from.
        // The cups are drawn relative to this position, so they ride on their plates while the chain moves.
        function rowsPosition(axis) {
            const P = CHAIN.pitch;
            return axis.moving ? Math.floor(axis.value / P + 1e-6) * P : Math.round(axis.value / P) * P;
        }

        function drawPlatesAndCups(dt, now) {
            if (!plateMeshes.length) return false;
            const chain = devices.get('Indexer.PlateChain');
            const chainMoving = followChain(chain, dt, now);
            const pos = chainView.pos || 0;
            const e = (((pos % CHAIN.pitch) + CHAIN.pitch) % CHAIN.pitch) / CHAIN.pitch;   // part of a pitch the plates have moved
            const rowsMoved = (pos - chainView.rowsAt) / CHAIN.pitch;                      // plates moved since the rows were shifted
            const counts = { Cup: 0, Main: 0, Add: 0, Foil: 0, Lid: 0 };
            const put = (name, m) => {
                if (counts[name] >= CUP_CAPACITY) return;
                for (const im of cupParts[name]) im.setMatrixAt(counts[name], m);
                counts[name]++;
            };
            const putCup = (c, m) => {
                if (!c.Present) return;
                put('Cup', m);
                if (c.Filled) put('Main', m);
                if (c.AddFilled) put('Add', m);
                if (c.Foil) put('Foil', m);
                if (c.Lid) put('Lid', m);
            };
            for (let i = 0; i < PLATES; i++) {               // plate i stands at position i + 1
                const [x, y, a] = loopAt((i + e) * PITCH);
                Q.setFromAxisAngle(Z, a);
                M4.compose(V.set(x, y, 0), Q, ONE);
                for (const im of plateMeshes) im.setMatrixAt(i, M4);
            }
            for (let r = 0; r < LAST; r++) {                 // the cups of position r + 1, on their plate
                const row = plc.rows[r];
                if (!row) continue;
                const [x, y, a] = loopAt((r + rowsMoved) * PITCH);
                if (a !== 0) continue;                       // only on the top of the chain
                lanes.forEach((z, lane) => { if (row[lane]) { M4.compose(V.set(x, y, z), Q.identity(), ONE); putCup(row[lane], M4); } });
            }
            if (gripper.length) {                           // cups in the gripper follow the gripper
                const tr = devices.get('Discharge.Transfer'), gl = devices.get('Discharge.GripperLift');
                if (tr && gl && tr.stroke && gl.stroke) {
                    V2.copy(tr.stroke).multiplyScalar(tr.t).addScaledVector(gl.stroke, gl.t - 1);
                    for (const c of gripper) { M4.compose(V.set(px(LAST), TOP, c.z).add(V2), Q.identity(), ONE); putCup(c, M4); }
                }
            }
            const belt = plcOf(devices.get('Conveyor.Belt'));
            if (belt && belt.On) conveyor.forEach(c => (c.x -= CONVEYOR.speed * dt));
            conveyor = conveyor.filter(c => c.x > CONVEYOR.x0 + 0.1);
            for (const c of conveyor) { M4.compose(V.set(c.x, CONVEYOR.y, c.z), Q.identity(), ONE); putCup(c, M4); }
            for (const im of plateMeshes) { im.count = PLATES; im.instanceMatrix.needsUpdate = true; }
            for (const n in cupParts) for (const im of cupParts[n]) { im.count = counts[n]; im.instanceMatrix.needsUpdate = true; }
            return chainMoving || !!(belt && belt.On && conveyor.length) || gripper.length > 0;
        }

        // registered last: watches of internal symbols answer at once
        function startWatching() {
            watch(DEVICES_SYMBOL, value => {
                const now = performance.now();
                plc.devices = value || [];
                for (const d of devices.values()) {
                    mapDevice(d);
                    if (d.index >= 0 && d.kind === 'Axis') {
                        const p = plc.devices[d.index];
                        d.axis = { value: p.Value, speed: p.Moving ? p.Speed : 0, moving: !!p.Moving, time: now };
                        if (d.key === 'Indexer.PlateChain') chainView.rowsAt = rowsPosition(d.axis);
                    }
                }
                gripperUpdate();
                updateCommandGroups();
            });
            watch(CUPS_SYMBOL, value => { if (cupsOf(value) !== cups && !disposed) setTimeout(restart, 0); });
            watch(ROWS_SYMBOL, value => { plc.rows = value || []; });
            watch('%i%SelectedDevice%/i%', value => { ui.selected = value; updateCommandGroups(); });
            watch('%i%CalloutVisibility%/i%', value => { ui.callout = value; });
            watch('%i%DevicePanelVisibility%/i%', value => { ui.panel = value; updateCommandGroups(); });
            watch('%i%ShowGuard%/i%', value => { ui.showGuard = value !== false; guardParts.forEach(o => (o.visible = ui.showGuard)); });
            watch('%i%CameraView%/i%', value => {
                if (!value) return;
                if (value === 'Home') flyTo(new THREE.Vector3().fromArray(home.target), new THREE.Vector3().fromArray(home.pos));
                else if (value === 'Selected') { const d = selectedDevice(); if (d) focusDevice(d); }
                else if (MODULES[value]) flyTo(new THREE.Vector3(MODULES[value].x, 1.0, 0), null, 2.6);
                write('%i%CameraView%/i%', '');
            });
        }

        // ------------------------------------------------------------------ main loop
        // Draws at most PERFORMANCE.maxFps frames a second, and only when something changed.
        let frameId = 0, lastFrame = performance.now(), lastShadow = 0, shadowDirty = true;
        function frame() {
            frameId = requestAnimationFrame(frame);
            const now = performance.now();
            if (now - lastFrame < 1000 / PERFORMANCE.maxFps - 2) return;
            const dt = Math.min((now - lastFrame) / 1000, 0.1);
            lastFrame = now;
            let changed = drawDevices(dt, now);
            if (drawPlatesAndCups(dt, now)) changed = true;
            if (changed) shadowDirty = true;
            if (fly) {
                fly.k = Math.min(1, fly.k + dt / 0.9);
                const k = smooth(fly.k);
                controls.target.lerpVectors(fly.t0, fly.t1, k);
                camera.position.lerpVectors(fly.p0, fly.p1, k);
                if (fly.k >= 1) fly = null;
                changed = true;
            }
            if (controls.update()) changed = true;
            if (hoverEvent && now - lastHover > 100) { lastHover = now; setHover(pick(hoverEvent), hoverEvent); hoverEvent = null; }
            if (!changed && !dirty) return;                       // nothing new: keep the last picture
            if (shadowDirty && now - lastShadow > 1000 / PERFORMANCE.shadowFps) {
                renderer.shadowMap.needsUpdate = true;
                lastShadow = now;
                shadowDirty = false;
            }
            dirty = shadowDirty;                                  // come back for shadows that were postponed
            renderer.render(scene, camera);
            placeCard();
        }
        startWatching();
        frame();

        return {
            dispose() {
                disposed = true;
                cancelAnimationFrame(frameId);
                destroyers.forEach(f => f());
                resizeObserver.disconnect();
                controls.dispose();
                renderer.domElement.removeEventListener('pointerdown', onPointerDown);
                renderer.domElement.removeEventListener('pointerup', onPointerUp);
                renderer.domElement.removeEventListener('dblclick', onDoubleClick);
                renderer.domElement.removeEventListener('pointermove', onPointerMove);
                renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
                pmrem.dispose();
                renderer.dispose();
                stage.innerHTML = '';
            },
        };
    }

    // epoxy floor with a soft light pool and the yellow walkway marking
    function makeFloor(THREE, extra) {
        const S = 2048, W = 18, c = document.createElement('canvas');
        c.width = c.height = S;
        const g = c.getContext('2d');
        const toPx = (x, z) => [(x + 1.3 + W / 2) / W * S, (z + W / 2) / W * S];
        const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
        rg.addColorStop(0, '#5b5f65'); rg.addColorStop(0.45, '#44484d'); rg.addColorStop(1, '#272729');
        g.fillStyle = rg;
        g.fillRect(0, 0, S, S);
        g.fillStyle = '#d9ac10';
        const line = (x0, z0, x1, z1) => { const [a, b] = toPx(x0, z0), [c2, d2] = toPx(x1, z1); g.fillRect(a, b, c2 - a, d2 - b); };
        const z0 = -1.08 - extra, z1 = 1.25 + extra;      // the machine is deeper for more cups
        line(-5.0, z0, 2.6, z0 + 0.08); line(-5.0, z1 - 0.08, 2.6, z1); line(-5.0, z0, -4.92, z1); line(2.52, z0, 2.6, z1);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, W),
            new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0, envMapIntensity: 0.6 }));
        floor.rotation.x = -Math.PI / 2;
        floor.position.set(-1.3, 0, 0);
        floor.receiveShadow = true;
        return floor;
    }

    // the glTF materials of Blender, made simple for the browser: only standard materials (no clear coat,
    // sheen or glass refraction), because they cost much less to draw
    function tuneMaterial(THREE, m, cache) {
        if (cache.has(m)) return cache.get(m);
        const name = m.name || '';
        let n;
        if (name === 'Polycarbonate') {
            n = new THREE.MeshStandardMaterial({ name, color: '#eef5f8', metalness: 0, roughness: 0.05, transparent: true, opacity: 0.12,
                depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.4 });
        } else if (name === 'HoseClear') {
            n = new THREE.MeshStandardMaterial({ name, color: '#dfeeea', roughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false });
        } else if (name === 'CupPP') {
            n = new THREE.MeshStandardMaterial({ name, color: '#f4f2ec', roughness: 0.35 });
        } else {
            n = toStandard(THREE, m);
            if (/^Lamp(Red|Yellow|Green)$/.test(name)) { n.roughness = 0.22; n.color.multiplyScalar(0.55); }
            if (name === 'SensorLens') n.emissiveIntensity = 2.5;
        }
        if (n.metalness > 0.5) n.envMapIntensity = 1.15;
        cache.set(m, n);
        return n;
    }
    function toStandard(THREE, m) {
        if (!m.isMeshPhysicalMaterial) return m;
        const n = new THREE.MeshStandardMaterial();
        for (const k of ['name', 'color', 'map', 'normalMap', 'normalScale', 'roughness', 'roughnessMap', 'metalness', 'metalnessMap',
            'emissive', 'emissiveMap', 'emissiveIntensity', 'aoMap', 'transparent', 'opacity', 'side', 'alphaTest', 'depthWrite', 'envMapIntensity']) {
            if (m[k] === undefined) continue;
            n[k] = m[k] && m[k].isColor ? m[k].clone() : m[k];
        }
        return n;
    }
})(TcHmi);
