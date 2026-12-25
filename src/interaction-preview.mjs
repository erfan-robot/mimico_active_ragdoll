// Fixed-tick actor-only rehearsal fixture. It describes mock-host positions,
// target animation samples and pre-authored visual cues, not game actions
// or hit detection. Sampling never modifies a host or an engine world.
const deepFreeze=x=>{if(x&&typeof x==="object"){Object.values(x).forEach(deepFreeze);Object.freeze(x);}return x;};
export const INTERACTION_PREVIEW=deepFreeze({
  format:"mimico.interaction-preview/v1",tickRate:60,durationTicks:720,
  title:"Interaktions-Replay · Rollenwechsel",
  actors:["A","B"],
  // [tick, A.x, A.z, B.x, B.z]; units metres; horizontal mock host only.
  roots:[
    [0,-1.06,-.18,1.06,.18],
    [48,-.77,-.06,.9,.13],
    [90,-.55,.02,.56,.07],
    [125,-.60,.05,.79,.24],
    [180,-.89,.26,.92,-.13],
    [222,-.72,.24,.63,-.04],
    [255,-.55,.15,.52,-.04],
    [295,-.82,-.10,.63,-.13],
    [348,-.97,-.30,.85,.23],
    [390,-.67,-.29,.77,.13],
    [435,-.53,-.13,.53,.06],
    [473,-.58,-.12,.83,.31],
    [520,-.78,.08,.91,.32],
    [565,-.61,.12,.64,.20],
    [602,-.57,.18,.51,.08],
    [640,-.9,.05,.66,-.02],
    [690,-1.06,-.18,1.06,.18],
    [720,-1.06,-.18,1.06,.18]
  ],
  tracks:{
    // The clips use the two already validated original source assets.
    // The host chooses each actor's independent sampling time.
    A:[
      {start:48,end:112,clip:"punch",fadeIn:12,fadeOut:18},
      {start:254,end:334,clip:"receive",fadeIn:12,fadeOut:21},
      {start:389,end:458,clip:"punch",fadeIn:11,fadeOut:17},
      {start:601,end:681,clip:"receive",fadeIn:10,fadeOut:22}
    ],
    B:[
      {start:89,end:167,clip:"receive",fadeIn:10,fadeOut:20},
      {start:215,end:277,clip:"punch",fadeIn:12,fadeOut:15},
      {start:434,end:514,clip:"receive",fadeIn:12,fadeOut:22},
      {start:560,end:624,clip:"punch",fadeIn:11,fadeOut:18}
    ]
  },
  // These are pre-authored staging markers. They are never inferred from
  // Havok contacts; they produce only cosmetic reactions.
  cues:[
    {tick:91,id:1,actor:"B",region:"torso",intensity:.82},
    {tick:256,id:2,actor:"A",region:"leftArm",intensity:.72},
    {tick:436,id:3,actor:"B",region:"head",intensity:.86},
    {tick:603,id:4,actor:"A",region:"torso",intensity:.9}
  ],
  phases:[
    {tick:0,label:"Annäherung"},
    {tick:48,label:"A · Originalanimation"},
    {tick:91,label:"B · visuelle Reaktion"},
    {tick:180,label:"Abstand und Rollenwechsel"},
    {tick:215,label:"B · Originalanimation"},
    {tick:256,label:"A · visuelle Reaktion"},
    {tick:348,label:"Neue Position"},
    {tick:389,label:"A · Originalanimation"},
    {tick:436,label:"B · visuelle Reaktion"},
    {tick:520,label:"Kurze Distanzänderung"},
    {tick:560,label:"B · Originalanimation"},
    {tick:603,label:"A · visuelle Reaktion"},
    {tick:690,label:"Zurück zur Ausgangspose"}
  ]
});
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const ACTORS=["A","B"];
const CLIP_DURATION=Object.freeze({punch:1,receive:37/30});
const validTick=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;

