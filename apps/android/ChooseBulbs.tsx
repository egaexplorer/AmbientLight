import {useEffect, useRef, useState} from 'react';
import {Keyboard, Linking, NativeModules, Platform, View} from 'react-native';
import {
  activeBulbAreas, type BulbLayoutSettings, getPilotMessage, layoutAreas, MAX_WIZ_BULBS, parseResponse,
  type ScreenArea, SCREEN_AREA_LABELS, SCREEN_LAYOUT_LABELS, SCREEN_LAYOUTS, selectedBulbAreas, WIZ_PORT,
} from '@ambientlight/core';
import {Action, colors, ControlInput, Tap, Text, ui} from './controlsUI';
import {testBulb} from './testBulb';
import {validHost} from './settings';

export function ChooseBulbs({hosts, layoutSettings, onUse, onBusy, diagnostics, restoreDiagnostics}: {
  hosts: readonly string[]; layoutSettings: BulbLayoutSettings;
  onUse(hosts: readonly string[], layout: BulbLayoutSettings): Promise<void>; onBusy(busy: boolean): void;
  diagnostics(): void; restoreDiagnostics: boolean;
}) {
  const [ip, setIp] = useState('');
  const [selected, setSelected] = useState(hosts);
  const [draft, setDraft] = useState<BulbLayoutSettings>(() => ({
    screenLayout: layoutSettings.screenLayout,
    bulbAreas: layoutSettings.bulbAreas,
    bulbHalfAreas: layoutSettings.bulbHalfAreas,
  }));
  const [areaBulb, setAreaBulb] = useState<string | null>(null);
  const [identifyMessage, setIdentifyMessage] = useState('');
  const [addresses, setAddresses] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const ongoing = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {mounted.current = true; return () => {mounted.current = false;};}, []);

  const atLimit = selected.length >= MAX_WIZ_BULBS;
  const layout = draft.screenLayout ?? 'corners';
  const changed = layout !== (layoutSettings.screenLayout ?? 'corners') || selected.length !== hosts.length ||
    selected.some((host, i) => host !== hosts[i] ||
      (draft.bulbAreas?.[host] ?? 'full') !== (layoutSettings.bulbAreas?.[host] ?? 'full') ||
      (draft.bulbHalfAreas?.[host] ?? 'full') !== (layoutSettings.bulbHalfAreas?.[host] ?? 'full'));
  const assignments = activeBulbAreas(draft);
  const activeArea = areaBulb ? assignments?.[areaBulb] ?? 'full' : 'full';
  const choices = layoutAreas(layout);
  const tv = Platform.isTV;

  async function run(action: 'search' | 'test' | 'save' | 'identify') {
    if (ongoing.current) return;
    setError(''); setBlocked(false);
    const address = ip.trim();
    if (action === 'test') {
      if (!validHost(address)) {
        setError('Enter the IPv4 address of one bulb, for example 192.168.1.42.'); return;
      }
      if (selected.includes(address)) {
        setError('This bulb is already selected.'); return;
      }
      if (atLimit) return;
    }
    ongoing.current = true; setBusy(true); onBusy(true); Keyboard.dismiss();
    try {
      if (action === 'test') {
        await testBulb(address, setMessage);
        setSelected(current => [...current, address]);
        setIp('');
        setMessage(`${address} passed the test and was added to the selection.`);
      } else if (action === 'save') {
        await onUse(selected, {
          screenLayout: layout,
          bulbAreas: selectedBulbAreas(draft.bulbAreas, selected),
          bulbHalfAreas: selectedBulbAreas(draft.bulbHalfAreas, selected, 'halves'),
        });
      } else if (action === 'identify') {
        if (!areaBulb) return;
        await testBulb(areaBulb, setIdentifyMessage);
        setIdentifyMessage('Original bulb settings restored and verified.');
      } else {
        setMessage(tv ? 'Searching the local network…' : 'Searching this Wi-Fi…'); setAddresses([]);
        const replies: {address: string; message: string}[] = await NativeModules.BulbDiscovery.search(getPilotMessage(), WIZ_PORT);
        const found = new Set<string>();
        for (const reply of replies) {
          const parsed = parseResponse(reply.message);
          if (parsed?.method === 'getPilot' && typeof parsed.result?.state === 'boolean' && validHost(reply.address)) {
            found.add(reply.address);
          }
        }
        setAddresses([...found].sort());
        setMessage(found.size ? 'Select a bulb to test.'
          : `No bulbs found. Check bulb power and ${tv ? 'the network connection' : 'Wi-Fi'}, then search again or enter its IP address.`);
      }
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      const denied = /EPERM|EACCES|permission denied|operation not permitted/i.test(detail);
      setBlocked(denied);
      const message = denied ? 'Local network access was denied. Check app permissions in Android settings and try again.' : detail;
      if (action === 'identify') setIdentifyMessage(message);
      else setMessage(message);
    } finally {
      ongoing.current = false;
      if (mounted.current) setBusy(false);
      onBusy(false);
    }
  }

  function areaButton(area: ScreenArea) {
    const applied = activeArea === area;
    return <Tap key={area} label={SCREEN_AREA_LABELS[area]} selected={applied} disabled={busy}
      style={[ui.action, {flex: 1, minHeight: 48}, applied && {backgroundColor: colors.cream}]} light={applied}
      onPress={() => {
        if (!areaBulb) return;
        const field = layout === 'halves' ? 'bulbHalfAreas' : 'bulbAreas';
        setDraft(current => ({...current, [field]: {...current[field], [areaBulb]: area}}));
      }}>
      <Text style={[ui.label, applied && {color: colors.ink}]}>{SCREEN_AREA_LABELS[area]}</Text>
    </Tap>;
  }

  return <View style={ui.stack}>
    <Text style={ui.text}>{tv ? 'Connect your TV and color WiZ bulbs to the same local network.'
      : 'Connect your phone and color WiZ bulbs to the same Wi-Fi.'}</Text>
    <Text style={ui.label}>Screen layout</Text>
    <View style={[ui.row, {alignItems: 'stretch'}]}>{SCREEN_LAYOUTS.map(choice => {
      const selected = choice === layout;
      return <Tap key={choice} label={SCREEN_LAYOUT_LABELS[choice]} selected={selected} disabled={busy}
        style={[ui.action, {flex: 1}, selected && {backgroundColor: colors.cream}]} light={selected}
        onPress={() => setDraft(current => ({...current, screenLayout: choice}))}>
        <Text style={[ui.label, selected && {color: colors.ink}]}>{SCREEN_LAYOUT_LABELS[choice]}</Text>
      </Tap>;
    })}</View>
    {selected.length > 0 && <View style={ui.stack}>
      <Text style={ui.label}>Selected bulbs</Text>
      {selected.map(address => {
        const area = SCREEN_AREA_LABELS[assignments?.[address] ?? 'full'];
        return <Tap label={`Screen area for ${address}, ${area}`} key={address} disabled={busy}
          selected={address === areaBulb} style={[ui.action, {justifyContent: 'space-between', flexWrap: 'wrap'}]}
          onPress={() => {setIdentifyMessage(''); setAreaBulb(areaBulb === address ? null : address);}}>
          <Text style={ui.label}>{address}</Text><Text style={ui.note}>{area}</Text>
        </Tap>;
      })}
      {areaBulb && <View style={ui.card}>
        <Text style={ui.label}>Screen area for {areaBulb}</Text>
        <Action title="Identify" label={`Identify ${areaBulb}`} disabled={busy} onPress={() => void run('identify')}/>
        {!!identifyMessage && <Text accessibilityLiveRegion="polite" style={ui.note}>{identifyMessage}</Text>}
        <View style={[ui.stack, {backgroundColor: colors.bg, borderRadius: 12, padding: 6}]}>
          <View style={[ui.row, {alignItems: 'stretch'}]}>{choices.slice(0, 2).map(areaButton)}</View>
          {layout === 'corners' && <View style={[ui.row, {alignItems: 'stretch'}]}>{choices.slice(2).map(areaButton)}</View>}
        </View>
        <View style={ui.row}>{areaButton('full')}</View>
        <Action title={`Remove ${areaBulb}`} disabled={busy} onPress={() => {
          setSelected(current => current.filter(host => host !== areaBulb));
          setAreaBulb(null); setMessage(''); setError('');
        }}/>
      </View>}
    </View>}
    <Action title="Find bulbs" icon="bulb" disabled={busy || atLimit} restoreFocus={tv && !restoreDiagnostics}
      onPress={() => void run('search')}/>
    {addresses.filter(address => !selected.includes(address)).map(address =>
      <Action title={`Select ${address} for testing`} key={address} disabled={busy || atLimit}
        onPress={() => {setIp(address); setError('');}}/>)}
    <Text style={ui.label}>Enter IP address</Text><ControlInput accessibilityLabel="Bulb IP address" placeholder="192.168.1.42"
      style={tv ? undefined : [ui.card, ui.text, {minHeight: 52}]} keyboardType="decimal-pad" editable={!busy && !atLimit}
      value={ip} onChangeText={value => {setIp(value); setError('');}}/>
    {!!error && <Text accessibilityLiveRegion="polite" style={[ui.note,{color: colors.warn}]}>{error}</Text>}
    <Text style={ui.note}>{atLimit ? `You can select up to ${MAX_WIZ_BULBS} WiZ bulbs.`
      : 'The test briefly changes the light, then checks that its previous state was restored.'}</Text>
    <Action title="Test and add bulb" disabled={busy || atLimit} onPress={() => void run('test')}/>
    {!!message && <Text accessibilityLiveRegion="polite" style={ui.text}>{message}</Text>}
    {blocked && <Action title="Open app settings" onPress={() => void Linking.openSettings()}/>}
    <Action title={selected.length ? `Use ${selected.length} WiZ bulb${selected.length === 1 ? '' : 's'}` : 'Clear bulb selection'}
      primary disabled={busy || !changed} onPress={() => void run('save')}/>
    <Action title="Capture diagnostics" disabled={busy} restoreFocus={tv && restoreDiagnostics} onPress={diagnostics}/>
  </View>;
}
