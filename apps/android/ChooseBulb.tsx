import {useEffect, useRef, useState} from 'react';
import {Keyboard, Linking, NativeModules, Text, TextInput, View} from 'react-native';
import {getPilotMessage, parseResponse, WIZ_PORT} from '@ambientlight/core';
import {Action, colors, ui} from './controlsUI';
import {testBulb} from './testBulb';
import {validHost} from './settings';

export function ChooseBulb({host, onUse, onBusy, diagnostics}: {
  host: string; onUse(host: string): Promise<void>; onBusy(busy: boolean): void; diagnostics(): void;
}) {
  const [ip, setIp] = useState(host);
  const [addresses, setAddresses] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState<'search' | 'test' | null>(null);
  const ongoing = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {mounted.current = true; return () => {mounted.current = false;};}, []);

  async function run(action: 'search' | 'test') {
    if (ongoing.current) return;
    setError(''); setBlocked(false);
    if (action === 'test' && !validHost(ip.trim())) {
      setError('Enter the IPv4 address of one bulb, for example 192.168.1.42.'); return;
    }
    ongoing.current = true; setBusy(action); onBusy(true); Keyboard.dismiss();
    try {
      if (action === 'test') {
        await testBulb(ip.trim(), setMessage);
        await onUse(ip.trim());
      } else {
        setMessage('Searching this Wi-Fi…'); setAddresses([]);
        const replies: {address: string; message: string}[] = await NativeModules.BulbDiscovery.search(getPilotMessage(), WIZ_PORT);
        const found = new Set<string>();
        for (const reply of replies) {
          const parsed = parseResponse(reply.message);
          if (parsed?.method === 'getPilot' && typeof parsed.result?.state === 'boolean') found.add(reply.address);
        }
        setAddresses([...found].sort());
        setMessage(found.size ? 'Select a bulb to test.' : 'No bulbs found. Check bulb power and Wi-Fi, then search again or enter its IP address.');
      }
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      const denied = /EPERM|EACCES|permission denied|operation not permitted/i.test(detail);
      setBlocked(denied);
      setMessage(denied ? 'Local network access was denied. Check app permissions in Android settings and try again.' : detail);
    } finally {
      ongoing.current = false;
      if (mounted.current) setBusy(null);
      onBusy(false);
    }
  }
  return <View style={ui.stack}>
    <Text style={ui.text}>Connect your phone and color WiZ bulb to the same Wi-Fi.</Text>
    <Action title={message ? 'Search again' : 'Find bulbs'} icon="bulb" disabled={!!busy} onPress={() => void run('search')}/>
    {addresses.map(address => <Action title={'WiZ bulb · ' + address} key={address} disabled={!!busy}
      onPress={() => {setIp(address); setError('');}}/>)}
    <Text style={ui.label}>Enter IP address</Text><TextInput accessibilityLabel="Bulb IP address" placeholder="192.168.1.42"
      placeholderTextColor={colors.muted} style={[ui.card, ui.text, {minHeight: 52}]} keyboardType="decimal-pad" editable={!busy}
      value={ip} onChangeText={value => {setIp(value); setError('');}}/>
    {!!error && <Text accessibilityLiveRegion="polite" style={[ui.note,{color: colors.warn}]}>{error}</Text>}
    <Text style={ui.note}>The test briefly changes the light, then checks that its previous state was restored.</Text>
    <Action title="Test and use this bulb" primary disabled={!!busy} onPress={() => void run('test')}/>
    {!!message && <Text accessibilityLiveRegion="polite" style={ui.text}>{message}</Text>}
    {blocked && <Action title="Open app settings" onPress={() => void Linking.openSettings()}/>}
    <Action title="Capture diagnostics" disabled={!!busy} onPress={diagnostics}/>
  </View>;
}
