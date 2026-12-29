// ============================================================================
// CONSTANTS & CONFIG
// ============================================================================
const CONSTANTS = {
    VERSION: 5,
    
    SIGNAL: {
        WARMUP_SECONDS: 0.65,
        MAX_GAP_MS: 400,
        MIN_BRIGHTNESS: 4,
        NORMALIZATION_WINDOW: 120,
        GAIN_SMOOTHING: 0.95,
        TARGET_GAIN_RANGE: 0.7,
        SIGNAL_CLAMP_MIN: -0.6,
        SIGNAL_CLAMP_MAX: 0.6,
        SATURATION_THRESHOLD: 250
    },
    
    BEAT_DETECTION: {
        MIN_AMPLITUDE: 0.15,
        // Running-max decay per second (equivalent to the old 0.99/frame at
        // 30fps). Applied time-based so the threshold behaves identically at
        // 15, 30 or 60fps.
        DECAY_PER_SECOND: 0.74,
        THRESHOLD_MULTIPLIER: 0.45,
        BASE_THRESHOLD: 0.05,
        TIMING_TOLERANCE: 0.25,
        LOCAL_RISE_FRACTION: 0.55,
        CONFIRM_FALL_FRACTION: 0.085,
        MAX_CONFIRM_MS: 200,
        REFRACTORY_PERIOD_MS: 250,
        REFRACTORY_MIN_MS: 200,
        REFRACTORY_MAX_MS: 1000,
        // Fraction of the current beat interval used as the refractory period.
        // MUST stay below 0.5: when the heart rate doubles faster than the
        // displayed BPM tracks it (e.g. 75 -> 200), every other beat lands
        // inside the refractory window and the detector locks onto half the
        // real rate. With factor f, that lock keeps refractory = f * 2 *
        // trueInterval, so only f < 0.5 lets the true rate break back in.
        REFRACTORY_FACTOR: 0.45
    },
    
    BPM: {
        DEFAULT_WINDOW: 8,
        SMOOTHING: 0.7,
        MS_PER_MINUTE: 60000
    },
    
    SIMULATION: {
        DEFAULT_BPM: 75,
        GAUSSIAN_QRS: { amplitude: 1.0, center: 0.2, width: 0.08 },
        // Secondary (dicrotic-like) wave, centered inside the refractory
        // window (center < REFRACTORY_FACTOR) like a real PPG notch — also
        // exercises the detector's double-count rejection.
        GAUSSIAN_DICROTIC: { amplitude: 0.3, center: 0.35, width: 0.12 },
        SIGNAL_SCALE: 0.05,
        // Real-world imperfections, as fractions of the QRS amplitude:
        HRV_JITTER: 0.04,             // per-beat interval variation (±4%)
        AMPLITUDE_JITTER: 0.15,       // per-beat amplitude variation (±15%)
        NOISE_AMPLITUDE: 0.05,        // white sensor noise
        BASELINE_WANDER_AMPLITUDE: 0.2, // slow respiratory-like drift
        BASELINE_WANDER_HZ: 0.25,     // ~15 breaths/min
        ARTIFACTS_PER_SECOND: 0.05,   // rare motion-artifact spikes
        ARTIFACT_AMPLITUDE: 1.2
    },
    
    STORAGE: {
        KEY: 'hr_records',
        SETTINGS_KEY: 'pulse_settings',
        QUOTA_CRITICAL: 0.95,
        MIN_SAVE_SECONDS: 1,
        DELETE_BATCH_SIZE: 10,
        MAX_STORAGE_MB: 5
    },
    
    CAMERA: {
        PREVIEW_SIZE: 30
    },

    FILTER: {
        HP_CUTOFF_HZ: 0.5,
        LP_CUTOFF_HZ: 4.0
    },

    FFT: {
        BUFFER_SIZE: 256,        // Uniform samples *after* interpolation
        WINDOW_MS: 5000,
        MIN_WINDOW_MS: 2600,
        UPDATE_MS: 200,
        MIN_BPM: 30,
        MAX_BPM: 240,
        // Minimum in-band spectral peak-to-mean ratio for the FFT estimate.
        MIN_PEAK_RATIO: 4
    },

    // Heuristics for the synthetic and camera-frame regression scenarios.
    QUALITY: {
        SHORT_WINDOW_SECONDS: 2.8,
        UPSTROKE_SECONDS: 0.15,
        MIN_CYCLES: 2.45,
        SPARSE_FRAMES_PER_CYCLE: 6,
        MIN_CORRELATION: 0.68,
        SPARSE_MIN_CORRELATION: 0.44,
        MIN_TONE_POWER: 0.48,
        SPARSE_MIN_TONE_POWER: 0.38,
        RATE_TOLERANCE: 0.035,
        RECHECK_TOLERANCE: 0.08
    },

    DISPLAY: {
        WINDOW_SECONDS: 10,
        HISTORY_SECONDS: 30
    }
};

// Must match CACHE_NAME in sw.js — used for the version display in Settings.
const APP_CACHE = 'pulse-v14';

const Config = {
    showPreview: true,
    autoStopSeconds: 0,
    autoSave: true,
    useFFT: false,
    bpmCalculationWindow: CONSTANTS.BPM.DEFAULT_WINDOW,
    maxRecords: 50,
    
    load() {
        const saved = localStorage.getItem(CONSTANTS.STORAGE.SETTINGS_KEY);
        if (saved) {
            try {
                Object.assign(this, JSON.parse(saved));
            } catch(e) {
                console.error('Failed to load settings', e);
            }
        }
    },
    
    save() {
        const data = {
            showPreview: this.showPreview,
            autoStopSeconds: this.autoStopSeconds,
            bpmCalculationWindow: this.bpmCalculationWindow,
            autoSave: this.autoSave,
            useFFT: this.useFFT,
            maxRecords: this.maxRecords
        };
        localStorage.setItem(CONSTANTS.STORAGE.SETTINGS_KEY, JSON.stringify(data));
    }
};

