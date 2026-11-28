import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCameraPass } from './camera-pass.js';
import { makeWarpInstrument } from './instrument.js';

const homeDirection = new THREE.Vector3(0.38, 0.58, 0.72).normalize();
const homeTarget = new THREE.Vector3(0, 0, 0);
const homeDistance = 14.6;
const focalPoint = new THREE.Vector3(2.85, 0.61, -1.10);
const rearFocalPoint = new THREE.Vector3(0.2, 0.22, -4.27);
const lowViewStart = THREE.MathUtils.degToRad(72);
const tabletopHeight = -0.396;
const framingInset = 0.85;
const closestFramingInset = 0.96;
const maximumZoom = 2.45;
const viewStorageKey = 'warp-showcase-view-v1';

function readView() {
    try {
        const saved = JSON.parse(localStorage.getItem(viewStorageKey));
        if (Array.isArray(saved) && saved.length === 3 && saved.every(Number.isFinite)) return saved;
    } catch {
        // An unavailable or invalid preference leaves the camera at its initial view.
    }
    return null;
}

function isLightweight(renderer) {
    const gl = renderer.getContext();
    const gpu = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gpu ? gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL) : '';
    if (/swiftshader|llvmpipe|software|2048sp/i.test(name)) return true;

    const radeon = name.match(/\bRX\s*(\d{3,4})/i);
    if (radeon) return Number(radeon[1]) < 580;

    const geforce = name.match(/\b(GTX|RTX)\s*(\d{3,4})/i);
    if (geforce) return Number(geforce[2]) < (geforce[1].toUpperCase() === 'RTX' ? 2060 : 1060);

    return !/Apple M[1-9]|Intel.{0,12}Arc.{0,8}[AB][567][0-9]{2}/i.test(name);
}

function woodMaterials(images, renderer) {
    const [map, normalMap, roughnessMap] = images.map((image) => {
        const texture = new THREE.Texture(image);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        texture.needsUpdate = true;
        return texture;
    });
    map.colorSpace = THREE.SRGBColorSpace;
    return normalMap ? { map, normalMap, roughnessMap } : { map };
}

function contactShadow() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d');
    for (const [blur, opacity, inset] of [[13, 0.51, 32], [5, 0.48, 37]]) {
        context.filter = 'blur(' + blur + 'px)';
        context.fillStyle = 'rgba(19, 10, 7, ' + opacity + ')';
        context.beginPath();
        context.roundRect(inset, inset, 256 - 2 * inset, 256 - 2 * inset, 9);
        context.fill();
    }
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(12.26, 10.20), new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, toneMapped: false,
    }));
    shadow.position.y = tabletopHeight + 0.001;
    shadow.rotation.x = -Math.PI / 2;
    return shadow;
}

function bakeStudioReflections(renderer) {
    const reflectionStage = new THREE.Scene();
    reflectionStage.background = new THREE.Color(0x38323a);
    const softboxes = [
        { position: [-4, 8, 4], size: [5.8, 3.3], color: 0xdce8ff, output: 5.5 },
        { position: [5, 5, -7], size: [3.2, 5.7], color: 0xffd3b0, output: 1.45 },
        { position: [-9, 2, -3], size: [3.3, 2.8], color: 0xe7f0ff, output: 1.15 },
    ];
    for (const { position, size, color, output } of softboxes) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({
            color: new THREE.Color(color).multiplyScalar(output),
            toneMapped: false,
        }));
        card.position.set(...position);
        card.lookAt(0, 0, 0);
        reflectionStage.add(card);
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    const reflections = pmrem.fromScene(reflectionStage, 0.026);
    disposeObjects(reflectionStage);
    pmrem.dispose();
    return reflections;
}

