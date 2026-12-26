import * as THREE from "three";
import { blit, pass } from "./shared";

/*
 * Pictures arrive as WebP, small to send but four bytes a pixel once unpacked: two hundred of them filled more than a gigabyte.
 * Here the graphics chip packs each one into the form it reads natively, one byte a pixel, on its own and without a file more to send:
 * BC7 (mode 6) on computers, ASTC 4x4 on phones. Both are a line through colour space for every four by four pixels.
 */
const COMMON = `out uvec4 o; uniform highp sampler2D s; uniform vec2 size; uniform float lod; uniform bool srgb;
  vec4 P[16]; vec4 a,b; float W[16];
  uvec4 B; int at; void put(uint v,int n){ int i=at>>5,k=at&31; B[i]|=v<<k; if(k+n>32) B[i+1]|=v>>(32-k); at+=n; }
  void fit(){ vec4 m=vec4(0.),lo=vec4(1.),hi=vec4(0.); ivec2 c=ivec2(gl_FragCoord.xy)*4; for(int i=0;i<16;i++){ vec4 q=textureLod(s,(vec2(min(c+ivec2(i&3,i>>2),ivec2(size)-1))+.5)/size,lod); if(srgb) q.rgb=mix(q.rgb*12.92,1.055*pow(max(q.rgb,1e-6),vec3(1./2.4))-.055,step(.0031308,q.rgb)); P[i]=q; m+=q; lo=min(lo,q); hi=max(hi,q); } m/=16.;
    mat4 C=mat4(0.); for(int i=0;i<16;i++){ vec4 d=P[i]-m; C+=outerProduct(d,d); } vec4 v=hi-lo+1e-5; { vec4 c0=C[0]; int k=C[1][1]>c0.x?1:0; if(C[2][2]>C[k][k]) k=2; if(C[3][3]>C[k][k]) k=3; if(C[k][k]>1e-7) v=C[k]; }
    for(int i=0;i<6;i++){ v=C*v; v/=max(1e-9,max(max(abs(v.x),abs(v.y)),max(abs(v.z),abs(v.w)))); } float l=length(v); v=l>1e-4?v/l:vec4(.5);
    float x=9.,y=-9.; for(int i=0;i<16;i++){ float t=dot(P[i]-m,v); x=min(x,t); y=max(y,t); } a=clamp(m+v*x,0.,1.); b=clamp(m+v*y,0.,1.); }
  // with every pixel's place on the line settled, the best line for those places
  void refine(){ float aa=0.,ab=0.,bb=0.; vec4 x=vec4(0.),y=x; for(int i=0;i<16;i++){ float t=W[i],u=1.-t; aa+=u*u; ab+=u*t; bb+=t*t; x+=P[i]*u; y+=P[i]*t; } float d=aa*bb-ab*ab; if(abs(d)>1e-3){ a=clamp((x*bb-y*ab)/d,0.,1.); b=clamp((y*aa-x*ab)/d,0.,1.); } }
  void place(float n){ vec4 d=b-a; float l=dot(d,d); for(int i=0;i<16;i++) W[i]=l<1e-9?0.:floor(clamp(dot(P[i]-a,d)/l,0.,1.)*n+.5)/n; }`;
const BC7 = `${COMMON}
  uvec4 q7(vec4 c,out uint p){ vec4 v=c*255., x=clamp(floor(v*.5+.5),0.,127.), y=clamp(floor((v-1.)*.5+.5),0.,127.), e=x*2.-v, f=y*2.+1.-v; p=dot(e,e)<=dot(f,f)?0u:1u; return uvec4(p==0u?x:y); }
  void main(){ fit(); place(15.); refine(); place(15.); refine(); uint p,q; uvec4 x=q7(a,p),y=q7(b,q); a=(vec4(x)*2.+float(p))/255.; b=(vec4(y)*2.+float(q))/255.; place(15.);
    bool f=W[0]>.499; if(f){ uvec4 t=x; x=y; y=t; uint r=p; p=q; q=r; } B=uvec4(0u); at=0; put(64u,7); for(int i=0;i<4;i++){ put(x[i],7); put(y[i],7); } put(p,1); put(q,1);
    for(int i=0;i<16;i++){ uint w=uint(floor((f?1.-W[i]:W[i])*15.+.5)); put(w,i==0?3:4); } o=B; }`;
const ASTC = `${COMMON} uniform bool alpha; uint rev(uint v){ v=(v>>1&0x55555555u)|(v&0x55555555u)<<1; v=(v>>2&0x33333333u)|(v&0x33333333u)<<2; v=(v>>4&0x0F0F0F0Fu)|(v&0x0F0F0F0Fu)<<4; v=(v>>8&0x00FF00FFu)|(v&0x00FF00FFu)<<8; return v>>16|v<<16; }
  void main(){ float n=alpha?3.:7.; int k=alpha?2:3; fit(); if(!alpha){ a.a=b.a=1.; } place(n); refine(); if(!alpha) a.a=b.a=1.; place(n); uvec4 x=uvec4(a*255.+.5),y=uvec4(b*255.+.5); bool f=x.r+x.g+x.b>y.r+y.g+y.b; if(f){ uvec4 t=x; x=y; y=t; }
    B=uvec4(0u); at=0; put(alpha?66u:83u,11); put(0u,2); put(alpha?12u:8u,4); for(int i=0;i<(alpha?4:3);i++){ put(x[i],8); put(y[i],8); }
    uvec4 E=B; B=uvec4(0u); at=0; for(int i=0;i<16;i++) put(uint(floor((f?1.-W[i]:W[i])*n+.5)),k); o=E|uvec4(rev(B.w),rev(B.z),rev(B.y),rev(B.x)); }`; // the places are written backwards from the far end

