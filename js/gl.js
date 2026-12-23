import { KEYS } from './presets.js';

const VS = `#version 300 es
in vec2 a; out vec2 v; uniform float flip;
void main(){ v=a*.5+.5; gl_Position=vec4(a.x, a.y*flip, 0., 1.); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 v; out vec4 o;
`;
// 1) Encuadre + doble exposición + textos en pantalla. En todo el código v.y=0 es ARRIBA.
const COMP = HEAD + `
uniform sampler2D src, dbl, osd; uniform vec4 crop; uniform float useDbl, useOsd;
void main(){
  vec2 u=(v-.5)*crop.xy+.5+crop.zw;
  vec3 c=texture(src,u).rgb;
  if(useDbl>.5){ vec3 d=texture(dbl,v).rgb; c=1.-(1.-c*.72)*(1.-d*.72); }
  if(useOsd>.5){ vec4 t=texture(osd,v); c=mix(c,t.rgb/max(t.a,.001),t.a); }
  o=vec4(c,1.);
}`;
// 2) Desenfoque separable para el resplandor
const BLUR = HEAD + `
uniform sampler2D src; uniform vec2 dir;
void main(){ vec3 c=vec3(0.); float w=0.;
  for(int i=-5;i<=5;i++){ float k=exp(-float(i*i)/10.); c+=texture(src,v+dir*float(i)).rgb*k; w+=k; }
  o=vec4(c/w,1.); }`;
