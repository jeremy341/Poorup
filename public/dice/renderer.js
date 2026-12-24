// Generated from client-ts/dice/renderer.ts. Do not edit directly.
import * as THREE from '../vendor/three-dice-r188/three.module.min.js';
import { DICE_ROLL_MS } from '../gamePresentationTiming.js';
import { DICE_STYLE, DIE_SHAPES, makeDieGeometry } from './die-geometry.js';
import { makeRoll, sampleDie } from './motion.js';
import { contactTimeMs, nativeSecondsAt } from './identity.js';
// Flat stepped light: four fixed tones by facet direction, no gradients or gloss.
const PIXEL_VERTEX = `
varying vec3 vInk;
varying vec3 vFacet;
void main() {
  vInk = color;
  vFacet = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const PIXEL_FRAGMENT = `
varying vec3 vInk;
varying vec3 vFacet;
void main() {
  float lit = dot(normalize(vFacet), vec3(-0.480, 0.819, -0.314));
  vec3 tone = lit > 0.87 ? vec3(1.04) : lit > 0.60 ? vec3(0.985)
    : lit > 0.10 ? vec3(0.875, 0.865, 0.860) : vec3(0.745, 0.730, 0.750);
  gl_FragColor = vec4(min(vInk * tone, vec3(1.0)), 1.0);
}`;
// Copies the low-resolution 'sprite' target to the canvas texel for texel.
const BLIT_VERTEX = `void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`;
const BLIT_FRAGMENT = `
uniform sampler2D source;
void main() { gl_FragColor = texelFetch(source, ivec2(gl_FragCoord.xy), 0); }`;
const OUTLINE = { chamfer: 1.055, sprite: 1.042, notch: 1.055 };
// Ground projection of the key light, shortened so the shadow reads as a contact shadow.
const SHADOW_X = .23, SHADOW_Z = .18, SHADOW_SPREAD = .93;
function convexHull(points) {
    points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const chain = (list) => {
        const hull = [];
        for (const point of list) {
            while (hull.length > 1 && turn(hull[hull.length - 2], hull[hull.length - 1], point) <= 0)
                hull.pop();
            hull.push(point);
        }
        hull.pop();
        return hull;
    };
    return [...chain(points), ...chain([...points].reverse())];
}
// Draw transparent 3D objects and their contact footprints over the existing 2D board.
// This module is never imported by the default portal or the static/reduced-motion path.
export function createDiceRenderer(canvas, context, style = DICE_STYLE) {
    // Keep the allocation stable for the whole roll. A backing-store resize
    // on the landing frame can take longer than the animation on software WebGL.
    const cores = canvas.ownerDocument.defaultView?.navigator.hardwareConcurrency;
    const limited = cores !== undefined && cores > 0 && cores <= 4;
    const sprite = style === 'sprite';
    const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    const half = 5.8;
    const camera = new THREE.OrthographicCamera(-half, half, half, -half, .1, 65);
    camera.position.set(0, 17, 8.35);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const geometry = makeDieGeometry(style);
    const material = new THREE.ShaderMaterial({ vertexColors: true, vertexShader: PIXEL_VERTEX, fragmentShader: PIXEL_FRAGMENT });
    // A dark inverted hull keeps the white die readable on pale boards.
    const outline = new THREE.MeshBasicMaterial({ color: 0x17141c, side: THREE.BackSide });
    const rimGeometry = style === 'notch' ? makeDieGeometry('chamfer') : geometry;
    const reach = .5 - DIE_SHAPES[style].cut * .6;
    const corners = [-reach, reach].flatMap(x => [-reach, reach].flatMap(y => [-reach, reach].map(z => new THREE.Vector3(x, y, z))));
    const corner = new THREE.Vector3();
    const dice = [0, 1].map(() => {
        const cube = new THREE.Mesh(geometry, material);
        const rim = new THREE.Mesh(rimGeometry, outline);
        rim.scale.setScalar(OUTLINE[style]);
        cube.add(rim);
        const footprint = new THREE.Float32BufferAttribute(new Array(24).fill(0), 3);
        const shadowGeometry = new THREE.BufferGeometry();
        shadowGeometry.setAttribute('position', footprint);
        shadowGeometry.setIndex([1, 2, 3, 4, 5, 6].flatMap(i => [0, i, i + 1]));
        shadowGeometry.setDrawRange(0, 0);
        const shade = new THREE.Mesh(shadowGeometry, new THREE.MeshBasicMaterial({ color: 0x04080a, side: THREE.DoubleSide, transparent: true, opacity: .44, depthWrite: false }));
        shade.frustumCulled = false;
        shade.renderOrder = -1;
        scene.add(cube, shade);
        return { cube, shade, footprint };
    });
    // 'sprite' draws into a small unsmoothed target, then copies it out pixel for pixel.
    const target = sprite ? new THREE.WebGLRenderTarget(8, 8, { magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }) : null;
    const blitScene = new THREE.Scene();
    const blitGeometry = new THREE.PlaneGeometry(1, 1);
    const blit = target && new THREE.ShaderMaterial({ uniforms: { source: { value: target.texture } }, vertexShader: BLIT_VERTEX, fragmentShader: BLIT_FRAGMENT, depthTest: false });
    if (blit) {
        const screen = new THREE.Mesh(blitGeometry, blit);
        screen.frustumCulled = false;
        blitScene.add(screen);
        canvas.style.imageRendering = 'pixelated';
    }
    function render() {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        if (!target)
            return;
        renderer.setRenderTarget(null);
        renderer.render(blitScene, camera);
    }
    // Prepare shaders/coherent resources while the player is in the lobby; never create a render loop here.
    renderer.setSize(8, 8, false);
    render();
    let width = 8, height = 8, frameKey = '';
    function frame(w, h, dpr) {
        if (sprite) {
            // One art pixel is a whole number of device pixels, about 1/32 of a die edge.
            const artPixel = Math.max(1, Math.round(Math.min(4, Math.max(1.33, h / 320)) * dpr));
            const W = Math.ceil(w * dpr / artPixel), H = Math.ceil(h * dpr / artPixel);
            return { W, H, cssW: W * artPixel / dpr, cssH: H * artPixel / dpr };
        }
        const small = w < 480;
        // High-density desktops get enough backing pixels to stay sharp; small and
        // low-core devices keep their original budget.
        const dense = dpr > 1 && !small && !limited;
        const pixelBudget = small || limited ? 325000 : dense ? 2100000 : 940000;
        const scale = Math.min(dpr, small ? 1.55 : dense ? 2 : 1.75, Math.sqrt(pixelBudget / (w * h)));
        return { W: Math.max(1, Math.floor(w * scale)), H: Math.max(1, Math.floor(h * scale)), cssW: w, cssH: h };
    }
    function resize(w, h, deviceScale) {
        if (!w || !h)
            return false;
        const { W, H, cssW, cssH } = frame(w, h, deviceScale || 1);
        const key = [W, H, w, h, cssW, cssH].join();
        if (key === frameKey)
            return false;
        frameKey = key;
        width = W;
        height = H;
        renderer.setSize(width, height, false);
        if (target) {
            target.setSize(width, height);
            canvas.style.width = `${cssW}px`;
            canvas.style.height = `${cssH}px`;
        }
        // The world maps to the mount; any rounding overhang extends right and down.
        const aspect = w / h;
        camera.left = -half * aspect;
        camera.right = camera.left + 2 * half * aspect * (cssW / w);
        camera.bottom = half - 2 * half * (cssH / h);
        camera.updateProjectionMatrix();
        return true;
    }
    function prewarm(cssWidth, cssHeight, deviceScale) {
        resize(cssWidth, cssHeight, deviceScale);
        render();
    }
    function build(event, placement) {
        // Legacy controls occupy the center; the redesigned host can reserve the middle of
        // the felt again. The same geometry, seat paths and settled rotations serve both.
        const roll = makeRoll(event.faces, event.seed, event.edge, { lane: event.lane, landingZ: placement === 'center' ? 0 : -2.54 });
        return { roll, contacts: roll.contacts.map(contact => ({ ...contact, atMs: contactTimeMs(contact.time, roll.settle) })) };
    }
    function castShadow(die, sample) {
        const lift = sample.height, spread = SHADOW_SPREAD + .12 * lift;
        const { x, z } = sample.position;
        const hull = convexHull(corners.map((local) => {
            corner.copy(local).applyQuaternion(sample.quaternion);
            const up = Math.max(0, sample.position.y + corner.y * sample.size);
            return [x + corner.x * sample.size * spread + SHADOW_X * up, z + corner.z * sample.size * spread + SHADOW_Z * up];
        })).slice(0, 8);
        hull.forEach(([px, pz], i) => {
            die.footprint.array[i * 3] = px;
            die.footprint.array[i * 3 + 1] = .008;
            die.footprint.array[i * 3 + 2] = pz;
        });
        die.footprint.needsUpdate = true;
        die.shade.geometry.setDrawRange(0, Math.max(0, hull.length - 2) * 3);
        die.shade.material.opacity = .46 / (1 + 1.15 * lift);
    }
    function draw(animation, elapsedMs, cssWidth, cssHeight, deviceScale) {
        resize(cssWidth, cssHeight, deviceScale);
        const seconds = nativeSecondsAt(elapsedMs, animation.roll.settle);
        const size = cssWidth < 440 ? 1.25 : 1.14;
        const samples = animation.roll.dice.map(die => sampleDie(die, seconds, size));
        dice.forEach((die, index) => {
            const sample = samples[index]; // Two samples for the same two reusable meshes.
            die.cube.visible = die.shade.visible = sample.visible;
            die.cube.scale.setScalar(sample.size);
            die.cube.position.copy(sample.position);
            die.cube.quaternion.copy(sample.quaternion);
            castShadow(die, sample);
        });
        render();
        return elapsedMs >= DICE_ROLL_MS ? samples.map(sample => sample.top) : null;
    }
    function dispose() {
        geometry.dispose();
        rimGeometry.dispose();
        material.dispose();
        outline.dispose();
        dice.forEach(({ shade }) => { shade.geometry.dispose(); shade.material.dispose(); });
        blitGeometry.dispose();
        blit?.dispose();
        target?.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
    }
    return { build, draw, prewarm, dispose };
}
