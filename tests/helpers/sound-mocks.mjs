/**
 * M8 Web Audio & HTMLAudioElement Test Mocks for SoundCore & Sound Lab Suites
 */

// W3C Web Audio spec: an HTMLMediaElement can only ever be bound to one
// MediaElementAudioSourceNode globally across all AudioContexts.
const globalAttachedElements = new WeakSet();

export function createM8MockWebAudioEnvironment() {
  class MockAudioParam {
    constructor(defaultValue = 0) {
      this.value = defaultValue;
      this.timeline = [];
    }
    setValueAtTime(val, time) {
      this.value = val;
      this.timeline.push({ type: 'setValueAtTime', value: val, time });
    }
    setTargetAtTime(target, time, timeConstant) {
      this.value = target;
      this.timeline.push({ type: 'setTargetAtTime', target, time, timeConstant });
    }
    linearRampToValueAtTime(val, time) {
      this.value = val;
      this.timeline.push({ type: 'linearRampToValueAtTime', value: val, time });
    }
  }

  class MockAudioNode {
    constructor(type, context) {
      this.nodeKind = type;
      this.type = type;
      this.context = context;
      this.connectedTo = [];
      this.numberOfInputs = 1;
      this.numberOfOutputs = 1;
    }
    connect(target) {
      if (!this.connectedTo.includes(target)) {
        this.connectedTo.push(target);
      }
      return target;
    }
    disconnect(target) {
      if (target) {
        this.connectedTo = this.connectedTo.filter((n) => n !== target);
      } else {
        this.connectedTo = [];
      }
    }
  }

  class MockChannelGainNode extends MockAudioNode {
    constructor(context) {
      super('gain', context);
      this.gain = new MockAudioParam(1.0);
      this.channelCount = 2;
      this.channelCountMode = 'max';
      this.channelInterpretation = 'speakers';
    }
  }

  class MockBiquadFilterNode extends MockAudioNode {
    constructor(context) {
      super('biquad-filter', context);
      this.type = 'peaking';
      this.frequency = new MockAudioParam(1000);
      this.Q = new MockAudioParam(1.41421356);
      this.gain = new MockAudioParam(0.0);
      this.detune = new MockAudioParam(0.0);
    }
  }

  class MockStereoPannerNode extends MockAudioNode {
    constructor(context) {
      super('stereo-panner', context);
      this.pan = new MockAudioParam(0);
    }
  }

  class MockAnalyserNode extends MockAudioNode {
    constructor(context) {
      super('analyser', context);
      this._fftSize = 256;
      this.smoothingTimeConstant = 0.8;
      this.minDecibels = -90;
      this.maxDecibels = -10;
      this._simulatedFrequencyData = new Uint8Array(128);
      this._simulatedTimeDomain = new Float32Array(256);
    }
    get fftSize() { return this._fftSize; }
    set fftSize(val) {
      this._fftSize = val;
      this._simulatedFrequencyData = new Uint8Array(val / 2);
      this._simulatedTimeDomain = new Float32Array(val);
    }
    get frequencyBinCount() {
      return this._fftSize / 2;
    }
    getByteFrequencyData(array) {
      if (!array || !this._simulatedFrequencyData) return;
      const len = Math.min(array.length, this._simulatedFrequencyData.length);
      for (let i = 0; i < len; i++) {
        array[i] = this._simulatedFrequencyData[i];
      }
    }
    setSimulatedFrequencyData(data) {
      this._simulatedFrequencyData = new Uint8Array(data);
    }
    setSimulatedTimeDomainData(data) {
      this._simulatedTimeDomain = new Float32Array(data);
    }
    getFloatTimeDomainData(target) {
      if (!target || !this._simulatedTimeDomain) return;
      const len = Math.min(target.length, this._simulatedTimeDomain.length);
      for (let i = 0; i < len; i++) {
        target[i] = this._simulatedTimeDomain[i];
      }
    }
  }

  class MockMediaElementAudioSourceNode extends MockAudioNode {
    constructor(mediaElement, context) {
      super('media-element-source', context);
      this.mediaElement = mediaElement;
      this.numberOfInputs = 0;
      this.numberOfOutputs = 1;
    }
  }

  class MockAudioDestinationNode extends MockAudioNode {
    constructor(context) {
      super('destination', context);
      this.numberOfInputs = 1;
      this.numberOfOutputs = 0;
    }
  }

  class MockAudioContext {
    constructor(options = {}) {
      this.sampleRate = options.sampleRate || 44100;
      this.currentTime = 0;
      this.state = 'running';
      this.destination = new MockAudioDestinationNode(this);
      this._createdNodes = [];
      this._attachedElements = new Set();
    }
    createGain() {
      const n = new MockChannelGainNode(this);
      this._createdNodes.push(n);
      return n;
    }
    createBiquadFilter() {
      const n = new MockBiquadFilterNode(this);
      this._createdNodes.push(n);
      return n;
    }
    createStereoPanner() {
      const n = new MockStereoPannerNode(this);
      this._createdNodes.push(n);
      return n;
    }
    createAnalyser() {
      const n = new MockAnalyserNode(this);
      this._createdNodes.push(n);
      return n;
    }
    createMediaElementSource(element) {
      if (!element) throw new TypeError('Argument 1 is not a valid HTMLMediaElement.');
      if (globalAttachedElements.has(element)) {
        throw new DOMException(
          'HTMLMediaElement already connected previously to a different MediaElementSourceNode.',
          'InvalidStateError'
        );
      }
      globalAttachedElements.add(element);
      this._attachedElements.add(element);
      const n = new MockMediaElementAudioSourceNode(element, this);
      this._createdNodes.push(n);
      return n;
    }
    async suspend() {
      if (this.state !== 'closed') {
        this.state = 'suspended';
      }
    }
    async resume() {
      if (this.state === 'closed') {
        throw new DOMException('Cannot resume a closed AudioContext.', 'InvalidStateError');
      }
      this.state = 'running';
    }
    async close() {
      this.state = 'closed';
    }
    getCreatedNodes() {
      return [...this._createdNodes];
    }
  }

  return {
    MockAudioParam,
    MockAudioNode,
    MockChannelGainNode,
    MockBiquadFilterNode,
    MockStereoPannerNode,
    MockAnalyserNode,
    MockMediaElementAudioSourceNode,
    MockAudioDestinationNode,
    MockAudioContext,
  };
}

