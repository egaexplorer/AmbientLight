import {useEffect, useRef, useState} from 'react';
import {AppState, Keyboard, PermissionsAndroid, Platform} from 'react-native';
import {capture, type CaptureStatus} from './screenCapture';
import {validateBulbIp} from './testBulb';

export function useCaptureControls(host: string) {
  const [status, setStatus] = useState<CaptureStatus>({phase: 'idle', detail: '', host: null, runId: 0, restoration: 'none', lastColor: null});
  const starting = useRef(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const active = status.phase !== 'idle';

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      if (AppState.currentState === 'background') return;
      try {
        const value = await capture.status();
        if (mounted) setStatus(value);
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
      const address = sync ? validateBulbIp(host.trim()) : null;
      if (Number(Platform.Version) >= 33) {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      }
      if (!starting.current) return;
      const outcome = await capture.start(address);
      if (outcome) setNotice(outcome);
      setStatus(await capture.status());
    } catch (error) { setNotice(String(error)); }
    finally { starting.current = false; setPending(false); }
  }

  function stop() {
    starting.current = false;
    setNotice('');
    capture.stop();
  }

  return {status, active, pending, notice, start, stop};
}