const DOM = {
    meter: document.getElementById('meter'),
    cameraError: document.getElementById('cameraError'),
    captureControls: document.getElementById('captureControls'),
    measureBtn: document.getElementById('measureBtn'),
    measureIcon: document.getElementById('measureIcon'),
    deleteOldestLabel: document.getElementById('deleteOldestLabel'),
    measureLabel: document.getElementById('measureLabel'),
    demoLabel: document.getElementById('demoLabel'),
    timerDisplay: document.getElementById('timerDisplay'),
    signalStatus: document.getElementById('signalStatus'),
    minBpmDisplay: document.getElementById('minBpmDisplay'),
    avgBpmDisplay: document.getElementById('avgBpmDisplay'),
    maxBpmDisplay: document.getElementById('maxBpmDisplay'),
    simControls: document.getElementById('simControls'),
    windowSelect: document.getElementById('windowSelect'),
    expandBtn: document.getElementById('expandBtn'),
    expandIcon: document.getElementById('expandIcon'),
    canvasContainer: document.getElementById('canvasContainer'),
    video: document.getElementById('videoElement'),
    ppgCanvas: document.getElementById('ppgCanvas'),
    previewCanvas: document.getElementById('previewCanvas'),
    bpmDisplay: document.getElementById('bpmDisplay'),
    modeBadge: document.getElementById('modeBadge'),
    saturationWarning: document.getElementById('saturationWarning'),
    torchWarning: document.getElementById('torchWarning'),
    instructionOverlay: document.getElementById('instructionOverlay'),
    reviewControls: document.getElementById('reviewControls'),
    reviewAnalysis: document.getElementById('reviewAnalysis'),
    analysisLabel: document.getElementById('analysisLabel'),
    reanalyseBtn: document.getElementById('reanalyseBtn'),
    reviewTimeDisplay: document.getElementById('reviewTimeDisplay'),
    historySlider: document.getElementById('historySlider'),
    
    tabHistory: document.getElementById('tabHistory'),
    tabSettings: document.getElementById('tabSettings'),
    contentHistory: document.getElementById('contentHistory'),
    contentSettings: document.getElementById('contentSettings'),

    simulateBtn: document.getElementById('simulateBtn'),
    saveBtn: document.getElementById('saveBtn'),
    backToLiveBtn: document.getElementById('backToLiveBtn'),
    exportImgBtn: document.getElementById('exportImgBtn'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    deleteOldestBtn: document.getElementById('deleteOldestBtn'),
    
    bpmSlider: document.getElementById('bpmSlider'),
    targetBpmValue: document.getElementById('targetBpmValue'),
    savedList: document.getElementById('savedList'),
    
    settingPreview: document.getElementById('settingPreview'),
    settingAutoStop: document.getElementById('settingAutoStop'),
    settingAutoSave: document.getElementById('settingAutoSave'),
    settingUseFFT: document.getElementById('settingUseFFT'),
    settingBpmWindow: document.getElementById('settingBpmWindow'),
    settingMaxRecords: document.getElementById('settingMaxRecords'),
    
    statRes: document.getElementById('statRes'),
    statFps: document.getElementById('statFps'),
    statExp: document.getElementById('statExp'),
    statIso: document.getElementById('statIso'),
    
    storageInfo: document.getElementById('storageInfo'),
    storageBar: document.getElementById('storageBar'),
    recordCount: document.getElementById('recordCount'),
    emptyState: document.getElementById('emptyState')
};

const ppgCtx = DOM.ppgCanvas.getContext('2d', { alpha: false });
const previewCtx = DOM.previewCanvas.getContext('2d', { willReadFrequently: true });

let animationFrameId = null;
// Bumped whenever the running loop chain is cancelled. A loop invocation that
// was suspended at an await (e.g. auto-stop's setMode) when the cancel
// happened sees the mismatch on resume and does not re-arm, so a chain
// restarted by visibilitychange can never end up doubled.
let loopGeneration = 0;

// ============================================================================
// APP STATE
// ============================================================================
const AppState = {
    mode: 'idle',
    totalTime: 0,
    lastTime: null,
    simBpm: CONSTANTS.SIMULATION.DEFAULT_BPM,
    history: [],          // trimmed display buffer (last HISTORY_SECONDS only)
    recording: [],        // full-resolution capture buffer — what gets saved
    savedCurrent: null,  // ID of the saved capture, or null
    reviewRecording: null,
    reviewData: null,
    reviewOffset: 0,
    windowSeconds: CONSTANTS.DISPLAY.WINDOW_SECONDS,
    status: '',
    stats: null,

    addHistoryPoint(time, val, threshold, isBeat, bpm) {
        // One shared point object goes into both buffers: the display buffer is
        // trimmed to a sliding window, but the recording buffer keeps every
        // sample so saved recordings aren't silently truncated to what's on
        // screen.
        const point = { time, val, threshold, beat: isBeat, bpm };
        this.history.push(point);
        const cutoff = time - CONSTANTS.DISPLAY.HISTORY_SECONDS;
        while (this.history.length > 1 && this.history[0].time < cutoff) {
            this.history.shift();
        }
        this.recording.push(point);
        this.stats.add(bpm);
    },

    clearHistory() {
        this.status = '';
        this.stats = new SessionStats();
        this.history = [];
        this.recording = [];
        this.savedCurrent = null;
        this.totalTime = 0;
        this.lastTime = null;
    }
};

// ============================================================================
// CAMERA MODULE
// ============================================================================
const Camera = {
    stream: null,
    torchSupported: false,
    ready: false,
    callback: null,

    async start() {
        try {
            if (!navigator.mediaDevices?.getUserMedia) {
                throw new Error('Open Pulse over HTTPS in a browser with camera support.');
            }
            this.stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'environment',
                    width: { ideal: 320 },
                    height: { ideal: 240 },
                    frameRate: { ideal: 60 }
                }
            });
            DOM.video.srcObject = this.stream;
            await DOM.video.play();
            const track = this.stream.getVideoTracks()[0];
            this.torchSupported = !!track.getCapabilities?.().torch;
            if (this.torchSupported) {
                try {
                    await track.applyConstraints({ advanced: [{ torch: true }] });
                    this.torchSupported = track.getSettings().torch !== false;
                } catch {
                    // Some devices advertise torch but reject the constraint.
                    this.torchSupported = false;
                }
            }
            DOM.torchWarning.classList.toggle('hidden', this.torchSupported);
            track.addEventListener?.('ended', () => {
                if (this.stream?.getVideoTracks()[0] !== track) return;
                UI.cameraError('The camera disconnected. Start again to reconnect.');
                setMode('idle');
            });
            return track;
        } catch (err) {
            this.stop();
            UI.cameraError(err.name === 'NotAllowedError'
                ? 'Allow camera access in your browser settings, then try again.'
                : 'Camera unavailable. ' + err.message);
            return null;
        }
    },

    beginSampling() {
        this.ready = true;
        this.startTime = performance.now();
        this.lastArrival = this.startTime;
        this.lastMediaTime = null;
        this.lastFrameNumber = null;
        this.stalled = false;
        if (!DOM.video.requestVideoFrameCallback) return;

        // Use the camera's clock, not the screen refresh rate. A 15 FPS camera
        // on a 120 Hz phone must not feed eight copies of each frame to the DSP.
        const stream = this.stream;
        const next = (now, metadata) => {
            if (!this.ready || this.stream !== stream) return;
            this.sample(now, metadata.mediaTime);
            if (this.ready) this.callback = DOM.video.requestVideoFrameCallback(next);
        };
        this.callback = DOM.video.requestVideoFrameCallback(next);
    },

    tick(now) {
        if (!this.ready) return;
        if (!DOM.video.requestVideoFrameCallback && DOM.video.readyState >= 2) {
            const video = DOM.video;
            const frames = video.getVideoPlaybackQuality?.().totalVideoFrames ||
                video.webkitDecodedFrameCount;
            if (!frames || frames !== this.lastFrameNumber) {
                this.lastFrameNumber = frames;
                this.sample(now, video.currentTime);
            }
        }

        // A stalled stream produces no callbacks. Clear the readout even if
        // there is no next frame to trigger a gap check.
        if (this.stalled && this.elapsed(now) - AppState.totalTime >= 1) {
            recordSample(null, this.elapsed(now), 'stalled');
        } else if (!this.stalled && now - this.lastArrival > CONSTANTS.SIGNAL.MAX_GAP_MS) {
            this.stalled = true;
            SignalProcessor.resetExposure();
            recordSample(null, Math.max(this.elapsed(now), AppState.totalTime + 0.001), 'stalled');
        }
    },

    elapsed(now) {
        return Math.max(0, (now - this.startTime) / 1000);
    },

    sample(now, mediaTime) {
        if (!Number.isFinite(mediaTime) || mediaTime === this.lastMediaTime) return;
        const delta = mediaTime - this.lastMediaTime;
        const gap = this.lastMediaTime === null || this.stalled || delta < 0 ||
            delta * 1000 > CONSTANTS.SIGNAL.MAX_GAP_MS ||
            now - this.lastArrival > CONSTANTS.SIGNAL.MAX_GAP_MS;
        if (gap) SignalProcessor.resetExposure();
        const seconds = gap ? Math.max(this.elapsed(now), AppState.totalTime + 0.001)
            : AppState.totalTime + delta;
        this.lastMediaTime = mediaTime;
        this.lastArrival = now;
        this.stalled = false;
        try {
            const frame = SignalProcessor.processFrame(DOM.video, previewCtx, gap ? 1 / 30 : delta);
            recordSample(frame.signal, seconds, frame.reason);
        } catch (error) {
            this.ready = false;
            UI.cameraError('Camera interrupted. Start again to retry.');
            console.error(error);
            setMode('idle');
        }
    },

    getStats(track) {
        const s = track.getSettings?.() || {};
        return {
            resolution: s.width && s.height ? `${s.width}×${s.height}` : '--',
            fps: s.frameRate ? s.frameRate.toFixed(1) : '--',
            exposure: s.exposureCompensation ?? s.exposureMode ?? '--',
            iso: s.iso ?? '--'
        };
    },

    stop() {
        this.ready = false;
        if (this.callback !== null) DOM.video.cancelVideoFrameCallback?.(this.callback);
        this.callback = null;
        if (this.stream) {
            const stream = this.stream;
            this.stream = null;
            // Releasing the camera also releases its torch. Avoid waiting on
            // a second constraint request while the track is shutting down.
            stream.getTracks().forEach(t => t.stop());
            this.torchSupported = false;
        }
        DOM.video.srcObject = null;
    }
};

// ============================================================================
// WAKE LOCK
// ============================================================================
const WakeLock = {
    lock: null,
    
    async acquire() {
        if ('wakeLock' in navigator && !this.lock) {
            try {
                this.lock = await navigator.wakeLock.request('screen');
                this.lock.addEventListener('release', () => { this.lock = null; });
                return true;
            } catch (err) {
                console.warn('Wake Lock error', err);
            }
        }
        return false;
    },
    
    async release() {
        if (this.lock) {
            try { await this.lock.release(); } 
            catch(e) { console.warn('Wake Lock release error', e); }
            this.lock = null;
        }
    }
};

