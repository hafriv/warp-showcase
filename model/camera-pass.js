import * as THREE from 'three';

const vertexShader = `
    varying vec2 imageUv;
    void main() {
        imageUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

const fragmentShader = `
    #include <packing>
    uniform sampler2D sceneColor;
    uniform sampler2D sceneDepth;
    uniform vec2 viewport;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform float focus;
    varying vec2 imageUv;

    float sceneDistance(vec2 uv) {
        return -perspectiveDepthToViewZ(texture2D(sceneDepth, uv).x, cameraNear, cameraFar);
    }

    void main() {
        float distance = sceneDistance(imageUv);
        float defocus = (distance - focus) / max(distance, 0.1);
        float blur = min(0.0058, abs(defocus) * 0.011);
        vec3 color = texture2D(sceneColor, imageUv).rgb;
        if (blur > 0.35 / viewport.y) {
            vec2 radius = vec2(viewport.y / viewport.x, 1.0) * blur;
            float total = 1.0;
            for (int i = 0; i < 10; ++i) {
                float angle = float(i) * 2.3999632;
                float distanceFromCenter = sqrt((float(i) + 0.5) / 10.0);
                vec2 sampleUv = imageUv + radius * distanceFromCenter * vec2(cos(angle), sin(angle));
                float sampleDepth = sceneDistance(sampleUv);
                float weight = smoothstep(-1.25, -0.065, sampleDepth - distance);
                color += weight * texture2D(sceneColor, sampleUv).rgb;
                total += weight;
            }
            color /= total;
        }
        gl_FragColor = vec4(color, texture2D(sceneColor, imageUv).a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

export function makeCameraPass(renderer, camera) {
    const target = new THREE.WebGLRenderTarget(1, 1, {
        type: renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType,
        depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
        samples: Math.min(renderer.capabilities.maxSamples, 2),
    });
    const material = new THREE.ShaderMaterial({
        uniforms: {
            sceneColor: { value: target.texture },
            sceneDepth: { value: target.depthTexture },
            viewport: { value: new THREE.Vector2(1, 1) },
            cameraNear: { value: camera.near },
            cameraFar: { value: camera.far },
            focus: { value: 1 },
        },
        vertexShader, fragmentShader, depthTest: false, depthWrite: false,
    });
    const geometry = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(geometry, material);
    quad.frustumCulled = false;
    const composite = new THREE.Scene();
    composite.add(quad);
    const screen = new THREE.Camera();

    return {
        resize(width, height) {
            const density = renderer.getPixelRatio();
            target.setSize(Math.round(width * density), Math.round(height * density));
            material.uniforms.viewport.value.set(target.width, target.height);
        },
        prepare(scene) {
            renderer.setRenderTarget(target);
            const ready = renderer.compileAsync(scene, camera);
            renderer.setRenderTarget(null);
            const outputReady = renderer.compileAsync(composite, screen);

            const textures = new Set([scene.environment]);
            scene.traverse(({ material }) => {
                if (!material) return;
                for (const key of ['map', 'emissiveMap', 'roughnessMap', 'normalMap', 'bumpMap']) {
                    if (material[key]) textures.add(material[key]);
                }
            });
            for (const texture of textures) renderer.initTexture(texture);

            return Promise.all([ready, outputReady]);
        },
        render(scene, focus, closeUp) {
            if (!closeUp) {
                renderer.render(scene, camera);
                return;
            }
            material.uniforms.focus.value = focus;
            renderer.setRenderTarget(target);
            renderer.render(scene, camera);
            renderer.setRenderTarget(null);
            renderer.render(composite, screen);
        },
        dispose() {
            target.dispose();
            target.depthTexture.dispose();
            geometry.dispose();
            material.dispose();
        },
    };
}
