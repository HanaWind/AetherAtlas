#version 300 es
precision highp float;
uniform sampler2D field, ghost;
uniform vec2 screen, origin, shift, aspect;
uniform float side, opacity, angle, zoom;
uniform bool photo, emptyMap, outputOnly;
out vec4 color;

float h(sampler2D tex,vec2 p){return texture(tex,p).r*255.;}
float grain(vec2 p){return fract(52.982*fract(dot(floor(p),vec2(.06711056,.00583715))));}
vec3 paint(sampler2D tex,vec2 p){
 float z=h(tex,p);
 vec2 stepX=vec2(1./512.,0.);
 vec2 grad=vec2(h(tex,p+stepX)-h(tex,p-stepX),h(tex,p+stepX.yx)-h(tex,p-stepX.yx));
 float light=dot(normalize(vec3(grad,13.)),normalize(vec3(.56,.56,1.)));
 vec3 deep=vec3(.116,.285,.412);
 vec3 sea=mix(deep,vec3(.215,.568,.659),smoothstep(28.,84.,z));
 sea=mix(sea,vec3(.628,.847,.78),smoothstep(72.,99.,z));
 sea+=.08*smoothstep(.92,1.,cos(z*1.1))*smoothstep(47.,70.,z);
 float variation=sin(p.x*39.)*sin(p.y*51.)*.05;
 vec3 ground=mix(vec3(.91,.844,.616),vec3(.62,.76,.485),smoothstep(98.,119.,z));
 ground=mix(ground,vec3(.235,.526,.398),smoothstep(118.,154.,z+variation*90.));
 ground=mix(ground,vec3(.616,.598,.5),smoothstep(156.,184.,z));
 ground=mix(ground,vec3(.938,.955,.91),smoothstep(187.,229.,z));
 ground*=.72+.4*light+variation;
 float line=abs(fract((z-98.)/13.+.5)-.5);
 ground*=1.-.12*(1.-smoothstep(.018,.09+min(.18,fwidth(z)/22.),line));
 vec3 c=mix(sea,ground,smoothstep(97.,99.,z));
 c=mix(c,vec3(.99,.945,.766),.83*(1.-smoothstep(0.,3.8,abs(z-98.))));
 return c+.03*(grain(p*1500.)-.5);
}
void main(){
 vec2 px=vec2(gl_FragCoord.x,screen.y-gl_FragCoord.y);
 vec2 uv=(px-origin)/side;
 if(any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1)))){
 vec2 g=abs(fract((px-origin)/40.)-.5);
 color=vec4(vec3(.056,.102,.15)+.055*(1.-smoothstep(.0,.04,length(g))),1.);
 return;
 }
 vec3 c=paint(field,uv);
 if(opacity>0.&&!outputOnly){
 vec2 q=(mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*(uv-.5-shift))/aspect/zoom+.5;
 vec4 ref=photo?texture(ghost,q):vec4(paint(ghost,q),1.);
 float inside=step(max(abs(q.x-.5),abs(q.y-.5)),.5);
 vec3 paper=mix(vec3(.11,.22,.30),ref.rgb,opacity*inside*ref.a);
 c=mix(paper,c,emptyMap?0.:.45);
 }
 color=vec4(c,1.);
}
