import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Panel } from "@/components/Panel";

const bands = [31,63,125,250,500,1000,2000,4000,8000,16000];
const flat = Array<number>(11).fill(0);
const key = "studio.eq.v1";
type Profile = { name: string; values: number[] };
const button = "rounded-xl border border-line bg-panel-2 px-3 py-2 hover:border-accent disabled:opacity-50";

function preview(player: HTMLAudioElement) {
  const ctx = new AudioContext();
  const pre = ctx.createGain();
  ctx.createMediaElementSource(player).connect(pre);
  let tail: AudioNode = pre;
  const filters = bands.map(hz => {
    const node = ctx.createBiquadFilter();
    node.type = "peaking";
    node.frequency.value = hz;
    node.Q.value = 1.414;
    tail.connect(node);
    tail = node;
    return node;
  });
  tail.connect(ctx.destination);
  return { ctx, update(values: number[]) {
    pre.gain.setTargetAtTime(10 ** ((values[0] ?? 0)/20), ctx.currentTime, 0.015);
    filters.forEach((node,i) => node.gain.setTargetAtTime(values[i+1] ?? 0, ctx.currentTime, 0.015));
  }};
}

function windows(values: number[] | null = null, disable = false) {
  return invoke<string>("windows_eq", { values, disable }).catch(String);
}

