import {useEffect, useRef, useState} from 'react';
import {Keyboard, Linking, NativeModules, Platform, View} from 'react-native';
import {getPilotMessage, MAX_WIZ_BULBS, parseResponse, WIZ_PORT} from '@ambientlight/core';
import {Action, colors, ControlInput, Text, ui} from './controlsUI';
import {testBulb} from './testBulb';
import {validHost} from './settings';

export function ChooseBulbs({hosts, onUse, onBusy, diagnostics, restoreDiagnostics}: {
  hosts: readonly string[]; onUse(hosts: readonly string[]): Promise<void>; onBusy(busy: boolean): void;
  diagnostics(): void; restoreDiagnostics: boolean;
}) {
  const [ip, setIp] = useState('');
  const [selected, setSelected] = useState(hosts);
  const [addresses, setAddresses] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const ongoing = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {mounted.current = true; return () => {mounted.current = false;};}, []);

  const atLimit = selected.length >= MAX_WIZ_BULBS;
  const changed = selected.length !== hosts.length || selected.some((host, i) => host !== hosts[i]);
  const tv = Platform.isTV;

  async function run(action: 'search' | 'test' | 'save') {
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
        await onUse(selected);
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
      setMessage(denied ? 'Local network access was denied. Check app permissions in Android settings and try again.' : detail);
    } finally {
      ongoing.current = false;
      if (mounted.current) setBusy(false);
      onBusy(false);
    }
  }
  return <View style={ui.stack}>
    <Text style={ui.text}>{tv ? 'Connect your TV and color WiZ bulbs to the same local network.'
      : 'Connect your phone and color WiZ bulbs to the same Wi-Fi.'}</Text>
    {selected.length > 0 && <View style={ui.stack}>
      <Text style={ui.label}>Selected bulbs</Text>
      {selected.map(address => <Action title={`Remove ${address}`} key={address} disabled={busy}
        onPress={() => {setSelected(current => current.filter(host => host !== address)); setMessage(''); setError('');}}/>)}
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
