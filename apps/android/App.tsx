import {useEffect, useRef, useState, type ReactNode} from 'react';
import {AccessibilityInfo, BackHandler, ScrollView, StatusBar, useWindowDimensions, View} from 'react-native';
import {IdleBulbBrightness, MAX_BRIGHTNESS_SETTING, MIN_BRIGHTNESS_SETTING} from '@ambientlight/core';
import {BulbBrightnessControl} from './BulbBrightnessControl';
import {useCaptureControls} from './CaptureControls';
import {ChooseBulbs} from './ChooseBulbs';
import {Action, colors, Icon, Stepper, Tap, Text, ui, useControlScale, type SymbolName} from './controlsUI';
import {groupName, lookName, Picker, Preview, Scene} from './LookScreens';
import {capture} from './screenCapture';
import {defaults, optionsFor, readSettings, type Group, type LookId, type Settings} from './settings';
import {updateRunning} from './syncTask';
import {openSocket} from './udp';

import {TitleSearch, TitleDetails, type SearchState} from './TitleScreens';
import type {TitleMatch} from './titleLooks';

type Page = 'search' | 'home' | 'bulb' | 'speed' | 'looks' | 'preview' | 'diagnostics';
function QuickCard({title, icon, value, disabled, onPress, focus}: {
  title: string; icon: SymbolName; value: string; disabled?: boolean; onPress(): void; focus?: boolean;
}) {
  const scale = useControlScale();
  return <Tap label={title + ', ' + value} disabled={disabled} onPress={onPress} restoreFocus={focus}
    style={[ui.card,{flex: 1, gap: 4 * scale, padding: 11 * scale}]}>
    <View style={[ui.row,{justifyContent: 'space-between'}]}><Icon name={icon} tint="#ded1ba"/>
      <Icon name="right" size={16} tint={colors.muted}/></View>
    <Text style={ui.label}>{title}</Text><Text style={ui.note}>{value}</Text></Tap>;
}

