'use client';
import {useEffect,useState} from 'react';
import {planToday} from '@/lib/automation/progress.mjs';
export function usePlanToday(){
 const [day,setDay]=useState(()=>planToday());
 useEffect(()=>{const refresh=()=>setDay(planToday());const timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}},[]);
 return day;
}
