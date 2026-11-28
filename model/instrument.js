import * as THREE from 'three';
import { addRearPanel } from './rear-panel.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const width = 1360;
const height = 878;
const unit = 0.0068;
const xAt = (pixel) => (pixel - width / 2) * unit;
const zAt = (pixel) => (pixel - height / 2) * unit;
const standard = (color, roughness, metalness) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

const skins = {
    graphite: { shell: 0x282d33, plate: 0x171a1e, bezel: 0x0d1012, grip: 0x1d2227, capOffset: 0 },
    silver: { shell: 0xa0abb1, plate: 0x5f6a72, bezel: 0x20252b, grip: 0x727880, capOffset: 2 },
};

const plates = [
    [0, 0, 1360, 52],
    [12, 62, 938, 190], [12, 196, 938, 324], [12, 330, 938, 458],
    [12, 464, 472, 542], [478, 464, 938, 542],
    [944, 62, 1348, 299], [944, 305, 1348, 542],
    [12, 550, 1348, 806], [12, 814, 1348, 866],
];
const displays = [
    [559, 10, 860, 43], [1087, 10, 1249, 42],
    [132, 94, 412, 186], [132, 228, 412, 320], [132, 362, 412, 454],
    [132, 495, 399, 536], [598, 495, 738, 536], [744, 495, 824, 536],
    [954, 98, 1338, 225], [954, 341, 1338, 468], [22, 600, 928, 796],
];

// Both skins were captured from demo.warp. It uses WT, resample, and additive for A, B, and C.
function knobLayout(capOffset) {
    const knobs = [[1299, 22.3, 14]];
    for (const [top, centers] of [
        [62, [454, 522, 590, 667, 725, 783.5, 842, 900.5]],
        [196, [454, 667, 725, 783.5]],
        [330, [454, 522, 590, 667]],
    ]) {
        knobs.push([94, top + 50.5, 9], [94, top + 96.5, 9]);
        for (const x of centers) knobs.push([x, top + 46.5, 14]);
    }
    for (const x of [992, 1068.5, 1145.5, 1222.5, 1299.5]) knobs.push([x, 258.5, 14]);
    for (const x of [986, 1050, 1114, 1178, 1242, 1306]) knobs.push([x, 501.5, 14]);
    for (const x of [46, 98, 512, 564, 855]) knobs.push([x, 511.5, 9]);
    for (const x of [1035.5, 1140.5, 1244.5, 1303]) knobs.push([x, 699.5, 14]);
    for (const x of [71.5, 203.5, 335.5, 467.5]) knobs.push([x, 839.5, 10]);
    return knobs.map(([x, y, radius]) => [x, y, radius + capOffset]);
}

// These keys are physically raised. All other legends keep their exact location in the device art.
const keys = [
    [139, 13, 194, 40], [198, 13, 261, 40], [263, 13, 303, 40], [305, 13, 376, 40], [395, 13, 426, 40], [427, 13, 459, 40],
    [868, 13, 932, 40], [944, 13, 972, 40], [976, 13, 1004, 40], [1016, 13, 1044, 40], [1048, 13, 1076, 40], [1326, 13, 1354, 40],
    [945, 602, 1060, 621], [1062, 602, 1219, 621], [1221, 602, 1336, 621],
    [946, 630, 988, 648], [989, 630, 1035, 648], [1036, 630, 1084, 648], [1188, 629, 1261, 650], [1265, 629, 1338, 650],
    [132, 202, 204, 223], [208, 202, 281, 223], [285, 202, 357, 223], [560, 231, 620, 254],
    [860, 147, 930, 169], [638, 415, 676, 437], [679, 415, 717, 437], [721, 415, 759, 437],
    [761, 415, 798, 437], [801, 415, 839, 437], [842, 415, 881, 437], [885, 415, 930, 437],
];
for (const y of [62, 196, 330]) {
    keys.push([21, y + 7, 36, y + 22], [78, y + 6, 125, y + 23]);
    for (const start of [95, 124, 153]) keys.push([21, start + y - 62, 58, start + y - 36]);
}
for (const y of [62, 305]) keys.push([953, y + 7, 968, y + 22], [1215, y + 6, 1277, y + 23], [1284, y + 6, 1340, y + 23]);
for (const x of [22, 119, 216, 313, 418, 515, 612, 709, 814, 911, 1008, 1105, 1210]) keys.push([x, 561, x + 92, 590]);

