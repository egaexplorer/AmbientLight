import {useEffect, useRef, useState} from 'react';
import {AppState, Keyboard, PermissionsAndroid, Platform} from 'react-native';
import {capture, type CaptureStatus} from './screenCapture';
import {validHost} from './settings';

export function useCaptureControls(hosts: readonly string[], finishBulbAdjustment: () => Promise<void>) {
  const [status, setStatus] = useState<CaptureStatus>({phase: 'idle', detail: '', hosts: [], runId: 0, restoration: 'none', lastColor: null});
  const phase = useRef<CaptureStatus['phase'] | undefined>(undefined);
  const starting = useRef(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const active = status.phase !== 'idle';
  function updateStatus(value: CaptureStatus) {
    phase.current = value.phase;
    setStatus(value);
  }

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      if (AppState.currentState === 'background') return;
      try {
        const value = await capture.status();
        if (mounted) updateStatus(value);
      } catch (error) {
        if (mounted) setNotice(String(error));
      }
    };
    void refresh();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    const timer = setInterval(refresh, 500);
    return () => { mounted = false; listener.remove(); clearInterval(timer); };
  }, []);

  async function start(sync: boolean) {
    if (starting.current || active) return;
    starting.current = true;
    setPending(true);
    setNotice('');
    Keyboard.dismiss();
    try {
      await finishBulbAdjustment();
      if (!starting.current) return;
      if (sync && (!hosts.length || !hosts.every(validHost))) throw Error('Select at least one valid WiZ bulb.');
      if (Number(Platform.Version) >= 33) {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      }
      if (!starting.current) return;
      const outcome = await capture.start(sync ? hosts : null);
      if (outcome) setNotice(outcome);
      updateStatus(await capture.status());
    } catch (error) { setNotice(String(error)); }
    finally { starting.current = false; setPending(false); }
  }

  function stop() {
    starting.current = false;
    setNotice('');
    capture.stop();
  }

  const canAdjustBulbs = () => !starting.current && phase.current === 'idle';
  return {status, active, pending, notice, start, stop, canAdjustBulbs};
}
