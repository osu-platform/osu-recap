import { Gate } from "./Gate";
import React from "react";

import { roofs, smooth } from "./entryMap";
import snow from "./snow.webp";
import "./entries.css";

export function EntryScene({ frame, pins, elapsed, fallback, gate }) {
  const { rows, leader } = frame.data;
  const opacity = gate ? 1-smooth(elapsed/850) : 1;
  const other = rows.filter(r=>r.id && (fallback || !roofs[r.id]));
  const pinStyle = row => {
    const t = frame.reveal.get(row.id);
    return {opacity:t, "--pop": .75 + .25*t + .11*Math.sin(t*Math.PI)};
  };
  return <>
    {fallback && <div className="season-stills"><img src={snow} alt="" /></div>}
    {!fallback && <div className="entry-pins" ref={pins} style={{opacity}}>
      {rows.filter(r=>roofs[r.id]).map(r =>
        <b key={r.id} style={pinStyle(r)} data-id={r.id} data-lead={r===leader}>
          <span>{r.label}</span>
          <strong style={{minWidth:String(r.count).length+"ch"}}>{frame.counts.get(r.id)}</strong>
        </b>)}
    </div>}
    <div className="entry-map" style={{opacity}}>
      <div className="entry-head">
        <em>Входы в ОГУ</em>
        <strong style={{minWidth:String(frame.data.total).length+"ch", opacity:frame.result, transform:`translateY(${(1-frame.result)*10}px)`}}>{frame.sum}</strong>
      </div>
      {other.length > 0 && <div className="entry-other" data-single={other.length===1}>
        {other.map(r=><span key={r.id} style={pinStyle(r)} data-lead={r===leader}>
          {r.label} — <b style={{minWidth:String(r.count).length+"ch"}}>{frame.counts.get(r.id)}</b>
        </span>)}
      </div>}
    </div>
    {gate && <Gate point={frame.data.gate} elapsed={elapsed} />}
  </>;
}