export function CustomEq({ device }: {device: string}) {
  const previewOnly = device === "max5c-usb" || device.startsWith("preview:");
  const draft = `${key}.draft.${device}`;
  const [values, setValues] = useState<number[]>(() => {
    try { return JSON.parse(localStorage.getItem(draft) ?? 'null') ?? flat; } catch { return flat; }
  });
  const [live,setLive] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; }
  });
  const [name, setName] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [status, setStatus] = useState("Checking Equalizer APO…");
  const [error, setError] = useState("");
  const [busy,setBusy] = useState(false);
  const player = useRef<HTMLAudioElement>(null);
  const graph = useRef<ReturnType<typeof preview> | null>(null);
  const url = useRef("");
  useEffect(() => {
    let live = true;
    if (!previewOnly) void windows().then(s => { if (live) setStatus(s); });
    return () => {
      live = false;
      void graph.current?.ctx.close();
      URL.revokeObjectURL(url.current);
    };
  }, [previewOnly]);
  useEffect(() => { graph.current?.update(enabled ? values : flat); }, [values, enabled]);
  useEffect(() => {
    try { localStorage.setItem(draft, JSON.stringify(values)); } catch { setError('Cannot save EQ draft'); }
    if (!live) return;
    const timer = window.setTimeout(async () => {
      const result = await windows(values);
      setStatus(result);
      if (!result.startsWith('APO profile linked')) setLive(false);
    }, 120);
    return () => clearTimeout(timer);
  }, [live,values,draft]);

  const change = (index: number, gain: number) => setValues(values.map((v,i) => i === index ? gain : v));
  const store = (next: Profile[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setProfiles(next);
      setError("");
    } catch { setError("Couldn't save presets locally."); }
  };
  const apply = async (action: "apply" | "off" | "check") => {
    setBusy(true);
    setLive(false);
    const result = await windows(action === "apply" ? values : null, action === "off");
    setStatus(result);
    if (action === 'apply' && result.startsWith('APO profile linked')) {
      setLive(true);
      setEnabled(false);
    }
    setBusy(false);
  };
  const title = name.trim();
  const others = profiles.filter(p => p.name !== title);
  const gains = values.slice(1);
  const peak = Math.max(0,...gains);
  return <Panel className="mb-6 space-y-4 text-xs text-ink">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="mr-auto text-lg font-semibold">Custom EQ · 10 bands</h2>
      <button className={button} onClick={() => setValues(flat)}>Reset</button>
      <button className={button} aria-pressed={enabled} onClick={() => setEnabled(!enabled)}>{enabled ? "Preview EQ on" : "Preview bypassed"}</button>
    </div>
    <div className="overflow-x-auto">
      <div className="min-w-[440px] rounded-2xl bg-accent/5 py-3">
        <svg viewBox="0 0 1000 100" className="h-20 w-full text-accent" preserveAspectRatio="none" aria-label="Band gains in dB">
          <path d="M0 50H1000" stroke="currentColor" strokeDasharray="5 5" opacity=".4"/>
          <polyline pathLength={1} fill="none" stroke="currentColor" strokeWidth="3" points={gains.map((v,i)=>`${50+i*100},${50-v*3.6}`).join(" ")}/>
          {gains.map((v,i)=><circle key={i} cx={50+i*100} cy={50-v*3.6} r="5" fill="currentColor"/>)}
        </svg>
        <div className="grid grid-cols-10">
          {bands.map((hz,i) => <label key={hz} className="flex flex-col items-center gap-2 tabular-nums">
            <span>{values[i+1]}</span>
            <input aria-label={`${hz} Hz gain in dB`} type="range" min={-12} max={12} step={0.5} value={values[i+1]} onChange={e=>change(i+1,e.target.valueAsNumber)} className="h-28 w-5 cursor-pointer accent-accent" style={{writingMode:"vertical-lr",direction:"rtl"}}/>
            {hz >= 1000 ? `${hz/1000}k` : hz}
          </label>)}
        </div>
      </div>
    </div>
    <label className="flex items-center gap-3">Preamp <input type="range" min={-12} max={0} step={0.5} value={values[0]} onChange={e=>change(0,e.target.valueAsNumber)} className="flex-1 accent-accent"/>{values[0]} dB</label>
    {peak + (values[0] ?? 0) > 0 && <button className={button} onClick={()=>change(0,-peak)}>Possible clipping · lower preamp to −{peak} dB</button>}
    <div className="flex flex-wrap gap-2">
      <input className={button} maxLength={40} placeholder="Preset name" value={name} onChange={e=>setName(e.target.value)}/>
      <button className={button} disabled={!title} onClick={()=>store([...others,{name:title,values}])}>{others.length < profiles.length ? "Update" : "Save preset"}</button>
      {profiles.map(p=><div key={p.name} className="flex rounded-xl bg-accent/10"><button className="px-3" onClick={()=>{setValues(p.values);setName(p.name);}}>{p.name}</button><button className="p-2" aria-label={`Delete ${p.name}`} onClick={()=>store(profiles.filter(item=>item!==p))}>×</button></div>)}
    </div>
    <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
      <label>Preview a local file <input className="mt-1 block max-w-56" type="file" accept="audio/*" onChange={e=>{
        const file = e.target.files?.[0];
        const audio = player.current;
        if (!file || !audio) return;
        try {
          graph.current ??= preview(audio);
          graph.current.update(enabled ? values : flat);
          audio.pause();
          URL.revokeObjectURL(url.current);
          url.current = URL.createObjectURL(file);
          audio.src = url.current;
          setError("");
        } catch { setError("Audio preview unavailable."); }
      }}/></label>
      <audio controls ref={player} className="h-10 flex-1" onPlay={()=>void graph.current?.ctx.resume()} onError={()=>setError("Cannot play this file. Try MP3 or WAV.")}/>
    </div>
    {error && <p role="alert">{error}</p>}
    {previewOnly ? <p className="text-ink-dim">Local preview only. Windows-wide EQ requires an Equalizer APO profile for this output.</p> : <fieldset disabled={busy} className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
      <strong className="mr-auto">Windows · Equalizer APO</strong>
      <button className={button} onClick={()=>void apply("check")}>Recheck</button>
      <button className={button} aria-pressed={live} onClick={()=>live ? setLive(false) : void apply("apply")}>{live ? 'Live updates on · Pause' : 'Enable live EQ'}</button>
      <button className={button} onClick={()=>void apply("off")}>Disable Studio EQ</button>
      <p role="status" className="w-full text-ink-dim">{status}</p>
    </fieldset>}
  </Panel>;
}