// ============================================================================
// SIGNAL PROCESSING
// ============================================================================
const SignalProcessor = {
    recentValues: [],
    currentGain: 1.0,
    signalMean: 0,
    warmup: 0,
    previousGreen: null,
    simState: null,

    reset() {
        this.resetExposure();
        this.resetSimulation();
    },

    resetExposure() {
        this.recentValues = [];
        this.currentGain = 1;
        this.signalMean = 0;
        this.previousGreen = null;
        this.warmup = 0;
    },

    resetSimulation() {
        this.simState = {
            beatPhase: 0,       // seconds into the current beat
            beatDuration: 0,    // 0 = pick a fresh beat on the next sample
            beatAmplitude: 1,
            wanderPhase: Math.random() * 2 * Math.PI
        };
    },
    
    normalize(val) {
        this.recentValues.push(val);
        if (this.recentValues.length > CONSTANTS.SIGNAL.NORMALIZATION_WINDOW) {
            this.recentValues.shift();
        }
        
        let min = -0.01, max = 0.01;
        for (let v of this.recentValues) {
            if (v < min) min = v;
            if (v > max) max = v;
        }
        
        const targetGain = CONSTANTS.SIGNAL.TARGET_GAIN_RANGE / ((max - min) || 0.1);
        this.currentGain = (this.currentGain * CONSTANTS.SIGNAL.GAIN_SMOOTHING) + 
                          (targetGain * (1 - CONSTANTS.SIGNAL.GAIN_SMOOTHING));
        
        const normalized = val * this.currentGain;
        return Math.max(CONSTANTS.SIGNAL.SIGNAL_CLAMP_MIN, 
                       Math.min(CONSTANTS.SIGNAL.SIGNAL_CLAMP_MAX, normalized));
    },
    
    processFrame(videoElement, offscreenContext, dt = 1 / 30) {
        const size = CONSTANTS.CAMERA.PREVIEW_SIZE;
        offscreenContext.drawImage(videoElement, 0, 0, size, size);
        const pixels = offscreenContext.getImageData(0, 0, size, size).data;

        let red = 0, green = 0, blue = 0, clipped = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            red += pixels[i];
            green += pixels[i + 1];
            blue += pixels[i + 2];
            if (pixels[i + 1] >= CONSTANTS.SIGNAL.SATURATION_THRESHOLD) clipped++;
        }
        const n = pixels.length / 4;
        red /= n;
        green /= n;
        blue /= n;

        // Check the image BEFORE automatic gain can amplify noise into peaks.
        // A covered rear lens normally looks warm. Saturated red is common
        // with the torch on, so only check clipping in the measured channel.
        let reason = '';
        if (clipped > n * 0.5) reason = 'bright';
        else if (green < CONSTANTS.SIGNAL.MIN_BRIGHTNESS) reason = 'dark';
        else if (red < green * 1.04 || red < blue * 1.04) reason = 'cover';
        else if (this.previousGreen !== null &&
            Math.abs(green - this.previousGreen) > Math.max(10, this.previousGreen * 0.18)) {
            reason = 'motion';
        }

        if (reason) {
            this.resetExposure();
            return { signal: null, reason };
        }

        this.previousGreen = green;
        if (this.warmup < CONSTANTS.SIGNAL.WARMUP_SECONDS) {
            this.warmup += dt;
            this.signalMean = green;
            return { signal: null, reason: 'adjusting' };
        }

        // Keep the baseline time constant independent of the actual camera FPS.
        this.signalMean += (green - this.signalMean) * (1 - Math.exp(-dt / 0.55));
        return { signal: this.normalize(this.signalMean - green) };
    },

    // Synthesizes a PPG-like waveform with real-world imperfections: per-beat
    // interval jitter (HRV), per-beat amplitude variation, slow baseline
    // wander, white noise and occasional motion-artifact spikes. dt is the
    // elapsed time since the previous sample, in seconds.
    generateSimulation(dt, targetBpm) {
        const SIM = CONSTANTS.SIMULATION;
        if (!this.simState) this.resetSimulation();
        const st = this.simState;

        if (st.beatDuration <= 0) this.startSimulationBeat(targetBpm);
        st.beatPhase += dt;
        while (st.beatPhase >= st.beatDuration) {
            st.beatPhase -= st.beatDuration;
            this.startSimulationBeat(targetBpm);
        }

        const t = st.beatPhase / st.beatDuration;
        const gaussian = ({ amplitude, center, width }) =>
            amplitude * Math.exp(-Math.pow(t - center, 2) / (2 * width * width));

        let signal = st.beatAmplitude *
            (gaussian(SIM.GAUSSIAN_QRS) + gaussian(SIM.GAUSSIAN_DICROTIC));

        st.wanderPhase += dt * 2 * Math.PI * SIM.BASELINE_WANDER_HZ;
        signal += Math.sin(st.wanderPhase) * SIM.BASELINE_WANDER_AMPLITUDE;
        signal += (Math.random() * 2 - 1) * SIM.NOISE_AMPLITUDE;
        if (Math.random() < SIM.ARTIFACTS_PER_SECOND * dt) {
            signal += (Math.random() * 2 - 1) * SIM.ARTIFACT_AMPLITUDE;
        }

        return this.normalize(signal * SIM.SIGNAL_SCALE);
    },

    // BPM slider changes take effect here, at the beat boundary, so there is
    // no mid-cycle phase jump in the waveform.
    startSimulationBeat(targetBpm) {
        const SIM = CONSTANTS.SIMULATION;
        this.simState.beatDuration =
            (60 / targetBpm) * (1 + (Math.random() * 2 - 1) * SIM.HRV_JITTER);
        this.simState.beatAmplitude =
            1 + (Math.random() * 2 - 1) * SIM.AMPLITUDE_JITTER;
    }
};

// ============================================================================
// BANDPASS FILTER
// ============================================================================
const BandpassFilter = {
    hp_prev_x: 0,
    hp_prev_y: 0,
    lp_prev_y: 0,

    reset() {
        this.hp_prev_x = 0;
        this.hp_prev_y = 0;
        this.lp_prev_y = 0;
    },

    process(x, dt) {
        const dt_s = Math.max(0.001, Math.min(dt, 0.1));

        // First-order high-pass: removes DC drift and baseline wander
        const hp_rc = 1 / (2 * Math.PI * CONSTANTS.FILTER.HP_CUTOFF_HZ);
        const hp_alpha = hp_rc / (hp_rc + dt_s);
        const hp_y = hp_alpha * (this.hp_prev_y + x - this.hp_prev_x);
        this.hp_prev_x = x;
        this.hp_prev_y = hp_y;

        // First-order low-pass: removes motion noise and high-frequency artifacts
        const lp_rc = 1 / (2 * Math.PI * CONSTANTS.FILTER.LP_CUTOFF_HZ);
        const lp_alpha = dt_s / (lp_rc + dt_s);
        const lp_y = lp_alpha * hp_y + (1 - lp_alpha) * this.lp_prev_y;
        this.lp_prev_y = lp_y;

        return lp_y;
    }
};

// ============================================================================
// FFT + FFT ANALYZER
// ============================================================================

// Radix-2 Cooley-Tukey FFT. Applies a Hann window then returns the first N/2
// magnitude bins. N must be a power of two.
function fftMagnitude(signal) {
    const N = signal.length;
    const real = new Float32Array(N);
    const imag = new Float32Array(N);

    // Copy with Hann window applied
    for (let i = 0; i < N; i++) {
        const w = 0.5 * (1 - Math.cos(2 * Math.PI * i / (N - 1)));
        real[i] = signal[i] * w;
    }

    // Bit-reversal permutation
    for (let i = 1, j = 0; i < N; i++) {
        let bit = N >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
            [real[i], real[j]] = [real[j], real[i]];
        }
    }

    // Butterfly passes
    for (let len = 2; len <= N; len <<= 1) {
        const ang = -2 * Math.PI / len;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        for (let i = 0; i < N; i += len) {
            let wR = 1, wI = 0;
            for (let j = 0; j < (len >> 1); j++) {
                const uR = real[i + j], uI = imag[i + j];
                const xR = real[i + j + (len >> 1)], xI = imag[i + j + (len >> 1)];
                const vR = wR * xR - wI * xI;
                const vI = wR * xI + wI * xR;
                real[i + j]              = uR + vR;
                imag[i + j]              = uI + vI;
                real[i + j + (len >> 1)] = uR - vR;
                imag[i + j + (len >> 1)] = uI - vI;
                const newWR = wR * cosA - wI * sinA;
                wI = wR * sinA + wI * cosA;
                wR = newWR;
            }
        }
    }

    // Magnitudes for positive frequencies only
    const mags = new Float32Array(N >> 1);
    for (let i = 0; i < (N >> 1); i++) {
        mags[i] = Math.sqrt(real[i] * real[i] + imag[i] * imag[i]);
    }
    return mags;
}

const FFTAnalyzer = {
    buffer: [],
    timestamps: [],

    reset() {
        this.buffer = [];
        this.timestamps = [];
    },

    addSample(val, timestampMs) {
        const last = this.timestamps.at(-1);
        if (timestampMs <= last) return;
        if (timestampMs - last > CONSTANTS.SIGNAL.MAX_GAP_MS) this.reset();
        this.buffer.push(val);
        this.timestamps.push(timestampMs);
        while (timestampMs - this.timestamps[0] > CONSTANTS.FFT.WINDOW_MS) {
            this.buffer.shift();
            this.timestamps.shift();
        }
    },

    // Camera frames need not arrive at even intervals. Use the same uniformly
    // spaced, centred window for periodicity and the optional spectrum.
    window() {
        const times = this.timestamps;
        const spanMs = times.at(-1) - times[0];
        if (times.length < 2 || spanMs < CONSTANTS.FFT.MIN_WINDOW_MS) return null;
        const n = CONSTANTS.FFT.BUFFER_SIZE;
        const values = new Float32Array(n);
        const step = spanMs / (n - 1);
        let mean = 0;
        for (let i = 0, j = 1; i < n; i++) {
            const t = times[0] + i * step;
            while (j < times.length - 1 && times[j] < t) j++;
            const ratio = (t - times[j - 1]) / (times[j] - times[j - 1]);
            values[i] = this.buffer[j - 1] + ratio * (this.buffer[j] - this.buffer[j - 1]);
            mean += values[i] / n;
        }
        for (let i = 0; i < n; i++) values[i] -= mean;
        return { values, sampleRate: 1000 / step, inputRate: (times.length - 1) * 1000 / spanMs };
    },

    computeBPM(window = this.window()) {
        if (!window) return 0;
        const N = window.values.length;
        const { sampleRate } = window;

        const mags = fftMagnitude(window.values);

        const minBin = Math.ceil(CONSTANTS.FFT.MIN_BPM / 60 * N / sampleRate);
        const maxBin = Math.min(Math.floor(CONSTANTS.FFT.MAX_BPM / 60 * N / sampleRate), (N >> 1) - 1);

        let peakBin = minBin, peakMag = 0, bandSum = 0;
        for (let i = minBin; i <= maxBin; i++) {
            bandSum += mags[i];
            if (mags[i] > peakMag) { peakMag = mags[i]; peakBin = i; }
        }

        // A broad, low-contrast spectrum cannot support a precise rate.
        const meanMag = bandSum / (maxBin - minBin + 1);
        if (peakMag <= 0 || peakMag < meanMag * CONSTANTS.FFT.MIN_PEAK_RATIO) return 0;

        // Parabolic interpolation for sub-bin frequency accuracy
        let trueBin = peakBin;
        if (peakBin > minBin && peakBin < maxBin) {
            const denom = 2 * mags[peakBin] - mags[peakBin - 1] - mags[peakBin + 1];
            if (denom > 0) {
                trueBin = peakBin + 0.5 * (mags[peakBin + 1] - mags[peakBin - 1]) / denom;
            }
        }

        return Math.round(trueBin * sampleRate / N * 60);
    }
};