function studioReflections(renderer, buffer) {
    // Lossless half-float CubeUV atlas from the same softbox rig. The gzip payload separates the
    // high and low bytes of each RGB channel so the browser can transfer the atlas efficiently.
    const width = 768;
    const height = 1024;
    const channels = width * height * 3;
    if (!buffer || buffer.byteLength !== 2 * channels) return bakeStudioReflections(renderer);

    const packed = new Uint8Array(buffer);
    const pixels = new Uint16Array(width * height * 4);
    for (let source = 0, pixel = 0; source < channels; pixel += 4) {
        pixels[pixel] = packed[source] | (packed[source + channels] << 8);
        source += 1;
        pixels[pixel + 1] = packed[source] | (packed[source + channels] << 8);
        source += 1;
        pixels[pixel + 2] = packed[source] | (packed[source + channels] << 8);
        source += 1;
        pixels[pixel + 3] = 0x3c00;
    }
    const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
    texture.mapping = THREE.CubeUVReflectionMapping;
    texture.colorSpace = THREE.LinearSRGBColorSpace;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return { texture, dispose: () => texture.dispose() };
}

function studioLight(scene, renderer, lightAtlas, lite) {
    const reflections = lite ? null : studioReflections(renderer, lightAtlas);
    if (reflections) {
        scene.environment = reflections.texture;
        scene.environmentIntensity = 0.79;
    }

    scene.add(new THREE.HemisphereLight(0xb7c8e0, 0x44281d, lite ? 0.60 : 0.31));
    const key = new THREE.DirectionalLight(0xffe0c8, 1.65);
    key.position.set(-6, 7.2, 2.5);
    key.castShadow = !lite;
    key.shadow.mapSize.set(1536, 1536);
    Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 23 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = 0.013;
    key.shadow.bias = -0.00018;
    key.shadow.radius = 4.2;
    key.shadow.intensity = 0.79;

    const rim = new THREE.DirectionalLight(0xb8cbf0, 1.08);
    rim.position.set(3.1, 5.2, -6.2);
    const fill = new THREE.DirectionalLight(0xffdbb9, 0.38);
    fill.position.set(7.4, 2.3, -6.7);
    const rearFill = new THREE.DirectionalLight(0xe6e9f4, 0.25);
    rearFill.position.set(-2, 1.6, -7);
    scene.add(key, rim, fill, rearFill);
    return { reflections, key };
}

function disposeObjects(root) {
    const seen = new Set();
    const release = (asset) => {
        if (!asset || seen.has(asset)) return;
        seen.add(asset);
        asset.dispose();
    };
    root.traverse((item) => {
        if (!item.isMesh) return;
        if (item.isInstancedMesh) item.dispose();
        release(item.geometry);
        release(item.material?.map);
        release(item.material?.bumpMap);
        release(item.material?.normalMap);
        release(item.material?.roughnessMap);
        release(item.material);
    });
}

