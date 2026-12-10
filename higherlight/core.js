/* HigherLight — GPL-3.0-or-later */
globalThis.HigherLight=(function core(){
  const palette=["#FFEA55","#FFBD46","#FF914D","#FF6961","#FF507E","#F38DDC","#C49AFF","#9874E8","#738CF5","#65B5FF","#60D9F5","#54D8C4","#47CA91","#91DE65","#C5E65B","#E2F3A0","#F6CFAB","#C7A28C","#B0BEC5","#A1A1AA","#FFFFFF","#71717A","#52525B","#252525"];
  const flags=["bold","italic","underline","strike"];
  const defaults={color:palette[0],alpha:.78,bold:false,italic:false,underline:false,strike:false};
  const hex=v=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v);
  function style(s={}){
    const a=Number(s.alpha??defaults.alpha);
    return {color:hex(s.color)?s.color.toUpperCase():null,alpha:Number.isFinite(a)?Math.min(1,Math.max(0,a)):defaults.alpha,...Object.fromEntries(flags.map(f=>[f,s[f]===true]))};
  }
  function anchor(text,start,end){
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>text.length||start>=end)return null;
    return {start,end,exact:text.slice(start,end),prefix:text.slice(Math.max(0,start-48),start),suffix:text.slice(end,end+48)};
  }
  function resolve(text,a){
    if(!a?.exact)return null;
    const candidates=[];let pos=-1;
    while((pos=text.indexOf(a.exact,pos+1))!==-1){
      const end=pos+a.exact.length;
      const pre=a.prefix?text.slice(Math.max(0,pos-a.prefix.length),pos)===a.prefix:false;
      const post=a.suffix?text.slice(end,end+a.suffix.length)===a.suffix:false;
      candidates.push({start:pos,end,score:Number(pre)+Number(post)});
    }
    if(candidates.length===1){
      const x=candidates[0];
      return x.score||x.start===a.start?{start:x.start,end:x.end}:null;
    }
    const best=Math.max(-1,...candidates.map(x=>x.score));
    const winners=candidates.filter(x=>x.score===best);
    return best>0&&winners.length===1?{start:winners[0].start,end:winners[0].end}:null;
  }
  function segments(records){
    const events=new Map();
    for(const r of records){
      if(!(r.end>r.start))continue;
      for(const [position,action] of [[r.start,"add"],[r.end,"remove"]]){
        if(!events.has(position))events.set(position,{add:[],remove:[]});
        events.get(position)[action].push(r);
      }
    }
    const active=new Map(),out=[];let last;
    for(const [position,e] of [...events].sort((a,b)=>a[0]-b[0])){
      if(last!==undefined&&position>last&&active.size)out.push({start:last,end:position,records:[...active.values()]});
      for(const r of e.remove)active.delete(r.id);
      for(const r of e.add)active.set(r.id,r);
      last=position;
    }
    return out;
  }
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255);
  function appearance(records,mode="pigment",dark=false){
    const ordered=[...records].sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)||String(a.id).localeCompare(String(b.id)));
    const styles=ordered.map(r=>style(r.style));
    let colors=styles.filter(s=>s.color&&s.alpha>0);
    if(mode==="replace")colors=colors.slice(-1);
    if(mode==="pigment")colors=[...new Map(colors.map(s=>[s.color+":"+s.alpha,s])).values()];
    const result={...Object.fromEntries(flags.map(f=>[f,styles.some(s=>s[f])])),background:null,foreground:null};
    if(!colors.length)return result;
    let premul=[0,0,0],alpha=0;
    if(mode==="pigment"){
      const transmission=[1,1,1];let clear=1;
      for(const s of colors){const v=rgb(s.color);clear*=1-s.alpha;for(let i=0;i<3;i++)transmission[i]*=1-s.alpha+s.alpha*v[i];}
      alpha=1-clear;premul=transmission.map(v=>Math.max(0,v-clear));
    }else{
      for(const s of colors){const v=rgb(s.color);premul=premul.map((p,i)=>v[i]*s.alpha+p*(1-s.alpha));alpha=s.alpha+alpha*(1-s.alpha);}
    }
    const out=premul.map(p=>Math.round(255*Math.min(1,p/alpha)));
    result.background="rgba("+out.join(",") + ","+alpha.toFixed(4)+")";
    const rendered=out.map(v=>v/255*alpha+(dark?.08:1)*(1-alpha));
    const lin=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
    const lum=rendered.map(lin).reduce((v,x,i)=>v+x*[.2126,.7152,.0722][i],0);
    result.foreground=lum>.179?"#111111":"#FFFFFF";
    return result;
  }
  function frameIdentity(frames,id){
    const byId=new Map(frames.map(f=>[f.frameId,f]));
    const top=byId.get(0),path=[];let f=byId.get(id);
    if(!top||!f)return null;
    while(f.frameId!==0){
      if(path.length>30||!f.url||frames.filter(x=>x.parentFrameId===f.parentFrameId&&x.url===f.url).length!==1)return null;
      path.unshift(f.url);f=byId.get(f.parentFrameId);if(!f)return null;
    }
    return {pageUrl:top.url,framePath:path,key:JSON.stringify([top.url,...path])};
  }
  return {palette,flags,defaults,hex,style,anchor,resolve,segments,appearance,frameIdentity};
})();