// ============================================================================
// BEAT DETECTION
// ============================================================================
const BeatDetector = {
    lastBeatTime: Number.NEGATIVE_INFINITY,
    lastSampleTime: null,
    refractoryPeriod: CONSTANTS.BEAT_DETECTION.REFRACTORY_PERIOD_MS,
    runningMax: 0.1,
    threshold: CONSTANTS.BEAT_DETECTION.BASE_THRESHOLD,
    detectedBeats: [],
    bpm: 0,
    prevSignal: null,
    trough: Infinity,
    pendingPeak: null,

    reset() {
        this.lastBeatTime = Number.NEGATIVE_INFINITY;
        this.lastSampleTime = null;
        this.refractoryPeriod = CONSTANTS.BEAT_DETECTION.REFRACTORY_PERIOD_MS;
        this.runningMax = 0.1;
        this.threshold = CONSTANTS.BEAT_DETECTION.BASE_THRESHOLD;
        this.detectedBeats = [];
        this.bpm = 0;
        this.prevSignal = null;
        this.trough = Infinity;
        this.pendingPeak = null;
    },

    // The absolute threshold is a poor fit just after a large peak or a
    // downward baseline shift. Only relax it near the expected next beat
    // and require a clear rise from the preceding trough. Timing alone
    // never creates a marker, and strong peaks need no timing prediction.
    peakThreshold(elapsed) {
        const cfg = CONSTANTS.BEAT_DETECTION;
        const normal = this.runningMax * cfg.THRESHOLD_MULTIPLIER;
        const interval = CONSTANTS.BPM.MS_PER_MINUTE / this.bpm;
        if (!this.bpm || Math.abs(elapsed / interval - 1) > cfg.TIMING_TOLERANCE) {
            return Math.max(cfg.BASE_THRESHOLD, normal);
        }
        const minRise = Math.max(cfg.MIN_AMPLITUDE, this.runningMax * cfg.LOCAL_RISE_FRACTION);
        return Math.max(cfg.BASE_THRESHOLD, normal * 0.5, Math.min(normal, this.trough + minRise));
    },

    // Trimmed mean of the recent inter-beat intervals: the top and bottom
    // quarter are dropped, so a missed beat (2x interval) or a stray double
    // detection (0.5x interval) cannot drag the BPM, while frame-quantized
    // intervals still average out to the true rate.
    robustInterval() {
        const intervals = [];
        for (let i = 1; i < this.detectedBeats.length; i++) {
            intervals.push(this.detectedBeats[i] - this.detectedBeats[i - 1]);
        }
        intervals.sort((a, b) => a - b);

        const trim = Math.floor(intervals.length / 4);
        let sum = 0, count = 0;
        for (let i = trim; i < intervals.length - trim; i++) {
            sum += intervals[i];
            count++;
        }
        return sum / count;
    },

    process(signal, timestamp, bpmWindow) {
        // A window < 2 can never form an inter-beat interval, which would peg
        // the BPM at 0; clamp regardless of the configured/persisted value so a
        // stale setting from before validation can't brick the readout.
        bpmWindow = Math.max(2, bpmWindow || CONSTANTS.BPM.DEFAULT_WINDOW);

        if (!Number.isFinite(signal) || !Number.isFinite(timestamp) ||
            (this.lastSampleTime !== null && timestamp - this.lastSampleTime > CONSTANTS.SIGNAL.MAX_GAP_MS) ||
            (this.bpm && timestamp - this.lastBeatTime > 2300)) {
            this.reset();
        }
        if (!Number.isFinite(signal) || !Number.isFinite(timestamp) ||
            (this.lastSampleTime !== null && timestamp <= this.lastSampleTime)) {
            return { isBeat: false, threshold: this.threshold, bpm: 0 };
        }

        // Time-based decay so the adaptive threshold behaves the same
        // regardless of camera frame rate (torch mode often halves it).
        const dtMs = this.lastSampleTime === null ? 33 :
            Math.max(0, Math.min(timestamp - this.lastSampleTime, 100));
        this.lastSampleTime = timestamp;

        const cfg = CONSTANTS.BEAT_DETECTION;
        const elapsed = timestamp - this.lastBeatTime;
        this.runningMax = Math.max(signal, this.runningMax * Math.pow(cfg.DECAY_PER_SECOND, dtMs / 1000));
        this.trough = Math.min(this.trough, signal);
        this.threshold = this.peakThreshold(elapsed);

        // A one-frame dip on the way up is not necessarily the top. Wait
        // for a short fall, keeping the time and position of the highest
        // actual sample so live and replay put the dot in the same place.
        if (this.pendingPeak) {
            this.pendingPeak.age++;
            if (timestamp - this.pendingPeak.time > cfg.MAX_CONFIRM_MS) this.pendingPeak = null;
        }
        if (this.prevSignal !== null && signal > this.prevSignal &&
            signal > this.threshold && this.runningMax > cfg.MIN_AMPLITUDE &&
            elapsed >= this.refractoryPeriod && signal - this.trough >= cfg.BASE_THRESHOLD &&
            (!this.pendingPeak || signal > this.pendingPeak.value)) {
            this.pendingPeak = { time: timestamp, value: signal, age: 0 };
        }
        this.prevSignal = signal;

        const peak = this.pendingPeak;
        const fall = Math.max(0.015, this.runningMax * cfg.CONFIRM_FALL_FRACTION);
        const isBeat = peak !== null && peak.value - signal >= fall;
        if (isBeat) {
            this.pendingPeak = null;
            this.trough = signal;
            this.lastBeatTime = peak.time;
            this.detectedBeats.push(peak.time);

            while(this.detectedBeats.length > bpmWindow) {
                this.detectedBeats.shift();
            }

            if (this.detectedBeats.length >= 2) {
                const newBpm = CONSTANTS.BPM.MS_PER_MINUTE / this.robustInterval();

                this.bpm = this.bpm === 0 ? newBpm :
                    (this.bpm * CONSTANTS.BPM.SMOOTHING + newBpm * (1 - CONSTANTS.BPM.SMOOTHING));

                this.refractoryPeriod = Math.max(
                    CONSTANTS.BEAT_DETECTION.REFRACTORY_MIN_MS,
                    Math.min(
                        (CONSTANTS.BPM.MS_PER_MINUTE / this.bpm) * CONSTANTS.BEAT_DETECTION.REFRACTORY_FACTOR,
                        CONSTANTS.BEAT_DETECTION.REFRACTORY_MAX_MS
                    )
                );
            }
        }

        return {
            isBeat, peakOffset: isBeat ? peak.age : 0,
            threshold: this.threshold, bpm: Math.round(this.bpm)
        };
    }
};

// ============================================================================
// SIGNAL QUALITY AND DISPLAY RATE
// ============================================================================
// Fraction of the window explained by a sinusoid at the proposed rate.
// A high correlation at (say) three cycles alone can be a subharmonic of
// fast pulses or flicker. Both have little energy at the proposed frequency.
function tonePower(values, period) {
    const angle = 2 * Math.PI / period;
    let real = 0, imag = 0, energy = 0;
    for (let i = 0; i < values.length; i++) {
        const value = values[i];
        real += value * Math.cos(angle * i);
        imag += value * Math.sin(angle * i);
        energy += value * value;
    }
    return 2 * (real * real + imag * imag) / (values.length * energy || 1);
}

// Normalised autocorrelation measures how well the waveform repeats after
// each candidate period. Require a local peak (slow drift is not a pulse),
// then prefer the shortest strong match over multiples of the same period.
function periodicRate({ values, sampleRate, inputRate }) {
    const n = values.length;
    const { MIN_BPM, MAX_BPM } = CONSTANTS.FFT;
    const quality = CONSTANTS.QUALITY;
    // Include short lags in the search so faster flicker is rejected
    // instead of reporting one of its in-range multiples.
    const first = Math.floor(0.1 * sampleRate);
    const last = Math.min(Math.ceil(60 * sampleRate / MIN_BPM), Math.floor(n / quality.MIN_CYCLES));
    const scores = new Float32Array(last + 2);
    let best = 0;
    for (let lag = first - 1; lag <= last + 1; lag++) {
        let xy = 0, xx = 0, yy = 0;
        for (let i = lag; i < n; i++) {
            const x = values[i], y = values[i - lag];
            xy += x * y;
            xx += x * x;
            yy += y * y;
        }
        scores[lag] = xy / (Math.sqrt(xx * yy) || 1);
    }
    for (let lag = first; lag <= last; lag++) {
        if (scores[lag] > scores[lag - 1] && scores[lag] >= scores[lag + 1]) {
            best = Math.max(best, scores[lag]);
        }
    }

    for (let lag = first; lag <= last; lag++) {
        const score = scores[lag], left = scores[lag - 1], right = scores[lag + 1];
        if (score < quality.SPARSE_MIN_CORRELATION || score < best * 0.70 || score <= left || score < right) continue;
        const offset = 0.5 * (right - left) / (2 * score - left - right);
        const bpm = 60 * sampleRate / (lag + offset);
        if (bpm < MIN_BPM - 1 || bpm > MAX_BPM + 4 || inputRate < 3 * bpm / 60) return 0;

        const power = tonePower(values, lag + offset);
        // At high rates and low camera FPS a pulse may span only four or
        // five actual frames. Interpolation then reduces the attainable fit.
        const sparse = inputRate * 60 / bpm < quality.SPARSE_FRAMES_PER_CYCLE;
        if (!sparse && score < quality.MIN_CORRELATION) continue;
        // A pronounced secondary wave can concentrate power in the second
        // harmonic. Require evidence of the fundamental even in that case.
        const minPower = sparse ? quality.SPARSE_MIN_TONE_POWER : quality.MIN_TONE_POWER;
        if (power < minPower && (power < 0.09 || score < 0.7 ||
            tonePower(values, (lag + offset) / 2) < 0.4)) continue;

        // The older part of the window can stay periodic after contact is
        // lost. Independently check the most recent cycle for energy and fit.
        const length = Math.max(lag, Math.round(sampleRate * 0.8));
        function recentFit(delay) {
            let xy = 0, xx = 0, yy = 0;
            for (let i = n - length; i < n; i++) {
                const x = values[i], y = values[i - delay];
                xy += x * y;
                xx += x * x;
                yy += y * y;
            }
            if (xx < length * 0.025 ** 2 || xx < yy * 0.08) return 0;
            return xy / (Math.sqrt(xx * yy) || 1);
        }
        if (recentFit(lag) < 0.3) return 0;

        // During a step up in rate a multiple of the NEW period can fit
        // the mixed window better. Withhold that half/third-rate result.
        for (let k = 2; k * bpm <= MAX_BPM + 5; k++) {
            if (recentFit(Math.round(lag / k)) > 0.72) return 0;
        }
        return Math.round(bpm);
    }
    return 0;
}

