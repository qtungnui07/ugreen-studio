// Run from the repo root: node scripts/showcase.cjs
const fs=require('fs'),http=require('http'),{spawn}=require('child_process'),path=require('path');
const temp=path.join(process.env.TEMP,'opencode');
const deluxe=process.argv.includes('--v7');
const cards=deluxe||process.argv.includes('--v6');
const beat=cards||process.argv.includes('--v5');
const demo=beat||process.argv.includes('--v4');
const js=require('../apps/desktop/node_modules/esbuild').buildSync({entryPoints:['scripts/showcase.ts'],define:{UI_DEMO:String(demo),BEAT:String(beat),CARDS:String(cards),DELUXE:String(deluxe)},nodePaths:[path.resolve('apps/desktop/node_modules')],bundle:true,write:false}).outputFiles[0].contents;
const pcm=Buffer.alloc(48000*20*2);
let seed=32;
for(const at of [0.05,2.2,5.5,9,13,16.9]){
 let low=0;
 for(let i=0;i<38400;i++){
  let t=i/48000,k=Math.round((at+t)*48000)*2;
  seed=(1664525*seed+1013904223)>>>0;
  low+=.14*(seed/2147483648-1-low);
  pcm.writeInt16LE(11000*(low*Math.exp(-70*(t-.2)**2)+.73*Math.sin(6.283*(48*t+.95*(1-Math.exp(-45*t))))*Math.exp(-11*t)),k);
 }
}
for(const at of [1.08,3.86,4.08,4.3,7.36,10.55,10.7,10.85,11,11.15,11.3,11.45,11.6,11.75,11.9,14.56,15.65,17.9])for(let i=0;i<4000;i++){
 let t=i/48000;pcm.writeInt16LE(7200*Math.exp(-93*t)*(Math.sin(5200*t)+.4*Math.sin(12700*t)),Math.round(48000*at+i)*2);
}
if(demo){
 pcm.fill(0);
 for(let i=0;i<960000;i++){
  const t=i/48000;seed=(1664525*seed+1013904223)>>>0;
  const wind=(seed/2147483648-1);
  let v=t<4.3?wind*.08*Math.min(1,t/4):0;
  for(const a of [.45,2.95,6.45,8.2,13.7,16.4,18.15]) v+=wind*.065*Math.exp(-23*(t-a)**2);
  for(const a of [1.6,4.3,5.8,7.2,9.15,9.9,10.6,11.35,12,12.8,14.6,16,18.2]){
   const d=t-a;if(d>=0&&d<.2)v+=.38*Math.exp(-70*d)*(Math.sin(5600*d)+wind*.6);
  }
  if(t>4.3)v+=.4*Math.sin((t-4.3)*380)*Math.exp(-18*(t-4.3));
  pcm.writeInt16LE(Math.round(v*28000),i*2);
 }
}
const sound=path.join(temp,'studio-foley.raw');fs.writeFileSync(sound,pcm);
const frames=fs.mkdtempSync(path.join(temp,'v3-'));console.log(frames);
let edge,n=0;
const srv=http.createServer(async(req,res)=>{
 if(req.url!='/frame')console.log(req.url);
 if(req.url==='/')res.setHeader('Content-Type','text/html; charset=utf-8');
 if(req.url==='/js')res.setHeader('Content-Type','application/javascript');
 if(req.url==='/')return res.end(`<meta charset=utf-8><script>window.onerror=(m,s,l)=>fetch('/err',{method:'POST',body:m+' line '+l})</script><script src="/js"></script>`);
 if(req.url==='/js')return res.end(js);
 const parts=[];for await(const p of req)parts.push(p);
 if(req.url==='/frame'){timer.refresh();fs.writeFileSync(path.join(frames,`${n++}.jpg`),Buffer.from(Buffer.concat(parts).toString(),'base64'));if(n%120===0)console.log(n+'/1200');return res.end('ok')}
 res.end();if(req.url==='/err'||req.url==='/done'){console.log(n,Buffer.concat(parts).toString());stop()}
});
function stop(){clearTimeout(timer);edge.kill();srv.close();if(n!==1200){console.error('Stopped at',n);process.exitCode=1;return}
const audio=beat?['-ss','18','-t','20','-i','Boom Cha La Ka.mp3','-map','0:v','-map','1:a']:['-f','s16le','-ar','48000','-ac','1','-i',sound];
const version=deluxe?'V7':cards?'V6':beat?'V5':demo?'V4':'V3';
const ff=spawn('ffmpeg',['-v','error','-y','-framerate','60','-i',path.join(frames,'%d.jpg'),...audio,'-c:a','aac','-b:a','256k','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','16','-movflags','+faststart',`UGREEN-Studio-${version}-1080p60.mp4`],{stdio:'inherit'});ff.on('exit',code=>{if(code===0){try{fs.rmSync(frames,{recursive:true,maxRetries:3})}catch{console.warn('Temporary directory retained')}}else process.exitCode=1})}
const timer=setTimeout(stop,18000);
srv.listen(0,'127.0.0.1',()=>{edge=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--no-first-run','--user-data-dir='+frames+'/browser','http://127.0.0.1:'+srv.address().port],{stdio:'ignore'})});
