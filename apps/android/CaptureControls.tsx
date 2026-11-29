import {useEffect, useState} from 'react';
import {AppState, Button, Keyboard, PermissionsAndroid, Platform, Text} from 'react-native';
import {capture, type CaptureStatus} from './screenCapture';
import {validateBulbIp} from './testBulb';

export function useCaptureControls(host: string) {
  const [status, setStatus] = useState<CaptureStatus>({phase: 'idle', detail: '', host: null, runId: 0});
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
    if (pending || active) return;
    setPending(true);
    setNotice('');
    Keyboard.dismiss();
    try {
      const address = sync ? validateBulbIp(host.trim()) : null;
      if (Number(Platform.Version) >= 33) {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      }
      const outcome = await capture.start(address);
      if (outcome) setNotice(outcome);
      setStatus(await capture.status());
    } catch (error) { setNotice(String(error)); }
    finally { setPending(false); }
  }

  function stop() {
    setNotice('');
    capture.stop();
  }

  return {status, active, pending, notice, start, stop};
}

export function CaptureControls({controls, blocked, host}: {
  controls: ReturnType<typeof useCaptureControls>;
  blocked: boolean;
  host: string;
}) {
  const {status, active, pending, notice, start, stop} = controls;
  return <>
    <Button title={active && status.host ? 'Stop sync' : 'Start sync'}
      onPress={() => active ? stop() : start(true)}
      disabled={blocked || pending || status.phase === 'stopping' || (active ? !status.host : !host.trim())}/>
    <Button title={active && !status.host ? 'Stop screen capture' : 'Start screen capture'}
      onPress={() => active ? stop() : start(false)}
      disabled={blocked || pending || status.phase === 'stopping' || (active && status.host !== null)}/>
    <Text style={{color: '#eee'}}>{notice || status.detail}</Text>
  </>;
}
