import {NativeModules} from 'react-native';

export type CaptureStatus = {
  phase: 'idle' | 'starting' | 'running' | 'stopping';
  detail: string;
  host: string | null;
  runId: number;
  restoration: 'none' | 'verified' | 'unconfirmed';
  lastColor: string | null;
};

export const capture: {
  readSettings(): Promise<string | null>;
  saveSettings(settings: string): Promise<void>;
  start(host: string | null): Promise<string | null>;
  stop(): void;
  status(): Promise<CaptureStatus>;
  latestFrame(runId: number): Promise<{width: number; height: number; rgba: string} | null>;
  waitForStop(runId: number): Promise<string>;
  updateSync(runId: number, phase: 'running', detail: string, lastColor: string | null): void;
  finishSync(runId: number, detail: string, restoration: CaptureStatus['restoration']): Promise<void>;
} = NativeModules.ScreenCapture;