// Baseline movement can change the shape of successive pulses while their
// rising edges still repeat cleanly. Compare positive changes over a fixed
// time on the uniform grid. Apply the same energy and periodicity checks.
function upstrokeRate(window) {
    const lag = Math.round(CONSTANTS.QUALITY.UPSTROKE_SECONDS * window.sampleRate);
    const rises = new Float32Array(window.values.length - lag);
    let sum = 0;
    for (let i = 0; i < rises.length; i++) {
        rises[i] = Math.max(0, window.values[i + lag] - window.values[i]);
        sum += rises[i];
    }
    const mean = sum / rises.length;
    for (let i = 0; i < rises.length; i++) rises[i] -= mean;
    return periodicRate({ ...window, values: rises });
}

// Shared by live capture, demo, and replay of older recordings. The beat
// detector tracks individual peaks. Its BPM alone is never evidence of a
// signal, and neither is an isolated FFT peak.
const PulseTracker = {
    reset() {
        BeatDetector.reset();
        BandpassFilter.reset();
        FFTAnalyzer.reset();
        this.lastTime = null;
        this.lastCheck = -Infinity;
        this.bpm = 0;
        this.candidate = 0;
        this.confirmations = 0;
        this.reason = 'searching';
    },

    process(signal, seconds) {
        const ms = seconds * 1000;
        if (!Number.isFinite(signal) || !Number.isFinite(ms)) {
            if (this.lastTime !== null) this.reset();
            return { isBeat: false, threshold: 0, bpm: 0 };
        }
        if (this.lastTime !== null && ms - this.lastTime > CONSTANTS.SIGNAL.MAX_GAP_MS) {
            this.reset();
        }
        if (this.lastTime !== null && ms <= this.lastTime) {
            return { isBeat: false, threshold: BeatDetector.threshold, bpm: this.bpm };
        }

        const dt = this.lastTime === null ? 1 / 30 : (ms - this.lastTime) / 1000;
        this.lastTime = ms;
        const filtered = BandpassFilter.process(signal, dt);
        FFTAnalyzer.addSample(filtered, ms);
        const peak = BeatDetector.process(signal, ms, Config.bpmCalculationWindow);

        if (ms - this.lastCheck >= CONSTANTS.FFT.UPDATE_MS) {
            this.lastCheck = ms;
            const window = FFTAnalyzer.window();
            let periodBpm = 0;
            if (window) {
                // Use recent cycles to acquire fast changes without waiting
                // for a whole five-second window to turn over. Slower pulses
                // need the longer buffer to demonstrate repeated cycles.
                const count = Math.round(CONSTANTS.QUALITY.SHORT_WINDOW_SECONDS * window.sampleRate);
                const recent = { ...window, values: window.values.subarray(-count) };
                periodBpm = periodicRate(recent);
                if (!periodBpm && peak.bpm) {
                    const upstroke = upstrokeRate(recent);
                    if (Math.abs(upstroke - peak.bpm) <= peak.bpm * CONSTANTS.QUALITY.RECHECK_TOLERANCE) {
                        periodBpm = upstroke;
                    }
                }
                if (!periodBpm && count < window.values.length) {
                    const slow = periodicRate(window);
                    if (slow < 60) periodBpm = slow;
                }
            }
            this.bpm = 0;
            // Require consecutive agreeing windows before publishing a rate.
            const consistent = Math.abs(this.candidate - periodBpm) <= periodBpm * CONSTANTS.QUALITY.RECHECK_TOLERANCE;
            this.candidate = periodBpm;
            this.confirmations = consistent && periodBpm ? this.confirmations + 1 : 0;
            // A sudden rate change can outpace the smoothed detector. Give
            // the new period more time to prove itself when they disagree.
            const agrees = Math.abs(peak.bpm - periodBpm) <= periodBpm * 0.2;
            const recentPeak = periodBpm && ms - BeatDetector.lastBeatTime < 120000 / periodBpm;
            if (this.confirmations >= (agrees ? 2 : 5) && peak.bpm && recentPeak) {
                const fft = Config.useFFT ? FFTAnalyzer.computeBPM(window) : 0;
                // Only use an FFT estimate supported by the time domain.
                const tolerance = periodBpm * CONSTANTS.QUALITY.RATE_TOLERANCE;
                if (fft && Math.abs(fft - periodBpm) <= tolerance) this.bpm = fft;
                else if (Math.abs(peak.bpm - periodBpm) <= tolerance) this.bpm = peak.bpm;
                else this.bpm = periodBpm;
            }
            const acquiring = !window || periodBpm || ms - FFTAnalyzer.timestamps[0] < 4500;
            this.reason = this.bpm ? 'tracking' : acquiring ? 'searching' : 'weak';
        }
        return { ...peak, bpm: this.bpm };
    }
};

// ============================================================================
// RENDERER
// ============================================================================
const Renderer = {
    drawSignal(canvas, ctx, data, mode, end) {
        const scale = window.devicePixelRatio || 1;
        const w = canvas.width / scale, h = canvas.height / scale;
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.fillStyle = '#0e111a';
        ctx.fillRect(0, 0, w, h);
        const color = mode === 'simulate' ? '#b9a3ff' : '#ff677a';
        const span = AppState.windowSeconds;
        const pps = w / span;
        const latest = data?.[end - 1]?.time ?? 0;
        const windowStart = Math.max(0, latest - span);
        const cy = (h - 22) / 2;
        const sy = cy * 1.45;
        ctx.lineWidth = 1;
        ctx.textAlign = 'center';
        ctx.font = '11px system-ui';
        ctx.strokeStyle = '#222735';
        ctx.fillStyle = '#9ba4b9';
        ctx.beginPath();
        for (let i = 1; i < 6; i++) {
            const y = cy * i / 3;
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
        }
        const tick = pps > 38 ? 1 : pps > 18 ? 2 : 5;
        for (let s = Math.ceil(windowStart / tick) * tick; s <= windowStart + span; s += tick) {
            const x = (s - windowStart) * pps;
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h - 20);
            if (x >= 17 && x <= w - 17) ctx.fillText(s + 's', x, h - 7);
        }
        ctx.stroke();
        if (!end) return;

        let start = end - 1;
        while (start > 0 && data[start - 1].time >= windowStart) start--;
        const gradient = ctx.createLinearGradient(0, 0, 0, h - 20);
        gradient.addColorStop(0, color + '55');
        gradient.addColorStop(1, color + '00');

        // Draw separate segments so a gap never looks like a measured line.
        const x = i => (data[i].time - windowStart) * pps;
        const y = i => cy - data[i].val * sy;
        ctx.lineJoin = 'round';
        for (let i = start; i < end;) {
            if (data[i].val === null) { i++; continue; }
            let j = i + 1;
            while (j < end && data[j].val !== null &&
                data[j].time - data[j - 1].time <= CONSTANTS.SIGNAL.MAX_GAP_MS / 1000) j++;

            ctx.beginPath();
            ctx.moveTo(x(i), y(i));
            for (let k = i + 1; k < j; k++) ctx.lineTo(x(k), y(k));
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.lineTo(x(j - 1), h - 20);
            ctx.lineTo(x(i), h - 20);
            ctx.fillStyle = gradient;
            ctx.fill();

            ctx.strokeStyle = color + '65';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 5]);
            ctx.beginPath();
            for (let k = i; k < j; k++) ctx.lineTo(x(k), cy - data[k].threshold * sy);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = '#fff4f8';
            for (let k = i; k < j; k++) {
                if (!data[k].beat) continue;
                ctx.beginPath();
                ctx.arc(x(k), y(k), 2.8, 0, Math.PI * 2);
                ctx.fill();
            }
            i = j;
        }
    }
};

