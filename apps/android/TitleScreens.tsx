import {useEffect, useRef, useState} from 'react';
import {Keyboard, Linking, NativeModules, TextInput, View} from 'react-native';
import {tuningWords, type TitleKind, type TitleTuning} from '@ambientlight/core';
import {Action, colors, Tap, Text, ui} from './controlsUI';
import {lookName} from './LookScreens';
import {AI_PROVIDERS, findLook, LookupError, tuneTitle, type TitleMatch, type TitleStore} from './titleLooks';

const storage: TitleStore = NativeModules.TitleStore;
const inputStyle = {color: colors.text, backgroundColor: colors.surface, minHeight: 50, borderRadius: 16,
  paddingHorizontal: 16, fontSize: 16, borderWidth: 2};
const hint = (error: unknown) => error instanceof Error ? error.message : 'Try again.';
const kinds = {film: 'Film', series: 'Series', game: 'Game'};
export type SearchState = {kind: TitleKind; query: string; result?: TitleMatch};

export function TitleSearch({state, change, preview, manual, restore}: {
  state: SearchState; change(next: SearchState): void; preview(match: TitleMatch): void; manual(): void; restore: boolean;
}) {
  const serial = useRef(0);
  const [wait, setWait] = useState(false);
  const [error, setError] = useState('');
  const [similar, setSimilar] = useState<string[]>([]);
  const [focus, setFocus] = useState(false);
  useEffect(() => () => { serial.current++; }, []);
  function edit(next: SearchState) {
    serial.current++;
    setWait(false); setError(''); setSimilar([]); change(next);
  }
  async function search(query: string) {
    const ticket = ++serial.current;
    Keyboard.dismiss();
    change({kind: state.kind, query});
    setWait(true); setError(''); setSimilar([]);
    try {
      const result = await findLook(state.kind, query, storage);
      if (ticket !== serial.current) return;
      change({kind: state.kind, query, result});
      preview(result);
    } catch (e) {
      if (ticket !== serial.current) return;
      setError(hint(e));
      if (e instanceof LookupError) setSimilar(e.similar);
    } finally { if (ticket === serial.current) setWait(false); }
  }
  return <View style={ui.stack}>
    <View style={[ui.row, {flexWrap: 'wrap'}]}>{(Object.keys(kinds) as TitleKind[]).map(kind =>
      <Tap key={kind} label={kinds[kind]} selected={state.kind === kind} onPress={() => edit({kind, query: state.query})}
        style={[ui.action, state.kind === kind && {backgroundColor: colors.cream}]}>
        <Text style={[ui.label, state.kind === kind && {color: colors.ink}]}>{kinds[kind]}</Text>
      </Tap>)}</View>
    <Text style={ui.label}>{kinds[state.kind]} title</Text>
    <TextInput value={state.query} accessibilityLabel={kinds[state.kind] + ' title'} placeholder="Enter a title" maxLength={250}
      placeholderTextColor={colors.muted} returnKeyType="search" onSubmitEditing={() => void search(state.query)}
      onChangeText={query => edit({kind: state.kind, query})} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
      style={[inputStyle, {borderColor: focus ? '#88cce5' : 'transparent'}]}/>
    <Action primary title={wait ? 'Searching…' : 'Find look'} disabled={wait || !state.query.trim()} onPress={() => void search(state.query)}/>
    {!!error && <Text accessibilityLiveRegion="polite" style={ui.note}>{error}</Text>}
    {similar.map(title => <Action key={title} title={title} onPress={() => void search(title)}/>)}
    {state.result && <Tap label={'Preview ' + state.result.info.title} restoreFocus={restore} style={ui.card}
      onPress={() => preview(state.result!)}><Text style={ui.label}>{state.result.info.title}</Text>
      <Text style={ui.note}>{'Preview ' + lookName(state.result.look)}</Text></Tap>}
    <Action title="Browse presets" onPress={manual}/>
  </View>;
}

