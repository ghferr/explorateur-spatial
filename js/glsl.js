// Tous les shaders (GLSL ES 3.00). `outils/verifier.mjs` les compile hors navigateur avec glslc.
// Convention : chaque astre est calculé dans un repère centré sur lui, dont l'unité est son rayon.

const BRUIT = /* glsl */`
float hasard(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float bruit(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hasard(i),hasard(i+vec3(1,0,0)),f.x),mix(hasard(i+vec3(0,1,0)),hasard(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hasard(i+vec3(0,0,1)),hasard(i+vec3(1,0,1)),f.x),mix(hasard(i+vec3(0,1,1)),hasard(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*bruit(p); p=p*2.03+7.1; a*=.5; } return s; }
`;
const COULEUR = /* glsl */`
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec3 ecran(vec3 l){ return pow(1.-exp(-max(l,0.)*1.35),vec3(1./2.2)); }
`;

const AIR = /* glsl */`
#ifndef PAS_AIR
#define PAS_AIR 12
#endif
uniform vec3 uSoleilAir, uRayleigh, uMie; uniform float uH, uHaut, uG, uForce;
uniform sampler2D uEpaisseur; // épaisseur optique vers le Soleil : u = cosinus, v = altitude
vec2 sphere(vec3 o, vec3 d, float r){
  float b=dot(o,d); vec3 q=o-b*d; float h=r*r-dot(q,q);
  if(h<0.) return vec2(1.,-1.); h=sqrt(h); return vec2(-b-h,-b+h);
}
// Voile d'air entre l'œil et la distance fin ; sol : le rayon s'y arrête sur quelque chose de solide.
vec4 air(vec3 o, vec3 d, float fin, bool sol){
  vec2 t=sphere(o,d,uHaut); t=vec2(max(t.x,0.),min(t.y,fin));
  if(t.y<=t.x) return vec4(0.);
  const int N=PAS_AIR; float l=t.y-t.x, tau=0.; vec3 somme=vec3(0.), ext=uRayleigh+uMie;
  for(int i=0;i<N;i++){
    float k=(float(i)+.5)/float(N), x, dt;
    // Vers le sol, les pas se resserrent là où l'air est dense.
    if(sol){ x=t.y-l*(1.-k)*(1.-k); dt=2.*l*(1.-k)/float(N); } else { x=t.x+l*k; dt=l/float(N); }
    vec3 p=o+d*x; float r=length(p), h=max(r-1.,0.);
    float m=exp(-h/uH)*dt; tau+=m*.5;
    float vers=texture(uEpaisseur,vec2(dot(p,uSoleilAir)/r*.5+.5,h/(uHaut-1.))).r;
    somme+=m*exp(-ext*(tau+vers)); tau+=m*.5;
  }
  float c=dot(d,uSoleilAir), g=uG;
  float pr=.0597*(1.+c*c), pm=.0796*(1.-g*g)/pow(max(1.+g*g-2.*g*c,1e-3),1.5);
  vec3 L=somme*(uRayleigh*pr+uMie*pm)*uForce;
  float a=1.-exp(-dot(ext,vec3(.333))*tau);
  // Devant le sol éclairé, le voile s'ajoute à une image déjà convertie pour l'écran : le convertir aussi le compterait
  // trop et brûlerait les continents. On revient à la pleine conversion vers le limbe, où il n'y a que l'air.
  vec3 voile=ecran(L);
  if(sol) voile=mix(voile,1.-exp(-L*1.35),.85*smoothstep(0.,.45,dot(normalize(o+d*t.y),-d)));
  return vec4(voile,a);
}
`;

export const SURFACE_V = /* glsl */`
out vec3 vP; out vec3 vL; out vec2 vUv;
void main(){
  vUv=uv; vL=normalize(position); vP=normalize(mat3(modelMatrix)*position);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const SURFACE_COMMUN = /* glsl */`