// ============================================================================
// STORAGE
// ============================================================================
const Storage = {
    async save(recording) {
        const records = this.loadAll();
        
        if (Config.maxRecords > 0 && records.length >= Config.maxRecords) {
            records.splice(Config.maxRecords - 1);
        }

        const existingIndex = records.findIndex(r => r.id === recording.id);
        if (existingIndex >= 0) {
            records[existingIndex] = recording;
        } else {
            records.unshift(recording);
        }

        // localStorage has its own ~5MB cap, independent of the Storage API
        // quota that checkQuota() inspects, so setItem can still throw
        // QuotaExceededError. Evict oldest records (kept newest-first) until the
        // write fits rather than silently losing the new recording.
        while (true) {
            try {
                localStorage.setItem(CONSTANTS.STORAGE.KEY, JSON.stringify(records));
                return true;
            } catch (e) {
                if (records.length > 1) {
                    records.pop();
                    continue;
                }
                alert("Storage full — couldn't save recording. Delete old recordings and try again.");
                return false;
            }
        }
    },
    
    loadAll() {
        const raw = localStorage.getItem(CONSTANTS.STORAGE.KEY);
        if (!raw) return [];
        
        try {
            const records = JSON.parse(raw);
            return records.filter(r => (r.v === 4 || r.v === CONSTANTS.VERSION) &&
                Array.isArray(r.samples) && r.samples.length);
        } catch(e) {
            console.error('Failed to load records', e);
            return [];
        }
    },
    
    delete(id) {
        const records = this.loadAll();
        localStorage.setItem(CONSTANTS.STORAGE.KEY, 
            JSON.stringify(records.filter(r => r.id !== id)));
    },
    
    deleteOldest(count = CONSTANTS.STORAGE.DELETE_BATCH_SIZE) {
        const records = this.loadAll();
        if (records.length === 0) return 0;
        
        const toDelete = Math.min(count, records.length);
        records.splice(records.length - toDelete, toDelete);
        localStorage.setItem(CONSTANTS.STORAGE.KEY, JSON.stringify(records));
        return toDelete;
    },
    
    exportAll() {
        const raw = localStorage.getItem(CONSTANTS.STORAGE.KEY);
        if (!raw) return null;
        return URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    },
    
    async checkQuota() {
        if (!navigator.storage || !navigator.storage.estimate) return true;
        
        try {
            const estimate = await navigator.storage.estimate();
            if (estimate.quota > 0) {
                const usageRatio = estimate.usage / estimate.quota;
                if (usageRatio > CONSTANTS.STORAGE.QUOTA_CRITICAL) {
                    alert("Storage full. Delete old recordings to continue.");
                    return false;
                }
            }
        } catch(e) {
            console.warn('Quota check failed', e);
        }
        return true;
    },
    
    getStorageSize() {
        return new Blob([localStorage.getItem(CONSTANTS.STORAGE.KEY) || '']).size;
    }
};

// ============================================================================
// UI HELPERS
// ============================================================================
const SIGNAL_HINTS = {
    cover: 'Cover the rear camera with your fingertip',
    dark: 'Too dark. Adjust your finger or the light.',
    bright: 'Too much light',
    motion: 'Movement detected. Hold still.',
    adjusting: 'Adjusting to the light…',
    searching: 'Finding your pulse…',
    tracking: 'Steady signal',
    weak: 'No clear pulse. Keep your finger still.',
    stalled: 'Waiting for camera frames…'
};

