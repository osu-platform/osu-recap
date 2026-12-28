import React from "react";
import { Pass, blue, ice, gold, night } from "../ui/Artwork";
import { entriesText } from "./entries";
import { smooth } from "./entryMap";

export function Gate({ point, elapsed, transition = 0, arrival }) {
  const appear = smooth((elapsed-1340)/710);
  const reach = smooth((elapsed-2430)/1080);
  const accepted = smooth((elapsed-3510)/280);
  const settle = smooth((elapsed-3880)/600);
  const change = smooth((transition-180)/230);
  return <div className="entry-gate" style={{opacity:appear*(1-smooth((transition-790)/370))}}>
    <div className="entry-head" style={{opacity:1-smooth(transition/240)}}>
      <em>Знакомый турникет</em>
      <strong>{point.id === "ФОЗ" ? point.label : "Корпус " + point.label}</strong>
      <span>Турникет № {point.gate}</span>
    </div>
    <svg viewBox="0 0 360 224" aria-hidden="true">
      <g transform={`translate(${(1-appear)*275} -202)`}>
        <rect x="197" y="246" width="115" height="166" fill={blue} stroke={ice} strokeWidth="6" rx="19"/>
        <rect x="210" y="258" width="89" height="139" fill={night} rx="14"/>
        <text opacity={1-change} x="255" y="316" fontWeight="bold" fontSize={Math.min(38,120/point.gate.length)} fill={ice} textAnchor="middle">{point.gate.padStart(2,"0")}</text>
        {arrival && <text x="255" y="311" opacity={smooth((transition-410)/210)} fontWeight="bold" fontSize="25" fill={gold} textAnchor="middle">{arrival}</text>}
        <path d="M235 345Q255 326 275 345M242 352Q255 340 268 352M250 359Q255 354 260 359" stroke={ice} strokeWidth="3" fill="none"/>
        <rect x="230" y="376" width="49" height="8" rx="4" fill={blue}/>
        <g opacity={accepted}>
          <rect x="230" y="376" width="49" height="8" rx="4" fill="#88f2bf"/>
          <path d="M222 237l-7 -18M236 237v-21M250 237l7 -18" stroke={gold} strokeWidth="3"/>
        </g>
      </g>
      <g transform={`translate(${-340+366*reach-31*settle-350*smooth((transition-280)/730)} ${-188-17*reach+25*settle})`}><Pass/></g>
    </svg>
    <div className="gate-count" style={{opacity:smooth((elapsed-3690)/680)*(1-smooth(transition/240))}}>{entriesText(point.count)}</div>
  </div>;
}
