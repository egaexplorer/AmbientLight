import {useEffect, useRef, useState} from 'react';
import {Keyboard, Linking, NativeModules, TextInput, View} from 'react-native';
import {
  filmSeriesMatchTitle, filmSeriesMiss, filmSeriesTitleLabel, tuningWords,
  type FilmSeriesMatch, type TitleKind, type TitleTuning,
} from '@ambientlight/core';
import {Action, colors, Tap, Text, ui} from './controlsUI';
import {lookName} from './LookScreens';
import {AI_PROVIDERS, findFilmAndSeries, findLook, LookupError, matchTitle, tuneTitle, type TitleMatch, type TitleStore} from './titleLooks';

const storage: TitleStore = NativeModules.TitleStore;
const inputStyle = {color: colors.text, backgroundColor: colors.surface, minHeight: 50, borderRadius: 16,
  paddingHorizontal: 16, fontSize: 16, borderWidth: 2};
const hint = (error: unknown) => error instanceof Error ? error.message : 'Try again.';
const modes = {film: 'Film & series', game: 'Game'};
export type SearchState = {mode: keyof typeof modes; query: string; choices?: FilmSeriesMatch[]; result?: TitleMatch};

export function TitleSearch({state, change, preview, manual, restore}: {
  state: SearchState; change(next: SearchState): void; preview(match: TitleMatch): void; manual(): void; restore: boolean;
}) {
  const serial = useRef(0);
  const [wait, setWait] = useState(false);
  const [error, setError] = useState('');
  const [similar, setSimilar] = useState<Array<{kind: TitleKind; title: string}>>([]);
  const [focus, setFocus] = useState(false);
  const titleLabel = state.mode === 'film' ? 'Film or series title' : 'Game title';
  useEffect(() => () => { serial.current++; }, []);
  function edit(next: SearchState) {
    serial.current++;
    setWait(false); setError(''); setSimilar([]); change(next);
  }
  function openMatch(result: TitleMatch, query: string, choices?: FilmSeriesMatch[]) {
    change({mode: state.mode, query, result, ...(choices ? {choices} : {})});
    preview(result);
  }
  function choose(match: FilmSeriesMatch) {
    setError('');
    try { openMatch(matchTitle(match.kind, match.info), state.query, state.choices); }
    catch (e) { setError(hint(e)); }
  }
  async function search(query: string, kind?: TitleKind) {
    const ticket = ++serial.current;
    const source = kind ?? (state.mode === 'game' ? 'game' : undefined);
    Keyboard.dismiss();
    change({mode: state.mode, query});
    setWait(true); setError(''); setSimilar([]);
    try {
      if (source) {
        const result = await findLook(source, query, storage);
        if (ticket === serial.current) openMatch(result, query);
        return;
      }
      const {matches, suggestions, unavailable} = await findFilmAndSeries(query, storage);
      if (ticket !== serial.current) return;
      const [match] = matches;
      if (matches.length > 1) change({mode: state.mode, query, choices: matches});
      else if (match) openMatch(matchTitle(match.kind, match.info), query);
      else {setError(filmSeriesMiss(unavailable)); setSimilar(suggestions);}
    } catch (e) {
      if (ticket !== serial.current) return;
      setError(hint(e));
      if (source && e instanceof LookupError) setSimilar(e.similar.map(title => ({kind: source, title})));
    } finally { if (ticket === serial.current) setWait(false); }
  }
  return <View style={ui.stack}>
    <View style={[ui.row, {flexWrap: 'wrap'}]}>{(['film', 'game'] as const).map(mode =>
      <Tap key={mode} label={modes[mode]} selected={state.mode === mode} onPress={() => edit({mode, query: state.query})}
        style={[ui.action, state.mode === mode && {backgroundColor: colors.cream}]}>
        <Text style={[ui.label, state.mode === mode && {color: colors.ink}]}>{modes[mode]}</Text>
      </Tap>)}</View>
    <Text style={ui.label}>{titleLabel}</Text>
    <TextInput value={state.query} accessibilityLabel={titleLabel} placeholder="Enter a title" maxLength={250}
      placeholderTextColor={colors.muted} returnKeyType="search" onSubmitEditing={() => {if (!wait && state.query.trim()) void search(state.query);}}
      onChangeText={query => edit({mode: state.mode, query})} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
      style={[inputStyle, {borderColor: focus ? '#88cce5' : 'transparent'}]}/>
    <Action primary title={wait ? 'Searching…' : 'Find look'} disabled={wait || !state.query.trim()} onPress={() => void search(state.query)}/>
    {!!error && <Text accessibilityLiveRegion="polite" style={ui.note}>{error}</Text>}
    {similar.map(({kind, title}) => <Action key={kind + title} title={kind === 'game' ? title : filmSeriesTitleLabel({kind, title})}
      onPress={() => void search(title, kind)}/>)}
    {!!state.choices?.length && <Text accessibilityLiveRegion="polite" style={ui.label}>Choose a title</Text>}
    {state.choices?.map(choice => {
      const label = filmSeriesTitleLabel({kind: choice.kind, title: filmSeriesMatchTitle(choice)});
      return <Tap key={choice.kind} label={'Preview ' + label} restoreFocus={restore && state.result?.kind === choice.kind}
        style={ui.card} onPress={() => choose(choice)}><Text style={ui.label}>{label}</Text></Tap>;
    })}
    {state.result && !state.choices && <Tap label={'Preview ' + state.result.info.title} restoreFocus={restore} style={ui.card}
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
