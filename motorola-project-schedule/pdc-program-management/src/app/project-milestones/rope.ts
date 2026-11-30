// A pinned, tensioned cord. The falling coil pays out from its lower end;
// after release, adjacent segments exchange momentum rather than swaying in unison.
export function attachRope(root: HTMLElement, intro: boolean, onOpened: () => void) {
  const path = root.querySelector<SVGPathElement>("#ms-rope-shape")!;
  const grip = root.querySelector<SVGUseElement>(".ms-cord-grip")!;
  const pin = root.querySelector<HTMLElement>(".ms-cord-pin")!;
  const cards = Array.from(root.querySelectorAll<HTMLElement>(".ms-route li"));
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const history=root.closest<HTMLElement>(".ms-body")!;
  const crank=root.closest(".ms-page")?.querySelector<SVGGElement>(".ms-crank-arm");
  let paidOut=0, startingLength:number|undefined;
  const initialAngle=Number(crank?.dataset.angle)||0;
  const initialScroll=history.scrollTop;
  function turnCrank() {
    if(!crank)return;
    // Length = radius × angle. A reduction gear keeps long archives readable.
    const gearedRadius=Math.max(72,height/(Math.PI*10));
    const length=paidOut-(startingLength??paidOut)-(history.scrollTop-initialScroll);
    const angle=motion.matches?0:initialAngle+length/gearedRadius*180/Math.PI;
    crank.setAttribute("transform",`rotate(${angle} 29 29)`);
    crank.dataset.angle=String(angle);
  }
  let elapsed = intro && !motion.matches ? 0 : 10;
  let fadeStart:number|undefined, reveal=elapsed===0?0:1;
  let edges:{bottom:number;band:number}[]=[];
  let height = 0, axis = 0, pinX = 0, spacing = 1, reach = 0, frame = 0, previous = 0;
  let x = new Float64Array(), v = new Float64Array(), anchors: number[] = [];
  let grabbed = -1, pointer = -1, origin = 0, target = 0, lastMove = 0, speed = 0;
  const clamp = (n:number,lo:number,hi:number)=>Math.max(lo,Math.min(n,hi));
  function updateOpacity() {
    const top=history.scrollTop;
    cards.forEach((card,i)=>{
      const {bottom,band}=edges[i];
      const t=clamp((bottom-top)/band,0,1);
      const alpha=motion.matches?1:reveal*t*t*(3-2*t);
      const value=String(Math.round(alpha*1000)/1000);
      if(card.style.opacity!==value) card.style.opacity=value;
    });
  }
  function scroll(){turnCrank();updateOpacity();}
  function measure() {
    height = Math.max(2,root.offsetHeight - 8);
    pinX = parseFloat(getComputedStyle(pin).left);
    axis = parseFloat(getComputedStyle(root).getPropertyValue("--side-rail")) || pinX;
    const count = clamp(Math.ceil(height/26), 12, 420) + 1;
    spacing = height/(count-1);
    x = new Float64Array(count); v = new Float64Array(count);
    anchors = cards.map(card => card.offsetTop + 27 - 6); // Relative to the path origin.
    const rootTop=root.getBoundingClientRect().top-history.getBoundingClientRect().top-history.clientTop+history.scrollTop;
    edges=cards.map(card=>({bottom:rootTop+card.offsetTop+card.offsetHeight,band:Math.max(1,Math.min(180,card.offsetHeight*.85))}));
    reach = Math.min(height, Math.max(450,window.innerHeight));
    grabbed = -1;
    draw();
  }
  // Shared tangents make the visible cord and its card attachment points
  // follow the same smooth curve, even between simulation nodes.
  function offset(y:number, slope=false) {
    const k=clamp(y/spacing,0,x.length-1), i=Math.min(Math.floor(k),x.length-2), t=k-i;
    const a=x[i], b=x[i+1], m=i?(b-x[i-1])/2:b-a;
    const n=i+2<x.length?(x[i+2]-a)/2:b-a;
    const c=3*(b-a)-2*m-n, d=2*(a-b)+m+n;
    return slope ? (m+t*(2*c+3*d*t))/spacing : a+t*(m+t*(c+t*d));
  }
  function draw() {
    // Gravity sets the pace in the viewport. Compress only the offscreen tail
    // so long histories do not keep users waiting or run animation indefinitely.
    const fall = Math.max(0, elapsed-.16)**2 * 1050;
    const front = Math.min(height, fall<=reach ? fall : reach+(fall-reach)*Math.max(1,(height-reach)/reach));
    paidOut=front; startingLength??=front;
    turnCrank();
    const cordX = (y:number, slope=false) => {
      const t = clamp(y/32,0,1);
      return slope ? (axis-pinX)*6*t*(1-t)/32+offset(y,true) : pinX+(axis-pinX)*t*t*(3-2*t)+offset(y);
    };
    const point = (cx:number,y:number) => cx.toFixed(2)+" "+(y+6).toFixed(2);
    let y0=0, x0=cordX(0), s0=cordX(0,true), d="M"+point(x0,0);
    function segment(y:number) {
      const dx=cordX(y), s=cordX(y,true), h=(y-y0)/3;
      d+=" C"+point(x0+s0*h,y0+h)+" "+point(dx-s*h,y-h)+" "+point(dx,y);
      y0=y;x0=dx;s0=s;
    }
    for(let i=1;y0<front;i++) {
      const end=Math.min(front,i*spacing,height);
      if(axis!==pinX && y0<32 && end>32)segment(32);
      segment(end);
    }
    if (front<height) {
      const remaining = 1-front/height, radius = 25*Math.min(1,Math.sqrt(remaining)*2);
      const turns = 4.2*Math.sqrt(remaining), steps = Math.ceil(turns*24);
      for (let i=1;i<=steps;i++) {
        const u=i/steps, a=u*turns*Math.PI*2, r=radius*(1-.52*u);
        d+=" L"+(cordX(front)+r*Math.sin(a)).toFixed(2)+" "+(front+6+u*radius*.94+r*.37*(1-Math.cos(a))).toFixed(2);
      }
    }
    path.setAttribute("d",d);
    if(front>=height) fadeStart??=elapsed;
    if(motion.matches) reveal=1;
    else if(reveal<1 && fadeStart!==undefined) {
      const t=clamp((elapsed-fadeStart)/.48,0,1);
      reveal=t*t*(3-2*t);
    }
    updateOpacity();
    cards.forEach((el,i)=>{
      const y=anchors[i];
      const dx=offset(y), angle=clamp(offset(y,true)*3.4,-4,4);
      el.style.transform = `translateX(${dx}px) rotate(${angle}deg)`;
    });
    if (front>=height && reveal===1) onOpened();
    return front<height || reveal<1;
  }
  function tick(now:number) {
    const dt=Math.min((now-previous)/1000,.035); previous=now;
    elapsed+=dt;
    const steps=Math.max(1,Math.ceil(dt*180)), h=dt/steps;
    for(let s=0;s<steps;s++) {
      for(let i=1;i<x.length;i++) {
        const tension=x[i-1]+(x[i+1]??x[i])-2*x[i];
        const friction=v[i-1]+(v[i+1]??v[i])-2*v[i];
        v[i]+=(1050*tension-38*x[i]-6.8*v[i]+8*friction)*h;
      }
      for(let i=1;i<x.length;i++) x[i]+=v[i]*h;
      if(grabbed>=0)contact(grabbed,target-x[grabbed],-v[grabbed]);
    }
    const moving=x.some((n,i)=>Math.abs(n)>.08||Math.abs(v[i])>.4);
    if(!moving && grabbed<0){x.fill(0);v.fill(0);}
    frame=0;
    if(draw() || moving) wake();
  }
  function wake(){if(!frame&&!motion.matches){previous=performance.now();frame=requestAnimationFrame(tick);}}
  function nodeAt(e:PointerEvent){return clamp(Math.round((e.clientY-root.getBoundingClientRect().top-6)/spacing),1,x.length-1);}
  // Spread contact over a short length; a single-node impulse creates a kink.
  function contact(node:number, displacement:number, velocity:number) {
    const radius=Math.max(120,3*spacing), span=Math.ceil(radius/spacing);
    const falloff=(distance:number)=>{
      const t=Math.min(1,distance*spacing/radius);
      return (1-t)*(1-t)*(1+2*t);
    };
    const norm=1-falloff(2*node);
    for(let i=Math.max(1,node-span);i<=Math.min(x.length-1,node+span);i++){
      const weight=(falloff(Math.abs(i-node))-falloff(i+node))/norm;
      x[i]+=displacement*weight;v[i]+=velocity*weight;
    }
  }
  function down(e:PointerEvent){
    if(motion.matches || !e.isPrimary || e.button!==0) return;
    grabbed=nodeAt(e); pointer=e.pointerId; target=x[grabbed]; origin=e.clientX-target;
    speed=0;lastMove=e.timeStamp;grip.setPointerCapture(pointer);wake();
  }
  function move(e:PointerEvent){
    if(e.pointerId!==pointer || grabbed<0)return;
    const next=clamp(e.clientX-origin,-Math.min(90,root.clientWidth*.1),Math.min(90,root.clientWidth*.1));
    speed=clamp((next-target)*1000/Math.max(8,e.timeStamp-lastMove),-750,750);
    contact(grabbed,next-target,0);
    target=next;lastMove=e.timeStamp;wake();
  }
  function up(e:PointerEvent){
    if(e.pointerId!==pointer || grabbed<0)return;
    contact(grabbed,0,e.timeStamp-lastMove<90?speed:0);
    grabbed=-1;pointer=-1;wake();
  }
  function brush(e:PointerEvent){
    if(e.pointerType!=="mouse"||e.buttons||motion.matches||!e.movementX)return;
    contact(nodeAt(e),0,clamp(e.movementX*24,-320,320));wake();
  }
  function preference(){
    if(motion.matches){cancelAnimationFrame(frame);frame=0;elapsed=10;measure();}
  }
  measure();wake();
  history.addEventListener("scroll",scroll,{passive:true});
  let width=root.clientWidth, measuredHeight=root.offsetHeight;
  const resize=new ResizeObserver(()=>{
    if(width!==root.clientWidth || measuredHeight!==root.offsetHeight){
      width=root.clientWidth;measuredHeight=root.offsetHeight;measure();wake();
    }
  });
  resize.observe(root);
  const listeners={pointerdown:down,pointermove:move,pointerup:up,pointercancel:up,lostpointercapture:up,pointerenter:brush};
  for(const [name,fn] of Object.entries(listeners))grip.addEventListener(name,fn as EventListener);
  motion.addEventListener("change",preference);
  return ()=>{resize.disconnect();cancelAnimationFrame(frame);motion.removeEventListener("change",preference);history.removeEventListener("scroll",scroll);
    for(const [name,fn] of Object.entries(listeners))grip.removeEventListener(name,fn as EventListener);
  };
}