in vec3 vP; in vec3 vL;
layout(location=0) out vec4 sortie;
uniform vec3 uSoleil, uCam; uniform mat4 uTourne; uniform float uTemps, uDetail, uPlein;
uniform sampler2D uCarte;
${BRUIT}${COULEUR}
// Repère tangent : est (sens des u croissants) et nord (sens des v croissants).
void tangentes(vec3 N, out vec3 E, out vec3 S){
  E=normalize(mat3(uTourne)*vec3(vL.z,1e-5,-vL.x)); S=normalize(cross(N,E));
}
// Plein jour permanent : partout la même lumière de milieu de matinée, venue du nord-ouest, qui garde le relief lisible.
vec3 lumiere(vec3 N, vec3 E, vec3 S){ return uPlein>.5?normalize(N*1.25+(S-E)*.6):uSoleil; }
// Décalage en uv d'un déplacement tangent exprimé en rayons.
vec2 enUv(vec3 d, vec3 E, vec3 S){
  return vec2(dot(d,E)/(6.28318*max(length(vL.xz),.05)), dot(d,S)/3.14159);
}
// Grain ajouté en survol, là où la carte n'a plus de détail ; chaque octave s'efface avant de scintiller.
float grain(){
  if(uDetail<=0.) return 0.;
  float s=0., f=420., a=.5, l=length(fwidth(vL));
  for(int i=0;i<4;i++){ s+=a*(bruit(vL*f)-.5)*clamp(1.6-l*f*2.,0.,1.); f*=2.7; a*=.72; }
  return s*uDetail;
}
// En survol, les contours sont dentelés à une échelle plus fine que la carte : sans cela, un texel étalé se voit flou.
vec3 lireFin(sampler2D t, vec2 uv){
  vec2 dx=dFdx(uv), dy=dFdy(uv); dx.x-=round(dx.x); dy.x-=round(dy.x); // couture du 180e méridien
  if(uDetail>0.){
    float s=uDetail*smoothstep(.0012,.0003,length(dx)+length(dy)); vec3 p=vL*1600.;
    uv+=s*vec2(bruit(p)-.5+.5*(bruit(p*2.9)-.5),.6*(bruit(p+31.)-.5+.5*(bruit(p*2.9+31.)-.5)))*.00042;
  }
  return textureGrad(t,uv,dx,dy).rgb;
}
`;

// Loupes de la Terre (terre.js) : grandes textures à cases ; cases = rangs i, j de la tuile présente et son opacité.
// Rend le poids de la loupe à cet endroit et, dans uv, où la lire. Le bord d'une case ne déborde pas sur sa voisine, qui peut être vide.
const LOUPE = /* glsl */`
float loupe(vec2 ll, vec3 pas, vec2 centre, vec3 q, vec2 c, vec2 t, float n, float marge, out vec2 uv){
  uv=(c+clamp(t-c,marge,1.-marge))/n;
  vec2 e=abs(t-centre); float b=n*.5-.52;
  return pas.z*q.z*(all(lessThan(abs(q.xy-c),vec2(.5)))?1.:0.)*smoothstep(b,b-.45,max(e.x,e.y));
}
`;
const MONDE = /* glsl */`
uniform sampler2D uMondeRelief; uniform vec3 uPasMonde; uniform vec2 uCentreMonde; uniform vec3 uCasesMonde[36];
${LOUPE}
float poidsMonde(vec2 ll, float marge, out vec2 uv){
  vec2 t=(ll+vec2(180.,90.))/uPasMonde.xy, c=floor(t); ivec2 m=ivec2(mod(c,6.));
  return loupe(ll,uPasMonde,uCentreMonde,uCasesMonde[m.y*6+m.x],c,t,6.,marge,uv);
}
`;
/* La Terre et Mars en vrai relief. De près (uGrille), des quadrillages emboîtés, de deux en deux fois plus larges, dont les points sont
   fixés au sol : quand on avance, chaque montagne garde ses points, donc sa forme. position = (rang, rang, niveau). Vers le bord de
   chaque niveau, un point sur deux rejoint son voisin, et la surface devient celle du niveau suivant, sans marche.
   De loin, une toile d'anneaux centrée sous le vaisseau, serrée là où l'on est et jusque derrière
   l'horizon, soulevée selon l'altitude. position = (cosinus, sinus, rang de l'anneau de 0 à 1). */
export const SECTEURS = 448; // de la toile du relief
export const DEMI = 56, NIVEAUX = 12; // des quadrillages : demi-côté en mailles, nombre de niveaux
export const TERRE_V = /* glsl */`
uniform float uGrille, uMorphe; uniform vec2 uSous; uniform vec4 uNiveaux[${NIVEAUX}]; // centre (en rangs pairs) et maille de chaque niveau
#define PAS_SECTEUR ${(2 * Math.PI / SECTEURS).toFixed(6)}
uniform sampler2D uRelief; uniform vec3 uNadir, uEst, uNord, uCode; uniform vec4 uToile; // échelle, étendue, exagération, pas
out vec3 vP; out vec3 vL; out float vH; out vec4 vAir;
uniform vec3 uCam; uniform float uDedans;
#define PAS_AIR 8
${COULEUR}${AIR}
#ifdef LOUPES
${MONDE}
#endif
void main(){
  float ecart; vec2 uv;
  if(uGrille>.5){
    int l=int(position.z+.5); vec4 n=uNiveaux[l]; vec2 q=n.xy+position.xy*n.z, r=abs(q-uSous)/(n.z*${DEMI}.);
    float m=smoothstep(.55,.86,max(r.x,r.y)); if(l==0) m=max(m,uMorphe);
    q-=mod(abs(position.xy),2.)*m*n.z;
    vL=normalize(uNadir+q.x*uEst+q.y*uNord); // ici, l'axe du quadrillage et ses deux côtés
    ecart=n.z*exp2(m)*1.6*57.2957795;
  } else {
    float angle=min(uToile.x*sinh(position.z*uToile.y),3.1);
    vL=normalize(cos(angle)*uNadir+sin(angle)*(position.x*uEst+position.y*uNord));
    // On lit une moyenne nettement plus large que l'écart entre deux points, d'un anneau ou d'un secteur à l'autre : la toile glisse
    // sur le sol sans que les montagnes changent trop de forme. 2,46 = 2 puissance 1,3 (NonReg.md).
    ecart=max(sqrt(angle*angle+uToile.x*uToile.x)*uToile.w,angle*PAS_SECTEUR)*2.46*57.2957795;
  }
  vec2 ll=vec2(atan(-vL.z,vL.x),atan(vL.y,length(vL.xz)))*57.2957795;
  float b=textureLod(uRelief,ll/vec2(360.,180.)+.5,max(0.,log2(ecart/360.*float(textureSize(uRelief,0).x)))).b;
#ifdef LOUPES
  if(uPasMonde.z>0.){
    float n=max(0.,log2(ecart/uPasMonde.x*128.)), w=poidsMonde(ll,min(.5,.5*exp2(n)/128.),uv);
    if(w>0.) b=mix(b,textureLod(uMondeRelief,uv,n).b,w);
  }
#endif
  vH=(pow(b,uCode.x)*uCode.y+uCode.z)*uToile.z; // codage propre à l'astre : relief.js
  vP=normalize(mat3(modelMatrix)*vL);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vL*(1.+vH),1.);
  // Dans l'air, le sol porte sa brume, jusqu'au sommet que l'on voit. Elle varie doucement : la calculer par point du relief suffit,
  // et coûte bien moins que par point de l'image.
  vAir=vec4(0.);
  if(uDedans>.5){ vec3 p=vP*(1.+vH)-uCam; float l=length(p); vAir=air(uCam,p/l,l,true); }
}`;

export const TERRE_F = /* glsl */`
${SURFACE_COMMUN}
uniform sampler2D uAnnexe, uRelief; uniform float uNuages, uVoiles, uPentes; in float vH; in vec4 vAir;
${MONDE}
uniform sampler2D uMonde; uniform vec4 uTuilesFrance; // rangs des tuiles fines de France : ailleurs, ce sont des villes
// France détaillée : ensemble, puis deux loupes. Le reste du monde : la loupe MONDE, puis les villes dans la loupe fine.
uniform sampler2D uFrance, uFranceRelief, uMoyen, uFin; uniform float uFranceOk;
uniform vec4 uBornes, uZone; uniform vec3 uPasMoyen, uPasFin; uniform vec2 uCentreMoyen, uCentreFin;
uniform vec3 uCasesMoyen[25], uCasesFin[36];
uniform sampler2D uIgn; uniform vec3 uPasIgn, uCasesIgn[36]; uniform vec2 uCentreIgn; // photos fines téléchargées
void main(){
  vec3 N=normalize(vP), V=normalize(uCam-N), E, S; tangentes(N,E,S);
  vec2 ll=vec2(atan(-vL.z,vL.x),atan(vL.y,length(vL.xz)))*57.2957795, dx=dFdx(ll), dy=dFdy(ll);
  dx.x-=360.*round(dx.x/360.); dy.x-=360.*round(dy.x/360.); // couture du 180e méridien
  vec2 vUv=ll/vec2(360.,180.)+.5, gx=dx/vec2(360.,180.), gy=dy/vec2(360.,180.), z;
  vec2 bord=min(ll-uZone.xy,uZone.zw-ll); float fr=uFranceOk*smoothstep(0.,mix(.3,1.3,smoothstep(.02,.2,length(uCam)-1.)),min(bord.x,bord.y)); // raccord large de haut, étroit de près
  vec3 photo=vec3(0.), fRelief=vec3(.5,.5,0.), fine=vec3(0.); float fin=0., wFin=0., wVille=0.;
  if(uPasFin.z>0.){
    vec2 t=(ll+vec2(180.,90.))/uPasFin.xy, c=floor(t); ivec2 m=ivec2(mod(c,6.)); vec2 h=1./(uPasFin.xy*6.);
    float w=loupe(ll,uPasFin,uCentreFin,uCasesFin[m.y*6+m.x],c,t,6.,.001,z); if(w>0.) fine=textureGrad(uFin,z,dx*h,dy*h).rgb;
    if(all(greaterThan(c,uTuilesFrance.xy-.5))&&all(lessThan(c,uTuilesFrance.zw+.5))) wFin=w; else wVille=w;
  }
  if(fr>0.){
    vec2 k=1./(uBornes.zw-uBornes.xy), uv=(ll-uBornes.xy)*k;
    photo=textureGrad(uFrance,uv,dx*k,dy*k).rgb; fRelief=textureGrad(uFranceRelief,uv,dx*k,dy*k).rgb;
    if(uPasMoyen.z>0.){
      vec2 t=(ll+vec2(180.,90.))/uPasMoyen.xy, c=floor(t); ivec2 m=ivec2(mod(c,5.)); vec2 h=1./(uPasMoyen.xy*5.);
      float w=loupe(ll,uPasMoyen,uCentreMoyen,uCasesMoyen[m.y*5+m.x],c,t,5.,.001,z); if(w>0.) photo=mix(photo,textureGrad(uMoyen,z,dx*h,dy*h).rgb,w); fin=w*.6;
    }
    photo=mix(photo,fine,wFin); fin=max(fin,wFin);
    if(uPasIgn.z>0.){
      vec2 t=(ll+vec2(180.,90.))/uPasIgn.xy, c=floor(t); ivec2 m=ivec2(mod(c,6.)); vec2 h=1./(uPasIgn.xy*6.);
      float w=loupe(ll,uPasIgn,uCentreIgn,uCasesIgn[m.y*6+m.x],c,t,6.,.001,z);
      // Transparentes en mer ; teinte ramenée à celle des autres photos (moyenne de 48 lieux).
      if(w>0.){ vec4 f=textureGrad(uIgn,z,dx*h,dy*h); w*=smoothstep(.6,1.,f.a); photo=mix(photo,f.rgb/max(f.a,.01)*vec3(.89,.945,.81),w); fin=max(fin,w); }
    }
    // Cours d'eau dessinés seulement de haut : de près, ce sont ceux des photos que l'on voit.
    photo=lin(photo); photo=max(mix(vec3(dot(photo,vec3(.25,.6,.15))),photo,1.3),0.);
    photo=mix(photo*1.1,vec3(.02,.07,.2),fRelief.b*.6*(1.-fin));
  }
  // Le monde : pentes et photo du globe entier, puis de la loupe, puis des villes.
  vec2 pMonde=textureGrad(uRelief,vUv,gx,gy).rg*2.-1.; vec3 ailleurs=lin(lireFin(uCarte,vUv)); float wM=0.;
  if(uPasMonde.z>0.){
    vec2 h=1./(uPasMonde.xy*6.); wM=poidsMonde(ll,.001,z);
    if(wM>0.){
      ailleurs=mix(ailleurs,lin(textureGrad(uMonde,z,dx*h,dy*h).rgb),wM); poidsMonde(ll,.004,z);
      pMonde=mix(pMonde,textureGrad(uMondeRelief,z,dx*h,dy*h).rg*2.-1.,wM);
    }
  }
  ailleurs=mix(ailleurs,lin(fine),wVille);
  float net=max(wM*.75,wVille); // là où la photo est nette, le grain inventé s'efface
  float g=grain()*(1.-fr)*(1.-net);
  vec3 L=lumiere(N,E,S);
  vec3 annexe=lireFin(uAnnexe,vUv);
  float mer=smoothstep(.3,.7,annexe.g), brut=dot(N,L);
  vec2 pente=mix(pMonde*(1.-mer*(1.-wM)),(fRelief.rg*2.-1.)*1.15,fr)*uPentes;
  vec3 Nr=normalize(N+E*pente.x+S*pente.y+(E*g+S*g)*.25*(1.-mer));
  float jour=max(dot(Nr,L),0.)*smoothstep(-.06,.06,brut);
  // Ombrage de carte, éclairé du nord-ouest : le relief se lit même quand le Soleil est au zénith.
  jour*=clamp(1.+.5*dot(pente,vec2(-.707,.707)),.36,1.6);
  vec3 sol=mix(ailleurs*(1.+g*.9*(1.-.8*mer)),photo,fr);
  // Ombre des nuages, projetée dans la direction du Soleil.
  vec2 d=enUv((L-N*brut)*.006/max(brut,.18),E,S);
  float ombre=1.-.6*uVoiles*texture(uAnnexe,vUv+vec2(uNuages,0.)+d).r;
  vec3 teinte=exp(-vec3(.05,.13,.32)/(max(brut,0.)+.12));
  vec3 c=mix(vec3(dot(sol,vec3(.25,.6,.15))),sol,1.22)*jour*ombre*teinte*.95;
  // Reflet du Soleil sur l'océan, légèrement brisé par les vagues.
  vec3 H=normalize(L+V); float vague=(bruit(vL*900.+uTemps*.4)-.5)*.02*uDetail;
  float ndh=max(dot(normalize(N+vague*(E+S)),H),0.);
  c+=mer*ombre*teinte*(pow(ndh,90.)*1.1+pow(ndh,14.)*.07)*smoothstep(0.,.15,brut);
  float nuit=smoothstep(.06,-.14,brut);
  c+=nuit*(vec3(1.,.62,.28)*pow(max(annexe.b-.05,0.),1.6)*3.+sol*vec3(.006,.009,.018));
  sortie=vec4(ecran(c),1.);
  sortie.rgb=sortie.rgb*(1.-vAir.a)+vAir.rgb; // brume : TERRE_V
}`;

// Nuages : coque translucide dont l'épaisseur est rendue par parallaxe sur cinq couches.
export const NUAGES_F = /* glsl */`
in vec2 vUv;
${SURFACE_COMMUN}
uniform float uVoiles, uDedans;
${AIR}
void main(){
  vec3 N=normalize(vP), V=normalize(uCam-N), E, S; tangentes(N,E,S);
  vec3 L=lumiere(N,E,S); float ndv=max(dot(N,V),.16), brut=dot(N,L);
  vec2 pas=enUv(-(V-N*dot(N,V))/ndv*.0032,E,S);
  float a=0., haut=0.;
  for(int i=0;i<5;i++){
    float k=float(i)/5.; float c=texture(uCarte,vUv+pas*k).r;
    float w=smoothstep(1.-k-.45,1.-k,c)*(1.-a); a+=w*.8; haut+=w*.8*(1.-k);
  }
  float c0=texture(uCarte,vUv).r; a=max(a*c0*1.25,c0*.72);
  // uVoiles : densité choisie ; les voiles minces s'effacent les premiers.
  a=clamp(a*(1.+grain()*.9),0.,1.); a=uVoiles*mix(a*smoothstep(.12,.75,a),a,uVoiles);
  vec2 vers=enUv((L-N*brut)*.004/max(brut,.25),E,S);
  float relief=clamp(1.+(c0-texture(uCarte,vUv+vers).r)*1.6,.45,1.5);
  vec3 teinte=exp(-vec3(.05,.15,.36)/(max(brut,0.)+.1));
  vec3 l=vec3(1.2)*teinte*relief*(.75+.35*haut)*smoothstep(-.05,.5,brut)+vec3(.004,.006,.011);
  l=ecran(l);
  if(uDedans>.5){ vec3 p=N*1.012-uCam; float d=length(p); vec4 b=air(uCam,p/d,d,true); l=l*(1.-b.a)+b.rgb; }
  sortie=vec4(l*a,a);
}`;

export const ROCHE_F = /* glsl */`
#ifndef RELIEF
in vec2 vUv;
#endif
${SURFACE_COMMUN}
#ifdef RELIEF
uniform sampler2D uRelief; uniform float uPentes, uVrai; in float vH; in vec4 vAir; // uVrai : 0 tant que les altitudes manquent
#endif
#ifdef FINES
${LOUPE}
uniform sampler2D uFineA, uFineB, uFineC; uniform vec3 uPasA, uPasB, uPasC, uCasesA[36], uCasesB[36], uCasesC[36]; uniform vec2 uCentreA, uCentreB, uCentreC;
#define FINE(T,P,M,C) if(P.z>0.){ vec2 q=(ll+vec2(180.,90.))/P.xy, c=floor(q), z, k=1./(P.xy*6.); ivec2 m=ivec2(mod(c,6.)); \
  float w=loupe(ll,P,M,C[m.y*6+m.x],c,q,6.,.001,z); if(w>0.){ t=mix(t,textureGrad(T,z,lx*k,ly*k).rgb,w); net=mix(net,1.,w); } }
