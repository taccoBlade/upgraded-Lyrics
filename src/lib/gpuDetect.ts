export type GPUBackend = 'webgpu' | 'webgl' | 'none';

let cachedBackend: GPUBackend | null = null;

export async function detectGPUBackend(): Promise<GPUBackend> {
  if (cachedBackend !== null) return cachedBackend;

  // 1. Check WebGPU first
  if (typeof navigator !== 'undefined' && 'gpu' in navigator && (navigator as any).gpu) {
    try {
      const adapter = await (navigator as any).gpu.requestAdapter();
      if (adapter) {
        const device = await adapter.requestDevice();
        if (device) {
          device.destroy(); // Release immediately, just testing support
          cachedBackend = 'webgpu';
          return 'webgpu';
        }
      }
    } catch {
      // WebGPU not available or permission denied
    }
  }

  // 2. Fallback: check WebGL
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (gl) {
        cachedBackend = 'webgl';
        return 'webgl';
      }
    } catch {}
  }

  cachedBackend = 'none';
  return 'none';
}
