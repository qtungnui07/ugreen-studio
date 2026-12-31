import * as T from 'three';
import {buildMax5c} from '../apps/desktop/src/components/max5c';
const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;
const g=canvas.getContext('2d')!,pi=Math.PI, sin=Math.sin,white='#faf9ff',ink='#0b0b10',muted='#b7b7c7';
const r=new T.WebGLRenderer({antialias:true,alpha:true});r.setSize(960,960);
const scene=new T.Scene(),cam=new T.PerspectiveCamera(34,1,.1,40),hp=new T.Group();scene.add(hp);buildMax5c(hp);
const light=new T.DirectionalLight(0xfff5ec,3),rim=new T.DirectionalLight(0xbacfff,5);rim.position.set(-3,2,-2);scene.add(light,rim,new T.HemisphereLight(0xffffff,0x9892aa,1.6));cam.position.z=7.8;
const clamp=(v:number)=>Math.min(1,Math.max(0,v));const step=(v:number)=>{v=clamp(v);return v*v*(3-2*v)};
let t=0,u=0,c='';const rise=(a:number,d=.55)=>1-(1-clamp((u-a)/d))**4;
function group(x,y,s,opacity,fn){g.save();g.translate(x,y);g.scale(s,s);g.globalAlpha*=clamp(opacity);fn();g.restore()}
function box(x,y,w,h,rad,fill,stroke=''){g.beginPath();g.roundRect(x,y,w,h,rad);g.fillStyle=fill;g.fill();if(stroke){g.strokeStyle=stroke;g.lineWidth=2;g.stroke()}}
function text(str,x,y,size,col=white,align='center',weight=650){g.fillStyle=col;g.font=`${weight} ${size}px "Segoe UI",sans-serif`;g.textAlign=align;g.textBaseline='middle';g.fillText(str,x,y)}
function line(pts,col,width=3){g.beginPath();for(const [x,y] of pts)g.lineTo(x,y);g.strokeStyle=col;g.lineWidth=width;g.lineCap='round';g.stroke()}
function aura(x,y,R,col){const grad=g.createRadialGradient(x,y,0,x,y,R);grad.addColorStop(0,col);grad.addColorStop(1,col.slice(0,7)+'00');g.fillStyle=grad;g.fillRect(x-R,y-R,2*R,2*R)}
function mark(x,y,s){group(x,y,s,1,()=>{[32,64,96,56,30].forEach((v,i)=>{const h=v*(1+.2*sin(t*8+i));box(i*22-52,-h/2,16,h,9,c)})})}
function cursor(x,y,moment){const a=rise(moment-.58,.58),press=step((u-moment)/.36);group(x+210*(1-a),y+140*(1-a),1-.22*sin(pi*press),a*(1-step((u-moment-.23)/.4)),()=>{if(press>0)box(-68*press,-68*press,136*press,136*press,90,'transparent',c);line([[0,0],[15,53],[25,34],[47,31],[0,0]],ink,6);g.fillStyle=white;g.fill()})}
function product(x,y,s,angle){hp.rotation.set(-.12,angle,.13);light.position.set(4*sin(t*2),3,4);rim.color.set(c);r.render(scene,cam);g.drawImage(r.domElement,x-480*s,y-480*s,960*s,960*s)}
function words(str,x,y,size,a,align='left'){const p=rise(a);group(x,y+65*(1-p),1,p,()=>text(str,0,0,size,white,align))}
function panel(w,h){box(-w/2,-h/2,w,h,44,'#19191ff7','#ffffff28')}
declare const UI_DEMO:boolean;
declare const CARDS:boolean;
declare const DELUXE:boolean;
function featureFilm(){
 const W='#fbfbfc',grey='#aaaab4',black='#09090b',accent='#bdffd8';c=W;
 g.fillStyle='#050506';g.fillRect(0,0,1920,1080);
 aura(960+130*sin(t*.43),-310,1020,'#ffffff24');
 for(let k=0;k<370;k++)box((k*127.73)%1920,(k*329.43+1200-t*3)%1100,1.6,1.6,1,'#ffffff30');
 const enter=(at,d=.52)=>1-(1-clamp((u-at)/d))**4;
 function pop(at,x,y,fn,dx=0,dy=58){const p=enter(at);if(!p)return;group(x+dx*(1-p),y+dy*(1-p),1,p,()=>{if(DELUXE&&p<.96)g.filter=`blur(${8*(1-p)}px)`;fn()})}
 function plate(w,h,on=false){const grad=g.createLinearGradient(0,-h/2,0,h/2);grad.addColorStop(0,on?'#303036':'#1c1c21');grad.addColorStop(1,'#101013');g.save();g.shadowColor='#000a';g.shadowBlur=30;g.shadowOffsetY=16;box(-w/2,-h/2,w,h,30,grad,on?'#ffffffa0':'#ffffff28');g.restore()}
 function title(at,x,y,tag,lines,align='center'){
  pop(at,x,y,()=>text(tag,0,0,23,grey,align,550));lines.forEach((v,i)=>pop(at+.09+i*.07,x,y+83+89*i,()=>text(v,0,0,78,W,align,620)));
 }
 function toggle(x,y,a){const p=step((u-a)/.23);box(x-47,y-25,94,50,25,'#414147');group(x,y,1,p,()=>box(-47,-25,94,50,25,W));box(x-41+44*p,y-19,38,38,19,p>.5?black:W)}
 function pointer(x,y,at){const p=enter(at-.54,.54),q=step((u-at)/.31);group(x+153*(1-p),y+96*(1-p),.88-.15*sin(q*pi),p*(1-step((u-at-.21)/.31)),()=>{if(q>0)group(0,0,1,1-q,()=>box(-57*q,-57*q,114*q,114*q,60,'transparent',W));line([[0,0],[6,44],[17,32],[27,49],[35,44],[24,28],[40,25],[0,0]],black,5);g.fillStyle=W;g.fill()})}
 function sceneAt(start,end,fn){if(t<start||t>end)return;u=t-start;const leave=end>=20?0:step(1-(end-t)/.39);group(0,-97*leave,1,1-leave,()=>{if(leave>.03)g.filter=`blur(${leave*9}px)`;fn()})}
 if(DELUXE){
  const a=step((t-14.98)/1.65);aura(960,600,810,`#669eee${Math.round(9+19*a).toString(16).padStart(2,'0')}`);
  for(const cut of [0,2.16,5.6,9.03,12.89,16.32]){
   const p=clamp((t-cut+.38)/.93);if(!p||p===1)continue;
   group(0,0,1,sin(pi*p),()=>{
    for(let k=0;k<13;k++){
     const pts=[];
     for(let i=0;i<=180;i++){
      const x=i/180,dist=x-1.62*p+.31;
      const y=542+Math.exp(-dist*dist*30)*(125*sin(dist*25+k*.11)+k*6-36);
      pts.push([1920*x,y]);
     }
     line(pts,k===6?'#d8fff2af':'#b8dfff30',1.6);
    }
   });
  }
 }
 sceneAt(0,2.26,()=>{
  const p=enter(.38,.73);group(960-351*p,530,1,enter(0),()=>mark(0,0,1.1));
  g.save();g.beginPath();g.rect(1040-350*p,430,750,190);g.clip();text('UGREEN Studio',DELUXE?308+750*p:690+375*p,527,95,W,'center',700);g.restore();
  pop(.86,960,650,()=>text('HiTune Max5c',0,0,31,grey),0,20);
 });
 sceneAt(1.91,5.75,()=>{
  title(.1,960,155,'B L U E T O O T H',['Bật tai nghe. Studio tự tìm.']);
  const ok=enter(1.59,.38);
  for(let i=0;i<3;i++){const q=clamp((u-.26-i*.2)/1.41);if(q>0&&q<1)group(960,524,1,sin(q*pi)*.5,()=>{const r=155+350*q;box(-r,-r,2*r,2*r,r,'transparent','#ffffff77')})}
  pop(.31,960,506,()=>{plate(770,202);product(-264,0,.242,-.76+.15*sin(t));text('HiTune Max5c',-127,-28,39,W,'left');text(ok>.3?'Đã kết nối':'Đang tìm thiết bị…',-127,32,28,ok>.3?accent:grey,'left',450);group(286,0,1,ok,()=>{box(-32,-32,64,64,32,accent);line([[-14,0],[-4,10],[15,-11]],black,6)})});
  pop(1.72,960,682,()=>{plate(710,99);text('Pin tai nghe',-305,0,27,W,'left');const p=enter(1.83,.67);box(-68,-8,251,16,10,'#333338');box(-68,-8,251*p*.86,16,10,W);text(`${Math.round(86*p)}%`,305,0,28,W,'right')});
  pop(2.13,960,803,()=>{plate(710,98);text('Tự động kết nối lại',-305,0,27,W,'left');toggle(252,0,2.45)});
  if(DELUXE){pointer(1211,802,2.44);const q=step((u-1.59)/.72);if(q>0&&q<1)group(1246,506,1,1-q,()=>{aura(0,0,96,'#91ffd977');const r=34+89*q;box(-r,-r,2*r,2*r,r,'transparent',accent)})}
 });
 sceneAt(5.37,9.17,()=>{
  const chosen=step((u-1.95)/.32);
  title(.17,1090,362,'N O I S E   C O N T R O L',['Giảm tiếng ồn.','Giữ tập trung.'],'left');
  pop(.08,589,467,()=>{aura(0,-20,408,'#ffffff44');box(-293,-293,586,586,293,black,'#ffffff70');
   for(let i=0;i<92;i++){let h=3+(1-chosen)*82*(.5+.5*sin(i*.42+u*6));box(-412+i*9,-h,4,2*h,2,'#ffffff77')}
   if(DELUXE){for(let n=0;n<3;n++){const s=clamp((u-1.95-n*.1)/.75),r=285-145*s;if(s>0&&s<1)group(0,0,1,sin(pi*s),()=>box(-r,-r,2*r,2*r,r,'transparent',accent))}aura(0,0,291,'#9fd9ff40')}
   product(0,-31,.59,-.96+.18*u)});
  ['Adaptive','Deep','Off'].forEach((v,k)=>pop(.57+k*.14,359+230*k,765,()=>{plate(217,94);const a=k===1?chosen:k===0?1-chosen:0;group(0,0,1,a,()=>box(-108,-47,216,94,29,W));text(v,0,0,29,a>.5?black:W)}));
  pointer(596,775,1.95);pop(2.12,1090,632,()=>text('●   Deep đang bật',0,0,28,accent,'left'));
 });
 sceneAt(8.79,12.99,()=>{
  title(.1,960,147,'E Q U A L I Z E R',['Chọn chất âm của bạn.']);
  const spread=enter(.62,.8);
  for(const k of [0,2,1]){const x=960+(k-1)*493*spread;
   pop(k===1?.27:.64,x,539,()=>{plate(455,319,k===1);g.save();g.beginPath();g.roundRect(-214,-146,428,207,21);g.clip();g.fillStyle=black;g.fillRect(-214,-146,428,207);
    for(let j=0;j<32;j++){const pts=[];for(let b=0;b<=90;b++){const z=b/45-1;const y=k===0?53*sin(3*z+j*.09+u)*Math.exp(-z*z):k===1?70*sin(6*z-u*2+j*.055)*(1-z*z):60*Math.cos(4*z+j*.07+u*.8);pts.push([z*218,-71+y+j*1.9])}line(pts,k===1?'#e1deffba':'#ffffff85',1.4)}g.restore();text(['Classic','Bass','Jazz'][k],-185,105,33,W,'left');if(k===1)pop(1.05,148,103,()=>{box(-48,-17,96,34,17,accent);text('ACTIVE',0,0,17,black)})},0,38)
  }
  const drag=DELUXE?step((u-2.81)/.48):0;
  pop(1.45,960,822,()=>{plate(936,179);const pts=[];for(let k=0;k<10;k++){const x=-396+k*88,y=-12-[34,28,17,4,-6,-12+39*drag,-4,6,11,15][k]*enter(1.69+k*.075,.59);box(x-3,-57,6,90,4,'#ffffff33');pts.push([x,y]);text(['31','63','125','250','500','1k','2k','4k','8k','16k'][k],x,59,18,grey)}line(pts,W,2);for(const [x,y] of pts)box(x-8,y-8,16,16,8,W)});
  if(DELUXE){const show=enter(2.42,.36)*(1-step((u-3.48)/.29));group(1004,822-39*drag,1,show,()=>{aura(0,0,46,'#94efceaa');box(-10,-10,20,20,10,accent);box(-60,-78,120,46,19,accent);const db=Math.round(-2+6*drag);text(`${db>0?'+':''}${db} dB`,0,-55,22,black)});pointer(1005,824-39*drag,2.86)}
 });
 sceneAt(12.63,16.49,()=>{
  title(.08,266,354,'M O D E S',['Một chạm,','đổi chế độ.'],'left');
  for(let k=0;k<2;k++)pop(.23+k*.43,1315,422+k*189,()=>{plate(675,161);const on=1.12+k*1.29;group(-250,0,1,1,()=>{if(k) {for(let n=0;n<3;n++){g.beginPath();g.ellipse(0,0,42,17,u*.52+n*pi/3,0,2*pi);g.strokeStyle=W;g.lineWidth=2;g.stroke()}}else mark(0,0,.62)});text(k?'Spatial audio':'Game mode',-164,0,34,W,'left');toggle(232,0,on)},120,0);
  pointer(1546,425,1.12);pointer(1546,615,2.41);
 });
 sceneAt(16.11,20,()=>{
  pop(.02,960,500,()=>{aura(0,0,423,'#ffffff39');
   function orbit(front:boolean){if(!DELUXE)return;
    for(let k=0;k<3;k++)group(0,0,1,enter(.05+.12*k,.72),()=>{
     g.rotate((k-1)*.62);const rx=332+k*14,ry=107+17*k;
     const phi=u*1.95+k*2*pi/3;g.beginPath();g.ellipse(0,0,rx,ry,0,front?0:pi,front?pi:2*pi);g.strokeStyle='#acdaff57';g.lineWidth=1.5;g.stroke();
     for(let n=25;n>=0;n--){const a=phi-n*.023;if((sin(a)>0)!==front)continue;const x=rx*Math.cos(a),y=ry*sin(a),r=6*(1-n/26);if(!n)aura(x,y,48,'#9cfadfff');box(x-r,y-r,2*r,2*r,r,accent)}
    });
   }
   orbit(false);product(0,0,.72,DELUXE?-1.48+1.11*enter(.02,2.55)-.19*sin(2*u):-.97+.16*u);orbit(true)});
  ['Deep','Bass','Game mode','Spatial audio'].forEach((v,k)=>{const d=k%2?1:-1,y=k<2?360:662;const p=enter(.25+.19*k,.76);
   group(960,515,1,p,()=>{g.beginPath();g.moveTo(d*196,0);g.bezierCurveTo(d*337,0,d*307,y-515,d*478,y-515);g.setLineDash([560*p,600]);g.strokeStyle='#ffffff96';g.lineWidth=2;g.stroke();g.setLineDash([])});
   pop(.59+k*.19,960+d*634,y,()=>{plate(322,92);box(-131,-6,12,12,6,accent);text(v,-93,0,29,W,'left')},-d*67,0)});
  pop(1.76,960,895,()=>text(DELUXE?'Tất cả trong tầm tay.':'Mọi tùy chỉnh trong một nơi.',0,0,58,W));
 });
}
declare const BEAT:boolean;
function demoFrame(){
 const seconds=t;
 const phase=((seconds-.035)*140/60+1)%1;
 const pulseBeat=BEAT && (seconds<14.68||seconds>16.30)?Math.exp(-phase*6):0;
 if(BEAT){
  const keys=[[0,0],[1.75,1.6],[2.61,2.45],[4.32,4.3],[5.61,5.8],[7.32,7.2],[9.04,9.15],[9.89,9.9],[10.32,10.6],[11.18,11.35],[12.04,12],[12.89,12.8],[14.61,14.6],[16.32,16],[18.04,17.55],[20,20]];
  const k=keys.findIndex(v=>v[0]>seconds),a=keys[k-1],b=keys[k];t=a[1]+(seconds-a[0])*(b[1]-a[1])/(b[0]-a[0]);
 }
 const ease=(a,b)=>step((t-a)/(b-a));
 const track=(keys:number[][])=>{let a=keys[0];for(const b of keys.slice(1)){if(t<b[0])return b.slice(1).map((v,k)=>a[k+1]+(v-a[k+1])*ease(a[0],b[0]));a=b}return a.slice(1)};
 const [cx,cy,z]=track([[0,720,420,.88],[.9,720,420,1.16],[1.3,720,420,1.16],[2.3,500,455,1.52],[2.65,500,455,1.52],[3.95,1100,233,2.3],[4.7,1100,233,2.3],[5.6,1100,460,2],[6.1,1100,460,2],[7,697,222,2.05],[7.35,697,222,2.05],[8.2,720,409,1.22],[8.55,720,409,1.22],[9.25,406,457,2.05],[10,406,457,2.05],[10.85,628,470,2.05],[11.42,628,470,2.05],[12.1,1070,435,2.1],[12.96,1070,435,2.1],[13.65,720,402,1.27],[14.53,720,402,1.27],[15.1,720,420,1.16],[15.9,1100,660,2.18],[16.34,1100,660,2.18],[17.55,720,420,1.16],[20,720,420,1.16]]);
 const [mx,my]=track([[0,1050,900],[.8,780,696],[1.55,408,506],[1.6,408,506],[2.45,687,476],[2.8,687,476],[3.55,1070,307],[4.15,1202,209],[4.63,1202,209],[5.63,1120,455],[6.13,1120,455],[6.6,863,226],[7.1,680,52],[7.55,680,52],[8.35,472,303],[9,321,464],[9.15,321,464],[9.9,321,380],[10.5,549,464],[10.6,549,464],[11.35,549,512],[11.97,1119,464],[12,1119,464],[12.8,1119,404],[13,1119,404],[13.87,668,269],[14.48,477,52],[14.8,477,52],[15.44,978,470],[15.91,1298,673],[16.42,1298,673],[17.65,815,778],[18.1,770,935]]);
 c='#ffaacf';const pink=c,purple='#c9b4ff',eq=t>=7.2&&t<14.6;
 g.fillStyle='#0d0916';g.fillRect(0,0,1920,1080);aura(410,180,960,'#9d7afa66');aura(1530,901,850,'#ff75b844');
 const end=BEAT?0:ease(17.9,18.66);
 g.save();g.translate(960,540);g.scale(1+.015*pulseBeat,1+.015*pulseBeat);g.translate(-960,-540);
 const whip=BEAT?Math.max(...[2.95,6.58,7.22,14.61,16.6].map(at=>Math.exp(-110*(t-at)**2))):0;
 if(whip>.04)g.filter=`blur(${whip*6}px)`;
 group(960,540+80*(1-ease(0,.85)),z*(1-.13*end),ease(0,.48)*(1-end),()=>{
 g.translate(-cx,-cy);g.save();box(0,0,1440,840,35,'#191725','#ffffff36');g.clip();
 mark(54,52,.36);text('UGREEN Studio',90,51,22,white,'left');box(428,24,600,56,28,'#292539','#ffffff25');
 ['Studio','Noise','Equalizer','Audio','Device','About'].forEach((v,k)=>{const x=478+k*100;const active=k===(eq?2:0);if(active)box(x-47,29,94,46,23,pink);text(v,x,52,17,active?ink:muted)});
 box(1148,34,120,36,18,'#ffb1cb12','#ffb1cb55');text('● Connected',1208,52,15,pink);box(1285,29,120,46,15,'#322f44');text('Devices',1345,52,17);
 function pill(x,y,w,label,active,at){let hit=Math.abs(mx-x)<w/2&&Math.abs(my-y)<23;let a=step((t-at)/.25);group(x,y,1+(hit?.03:0)-.09*sin(pi*a),1,()=>{if(active)aura(0,0,w*.8,'#ff97ca24');box(-w/2,-22,w,44,14,active?pink:hit?'#564461':'#342f46',active?pink:'#ffffff18');text(label,0,0,17,active?ink:white)})}
 if(!eq){g.save();box(30,103,917,705,36,'#433957');g.clip();aura(763,532,740,'#ff849b47');aura(165,442,690,'#809aff55');
 for(let i=0;i<64;i++){const x=40+i*137%895,y=200+i*277%550;g.globalAlpha=.22+.18*sin(i+3*t);text('✦',x,y,i%8?10:29)}g.restore();
 text('HiTune Max5c',66,161,40,white,'left');text('Drag to rotate',68,203,17,muted,'left');text('Battery   86%',898,160,19,white,'right');
 const deep=ease(4.3,4.54);for(let k=0;k<104;k++){const q=k*2*pi/104,x=486+311*Math.cos(q),y=671+83*sin(q),h=5+(1-deep+pulseBeat)*46*(.5+.5*sin(q*7+10*t));box(x,y-h,6,h,3,pink)}
 product(485,462,.73+.025*pulseBeat,-.83+1.48*ease(1.6,2.6)+.06*sin(t*2)-(BEAT?1.55*ease(16,18.75):0));
 function card(y,h,label,color){box(970,y,440,h,26,'#292539','#ffffff22');box(994,y+23,29,29,10,color);text(label,1036,y+37,21,white,'left')}
 card(103,193,'Noise control','#abe3ff');card(312,239,'Equalizer',purple);card(567,200,'Modes',pink);
 ['Adaptive','Deep','Medium','Light','Transparency','Off'].forEach((v,k)=>pill(1054+136*(k%3),209+54*Math.floor(k/3),128,v,k===(t>=4.3?1:0),k===1?4.3:-2));
 ['Classic','Pop','Bass','Jazz','Electronic','Rock','Treble','Classical'].forEach((v,k)=>pill(1049+95*(k%4),401+54*Math.floor(k/4),90,v,k===(t>=5.8?5:0),k===5?5.8:-2));
 text('On-device presets',997,514,16,muted,'left',400);pill(1088,673,188,'Game mode',false,-1);pill(1294,673,188,'Spatial audio',t>=16,16);
 if(t>16){const p=ease(16,17.35);for(let n=0;n<3;n++){const a=.45*n-.42+t*.05,rx=220+90*p+24*pulseBeat,ry=84+45*p+14*pulseBeat;g.beginPath();g.ellipse(487,478,rx,ry,a,0,2*pi);g.strokeStyle='#ffb9dc99';g.lineWidth=2;g.stroke();if(BEAT)group(487,478,1,1,()=>{g.rotate(a);let x=rx*Math.cos(t*3+n*2),y=ry*sin(t*3+n*2);aura(x,y,44,'#ff96e1dd');box(x-6,y-6,12,12,6,white)})}}
 }else{group(0,36*(1-ease(7.2,7.6)),1,ease(7.2,7.48),()=>{
 text('Sound profile',86,158,41,white,'left');box(84,214,1272,533,32,'#292539','#ffffff26');text('Custom EQ  ·  10 bands',143,268,25,white,'left');text('Preview EQ on',1286,268,18,pink,'right');
 const pts=[];const d=[0,7*ease(9.15,9.9),0,-4*ease(10.6,11.35),0,0,0,0,5*ease(12,12.8),0];
 line([[157,464],[1283,464]],'#ffffff18');d.forEach((v,k)=>{const x=207+114*k,y=464-v*12;pts.push([x,y]);box(x-4,320,8,288,4,'#ffffff18');box(x-4,y,8,608-y,4,'#ffb3d455');text(['31','63','125','250','500','1k','2k','4k','8k','16k'][k],x,648,20,muted);text(`${v>0?'+':''}${Math.round(v)} dB`,x,691,18,v?pink:muted)});line(pts,pink,5);for(const [x,y] of pts){aura(x,y,52,'#ff9dc766');box(x-13,y-13,26,26,14,white);box(x-8,y-8,16,16,9,pink)}
 })}g.restore();
 });
 const x=960+(mx-cx)*z,y=540+(my-cy)*z;
 const clicks=[1.6,4.3,5.8,7.2,9.15,10.6,12,14.6,16];const pulse=step((t-Math.max(...clicks.filter(v=>v<=t)))/.37);
 group(x,y,1-.2*sin(pi*pulse),ease(.58,1)*(1-ease(17.35,17.9)),()=>{if(pulse<1){g.globalAlpha=1-pulse;box(-63*pulse,-63*pulse,126*pulse,126*pulse,90,'#ffb5d555',white);g.globalAlpha=1}g.shadowColor='#0009';g.shadowBlur=12;line([[0,0],[4,45],[15,34],[25,53],[34,48],[24,30],[40,29],[0,0]],ink,5);g.fillStyle=white;g.fill()});
 g.restore();
 if(BEAT){
  const captions=[[.46,2.59,'01','Xoay để khám phá'],[3.04,4.98,'02','Chống ồn sâu'],[5.09,6.38,'03','Chọn chất âm'],[8.12,13.46,'04','Tinh chỉnh 10 dải tần'],[15.08,17.45,'05','Âm thanh không gian']];
  for(const [a,b,id,title] of captions as [number,number,string,string][]){if(seconds<a||seconds>b)continue;
   const f=step((seconds-a)/.23)*step((b-seconds)/.2),x=id==='04'?960:394,y=id==='04'?980:891;
   group(x,y+40*(1-f),.94+.06*f,f,()=>{box(-304,-49,608,98,49,'#0d0c15f2','#ffffff31');box(-289,-35,70,70,35,pink);text(id,-254,0,28,ink);text(title,-187,-1,36,white,'left');for(let k=0;k<6;k++){const h=10+36*(.3+pulseBeat)*(.55+.45*sin(k*1.5+seconds*12));box(212+k*12,-h/2,6,h,3,pink)}})
  }
 }else group(960,540+40*(1-end),.9+.1*end,end*(1-ease(19.72,20)),()=>{mark(-395,-25,1.24);text('UGREEN Studio',84,-30,104);text('Âm thanh theo cách của bạn.',0,96,42,pink,'center',500)})
}
function draw(i){t=i/60;if(CARDS)return featureFilm();if(UI_DEMO)return demoFrame();const cuts=[0,2.2,5.5,9,13,16.9,20];const j=cuts.findIndex(v=>v>t)-1;u=t-cuts[j];const left=cuts[j+1]-t;c=['#ffb6d7','#aebfff','#94efce','#d1a7ff','#78e6fa','#ffb6d7'][j];
 g.fillStyle=ink;g.fillRect(0,0,1920,1080);aura(950+sin(t)*380,-350,1040,c+'2a');aura(1500,1050,750,c+'11');
 for(let k=0;k<460;k++){const x=k*257%1920,y=(k*691-t*8+1080)%1080;g.fillStyle='#ffffff22';g.fillRect(x,y,2,2)}
 const exit=step(1-left/.34);group(960,540-60*exit,1-.12*exit,1-exit,()=>{g.translate(-960,-540);
 if(j===0||j===5){const p=rise(.32,.78);for(let k=0;k<86;k++){let x=k*23,h=(15+105*(.5+.5*sin(k*.24-t*5))**2)*(1-p)+3;box(x,533-h,7,2*h,4,c+'45')}
 group(960,530,1,step(u/.27),()=>{box(-590*p,-125,1180*p,245,90,ink);mark(-445*p,0,3.6-2.25*p);group(92,0,.93+.07*p,p,()=>text('UGREEN Studio',0,0,111))});
 words(j?'HiTune Max5c   /   Windows':'Bạn muốn nghe thế nào?',960,680,43,.82,'center');
 }else{
 const tags=['','Kết nối','Chống ồn','Equalizer','Chế độ'];mark(126,94,.55);text('UGREEN Studio',176,92,33,white,'left');text('HiTune Max5c',1810,92,30,muted,'right',500);
 for(let k=0;k<4;k++){box(708+k*130,999,114,7,4,'#ffffff26');box(708+k*130,999,114*(k<j-1?1:k===j-1?u/(u+left):0),7,4,c)}
 if(j===1){const p=rise(.28,1.1);aura(1330,535,530,c+'6a');product(1350,545,.98,-1.72+1.1*p+.15*sin(t*2));words('Bật tai nghe.',160,362,94,.5);words('Để Studio tìm.',160,476,94,.63);
 const ok=rise(1.65,.4);group(468,672,1,rise(.78),()=>{panel(610,148);mark(-233,0,.8);text('HiTune Max5c',-150,-27,37,white,'left');text(ok>.5?'Đã kết nối':'Đang tìm…',-150,29,30,ok>.5?'#94efce':muted,'left',500);for(let a=0;a<3;a++)box(170+a*26,-9,16,16,8,ok>.5?'#94efce':sin(t*9-a)>0?c:'#ffffff44')});
 }if(j===2){const p=rise(1.86,.6);aura(480,540,540,c+'44');for(let n=0;n<5;n++){const rad=278+38*n+sin(t*5+n)*13;group(485,545,1-.29*p,.6-.48*p,()=>box(-rad,-rad,2*rad,2*rad,rad,'transparent',c+'77'))}product(480,530,.9,.97-.52*rise(.35,2.8));words('Giảm tiếng ồn.',966,323,92,.5);words('Tập trung nghe.',966,433,92,.65);
 group(1338,679,1,rise(.66),()=>{panel(782,245);text('Noise control',-340,-66,34,white,'left');['Adaptive','Deep','Off'].forEach((v,k)=>{const active=k===(p>.3?1:0);box(-342+234*k,-9,218,87,23,active?c:'#292930');text(v,-233+234*k,33,32,active?ink:white)})});cursor(1346,726,1.86);
 }if(j===3){words('Chỉnh từng dải tần.',960,231,85,.47,'center');group(960,598+90*(1-rise(.55)),1,rise(.5),()=>{panel(1340,530);text('Custom EQ',-592,-196,37,white,'left');text('10 BANDS',594,-196,24,c,'right');const pts=[];
 ['31','63','125','250','500','1k','2k','4k','8k','16k'].forEach((f,k)=>{const x=-540+120*k,y=18-[102,82,40,-18,-47,-28,14,63,87,48][k]*rise(1.55+.15*k,.5);pts.push([x,y]);box(x-4,-112,8,260,4,'#ffffff20');box(x-4,y,8,148-y,4,c+'88');text(f,x,202,26,muted)});line(pts,c,4);for(const [x,y] of pts){box(x-17,y-17,34,34,17,white);box(x-9,y-9,18,18,9,c)}});
 }if(j===4){words('Chạm để đổi chế độ.',960,235,85,.45,'center');['Game mode','Spatial audio'].forEach((name,k)=>{const on=rise(1.56+1.09*k,.45),a=rise(.55+.16*k);group(610+700*k,600+100*(1-a),a, a,()=>{panel(646,455);aura(0,-65,220,c+'22');for(let m=0;m<55;m++){let q=m*2*pi/55+t*.3,h=16+on*48*(.5+.5*sin(q*6+t*7));if(k)line([[100*Math.cos(q),-64+64*sin(q)],[(100+h)*Math.cos(q),-64+(64+h)*sin(q)]],c,5);else{let v=(1+sin(m*.34+t*7)*on)*42;box(-219+8*m,-64-v/2,4,v,2,c)}}text(name,-268,147,39,white,'left');box(146,113,122,68,40,on>.4?c:'#42424c');box(154+54*on,121,52,52,30,on>.4?ink:white)});cursor(818+k*700,750,1.56+1.09*k)})}
 const cover=step((u-.26)/.37);if(cover<1)group(0,-1080*cover,1,1,()=>{box(0,0,1920,1080,0,c);text('0'+j+'   /   '+tags[j],960,540+50*(1-rise(0,.24)),122,ink)})
 }});
}
(async()=>{await fetch('/ready');for(let i=0;i<1200;i++){draw(i);await fetch('/frame',{method:'POST',body:canvas.toDataURL('image/jpeg',.96).split(',')[1]})}await fetch('/done')})().catch(e=>fetch('/err',{method:'POST',body:String(e)}));