export function createMockMediaElement(options = {}) {
  const listeners = new Map();
  let currentTime = options.currentTime || 0;
  let duration = options.duration || 180;
  let paused = options.paused ?? true;
  let muted = options.muted ?? false;
  let volume = options.volume ?? 1.0;
  let src = options.src || '';
  const attributes = new Map();

  return {
    get currentTime() { return currentTime; },
    set currentTime(val) { currentTime = val; },
    get duration() { return duration; },
    get paused() { return paused; },
    set paused(val) { paused = val; },
    get ended() { return false; },
    get muted() { return muted; },
    set muted(val) { muted = Boolean(val); },
    get volume() { return volume; },
    set volume(val) { volume = Math.max(0, Math.min(1, Number(val))); },
    get src() { return src; },
    set src(val) { src = val; },
    get crossOrigin() { return attributes.get('crossOrigin') ?? null; },
    set crossOrigin(val) {
      if (val === null) attributes.delete('crossOrigin');
      else attributes.set('crossOrigin', val);
    },
    removeAttribute(name) { attributes.delete(name); },
    load() {},
    async play() { paused = false; },
    pause() { paused = true; },
    addEventListener(event, cb) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(cb);
    },
    removeEventListener(event, cb) {
      if (!listeners.has(event)) return;
      listeners.set(event, listeners.get(event).filter((f) => f !== cb));
    },
  };
}
