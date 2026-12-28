import { world } from "./world";
import { months } from "./months";
const FRAGMENT = `precision highp float;
varying vec3 tint,pos;
varying float kind;
uniform vec3 lawn,needles;
uniform vec4 weather; // snow, wet pavement, twilight, flowers
uniform float autumn;
varying float heat,dist;uniform vec3 mist;void main(){
 float snow=weather.x, wet=weather.y, night=weather.z;
 vec3 c=tint;
 vec2 p=floor(pos.xz*.72);
 float pattern=.5+.24*sin(.44*p.x+.65*sin(p.y*.6))+.21*cos(.32*p.y+.4*sin(p.x));
 float cover=smoothstep(pattern-.055,pattern+.055,snow);
 bool lit=false;
 if(kind>3.5 && kind<7.5){
   if(kind<4.5)c=mix(lawn*.66,vec3(.46,.61,.8),snow);
   else if(kind<5.5)c=vec3(.28,.18,.16);
   else if(kind<6.5)c=needles*(.52+tint.g*1.35);
   else c=mix(needles*(.55+tint.g*.63),tint,snow);
 }else if(kind<.5 && pos.y>=0. && pos.y<.3){
   if(pos.y<.14){
     bool park=pos.y>.10 && tint.r<.8;
     c=park?lawn*(.93+.13*pattern):mix(vec3(.69,.7,.69),lawn,.23);
     if(park){
       float scatter=fract(sin(dot(p,vec2(12.9898,78.233)))*4375.5453);
       if(scatter>.974)c=mix(c,vec3(1.,.79,.83),weather.w);
       if(scatter<.07)c=mix(c,vec3(.99,.52,.11),autumn);
     }
     c=mix(c,tint,cover);
   }else if(tint.r>.82 && abs(pos.y-.23)>.002){
     c=mix(vec3(.9,.82,.67),vec3(.36,.49,.59)+pattern*.16,wet);
     c=mix(c,tint,snow*snow);
   }else if(tint.b>tint.r)c=mix(tint,vec3(.27,.34,.43),wet*.6);
 }else if(c.b>.86 && c.g>.77 && c.b>c.r){
   c=mix(vec3(.47,.52,.62)*(.35+.65*c.g),c,snow);
 }
 bool pane=kind>24.5;
 if(pane){
   float glow=heat*(.20+1.15*tint.r);
   vec3 blue=mix(vec3(.06,.14,.34),vec3(.29,.50,.78),tint.g);
   c=mix(blue,mix(vec3(1.,.58,.14),vec3(1.,.93,.63),tint.g),min(glow,1.));
   lit=true;
 }
 if(abs(kind-9.)<.1 && c.r>.65){lit=true;c=vec3(1.,.8,.4);}
 if(kind==3. && pos.y>125. && c.r>c.g*1.12 && c.g>c.b*1.32){lit=true;c*=vec3(1.,.96,.89);}
 c=mix(c,vec3(dot(c,vec3(.3,.55,.15))),wet*.42);
 if(!lit)c*=mix(vec3(1.),(c.b>.81&&c.g>.66)?vec3(.68,.8,.99):vec3(.59,.68,.91),night);
 if(kind<.5 && pos.y<-.01)discard;
 if(kind==10.){
   if(pos.y<0.)c=mix(lawn,vec3(.49,.65,.90),snow);
   else {
    c=vec3(.18,.29,.51)*(.7+tint.g*.54);
    vec2 grid=vec2(pos.x+pos.z,pos.y)/vec2(7.,8.);
    if(fract(grid.x)<.45 && fract(grid.y)<.42 && fract(sin(dot(floor(grid),vec2(17.,8.)))*166.)>.72)c=vec3(.83,.64,.47);
   }
 }
 float haze=smoothstep(560.,1650.,dist)*.53;
 float edge=max(smoothstep(250.,346.,-pos.x),max(smoothstep(525.,625.,pos.x),smoothstep(545.,565.,-pos.z)));
 if(kind==10.)edge=pos.y<0.?smoothstep(330.,800.,-pos.z):.42+.45*smoothstep(580.,1240.,-pos.z);
 else if(pos.y>1.)edge=0.;
 if(kind<.5 && pos.y>=0. && pos.y<.34){
   float glow=0.;
   for(int i=0;i<2;i++){
    vec2 lamp=vec2(i==0?-50.:50.,53.);
    glow+=max(0.,1.-length(pos.xz-lamp)/13.);
   }
   c=mix(c,vec3(1.,.79,.43),glow*.52*night);
 }
 float fade=clamp(max(haze,edge),0.,1.);
 float alpha=kind==10. && pos.y<0.?1.-smoothstep(700.,1690.,-pos.z):1.;
 gl_FragColor=vec4(mix(c,mist,fade*(1.-heat*.32))*alpha,alpha);
}
`;
export function mountScene(root, profile) {
  const $ = (s) => root.querySelector(s),
    canvas = $("canvas"),
    owl = $("svg");
  const wings = owl.querySelectorAll('path[fill="#92cbfa"]'),
    tail = owl.querySelector('path[stroke="#ed4938"]');
  const gl = canvas.getContext("webgl", {
    antialias: true,
    alpha: true,
    premultipliedAlpha: true,
  });
  if (!gl) return null;
  const clamp = (x) => Math.max(0, Math.min(1, x)),
    ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
  const mix = (x, y, k) => x + (y - x) * k;
  const vertex = `attribute vec3 p,c;attribute float id;uniform vec3 eye;uniform vec4 view;
varying vec3 tint,pos;varying float kind,heat,dist;uniform float lights[7];
void main(){
 vec3 v=p-eye;
 float a=cos(view.x),b=sin(view.x),s=sin(view.y),w=cos(view.y);
 float x=a*v.x+b*v.z,z=a*v.z-b*v.x;
 float depth=-w*z-s*v.y;
 gl_Position=vec4(x*view.z/view.w,(w*v.y-s*z)*view.z,depth*1.001-4.,depth);
 pos=p;tint=c;kind=id;dist=depth;heat=0.;
 if(id==29.)heat=lights[0];if(id==30.)heat=lights[1];if(id==31.)heat=lights[2];if(id==32.)heat=lights[3];
 if(id==34.)heat=lights[4];if(id==25.)heat=lights[5];if(id==48.)heat=lights[6];
}`;
  function program(v, f) {
    const pr = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(pr, sh);
    }
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(pr));
    return pr;
  }
  // Continue the snowy ground beyond the cutout. The skyline is distant scenery.
  function extend(model) {
    const points = [];
    function wall(x, y, z, w, h, d, shade) {
      function side(a, b, c, d, light) {
        for (const p of [a, b, c, a, c, d])
          points.push(...p, shade * light, shade * light, shade * light, 10);
      }
      const corner = (dx, dz, dy) => [x + dx * w, y + dy * h, z + dz * d];
      const lo = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([i, j]) => corner(i, j, 0));
      const hi = lo.map(([a, b, c]) => [a, b + h, c]);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        side(lo[i], lo[j], hi[j], hi[i], i % 2 ? 0.54 : 0.87);
      }
      side(...hi, 1.3);
    }
    wall(-3200, -10, -1800, 6400, 9.97, 5000, 1);
    for (let row = 0; row < 5; row++) {
      for (let i = -40; i < 44; i++) {
        const k = Math.abs(Math.sin(i * 31.7 + row * 23.4));
        const h = 14 + k * 48 + row * 6;
        wall(i * 57 + row * 19, 0, -710 - row * 135, 32 + k * 21, h, 44, 0.7);
        if (i % 4 === 0)
          wall(i * 57 + row * 19 + 5, h, -707 - row * 135, 17, 7, 24, 0.7);
      }
    }
    const out = new Float32Array(model.length + points.length);
    out.set(model);
    out.set(points, model.length);
    return out;
  }
  const pr = program(vertex, FRAGMENT);
  const data = extend(world()),
    buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const attr = ["p", "c", "id"].map((n) => gl.getAttribLocation(pr, n));
  const flakes = program(
    `attribute vec3 seed;uniform float time,dpr,travel;
void main(){
 float layer=.35+seed.z*.65;
 float y=fract(seed.y-time*.087*layer-travel*.11*layer);
 float x=fract(seed.x+sin(time*.95+seed.y*32.)*.034*layer+travel*seed.z*.13);
 gl_Position=vec4(x*2.-1.,y*2.-1.,0.,1.);gl_PointSize=dpr*(1.4+3.7*pow(layer,4.));
}`,
    `precision mediump float;uniform float snow;
void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(.9,.96,1.,(1.-smoothstep(.14,.5,r))*.72*snow);}`,
  );
  const seeds = gl.createBuffer(),
    seed = gl.getAttribLocation(flakes, "seed");
  gl.bindBuffer(gl.ARRAY_BUFFER, seeds);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    Float32Array.from(
      { length: 540 },
      (_, i) => (((Math.sin(i * 54.3) * 13791) % 1) + 1) % 1,
    ),
    gl.STATIC_DRAW,
  );
  const known = [1, 2, 3, 4, 6, 17, 20];
  const ids = profile.visited.filter((n) => known.includes(n));
  let seconds = 0, snowTime = 0, ratio, frame = 0;
  let pass = null, snow = 1;
  const settled = () => pass ? pass.end : seconds >= 7;
  // Cache the final campus once. Only the transparent snow layer keeps drawing.
  const still = document.createElement("canvas");
  const background = still.getContext("2d");
  if (!background) return null;
  root.insertBefore(still, canvas);
  const uniform = (p, n) => gl.getUniformLocation(p, n);

  function camera(t) {
    const q = ease((t - 3.45) / 2.52),
      drift = 1 - (1 - clamp(t / 6)) ** 2;
    const yaw = 0.19 + 0.13 * drift + 0.09 * q,
      pitch = 0.396 - 0.045 * drift - 0.575 * q + .118 * (pass?.pull ?? 0);
    const pull = pass?.pull ?? 0;
    const distance = mix(790 - 55 * drift, 392, q) + 146 * pull;
    const focus = [mix(89, 0, q) + 38 * pull, mix(113, 150, q) + 39 * pull, mix(-129, 0, q)];
    const eye = [
      focus[0] - Math.sin(yaw) * Math.cos(pitch) * distance,
      focus[1] + Math.sin(pitch) * distance,
      focus[2] + Math.cos(yaw) * Math.cos(pitch) * distance,
    ];
    const aspect = canvas.width / canvas.height;
    const focal = 1.94 * Math.min(1, aspect / 0.43);
    return {
      eye,
      focus,
      yaw,
      pitch,
      aspect,
      focal,
      fov: (360 / Math.PI) * Math.atan(1 / focal),
    };
  }
  function draw() {
    const t = Math.min(seconds, 7),
      cam = camera(t),
      { eye, yaw, pitch, focal, aspect } = cam;
    const v = pass ? months[pass.previous].map((value, i) =>
      mix(value, months[pass.month][i], pass.blend)) : months[11];
    snow = v[12];
    const lights = known.map((n) => {
      const j = ids.indexOf(n);
      return j < 0
        ? 0
        : ease((t - 1.5 - (j * 1.36) / Math.max(1, ids.length - 1)) / 0.62) *
            v[14];
    });
    const mist = [0.45, 0.56, 0.79].map((x, i) => mix(v[9 + i], x, v[14]));
    const css = (a) =>
      "rgb(" + a.map((x) => Math.round(x * 255)).join(",") + ")";
    const mid = v.slice(6, 9).map((x, i) => mix(x, mist[i], 0.35));
    const line = 29 + 44 * ease((t - 3.45) / 2.52) - 9 * (pass?.pull ?? 0);
    root.style.background =
      "radial-gradient(circle at 84% " +
      (10 + 26 * ease((t - 3.45) / 2.52) + (pass?.pull ?? 0) * (4 + 5*v[14])) +
      "%,#fff0c4 0 1.75%,#ffe4a325 1.94%,transparent 10%),linear-gradient(" +
      css(v.slice(6, 9)) +
      " 0%, " +
      css(mid) +
      " " +
      line * 0.62 +
      "%, " +
      css(v.slice(9, 12)) +
      " " +
      (line - 3) +
      "%, " +
      css(mist) +
      " " +
      (line + 6) +
      "%)";
    gl.useProgram(pr);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    attr.forEach((a, i) => {
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, i === 2 ? 1 : 3, gl.FLOAT, false, 28, i * 12);
    });
    gl.uniform3fv(uniform(pr, "eye"), eye);
    gl.uniform4f(uniform(pr, "view"), yaw, pitch, focal, aspect);
    gl.uniform1fv(uniform(pr, "lights[0]"), lights);
    gl.uniform3fv(uniform(pr, "mist"), mist);
    gl.uniform3fv(uniform(pr, "lawn"), v.slice(0, 3));
    gl.uniform3fv(uniform(pr, "needles"), v.slice(3, 6));
    gl.uniform4fv(uniform(pr, "weather"), v.slice(12, 16));
    gl.uniform1f(uniform(pr, "autumn"), v[16]);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 7);
    attr.forEach((a) => gl.disableVertexAttribArray(a));
    if (settled()) {
      still.width = canvas.width;
      still.height = canvas.height;
      background.drawImage(canvas, 0, 0);
    } else if (still.width) {
      still.width = 0;
    }
    drawSnow();
    drawOwl(t);
  }
  function drawSnow() {
    if (settled()) gl.clear(gl.COLOR_BUFFER_BIT);
    if (!snow) return;
    gl.useProgram(flakes);
    gl.bindBuffer(gl.ARRAY_BUFFER, seeds);
    gl.enableVertexAttribArray(seed);
    gl.vertexAttribPointer(seed, 3, gl.FLOAT, false, 12, 0);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    for (const [n, val] of Object.entries({
      time: snowTime,
      dpr: ratio,
      travel: ease((seconds - 3.45) / 2.52),
      snow,
    }))
      gl.uniform1f(uniform(flakes, n), val);
    gl.drawArrays(gl.POINTS, 0, 180);
    gl.disableVertexAttribArray(seed);
  }
  function drawOwl(t) {
    const title = ease((t - 4.42) / 0.92);
    $("h1").style.opacity = title * (1 - (pass?.fade ?? 0));
    $("h1").style.transform = "translateY(" + (1 - title) * 18 + "px)";
    const flight = clamp((t - 5.45) / 1.35),
      u = 1 - (1 - flight) ** 2;
    const flap = Math.sin(seconds * 17) * (1 - ease((flight - 0.66) / 0.34));
    const x = 1.23 - 0.99 * u,
      y =
        0.87 - 0.128 * Math.sin(u * Math.PI) + 0.006 * Math.sin(seconds * 3.1);
    owl.style.opacity = flight > 0 ? 1 : 0;
    owl.style.transform =
      "translate(" +
      (x * root.clientWidth - owl.clientWidth / 2) +
      "px," +
      (y * root.clientHeight - owl.clientHeight / 2) +
      "px) rotate(" +
      (1 - u) * -13 +
      "deg) scale(" +
      (0.68 + 0.32 * u) +
      ")";
    for (const wing of wings)
      wing.setAttribute(
        "transform",
        "rotate(" +
          (-54 * (1 - ease((flight - 0.67) / 0.33)) + flap * 44) +
          " 26 3)",
      );
    const flutter = Math.sin(seconds * 8) * (2 + 4 * (1 - u));
    tail.setAttribute(
      "d",
      "M-29 8L0 13L31 8L48 " + (15 + flutter) + "L62 " + (8 - flutter),
    );
  }
  function resize() {
    ratio = Math.min(devicePixelRatio, 2);
    canvas.width = root.clientWidth * ratio;
    canvas.height = root.clientHeight * ratio;
    gl.viewport(0, 0, canvas.width, canvas.height);
    draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(root);
  resize();
  function stopSnow() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  return {
    render(elapsedMs, nextPass = null) {
      pass = nextPass;
      seconds = pass ? 7 : elapsedMs / 1000;
      snowTime = pass ? 7 + elapsedMs / 1000 : seconds;
      draw();
    },
    startSnow() {
      stopSnow();
      let previous = performance.now();
      function tick(now) {
        if (!snow || document.hidden || gl.isContextLost() || !settled()) return;
        const delta = now - previous;
        if (delta >= 32) {
          snowTime += Math.min(delta, 100) / 1000;
          previous = now;
          drawSnow();
        }
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
      return stopSnow;
    },
    dispose() {
      stopSnow();
      still.remove();
      observer.disconnect();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
