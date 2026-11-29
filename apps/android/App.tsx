import {useRef, useState} from 'react';
import {Button, Keyboard, ScrollView, StyleSheet, Text, TextInput} from 'react-native';
import {getPilotMessage, parseResponse, WIZ_PORT} from '@ambientlight/core';
import {NativeModules} from 'react-native';
import {CaptureControls, useCaptureControls} from './CaptureControls';
import {testBulb} from './testBulb';

export default function App() {
  const [ip, setIp] = useState('');
  const controls = useCaptureControls(ip);
  const bulbControlsBusy = controls.active || controls.pending;
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [addresses, setAddresses] = useState<string[]>([]);
  async function run(action: 'search' | 'test') {
    if (running.current || bulbControlsBusy) return;
    running.current = true;
    setBusy(true);
    Keyboard.dismiss();
    try {
      if (action === 'test') {
        await testBulb(ip.trim(), setMessage);
      } else {
        setAddresses([]);
        setMessage('Searching for bulbs…');
        const replies: {address: string; message: string}[] =
          await NativeModules.BulbDiscovery.search(getPilotMessage(), WIZ_PORT);
        const found = new Set<string>();
        for (const reply of replies) {
          const parsed = parseResponse(reply.message);
          if (parsed?.method === 'getPilot' && typeof parsed.result?.state === 'boolean') found.add(reply.address);
        }
        setAddresses([...found].sort());
        setMessage(found.size ? 'Select a bulb to test.' : 'No bulbs found. Search again or enter an IP address.');
      }
    }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { running.current = false; setBusy(false); }
  }
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.screen}>
    <Text style={styles.title}>Test a WiZ bulb</Text>
    <Text style={styles.text}>Join the bulb’s Wi-Fi. The test briefly changes the light and restores its previous state.</Text>
    <Button title="Find bulbs" disabled={busy || bulbControlsBusy} onPress={() => run('search')} />
    {addresses.map(address => <Button key={address} title={`WiZ bulb · ${address}`} disabled={busy || bulbControlsBusy}
      onPress={() => { setIp(address); setMessage('Selected ' + address); }} />)}
    <Text style={styles.text}>Bulb IP address</Text>
    <TextInput accessibilityLabel="Bulb IP address" placeholder="192.168.1.42" placeholderTextColor="#aaa"
      style={styles.input} keyboardType="decimal-pad" value={ip} onChangeText={setIp} editable={!busy && !bulbControlsBusy} />
    <Button title="Test bulb" disabled={busy || bulbControlsBusy || !ip.trim()} onPress={() => run('test')} />
    <Text accessibilityLiveRegion="polite" style={styles.text}>{message}</Text>
    <CaptureControls controls={controls} blocked={busy} host={ip} />
  </ScrollView>;
}
const styles = StyleSheet.create({
  screen: {flexGrow: 1, justifyContent: 'center', padding: 28, gap: 16, backgroundColor: '#171717'},
  title: {fontSize: 28, color: 'white', fontWeight: '600'},
  text: {fontSize: 17, color: '#eee'},
  input: {fontSize: 19, padding: 12, color: 'white', borderWidth: 1, borderColor: '#888', borderRadius: 8},
});
