import {NativeModules} from 'react-native';

export type CaptureStatus = {
  phase: 'idle' | 'starting' | 'running' | 'stopping';
  detail: string;
  host: string | null;
  runId: number;
};

export const capture: {
  start(host: string | null): Promise<string | null>;
  stop(): void;
  status(): Promise<CaptureStatus>;
  latestFrame(runId: number): Promise<{width: number; height: number; rgba: string} | null>;
  waitForStop(runId: number): Promise<string>;
  updateSync(runId: number, phase: 'running', detail: string): void;
  finishSync(runId: number, detail: string): Promise<void>;
} = NativeModules.ScreenCapture;
