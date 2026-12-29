import React, { useLayoutEffect, useRef } from "react";
import { rhythmData } from "./rhythm.js";
import winter from "./winter.webp";
import "./rhythm.css";

const ease = x => {
  const t = Math.min(1, Math.max(0, x));
  return t*t*(3-2*t);
};
const angle = t => (t % 43200)*Math.PI/21600;
const gold = "#ffca62", ice = "#8ae3ff";

function pack(ring) {
  const rows = Array.from({length:7}, () => []);
  const dots = [...ring.times].sort((a,b)=>a-b).map(t => {
    const a = angle(t);
    const free = rows.findIndex(row => row.every(b => Math.cos(a-b) < .99955));
    // Keep dense days at their true angle, layering them across all rows.
    const row = free < 0 ? rows.reduce((least, current, i) =>
      current.length < rows[least].length ? i : least, 0) : free;
    rows[row].push(a);
    const r = ring.arrival ? 175+row*5.25 : 150-row*5.25;
    return { x:r*Math.sin(a), y:-r*Math.cos(a) };
  });
  return {...ring, dots, color:ring.arrival ? gold : ice};
}

function face(ctx, rings, elapsed, turn) {
  ctx.setTransform(2,0,0,2,420,420);
  ctx.clearRect(-210,-210,420,420);
  // Stepped cross sections of the metal case.
  function disk(radius, color, dx=0, dy=0) {
    ctx.fillStyle = color;
    for (let y=-radius;y<radius;y+=6) {
      const w = Math.round(Math.sqrt(radius**2-(y+3)**2)/6)*6;
      ctx.fillRect(dx-w,dy+y,w*2,6);
    }
  }
  ctx.save();
  ctx.scale(Math.cos(turn),1);
  const brass = ctx.createLinearGradient(-90,-160,90,160);
  ["#ae673d","#ffdf90","#c48752","#ffe4a3","#9b5b39"].forEach((c,i)=>brass.addColorStop(i/4,c));
  const blue = ctx.createLinearGradient(0,-150,0,150);
  blue.addColorStop(0,"#234876");
  blue.addColorStop(1,"#081937");
  const depth = 36*Math.tan(turn);
  for(let i=12;i>0;i--) disk(168,i===12 ? "#804b34" : i===6 ? "#d09b5f" : "#392c38",depth*i/12,i/2);
  disk(168,brass);
  disk(162,"#08152d");
  disk(156,blue);
  for(let i=0;i<12;i++) {
    const a = angle(i*3600);
    const p = ease((elapsed-320-i*86)/580);
    ctx.save();
    ctx.rotate(a);
    ctx.globalAlpha = p;
    ctx.fillStyle = i%3 ? "#91abc6" : "#fff3c9";
    ctx.fillRect(-2,-162-42*(1-p),4,i%3 ? 5 : 9);
    ctx.restore();
    ctx.globalAlpha = p;
    ctx.font = i%3 ? "600 16px system-ui" : "bold 20px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = i%3 ? "#c4d9f3" : "#fff3d4";
    ctx.fillText(i || 12,105*Math.sin(a),-105*Math.cos(a));
    ctx.globalAlpha = 1;
  }
  for(const ring of rings) {
    const t = elapsed-ring.start;
    if(t<=0) continue;
    ctx.save();
    ctx.fillStyle = ring.color;
    ctx.strokeStyle = "#0c203f";
    ctx.lineWidth = .85;
    ring.dots.forEach(({x,y},i) => {
      ctx.globalAlpha = .85*ease((t-i*2350/ring.dots.length)/380);
      ctx.beginPath();
      ctx.arc(x,y,2.38,0,Math.PI*2);
      ctx.fill();
      ctx.stroke();
    });
    ctx.rotate(angle(ring.mid));
    ctx.globalAlpha = ease(t/600);
    ctx.translate(0,-163);
    ctx.fillRect(-3,-6,6,12);
    ctx.strokeRect(-3,-6,6,12);
    ctx.restore();
  }
  ctx.restore();
}