function makeTexture(source) {
    const texture = source instanceof HTMLCanvasElement ? new THREE.CanvasTexture(source) : new THREE.Texture(source);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
}

function walnutMaterial(wood) {
    const maps = {};
    for (const [name, texture] of Object.entries(wood)) {
        const copy = texture.clone();
        copy.repeat.set(0.19, 0.48);
        copy.offset.set(0.55, 0.12);
        maps[name] = copy;
    }
    return new THREE.MeshPhysicalMaterial({
        ...maps, color: 0xb48670, roughness: 0.71, normalScale: new THREE.Vector2(0.29, 0.29),
        clearcoat: 0.18, clearcoatRoughness: 0.42,
    });
}

function artwork(image, knobs) {
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width, height });
    const painter = canvas.getContext('2d');
    painter.drawImage(image, 0, 0, width, height);

    painter.globalCompositeOperation = 'destination-out';
    painter.fillStyle = '#000';
    for (const [left, top, right, bottom] of [...displays, ...keys]) painter.fillRect(left, top, right - left, bottom - top);
    for (const [x, y, radius] of knobs) {
        painter.beginPath();
        painter.arc(x, y, radius + 0.75, 0, Math.PI * 2);
        painter.fill();
    }
    const printed = makeTexture(image);
    const panel = makeTexture(canvas);
    return {
        display: new THREE.MeshPhysicalMaterial({
            map: printed, color: 0x24282d, emissive: 0xffffff, emissiveMap: printed, emissiveIntensity: 1.07,
            roughness: 0.31, clearcoat: 0.78, clearcoatRoughness: 0.16, ior: 1.49,
        }),
        controls: new THREE.MeshPhysicalMaterial({
            map: printed, roughness: 0.36, metalness: 0.46, anisotropy: 0.27,
            emissive: 0xffffff, emissiveMap: printed, emissiveIntensity: 0.10,
        }),
        panel: new THREE.MeshStandardMaterial({
            map: panel, alphaTest: 0.45, roughness: 0.53, metalness: 0.34,
            emissive: 0xffffff, emissiveMap: panel, emissiveIntensity: 0.10,
        }),
    };
}

function printedFaces(parent, rectangles, y, material) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    for (const [left, top, right, bottom] of rectangles) {
        const start = positions.length / 3;
        for (const [x, z] of [[left, top], [right, top], [left, bottom], [right, bottom]]) {
            positions.push(xAt(x), y, zAt(z));
            normals.push(0, 1, 0);
            uvs.push(x / width, 1 - z / height);
        }
        indices.push(start, start + 2, start + 1, start + 2, start + 3, start + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
}

function box(parent, width, thickness, depth, radius, material, x, y, z, lite) {
    const geometry = lite
        ? new THREE.BoxGeometry(width, thickness, depth)
        : new RoundedBoxGeometry(width, thickness, depth, 2, radius);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
}

function profile(group, points, thickness, bevel, material, x, lite) {
    const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: thickness, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: lite ? 1 : 3,
    });
    geometry.rotateY(-Math.PI / 2).translate(thickness / 2, 0, 0);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.x = x;
    group.add(mesh);
    return mesh;
}

