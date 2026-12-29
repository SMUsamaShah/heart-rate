// Deterministic tests for the public readout, including image processing.
// The older detector tests exercise individual peak timing in isolation.
'use strict';

const vm = require('vm');
const { loadApp, seededRandom } = require('./harness');

function cameraFrames() {
    // Sub-pixel changes in the frame mean, using actual byte-valued RGB.
    const data = new Uint8ClampedArray(30 * 30 * 4);
    return {
        drawImage() {},
        getImageData: () => ({ data }),
        paint(green, red = 215, blue = 35) {
            const fraction = (green % 1) * 900;
            for (let i = 0; i < 900; i++) {
                data[4 * i] = red;
                data[4 * i + 1] = Math.floor(green) + (i < fraction ? 1 : 0);
                data[4 * i + 2] = blue;
                data[4 * i + 3] = 255;
            }
        }
    };
}

// Independent of the built-in demo. Vary exposure, inter-frame spacing,
// skipped frames and sensor noise. Use actual elapsed seconds for phase.
function measure(app, fps, bpmAt, { duration = 24, seed = 71, background } = {}) {
    const rng = seededRandom(seed);
    const camera = cameraFrames();
    const tracker = vm.runInContext('PulseTracker', app.context);
    const results = [];
    tracker.reset();
    app.SignalProcessor.reset();
    let phase = 0;
    for (let t = 0; t < duration;) {
        const dt = (0.9 + 0.2 * rng()) * (rng() < 0.025 ? 2 : 1) / fps;
        const noise = rng() * 2 - 1;
        phase = (phase + dt * bpmAt(t) / 60) % 1;
        const pulse = Math.exp(-0.5 * ((phase - 0.2) / 0.09) ** 2) +
            0.36 * Math.exp(-0.5 * ((phase - 0.38) / 0.1) ** 2);
        const green = 95 - 3 * pulse + 0.4 * Math.sin(1.4 * t) + 0.22 * noise;
        camera.paint(background ? background(t, noise) : green);
        const { signal } = app.SignalProcessor.processFrame({}, camera, dt);
        const { bpm } = tracker.process(signal, t);
        results.push({ t, bpm });
        t += dt;
    }
    return results;
}

// Independent synthetic pulses. Vary the DC offset and the height of
// individual peaks while keeping their spacing and rapid rise constant.
function varyingPeaks(fps, cycles = 16) {
    const samples = [];
    const period = 0.8;
    const heights = [0.37, 0.38, 0.46, 0.12, 0.25, 0.32, 0.44, 0.13];
    const troughs = [-0.2, -0.23, -0.11, -0.36, -0.16, -0.21, -0.09, -0.16];
    const smooth = x => (1 - Math.cos(Math.PI * x)) / 2;
    for (let i = 0; i < cycles * period * fps; i++) {
        const t = i / fps;
        const phase = t / period;
        const k = Math.floor(phase) % heights.length;
        const u = phase % 1;
        const v = u < 0.25
            ? troughs[k] + (heights[k] - troughs[k]) * smooth(u / 0.25)
            : heights[k] + (troughs[(k + 1) % heights.length] - heights[k]) * smooth((u - 0.25) / 0.75);
        samples.push({ t, v });
    }
    return samples;
}