export function validateInteractionPreview(f){
  if(f?.format!=="mimico.interaction-preview/v1"||f.tickRate!==60||!validTick(f.durationTicks,1800)||f.durationTicks<60||
     !Array.isArray(f.actors)||f.actors.join("|")!=="A|B")
    throw Error("Invalid interaction preview format");
  const max=f.durationTicks;
  if(!Array.isArray(f.roots)||f.roots.length<2||f.roots.length>200||f.roots[0][0]!==0||f.roots.at(-1)[0]!==max)
    throw Error("Invalid root track extent");
  let previous=-1;
  for(const key of f.roots){
    if(!Array.isArray(key)||key.length!==5||!validTick(key[0],max)||key[0]<=previous||
       !key.slice(1).every(x=>Number.isFinite(x)&&Math.abs(x)<=3)||key[3]-key[1]<.5)
      throw Error("Invalid root key");
    previous=key[0];
  }
  for(const name of ACTORS){
    const track=f.tracks?.[name];if(!Array.isArray(track)||track.length>100)throw Error("Invalid actor track");
    let end=-1;
    for(const c of track){
      if(!Object.hasOwn(CLIP_DURATION,c.clip)||!validTick(c.start,max)||!validTick(c.end,max)||c.start<end||c.end<=c.start||
         !validTick(c.fadeIn,c.end-c.start)||!validTick(c.fadeOut,c.end-c.start)||c.fadeIn+c.fadeOut>c.end-c.start)
        throw Error("Invalid clip track");
      end=c.end;
    }
  }
  let lastTick=-1,lastId=-1;
  if(!Array.isArray(f.cues)||f.cues.length>100)throw Error("Invalid cue list");
  for(const c of f.cues){
    if(!validTick(c.tick,max-1)||c.tick<=lastTick||!Number.isSafeInteger(c.id)||c.id<=lastId||!ACTORS.includes(c.actor)||
       !["torso","head","leftArm","rightArm","leftLeg","rightLeg"].includes(c.region)||
       !Number.isFinite(c.intensity)||c.intensity<0||c.intensity>1)throw Error("Invalid cue marker");
    lastTick=c.tick;lastId=c.id;
  }
  if(!Array.isArray(f.phases)||!f.phases.length||f.phases.length>100||f.phases[0].tick!==0)throw Error("Invalid phases");
  previous=-1;
  for(const p of f.phases){
    if(!validTick(p.tick,max)||p.tick<=previous||typeof p.label!=="string"||!p.label.length||p.label.length>120)throw Error("Invalid phase marker");
    previous=p.tick;
  }
  return f;
}
validateInteractionPreview(INTERACTION_PREVIEW);

function sampleRoot(f,t){
  const next=f.roots.findIndex(k=>k[0]>=t);
  if(next<=0)return f.roots[0].slice(1);
  const a=f.roots[next-1],b=f.roots[next],w=ease((t-a[0])/(b[0]-a[0]));
  return a.slice(1).map((x,i)=>x+(b[i+1]-x)*w);
}
function sampleClip(track,t){
  const c=track.find(k=>t>=k.start&&t<=k.end);
  if(!c)return {clip:"punch",seconds:0,blend:0};
  const u=t-c.start,left=c.end-t;
  const blend=Math.min(c.fadeIn?ease(u/c.fadeIn):1,c.fadeOut?ease(left/c.fadeOut):1);
  return {clip:c.clip,seconds:CLIP_DURATION[c.clip]*clamp(u/(c.end-c.start),0,1),blend};
}
export function sampleInteractionPreview(rawTick,f=INTERACTION_PREVIEW){
  if(!Number.isFinite(rawTick))throw Error("Expected finite preview tick");
  const t=clamp(rawTick,0,f.durationTicks),[ax,az,bx,bz]=sampleRoot(f,t);
  const dx=bx-ax,dz=bz-az,yaw=Math.atan2(dx,dz);
  const actors=[
    {id:"A",position:[ax,0,az],yaw,...sampleClip(f.tracks.A,t)},
    {id:"B",position:[bx,0,bz],yaw:yaw-Math.PI,...sampleClip(f.tracks.B,t)}
  ];
  return {tick:t,durationTicks:f.durationTicks,phase:[...f.phases].reverse().find(p=>p.tick<=t).label,actors};
}
export function interactionCuesAtTick(tick,f=INTERACTION_PREVIEW){
  if(!validTick(tick,f.durationTicks-1))return [];
  const sample=sampleInteractionPreview(tick,f),a=sample.actors[0].position,b=sample.actors[1].position;
  const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
  return f.cues.filter(c=>c.tick===tick).map(c=>{
    const sign=c.actor==="B"?1:-1;
    return {...c,directionWorld:[dx/len*sign,0,dz/len*sign]};
  });
}
