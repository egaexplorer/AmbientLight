import {useEffect, useRef, useState} from 'react';
import {View} from 'react-native';
import {type BulbBrightness, type IdleBulbBrightness, summarizeBulbBrightness, WIZ_MAX_DIMMING, WIZ_MIN_DIMMING} from '@ambientlight/core';
import {Action, colors, Stepper, Text, ui} from './controlsUI';

export function BulbBrightnessControl({hosts, brightness, enabled, powerChanging, canAdjust}: {
  hosts: readonly string[];
  brightness: IdleBulbBrightness;
  enabled: boolean;
  powerChanging: boolean;
  canAdjust(): boolean;
}) {
  const [bulbs, setBulbs] = useState<BulbBrightness[]>([]);
  const [target, setTarget] = useState<number | null>(null);
  const [reading, setReading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const pending = useRef<{value: number} | null>(null);

  useEffect(() => {
    if (!enabled || powerChanging) {
      setReading(false);
      return;
    }
    let current = true;
    setReading(true);
    setError('');
    brightness.read(hosts).then(
      levels => {if (current) setBulbs(levels);},
      reason => {
        if (current) {
          setBulbs([]);
          setError(String(reason));
        }
      },
    ).finally(() => {if (current) setReading(false);});
    return () => {current = false;};
  }, [brightness, enabled, hosts, powerChanging, refresh]);

  function change(value: number) {
    if (!canAdjust() || pending.current?.value === value) return;
    const request = {value};
    pending.current = request;
    setTarget(value);
    setError('');
    brightness.change(hosts, value).then(
      levels => {if (pending.current === request) setBulbs(levels);},
      reason => {if (pending.current === request) setError(String(reason));},
    ).finally(() => {
      if (pending.current === request) {
        pending.current = null;
        setTarget(null);
      }
    });
  }

  const reported = summarizeBulbBrightness(bulbs);
  const value = target ?? reported.value;
  const valueText = target !== null ? undefined : reported.mixed ? 'Mixed' : value === undefined ? '—' : undefined;
  const detail = !enabled ? 'Adjust bulb brightness when sync is idle.'
    : powerChanging ? 'Updating bulb power…'
    : reading ? 'Reading bulb brightness…'
    : target !== null ? 'Applying bulb brightness…'
    : reported.notice || (reported.mixed ? 'Move the slider to set one level for all reachable bulbs that are on.' : '');
  return <View style={ui.stack}>
    <Stepper title="Bulb brightness" icon="sun" value={value ?? WIZ_MIN_DIMMING} valueText={valueText}
      min={WIZ_MIN_DIMMING} max={WIZ_MAX_DIMMING} step={5} disabled={!enabled || powerChanging || reading || reported.value === undefined}
      detail={detail} announceDetail onDrag={change} onChange={change}/>
    {!!error && <Text accessibilityLiveRegion="polite" style={[ui.note,{color: colors.warn}]}>{error}</Text>}
    {!!(reported.notice || error) && <Action title="Refresh bulbs" disabled={!enabled || powerChanging || reading || target !== null}
      onPress={() => setRefresh(attempt => attempt + 1)}/>}
  </View>;
}
