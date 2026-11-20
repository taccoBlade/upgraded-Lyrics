'use client';

import React, { useState, useEffect } from 'react';
import { detectGPUBackend, GPUBackend } from '@/lib/gpuDetect';
import { AmbientShader } from './AmbientShader';
import { AmbientShaderGPU } from './AmbientShaderGPU';

export interface AmbientShaderAutoProps {
  className?: string;
}

export function AmbientShaderAuto(props: AmbientShaderAutoProps) {
  const [backend, setBackend] = useState<GPUBackend | null>(null);

  useEffect(() => {
    detectGPUBackend().then((res) => {
      setBackend(res);
      console.log(`[GATEKEEP] Using ${res} renderer`);
    });
  }, []);

  if (backend === 'webgpu') {
    return <AmbientShaderGPU className={props.className} onError={() => setBackend('webgl')} />;
  }

  // WebGL or fallback
  return <AmbientShader />;
}
