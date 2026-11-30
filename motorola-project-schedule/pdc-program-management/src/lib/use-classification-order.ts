"use client";
import { useEffect, useState } from "react";
import { createReadCache } from "@/lib/read-cache";
type Order=Record<"team"|"family",string[]>;
const cache=createReadCache<Order>(30000,async()=>{
  const response=await fetch("/api/project-classifications",{cache:"no-store"});
  if(!response.ok)throw Error("Classification order unavailable");
  const data=await response.json();
  if(!Array.isArray(data?.team)||!Array.isArray(data?.family))throw Error("Invalid classification order");
  return data;
},3000);
export function invalidateClassificationOrder(){cache.invalidate();}
export function useClassificationOrder<T extends {value:string}>(options:T[],kind?:keyof Order) {
  const [order,setOrder]=useState<Order|null>(null);
  useEffect(()=>{
    if(!kind)return;
    let mounted=true;cache.get().then(value=>{if(mounted)setOrder(value);}).catch(()=>{});
    return ()=>{mounted=false;};
  },[kind]);
  if(!order||!kind)return options;
  const byValue=new Map(options.map(option=>[option.value,option]));
  const ordered=order[kind].flatMap(name=>{const option=byValue.get(name);return option?[option]:[];});
  const registered=new Set(ordered);
  let i=0;
  return options.map(option=>registered.has(option)?ordered[i++]:option);
}
