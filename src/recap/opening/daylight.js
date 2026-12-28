import { stamp, DAY } from "../core/time.ts";
import { months } from "./months.js";

const rad = Math.PI / 180;
const latitude = 51.776815 * rad;
// Plan vector from library (462,633) to 13Д (~546,67) has a bearing of
// +8.4° on the plan and −47.7° geographically. Local +X heads NE, +Z SE.
export const planRotation = 56 * rad;
const mix = (a,b,t) => a+(b-a)*t;
const blend = (a,b,t) => a.map((v,i)=>mix(v,b[i],t));
const clamp = t => Math.max(0,Math.min(1,t));
const css = c => "rgb("+c.map(x=>Math.round(x*255)).join(",")+")";

// Local seconds in Orenburg (UTC+5). Evaluate declination and equation of
// time at the instant in UTC. The upper limb rises at a zenith of 90.833°.
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF
export function solarPosition(day, now) {
  const utc = now - 5*3600;
  const d = utc/DAY - 10957.5; // days since J2000 noon
  const longitude = (280.46 + .9856474*d)*rad;
  const anomaly = (357.528 + .9856003*d)*rad;
  const apparent = longitude + rad*(1.915*Math.sin(anomaly)+.020*Math.sin(2*anomaly));
  const tilt = (23.439-.0000004*d)*rad;
  const dec = Math.asin(Math.sin(tilt)*Math.sin(apparent));
  const ra = Math.atan2(Math.cos(tilt)*Math.sin(apparent),Math.cos(apparent));
  const correction = Math.atan2(Math.sin(longitude-ra),Math.cos(longitude-ra));
  const angle = ((now-stamp(day))/3600-17)*15*rad + 55.10875*rad + correction;
  const height = Math.sin(latitude)*Math.sin(dec) + Math.cos(latitude)*Math.cos(dec)*Math.cos(angle);
  const altitude = Math.asin(height)/rad;
  return {angle, dec, height, altitude, aboveHorizon:altitude >= -.833};
}

export function daylight(day, now) {
  const { angle, dec, height, altitude } = solarPosition(day,now);
  const east = -Math.cos(dec)*Math.sin(angle);
  const south = Math.sin(latitude)*Math.cos(dec)*Math.cos(angle)-Math.cos(latitude)*Math.sin(dec);
  const x = east*Math.cos(planRotation)-south*Math.sin(planRotation);
  const z = east*Math.sin(planRotation)+south*Math.cos(planRotation);
  const night = clamp((5-altitude)/11);
  const gold = Math.exp(-(((height-.035)/.19)**2));
  const month = Number(day.slice(5,7))-1;
  const v = [...months[month]];
  const sky = blend(blend([.09,.31,.64],[.38,.26,.56],gold),[.035,.09,.24],night);
  const horizon = blend(blend([.67,.85,1],[1,.54,.27],gold),[.16,.24,.46],night);
  const mid = blend(blend([.27,.62,.92],[.89,.43,.38],gold),[.09,.18,.39],night);
  v.splice(6,6,...sky,...horizon);
  v[13]=0;
  v[14]=night;
  const length = Math.max(.02,height);
  return { v, night, gold, altitude, sky, mid, horizon, direction:[x,height,z],
    slope:[x/length,z/length], strength:clamp(height/.10) };
}

// Project the sun at infinity using the same basis as the campus vertex shader.
// Do not place a decorative disc in the sky when the sun is behind the camera.
export function daySky(light, {yaw,pitch,aspect,focal}) {
  const {sky,mid,horizon,altitude,direction:[x,y,z]} = light;
  const forward = Math.sin(yaw)*x-Math.cos(yaw)*z;
  const depth = forward*Math.cos(pitch)-y*Math.sin(pitch);
  const line = Math.max(12,50-50*focal*Math.tan(pitch));
  const gradient = "linear-gradient("+css(sky)+", "+css(mid)+" "+line*.68+"%, "+css(horizon)+" "+line+"%)";
  if (depth <= .01 || altitude <= -.833) return gradient;
  const left = 50+50*focal*(x*Math.cos(yaw)+z*Math.sin(yaw))/(aspect*depth);
  const top = 50-50*focal*(y*Math.cos(pitch)+forward*Math.sin(pitch))/depth;
  if (left < -50 || left > 150 || top < -40 || top > 140) return gradient;
  const sun = clamp((altitude+.833)/1.5);
  return "radial-gradient(circle at "+left+"% "+top+"%,rgba(255,249,199,"+sun+") 0 1%,rgba(255,206,113,"+.49*sun+") 1.2%,transparent 16%),"+gradient;
}

// Project the campus onto the ground along sunlight and retain the highest
// caster at each texel. One small, reusable target, no CPU readbacks.
export function makeShadows(gl, program, buffer, count) {
  const size = 512;
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
  const depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,size,size);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  const pr = program(`attribute vec3 p; uniform vec2 slope; varying float h;
    void main(){ h=p.y/256.; gl_Position=vec4((p.xz-p.y*slope-vec2(80.,-150.))/540.,-h,1.); }`,
    `precision mediump float;varying float h;void main(){gl_FragColor=vec4(h,0.,0.,1.);}`);
  const pos = gl.getAttribLocation(pr,"p");
  const slope = gl.getUniformLocation(pr,"slope");
  return (light) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    gl.viewport(0,0,size,size);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(pr);
    gl.uniform2fv(slope,light.slope);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos,3,gl.FLOAT,false,28,0);
    gl.drawArrays(gl.TRIANGLES,0,count);
    gl.disableVertexAttribArray(pos);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    gl.bindTexture(gl.TEXTURE_2D,texture);
  };
}
