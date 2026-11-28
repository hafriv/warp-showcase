import * as THREE from 'three';

const panelWidth = 8.76;
const panelHeight = 0.79;
const portHeight = -0.018;
const audioPorts = [-1.00, -0.52];
const midiPorts = [0.41, 0.96];
const usbPort = 2.00;

function capsule(path, x, y, width, height) {
    const radius = height / 2;
    const straight = width / 2 - radius;
    path.moveTo(x - straight, y - radius);
    path.lineTo(x + straight, y - radius);
    path.absarc(x + straight, y, radius, -Math.PI / 2, Math.PI / 2, false);
    path.lineTo(x - straight, y + radius);
    path.absarc(x - straight, y, radius, Math.PI / 2, 3 * Math.PI / 2, false);
    path.closePath();
    return path;
}

function circleHole(x, y, radius) {
    return new THREE.Path().absarc(x, y, radius, 0, 2 * Math.PI, true);
}

function extruded(parent, outline, depth, material, x = 0, y = 0, z = 0) {
    const geometry = new THREE.ExtrudeGeometry(outline, { depth, curveSegments: 12, bevelEnabled: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
}

function collar(parent, x, radius, innerRadius, thickness, material, segments = 24) {
    const outline = new THREE.Shape();
    for (let index = 0; index < segments; index += 1) {
        const a = index / segments * 2 * Math.PI + Math.PI / 6;
        const vertex = [Math.cos(a) * radius, Math.sin(a) * radius];
        if (index === 0) outline.moveTo(...vertex);
        else outline.lineTo(...vertex);
    }
    outline.closePath();
    outline.holes.push(circleHole(0, 0, innerRadius));
    extruded(parent, outline, thickness, material, x, portHeight, 0.045);
}

function addLabels(parent, isSilver, english) {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 184;
    const context = canvas.getContext('2d');
    const toX = (x) => (0.5 + x / panelWidth) * canvas.width;
    const toY = (y) => (0.5 - y / panelHeight) * canvas.height;
    const label = (text, x, y, size, weight = 600) => {
        context.font = weight + ' ' + Math.round(size * canvas.height / panelHeight) + 'px Arial, sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(text, toX(x), toY(y));
    };
    context.fillStyle = isSilver ? '#30363b' : '#bfc4c8';
    label('Hailfire audio', -2.78, 0.016, 0.215, 700);
    context.fillStyle = isSilver ? '#3b4146' : '#a9afb6';
    label(english ? 'LINE OUT' : 'ЛИНЕЙНЫЙ ВЫХОД', -0.76, 0.251, 0.086);
    label('MIDI', 0.685, 0.251, 0.086);
    label('USB-C', usbPort, 0.251, 0.086);
    label(english ? 'L / MONO' : 'Л / МОНО', audioPorts[0], -0.229, 0.070);
    label(english ? 'R' : 'П', audioPorts[1], -0.229, 0.070);
    label(english ? 'IN' : 'ВХОД', midiPorts[0], -0.229, 0.070);
    label(english ? 'OUT' : 'ВЫХОД', midiPorts[1], -0.229, 0.070);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const ink = new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.12, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(panelWidth, panelHeight), ink);
    mesh.position.z = 0.049;
    parent.add(mesh);
}

export function addRearPanel(instrument, skin, language, lite) {
    const isSilver = skin === 'silver';
    const english = language.toLowerCase().startsWith('en');
    const panel = new THREE.Group();
    panel.position.set(0, 0.205, -4.23);
    panel.rotation.y = Math.PI;
    instrument.add(panel);

    const metal = new THREE.MeshPhysicalMaterial({
        color: isSilver ? 0x87929a : 0x33363a,
        roughness: 0.54,
        metalness: 0.60,
        anisotropy: 0.27,
    });
    const rim = new THREE.MeshStandardMaterial({
        color: isSilver ? 0x525960 : 0x778087, roughness: 0.39, metalness: 0.72,
    });
    const cavity = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.92 });
    const insulator = new THREE.MeshStandardMaterial({ color: 0x282b2d, roughness: 0.81 });
    const pin = new THREE.MeshStandardMaterial({ color: 0x8e7760, roughness: 0.58, metalness: 0.62 });
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(panelWidth, panelHeight), cavity);
    panel.add(backing);

    const plate = capsule(new THREE.Shape(), 0, 0, panelWidth, panelHeight);
    for (const x of audioPorts) plate.holes.push(circleHole(x, portHeight, 0.092));
    for (const x of midiPorts) plate.holes.push(circleHole(x, portHeight, 0.151));
    plate.holes.push(capsule(new THREE.Path(), usbPort, portHeight, 0.232, 0.101));
    extruded(panel, plate, 0.042, metal, 0, 0, 0.003);

    for (const x of audioPorts) {
        collar(panel, x, 0.121, 0.085, 0.027, rim, 6);
        collar(panel, x, 0.088, 0.053, 0.007, insulator, lite ? 10 : 24);
    }

    const contacts = new THREE.InstancedMesh(new THREE.CircleGeometry(0.012, lite ? 5 : 10), pin, midiPorts.length * 5);
    const placement = new THREE.Matrix4();
    let contactIndex = 0;
    for (const x of midiPorts) {
        collar(panel, x, 0.176, 0.141, 0.014, rim, lite ? 10 : 24);
        const insert = new THREE.Shape().absarc(0, 0, 0.137, 0, 2 * Math.PI, false);
        for (let index = 0; index < 5; index += 1) {
            const angle = index * Math.PI / 4;
            const dx = 0.090 * Math.cos(angle);
            const dy = 0.080 * Math.sin(angle) - 0.025;
            insert.holes.push(circleHole(dx, dy, 0.019));
            contacts.setMatrixAt(contactIndex++, placement.makeTranslation(x + dx, portHeight + dy, 0.011));
        }
        insert.holes.push(capsule(new THREE.Path(), 0, -0.092, 0.045, 0.019));
        extruded(panel, insert, 0.012, insulator, x, portHeight, 0.015);
    }

    panel.add(contacts);
    const usbCollar = capsule(new THREE.Shape(), 0, 0, 0.26, 0.126);
    usbCollar.holes.push(capsule(new THREE.Path(), 0, 0, 0.215, 0.086));
    extruded(panel, usbCollar, 0.010, rim, usbPort, portHeight, 0.045);
    const tongue = capsule(new THREE.Shape(), 0, 0, 0.155, 0.028);
    extruded(panel, tongue, 0.027, insulator, usbPort, portHeight, 0.016);

    const screw = new THREE.CircleGeometry(0.054, lite ? 8 : 16);
    const slot = new THREE.PlaneGeometry(0.060, 0.013);
    for (const x of [-4.03, 4.03]) {
        const fastener = new THREE.Mesh(screw, rim);
        fastener.position.set(x, -0.01, 0.047);
        panel.add(fastener);
        const groove = new THREE.Mesh(slot, cavity);
        groove.position.set(x, -0.01, 0.048);
        groove.rotation.z = x > 0 ? -0.5 : 0.86;
        panel.add(groove);
    }
    addLabels(panel, isSilver, english);
}
