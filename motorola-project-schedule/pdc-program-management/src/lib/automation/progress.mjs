export const planToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);

export function dateProgress(startDate, endDate, asOf = planToday()) {
 const start=Date.parse(startDate),end=Date.parse(endDate),current=Date.parse(asOf);
 if(!Number.isFinite(start)||!Number.isFinite(end)||!Number.isFinite(current)||end<start)return 0;
 if(current<start)return 0;
 if(current>=end)return 100;
 return Math.min(99,Math.max(0,Math.round((current-start)/(end-start)*100)));
}