function cabinet(group, skin, wood, lite) {
    const shell = new THREE.MeshPhysicalMaterial({
        color: skin.shell, roughness: 0.39, metalness: 0.76, anisotropy: 0.53, anisotropyRotation: Math.PI / 2,
        clearcoat: 0.11, clearcoatRoughness: 0.31,
    });
    const base = standard(skin.bezel, 0.60, 0.23);
    const walnut = wood ? walnutMaterial(wood) : shell;
    profile(group, [[-4.17, -0.285], [4.16, -0.285], [4.22, -0.18], [4.22, 0.050], [1.83, 0.090], [-4.17, 0.697]],
        width * unit + 0.09, 0.053, shell, 0, lite).castShadow = true;
    box(group, width * unit + 0.05, 0.108, 8.32, 0.039, base, 0, -0.28, 0.015, lite);
    box(group, width * unit + 0.13, 0.155, 0.185, 0.063, shell, 0, 0.067, 4.127, lite);

    for (const sign of [-1, 1]) {
        const seam = sign * (width * unit / 2 + 0.093);
        // The surrounding metal rails project slightly farther than the veneer.
        profile(group, [[-4.09, -0.19], [4.075, -0.19], [4.075, 0.030], [1.80, 0.116], [-4.09, 0.715]], 0.072, 0.031, walnut, seam, lite);
        profile(group, [[-4.14, -0.285], [4.13, -0.285], [4.16, -0.235], [-4.14, -0.235]], 0.139, 0.027, shell, seam, lite);
        profile(group, [[-4.15, 0.735], [1.81, 0.125], [4.15, 0.045], [4.15, 0.125], [1.81, 0.198], [-4.15, 0.818]],
            0.144, 0.033, shell, seam, lite);
        box(group, 0.22, 0.30, 0.18, 0.044, shell, seam, -0.069, 4.073, lite);
    }

    const foot = new THREE.CylinderGeometry(0.173, 0.152, 0.092, lite ? 8 : 22);
    for (const x of [-3.79, 3.79]) for (const z of [-3.44, 3.44]) {
        const pad = new THREE.Mesh(foot, base);
        pad.position.set(x, -0.346, z);
        group.add(pad);
    }
}

function naturalKey(pitch, depth, leftSharp, rightSharp, notchDepth, lite) {
    const bevel = 0.006;
    const half = pitch / 2 - 0.014;
    const rear = -depth / 2;
    const front = depth / 2;
    const shoulder = rear + notchDepth;
    const points = [[leftSharp ?? -half, rear], [rightSharp ?? half, rear]];
    if (rightSharp !== undefined) points.push([rightSharp, shoulder], [half, shoulder]);
    points.push([half, front], [-half, front]);
    if (leftSharp !== undefined) points.push([-half, shoulder], [leftSharp, shoulder]);

    const outline = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geometry = new THREE.ExtrudeGeometry(outline, {
        depth: 0.081, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: lite ? 1 : 2,
    });
    geometry.rotateX(-Math.PI / 2);
    return geometry;
}

function sharpKey(width, length, lite) {
    const nose = length / 2;
    const bevel = 0.008;
    const outline = new THREE.Shape([
        new THREE.Vector2(-nose, 0),
        new THREE.Vector2(nose, 0),
        new THREE.Vector2(nose, 0.050),
        new THREE.Vector2(nose - 0.095, 0.102),
        new THREE.Vector2(-nose, 0.121),
    ]);
    const geometry = new THREE.ExtrudeGeometry(outline, {
        depth: width - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: lite ? 1 : 2,
    });
    geometry.rotateY(-Math.PI / 2).translate(width / 2 - bevel, 0, 0);
    return geometry;
}