function clock(seconds) {
    const minutes = Math.floor(seconds / 60);
    return String(minutes).padStart(2, '0') + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function setText(el, value) {
    if (el.textContent !== String(value)) el.textContent = value;
}

class SessionStats {
    count = 0;
    sum = 0;
    min = Infinity;
    max = 0;

    add(bpm) {
        if (!(bpm > 0)) return;
        this.count++;
        this.sum += bpm;
        this.min = Math.min(this.min, bpm);
        this.max = Math.max(this.max, bpm);
    }

    get average() { return this.count ? Math.round(this.sum / this.count) : 0; }
}

const UI = {
    switchTab(tab) {
        const settings = tab === 'settings';
        DOM.tabSettings.setAttribute('aria-expanded', settings);
        DOM.contentSettings.classList.toggle('hidden', !settings);
        DOM.contentHistory.classList.toggle('hidden', settings);
    },

    cameraError(message) {
        DOM.cameraError.classList.toggle('hidden', !message);
        setText(DOM.cameraError, message);
    },

    updateBPMDisplay(bpm) {
        setText(DOM.bpmDisplay, bpm > 0 ? bpm : '--');
    },

    showStatus(label, state = '') {
        setText(DOM.signalStatus, label);
        DOM.signalStatus.className = 'signal ' + state;
    },

    showStats(stats) {
        setText(DOM.minBpmDisplay, stats.count ? stats.min : '--');
        setText(DOM.avgBpmDisplay, stats.average || '--');
        setText(DOM.maxBpmDisplay, stats.max || '--');
    },

    updateStorageInfo(records) {
        const sizeMB = (Storage.getStorageSize() / 1024 / 1024).toFixed(2);
        const percentage = (Number(sizeMB) / CONSTANTS.STORAGE.MAX_STORAGE_MB) * 100;
        DOM.storageInfo.innerText = `${sizeMB} / ~${CONSTANTS.STORAGE.MAX_STORAGE_MB} MB`;
        DOM.storageBar.style.width = Math.min(percentage, 100) + '%';
        DOM.storageBar.className = 'storage-bar' + (percentage > 90 ? ' critical' :
            percentage > 70 ? ' warning' : '');
        setText(DOM.recordCount, records.length || '');
        DOM.exportJsonBtn.classList.toggle('hidden', !records.length);
        DOM.deleteOldestBtn.disabled = !records.length;
        const count = Math.min(records.length, CONSTANTS.STORAGE.DELETE_BATCH_SIZE);
        setText(DOM.deleteOldestLabel, count ? 'Delete oldest ' + count : 'Delete oldest');
    },

    updateCameraStats(track) {
        const stats = Camera.getStats(track);
        DOM.statRes.innerText = stats.resolution;
        DOM.statFps.innerText = stats.fps;
        DOM.statExp.innerText = stats.exposure;
        DOM.statIso.innerText = stats.iso;
    },

    updateButtonsForMode(mode) {
        const summary = mode === 'idle' && AppState.recording.length > 0 &&
            AppState.totalTime >= CONSTANTS.STORAGE.MIN_SAVE_SECONDS;
        const welcome = mode === 'idle' && !summary;
        const demo = mode === 'simulate';
        const review = mode === 'review';
        const capture = mode === 'camera' || demo;
        const starting = mode === 'camera' && !Camera.ready;

        DOM.meter.classList.toggle('hidden', welcome);
        DOM.instructionOverlay.classList.toggle('hidden', !welcome);
        DOM.simControls.classList.toggle('hidden', !demo);
        DOM.previewCanvas.classList.toggle('hidden', !Camera.ready || !Config.showPreview);
        DOM.reviewControls.classList.toggle('active', review);
        DOM.captureControls.classList.toggle('hidden', review);
        DOM.saveBtn.classList.toggle('hidden', !summary || AppState.savedCurrent);
        DOM.measureBtn.disabled = starting;
        DOM.simulateBtn.disabled = mode === 'camera';
        DOM.measureIcon.setAttribute('href', capture ? '#stop' : '#camera');
        setText(DOM.measureLabel, starting ? 'Starting camera…' : capture ?
            (demo ? 'Stop demo' : 'Stop measuring') : summary ? 'Measure again' : 'Start measuring');
        setText(DOM.demoLabel, demo ? 'Exit demo' : 'Try demo');
        setText(DOM.modeBadge, demo ? 'Demo' : review ? 'Recording' :
            summary ? 'Session average' : 'Measuring');
        DOM.modeBadge.className = mode;

        if (summary) {
            setText(DOM.timerDisplay, clock(AppState.totalTime));
            this.updateBPMDisplay(AppState.stats.average);
            this.showStats(AppState.stats);
            const outcome = AppState.savedCurrent ? 'Saved to history' : 'Measurement complete';
            this.showStatus(AppState.stats.count ? outcome : outcome + ' · No stable reading');
        }
        if (!welcome) resizeCanvas();
    }
};

// ============================================================================
// MODE MANAGEMENT
// ============================================================================
// Transitions are serialized on a promise chain: a request that arrives while
// another transition is in flight (e.g. camera startup awaiting getUserMedia)
// runs after it completes instead of being silently dropped. This keeps the
// original guarantee (overlapping transitions can't orphan a half-started
// camera stream with its torch on) while making `await setMode(...)` mean the
// transition really happened — openReview and the visibilitychange teardown
// rely on that.
let modeTransition = Promise.resolve();
function setMode(newMode) {
    modeTransition = modeTransition.then(async () => {
        // Check against the state at run time, not at request time: an
        // earlier queued transition may already have landed on newMode.
        if (AppState.mode === newMode) return;
        await applyMode(newMode);
    }).catch(err => console.error('Mode transition failed', err));
    return modeTransition;
}

async function applyMode(newMode) {
    const oldMode = AppState.mode;
    if (oldMode === 'camera') {
        // Stop sampling before taking a snapshot, even if saving is slow.
        Camera.stop();
        await WakeLock.release();
        // Even when BPM is uncertain, the waveform may be worth reviewing.
        // Do not evict history for a session with no usable frames at all.
        if (Config.autoSave && AppState.recording.some(point => point.val !== null)) {
            await saveRecording();
        }
    }
    if (oldMode === 'simulate') AppState.clearHistory();
    AppState.mode = newMode;
    AppState.reviewData = null;
    AppState.reviewRecording = null;
    DOM.saturationWarning.classList.add('hidden');
    DOM.torchWarning.classList.add('hidden');
    if (newMode !== 'idle') UI.cameraError('');

    if (newMode === 'camera' || newMode === 'simulate') {
        UI.updateBPMDisplay(0);
        UI.showStats(new SessionStats());
        UI.showStatus(newMode === 'camera' ? 'Starting camera…' : 'Simulated pulse');
        setText(DOM.timerDisplay, '00:00');
        if (newMode === 'camera') {
            UI.updateButtonsForMode(newMode);
            const track = await Camera.start();
            if (!track) {
                AppState.mode = 'idle';
                UI.updateButtonsForMode('idle');
                return;
            }
            UI.updateCameraStats(track);
            await WakeLock.acquire();
        }
        AppState.clearHistory();
        SignalProcessor.reset();
        PulseTracker.reset();
        if (newMode === 'camera') {
            Camera.beginSampling();
            UI.showStatus('Cover the rear camera and flash');
        }
    }

    UI.updateButtonsForMode(newMode);
}

// ============================================================================
// ACTIONS
// ============================================================================
// Guards a save already in flight: savedCurrent is only set after the async
// quota check + write complete, so a double-tap on Save could otherwise pass
// the savedCurrent check twice and persist duplicate records.
let savePending = false;

// `manual` distinguishes a user-initiated save (Save button) from the silent
// auto-save path: manual saves always get feedback, auto-saves stay quiet.
async function saveRecording(manual = false) {
    if (AppState.mode === 'simulate' || savePending || AppState.savedCurrent ||
        AppState.recording.length === 0) return;

    if (AppState.totalTime < CONSTANTS.STORAGE.MIN_SAVE_SECONDS) {
        if (manual) alert("Too short to save (minimum 1 second)");
        return;
    }

    // Snapshot the record synchronously, before any await: a mode change
    // during the quota check can clearHistory() and would otherwise be read
    // back as an empty capture.
    const capture = AppState.recording;
    const recording = {
        id: Date.now(),
        v: CONSTANTS.VERSION,
        timestamp: new Date().toISOString(),
        duration: AppState.totalTime,
        avgBpm: AppState.stats.average,
        // Keep the waveform and exact displayed values even if the detector
        // or averaging settings change later. null is a missing camera signal.
        samples: capture.map(h => ({
            t: +h.time.toFixed(6),
            v: h.val === null ? null : +h.val.toFixed(6),
            bpm: h.bpm,
            threshold: +h.threshold.toFixed(3),
            beat: h.beat || undefined
        }))
    };

    savePending = true;
    try {
        if (!(await Storage.checkQuota())) return;

        if (!(await Storage.save(recording))) return;
        if (capture === AppState.recording) {
            AppState.savedCurrent = recording.id;
            if (manual) UI.updateButtonsForMode(AppState.mode);
        }
        renderRecordingsList();
    } finally {
        savePending = false;
    }
}

// Blob URLs are revoked on a delay: a synchronous revoke right after click()
// can abort the download in some browsers.
function downloadUrl(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportGraphImage() {
    DOM.ppgCanvas.toBlob(blob => {
        if (!blob) return alert("Could not export image");
        downloadUrl(URL.createObjectURL(blob), `pulse-graph-${Date.now()}.png`);
    });
}

function exportAllData() {
    const url = Storage.exportAll();
    if (!url) return alert("No data to export");
    downloadUrl(url, `heart_rate_data_${Date.now()}.json`);
}

function saveSettings() {
    Config.showPreview = DOM.settingPreview.checked;
    Config.autoStopSeconds = Math.max(0, Math.min(300, parseInt(DOM.settingAutoStop.value) || 0));
    // Clamp to >= 2: a window of 1 keeps only a single beat, so no inter-beat
    // interval is ever formed and the BPM readout sticks at 0.
    const win = parseInt(DOM.settingBpmWindow.value);
    Config.bpmCalculationWindow = Number.isFinite(win)
        ? Math.max(2, Math.min(50, win)) : CONSTANTS.BPM.DEFAULT_WINDOW;
    Config.maxRecords = Math.max(0, Math.min(1000, parseInt(DOM.settingMaxRecords.value) || 0));
    Config.autoSave = DOM.settingAutoSave.checked;

    Config.save();
    DOM.previewCanvas.classList.toggle('hidden', !Camera.ready || !Config.showPreview);
    // Intentionally no BeatDetector.reset() here: it ran on every keystroke
    // (oninput) and blanked the live BPM mid-recording. A BPM-window change is
    // absorbed by BeatDetector.process() on its own; no other setting needs it.
}

function loadSettings() {
    Config.load();
    DOM.settingPreview.checked = Config.showPreview;
    DOM.settingAutoStop.value = Config.autoStopSeconds;
    DOM.settingAutoSave.checked = Config.autoSave;
    DOM.settingUseFFT.checked = Config.useFFT;
    DOM.settingBpmWindow.value = Config.bpmCalculationWindow;
    DOM.settingMaxRecords.value = Config.maxRecords;
    DOM.previewCanvas.classList.toggle('hidden', !Camera.ready || !Config.showPreview);
}

// ============================================================================
// RECORDINGS LIST
// ============================================================================
function renderRecordingsList() {
    const records = Storage.loadAll();
    UI.updateStorageInfo(records);
    // A deleted recording should also disappear from summary and review.
    if (AppState.savedCurrent && !records.some(r => r.id === AppState.savedCurrent)) {
        AppState.clearHistory();
        if (AppState.mode === 'idle') UI.updateButtonsForMode('idle');
    }
    const reviewing = AppState.reviewRecording;
    if (reviewing && !records.some(r => r.id === reviewing.id)) setMode('idle');
    DOM.savedList.innerHTML = '';
    DOM.emptyState.classList.toggle('hidden', records.length > 0);
    records.forEach(r => {
        const d = new Date(r.timestamp);
        const date = d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
        const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const div = document.createElement('div');
        div.className = 'recording-item';
        const open = document.createElement('button');
        open.className = 'open';
        const avg = Number(r.avgBpm) > 0 ? Math.round(r.avgBpm) + ' bpm' : 'No reading';
        open.innerHTML = `
            <span>${date}<small>${time} · ${clock(r.duration)}</small></span>
            <span class="average">${avg}<small>Average</small></span>`;
        open.onclick = async () => {
            await openReview(r);
            DOM.meter.scrollIntoView({ block: 'nearest' });
            DOM.historySlider.focus({ preventScroll: true });
        };
        const remove = document.createElement('button');
        remove.className = 'icon-button delete-btn';
        remove.setAttribute('aria-label', `Delete recording from ${date} at ${time}`);
        remove.innerHTML = '<svg aria-hidden="true"><use href="#trash"/></svg>';
        remove.onclick = () => {
            if (confirm('Delete this recording?')) {
                Storage.delete(r.id);
                renderRecordingsList();
            }
        };
        div.appendChild(open);
        div.appendChild(remove);
        DOM.savedList.appendChild(div);
    });
}

async function openReview(recording) {
    await setMode('review');
    if (AppState.mode !== 'review') return;

    AppState.reviewRecording = recording;
    AppState.reviewOffset = recording.samples.length;
    DOM.historySlider.min = 1;
    DOM.historySlider.max = recording.samples.length;
    DOM.historySlider.value = recording.samples.length;
    setText(DOM.timerDisplay, clock(recording.duration));

    // V4 only has the waveform. V5 opens with the captured readings and
    // can also be replayed locally without rewriting the saved session.
    const canCompare = recording.v >= 5 && recording.samples.every(s => Number.isFinite(s.bpm));
    DOM.reviewAnalysis.classList.toggle('hidden', !canCompare);
    analyseReview(!canCompare);
}

function analyseReview(reanalyse) {
    if (AppState.mode !== 'review' || !AppState.reviewRecording) return;
    const data = [];
    const stats = new SessionStats();
    if (reanalyse) PulseTracker.reset();
    for (const sample of AppState.reviewRecording.samples) {
        const point = {
            time: sample.t, val: sample.v, threshold: sample.threshold,
            beat: sample.beat, bpm: sample.bpm
        };
        if (reanalyse) {
            const result = PulseTracker.process(sample.v, sample.t);
            point.bpm = result.bpm;
            point.threshold = result.threshold;
            point.beat = false;
            if (result.isBeat) data.at(-result.peakOffset).beat = true;
        }
        stats.add(point.bpm);
        data.push(point);
    }
    AppState.reviewData = data;
    setText(DOM.analysisLabel, reanalyse ? 'Reanalysed' : 'Saved readings');
    setText(DOM.reanalyseBtn, reanalyse ? 'Show saved' : 'Reanalyse');
    DOM.reanalyseBtn.onclick = () => analyseReview(!reanalyse);
    UI.showStats(stats);
    showReviewPosition();
}

function showReviewPosition() {
    const data = AppState.reviewData;
    const point = data?.[AppState.reviewOffset - 1];
    if (!point) return;
    setText(DOM.reviewTimeDisplay, point.time.toFixed(1) + ' / ' + data.at(-1).time.toFixed(1) + ' s');
    UI.updateBPMDisplay(point.bpm);
    UI.showStatus(point.bpm ? 'At selected time' : 'No reading at this point');
    drawChart();
}

// ============================================================================
// CAPTURE AND DISPLAY
// ============================================================================
function recordSample(signal, seconds, reason) {
    if (!Number.isFinite(seconds) || (AppState.recording.length && seconds <= AppState.totalTime)) return;
    if (!Number.isFinite(signal)) signal = null;
    AppState.totalTime = seconds;
    const result = PulseTracker.process(signal, seconds);
    if (result.isBeat) AppState.history.at(-result.peakOffset).beat = true;
    AppState.addHistoryPoint(seconds, signal, result.threshold, false, result.bpm);
    UI.updateBPMDisplay(result.bpm);
    UI.showStats(AppState.stats);
    if (AppState.mode === 'camera') {
        const status = reason || PulseTracker.reason;
        if (AppState.status !== status) {
            AppState.status = status;
            UI.showStatus(SIGNAL_HINTS[status], status === 'tracking' ? 'tracking' :
                ['adjusting', 'searching'].includes(status) ? '' : 'issue');
            DOM.saturationWarning.classList.toggle('hidden', status !== 'bright');
        }
    }
    setText(DOM.timerDisplay, clock(seconds));
    drawChart();
}

function drawChart() {
    const review = AppState.mode === 'review';
    const starting = AppState.mode === 'camera' && !Camera.ready;
    const data = review ? AppState.reviewData : starting ? [] : AppState.history;
    const end = review ? AppState.reviewOffset : data.length;
    Renderer.drawSignal(DOM.ppgCanvas, ppgCtx, data, AppState.mode, data ? end : 0);
}

async function loop(timestamp) {
    const generation = loopGeneration;
    if (AppState.mode === 'simulate') {
        const dt = AppState.lastTime === null ? 0 :
            Math.min((timestamp - AppState.lastTime) / 1000, 0.1);
        AppState.lastTime = timestamp;
        recordSample(SignalProcessor.generateSimulation(dt, AppState.simBpm), AppState.totalTime + dt);
    } else if (Camera.ready) {
        Camera.tick(timestamp);
    }

    const elapsed = Camera.ready ? Camera.elapsed(timestamp) : AppState.totalTime;
    if ((Camera.ready || AppState.mode === 'simulate') &&
        Config.autoStopSeconds > 0 && elapsed >= Config.autoStopSeconds) {
        await setMode('idle');
    }

    if (generation === loopGeneration) {
        animationFrameId = requestAnimationFrame(loop);
    }
}

// ============================================================================
// EVENT LISTENERS
// ============================================================================
DOM.tabHistory.onclick = () => {
    UI.switchTab('history');
    DOM.tabSettings.focus();
};
DOM.tabSettings.onclick = () => {
    const open = DOM.contentSettings.classList.contains('hidden');
    UI.switchTab(open ? 'settings' : 'history');
    if (open) {
        DOM.contentSettings.scrollIntoView({ block: 'nearest' });
        DOM.tabHistory.focus({ preventScroll: true });
    }
};

DOM.measureBtn.onclick = handleCanvasTap;
DOM.windowSelect.onchange = () => {
    AppState.windowSeconds = Number(DOM.windowSelect.value);
    drawChart();
};
DOM.expandBtn.onclick = () => {
    const expanded = DOM.canvasContainer.classList.toggle('expanded');
    DOM.expandBtn.setAttribute('aria-pressed', expanded);
    DOM.expandBtn.setAttribute('aria-label', expanded ? 'Shrink waveform' : 'Expand waveform');
    DOM.expandIcon.setAttribute('href', expanded ? '#shrink' : '#expand');
    resizeCanvas();
};
DOM.historySlider.oninput = e => {
    AppState.reviewOffset = Number(e.target.value);
    showReviewPosition();
};
DOM.bpmSlider.oninput = e => {
    AppState.simBpm = parseInt(e.target.value);
    DOM.targetBpmValue.innerText = AppState.simBpm;
};

DOM.simulateBtn.onclick = () => setMode(AppState.mode === 'simulate' ? 'idle' : 'simulate');
DOM.saveBtn.onclick = () => saveRecording(true);
DOM.backToLiveBtn.onclick = () => setMode('idle');
DOM.exportImgBtn.onclick = exportGraphImage;
DOM.exportJsonBtn.onclick = exportAllData;

DOM.deleteOldestBtn.onclick = () => {
    const records = Storage.loadAll();
    if (records.length === 0) return alert("No records to delete");
    
    const toDelete = Math.min(CONSTANTS.STORAGE.DELETE_BATCH_SIZE, records.length);
    if (confirm(`Delete oldest ${toDelete} recording${toDelete > 1 ? 's' : ''}?`)) {
        Storage.deleteOldest();
        renderRecordingsList();
    }
};

DOM.settingPreview.onchange = saveSettings;
DOM.settingAutoStop.oninput = saveSettings;
DOM.settingAutoSave.onchange = saveSettings;
DOM.settingUseFFT.onchange = () => {
    Config.useFFT = DOM.settingUseFFT.checked;
    Config.save();
};
DOM.settingBpmWindow.oninput = saveSettings;
DOM.settingMaxRecords.oninput = saveSettings;
for (const field of [DOM.settingAutoStop, DOM.settingBpmWindow, DOM.settingMaxRecords]) {
    field.onchange = loadSettings; // Show the bounded value after editing.
}

document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        AppState.lastTime = null;
        loopGeneration++;
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
        // Route camera teardown through setMode so an in-progress recording is
        // auto-saved and the hardware/torch released exactly as an explicit stop
        // would be. Simulate just pauses with the cancelled frame and resumes on
        // return — there's no hardware to free and nothing to save.
        if (AppState.mode === 'camera') {
            setMode('idle');
        }
    } else if (!animationFrameId) {
        // Only start a loop if one isn't already queued: a frame queued before
        // the tab was hidden is merely paused, and starting a second here would
        // run two loops at once. Scheduling via rAF (rather than calling loop
        // directly) sets animationFrameId synchronously, closing that window.
        animationFrameId = requestAnimationFrame(loop);
    }
});