export function mountSynthViewer(container, assets) {
    const reset = container.closest('[data-synth-demo]')?.querySelector('[data-synth-reset]');
    const setState = (state) => {
        container.dataset.synthState = state;
        container.classList.toggle('is-ready', state === 'ready');
        if (reset) {
            reset.disabled = state !== 'ready';
            if (state !== 'ready') reset.hidden = true;
        }
    };
    const listeners = new AbortController();
    const { signal } = listeners;
    setState('loading');
    performance.mark('warp:3d-start');

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    } catch {
        setState('unavailable');
        return;
    }

    performance.measure('warp:context', 'warp:3d-start');
    const lite = isLightweight(renderer);
    container.dataset.synthQuality = lite ? 'lite' : 'full';
    const gl = renderer.getContext();
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.shadowMap.enabled = !lite;
    renderer.shadowMap.autoUpdate = false;
    const canvas = renderer.domElement;
    const poster = container.querySelector('.synth-fallback');
    function showCanvas(show) {
        canvas.inert = !show;
        canvas.tabIndex = show ? 0 : -1;
        canvas.setAttribute('aria-hidden', show ? 'false' : 'true');
        if (poster) poster.inert = show;
    }
    showCanvas(false);
    canvas.setAttribute('role', 'group');
    canvas.setAttribute('aria-label', container.dataset.synthLabel || 'WARP 3D');
    const scene = new THREE.Scene();
    let studio;
    container.appendChild(canvas);
    const camera = new THREE.PerspectiveCamera(37, 1, 0.1, 72);
    camera.position.copy(homeDirection).multiplyScalar(homeDistance).add(homeTarget);
    const cameraPass = lite ? null : makeCameraPass(renderer, camera);
    const cameraForward = new THREE.Vector3();
    const focusOffset = new THREE.Vector3();
    const viewDirection = new THREE.Vector3();
    const viewRight = new THREE.Vector3();
    const viewUp = new THREE.Vector3();
    const cornerOffset = new THREE.Vector3();
    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(homeTarget);
    controls.enablePan = false;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI / 2;
    controls.rotateSpeed = 0.70;
    controls.zoomSpeed = 0.78;
    controls.update();
    canvas.style.touchAction = 'pan-y';

    let frame = 0;
    let firstFrameFence;
    let moving = false;
    let settleTimer;
    let visible = true;
    let lost = false;
    let fitDistance = homeDistance;
    let viewPositioned = false;
    let viewSaveTimer;
    let lowViewWeight = 0;
    let wood;
    let model;
    let modelCorners = [];
    let preparing = false;
    let prepared = false;
    let renderedSkin;
    let loadSequence = 0;

    async function selectSkin(skin) {
        const sequence = ++loadSequence;
        if (renderedSkin === skin || lost) return;
        try {
            const [image, maps, lightAtlas] = await Promise.all([
                assets.loadPanel(skin),
                studio ? null : assets.loadWood(lite),
                studio || lite ? null : assets.loadReflections(),
            ]);
            if (sequence !== loadSequence || lost) return;
            performance.measure('warp:assets', 'warp:3d-start');
            performance.mark('warp:geometry-start');
            if (!studio) {
                studio = studioLight(scene, renderer, lightAtlas, lite);
                wood = woodMaterials(maps, renderer);
                scene.add(contactShadow());
            }
            const replacement = makeWarpInstrument(image, { skin, wood, language: document.documentElement.lang, lite });
            if (model) {
                scene.remove(model);
                disposeObjects(model);
            }
            model = replacement;
            renderedSkin = skin;
            scene.add(model);
            const { min, max } = new THREE.Box3().setFromObject(model);
            modelCorners = [];
            for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
                modelCorners.push(new THREE.Vector3(x, y, z));
            }
            frameView(viewZoom());
            controls.update();
            renderer.shadowMap.needsUpdate = true;
            performance.measure('warp:geometry', 'warp:geometry-start');
            if (!prepared && !preparing && renderer.extensions.has('KHR_parallel_shader_compile')) {
                preparing = true;
                performance.mark('warp:compile-start');
                try {
                    if (cameraPass) await cameraPass.prepare(scene);
                    else await renderer.compileAsync(scene, camera);
                    performance.measure('warp:compile', 'warp:compile-start');
                } finally {
                    preparing = false;
                }
                prepared = true;
            }
            draw();
        } catch {
            if (sequence !== loadSequence) return;
            if (model) {
                scene.remove(model);
                disposeObjects(model);
                model = undefined;
            }
            renderedSkin = undefined;
            showCanvas(false);
            setState('unavailable');
        }
    }

    function render() {
        frame = 0;
        if (!model || preparing || !visible || lost || document.hidden || !container.clientWidth || !container.clientHeight) return;
        if (firstFrameFence) {
            const result = gl.clientWaitSync(firstFrameFence, 0, 0);
            if (result === gl.TIMEOUT_EXPIRED) {
                draw();
                return;
            }
            gl.deleteSync(firstFrameFence);
            firstFrameFence = null;
            reveal();
            return;
        }
        const closeUp = !moving && viewZoom() < 0.94;
        camera.getWorldDirection(cameraForward);
        const rearFocus = camera.position.z < rearFocalPoint.z ? lowViewWeight : 0;
        const focus = focusOffset.copy(focalPoint).lerp(rearFocalPoint, rearFocus).sub(camera.position).dot(cameraForward);
        const firstFrame = container.dataset.synthState !== 'ready';
        if (firstFrame) performance.mark('warp:render-start');
        if (cameraPass) cameraPass.render(scene, Math.max(2, focus), closeUp);
        else renderer.render(scene, camera);
        container.dataset.synthRenderedSkin = renderedSkin;
        if (!firstFrame) return;
        firstFrameFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        if (firstFrameFence) draw();
        else reveal();
    }

    function reveal() {
        performance.measure('warp:render', 'warp:render-start');
        performance.mark('warp:3d-ready');
        showCanvas(true);
        setState('ready');
        syncResetButton();
    }

    function draw() {
        if (!frame) frame = requestAnimationFrame(render);
    }

    function viewZoom() {
        return camera.position.distanceTo(controls.target) / fitDistance;
    }

    function frameView(zoom) {
        viewDirection.copy(camera.position).sub(controls.target).normalize();
        const polarAngle = Math.acos(THREE.MathUtils.clamp(viewDirection.y, -1, 1));
        lowViewWeight = THREE.MathUtils.smoothstep(polarAngle, lowViewStart, controls.maxPolarAngle);
        controls.target.y = THREE.MathUtils.lerp(homeTarget.y, -0.25, lowViewWeight);

        let closestDistance = 0;
        if (modelCorners.length) {
            // Find the viewing distances that fit every corner, including the corner nearest the camera.
            viewRight.crossVectors(camera.up, viewDirection).normalize();
            viewUp.crossVectors(viewDirection, viewRight);
            const vertical = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
            const horizontal = vertical * camera.aspect;
            fitDistance = 0;
            for (const corner of modelCorners) {
                cornerOffset.copy(corner).sub(controls.target);
                const depth = cornerOffset.dot(viewDirection);
                const x = Math.abs(cornerOffset.dot(viewRight)) / horizontal;
                const y = Math.abs(cornerOffset.dot(viewUp)) / vertical;
                const extent = Math.max(x, y);
                fitDistance = Math.max(fitDistance, depth + extent / framingInset);
                closestDistance = Math.max(closestDistance, depth + extent / closestFramingInset);
            }
        } else {
            fitDistance = homeDistance * Math.max(1, (4 / 3) / camera.aspect);
        }

        controls.minDistance = closestDistance;
        controls.maxDistance = fitDistance * maximumZoom;
        const distance = THREE.MathUtils.clamp(zoom * fitDistance, controls.minDistance, controls.maxDistance);
        camera.position.copy(controls.target).addScaledVector(viewDirection, distance);
        camera.lookAt(controls.target);
    }

    function syncResetButton() {
        if (!reset || container.dataset.synthState !== 'ready') return;
        const direction = viewDirection.copy(camera.position).sub(controls.target).normalize();
        reset.hidden = direction.distanceToSquared(homeDirection) < 0.0001 && Math.abs(viewZoom() - 1) < 0.005;
    }

    function resize() {
        const width = container.clientWidth;
        const height = container.clientHeight;
        if (!width || !height) return;
        let zoom = viewZoom();
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        if (!viewPositioned) {
            const saved = readView();
            if (saved) {
                const [theta, phi, savedZoom] = saved;
                const angle = new THREE.Spherical(1,
                    THREE.MathUtils.clamp(phi, controls.minPolarAngle, controls.maxPolarAngle),
                    theta,
                );
                camera.position.setFromSpherical(angle).add(controls.target);
                zoom = savedZoom;
            }
        }
        frameView(zoom);
        controls.update();
        syncResetButton();
        viewPositioned = true;
        const density = window.devicePixelRatio || 1;
        renderer.setPixelRatio(lite ? Math.min(density, 1, 1024 / width) : Math.min(density, 1.7));
        renderer.setSize(width, height, false);
        cameraPass?.resize(width, height);
        draw();
    }

    function resetView() {
        controls.target.copy(homeTarget);
        camera.position.copy(homeDirection).add(controls.target);
        frameView(1);
        controls.update();
        syncResetButton();
        draw();
    }

    function saveView() {
        if (!viewPositioned || container.dataset.synthState !== 'ready') return;
        try {
            localStorage.setItem(viewStorageKey, JSON.stringify([
                controls.getAzimuthalAngle(), controls.getPolarAngle(),
                viewZoom(),
            ]));
        } catch {
            // The viewer remains available when storage is restricted.
        }
    }

    controls.addEventListener('change', () => {
        frameView(viewZoom());
        syncResetButton();
        if (container.dataset.synthState === 'ready' && cameraPass) {
            moving = true;
            clearTimeout(settleTimer);
            settleTimer = setTimeout(() => {
                moving = false;
                draw();
            }, 160);
        }
        clearTimeout(viewSaveTimer);
        viewSaveTimer = setTimeout(saveView, 100);
        draw();
    });
    canvas.addEventListener('pointerdown', () => {
        canvas.setAttribute('data-pointer-focus', '');
        canvas.focus({ preventScroll: true });
    }, { signal });
    canvas.addEventListener('blur', () => canvas.removeAttribute('data-pointer-focus'), { signal });
    canvas.addEventListener('wheel', (event) => {
        if (document.activeElement !== canvas || event.ctrlKey || event.metaKey) event.stopImmediatePropagation();
    }, { capture: true, passive: true, signal });
    canvas.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        canvas.removeAttribute('data-pointer-focus');
        const angle = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
        const step = 0.09;
        switch (event.key) {
            case 'ArrowLeft': angle.theta -= step; break;
            case 'ArrowRight': angle.theta += step; break;
            case 'ArrowUp': angle.phi -= step; break;
            case 'ArrowDown': angle.phi += step; break;
            case '+':
            case '=': angle.radius = Math.max(controls.minDistance, angle.radius / 1.12); break;
            case '-': angle.radius = Math.min(controls.maxDistance, angle.radius * 1.12); break;
            case 'Home': resetView(); event.preventDefault(); return;
            default: return;
        }
        event.preventDefault();
        angle.phi = THREE.MathUtils.clamp(angle.phi, controls.minPolarAngle, controls.maxPolarAngle);
        camera.position.setFromSpherical(angle).add(controls.target);
        controls.update();
        draw();
    }, { signal });
    reset?.addEventListener('click', (event) => {
        resetView();
        if (event.detail === 0) canvas.focus({ preventScroll: true });
    }, { signal });
    document.addEventListener('visibilitychange', draw, { signal });
    canvas.addEventListener('webglcontextlost', () => {
        lost = true;
        showCanvas(false);
        setState('unavailable');
    }, { signal });

    const box = new ResizeObserver(resize);
    box.observe(container);
    const viewport = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) draw();
    });
    viewport.observe(container);
    resize();
    const skinObserver = new MutationObserver(() => selectSkin(container.dataset.synthActiveSkin));
    skinObserver.observe(container, { attributes: true, attributeFilter: ['data-synth-active-skin'] });
    selectSkin(container.dataset.synthActiveSkin || 'graphite');

    function dispose() {
        clearTimeout(viewSaveTimer);
        saveView();
        clearTimeout(settleTimer);
        if (firstFrameFence) gl.deleteSync(firstFrameFence);
        listeners.abort();
        skinObserver.disconnect();
        box.disconnect();
        viewport.disconnect();
        controls.dispose();
        studio?.key.shadow.dispose();
        cancelAnimationFrame(frame);
        loadSequence += 1;
        disposeObjects(scene);
        studio?.reflections?.dispose();
        cameraPass?.dispose();
        if (wood) Object.values(wood).forEach((map) => map.dispose());
        renderer.dispose();
        canvas.remove();
        setState('unavailable');
    }
    window.addEventListener('pagehide', (event) => {
        if (event.persisted) saveView();
        else dispose();
    }, { signal });
    return dispose;
}