type Kind = { mat: THREE.RawShaderMaterial; linear: number; srgb: number; name: string };
const kinds = new WeakMap<THREE.WebGLRenderer, Kind | null>(); let table: THREE.WebGLRenderTarget | undefined;

function kind(r: THREE.WebGLRenderer): Kind | null {
  let k = kinds.get(r); if (k !== undefined) return k;
  const u = { s: { value: null }, size: { value: new THREE.Vector2() }, lod: { value: 0 }, srgb: { value: false } }, gl = r.getContext(), bc = gl.getExtension("EXT_texture_compression_bptc"), as = bc ? null : gl.getExtension("WEBGL_compressed_texture_astc");
  k = bc ? { name: "bc7", mat: pass(BC7, u), linear: bc.COMPRESSED_RGBA_BPTC_UNORM_EXT, srgb: bc.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT } : as ? { name: "astc", mat: pass(ASTC, { ...u, alpha: { value: false } }), linear: as.COMPRESSED_RGBA_ASTC_4x4_KHR, srgb: as.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR } : null;
  kinds.set(r, k); return k;
}

const wrap = { [THREE.RepeatWrapping]: 10497, [THREE.ClampToEdgeWrapping]: 33071, [THREE.MirroredRepeatWrapping]: 33648 } as Record<number, number>;
/** Packs a picture that will never change again (one that will says so: `userData.live`). `alpha` where its holes matter. Whatever can't be packed is left as it was. */
export function squeeze(r: THREE.WebGLRenderer, t: THREE.Texture, alpha = true): boolean {
  const im = t.image as { width: number; height: number } | null, k = kind(r), gl = r.getContext() as WebGL2RenderingContext;
  if (!k || !im || (t as THREE.ExternalTexture).isExternalTexture || t.type !== THREE.UnsignedByteType || t.format !== THREE.RGBAFormat || t.userData.live) return false;
  const w = im.width & ~3, h = im.height & ~3; if (Math.min(w, h) < 200 || /* small ones cost nothing, and a soft glow drawn large would show the packing */ w > 8192 || h > 4096) return false;
  r.initTexture(t); const X = Math.max(table?.width ?? 256, w / 4), Y = Math.max(table?.height ?? 256, h / 4);
  if (table?.width !== X || table.height !== Y) { table?.dispose(); table = new THREE.WebGLRenderTarget(X, Y, { type: THREE.UnsignedIntType, format: THREE.RGBAIntegerFormat, internalFormat: "RGBA32UI", minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); }
  const srgb = t.colorSpace === THREE.SRGBColorSpace, mips = t.generateMipmaps && t.minFilter !== THREE.LinearFilter, levels = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, format = srgb ? k.srgb : k.linear, tex = gl.createTexture()!, buf = gl.createBuffer()!, u = k.mat.uniforms, was = r.getRenderTarget(), T = gl.TEXTURE_2D;
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, Math.ceil(w / 4) * Math.ceil(h / 4) * 16 * 1.5, gl.STREAM_COPY); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  const at: [number, number, number, number, number][] = []; let off = 0; u.s.value = t; u.srgb.value = srgb; if (u.alpha) u.alpha.value = alpha;
  for (let i = 0; i < levels; i++) {
    const a = Math.max(1, w >> i), b = Math.max(1, h >> i), x = Math.ceil(a / 4), y = Math.ceil(b / 4); u.size.value.set(a, b); u.lod.value = i; table.viewport.set(0, 0, x, y); blit(r, k.mat, table); r.setRenderTarget(table);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.readPixels(0, 0, x, y, gl.RGBA_INTEGER, gl.UNSIGNED_INT, off); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); at.push([a, b, x * y * 16, off, i]); off += x * y * 16;
  }
  r.setRenderTarget(was); r.state.activeTexture(gl.TEXTURE0); r.state.bindTexture(T, tex); gl.texStorage2D(T, levels, format, w, h); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, buf);
  for (const [a, b, n, o, i] of at) gl.compressedTexSubImage2D(T, i, 0, 0, a, b, format, n, o);
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); gl.deleteBuffer(buf);
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrap[t.wrapS]); gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap[t.wrapT]); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const an = gl.getExtension("EXT_texture_filter_anisotropic"); if (an && mips && t.anisotropy > 1) gl.texParameterf(T, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(t.anisotropy, r.capabilities.getMaxAnisotropy()));
  t.dispose(); const e = t as THREE.ExternalTexture; (e as { isExternalTexture: boolean }).isExternalTexture = true; e.sourceTexture = tex; return true; // from here on it is just a name for what the chip holds
}
/** Lets go of the unpacked picture, once nothing else needs it. */
export function release(t: THREE.Texture) { const i = t.image as ImageBitmap | HTMLCanvasElement | null; if (!i) return; if ("close" in i) i.close(); else if ("getContext" in i) i.width = i.height = 0; t.source.data = null; }
/** Nothing more to pack for now. */
export const packed = () => { table?.dispose(); table = undefined; };