module.exports = async function runCameraTests(script, check, section) {
    section('Fundamental rate, dropped frames and time-domain agreement');
    for (const fps of [15, 30, 60]) {
        for (const fft of [false, true]) {
            const app = loadApp(script);
            app.Config.useFFT = fft;
            const label = `${fps}fps, FFT ${fft ? 'on' : 'off'}`;
            const results = measure(app, fps, t => t < 9 ? 70 : 200);
            const before = results.filter(r => r.t >= 5 && r.t < 9);
            const after = results.filter(r => r.t >= 14);
            // Include missing results in the denominator. Returning zero
            // everywhere must not be counted as an accurate detector.
            const close = (points, target) =>
                points.filter(r => Math.abs(r.bpm - target) <= Math.max(4, target * 0.06)).length / points.length;
            check('70 BPM through the camera path, ' + label, close(before, 70) > 0.9);
            check('70 → 200 reacquires in 5s and tracks, ' + label,
                after[0].bpm >= 188 && close(after, 200) > 0.85,
                'first=' + after[0].bpm + ', fraction=' + close(after, 200));
            check('no half/third-rate lock after the jump, ' + label,
                after.every(r => !r.bpm || r.bpm > 150));
        }
    }

    for (const rate of [40, 60, 120, 180, 220, 240]) {
        const points = measure(loadApp(script), 30, () => rate, { duration: 14, seed: rate });
        const tail = points.filter(r => r.t > 6);
        check('steady ' + rate + ' BPM with camera jitter',
            tail.filter(r => Math.abs(r.bpm - rate) <= Math.max(4, rate * 0.05)).length > 0.9 * tail.length);
    }

    section('Local prominence and variable peak heights');
    for (const fps of [15, 24, 30, 60]) {
        const test = loadApp(script);
        const trace = test.AppState.recording;
        for (const { t, v } of varyingPeaks(fps)) test.context.recordSample(v, t);
        const marked = trace.filter(p => p.beat);
        check(`all 16 peaks marked once at ${fps}fps, including smaller peaks after tall ones`,
            marked.length === 16 && marked.every((p, i) => Math.abs(p.time - 0.8 * i - 0.2) < 1 / fps),
            marked.map(p => p.time.toFixed(2)).join(', '));
        check(`BPM remains available through baseline shifts at ${fps}fps`,
            trace.filter(p => p.time >= 4).every(p => Math.abs(p.bpm - 75) <= 4));
    }
    {
        const test = loadApp(script);
        // Two tiny dips on one rising edge. The marker belongs on the crest,
        // even though it takes several later samples to confirm the fall.
        const contour = [-0.2, 0.1, 0.24, 0.235, 0.32, 0.31, 0.45, 0.44, 0.43, 0.25, 0.05];
        contour.forEach((v, i) => test.context.recordSample(v, i / 60));
        const markers = test.AppState.recording.filter(p => p.beat);
        check('a shoulder does not steal the marker from the highest sample',
            markers.length === 1 && markers[0].val === 0.45);
        check('intervals use the actual peak time', test.BeatDetector.lastBeatTime === 100);
    }
    {
        const test = loadApp(script);
        const detector = test.BeatDetector;
        for (const { t, v } of varyingPeaks(30, 3)) detector.process(v, t * 1000, 8);
        const last = detector.lastBeatTime;
        for (let i = 0; i < 24; i++) {
            // A weak bump at the expected time must not produce a beat.
            const v = 0.04 * Math.exp(-((i - 6) ** 2) / 3);
            detector.process(v, 2400 + 1000 * i / 30, 8);
        }
        check('predicted timing alone cannot fill in a missing pulse', detector.lastBeatTime === last);
        detector.reset();
        detector.process(-0.15, 0, 8);
        detector.process(0.35, 30, 8);
        detector.process(null, 60, 8);
        check('contact loss cancels pending peaks', !detector.process(-0.2, 90, 8).isBeat);
    }

    section('Compare original and reanalysed recordings');
    {
        const test = loadApp(script);
        const ctx = test.context;
        const state = test.AppState;
        const button = ctx.document.getElementById('reanalyseBtn');
        const recording = {
            id: 42, v: 5, duration: 12.8, timestamp: new Date().toISOString(), avgBpm: 0,
            samples: varyingPeaks(30).map(({ t, v }, i) =>
                ({ t, v, bpm: 0, threshold: 0.2, beat: i === 0 }))
        };
        const original = JSON.stringify(recording);
        await ctx.openReview(recording);
        ctx.document.getElementById('historySlider').oninput({ target: { value: 175 } });
        check('saved view uses the original flags', state.reviewData[0].beat && !state.reviewData[174].beat);
        button.onclick();
        check('reanalysis replaces markers and calculates rates at the same position',
            state.reviewOffset === 175 && !state.reviewData[0].beat && state.reviewData[174].beat &&
            Math.abs(state.reviewData[174].bpm - 75) <= 4);
        check('reanalysis does not modify the source or write a new recording',
            JSON.stringify(recording) === original && !ctx.localStorage.getItem(test.CONSTANTS.STORAGE.KEY));
        button.onclick();
        check('show saved restores original markers and rate',
            state.reviewData[0].beat && !state.reviewData[174].beat && state.reviewData[174].bpm === 0);
        await ctx.openReview({ ...recording, v: 4 });
        check('older waveforms use current analysis automatically',
            state.reviewData[174].beat &&
            ctx.document.getElementById('reviewAnalysis').classList.contains('hidden'));
    }

    section('No pulse, loss of contact and camera artefacts');
    for (const fps of [15, 30, 60]) {
        const backgrounds = {
            flat: () => 98,
            noise: (t, noise) => 98 + 2 * noise,
            drift: (t, noise) => 98 + 2 * Math.sin(t) + 0.3 * noise,
            flicker: (t, noise) => 98 + 3 * Math.sin(2 * Math.PI * 6.3 * t) + 0.3 * noise,
            spikes: t => 98 + (t % 3 < 0.05 ? 9 : 0)
        };
        for (const [kind, background] of Object.entries(backgrounds)) {
            const app = loadApp(script);
            app.Config.useFFT = true;
            const points = measure(app, fps, () => 0, { background, seed: 109 });
            const phantom = points.find(r => r.bpm);
            check(`${kind} at ${fps}fps produces no readout`, !phantom, JSON.stringify(phantom));
        }
    }

    const app = loadApp(script);
    const camera = cameraFrames();
    const tracker = vm.runInContext('PulseTracker', app.context);
    app.Config.useFFT = true;
    measure(app, 30, () => 75, { duration: 10 });
    check('had a rate before loss of contact', Math.abs(tracker.bpm - 75) <= 4);
    for (const [reason, rgb] of [
        ['cover', [100, 100, 100]], ['bright', [255, 255, 255]], ['dark', [0, 0, 0]]
    ]) {
        camera.paint(...rgb);
        const frame = app.SignalProcessor.processFrame({}, camera);
        const reading = tracker.process(frame.signal, 10);
        check('clears on ' + reason, frame.reason === reason && frame.signal === null &&
            reading.bpm === 0 && !app.FFTAnalyzer.buffer.length && !app.BeatDetector.detectedBeats.length);
    }
    camera.paint(50);
    app.SignalProcessor.processFrame({}, camera);
    camera.paint(105);
    check('rejects abrupt exposure steps',
        app.SignalProcessor.processFrame({}, camera).reason === 'motion');

    measure(app, 30, () => 75, { duration: 10 });
    for (let i = 0; i < 60; i++) tracker.process(0, 10 + i / 30);
    check('flat signal clears a previously valid reading within two seconds', tracker.bpm === 0);
    measure(app, 30, () => 75, { duration: 10 });
    check('one new frame after a gap cannot reuse the previous rate',
        tracker.process(0.3, 12).bpm === 0 && app.FFTAnalyzer.buffer.length === 1);
    tracker.process(0.4, 12);
    check('duplicate camera timestamp ignored', app.FFTAnalyzer.buffer.length === 1);

    section('Camera lifecycle, raw samples and review');
    const live = loadApp(script);
    const ctx = live.context;
    const el = id => ctx.document.getElementById(id);
    const video = el('videoElement');
    const { Camera, Storage, previewCtx } = vm.runInContext('({ Camera, Storage, previewCtx })', ctx);
    const pixels = cameraFrames();
    let stopped = 0, callback, cancelled = false;
    const track = {
        getCapabilities: () => ({ torch: true }),
        getSettings: () => ({ width: 320, height: 240, frameRate: 30 }),
        applyConstraints: async () => { throw new Error('No torch'); },
        stop: () => { stopped++; }
    };
    ctx.navigator.mediaDevices = {
        getUserMedia: async () => ({ getVideoTracks: () => [track], getTracks: () => [track] })
    };
    video.requestVideoFrameCallback = cb => { callback = cb; return 42; };
    video.cancelVideoFrameCallback = id => { cancelled = id === 42; };
    await el('measureBtn').onclick();
    check('torch constraint failure keeps camera usable and warns',
        Camera.ready && !el('torchWarning').classList.contains('hidden'));
    // Provide the rendered frame through the real callback, twice each, like
    // a browser that presents a duplicated timestamp.
    previewCtx.getImageData = pixels.getImageData;
    for (let i = 0; i < 300; i++) {
        const t = i / 30;
        pixels.paint(105 + Math.sin(2 * Math.PI * 1.25 * t) * 3);
        callback(t * 1000, { mediaTime: t });
        callback(t * 1000 + 5, { mediaTime: t });
    }
    check('exactly one point per distinct video frame',
        live.AppState.recording.length === 300, String(live.AppState.recording.length));
    check('valid camera readout', Math.abs(Number(el('bpmDisplay').textContent) - 75) <= 4,
        el('bpmDisplay').textContent);
    await ctx.loop(10500);
    check('stalled feed clears screen without waiting for another frame',
        el('bpmDisplay').textContent === '--' && live.AppState.recording.at(-1).val === null);
    await el('measureBtn').onclick();
    const saved = Storage.loadAll()[0];
    check('stop cancels video callbacks and releases camera', stopped === 1 && cancelled && !Camera.ready);
    check('save excludes missing BPM from average', saved && Math.abs(saved.avgBpm - 75) <= 4);
    live.Config.useFFT = !live.Config.useFFT;
    await ctx.openReview(saved);
    check('no stale BPM at a saved gap', el('bpmDisplay').textContent === '--');
    el('historySlider').oninput({ target: { value: 260 } });
    check('scrubbing reproduces the live reading after a settings change',
        Number(el('bpmDisplay').textContent) === live.AppState.recording[259].bpm);
    el('historySlider').oninput({ target: { value: 1 } });
    check('scrubbing to warmup clears the readout', el('bpmDisplay').textContent === '--');
    await el('backToLiveBtn').onclick();

    const old = {
        id: 83, v: 4, duration: 10, avgBpm: 75, timestamp: new Date().toISOString(),
        samples: Array.from({ length: 300 }, (_, i) => ({ t: i / 30, v: 0.4 * Math.sin(i * Math.PI / 12) }))
    };
    ctx.localStorage.setItem(live.CONSTANTS.STORAGE.KEY, JSON.stringify([old, saved]));
    check('version 4 and 5 history coexist', Storage.loadAll().length === 2);
    await ctx.openReview(old);
    check('legacy waveform is replayed', Math.abs(Number(el('bpmDisplay').textContent) - 75) <= 4);
    await el('simulateBtn').onclick();
    for (let i = 0; i < 200; i++) await ctx.loop(i * 1000 / 30);
    check('demo displays a rate', Number(el('bpmDisplay').textContent) > 0);
    await el('simulateBtn').onclick();
    check('demo never saved', Storage.loadAll().length === 2 && !live.AppState.recording.length);

    video.play = async () => { throw new Error('Playback unavailable'); };
    await el('measureBtn').onclick();
    check('failed playback releases the camera and leaves a retry button',
        live.AppState.mode === 'idle' && stopped === 2 && !Camera.stream &&
        !el('measureBtn').disabled && !el('cameraError').classList.contains('hidden'));

    section('Interface wiring and offline cache');
    const fs = require('fs');
    const path = require('path');
    const sourceDir = path.dirname(script);
    const html = fs.readFileSync(path.join(sourceDir, 'index.html'), 'utf8');
    const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g), m => m[1]);
    const references = [
        ...Array.from(fs.readFileSync(script, 'utf8').matchAll(/getElementById\('([^']+)'\)/g), m => m[1]),
        ...Array.from(html.matchAll(/(?:for|aria-controls|href)="#?([\w-]+)"/g), m => m[1])
    ];
    check('markup has unique IDs and matching controls',
        ids.length === new Set(ids).size && references.every(id => ids.includes(id)),
        references.filter(id => !ids.includes(id)).join(', '));

    const sw = fs.readFileSync(path.join(sourceDir, 'sw.js'), 'utf8');
    const handlers = {};
    const cache = { deleted: [], assets: [] };
    vm.runInNewContext(sw, {
        self: {
            addEventListener: (name, fn) => { handlers[name] = fn; },
            skipWaiting() {},
            clients: { claim() {} }
        },
        caches: {
            open: async name => {
                cache.name = name;
                return { addAll: assets => { cache.assets = assets; } };
            },
            keys: async () => ['pulse-v12', cache.name, 'another-app-v1'],
            delete: async name => { cache.deleted.push(name); }
        }
    });
    for (const name of ['install', 'activate']) {
        let work;
        handlers[name]({ waitUntil: promise => { work = promise; } });
        await work;
    }
    check('offline cache includes app shell, CSS and matching version',
        cache.name === vm.runInContext('APP_CACHE', ctx) &&
        ['./', './index.html', './style.css', './script.js', './icon.svg', './manifest.json']
            .every(asset => cache.assets.includes(asset) && fs.existsSync(path.join(sourceDir, asset))));
    check('upgrade preserves unrelated caches', cache.deleted.join() === 'pulse-v12');

    const fallback = loadApp(script);
    const fallbackVideo = fallback.context.document.getElementById('videoElement');
    fallback.context.navigator.mediaDevices = ctx.navigator.mediaDevices;
    fallbackVideo.readyState = 2;
    let frames = 0;
    fallbackVideo.getVideoPlaybackQuality = () => ({ totalVideoFrames: frames });
    await fallback.context.setMode('camera');
    fallback.Config.autoStopSeconds = 2;
    for (let i = 0; i < 120; i++) {
        frames = Math.floor(i / 8) + 1;
        fallbackVideo.currentTime = i / 120;
        await fallback.context.loop(i / 120 * 1000);
    }
    check('fallback samples 15 distinct camera frames on a 120 Hz display',
        fallback.AppState.recording.length === 15);
    await fallback.context.loop(2100);
    check('auto-stop works even when frames stop arriving',
        fallback.AppState.mode === 'idle' && !fallbackVideo.srcObject);
    check('empty captures do not displace saved recordings',
        !fallback.context.localStorage.getItem(fallback.CONSTANTS.STORAGE.KEY));
};
