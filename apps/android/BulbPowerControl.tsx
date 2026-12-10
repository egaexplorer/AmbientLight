import {useEffect, useState} from 'react';
import {View} from 'react-native';
import {type BulbPower, bulbPowerLabel, bulbPowerSummary, wizPower} from '@ambientlight/core';
import {Action, colors, Text, ui} from './controlsUI';
import {openSocket} from './udp';

export function BulbPowerControl({hosts, enabled, changing, onChange}: {
  hosts: readonly string[];
  enabled: boolean;
  changing: boolean;
  onChange(target: string | null, on: boolean): Promise<BulbPower[]>;
}) {
  const [levels, setLevels] = useState<BulbPower[]>([]);
  const [reading, setReading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    setReading(true);
    wizPower(hosts, openSocket).then(
      results => {if (current) setLevels(results);},
      () => {if (current) setLevels([]);},
    ).finally(() => {if (current) setReading(false);});
    return () => {current = false;};
  }, [enabled, hosts, refresh]);

  const stateFor = (host: string) => levels.find(level => level.host === host)?.state ?? null;
  const blocked = !enabled || changing || reading;
  async function change(target: string | null, on: boolean) {
    if (blocked) return;
    setNotice('');
    try {
      const result = await onChange(target, on);
      setLevels(previous => [...previous.filter(level => !result.some(next => next.host === level.host)), ...result]);
      const failed = hosts.filter(host => (target === null || target === host) &&
        result.find(level => level.host === host)?.state !== on);
      if (failed.length) setNotice(`Couldn't confirm power ${on ? 'on' : 'off'} for ${failed.join(', ')}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }

  const multiple = hosts.length > 1;
  const summary = bulbPowerSummary(hosts.map(host => ({host, state: stateFor(host)})));
  return <View style={[ui.card, ui.stack]}>
    <Text style={ui.label} accessibilityRole="header">Bulb power</Text>
    <Text accessibilityLiveRegion="polite" style={ui.note}>
      {!enabled ? 'Stop sync to control bulb power.' : changing ? 'Updating bulb power…' : reading ? 'Reading bulb power…' : summary}
    </Text>
    {enabled && <>
      <View style={[ui.row, {flexWrap: 'wrap'}]}>
        <Action title={multiple ? 'Turn all on' : 'Turn on'} disabled={blocked} onPress={() => {void change(null, true);}}/>
        <Action title={multiple ? 'Turn all off' : 'Turn off'} disabled={blocked} onPress={() => {void change(null, false);}}/>
        <Action title="Refresh bulbs" label="Refresh bulb power" disabled={blocked} onPress={() => {
          setNotice('');
          setRefresh(count => count + 1);
        }}/>
      </View>
      {multiple && <Action title={expanded ? 'Hide individual bulbs' : 'Individual bulbs'}
        onPress={() => setExpanded(value => !value)}/>}
      {multiple && expanded && hosts.map(host => <View key={host} style={ui.stack}>
        <Text style={ui.note}>{host} · {bulbPowerLabel(stateFor(host))}</Text>
        <View style={[ui.row, {flexWrap: 'wrap'}]}>
          <Action title="Turn on" label={`Turn on ${host}`} disabled={blocked} onPress={() => {void change(host, true);}}/>
          <Action title="Turn off" label={`Turn off ${host}`} disabled={blocked} onPress={() => {void change(host, false);}}/>
        </View>
      </View>)}
      {!!notice && <Text accessibilityLiveRegion="polite" style={[ui.note, {color: colors.warn}]}>{notice}</Text>}
    </>}
  </View>;
}