export default function App() {
  const [page, setPage] = useState<Page>('home');
  const [settings, setSettings] = useState(defaults);
  const saved = useRef(settings);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const [candidate, setCandidate] = useState<LookId>('none');
  const [match, setMatch] = useState<TitleMatch>();
  const [search, setSearch] = useState<SearchState>({mode: 'film', query: ''});
  const [group, setGroup] = useState<Group>('film');
  const [returnFocus, setReturnFocus] = useState('');
  const [reduceMotion, setReduceMotion] = useState(false);
  const [bulbBrightness] = useState(() => new IdleBulbBrightness(openSocket));
  const {width, height, fontScale} = useWindowDimensions();
  const wide = width > height && width / Math.max(fontScale, 1) >= 720;
  const controls = useCaptureControls(settings.hosts, () => bulbBrightness.finish());
  const {status, pending, active, notice} = controls;
  const running = status.phase === 'running';
  const transition = pending || status.phase === 'starting' || status.phase === 'stopping';
  const canTune = ready && !transition;
  const opts = optionsFor(settings);
  const effective = Math.round(opts.smoothing * 100);

  async function load() {
    try {
      setError('');
      const {settings: value, needsMigration} = readSettings(await capture.readSettings());
      if (needsMigration) await capture.saveSettings(JSON.stringify(value));
      saved.current = value; setSettings(value); setReady(true);
    } catch {setError('Could not load saved controls. Try again.');}
  }
  useEffect(() => {
    void load();
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => listener.remove();
  }, []);

  // Serialize rapid taps and persist before applying to the matching run. Start waits for pending writes.
  function save(changes: Partial<Settings>) {
    const next = {...saved.current, ...changes};
    const run = status.runId;
    saved.current = next; setSettings(next); setSaving(true); setError('');
    const operation = writes.current.then(async () => {
      await capture.saveSettings(JSON.stringify(next));
      await updateRunning(run, next);
    });
    const settled = operation.catch(() => {});
    writes.current = settled;
    return operation.catch(async err => {
      if (saved.current === next) {
        await load();
        setError('Could not apply this setting. Try again.');
      }
      throw err;
    }).finally(() => {if (writes.current === settled) setSaving(false);});
  }

  function open(next: Page) {setReturnFocus(''); setPage(next);}
  function home(focus = '') {setReturnFocus(focus); setPage('home');}
  function back() {
    if (page === 'home') return false;
    if (busy) return true;
    if (page === 'preview' && match) {setReturnFocus('result'); setPage('search');}
    else if (page === 'search') {setReturnFocus('search'); setPage('looks');}
    else if (page === 'preview') {setReturnFocus(candidate); setPage('looks');}
    else if (page === 'diagnostics' && !active && !pending) open('bulb');
    else home(page);
    return true;
  }
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', back);
    return () => handler.remove();
  });
  function picker() {setGroup(settings.look.startsWith('game:') ? 'game' : 'film'); open('looks');}
  function preview(id: LookId, titleMatch?: TitleMatch) {setMatch(titleMatch); setCandidate(id); open('preview');}
  const commit = (changes: Partial<Settings>) => {void save(changes).catch(() => {});};

  const stateTitle = pending ? 'Waiting for sharing' : status.phase === 'starting' ? 'Starting sync…'
    : status.phase === 'stopping' ? 'Stopping sync…' : running ? 'Syncing' : settings.hosts.length ? 'Ready' : 'Setup';
  const header = page === 'home' ? 'I’m bien light' : page === 'preview' ? groupName(candidate)
    : page === 'search' ? 'Title search' : page === 'looks' ? 'Sync looks' : page === 'speed' ? 'Tuning' : page === 'bulb' ? 'Bulb setup' : 'Diagnostics';
  let title = '';
  let content: ReactNode;
  let footer: ReactNode;
  if (page === 'home') {
    const hosts = status.hosts.length ? status.hosts : settings.hosts;
    const hasBulbs = hosts.length > 0;
    title = !ready ? 'Opening controls…' : hasBulbs ? 'Sync controls' : 'Choose WiZ bulbs';
    const showHome = ready && hasBulbs;
    const startLabel = status.phase === 'stopping' ? 'Stopping sync…' : active || pending ? 'Stop sync'
      : status.detail ? 'Start again' : 'Start sync';
    const command = active && !status.hosts.length && !pending
      ? <Action primary title="Stop screen capture" icon="stop" onPress={controls.stop}/>
      : hasBulbs
      ? <Action primary icon={active || pending ? 'stop' : 'play'} title={startLabel} disabled={!ready || (!active && saving) || status.phase === 'stopping'}
          onPress={() => active || pending ? controls.stop() : void controls.start(true)}/>
      : <Action primary title="Choose bulbs" icon="bulb" disabled={!ready} onPress={() => open('bulb')}/>;
    const action = <View style={ui.stack}>
      {hasBulbs && !active && !pending && <Text style={ui.note}>Android will ask which screen or app to share.</Text>}{command}</View>;
    const look = <Tap label={'Choose sync look, ' + (settings.titleMatch?.info.title ?? lookName(settings.look))} onPress={picker} restoreFocus={returnFocus === 'looks'}
      style={{overflow: 'hidden',borderRadius: 20}}><Scene look={settings.look} activeTitle={settings.titleMatch?.info.title} hero quiet={active} wide={wide}/></Tap>;
    const tuning = <View style={ui.stack}>
      <View style={{flexDirection: fontScale > 1.7 ? 'column' : 'row', gap: 8}}>
        <QuickCard title="WiZ bulbs" icon="bulb" value={hosts.length === 1 ? hosts[0]! : `${hosts.length} selected`}
          disabled={active || pending} focus={returnFocus === 'bulb'} onPress={() => {
            void bulbBrightness.finish().then(() => {if (controls.canAdjustBulbs()) open('bulb');});
          }}/>
        <QuickCard title="Response speed" icon="speed" value={effective + '%'} disabled={!canTune} focus={returnFocus === 'speed'} onPress={() => open('speed')}/>
      </View>
      {running ? <Stepper title="Brightness setting" icon="sun" value={settings.brightness}
        min={MIN_BRIGHTNESS_SETTING} max={MAX_BRIGHTNESS_SETTING} step={5} quiet={active} disabled={!canTune}
        detail={brightness => {
          const {maxDimming} = optionsFor({...settings, brightness}).calibration;
          return `Bright scenes can reach ${Math.round(maxDimming)}% bulb brightness.`;
        }}
        onChange={brightness => commit({brightness})}/>
        : <BulbBrightnessControl key={settings.hosts.join(',')} hosts={settings.hosts} brightness={bulbBrightness}
            enabled={controls.canAdjustBulbs()} canAdjust={controls.canAdjustBulbs}/>}
      {running && <View style={ui.row}>
        <View style={{width: 16,height: 16,borderRadius: 8,backgroundColor: reduceMotion ? colors.muted : status.lastColor || colors.surface}}/>
        <Text style={ui.note}>{reduceMotion ? 'Screen sync is running' : status.lastColor ? 'Last sent color' : 'Waiting for first color…'}</Text></View>}
    </View>;
    content = <>{showHome ? wide ? <View style={{flexDirection: 'row',gap: 18}}>
      <View style={{flex: 1.12}}>{look}</View><View style={[ui.stack,{flex: 1, justifyContent: 'space-between'}]}>{tuning}{action}</View></View>
      : <>{look}{tuning}</> : ready && <Text style={ui.text}>Connect your phone and color WiZ bulbs to the same Wi-Fi network.</Text>}
      {!active && !!status.detail && <View style={ui.card}>
        {status.restoration === 'unconfirmed' && <Text style={[ui.label,{color: colors.warn}]}>Check bulb restoration</Text>}
        <Text accessibilityLiveRegion="polite" style={ui.text}>{status.detail}</Text></View>}
      {!!notice && <Text accessibilityLiveRegion="polite" style={ui.note}>{notice}</Text>}
    </>;
    if (!wide || !showHome) footer = action;
  } else if (page === 'looks') {
    title = 'Choose a look';
    content = <><Tap label="Find by title" restoreFocus={returnFocus === 'search'} style={[ui.card, ui.row]}
      onPress={() => {setSearch({mode: group, query: ''}); open('search');}}>
      <Icon name="compass"/><Text style={ui.label}>Find by title</Text></Tap><Picker group={group} onGroup={setGroup} selected={settings.look} open={preview}
      columns={wide ? 4 : width / fontScale < 270 ? 1 : 2} focus={returnFocus as LookId}/></>;
  } else if (page === 'search') {
    title = 'Find by title';
    content = <View style={wide ? {width: '66%', maxWidth: 900} : undefined}><TitleSearch state={search} change={setSearch} restore={returnFocus === 'result'} manual={back}
      preview={found => preview(found.look, found)}/></View>;
  } else if (page === 'preview') {
    title = lookName(candidate);
    const details = match && <TitleDetails match={match} tuning={match.tuning} wide={wide} onTuning={tuning => {
      setMatch({...match, tuning});
    }}/>;
    content = <Preview settings={{...settings, titleMatch: match}} id={candidate} wide={wide} titleDetails={details}/>;
    footer = <Action primary icon="check" title={candidate === 'none' ? 'Apply No look' : 'Apply ' + lookName(candidate)}
      disabled={!canTune || saving} onPress={() => {void save({look: candidate, titleMatch: match}).then(() => home('looks')).catch(() => {});}}/>;
  } else if (page === 'speed') {
    title = 'Response speed';
    content = <><Text style={ui.text}>Choose how quickly the bulbs follow changes on screen.</Text>
      <Stepper title="Response speed" icon="speed" min={1} step={1} value={settings.response} quiet={active} disabled={!canTune}
        detail={`Gentle to fast · With ${lookName(settings.look)}: ${effective}%`} onChange={response => commit({response})}/></>;
    footer = <Action primary title="Done" icon="check" onPress={() => home('speed')}/>;
  } else if (page === 'bulb') {
    title = 'Choose bulbs';
    content = <ChooseBulbs hosts={settings.hosts} onBusy={setBusy} diagnostics={() => open('diagnostics')}
      onUse={async hosts => {await save({hosts}); home('bulb');}}/>;
  } else {
    title = 'Capture diagnostics';
    content = <><Text style={ui.text}>{notice || status.detail || 'Screen capture is idle.'}</Text>
      <Action title={active || pending ? 'Stop screen capture' : 'Start screen capture'}
        onPress={() => active || pending ? controls.stop() : void controls.start(false)}/></>;
  }
  return <View style={ui.root}><StatusBar barStyle="light-content"/>
    <View style={ui.header}>{page !== 'home' ? <Tap label="Back" disabled={busy} onPress={back} style={ui.round}><Icon name="back"/></Tap>
      : <Icon name="sun" tint="#e2cdaa"/>}<Text style={[ui.label,{flex: 1}]}>{header}</Text>
      {page === 'home' && <Text accessibilityLiveRegion="polite" style={[ui.note,{color: colors.text,backgroundColor: '#323a34',padding: 7,borderRadius: 12}]}>{stateTitle}</Text>}</View>
    <ScrollView key={page} style={{flex: 1}} contentContainerStyle={ui.body} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={ui.title}>{title}</Text>{content}
      {!!error && <Text accessibilityLiveRegion="polite" style={[ui.note,{color: colors.warn}]}>{error}</Text>}
      {!ready && !!error && <Action title="Retry" onPress={() => void load()}/>}
    </ScrollView>{!!footer && <View style={[ui.footer,wide && {width: '46%',alignSelf: 'flex-end'}]}>{footer}</View>}
  </View>;
}
