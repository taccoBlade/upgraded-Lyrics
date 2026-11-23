'use client';

export interface SynapseNode {
  x: number;
  y: number;
  z: number; // 3D depth (-400 to 400)
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  baseRadius: number;
  energy: number; // 0 to 1
  pulsePhase: number;
  clusterId: number;
  color: string;
}

export interface SynapseConnection {
  a: number; // Node index
  b: number; // Node index
  strength: number; // 0 to 1
  pulseProgress: number; // 0 to 1 along the axon
  pulseSpeed: number;
  active: boolean;
}

export interface SynapticSpark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number; // 1 to 0
  maxLife: number;
  size: number;
  color: string;
}

export interface PointCloudVoxel {
  x: number;
  y: number;
  z: number;
  originX: number;
  originY: number;
  originZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  color: string;
  alpha: number;
  size: number;
}