// 3) Todos los efectos
const FX = HEAD + `
uniform sampler2D src, blur, prev; uniform vec2 res; uniform float t, burst; uniform vec2 touch; uniform vec3 tone;
uniform float P[${KEYS.length}];
${KEYS.map((k, i) => `#define ${k}_ P[${i}]`).join('\n')}
float h1(float n){ return fract(sin(n*91.3458)*47453.5453); }
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n1(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i),h1(i+1.),f); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
vec3 yiq(vec3 c){ return vec3(dot(c,vec3(.299,.587,.114)),dot(c,vec3(.596,-.274,-.322)),dot(c,vec3(.211,-.523,.312))); }
vec3 rgb(vec3 y){ return vec3(y.x+.956*y.y+.621*y.z, y.x-.272*y.y-.647*y.z, y.x-1.106*y.y+1.703*y.z); }
float bayer(vec2 p){ ivec2 q=ivec2(p)&3; int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[q.y*4+q.x])+.5)/16.; }
void main(){
  float asp=res.x/res.y, T=mod(t,600.), fr=floor(T*24.);
  vec2 u=v; float edge=1.;
  if(curve_>0.){ vec2 c=v*2.-1.; c*=1.+curve_*.1*dot(c.yx*c.yx,vec2(1.)); c*=1.-curve_*.02; u=c*.5+.5;
    vec2 e=smoothstep(vec2(0.),vec2(.012),u)*smoothstep(vec2(0.),vec2(.012),1.-u); edge=e.x*e.y; }
  vec2 su=u; // posición en pantalla, antes de deformar la señal
  // película: el cuadro baila
  u+=(vec2(h1(fr),h1(fr+7.))-.5)*weave_*vec2(.006,.012);
  if(weave_>.4 && h1(floor(T*3.)+3.)>.965) u.y+=(h1(fr+2.)-.5)*.05*weave_;
  // cinta: líneas horizontales desplazadas
  float L=floor(su.y*240.), dx=0., st=0.;
  float J=jit_+burst*.8;
  dx+=(n1(L*.35+T*23.)-.5)*J*.009+(n1(L*.04-T*3.)-.5)*J*.016;
  float ty=fract(T*.045+n1(T*.2)*.3), b1=exp(-pow((su.y-ty)*16.,2.))*track_*step(.35,n1(T*.55)+track_*.3);
  float tz=fract(.7-T*.11), b2=exp(-pow((su.y-tz)*40.,2.))*track_*.6;
  float b3=exp(-pow((su.y-touch.x)*7.,2.))*touch.y;
  float band=b1+b2+b3+burst*.5*step(.4,n2(vec2(su.y*9.,T*14.)));
  dx+=band*((n2(vec2(L*.4,T*31.))-.5)*.09+.018);
  float hs=smoothstep(1.-.045*hsw_,1.,su.y)*step(.001,hsw_);
  dx+=hs*(.05+.09*n2(vec2(L,T*40.)))*hsw_;
  u.y+=burst*.06*(n1(T*18.)-.5)+touch.y*.012*(n1(T*20.)-.5);
  // glitch por bloques
  float gca=0.;
  if(glitch_>0.){ float g=floor(T*9.); float bl=floor(su.y*(5.+h1(g)*18.));
    if(h2(vec2(bl,g))<glitch_*.32){ dx+=(h2(vec2(bl,g+3.))-.5)*.32*glitch_; gca=glitch_*.02; }
    vec2 q=floor(su*vec2(9.,14.)); if(h2(q+g*3.1)<glitch_*.05) u=u+(vec2(h2(q+g),h2(q-g))-.5)*.35; }
  u.x+=dx;
  if(pixel_>0.){ float n=mix(420.,96.,sqrt(pixel_)); vec2 g=vec2(n*asp,n); if(asp<1.) g=vec2(n,n/asp); u=(floor(u*g)+.5)/g; }
  // muestreo Y/C separado: luma algo borrosa, croma muy arrastrada
  vec3 c0=texture(src,u).rgb, col=c0;
  float px=1./(480.*asp);
  if(soft_+bleed_+sharp_>0.){
    float Y=0.,W=0.,Yw=0.; vec2 C=vec2(0.); float CW=0.;
    for(int i=-4;i<=4;i++){ float f=float(i);
      float a=yiq(texture(src,u+vec2(f*px*(.3+soft_*1.5),0.)).rgb).x, k=exp(-f*f*.14); Y+=a*k; W+=k;
      vec2 c=yiq(texture(src,u+vec2(f*px*(.3+bleed_*4.5)-bleed_*px*7.,bleed_*.0022*mod(f,2.))).rgb).yz; float q=1.-abs(f)*.17; C+=c*q; CW+=q; }
    Y/=W; C/=CW; vec3 y0=yiq(c0);
    float wide=(yiq(texture(src,u+vec2(px*4.5,0.)).rgb).x+yiq(texture(src,u-vec2(px*4.5,0.)).rgb).x)*.5;
    float yy=mix(y0.x,Y,min(1.,soft_*3.)); yy+=(yy-wide)*sharp_*.6;
    col=rgb(vec3(yy,mix(y0.yz,C,min(1.,bleed_*4.))));
  }
  float ca=ca_*.007+gca+band*.008;
  if(ca>0.){ vec2 d=vec2(ca,0.); col.r+=texture(src,u+d).r-c0.r; col.b+=texture(src,u-d).b-c0.b; }
  if(ghost_>0.) col+=(texture(src,u-vec2(.028,0.)).rgb-.35)*ghost_*.2;
  vec3 B=texture(blur,u).rgb;
  if(halo_>0.){ vec3 g=max(B-.32,0.)*vec3(1.2,.86,.72); col=1.-(1.-clamp(col,0.,1.))*(1.-clamp(g*halo_,0.,1.)); }
  // color
  col*=1.+bri_*.8;
  col=(col-.5)*(1.+con_*(con_>0.?.9:.6))+.5;
  float Yc=dot(col,vec3(.299,.587,.114));
  col=mix(vec3(Yc),col,1.+sat_);
  col*=vec3(1.+temp_*.2,1.-tint_*.12,1.-temp_*.26);
  if(mono_>0.) col=mix(col,vec3(dot(col,vec3(.299,.587,.114)))*tone,mono_);
  col=mix(col,col*vec3(.84,.8,.8)+vec3(.1,.095,.12),fade_);
  // fugas de luz
  if(leak_>0.){ float k=n1(T*.35+4.); vec2 lp=su-vec2(step(.5,h1(floor(T*.12)))*1.1-.05,n1(T*.21));
    float l=exp(-dot(lp*vec2(2.6,1.3),lp*vec2(2.6,1.3))*2.2)*(.35+k)*leak_;
    vec3 lc=mix(vec3(1.,.2,.04),vec3(1.,.72,.25),l); col=1.-(1.-clamp(col,0.,1.))*(1.-clamp(lc*l,0.,1.)); }
  // nieve de cinta: manchas alargadas de luma y croma
  vec2 np=vec2(su.x*300.*asp,su.y*300.);
  if(noise_>0.||band>.01||hs>0.){
    float s=n2(vec2(np.x*.42,np.y)+vec2(h1(fr)*811.,h1(fr+5.)*577.))-.5;
    col+=s*noise_*.34;
    vec2 cn=vec2(n2(np*vec2(.05,.3)+h1(fr)*97.),n2(np*vec2(.05,.3)+h1(fr+9.)*131.))-.5;
    col+=rgb(vec3(0.,cn*noise_*.22));
    float sp=step(.8,n2(vec2(np.x*.12+T*170.,np.y*.9+T*37.)))*n2(np+T*91.);
    col=mix(col,vec3(.92),clamp(sp*(band*.8+hs*1.2),0.,1.)); col*=1.-hs*.35; }
  if(drop_>0.){ float ln=floor(su.y*230.); float r=h2(vec2(ln,fr));
    if(r<drop_*.014){ float x0=h2(vec2(ln+3.,fr)), w=.03+.22*h2(vec2(ln+5.,fr)); float d=(su.x-x0)/w;
      if(d>0.&&d<1.) col=mix(col,vec3(1.),(1.-d)*.85*step(.25,n1(su.x*180.))); } }
  // película
  if(grain_>0.){ vec2 g=su*vec2(540.*asp,540.); float a=n2(g+h1(fr)*311.)+n2(g*1.9+h1(fr+3.)*173.)-1.;
    float m=1.-.55*smoothstep(.55,1.,dot(col,vec3(.333))); col+=a*grain_*.24*m; }
  if(dust_>0.){ vec2 g=su*vec2(9.*asp,9.); vec2 id=floor(g); float r=h2(id+fr*1.7);
    if(r<dust_*.055){ vec2 c=.25+.5*vec2(h2(id+fr),h2(id-fr)); vec2 d=fract(g)-c; float a=n2(g*7.+fr);
      float rr=.03+.1*h2(id+fr+9.); float s=1.-smoothstep(rr*.6,rr,length(d*vec2(1.,1.5))+a*.05); col=mix(col,vec3(h1(r*999.)>.45?.95:.04),s*.8); } }
  if(scratch_>0.) for(int i=0;i<3;i++){ float s=floor(T*(1.4+float(i)))+float(i)*17.;
    if(h1(s)<scratch_*.75){ float x=h1(s+.3)+(n1(T*9.+float(i)*5.)-.5)*.006; float l=1.-smoothstep(.0,.0016,abs(su.x-x));
      col+=l*(.3+.35*n1(su.y*24.+fr))*(h1(s+.9)>.35?1.:-1.)*scratch_; } }
  if(flick_>0.) col*=1.+(h1(fr+1.)-.55)*flick_*.24;
  col+=burst*.12*(n2(np*.5+T*77.)-.3);
  // pantalla
  if(poster_>0.){ float n=mix(20.,3.,pow(poster_,.6)); float N=mix(420.,96.,sqrt(max(pixel_,.0001))); vec2 g=asp<1.?vec2(N,N/asp):vec2(N*asp,N);
    float d=bayer(floor(su*g)); col=floor(clamp(col,0.,1.)*n+d*.95)/n; }
  if(scan_>0.){ float s=.5+.5*cos(su.y*240.*6.28318); col*=1.-scan_*.42*s; col*=1.+scan_*.16; }
  if(mask_>0.){ float m=mod(floor(su.x*res.x/max(1.,res.x/960.)),3.); vec3 k=m<1.?vec3(1.,.55,.55):m<2.?vec3(.55,1.,.55):vec3(.55,.55,1.); col*=mix(vec3(1.),k*1.36,mask_); }
  if(roll_>0.){ float r=fract(su.y-T*.13); col*=1.-roll_*.4*smoothstep(.0,.12,r)*smoothstep(.34,.2,r); }
  if(vig_>0.){ vec2 q=su-.5; col*=1.-vig_*smoothstep(.12,.62,dot(q,q)*1.25)*.95; }
  col*=edge;
  col=clamp(col,0.,1.);
  if(trail_>0.) col=max(col,texture(prev,v).rgb*trail_*.86);
  o=vec4(col,1.);
}`;
const BLIT = HEAD + `uniform sampler2D src; void main(){ o=vec4(texture(src,v).rgb,1.); }`;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.init();
    this.lost = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.lost = false; this.onrestore?.(); });
  }
  init() {
    const gl = this.gl; this.w = this.h = 0; this.progs = {};
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const [n, fs] of Object.entries({ comp: COMP, blur: BLUR, fx: FX, blit: BLIT })) this.progs[n] = this.build(fs);
    this.tex = { src: this.mk(), osd: this.mk(), dbl: this.mk() };
    this.fb = {};
  }
  build(fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    }
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    const u = {}; return { p, u: n => u[n] ??= gl.getUniformLocation(p, n) };
  }
  mk(w, h) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w || 1, h || 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return t;
  }
  target(name, w, h) {
    const gl = this.gl, o = this.fb[name]; if (o) { gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); }
    const t = this.mk(w, h), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    this.fb[name] = { t, f, w, h };
  }
  size(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = this.canvas.width = w; this.h = this.canvas.height = h;
    this.target('comp', w, h); this.target('a', w, h); this.target('b', w, h);
    const k = 160 / Math.max(w, h), bw = Math.max(8, Math.round(w * k)), bh = Math.max(8, Math.round(h * k));
    this.target('b1', bw, bh); this.target('b2', bw, bh);
  }
  upload(name, el) {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.tex[name]);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, name === 'osd');
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
  }
  pass(name, target, texs, set) {
    const gl = this.gl, P = this.progs[name], t = target && this.fb[target];
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); gl.viewport(0, 0, t ? t.w : this.w, t ? t.h : this.h);
    gl.useProgram(P.p); gl.uniform1f(P.u('flip'), t ? 1 : -1);
    Object.entries(texs).forEach(([k, x], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(P.u(k), i); });
    gl.activeTexture(gl.TEXTURE0); set?.(gl, P.u); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // s: {crop, params, time, tone, burst, touch, osd, dbl}
  draw(s) {
    if (this.lost) return; const f = this.fb;
    this.pass('comp', 'comp', { src: this.tex.src, dbl: this.tex.dbl, osd: this.tex.osd }, (g, u) => {
      g.uniform4fv(u('crop'), s.crop); g.uniform1f(u('useDbl'), s.dbl ? 1 : 0); g.uniform1f(u('useOsd'), s.osd ? 1 : 0); });
    this.pass('blur', 'b1', { src: f.comp.t }, (g, u) => g.uniform2f(u('dir'), 1.2 / f.b1.w, 0));
    this.pass('blur', 'b2', { src: f.b1.t }, (g, u) => g.uniform2f(u('dir'), 0, 1.2 / f.b1.h));
    this.pass('fx', 'a', { src: f.comp.t, blur: f.b2.t, prev: f.b.t }, (g, u) => {
      g.uniform2f(u('res'), this.w, this.h); g.uniform1f(u('t'), s.time); g.uniform1f(u('burst'), s.burst);
      g.uniform2fv(u('touch'), s.touch); g.uniform3fv(u('tone'), s.tone); g.uniform1fv(u('P'), s.params); });
    this.pass('blit', null, { src: f.a.t });
    [f.a, f.b] = [f.b, f.a];
  }
}