export function TitleDetails({match, tuning, onTuning, wide}: {
  match: TitleMatch; tuning?: TitleTuning; onTuning(value: TitleTuning | undefined): void; wide: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [provider, setProvider] = useState(AI_PROVIDERS[0]!);
  const [saved, setSaved] = useState(false);
  const [secret, setSecret] = useState('');
  const [focus, setFocus] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [answer, setAnswer] = useState<TitleTuning | undefined>(tuning);
  const serial = useRef(0);
  useEffect(() => {
    const ticket = ++serial.current;
    setSecret(''); setSaved(false); setMessage('');
    void storage.hasKey(provider.name).then(value => {if (ticket === serial.current) setSaved(value);})
      .catch(() => {if (ticket === serial.current) setMessage('Could not check the saved key.');});
    return () => {serial.current++;};
  }, [provider]);
  async function run(action: 'save' | 'remove' | 'tune') {
    if (working) return;
    const ticket = ++serial.current;
    setWorking(true); setMessage(''); Keyboard.dismiss();
    try {
      if (action === 'tune') {
        const result = await tuneTitle(match, provider, storage);
        if (ticket === serial.current) {setAnswer(result); onTuning(result); setExpanded(false);}
      } else {
        await storage.saveKey(provider.name, action === 'remove' ? '' : secret.trim());
        if (ticket === serial.current) {setSaved(action === 'save'); setSecret(''); setMessage(action === 'save' ? 'Key saved.' : 'Key removed.');}
      }
    } catch (e) { if (ticket === serial.current) setMessage(hint(e)); }
    finally { if (ticket === serial.current) setWorking(false); }
  }
  return <View style={ui.card}>
    <Text style={ui.label}>{match.info.title}</Text>
    <Text style={ui.note}>{match.info.genres + ' · ' + lookName(match.look)}</Text>
    <View style={wide ? ui.row : ui.stack}>
      <View style={wide && {flex: 1}}><Action title={match.info.source}
        onPress={() => {void Linking.openURL(match.info.url).catch(() => setMessage('Could not open the source.'));}}/></View>
      <View style={wide && {flex: 1}}><Action title={expanded ? 'Close AI options' : 'Tune with AI'} disabled={working}
        onPress={() => {setSecret(''); setExpanded(!expanded);}}/></View>
    </View>
    {answer && <View style={ui.stack}><Text style={ui.label}>{answer.by}</Text>
      <Text style={ui.text}>{tuningWords(answer).join(', ') || 'Genre settings fit this title'}</Text>
      <Text style={ui.note}>{answer.reason}</Text>
      <Action title={tuning ? 'Use genre settings' : 'Use AI adjustments'} onPress={() => onTuning(tuning ? undefined : answer)}/></View>}
    {expanded && <View style={ui.stack}>
      <View style={[ui.row, {flexWrap: 'wrap'}]}>{AI_PROVIDERS.map(p =>
        <Tap key={p.name} label={p.name} disabled={working} selected={p === provider} onPress={() => setProvider(p)}
          style={[ui.action, provider === p && {backgroundColor: colors.cream}]}>
          <Text style={[ui.label, provider === p && {color: colors.ink}]}>{p.name}</Text></Tap>)}</View>
      <Text style={ui.note}>{`Tuning sends the title, genres, public summary and preset values to ${provider.name}. Screen content stays on your device.`}</Text>
      <Text style={ui.label}>{provider.name + ' API key'}</Text>
      <TextInput accessibilityLabel={provider.name + ' API key'} value={secret} onChangeText={setSecret}
        placeholder={saved ? 'Enter a replacement key' : 'Enter your key'} placeholderTextColor={colors.muted}
        editable={!working} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off"
        onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={[inputStyle, {borderColor: focus ? '#88cce5' : colors.muted}]}/>
      {!!secret.trim() && <Action title={saved ? 'Replace key' : 'Save key'} disabled={working} onPress={() => void run('save')}/>}
      {saved && <Action title="Remove saved key" disabled={working} onPress={() => void run('remove')}/>}
      <Action title={working ? 'Working…' : 'Tune with ' + provider.name} disabled={working || !saved || !!secret.trim()}
        onPress={() => void run('tune')}/>
    </View>}
    {!!message && <Text accessibilityLiveRegion="polite" style={ui.note}>{message}</Text>}
  </View>;
}
