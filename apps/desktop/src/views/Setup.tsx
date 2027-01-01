import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Bluetooth, RefreshCw, Cable } from 'lucide-react';
import { colors, identify, loadProfile, models, type Model, type Profile } from '@/lib/models';
import { Headphone3D } from '@/components/Headphone3D';
import { api, normalizeError } from '@/lib/api';
import type { DiscoveredDevice } from '@/lib/types';
import { CustomEq } from './CustomEq';

export function Preview({ profile }: { profile: Profile }) {
  return <div className="studio-stage flex min-h-[320px] flex-col overflow-hidden">
    <Headphone3D profile={profile} noise={null} eq={null} gameMode={false} spatialAudio={false} />
    <p className="pb-4 text-center text-xs text-ink-dim">{models[profile.model]} &middot; {profile.finish} &middot; 3D illustration</p>
  </div>;
}

type Device = { name: string; address?: string; paired: boolean; connected: boolean; model: Model };

export function Setup({ current, done, cancel }: { current: Profile | null; done: (p: Profile) => void; cancel: () => void }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [retry, setRetry] = useState(0);
  const [scanning, setScanning] = useState(true);
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<string>();
  const [paint, setPaint] = useState<Partial<Record<Model, Profile['finish']>>>({});
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const start = window.setTimeout(async () => {
      const [bt, usb] = await Promise.allSettled([
        invoke<[DiscoveredDevice, boolean][]>('bluetooth_audio'), invoke<string | null>('max5c_usb'),
      ]);
      if (!alive) return;
      const list: Device[] = bt.status === 'fulfilled' ? bt.value.map(([d, connected]) => ({
        name: d.name || 'Bluetooth audio', address: d.address, paired: d.paired, connected,
        model: identify(d.name) ?? 'other',
      })) : [];
      list.sort((a,b) => Number(b.connected)-Number(a.connected) || Number(b.paired)-Number(a.paired));
      if (usb.status === 'fulfilled' && usb.value) list.unshift({name: models.max5c, model:'max5c', connected:true, paired:false});
      if (bt.status === 'rejected') setError('Bluetooth unavailable. Check the Windows Bluetooth adapter.');
      const active = list.filter(d => d.connected);
      const selected = active.length === 1 ? active[0] : list.length === 1 ? list[0] : undefined;
      setChoice(selected ? selected.address ?? 'usb' : undefined);
      setDevices(list);
      setScanning(false);
    }, 0);
    return () => { alive = false; window.clearTimeout(start); };
  }, [retry]);
  const selected = devices.find(d => (d.address ?? 'usb') === choice);
  const model = selected?.model;
  const finish = model ? paint[model] ?? loadProfile(model)?.finish ?? 'Graphite' : 'Graphite';
  const profile = model ? { model, finish, address: selected?.address } : null;
  const needsWindows = selected?.address && !selected.connected && (!selected.paired || model !== 'max5c');
  async function proceed() {
    if (!selected || !profile || busy) return;
    setBusy(true);
    setError('');
    try {
      if (needsWindows) {
        await invoke('bluetooth_settings');
        setError('Pair or connect in Windows, then scan again.');
        return;
      }
      const link = await api.getConnectionState();
      if (selected.address && model === 'max5c') {
        if (link.phase !== 'connected' || link.address !== selected.address) {
          await api.connectDevice(selected.address, selected.name);
        }
      } else if (link.phase !== 'disconnected') await api.disconnectDevice();
      done(profile);
    } catch (e) { setError(normalizeError(e).message); }
    finally { setBusy(false); }
  }
  return <main className="app-bg h-full overflow-auto text-ink"><div className="mx-auto grid min-h-full max-w-5xl items-center gap-6 p-7 md:grid-cols-2">
    {profile ? <div className="device-enter" key={choice}><Preview profile={profile}/></div> :
      <div className="studio-stage relative grid min-h-72 place-items-center overflow-hidden text-accent">
        <div aria-hidden className="bt-beacon" data-scanning={scanning}>
          {[0,1,2].map(i => <span key={i} className="scan-ring" style={{animationDelay: `${i * -1.4}s`}}/>)}
          <svg width="62" height="62" viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
            <path d="M7 7 17 17 12 22V2L17 7 7 17" stroke="currentColor" opacity=".68"/>
            <path className="bt-trace" d="M7 7 17 17 12 22V2L17 7 7 17" pathLength="100" stroke="#edfff5"/>
          </svg>
        </div>
      </div>}
    <section className="grid min-w-0 gap-4">
      <div className="text-xs font-semibold tracking-widest text-accent">UGREEN STUDIO</div>
      <h1 className="text-3xl font-semibold" aria-live="polite">{scanning ? 'Searching for audio devices...' : devices.length ? 'Select a device' : 'No audio devices found'}</h1>
      <div className="flex justify-between gap-2 text-xs text-ink-dim">
        <span>Bluetooth &amp; USB audio</span>
        <button disabled={busy || scanning} className="flex items-center gap-2 text-accent" onClick={() => {
          setChoice(undefined); setDevices([]); setScanning(true); setError(''); setRetry(n => n+1);
        }}><RefreshCw size={14} className={scanning ? 'motion-safe:animate-spin' : ''}/>{scanning ? 'Scanning' : 'Scan again'}</button>
      </div>
      <div className="grid max-h-64 gap-2 overflow-auto">{devices.map((d,i) => {
        const id = d.address ?? 'usb';
        return <button key={id} disabled={busy} aria-pressed={choice === id} onClick={() => { setChoice(id); setError(''); }}
          style={{animationDelay:`${Math.min(i,6)*65}ms`}}
          className="device-enter flex items-center gap-3 rounded-2xl border border-line bg-panel p-3 text-left transition-colors hover:bg-panel-2 aria-pressed:border-accent aria-pressed:bg-accent/10">
          {d.address ? <Bluetooth size={20}/> : <Cable size={20}/>}
          <span className="min-w-0 flex-1"><strong className="block truncate text-sm">{d.name}</strong>
            <span className="font-mono text-xs text-ink-dim">{d.address ?? 'USB-C'}</span></span>
          <span className={d.connected ? 'text-xs text-accent' : 'text-xs text-ink-dim'}>{d.connected ? 'Connected' : d.paired ? 'Paired' : 'Nearby'}</span>
        </button>;
      })}</div>
      {model && <><p className="text-sm">Preview color &middot; {finish}</p><div className="flex gap-4">{(Object.keys(colors) as Profile['finish'][]).map(c =>
        <button key={c} aria-label={c} title={c} aria-pressed={finish === c} onClick={() => setPaint({ ...paint, [model]: c })} className="size-8 rounded-full border border-line-strong aria-pressed:outline-2 aria-pressed:outline-offset-4 aria-pressed:outline-accent" style={{ background: colors[c] }}/>)}</div></>}
      {profile && <button disabled={busy} className="rounded-full bg-accent py-3 font-semibold text-black disabled:opacity-60" onClick={() => void proceed()}>
        {busy ? 'Connecting...' : needsWindows ? 'Connect in Windows' : selected?.address && model === 'max5c' ? 'Connect' : model === 'max5c' ? 'Use USB audio' : 'Open local preview'}
      </button>}
      {error && <p className="text-xs text-warn" role="alert">{error}</p>}
      {!scanning && !needsWindows && <button disabled={busy} className="text-xs text-ink-dim" onClick={() => void invoke('bluetooth_settings').catch(() => setError('Open Windows Bluetooth settings.'))}>Windows Bluetooth settings</button>}
      {current && <button disabled={busy} onClick={cancel}>Cancel</button>}
    </section>
  </div></main>;
}

export function PreviewStudio({ profile }: { profile: Profile }) {
  return <main className="app-bg h-full overflow-auto text-ink"><div className="mx-auto grid max-w-5xl gap-5 p-6">
    <h1 className="text-2xl font-semibold">UGREEN Studio &middot; {models[profile.model]}</h1>
    <Preview profile={profile}/>
    <p className="text-sm text-ink-dim">Visualizer follows Windows default audio. Hardware controls are unavailable for this profile.</p>
    <CustomEq device={'preview:' + (profile.address ?? profile.model)}/>
  </div></main>;
}
