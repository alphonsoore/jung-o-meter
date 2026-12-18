import * as L from "../scripts/lib.mjs";
const r=L.rng(42);let bad=0;const chk=(n,c,d)=>{if(!c){bad++;console.log("FAIL",n,d??"");}else console.log("ok  ",n,d??"");};
// special functions
chk("chi2sf(5.991,2)=.05",Math.abs(L.chi2sf(5.991,2)-.05)<1e-3,L.chi2sf(5.991,2));
chk("chi2sf(18.307,10)=.05",Math.abs(L.chi2sf(18.307,10)-.05)<1e-3,L.chi2sf(18.307,10));
chk("poissonTail(3,1.5)",Math.abs(L.poissonTail(3,1.5)-(1-Math.exp(-1.5)*(1+1.5+1.125)))<1e-9,L.poissonTail(3,1.5));
chk("binomTail(8,10,.5)=56/1024",Math.abs(L.binomTail(8,10,.5)-56/1024)<1e-9,L.binomTail(8,10,.5));
chk("hyperTail(1,69,5,5)",Math.abs(L.hyperTail(1,69,5,5)-(1-Math.exp(L.lchoose(64,5)-L.lchoose(69,5))))<1e-9,L.hyperTail(1,69,5,5));
chk("sidak(.01,5)",Math.abs(L.sidak(.01,5)-(1-.99**5))<1e-12);
// phase test calibration: uniform p under the null
for(const N of [2,3,4,6,8]){let lt05=0,lt01=0,T=4000;for(let i=0;i<T;i++){const ph=Array.from({length:N},()=>r());const p=L.phaseP(L.resultant(ph),N);if(p<.05)lt05++;if(p<.01)lt01++;}
  chk(`phaseP null N=${N}`,Math.abs(lt05/T-.05)<.012&&Math.abs(lt01/T-.01)<.006,`P(p<.05)=${(lt05/T).toFixed(3)} P(p<.01)=${(lt01/T).toFixed(4)}`);}
chk("N=2 exact: R=cos(.2)",Math.abs(L.phaseP(Math.cos(.2),2)-2*Math.acos(Math.cos(.2))/Math.PI)<.004,L.phaseP(Math.cos(.2),2)+" vs "+(2*.2/Math.PI));
chk("perfect trio is rare",L.phaseP(1,3)<1e-4,L.phaseP(1,3));
// subset search with Sidak: must be conservative (false positive rate <= nominal)
{let c=0,T=1500;for(let i=0;i<T;i++){const ph=Array.from({length:14},()=>r());let pm=1;for(const k of [2,3,4]){const b=L.bestSubset(ph,k);pm=Math.min(pm,L.sidak(L.phaseP(b.R,k),b.count));}if(L.sidak(pm,3)<.05)c++;}
  chk("subset search conservative",c/T<=.06,`P(p<.05)=${(c/T).toFixed(3)}`);}
// digits: occupancy exact vs simulation
{const n=12,T=40000;let c=0;for(let i=0;i<T;i++){const cnt=new Array(10).fill(0);for(let j=0;j<n;j++)cnt[Math.floor(r()*10)]++;if(Math.max(...cnt)>=4)c++;}
  chk("digitP(12,4)",Math.abs(L.digitP(12,4)-c/T)<.01,`${L.digitP(12,4).toFixed(4)} vs sim ${(c/T).toFixed(4)}`);}
// Fisher: uniform under the null
{let c=0,T=20000;for(let i=0;i<T;i++){const ps=Array.from({length:8},()=>r());if(L.fisherP(ps).p<.05)c++;}chk("fisher null",Math.abs(c/T-.05)<.008,(c/T).toFixed(4));}
// moonPhase geometry
{const sun=[2.2e8,0,0,0,0,0];let ok=true;for(const th of [.01,1.5707963,3.1415,4.7123889,6.2]){const rr=[9376*Math.cos(th),9376*Math.sin(th),0],v=[-Math.sin(th)*2,Math.cos(th)*2,0];if(Math.abs(L.moonPhase([...rr,...v],sun)-Math.round(th/(2*Math.PI)*1000)/1000)>.002)ok=false;}chk("moonPhase geometry",ok);}
// rankP
{const s=new Map();for(let k=1;k<=100;k++)s.set(new Date(Date.UTC(2026,0,1)+ (100-k)*864e5).toISOString().slice(0,10),k);const d=new Date(Date.UTC(2026,0,1)+100*864e5).toISOString().slice(0,10);s.set(d,1000);chk("rankP extreme",L.rankP(s,d,{minN:30})<.02,L.rankP(s,d,{minN:30}));}
console.log(bad?`${bad} FAILED`:"all stats tests passed");