window.onpagehide = () => {
    Camera.stop();
    WakeLock.release();
};

// ============================================================================
// CANVAS RESIZE
// ============================================================================
function resizeCanvas() {
    const scale = window.devicePixelRatio || 1;
    const width = DOM.canvasContainer.clientWidth;
    const height = DOM.canvasContainer.clientHeight;
    if (!width || !height) return;
    DOM.ppgCanvas.width = Math.round(width * scale);
    DOM.ppgCanvas.height = Math.round(height * scale);
    drawChart();
}

window.addEventListener('resize', resizeCanvas);
if ('ResizeObserver' in window) {
    new ResizeObserver(resizeCanvas).observe(DOM.canvasContainer);
}

// A click works with touch and mouse. Using touchstart also stopped
// measurements when the user just wanted to scroll past the chart.
function handleCanvasTap() {
    if (!DOM.measureBtn.disabled) return setMode(AppState.mode === 'idle' ? 'camera' : 'idle');
}
DOM.canvasContainer.addEventListener('click', handleCanvasTap);
DOM.instructionOverlay.addEventListener('click', handleCanvasTap);

// ============================================================================
// INITIALIZATION
// ============================================================================
AppState.clearHistory();
PulseTracker.reset();
loadSettings();
renderRecordingsList();
UI.updateButtonsForMode('idle');
UI.switchTab('history');
loop(performance.now());

(function() {
    const versionEl = document.getElementById('versionInfo');
    if (!versionEl) return;
    const ua = navigator.userAgent;
    let browser = 'Browser';
    // navigator.brave is only defined in Brave; its UA string otherwise says "Chrome"
    if (navigator.brave) browser = 'Brave';
    else if (ua.includes('SamsungBrowser')) browser = 'Samsung';
    else if (ua.includes('Firefox')) browser = 'Firefox';
    else if (ua.includes('OPR') || ua.includes('Opera')) browser = 'Opera';
    else if (ua.includes('Chrome')) browser = 'Chrome';
    else if (ua.includes('Safari')) browser = 'Safari';
    versionEl.textContent = `${APP_CACHE} · ${browser}`;
})();

// ============================================================================
// SERVICE WORKER REGISTRATION
// ============================================================================
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// ============================================================================
// PWA INSTALL PROMPT
// ============================================================================
(function() {
    const DISMISS_KEY = 'pwa-install-dismissed';
    if (localStorage.getItem(DISMISS_KEY)) return;
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) return;

    const banner = document.getElementById('installBanner');
    const installBtn = document.getElementById('installBtn');
    const dismissBtn = document.getElementById('installDismissBtn');
    const hint = document.getElementById('installHint');

    let deferredPrompt = null;

    function showBanner() { banner.classList.remove('hidden'); }
    function hideBanner() {
        banner.classList.add('hidden');
        localStorage.setItem(DISMISS_KEY, '1');
    }

    dismissBtn.addEventListener('click', hideBanner);

    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

    if (isIOS) {
        hint.textContent = 'Tap the Share button, then "Add to Home Screen"';
        installBtn.textContent = 'How?';
        installBtn.addEventListener('click', () => {
            alert('To install:\n1. Tap the Share button (⬆) at the bottom of Safari\n2. Scroll down and tap "Add to Home Screen"\n3. Tap "Add"');
        });
        setTimeout(showBanner, 1500);
    } else {
        window.addEventListener('beforeinstallprompt', e => {
            e.preventDefault();
            deferredPrompt = e;
            setTimeout(showBanner, 500);
        });

        installBtn.addEventListener('click', async () => {
            if (!deferredPrompt) return;
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            deferredPrompt = null;
            hideBanner();
        });

        window.addEventListener('appinstalled', hideBanner);

        // Fallback for Android browsers that never fire beforeinstallprompt
        // (Firefox, Opera, etc.) — show generic "use browser menu" instructions.
        if (/android/i.test(navigator.userAgent)) {
            setTimeout(() => {
                if (deferredPrompt) return; // Chromium already handled it
                hint.textContent = 'Tap your browser menu (⋮) → "Add to Home Screen"';
                installBtn.textContent = 'How?';
                installBtn.addEventListener('click', () => {
                    alert('To install:\n1. Tap the menu button (⋮ or ☰) in your browser\n2. Tap "Add to Home Screen" or "Install app"\n3. Tap "Add"');
                });
                showBanner();
            }, 3000);
        }
    }
})();