function matteGrain() {
    const size = 64;
    const pixels = new Uint8Array(size * size);
    let seed = 7309;
    for (let index = 0; index < pixels.length; index += 1) {
        seed = Math.imul(seed, 1664525) + 1013904223 | 0;
        pixels[index] = 80 + (seed >>> 26);
    }
    const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

function piano(group, skin, lite) {
    const trim = standard(skin.shell, 0.55, 0.29);
    const socket = standard(0x171616, 0.88, 0);
    const bumpMap = lite ? null : matteGrain();
    const ivory = new THREE.MeshPhysicalMaterial({
        color: 0xe7e1d5, roughness: 0.68, specularIntensity: 0.29, bumpMap, bumpScale: 0.003,
    });
    const ebony = new THREE.MeshPhysicalMaterial({
        color: 0x242323, roughness: 0.78, specularIntensity: 0.26, bumpMap, bumpScale: 0.005,
    });
    box(group, 8.60, 0.070, 2.23, 0.020, socket, 0, 0.096, 2.96, lite);
    box(group, 8.58, 0.061, 0.089, 0.012, socket, 0, 0.194, 1.871, lite);
    for (const x of [-4.49, 4.49]) box(group, 0.393, 0.154, 2.24, 0.033, trim, x, 0.138, 2.973, lite);

    const pitch = 0.386;
    const depth = 2.079;
    const rear = 1.925;
    const sharpDepth = depth / ((1 + Math.sqrt(5)) / 2);
    const sharpWidth = 0.209;
    const clearance = sharpWidth / 2 + 0.012;
    const sharpOffsets = new Map([[1, -0.020], [3, 0.020], [6, -0.025], [8, 0], [10, 0.025]]);
    const sharpGeometry = sharpKey(sharpWidth, sharpDepth, lite);
    const outlines = new Map();
    const sharp = new THREE.InstancedMesh(sharpGeometry, ebony, 15);
    const transform = new THREE.Object3D();
    let naturalCount = 0;
    let sharpCount = 0;
    for (let midi = 48; midi <= 84; midi += 1) {
        const note = midi % 12;
        if (sharpOffsets.has(note)) {
            transform.position.set((naturalCount - 11) * pitch + sharpOffsets.get(note), 0.219, rear + sharpDepth / 2);
            transform.updateMatrix();
            sharp.setMatrixAt(sharpCount++, transform.matrix);
            continue;
        }

        // The rear of each natural leaves clearance for the neighboring sharps.
        const left = sharpOffsets.get((note + 11) % 12);
        const right = midi < 84 ? sharpOffsets.get((note + 1) % 12) : undefined;
        const outline = midi === 84 ? 'top-c' : note;
        if (!outlines.has(outline)) {
            const leftEdge = left === undefined ? undefined : -pitch / 2 + left + clearance;
            const rightEdge = right === undefined ? undefined : pitch / 2 + right - clearance;
            const geometry = naturalKey(pitch, depth, leftEdge, rightEdge, sharpDepth + 0.024, lite);
            outlines.set(outline, { geometry, positions: [] });
        }
        outlines.get(outline).positions.push((naturalCount++ - 10.5) * pitch);
    }
    for (const { geometry, positions } of outlines.values()) {
        const keys = new THREE.InstancedMesh(geometry, ivory, positions.length);
        positions.forEach((x, index) => {
            transform.position.set(x, 0.142, rear + depth / 2);
            transform.updateMatrix();
            keys.setMatrixAt(index, transform.matrix);
        });
        keys.receiveShadow = true;
        group.add(keys);
    }
    sharp.castShadow = true;
    group.add(sharp);
}

function reliefBoxes(group, bounds, y, thickness, material, lite) {
    const geometry = lite ? new THREE.BoxGeometry(1, 1, 1) : new RoundedBoxGeometry(1, 1, 1, 2, 0.10);
    const reserve = new THREE.InstancedMesh(geometry, material, bounds.length);
    const transform = new THREE.Object3D();
    for (const [index, [left, top, right, bottom]] of bounds.entries()) {
        transform.position.set(xAt((left + right) / 2), y, zAt((top + bottom) / 2));
        transform.scale.set((right - left) * unit, thickness, (bottom - top) * unit);
        transform.updateMatrix();
        reserve.setMatrixAt(index, transform.matrix);
    }
    group.add(reserve);
}

function rectangle(path, [left, top, right, bottom]) {
    path.moveTo(xAt(left), zAt(top));
    path.lineTo(xAt(right), zAt(top));
    path.lineTo(xAt(right), zAt(bottom));
    path.lineTo(xAt(left), zAt(bottom));
    path.closePath();
    return path;
}

function plateShape(bounds) {
    const [left, top, right, bottom] = bounds;
    const shape = rectangle(new THREE.Shape(), bounds);
    for (const display of displays) {
        if (display[0] >= left && display[1] >= top && display[2] <= right && display[3] <= bottom) {
            shape.holes.push(rectangle(new THREE.Path(), display));
        }
    }
    return shape;
}

function raisedKnobs(group, face, knobs, tint, y, relief, lite) {
    const steps = [[1.08, 0], [1.08, 0.12], [0.98, 0.17], [0.98, 0.86], [0.94, 0.96], [0.87, 1.0]].map(([radius, rise]) => new THREE.Vector2(radius, rise));
    const collar = lite ? standard(tint, 0.41, 0.28) : new THREE.MeshPhysicalMaterial({
        color: tint, roughness: 0.31, metalness: 0.68, anisotropy: 0.52,
        clearcoat: 0.20, clearcoatRoughness: 0.28,
    });
    const segments = lite ? 12 : 40;
    const dials = new THREE.InstancedMesh(new THREE.LatheGeometry(steps, segments), collar, knobs.length);
    dials.castShadow = true;
    const transform = new THREE.Object3D();
    const position = [];
    const vertices = [];
    const indices = [];
    for (const [index, [x, z, radius]] of knobs.entries()) {
        const rise = (radius < 11 ? 0.048 : 0.083) * relief;
        transform.position.set(xAt(x), y, zAt(z));
        transform.scale.set(radius * unit, rise, radius * unit);
        transform.updateMatrix();
        dials.setMatrixAt(index, transform.matrix);
        const start = position.length / 3;
        position.push(xAt(x), y + rise + 0.001, zAt(z));
        vertices.push(x / width, 1 - z / height);
        for (let segment = 0; segment < segments; segment += 1) {
            const angle = segment / segments * Math.PI * 2;
            const dx = radius * Math.cos(angle);
            const dz = radius * Math.sin(angle);
            position.push(xAt(x + dx * 0.87), y + rise + 0.001, zAt(z + dz * 0.87));
            vertices.push((x + dx) / width, 1 - (z + dz) / height);
            indices.push(start, start + 1 + (segment + 1) % segments, start + 1 + segment);
        }
    }
    const caps = new THREE.BufferGeometry();
    caps.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    caps.setAttribute('uv', new THREE.Float32BufferAttribute(vertices, 2));
    caps.setIndex(indices);
    caps.computeVertexNormals();
    group.add(dials, new THREE.Mesh(caps, face));
}

// No geometry is determined by the screenshot dimensions at runtime. It supplies the exact WARP markings to known parts.
export function makeWarpInstrument(image, { skin = 'graphite', relief = 1, knobRelief = 1.68, wood, language = 'ru', lite = false } = {}) {
    const group = new THREE.Group();
    const palette = skins[skin] || skins.graphite;
    cabinet(group, palette, wood, lite);
    addRearPanel(group, skin, language, lite);
    piano(group, palette, lite);
    const deck = new THREE.Group();
    deck.position.set(0, 0.341, -1.149);
    deck.rotation.x = 0.103;
    group.add(deck);

    const backing = standard(palette.shell, 0.51, 0.46);
    const plate = standard(palette.plate, 0.51, 0.46);
    const bezel = standard(palette.bezel, 0.36, 0.50);
    box(deck, width * unit + 0.019, 0.072, height * unit + 0.023, 0.024, backing, 0, 0.167, 0, lite);
    const knobs = knobLayout(palette.capOffset);
    const face = artwork(image, knobs);
    const top = 0.232;
    const plateGeometry = new THREE.ExtrudeGeometry(plates.map(plateShape), { depth: 0.047, bevelEnabled: false });
    plateGeometry.rotateX(Math.PI / 2);
    const plateMesh = new THREE.Mesh(plateGeometry, plate);
    plateMesh.position.y = top - 0.0008;
    deck.add(plateMesh);
    printedFaces(deck, plates, top, face.panel).receiveShadow = true;
    reliefBoxes(deck, displays, top - 0.040, 0.036, bezel, lite);
    printedFaces(deck, displays, top - 0.020, face.display);
    if (!lite) {
        const backlight = new THREE.PointLight(0x7dc7ff, 0.14, 0.85, 1.75);
        backlight.position.set(xAt(262), top + 0.077, zAt(155));
        deck.add(backlight);
    }
    reliefBoxes(deck, keys, top + 0.016 * relief, 0.036 * relief, plate, lite);
    printedFaces(deck, keys, top + 0.035 * relief, face.controls);
    raisedKnobs(deck, face.controls, knobs, palette.grip, top - 0.009, knobRelief, lite);
    return group;
}
