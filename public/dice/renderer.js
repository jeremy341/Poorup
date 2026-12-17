// Generated from client-ts/dice/renderer.ts. Do not edit directly.
import * as THREE from '../vendor/three-dice-r187/three.module.min.js';
import { DICE_ROLL_MS } from '../gamePresentationTiming.js';
import { makeDieGeometry } from './die-geometry.js';
import { makeRoll, sampleDie } from './motion.js';
import { contactTimeMs, nativeSecondsAt } from './identity.js';
// Draw transparent 3D objects and their contact footprints over the existing 2D board.
// This module is never imported by the default portal or the static/reduced-motion path.
export function createDiceRenderer(canvas, context) {
    // Keep the allocation stable for the whole roll. A backing-store resize
    // on the landing frame can take longer than the animation on software WebGL.
    const cores = canvas.ownerDocument.defaultView?.navigator.hardwareConcurrency;
    const limited = cores !== undefined && cores > 0 && cores <= 4;
    const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = .98;
    // Each die already has a contact shadow. On small CPU budgets use those
    // alone, avoiding a second scene pass and a full-board shadow receiver.
    renderer.shadowMap.enabled = !limited;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    const half = 5.8;
    const camera = new THREE.OrthographicCamera(-half, half, half, -half, .1, 65);
    camera.position.set(0, 17, 8.35);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    scene.add(new THREE.HemisphereLight(0xffefd7, 0x829288, 1.35));
    const key = new THREE.DirectionalLight(0xffe6c6, 2.50);
    key.position.set(-5.3, 9, -3.6);
    key.castShadow = !limited;
    Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: .1, far: 28 });
    key.shadow.mapSize.set(512, 512);
    key.shadow.bias = -.00022;
    key.shadow.normalBias = .018;
    scene.add(key, key.target);
    const fill = new THREE.DirectionalLight(0xcbe4d9, .62);
    const rim = new THREE.DirectionalLight(0xffe7bb, .51);
    fill.position.set(5, 5, 5);
    rim.position.set(-2, 3, 7);
    scene.add(fill, rim);
    const geometry = makeDieGeometry();
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: .015, roughness: .36 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(32, 32), new THREE.ShadowMaterial({ opacity: .24, depthWrite: false }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.renderOrder = -2;
    if (!limited)
        scene.add(ground);
    const texCanvas = canvas.ownerDocument.createElement('canvas');
    texCanvas.width = texCanvas.height = 96;
    // A missing texture context throws through the optional mount's existing
    // static fallback, just as a missing or lost WebGL context does.
    const ctx = texCanvas.getContext('2d');
    const gradient = ctx.createRadialGradient(48, 48, 2, 48, 48, 47);
    gradient.addColorStop(0, 'rgba(4,8,7,.94)');
    gradient.addColorStop(.34, 'rgba(4,8,7,.76)');
    gradient.addColorStop(.64, 'rgba(4,8,7,.26)');
    gradient.addColorStop(1, 'rgba(4,8,7,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 96, 96);
    const texture = new THREE.CanvasTexture(texCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const shadowGeometry = new THREE.PlaneGeometry(1, 1);
    const dice = [0, 1].map(() => {
        const cube = new THREE.Mesh(geometry, material);
        cube.castShadow = true;
        const shade = new THREE.Mesh(shadowGeometry, new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: .5, depthWrite: false, toneMapped: false }));
        shade.rotation.x = -Math.PI / 2;
        shade.position.y = .008;
        shade.renderOrder = -1;
        scene.add(cube, shade);
        return { cube, shade };
    });
    // Prepare shaders/coherent resources while the player is in the lobby; never create a render loop here.
    renderer.setSize(8, 8, false);
    renderer.render(scene, camera);
    let width = 8, height = 8, aspect = 1;
    function resize(w, h, deviceScale) {
        if (!w || !h)
            return false;
        const small = w < 480;
        const pixelBudget = small || limited ? 325000 : 940000;
        const scale = Math.min(deviceScale || 1, small ? 1.55 : 1.75, Math.sqrt(pixelBudget / (w * h)));
        const W = Math.max(1, Math.floor(w * scale)), H = Math.max(1, Math.floor(h * scale));
        const ratio = w / h;
        if (W === width && H === height && ratio === aspect)
            return false;
        width = W;
        height = H;
        aspect = ratio;
        renderer.setSize(width, height, false);
        camera.left = -half * aspect;
        camera.right = half * aspect;
        camera.updateProjectionMatrix();
        return true;
    }
    function prewarm(cssWidth, cssHeight, deviceScale) {
        resize(cssWidth, cssHeight, deviceScale);
        renderer.render(scene, camera);
    }
    function build(event, placement) {
        // Legacy controls occupy the center; the redesigned host can reserve the middle of
        // the felt again. The same geometry, seat paths and settled rotations serve both.
        const roll = makeRoll(event.faces, event.seed, event.edge, { lane: event.lane, landingZ: placement === 'center' ? 0 : -2.54 });
        return { roll, contacts: roll.contacts.map(contact => ({ ...contact, atMs: contactTimeMs(contact.time, roll.settle) })) };
    }
    function draw(animation, elapsedMs, cssWidth, cssHeight, deviceScale) {
        resize(cssWidth, cssHeight, deviceScale);
        const seconds = nativeSecondsAt(elapsedMs, animation.roll.settle);
        const size = cssWidth < 440 ? 1.25 : 1.14;
        const samples = animation.roll.dice.map(die => sampleDie(die, seconds, size));
        dice.forEach(({ cube, shade }, index) => {
            const sample = samples[index]; // Two samples for the same two reusable meshes.
            cube.visible = shade.visible = sample.visible;
            cube.scale.setScalar(sample.size);
            cube.position.copy(sample.position);
            cube.quaternion.copy(sample.quaternion);
            const lift = sample.height;
            shade.position.x = sample.position.x + .15 + .33 * lift;
            shade.position.z = sample.position.z + .13 + .24 * lift;
            shade.scale.set((1.55 + .87 * lift) * sample.size, (1.50 + .67 * lift) * sample.size, 1);
            shade.material.opacity = .61 / (1 + 1.15 * lift);
        });
        renderer.render(scene, camera);
        return elapsedMs >= DICE_ROLL_MS ? samples.map(sample => sample.top) : null;
    }
    function dispose() {
        geometry.dispose();
        material.dispose();
        ground.geometry.dispose();
        ground.material.dispose();
        shadowGeometry.dispose();
        dice.forEach(({ shade }) => shade.material.dispose());
        texture.dispose();
        key.shadow.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
    }
    return { build, draw, prewarm, dispose };
}