// Photos de la NASA, de la plus large à la plus fine. Rend dans net la part de l'image qui en vient.
vec3 affiner(vec3 t, out float net){
  vec2 ll=vec2(atan(-vL.z,vL.x),atan(vL.y,length(vL.xz)))*57.2957795, lx=dFdx(ll), ly=dFdy(ll); net=0.;
  lx.x-=360.*round(lx.x/360.); ly.x-=360.*round(ly.x/360.);
  FINE(uFineA,uPasA,uCentreA,uCasesA) FINE(uFineB,uPasB,uCentreB,uCasesB) FINE(uFineC,uPasC,uCentreC,uCasesC)
  return t;
}
#endif
uniform float uBosses, uContraste; uniform vec3 uVoile;
#ifdef SITES
// Vues d'orbite d'un site de mission : quatre, de la plus large à la plus fine, rangées dans une seule image. Mesurées depuis le site
// (directions uSiteN vers le haut, uSiteE vers l'est, uSiteH vers le nord) : des degrés comptés depuis Greenwich seraient à dix mètres près.
uniform sampler2D uSite; uniform float uSitePart; uniform vec3 uSiteN, uSiteE, uSiteH; uniform vec4 uVues[4]; // écart au site, demi-côtés ; radians
vec3 rapprocher(vec3 t, inout float net){
  vec3 d=vL-uSiteN; vec2 p=vec2(dot(d,uSiteE),dot(d,uSiteH));
  float s=uSiteN.y, c=sqrt(1.-s*s); p.y-=.5*s/c*p.x*p.x; p.x/=c-p.y*s;
  vec2 dx=dFdx(p), dy=dFdy(p); if(dot(vL,uSiteN)<.9) return t;
  for(int i=0;i<4;i++){
    vec4 v=uVues[i]; vec2 e=(p-v.xy)/v.zw, k=.25/v.zw; float w=uSitePart*smoothstep(1.,.8,max(abs(e.x),abs(e.y)));
    if(w>0.){ t=mix(t,textureGrad(uSite,(vec2(float(i&1),float(i>>1))+clamp(e*.5+.5,.002,.998))*.5,dx*k,dy*k).rgb,w); net=mix(net,1.,w); }
  }
  return t;
}
#endif
// De près, un point de la carte couvre plusieurs points de l'écran : on le lisse par une courbe (B-spline cubique, en quatre lectures),
// avec un très léger tremblé. Un décalage plus grand qu'un point de la carte mettrait des dents de scie au bord des cratères.
vec3 lireNet(sampler2D t, vec2 uv){
  vec2 dx=dFdx(uv), dy=dFdy(uv); dx.x-=round(dx.x); dy.x-=round(dy.x);
  vec2 s=vec2(textureSize(t,0)); float gros=smoothstep(1.1,.5,max(length(dx*s),length(dy*s)));
  vec3 net=textureGrad(t,uv,dx,dy).rgb; if(gros<=0.) return net;
  vec3 b=vL*3600.; uv+=uDetail*.00009*vec2(bruit(b)-.5+.5*(bruit(b*2.9)-.5),.6*(bruit(b+31.)-.5+.5*(bruit(b*2.9+31.)-.5)));
  vec2 p=uv*s-.5, i=floor(p), f=p-i, g=1.-f;
  vec2 w0=g*g*g/6., w1=(4.-6.*f*f+3.*f*f*f)/6., w3=f*f*f/6., a=w0+w1, c=1.-a, u=(i-.5+w1/a)/s, v=(i+1.5+w3/c)/s;
  vec3 doux=a.y*(a.x*textureLod(t,u,0.).rgb+c.x*textureLod(t,vec2(v.x,u.y),0.).rgb)+c.y*(a.x*textureLod(t,vec2(u.x,v.y),0.).rgb+c.x*textureLod(t,v,0.).rgb);
  return mix(net,doux,gros);
}
#ifdef CRATERES
// Petits cratères imaginés, sous la définition de la carte : inclinaison du sol autour de centres tirés au hasard.
vec3 crateres(float f){
  float w=clamp(1.5-length(fwidth(vL))*f*5.,0.,1.)*uDetail; if(w<=0.) return vec3(0.);
  vec3 q=vL*f, b=floor(q-.5), n=vec3(0.);
  for(int i=0;i<8;i++){
    vec3 c=b+vec3(i&1,(i>>1)&1,(i>>2)&1); float h=hasard(c+3.7); if(h>.6) continue;
    vec3 d=q-(c+.5+.5*(vec3(hasard(c+11.3),hasard(c+23.9),hasard(c+47.1))-.5));
    float r=mix(.1,.4,h*h*2.8), l=length(d)/r;
    n-=normalize(d+1e-5)*(l<1.?l*l*.28:-max(1.35-l,0.)*.55);
  }
  return n*w;
}
#endif
void main(){
  vec3 N=normalize(vP), V=normalize(uCam-N), E, S; tangentes(N,E,S);
#ifdef RELIEF
  vec2 vUv=vec2(atan(-vL.z,vL.x),atan(vL.y,length(vL.xz)))/vec2(6.2831853,3.14159265)+.5, dx=dFdx(vUv), dy=dFdy(vUv); dx.x-=round(dx.x); dy.x-=round(dy.x);
#endif
  vec3 t=lireNet(uCarte,vUv), L=lumiere(N,E,S); float net=0.;
#ifdef FINES
  t=affiner(t,net);
#endif
#ifdef SITES
  if(uSitePart>0.) t=rapprocher(t,net);
#endif
  t=lin(t); float g=grain()*(1.-.8*net), h=dot(t,vec3(.333));
  // Relief suggéré par la luminance : ce n'est pas une altimétrie.
  // Deux échelles : le bord des cratères, puis les formes larges. Pentes plafonnées, et ombrage de carte venu du nord-ouest.
  #define CLAIR(x,y,b) dot(lin(texture(uCarte,vUv+vec2(x,y),b).rgb),vec3(.333))
  const float e=1./8192., f=1./2048.;
  vec2 pente=vec2(CLAIR(e,0.,0.)-CLAIR(-e,0.,0.),CLAIR(0.,2.*e,0.)-CLAIR(0.,-2.*e,0.))+.55*vec2(CLAIR(f,0.,1.)-CLAIR(-f,0.,1.),CLAIR(0.,2.*f,1.)-CLAIR(0.,-2.*f,1.));
  pente*=-uBosses*(1.-.5*net); pente/=sqrt(1.+1.2*dot(pente,pente));
#ifdef RELIEF
  // Dès qu'on les a, les vraies pentes, mesurées par altimétrie.
  pente=mix(pente,(textureGrad(uRelief,vUv,dx,dy).rg*2.-1.)*uPentes,uVrai);
#endif
  vec3 Nr=normalize(N+E*(pente.x+g*.18)+S*(pente.y-g*.18)); t*=clamp(1.+.55*dot(pente,vec2(-.707,.707)),.4,1.6);
  t*=pow(max(h,.004)/.26,uContraste-1.); // mers sombres, terres claires
#ifdef CRATERES
  if(net<1.) Nr=normalize(Nr+(crateres(170.)+crateres(610.)*.8)*(1.-net));
#endif
  float l=max(dot(Nr,L),0.)*smoothstep(-.03,.05,dot(N,L));
  l=mix(l,l*2./(l+max(dot(N,V),0.)+.25),.5);
  vec3 teinte=exp(-uVoile/(max(dot(N,L),0.)+.12));
  sortie=vec4(ecran(t*(1.+g*.5)*l*teinte*1.45+t*.004),1.);
#ifdef RELIEF
  sortie.rgb=sortie.rgb*(1.-vAir.a)+vAir.rgb;
#endif
}`;

export const GAZ_F = /* glsl */`
in vec2 vUv;
${SURFACE_COMMUN}
uniform float uFlux, uNerf, uFond; uniform vec4 uBrume, uTache; // tache tournante : centre et rayons en uv
#ifdef ANNEAUX
uniform sampler2D uAnneaux; uniform vec3 uAxe; uniform vec2 uBords;
#endif
vec3 lire(vec2 uv){ return lin(texture(uCarte,uv).rgb); }
// Hauteur des nuages : les zones claires sont de hauts nuages d'ammoniac, les bandes brunes laissent voir plus bas.
// Clarté comparée à celle des environs, lue à des finesses fixes (1 024 et 64 points de large) : la même de près et de loin.
float haut(vec2 uv, vec2 n){ return smoothstep(-.35,.35,dot(textureLod(uCarte,uv,n.x).rgb-textureLod(uCarte,uv,n.y).rgb,vec3(.333))*3.2); }
// Voiles fins de la couche du dessus, étirés par les vents.
float voiles(vec3 q){ q*=vec3(22.,95.,22.); q.xz+=uTemps*.02; return smoothstep(.46,.8,(bruit(q)+.55*bruit(q*2.3+5.)+.3*bruit(q*5.1+9.))/1.85+.06); }
void main(){
  vec3 N=normalize(vP), V=normalize(uCam-N);
  // Écoulement : deux phases décalées qui se relaient, pour des volutes sans étirement ni à-coup. Les bandes filent en sens alternés.
  float y=vL.y*(1.+.04*(bruit(vL*vec3(5.,12.,5.))-.5));
  vec2 v=vec2(.55*sin(y*42.)+1.1*(bruit(vL*vec3(9.,26.,9.))-.5), .5*(bruit(vL*vec3(16.,22.,16.)+4.)-.5))*.02*uFlux;
  float p=uTemps*.045, a=fract(p), b=fract(p+.5);
  vec2 u0=vUv, u1=vUv, tr=(vUv-uTache.xy)/max(uTache.zw,1e-4); float dans=uTache.z>0.?smoothstep(1.25,.55,length(tr)):0.;
  v*=1.-dans; u0+=v*(a-.5); u1+=v*(b-.5);
  if(dans>0.){ // la Grande Tache rouge tourne sur elle-même, dans le sens inverse des aiguilles d'une montre
    float w=1.5*dans, ca=cos(w*(a-.5)), sa=sin(w*(a-.5)), cb=cos(w*(b-.5)), sb=sin(w*(b-.5));
    u0+=(vec2(ca*tr.x+sa*tr.y,ca*tr.y-sa*tr.x)-tr)*uTache.zw; u1+=(vec2(cb*tr.x+sb*tr.y,cb*tr.y-sb*tr.x)-tr)*uTache.zw;
  }
  // Vue de biais, une bande profonde se décale derrière ses voisines plus hautes ; éclairée de biais, elle reçoit leur ombre.
  vec3 E, S; tangentes(N,E,S); vec3 L=lumiere(N,E,S), biais=(V-N*dot(N,V))/max(dot(N,V),.2);
  float brut=dot(N,L), h=1., ombre=1., voile=0.;
  if(uFond>0.){
    vec2 vue=-enUv(biais,E,S)*uFond, jour=enUv(L-N*brut,E,S)*uFond/max(brut,.3);
    vec2 pt=fwidth(vUv); float large=float(textureSize(uCarte,0).x); vec2 fins=vec2(max(log2(large/1024.),log2(max(pt.x,pt.y*.5)*large)),log2(large/64.));
    float h0=haut(vUv,fins), creux=1.-.5*(h0+haut(vUv+vue*(1.-h0),fins));
    u0+=vue*creux; u1+=vue*creux; h=1.-creux;
    ombre=clamp(1.-1.5*(haut(vUv+vue*creux+jour,fins)-h),.5,1.3);
    if(uDetail>0.){
      mat3 T=mat3(uTourne); float k=uFond*.9/dot(T[0],T[0]); // vers le repère de l'astre
      voile=voiles(normalize(vL+biais*T*k*length(T[0])))*uDetail*(.25+.75*h);
      ombre*=1.-.45*uDetail*voiles(normalize(vL-(L-N*brut)/max(brut,.3)*T*k*length(T[0])))*(1.-.6*h);
    }
  }
  vec2 fin=uDetail*uFlux*.0025*vec2(fbm(vL*vec3(60.,190.,60.)+uTemps*.03)-.5, .5*(fbm(vL*vec3(90.,150.,90.)-uTemps*.03)-.5));
  float mel=abs(1.-2.*a); vec3 t=mix(lire(u0+fin),lire(u1+fin),mel);
  t=max(mix(vec3(.32),t,1.+uNerf*(1.+.6*(1.-abs(2.*mel-1.)))),t*.35); // contraste, un peu plus quand le mélange l'affaiblit
  t*=1.+uDetail*.35*(fbm(vL*vec3(110.,420.,110.))-.47);
  t*=ombre*mix(vec3(.84,.76,.68),vec3(1.05),h); // plus on voit bas, plus c'est sombre et brun
  t=mix(t,t*.55+uBrume.rgb*.6,voile*.55);
  t=mix(t,uBrume.rgb,uBrume.a*pow(1.-max(dot(N,V),0.),3.)); // brume épaissie vers le bord du disque
  float l=max(brut,0.)*smoothstep(-.04,.1,brut)*pow(max(dot(N,V),0.)+.02,.25);
#ifdef ANNEAUX
  float d=-dot(N,uAxe)/dot(uSoleil,uAxe);
  if(d>0.){ float r=(length(N+uSoleil*d)-uBords.x)/(uBords.y-uBords.x);
    if(r>0.&&r<1.) l*=1.-.85*texture(uAnneaux,vec2(r,.5)).a; }
#endif
  sortie=vec4(ecran(t*l*1.45+t*.003),1.);
}`;

// Une lune simplifiée : deux teintes, des traits, des taches rondes, une face sombre. Repère : la lune elle-même.
export const LUNE_V = /* glsl */`
out vec3 vL; out vec3 vN; out vec3 vQ;
void main(){ vL=position; vec4 q=modelMatrix*vec4(position,1.); vQ=q.xyz; vN=normalize(mat3(modelMatrix)*position); gl_Position=projectionMatrix*viewMatrix*q; }`;
export const LUNE_F = /* glsl */`
in vec3 vL; in vec3 vN; in vec3 vQ; layout(location=0) out vec4 sortie;
uniform vec3 uSoleil, uOeil, uClair, uFonce, uTrait; uniform vec4 uMotif; uniform float uPlein, uOmbre, uGraine;
${BRUIT}${COULEUR}
void main(){
  vec3 p=normalize(vL), q=p*uMotif.x+uGraine, N=normalize(vN), V=normalize(uOeil-vQ), L=uPlein>.5?normalize(V+vec3(0.,.5,0.)):uSoleil;
  float net=clamp(1.5-length(fwidth(p))*12.,0.,1.);
  vec3 c=mix(uFonce,uClair,smoothstep(.32,.62,fbm(q)));
  c=mix(c,uTrait,uMotif.w*smoothstep(-.15,.25,p.z+.25*(fbm(q)-.5))); // Japet : la face avant est noire
  if(uMotif.y>0.){ float e=min(abs(fbm(q*1.3+3.)-.47),abs(fbm(q*1.7+19.)-.47)); c=mix(c,uTrait,uMotif.y*.75*smoothstep(.022,.004,e)*net); }
  if(uMotif.z>0.) for(int k=0;k<2;k++){
    vec3 g=p*(k==0?3.2:7.)+uGraine, b=floor(g-.5);
    for(int i=0;i<8;i++){
      vec3 o=b+vec3(i&1,(i>>1)&1,(i>>2)&1); float h=hasard(o+5.1); if(h>.55) continue;
      vec3 d=g-(o+.5+.6*(vec3(hasard(o+11.3),hasard(o+23.9),hasard(o+47.1))-.5)); float l=length(d)/mix(.12,.42,h*1.8);
      c=mix(c,uTrait,uMotif.z*smoothstep(1.,.55,l));
    }
  }
  c*=.86+.28*bruit(p*38.);
  float l=max(dot(N,L),0.)*uOmbre; l=mix(l,l*2./(l+max(dot(N,V),0.)+.25),.4);
  sortie=vec4(ecran(lin(c)*l*1.9+lin(c)*.006),1.);
}`;

export const FOYERS = 5; // éruptions possibles en même temps : soleil.js
export const SOLEIL_F = /* glsl */`
in vec2 vUv;
${SURFACE_COMMUN}
uniform vec4 uFoyers[${FOYERS}]; // pied des éruptions, et force de leur éclair
void main(){
  vec3 N=normalize(vP); float m=max(dot(N,normalize(uCam-N)),0.);
  vec3 t=lin(texture(uCarte,vUv).rgb);
  float g=fbm(vL*26.+vec3(0.,uTemps*.05,0.))+.55*fbm(vL*90.-uTemps*.08);
  vec3 c=t*(.5+1.5*g)*mix(vec3(.8,.38,.16),vec3(1.7,1.45,1.1),pow(m,.6));
  for(int i=0;i<${FOYERS};i++){ vec3 d=vL-uFoyers[i].xyz; c+=uFoyers[i].w*vec3(1.6,1.15,.7)*exp(-dot(d,d)*420.)*(.4+g); }
  sortie=vec4(ecran(c*2.2),1.);
}`;

/* Une éruption : des rubans tournés vers l'œil. position = (place le long du ruban, bord, rang). uForme = genre, phase, taille, graine.
   Repère : le pied est en haut de la sphère, à (0, 1, 0). */
export const ERUPTION_V = /* glsl */`
uniform vec4 uForme; out vec2 vR; out vec3 vG; out float vA;
float tire(float n){ return fract(sin(n*12.9898+uForme.w*78.233)*43758.5453); }
vec3 place(float s){
  float b=position.z, a=tire(b+1.), c=tire(b+2.)-.5, d=tire(b+3.)-.5, ph=uForme.y, z=uForme.z; vec3 p;
  float monte=smoothstep(0.,.28,ph);
  if(uForme.x>.5&&uForme.x<1.5){ // jet : une gerbe étroite, qui monte puis retombe
    float h=z*(.45+.9*a)*monte*(1.-.35*smoothstep(.6,1.,ph));
    p=vec3((c*.35+.06*sin(s*5.+b))*s*h,s*h,(d*.35+.06*cos(s*4.+b*2.))*s*h);
    p.x+=c*.03; p.z+=d*.03;
  } else {
    float q=3.14159265*s, gonfle=uForme.x>1.5?1.+7.*pow(max(ph-.12,0.),1.35):1.;
    float w=z*(.28+.3*a), h=z*(.45+.75*a)*monte*gonfle;
    p=vec3(-w*cos(q)*(1.+(uForme.x>1.5?.9*(gonfle-1.):.25)*sin(q)),h*pow(max(sin(q),0.),.8),d*z*(.7+1.6*(gonfle-1.)*sin(q)));
    p.z+=.05*z*sin(q*3.+b*2.+ph*9.)*sin(q); p.x+=c*z*.25;
  }
  return normalize(vec3(p.x,1.,p.z))*(.997+p.y);
}
void main(){
  float s=position.x, ph=uForme.y, coronale=step(1.5,uForme.x); vec3 p=place(s);
  vec4 q=modelViewMatrix*vec4(p,1.), r=modelViewMatrix*vec4(place(s+.01),1.);
  float large=uForme.z*(.007+.022*pow(tire(position.z+7.),2.))*(1.+coronale*4.*ph)*length(modelViewMatrix[0].xyz);
  if(uForme.x>.5&&uForme.x<1.5) large*=.8+3.*s;
  q.xyz+=normalize(cross(r.xyz-q.xyz,q.xyz)+1e-7)*position.y*large;
  gl_Position=projectionMatrix*q;
  vR=vec2(s,position.y); vG=vec3(position.z*7.3,uForme.w,length(p)-1.);
  vA=smoothstep(0.,.1,ph)*smoothstep(1.,coronale>.5?.45:.7,ph)*(coronale>.5?.75:1.);
}`;
export const ERUPTION_F = /* glsl */`
in vec2 vR; in vec3 vG; in float vA; layout(location=0) out vec4 sortie; uniform vec4 uForme; uniform float uTemps;
${BRUIT}${COULEUR}
void main(){
  float jet=step(.5,uForme.x)*step(uForme.x,1.5), file=vR.x*mix(9.,5.,jet)-uTemps*mix(.5,1.3,jet);
  float n=bruit(vec3(file,vG.x,vG.y))*.65+bruit(vec3(file*3.1,vG.x+vR.y*1.5,vG.y+4.))*.35;
  float bord=1.-vR.y*vR.y, a=vA*bord*bord*smoothstep(.3,.75,n)*mix(1.,pow(1.-vR.x,.8),jet);
  // Blanc doré au pied, rouge orangé en haut, là où le gaz s'étale et refroidit.
  vec3 c=mix(vec3(1.,.62,.26),vec3(1.,.27,.07),smoothstep(0.,uForme.z*.8,vG.z));
  sortie=vec4(c*a*.6,0.);
}`;

export const ANNEAUX_V = /* glsl */`
out vec3 vP; out vec3 vL;
void main(){ vL=position; vP=mat3(modelMatrix)*position/uRayon; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`
  .replace('out vec3 vP;', 'uniform float uRayon; out vec3 vP;');
export const ANNEAUX_F = /* glsl */`
in vec3 vP; in vec3 vL; layout(location=0) out vec4 sortie;
uniform vec3 uSoleil, uCam, uAxe; uniform vec2 uBords; uniform sampler2D uAnneaux; uniform float uDetail;
${BRUIT}${COULEUR}
void main(){
  float r=length(vL.xy), x=(r-uBords.x)/(uBords.y-uBords.x);
  vec4 t=texture(uAnneaux,vec2(x,.5));
  vec3 V=normalize(uCam-vP);
  // Face éclairée claire, face opposée vue par transparence.
  float memeFace=step(0.,dot(uSoleil,uAxe)*dot(V,uAxe));
  float l=mix(.35*(1.-t.a*.6)+.25*pow(max(dot(-V,uSoleil),0.),6.),1.,memeFace);
  float b=dot(vP,uSoleil), d=length(vP-b*uSoleil);
  if(b<0.) l*=smoothstep(.985,1.015,d);
  float f=length(fwidth(vL));
  float fin=(bruit(vec3(r*900.,0.,1.))-.5)*clamp(1.5-f*900.,0.,1.)+(bruit(vec3(vL.xy*260.,3.))-.5)*clamp(1.5-f*260.,0.,1.)
    +(bruit(vec3(r*5200.,0.,7.))-.5)*clamp(1.5-f*5200.,0.,1.)+(bruit(vec3(vL.xy*2300.,9.))-.5)*clamp(1.5-f*2300.,0.,1.);
  // Milliers d'annelets, de plus en plus fins en approchant, et ondes de densité.
  float g=0.; for(int i=0;i<4;i++){ float q=48.*pow(3.6,float(i)); g+=(bruit(vec3(r*q,0.,float(i)*9.+2.))-.5)*clamp(1.5-f*q,0.,1.); }
  g+=.5*sin(2600.*(r-1.6)*(r-1.6)+2.*atan(vL.y,vL.x))*smoothstep(.28,.02,abs(r-1.8))*clamp(1.5-f*600.,0.,1.);
  l*=clamp(1.+.55*g,.25,1.9); fin+=.9*g;
  // Tout près, la nappe s'éclaircit : les blocs de glace la remplacent.
  float a=clamp(t.a*(1.+fin*.6),0.,1.)*mix(.35,1.,smoothstep(.0,.14,length(uCam-vP)));
  sortie=vec4(ecran(lin(t.rgb)*(l+.004)*2.4)*a,a);
}`;

// --- Atmosphère : diffusion simple (Rayleigh + Mie) intégrée le long du regard ---
export const ATMO_V = /* glsl */`
uniform float uRayon; out vec3 vQ;
void main(){ vQ=mat3(modelMatrix)*position/uRayon; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
export const ATMO_F = /* glsl */`
in vec3 vQ; layout(location=0) out vec4 sortie;
uniform vec3 uCam;
${COULEUR}${AIR}
void main(){
  vec3 d=normalize(vQ-uCam); vec2 s=sphere(uCam,d,1.); bool sol=s.x>0.&&s.y>s.x;
  sortie=air(uCam,d,sol?s.x:1e9,sol);
}`;

// --- Fond, halo ---
export const CIEL_F = /* glsl */`
in vec3 vP; in vec3 vL; in vec2 vUv; layout(location=0) out vec4 sortie; uniform sampler2D uCarte;
void main(){ vec3 c=texture(uCarte,vUv).rgb; sortie=vec4(c*c*1.15,1.); }`;
export const HALO_V = /* glsl */`
uniform float uTaille; out vec2 vC;
void main(){ vC=position.xy; vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.); p.xy+=position.xy*uTaille; gl_Position=projectionMatrix*p; }`;
export const HALO_F = /* glsl */`
in vec2 vC; layout(location=0) out vec4 sortie; uniform float uCoeur; uniform vec3 uTeinte;
void main(){
  float r=length(vC); if(r>1.) discard; float x=max(r-uCoeur,0.)/(1.-uCoeur);
  float i=pow(1.-x,5.)*.75+pow(1.-x,2.)*.09;
  sortie=vec4(uTeinte*i,0.);
}`;

// --- Lignes de gravité (gravite.js) ---
const MASSES = 9;
const TOILE = /* glsl */`
uniform vec3 uFond;                                  // entonnoir du Soleil : creux, largeur, bord de la toile
uniform vec3 uPlaces[${MASSES}], uPuits[${MASSES}];  // astres : x, z, hauteur ; creux, largeur, portée
uniform int uQui;                                    // −1 : la grande toile ; sinon la pièce fine autour de cet astre
`;
export const TOILE_V = /* glsl */`
${TOILE}
out vec2 vX; out float vH;
void main(){
  vX=position.xz; if(uQui>=0) vX=uPlaces[uQui].xy+position.xz*uPuits[uQui].z;
  float s=1.+length(vX)/uFond.y, b=1.+uFond.z/uFond.y, y=0.;
  vH=-uFond.x*(1./(s*s)-1./(b*b));
  if(uQui>=0) for(int i=0;i<${MASSES};i++){
    vec3 p=uPuits[i]; float d=distance(vX,uPlaces[i].xy), k=1.-smoothstep(.45*p.z,p.z,d);
    vH-=p.x/(1.+d/p.y)*k; y+=uPlaces[i].z*k; // la toile passe par l'astre, un peu au-dessus ou au-dessous du plan
  }
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vX.x,vH+y,vX.y,1.);
}`;
export const TOILE_F = /* glsl */`
in vec2 vX; in float vH; layout(location=0) out vec4 sortie;
${TOILE}
uniform vec3 uTeintes[${MASSES}]; uniform float uForce;
// Un trait là où s passe par zéro ; il s'efface quand les traits se toucheraient à l'écran.
float trait(float s){ float w=fwidth(s); return (1.-smoothstep(.4*w,1.5*w,abs(s)))*clamp(1.7-1.4*w,0.,1.); }
void main(){
  float r=length(vX), a=atan(vX.y,vX.x), ici=uQui<0?1.:distance(vX,uPlaces[max(uQui,0)].xy)/uPuits[max(uQui,0)].z, trou=0.;
  // Chaque endroit n'est dessiné que par la pièce de l'astre qui le domine.
  for(int i=0;i<${MASSES};i++) if(i!=uQui&&distance(vX,uPlaces[i].xy)/uPuits[i].z<ici) trou=1.;
  float g=max(trait(sin(r*.26179939)),max(trait(sin(a*18.)),trait(sin(a*36.))*smoothstep(75.,130.,r))); // un cercle toutes les 12 unités
  float bas=clamp(-vH/130.,0.,1.);
  vec3 teinte=mix(mix(vec3(.16,.38,1.),vec3(.62,.28,1.),smoothstep(.02,.3,bas)),vec3(1.,.55,.18),smoothstep(.25,.85,bas));
  if(uQui>=0){ // le quadrillage se resserre autour de l'astre
    vec2 x=vX-uPlaces[uQui].xy; float d=length(x), b=atan(x.y,x.x), l=uPuits[uQui].z, k=1.-smoothstep(.55*l,.97*l,d);
    g=mix(g,max(trait(sin(d/l*31.415927)),trait(sin(b*8.))),k);
    teinte=mix(teinte,uTeintes[uQui],.65*k);
  }
  if(trou>0.) discard; // après les dérivées, qui ont besoin de tous les points
  float bord=1.-smoothstep(uFond.z-45.,uFond.z,r);
  sortie=vec4(teinte*(.03*uForce+.62*g),.1*uForce+.35*g)*bord*uForce;
}`;

// --- Galaxies ---
// 1) Plan de la galaxie vu de dessus, calculé une fois : R vieilles étoiles, G étoiles jeunes, B nébuleuses, A poussières.
export const PLEIN_V = /* glsl */`out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
export const PLAN_F = /* glsl */`
in vec2 vUv; layout(location=0) out vec4 sortie;
uniform float uBras, uPas, uBarre, uFloc, uGraine, uCercle;
${BRUIT}
void main(){
  vec2 p=(vUv-.5)/.45; vec3 g=vec3(0.,0.,uGraine);
  float r=length(p)+1e-4, th=atan(p.y,p.x);
  float trouble=fbm(vec3(p*3.5,0.)+g)-.47, fil=fbm(vec3(p*13.,2.)+g), menu=fbm(vec3(p*42.,5.)+g);
  float ph=uBras*(th-log(max(r,max(uBarre,.03)))/uPas)+trouble*uFloc;
  float bras=pow(.5+.5*cos(ph),2.6), sombre=pow(.5+.5*cos(ph+.85),7.);
  float disque=exp(-r*2.9)*smoothstep(1.02,.72,r);
  float centre=smoothstep(.05,.24,r), hors=smoothstep(uBarre*.75,uBarre*1.1+.02,r);
  float vieux=disque*(.55+.6*bras), jeune=disque*bras*hors*centre*(.35+1.5*fil)*1.7;
  if(uBarre>0.) vieux+=exp(-pow(abs(p.x)/uBarre,4.)-pow(p.y/(uBarre*.2),2.))*.42;
  float hii=bras*hors*centre*smoothstep(.6,.76,menu)*smoothstep(1.,.45,r);
  float pous=(sombre*hors+.22)*smoothstep(.32,.66,fil+.35*(menu-.5))*smoothstep(1.,.55,r)*smoothstep(.02,.12,r);
  if(uCercle>0.){ // Anneau de poussières régulier, façon Sombrero.
    pous=exp(-pow((r-uCercle)/.09,2.))*(.65+.6*fil); jeune*=.15; hii*=.1; vieux=disque*.9+.12*exp(-pow((r-uCercle)/.12,2.));
  }
  sortie=vec4(sqrt(clamp(vec4(vieux,jeune,hii,pous),0.,1.)));
}`;
// 2) Volume parcouru le long du regard : émission des étoiles, absorption par la poussière.
export const GALAXIE_V = /* glsl */`
out vec3 vQ; void main(){ vQ=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
export const GALAXIE_F = /* glsl */`
in vec3 vQ; layout(location=0) out vec4 sortie;
uniform vec3 uCamL; uniform sampler2D uPlan; uniform float uDisque, uPoussiere, uEp, uJet, uEclat; uniform vec3 uBulbe;
${COULEUR}
void main(){
  vec3 d=normalize(vQ-uCamL), o=uCamL;
  float b=dot(o,d); vec3 q=o-b*d; float h=1.-dot(q,q); if(h<=0.) discard;
  h=sqrt(h); float t0=max(-b-h,0.), t1=-b+h;
  float dy=abs(d.y)<1e-4?1e-4:d.y, a0=(-uEp-o.y)/dy, a1=(uEp-o.y)/dy;
  t0=max(t0,min(a0,a1)); t1=min(t1,max(a0,a1)); if(t1<=t0) discard;
  // Les pas se resserrent de part et d'autre du plan, où se trouvent disque et poussières.
  float tc=clamp(-o.y/dy,t0,t1), alea=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 T=vec3(1.), L=vec3(0.); float lod=clamp(log2(length(o)*1.4),0.,3.);
  const int N=14;
  for(int c=0;c<2;c++){
    float debut=c==0?t0:tc, l=c==0?tc-t0:t1-tc; if(l<1e-4) continue;
    for(int i=0;i<N;i++){
      float k=(float(i)+alea)/float(N), x, dt;
      if(c==0){ x=debut+l*(1.-(1.-k)*(1.-k)); dt=2.*l*(1.-k)/float(N); } else { x=debut+l*k*k; dt=2.*l*k/float(N); }
      vec3 p=o+d*x; float y=abs(p.y); vec3 e=vec3(0.); float s=0.;
      if(uDisque>0.){
        vec4 m=textureLod(uPlan,p.xz*.45+.5,lod); m*=m;
        e+=uDisque*(m.r*vec3(1.,.76,.5)*exp(-y/.034)*7.+m.g*vec3(.42,.62,1.)*exp(-y/.016)*17.+m.b*vec3(1.,.22,.38)*exp(-y/.012)*13.);
        s=m.a*exp(-y/.011)*uPoussiere;
      }
      float rb=length(p*vec3(1.,uBulbe.z,1.));
      e+=uBulbe.x*vec3(1.,.8,.55)*exp(-rb/uBulbe.y)*smoothstep(1.,.6,length(p));
      if(uJet>0.&&p.x>0.) e+=uJet*vec3(.5,.7,1.)*exp(-dot(p.yz,p.yz)/2.5e-4)*smoothstep(.62,.3,p.x)*(.6+.4*sin(p.x*70.));
      T*=exp(-s*vec3(1.,1.45,2.)*dt); L+=T*e*dt;
    }
  }
  sortie=vec4(ecran(L*uEclat),1.-dot(T,vec3(.333)));
}`;
export const ETOILES_V = /* glsl */`
attribute vec3 teinte; attribute float taille; uniform float uPixels; out vec3 vT;
void main(){
  vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p;
  gl_PointSize=clamp(taille*uPixels,1.,7.); vT=teinte;
}`;
export const ETOILES_F = /* glsl */`
in vec3 vT; layout(location=0) out vec4 sortie; uniform float uEclat;
void main(){ float r=length(gl_PointCoord-.5)*2.; if(r>1.) discard; sortie=vec4(vT*pow(1.-r,1.5)*uEclat,0.); }`;

// --- Roches : ceinture d'astéroïdes et, avec DISQUE, grains des anneaux. Tout est calculé par rapport à l'œil (roches.js) ---
export const NUEE_V = /* glsl */`
attribute vec4 graine; attribute vec4 axe; out vec3 vN; out vec3 vL; out vec3 vR; out float vTon;
uniform vec3 uBoite, uModulo, uOeil; uniform vec2 uTailles; uniform float uTemps, uForce;
#ifdef DISQUE
uniform sampler2D uAnneaux; uniform vec2 uBords;
#endif
void main(){
  vec3 r=mod(graine.xyz*uBoite-uModulo+.5*uBoite,uBoite)-.5*uBoite; float t=mix(uTailles.x,uTailles.y,pow(graine.w,5.));
#ifdef DISQUE
  r.y=(graine.y-.5)*uBoite.y-uOeil.y; float x=(length(uOeil.xz+r.xz)-uBords.x)/(uBords.y-uBords.x);
  t*=step(fract(graine.w*17.3),textureLod(uAnneaux,vec2(clamp(x,0.,1.),.5),0.).a)*step(0.,x)*step(x,1.);
  t*=smoothstep(1.,.7,length(r.xz)/(.5*uBoite.x));
#else
  vec3 a=uOeil+r; t*=smoothstep(14.,9.,abs(length(a.xz)-170.))*smoothstep(5.,3.5,abs(a.y))*smoothstep(1.,.7,length(r)/(.5*uBoite.x));
#endif
  t*=uForce;
  // Une roche sur la route s'écarte au lieu de traverser le vaisseau.
  float l=max(length(r),1e-6), m=1.7*t; if(l<m) r*=m/l;
  vec3 k=normalize(axe.xyz+1e-3); float g=uTemps*axe.w*.5+graine.w*40., c=cos(g), s=sin(g);
  vec3 f=vec3(1.,.62+.38*fract(graine.w*31.),.7+.3*fract(graine.w*57.)), q=position*f, n=normalize(normal/f);
  q=q*c+cross(k,q)*s+k*dot(k,q)*(1.-c); n=n*c+cross(k,n)*s+k*dot(k,n)*(1.-c);
  vL=position*2.+graine.xyz*50.; vN=mat3(modelMatrix)*n; vR=mat3(modelMatrix)*(r+q*t); vTon=.6+.7*fract(graine.w*83.);
  gl_Position=t>0.?projectionMatrix*modelViewMatrix*vec4(r+q*t,1.):vec4(2.,2.,2.,1.);
}`;
export const NUEE_F = /* glsl */`
in vec3 vN; in vec3 vL; in vec3 vR; in float vTon; layout(location=0) out vec4 sortie;
uniform vec3 uSoleil, uTeinte; uniform float uPlein, uOmbre;
${BRUIT}${COULEUR}
void main(){
  float net=clamp(1.5-length(fwidth(vL))*2.,0.,1.);
  vec3 V=normalize(-vR), L=uPlein>.5?normalize(V+vec3(0.,.6,0.)):uSoleil, q=vL*2.3;
  vec3 b=vec3(bruit(q),bruit(q+17.),bruit(q+31.))-.5+.5*(vec3(bruit(q*3.1),bruit(q*3.1+17.),bruit(q*3.1+31.))-.5);
  vec3 N=normalize(normalize(vN)+b*.9*net);
  if(net>.15) for(int k=0;k<2;k++){ // cratères
    vec3 g=vL*(k==0?1.1:2.9), a=floor(g-.5);
    for(int i=0;i<8;i++){ vec3 o=a+vec3(i&1,(i>>1)&1,(i>>2)&1); float h=hasard(o+3.7); if(h>.5) continue; vec3 e=g-(o+.5+.5*(vec3(hasard(o+11.3),hasard(o+23.9),hasard(o+47.1))-.5)); float d=length(e)/(.2+.5*h); N+=e/max(length(e),1e-4)*(smoothstep(.2,.8,d)*smoothstep(1.,.85,d)-.5*smoothstep(.85,1.,d)*smoothstep(1.25,1.,d))*net; }
  }
  N=normalize(N);
  float l=max(dot(N,L),0.)*uOmbre, c=.72+.5*(bruit(vL*1.1)-.2)*net;
  sortie=vec4(ecran(lin(uTeinte)*vTon*c*(l*2.3+.012)),1.);
}`;

// --- Piliers de la création (nebuleuse.js). Volume : R poussière, G gaz, B lumière reçue, A bruit répétable ---
export const NEB_FORMES_F = /* glsl */`
in vec2 vUv; layout(location=0) out vec4 sortie; uniform float uZ;
${BRUIT}
float boucle(vec3 p, float n){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); vec3 a=mod(i,n), b=mod(i+1.,n);
  return mix(mix(mix(hasard(a),hasard(vec3(b.x,a.yz)),f.x),mix(hasard(vec3(a.x,b.y,a.z)),hasard(vec3(b.xy,a.z)),f.x),f.y),
             mix(mix(hasard(vec3(a.xy,b.z)),hasard(vec3(b.x,a.y,b.z)),f.x),mix(hasard(vec3(a.x,b.yz)),hasard(b),f.x),f.y),f.z);
}
float pilier(vec3 q, vec2 pied, vec2 tete, float h, float r){
  float k=clamp((q.y+1.)/(h+1.),0.,1.); vec2 d=q.xz-mix(pied,tete,k); float y=max(q.y-h,0.);
  return 1.-sqrt(dot(d,d)+y*y)/(r*(1.75-.95*k));
}
float crete(vec3 p){ return .5-abs(2.*bruit(p)-1.); }
void main(){
  vec3 p=vec3(vUv*2.-1.,uZ), v=vec3(fbm(p*2.6),fbm(p*2.6+17.),fbm(p*2.6+41.))-.47, q=p+v*.24;
  // Six piliers écartés pour voler entre eux, une arche, et des collines au pied.
  float f=max(max(pilier(q,vec2(-.42,-.3),vec2(-.3,-.22),.62,.125),pilier(q,vec2(-.02,-.46),vec2(.03,-.38),.3,.095)),pilier(q,vec2(.4,-.22),vec2(.31,-.16),.44,.105));
  f=max(f,max(max(pilier(q,vec2(.55,.3),vec2(.46,.24),.02,.085),pilier(q,vec2(-.58,.34),vec2(-.47,.28),.12,.095)),pilier(q,vec2(.02,.62),vec2(-.03,.54),-.18,.08)));
  vec3 a=q+vec3(0.,.12,.21); if(a.y>-.1) f=max(f,1.-length(vec2(length(a.xy)-.34,a.z))/.065);
  f=max(f,(-.66-q.y+.4*(fbm(p*3.+5.)-.5))*3.2);
  float r=length(p), poussiere=(.5+.32*f+(fbm(p*7.+3.)-.47)*.24+crete(p*9.+3.)*.1+crete(p*19.+8.)*.05)*smoothstep(1.,.8,r);
  float gaz=smoothstep(.42,.78,fbm(p*1.9+v*2.4+9.))*smoothstep(1.,.3,r);
  vec3 b=(p+1.)*4.;
  sortie=clamp(vec4(poussiere,gaz,0.,boucle(b,8.)*.5+boucle(b*2.,16.)*.3+boucle(b*4.,32.)*.2),0.,1.);
}`;
export const NEB_LUMIERE_F = /* glsl */`
in vec2 vUv; layout(location=0) out vec4 sortie; uniform float uZ; uniform sampler3D uVolume;
void main(){
  vec3 p=vec3(vUv*2.-1.,uZ), e=vec3(.15,1.25,.35)-p; float s=0.;
  for(int k=0;k<20;k++){ vec3 x=p+e*((float(k)+.7)/20.*.5); if(max(max(abs(x.x),abs(x.y)),abs(x.z))<1.) s+=clamp((textureLod(uVolume,x*.5+.5,0.).r-.5)*7.,0.,1.); }
  vec4 t=textureLod(uVolume,p*.5+.5,0.); sortie=vec4(t.rg,exp(-s*length(e)*.5/20.*14.),t.a);
}`;
export const NEBULEUSE_F = /* glsl */`
in vec3 vQ; layout(location=0) out vec4 sortie; uniform vec3 uCamL; uniform sampler3D uVolume; uniform float uTemps;
${COULEUR}
const vec3 E=vec3(.15,1.25,.35); // l'amas d'étoiles qui éclaire tout
float bruitA(vec3 x){ return textureLod(uVolume,x+.5,0.).a-.5; }
// Poussière : paroi là où elle dépasse .5. Un vide accompagne le vaisseau, qui n'est jamais enfermé dans la matière.
float matiere(vec3 x, float t){ return textureLod(uVolume,x*.5+.5,0.).r+bruitA(x*1.325)*.1+bruitA(x*3.95)*.05-.6*clamp(1.-t/.05,0.,1.); }
void main(){
  sortie=vec4(0.);
  vec3 d=normalize(vQ-uCamL), o=uCamL; float b=dot(o,d); vec3 q=o-b*d; float h=1.-dot(q,q); if(h<=0.) return;
  h=sqrt(h); float ta=max(-b-h,0.), tb=-b+h; if(tb<=ta) return;
  float t=ta+.02*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), T=1.; vec3 L=vec3(0.);
  for(int i=0;i<72;i++){
    vec3 x=o+d*t; float c=matiere(x,t), dt=clamp((.485-c)*.3,.004+.006*t,.06);
    if(c>.5){ // paroi : on la situe finement, puis on l'éclaire
      float u=max(t-.004-.006*t,0.), w=t; for(int k=0;k<4;k++){ float m=.5*(u+w); if(matiere(o+d*m,m)>.5) w=m; else u=m; }
      x=o+d*w; float p=.009+.006*w; const vec2 k=vec2(1.,-1.);
      vec3 N=-normalize(k.xyy*matiere(x+k.xyy*p,9.)+k.yyx*matiere(x+k.yyx*p,9.)+k.yxy*matiere(x+k.yxy*p,9.)+k.xxx*matiere(x+k.xxx*p,9.)+1e-6);
      float jour=textureLod(uVolume,(x+N*.02)*.5+.5,0.).b, n=pow(clamp(dot(N,normalize(E-x))*.9+.1,0.,1.),1.4), bord=pow(1.-clamp(-dot(N,d),0.,1.),3.);
      vec3 a=mix(vec3(.42,.10,.035),vec3(.66,.27,.075),smoothstep(-.8,.7,x.y))*(1.+.8*bruitA(x*1.325));
      vec3 e=a*n*jour*1.75+a*vec3(.5,.5,.9)*(.07+.07*N.y)+a*vec3(1.,.35,.3)*.1*max(-N.y,0.)+vec3(.45,.8,1.)*bord*(.05+.5*jour);
      float loin=exp(-(w-ta)*.55); L+=T*(e*loin+vec3(.03,.10,.18)*(1.-loin)); T=0.; break;
    }
    vec4 v=textureLod(uVolume,x*.5+.5,0.); float g=v.g*(1.+1.1*bruitA(x*.45+vec3(0.,-uTemps*.0008,uTemps*.0005))), haut=smoothstep(-.8,.8,x.y); vec3 s=x-E;
    vec3 e=mix(vec3(.55,.07,.16),vec3(.02,.24,.50),haut)*g*2.3+mix(vec3(1.,.42,.12),vec3(.35,.75,.95),haut)*clamp((c-.4)*10.,0.,1.)*v.b*v.b*2.2
      +vec3(.6,.85,1.)*.012/(.03+dot(s,s))*smoothstep(1.,.5,length(x));
    L+=T*e*dt; T*=exp(-g*.35*dt); t+=dt; if(t>tb) break;
  }
  sortie=vec4(ecran(L),1.-T);
}`;
export const POSER_F = /* glsl */`
layout(location=0) out vec4 sortie; uniform sampler2D uImage; uniform vec2 uTaille; uniform float uForce;
void main(){ sortie=texture(uImage,gl_FragCoord.xy/uTaille)*uForce; }`;
export const NEB_ETOILES_V = /* glsl */`
attribute vec3 teinte; attribute float taille; uniform float uPixels, uTemps; uniform vec3 uCamL; uniform sampler3D uVolume; out vec3 vT;
void main(){
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); vec3 e=position-uCamL; float s=0.;
  for(int i=0;i<10;i++){ vec3 x=uCamL+e*(float(i)+.5)/10.; if(dot(x,x)<1.) s+=clamp((textureLod(uVolume,x*.5+.5,0.).r-.47)*9.,0.,1.); }
  gl_PointSize=clamp(taille*uPixels,1.,9.); vT=teinte*exp(-s*length(e)*2.5)*(.85+.15*sin(uTemps*2.+position.x*90.));
}`;
export const NEB_GRAINS_V = /* glsl */`
attribute vec3 teinte; attribute float taille; uniform float uPixels, uTemps; uniform vec3 uCamL; out vec3 vT;
void main(){
  const float B=.14; vec3 r=mod(position*B+vec3(0.,uTemps*.0008,0.)-uCamL+.5*B,vec3(B))-.5*B; float d=length(r);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(uCamL+r,1.);
  gl_PointSize=clamp(taille*uPixels*.03/max(d,.006),1.,9.); vT=teinte*smoothstep(.07,.04,d)*smoothstep(.002,.01,d);
}`;

// --- Sortie vers l'écran : correction optique des lentilles, vignette de confort ---
export const SORTIE_F = /* glsl */`
in vec2 vUv; layout(location=0) out vec4 sortie; uniform sampler2D uImage;
uniform vec4 uTan;   // gauche, droite, bas, haut du champ rendu (tangentes)
uniform vec4 uPlage; // idem, à la surface de l'écran, avant correction
uniform vec2 uK; uniform float uVignette, uFondu;
// Agrandissement lissé (Catmull-Rom, cinq lectures) : l'image, plus petite que l'écran, n'y montre plus ses carrés.
vec3 agrandir(vec2 uv){
  vec2 t=vec2(textureSize(uImage,0)), p=uv*t, c=floor(p-.5)+.5, f=p-c;
  vec2 w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w=w1+w2;
  vec2 a=(c-1.)/t, b=(c+w2/w)/t, d=(c+2.)/t;
  vec4 s=vec4(texture(uImage,vec2(b.x,a.y)).rgb,1.)*w.x*w0.y+vec4(texture(uImage,vec2(a.x,b.y)).rgb,1.)*w0.x*w.y+vec4(texture(uImage,b).rgb,1.)*w.x*w.y
    +vec4(texture(uImage,vec2(d.x,b.y)).rgb,1.)*w3.x*w.y+vec4(texture(uImage,vec2(b.x,d.y)).rgb,1.)*w.x*w3.y;
  return max(s.rgb/s.a,0.);
}
void main(){
  vec2 p=mix(uPlage.xz,uPlage.yw,vUv); float r=dot(p,p);
  p*=1.+uK.x*r+uK.y*r*r;
  vec2 uv=(p-uTan.xz)/(uTan.yw-uTan.xz);
  vec2 bord=smoothstep(vec2(0.),vec2(.015),uv)*smoothstep(vec2(0.),vec2(.015),1.-uv);
  float m=uK.x>0.?bord.x*bord.y:1.;
  float v=1.-uVignette*smoothstep(.25,.95,length(p)/max(uTan.y,uTan.w));
  sortie=vec4(agrandir(clamp(uv,0.,1.))*m*v*uFondu,1.);
}`;
export const VISEUR_F = /* glsl */`
in vec2 vC; layout(location=0) out vec4 sortie; uniform float uProgres;
void main(){
  float r=length(vC), w=fwidth(r);
  float point=smoothstep(.12+w,.12,r), cercle=smoothstep(w,0.,abs(r-.62)-.1);
  float a=atan(vC.x,vC.y)/6.28318+.5; float plein=step(1.-uProgres,1.-abs(fract(a+.5)))*step(.001,uProgres);
  float o=max(point*.85,cercle*(uProgres>0.?mix(.18,1.,plein):0.));
  sortie=vec4(vec3(.65,.85,1.)*o,o);
}`;

// --- Cockpit : positions en mètres dans le repère du vaisseau, œil à l'origine, avant vers −z ---
export const COCKPIT_V = /* glsl */`
attribute vec4 teinte; uniform mat4 uPiece; out vec3 vM; out vec3 vN; out vec3 vL; out vec4 vT;
void main(){ vL=position; vM=(uPiece*vec4(position,1.)).xyz; vN=mat3(uPiece)*normal; vT=teinte; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
export const COCKPIT_F = /* glsl */`
in vec3 vM; in vec3 vN; in vec3 vL; in vec4 vT; layout(location=0) out vec4 sortie;
uniform vec3 uSoleil, uAstre, uLueur; uniform float uJour, uTemps, uTissu;
${BRUIT}${COULEUR}
// Part de lumière qui entre par la verrière depuis la direction d : les montants projettent leur ombre dans la cabine.
float verriere(vec3 p, vec3 d){
  vec3 k=vec3(1./1.27,1./1.,1./1.25), a=p*k, b=d*k; float B=dot(a,b), A=dot(b,b);
  vec3 q=p+d*(-B+sqrt(max(B*B-A*(dot(a,a)-1.),0.)))/A;
  // Au-dessus du rebord partout ; en dessous, par la bulle de l'avant.
  float bas=smoothstep(-.25,-.45,q.z)*smoothstep(.92,.8,abs(q.x));
  float o=smoothstep(.12,.0,q.z)*max(smoothstep(-.42,-.34,q.y),bas);
  float arche=length(vec2(q.x/.95,max(q.y+.43,0.)/1.02));
  if(q.z<-.3) o*=smoothstep(.04,.09,abs(arche-1.));
  if(arche>1.) o*=smoothstep(.13,.18,abs(q.x))*smoothstep(.04,.08,abs(abs(q.x)-(q.y+.43)*.86));
  return o;
}
void main(){
  vec3 N=normalize(vN); if(dot(N,vM)>0.) N=-N;
  if(vT.a>.02){ // voyants et bandeaux
    float pouls=.88+.12*sin(uTemps*1.7+vM.x*9.+vM.z*7.);
    sortie=vec4(ecran(vT.rgb*vT.a*pouls),1.); return;
  }
  // Tôles : joints, usure, salissures.
  vec3 a=abs(N); vec2 p=a.y>a.x&&a.y>a.z?vM.xz:a.x>a.z?vM.zy:vM.xy;
  vec2 g=p/vec2(.23,.17); g.x+=.5*mod(floor(g.y),2.); vec2 c=floor(g), f=fract(g);
  vec2 l=fwidth(g)+.012; vec2 j=smoothstep(vec2(0.),l,f)*smoothstep(vec2(0.),l,1.-f);
  float net=clamp(1.5-max(fwidth(g.x),fwidth(g.y))*6.,0.,1.);
  float h=hasard(vec3(c,3.)), usure=bruit(vM*19.)*.6+bruit(vM*63.)*.4;
  vec3 t=vT.rgb*(.78+.44*h)*(.62+.75*usure)*mix(1.,.35+.65*j.x*j.y,net);
  t+=vec3(.05)*smoothstep(.72,.86,usure)*net;
  if(uTissu>.5){ // combinaison et gants : une trame, pas de joints de tôle
    float trame=sin(vL.x*2400.)*sin(vL.z*2400.)*clamp(1.4-length(fwidth(vL))*1800.,0.,1.);
    usure=bruit(vL*38.); t=vT.rgb*(.8+.4*usure)*(1.+.14*trame); usure*=.35;
  }
  // Soleil et lueur de l'astre proche, par la verrière ; puis écrans et plafonniers.
  vec3 L=vec3(1.,.95,.88)*2.6*uJour*max(dot(N,uSoleil),0.)*verriere(vM+N*.01,uSoleil);
  L+=uLueur*(.25+.75*max(dot(N,uAstre),0.))*(.25+.75*verriere(vM+N*.01,uAstre));
  vec3 e=vec3(0.,-.3,-.75)-vM; L+=vec3(.16,.42,.75)*.16*(max(dot(N,normalize(e)),0.)+.15)/(dot(e,e)+.12);
  for(int i=0;i<2;i++){ vec3 r=vec3(0.,.72,.75+float(i)*1.)-vM; L+=vec3(.75,.88,1.)*.2*(max(dot(N,normalize(r)),0.)+.08)/(dot(r,r)+.25); }
  L+=vec3(.028,.036,.05)*(.7+.3*N.y);
  vec3 V=normalize(-vM), H=normalize(uSoleil+V);
  vec3 s=vec3(.5)*uJour*pow(max(dot(N,H),0.),38.)*verriere(vM+N*.01,uSoleil)*usure;
  sortie=vec4(ecran(t*L*2.+s*.5),1.);
}`;

// Trajet d'une mission : chaque segment est un rectangle de largeur constante à l'écran, posé sur le relief dessiné par TERRE_V.
export const TRACE_V = /* glsl */`
uniform sampler2D uRelief; uniform vec3 uCode; uniform vec4 uToile; uniform vec2 uEcran; uniform float uLarge;
in vec3 aDe, aVers, aTeinte; out vec3 vTeinte; out float vBord;
vec4 poser(vec3 n){
  float b=textureLod(uRelief,vec2(atan(-n.z,n.x)/6.2831853,atan(n.y,length(n.xz))/3.14159265)+.5,0.).b;
  return projectionMatrix*modelViewMatrix*vec4(n*(1.+(pow(b,uCode.x)*uCode.y+uCode.z)*uToile.z),1.);
}
void main(){
  vec4 a=poser(aDe), b=poser(aVers); const float pres=1e-5; vTeinte=aTeinte; vBord=position.y;
  if(a.w<pres&&b.w<pres){ gl_Position=vec4(2.,2.,2.,1.); return; } // tout entier derrière l'œil
  if(a.w<pres) a=mix(a,b,(pres-a.w)/(b.w-a.w)); else if(b.w<pres) b=mix(b,a,(pres-b.w)/(a.w-b.w));
  vec2 d=(b.xy/b.w-a.xy/a.w)*uEcran; float l=length(d); d=l>1e-4?d/l:vec2(1.,0.);
  vec4 p=position.x<0.?a:b; // les bouts dépassent d'une demi-largeur : les segments se joignent sans trou
  p.xy+=(vec2(-d.y,d.x)*position.y+d*position.x)*uLarge/uEcran*p.w; p.z=0.;
  gl_Position=p;
}`;
export const TRACE_F = /* glsl */`
uniform float uForce; in vec3 vTeinte; in float vBord; out vec4 sortie;
void main(){ float b=abs(vBord); sortie=vec4(mix(vTeinte,vec3(.02,.03,.06),smoothstep(.5,.75,b)),uForce*smoothstep(1.,.8,b)); } // liseré sombre : lisible sur un sol clair
`;
