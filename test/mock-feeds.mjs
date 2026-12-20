// Mock of every external feed, null-hypothesis data (independent noise), real-shaped payloads.
import {rng} from "../scripts/lib.mjs";
const DAY=864e5,R=rng(99),now=Date.now(),today=Math.floor(now/DAY)*DAY;
const iso=t=>new Date(t).toISOString().slice(0,10),dt=t=>new Date(t).toISOString().slice(0,19).replace("T"," ");
const mk=b=>({ok:true,status:200,json:async()=>b,text:async()=>b});
const gauss=()=>{let u=0;for(let i=0;i<6;i++)u+=R();return (u-3)/Math.sqrt(.5);};
const P={"301":27.32,"401":.31891,"402":1.2624,"501":1.769,"502":3.551,"503":7.155,"504":16.69,"601":.942,"602":1.370,"603":1.888,"604":2.737,"605":4.518,"606":15.945,
 "608":79.3,"703":8.706,"704":13.46,"801":5.877,"199":87.97,"299":224.7,"399":365.25,"499":687,"599":4333,"699":10759,"799":30687,"899":60190};
const phase0={};for(const k of Object.keys(P))phase0[k]=R()*6.283;
const calls={};
globalThis.fetch=async(url)=>{url=String(url);const key=url.split("?")[0].replace(/https?:\/\//,"").slice(0,60);calls[key]=(calls[key]||0)+1;
 const U=new URL(url);const g=k=>U.searchParams.get(k);
 if(url.includes("horizons.api")){const cmd=g("COMMAND").replaceAll("'",""),ctr=g("CENTER").replaceAll("'",""),a=Date.parse(g("START_TIME").replaceAll("'","").replace(" ","T")+":00Z"),b=Date.parse(g("STOP_TIME").replaceAll("'","").replace(" ","T")+":00Z");
  let out="hdr\n$$SOE\n";for(let t=a;t<=b;t+=DAY){const jd=t/DAY+2440587.5;let r;
   const pos=(c,rad)=>{const th=2*Math.PI*(t/DAY)/P[c]+phase0[c];return [rad*Math.cos(th),rad*Math.sin(th),c==="301"?rad*0.08*Math.sin(th*.9):0,-rad*Math.sin(th)*2*Math.PI/P[c]/86400,rad*Math.cos(th)*2*Math.PI/P[c]/86400,0];};
   if(cmd==="10")r=ctr==="500@10"?[0,0,0,0,0,0]:[2e8,0,0,0,0,0];
   else if(ctr==="500@10")r=pos(cmd,{ "199":5.8e7,"299":1.08e8,"399":1.5e8,"499":2.28e8,"599":7.78e8,"699":1.43e9,"799":2.87e9,"899":4.5e9}[cmd]);
   else r=pos(cmd,1e5*(1+P[cmd]/10));
   out+=`${jd.toFixed(6)}, A.D. x, ${r.join(", ")},\n`;}
  return mk(out+"$$EOE\n");}
 if(url.includes("noaa-planetary-k-index-forecast")){const rows=[["time_tag","kp","observed","noaa_scale"]];for(let t=today-3*DAY;t<today+4*DAY;t+=3*36e5)rows.push([dt(t),(R()*5).toFixed(2),t<now?"observed":"predicted",null]);return mk(rows);}
 if(url.includes("noaa-planetary-k-index.json")){const rows=[["time_tag","Kp","a_running","station_count"]];for(let t=today-7*DAY;t<now;t+=3*36e5)rows.push([dt(t),(R()*5).toFixed(2),"5","8"]);return mk(rows);}
 if(url.includes("kp.gfz-potsdam")){const a=Date.parse(g("start")),b=Date.parse(g("end"));const j={datetime:[],Kp:[],status:[]};for(let t=a;t<b;t+=3*36e5){j.datetime.push(new Date(t).toISOString());j.Kp.push(Math.round(R()*50)/10);j.status.push("def");}return mk(j);}
 if(url.includes("SN_d_tot")){let c="";for(let t=today-500*DAY;t<today-2*DAY;t+=DAY){const d=new Date(t);c+=`${d.getUTCFullYear()};${String(d.getUTCMonth()+1).padStart(2,"0")};${String(d.getUTCDate()).padStart(2,"0")};2026.5;${Math.round(80+R()*60)};5;20;1\n`;}return mk(c);}
 if(url.includes("plasma-7-day")){const rows=[["time_tag","density","speed","temperature"]];for(let t=today-7*DAY;t<now;t+=60e3)rows.push([dt(t),"5",(380+R()*60).toFixed(1),"1e5"]);return mk(rows);}
 if(url.includes("mag-7-day")){const rows=[["time_tag","bx_gsm","by_gsm","bz_gsm","lon_gsm","lat_gsm","bt"]];for(let t=today-7*DAY;t<now;t+=60e3)rows.push([dt(t),"1","1",(gauss()*2).toFixed(1),"1","1","5"]);return mk(rows);}
 if(url.includes("xray-flares")){const a=[];for(let i=0;i<10;i++){const t=today-R()*7*DAY;a.push({begin_time:new Date(t).toISOString(),max_time:new Date(t+6e5).toISOString(),max_class:R()<.3?"M1.5":"C2.0"});}return mk(a);}
 if(url.includes("earthquake.usgs.gov")){let c="time,latitude,longitude,depth,mag\n";const a=Date.parse(g("starttime")),b=Date.parse(g("endtime"));for(let t=a;t<b&&t<now;t+=DAY){const n=Math.round(R()*5);for(let i=0;i<n;i++)c+=`${new Date(t+R()*DAY).toISOString()},${(R()*160-80).toFixed(2)},${(R()*360-180).toFixed(2)},10,5.${Math.floor(R()*9)}\n`;}return mk(c);}
 if(url.includes("cad.api")){const data=[];for(let t=Date.parse(g("date-min"));t<Date.parse(g("date-max"));t+=DAY){const n=Math.floor(R()*3);for(let i=0;i<n;i++){const ms=t+R()*DAY;data.push(["2026 AB",1,String(ms/DAY+2440587.5),"x","0.04"]);}}return mk({fields:["des","orbit_id","jd","cd","dist"],data});}
 if(url.includes("VIX_History")){let c="DATE,OPEN,HIGH,LOW,CLOSE\n";for(let t=today-500*DAY;t<today;t+=DAY){const d=new Date(t);if(d.getUTCDay()%6===0)continue;c+=`${String(d.getUTCMonth()+1).padStart(2,"0")}/${String(d.getUTCDate()).padStart(2,"0")}/${d.getUTCFullYear()},15,16,14,${(15+R()*10).toFixed(2)}\n`;}return mk(c);}
 if(url.includes("stooq.com")){let c="Date,Open,High,Low,Close,Volume\n",v=100;const m=gauss;for(let t=today-1500*DAY;t<today;t+=DAY){const d=new Date(t);if(d.getUTCDay()%6===0)continue;v*=1+0.01*(0.6*commonShock(t)+0.8*m());c+=`${iso(t)},${v},${v},${v},${v.toFixed(2)},1\n`;}return mk(c);}
 if(url.includes("open-meteo")){const lat=g("latitude").split(",");const out=lat.map(()=>{const time=[],pressure_msl=[];for(let t=today-92*DAY;t<today+5*DAY;t+=36e5){time.push(new Date(t).toISOString().slice(0,16));pressure_msl.push(1013+gauss()*6);}return {hourly:{time,pressure_msl}};});return mk(out);}
 if(url.includes("pageviews/per-article")){const m=/daily\/(\d{8})00\/(\d{8})00/.exec(url);const p=s=>Date.UTC(+s.slice(0,4),+s.slice(4,6)-1,+s.slice(6,8));const items=[];for(let t=p(m[1]);t<=p(m[2]);t+=DAY)items.push({timestamp:iso(t).replaceAll("-","")+"00",views:Math.round(1000+gauss()*150)});return mk({items});}
 if(url.includes("gdeltproject")){const data=[];for(let t=today-365*DAY;t<today;t+=DAY)data.push({date:iso(t).replaceAll("-","")+"T000000Z",value:.001+R()*.0003});return mk({timeline:[{series:"v",data}]});}
 if(url.includes("mastodon.social")){const a=[];for(let i=0;i<40;i++)a.push({created_at:new Date(now-i*(600e3+R()*600e3)).toISOString()});return mk(a);}
 if(url.includes("data.ny.gov")){const a=[];for(let i=0;i<300;i++){const t=today-i*3*DAY;const s=new Set();while(s.size<5)s.add(1+Math.floor(R()*69));a.push({draw_date:new Date(t).toISOString(),winning_numbers:[...s].sort((x,y)=>x-y).join(" ")+" 05"});}return mk(a);}
 if(url.includes("applemarketingtools")){return mk({feed:{results:[{id:String(Math.floor(R()*5))}]}});}

 if(url.includes("/pageviews/top/")){return mk({items:[{articles:Array.from({length:100},(_,i)=>({article:(R()<.2?"Shared_Topic_"+Math.floor(R()*30):"Article_"+Math.floor(R()*1e5)),views:1000-i,rank:i+1}))}]});}
 if(url.includes("public.api.bsky.app")){return mk({posts:Array.from({length:Math.floor(R()*40)},()=>({author:{did:"did:"+Math.floor(R()*30)}}))});}
 if(url.includes("hn.algolia.com")){return mk({hits:Array.from({length:600},()=>({created_at_i:Math.floor((today-R()*400*DAY)/1000)})),nbPages:1});}
 if(url.includes("topstories.json")){return mk(Array.from({length:30},(_,i)=>i+1));}
 if(url.includes("firebaseio.com/v0/item")){return mk({title:"Story about "+["Mars","Apollo","Berlin","Tokyo"][Math.floor(R()*4)]+" "+Math.floor(R()*9999)});}
 if(url.includes("api.stackexchange.com")){return mk({items:Array.from({length:60},()=>({creation_date:Math.floor((today-R()*400*DAY)/1000)})),has_more:false});}
 if(url.includes("api.github.com")){return mk([]);}
 if(url.includes("news.google.com")||url.includes("feeds.bbci.co.uk")){let x="<rss><channel>";for(let i=0;i<25;i++)x+=`<item><title>Headline ${["Mars","Apollo","Berlin"][Math.floor(R()*3)]} ${i}</title><pubDate>${new Date(now-R()*6*DAY).toUTCString()}</pubDate><source url="https://site${Math.floor(R()*9)}.example">s</source><link>https://x.example/${i}</link></item>`;return mk(x+"</channel></rss>");}
 if(url.includes("export.arxiv.org")){let x="<feed>";for(let i=0;i<300;i++)x+=`<entry><title>Paper ${i} Mars</title><published>${new Date(now-R()*100*DAY).toISOString()}</published></entry>`;return mk(x+"</feed>");}
 if(url.includes("archive.org")){return mk({response:{docs:Array.from({length:400},()=>({publicdate:new Date(now-R()*300*DAY).toISOString()}))}});}
 if(url.includes("eonet.gsfc.nasa.gov")){return mk({events:Array.from({length:500},()=>({geometry:[{date:new Date(now-R()*400*DAY).toISOString()}]}))});}
 if(url.includes("fred.stlouisfed.org")){let c="observation_date,X\n",v=100;for(let t=today-1500*DAY;t<today;t+=DAY){const d=new Date(t);if(d.getUTCDay()%6===0)continue;v*=1+.01*gauss();c+=`${iso(t)},${v.toFixed(2)}\n`;}return mk(c);}
 if(url.includes("en.wikipedia.org/w/api.php")){return mk({query:{recentchanges:Array.from({length:500},(_,i)=>({title:"Page "+i,comment:R()<.01?"added synchronicity":"fix"}))}});}
 throw new Error("unmocked "+url);};
function commonShock(t){const x=Math.sin(t*12.9898/DAY)*43758.5453;return (x-Math.floor(x))*2-1;}
export {calls};
