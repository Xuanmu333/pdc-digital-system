import {useEffect,useState,type CSSProperties} from "react";
import {CalendarDots,UsersThree} from "@phosphor-icons/react";
import type {exchangeStats} from "@/lib/tech-exchange";
import "@/app/new-requirement/overview.css";

type Props={stats:ReturnType<typeof exchangeStats>;month:string;functions:string[];filtered:boolean;chooseMonth:(v:string)=>void;chooseFunction:(v:string)=>void};
const monthLabel=new Intl.DateTimeFormat("en",{month:"short",year:"2-digit",timeZone:"UTC"});
export default function ExchangeOverview({stats,month,functions,filtered,chooseMonth,chooseFunction}:Props){
  const [settledSelection,setSettledSelection]=useState<string[]|null>(null);
  useEffect(()=>{
    if(!functions.length)return;
    const timer=setTimeout(()=>setSettledSelection(functions),3000);
    return ()=>clearTimeout(timer);
  },[functions]);
  const peak=Math.max(1,...stats.months.map(([,n])=>n));
  return <section className="nr-overview" aria-label="Exchange overview">
    <header className="nr-overview-heading"><h2>Overview</h2></header>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <section className="nr-panel nr-fiscal"><h3><CalendarDots size={18}/>By month</h3>
        <p className="nr-total">{stats.total} <span>{filtered?"matching exchanges":"total exchanges"}</span></p>
        <div className="mt-2 flex overflow-x-auto pb-1">{stats.months.map(([key,n],i)=>
          <button type="button" key={key} aria-label={key+": "+n+" exchanges"} aria-pressed={key===month} data-current={key===month} onClick={()=>chooseMonth(key)}
            className="nr-month min-w-12 flex-1 cursor-pointer rounded-lg px-1 hover:bg-blue-50 aria-pressed:bg-blue-50">
            <span className="nr-month-track flex!"><b>{n}</b><i style={{"--nr-height":(n/peak*45)+"px","--nr-order":Math.min(i,12)} as CSSProperties}/></span>
            <span>{monthLabel.format(new Date(key+"-01T00:00:00Z"))}</span></button>)}</div>
        {!stats.months.length&&<p className="nr-period">No matching records</p>}
      </section>
      <section className="nr-panel"><h3><UsersThree size={18}/>By function</h3><p className="nr-period">Share of {filtered?"matching":"all"} exchanges</p>
        <div className="mt-3 grid gap-1">{stats.functions.map(([key,n],i)=><button type="button" key={key} aria-pressed={functions.includes(key)} onClick={()=>chooseFunction(key)}
          className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-1 text-left text-xs transition-colors duration-200 motion-reduce:transition-none ${functions.includes(key)&&settledSelection!==functions?"bg-blue-50":"hover:bg-slate-50"}`}>
          <span className="w-16 shrink-0 font-medium text-slate-600">{key}</span><span className="nr-rail" aria-hidden="true"><i style={{"--nr-ratio":n/stats.total,"--nr-order":Math.min(i,10)} as CSSProperties}/></span><b className="min-w-[2ch] text-right">{n}</b>
        </button>)}</div>{!stats.functions.length&&<p className="nr-period">No matching records</p>}
      </section>
    </div>
  </section>;
}