function Rhythm({elapsed, rings, fact, snow}) {
  const canvas = useRef(null);
  const rise = ease(elapsed/1840);
  const dawn = ease((elapsed-1600)/2200)*(1-ease((elapsed-4900)/3200));
  const dusk = ease((elapsed-4800)/1500)*(1-ease((elapsed-6300)/2000));
  const night = ease((elapsed-5300)/2500);
  const time = Math.min(elapsed, 7800);
  const ended = elapsed >= 10000;
  useLayoutEffect(()=>{
    if (!ended) snow.current.getAnimations().forEach(motion => motion.cancel());
  },[ended,snow]);
  useLayoutEffect(()=>{
    face(canvas.current.getContext("2d"),rings,time,(1-rise)*1.02);
  },[rings,time,rise]);
  return <div className="rhythm">
    <div className="rhythm-sky">
      <div style={{background:"linear-gradient(#21568a,#ffa778 62%,#ffe8af)",opacity:dawn}}/>
      <div style={{background:"linear-gradient(#25205b,#b95573 65%,#f78149)",opacity:dusk}}/>
      <svg viewBox="0 0 840 1600" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <image href={winter} width="840" height="1600" style={{filter:"brightness("+(.65+.35*dawn+.17*night)+")"}}/>
        <g fill="#ffd68a" opacity={night*.84} style={{filter:"drop-shadow(0 0 7px #ffae45)"}}>
          {[[285,1180],[402,1223],[489,1140],[578,1180],[580,1264]].map(([x,y])=>
            <path key={x} transform={"translate("+x+" "+y+")"} d="M0 0h17v33H0zM22 0h17v33H22z"/>)}
        </g>
      </svg>
      <div ref={snow} className="rhythm-snow" style={{transform:"translateY("+elapsed/500+"%)"}}/>
    </div>
    <div className="rhythm-copy">
      <h2>Твой ритм</h2>
      <div className="rhythm-key">
        Одна точка — один день
        <div>{rings.map(r=><span key={r.label} style={{color:r.color}}>
          {r.arrival ? "Первый вход" : "Последний выход"}
        </span>)}</div>
      </div>
      <div className="rhythm-clock" style={{opacity:ease(elapsed/440),transform:"translateY("+(1-rise)*48+"%)"}}>
        <canvas width="840" height="840" ref={canvas}/>
        <div className="rhythm-times" style={{opacity:rise}}>
          {rings.map(r=><div key={r.label} style={{opacity:ease((elapsed-r.start)/720)}}>
            {r.label}<strong style={{color:r.color}}>{r.clock}</strong>
          </div>)}
        </div>
      </div>
      {fact && <div className="rhythm-fact" style={{opacity:ease((elapsed-8050)/740)}}>
        {fact.label}
        <strong style={{color:fact.arrival ? gold : ice}}>{fact.amount}</strong>
      </div>}
    </div>
  </div>;
}

export function rhythmStory(snapshot) {
  const data = rhythmData(snapshot);
  if (!data) return null;
  const rings = data.rings.map((r,i)=>({...pack(r),start:2000+i*3000}));
  const snow = React.createRef();
  return {
    id:"rhythm", title:["Твой ритм",...rings.map(r=>r.label+" "+r.clock),
      data.fact && data.fact.label+" — "+data.fact.amount].filter(Boolean).join(". "),
    durationMs:10000,
    soundData: { count: rings.length },
    scene:elapsed=><Rhythm {...{elapsed,rings,snow}} fact={data.fact}/>,
    startAmbient() {
      const el = snow.current;
      if (!el) return;
      const motion = el.getAnimations()[0] ?? el.animate([{transform:"translateY(20%)"},{transform:"translateY(calc(20% + 240px))"}],
        {duration:10500,iterations:Infinity});
      motion.play();
      return ()=>motion.pause();
    },
  };
}
