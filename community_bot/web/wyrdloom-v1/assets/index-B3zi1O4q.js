import{g as vi,U as _n,B as wi,T as _i,b as ki,u as lt,W as $i,c as Si,d as Ai,f as Ii,G as Ei,h as Ci,i as Ti,j as Mi,P as Pi,k as Ni,l as Di,C as O,m as H,n as en,o as xo,p as Oi,q as go}from"./pixi-CH8ixX01.js";(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))o(i);new MutationObserver(i=>{for(const a of i)if(a.type==="childList")for(const r of a.addedNodes)r.tagName==="LINK"&&r.rel==="modulepreload"&&o(r)}).observe(document,{childList:!0,subtree:!0});function n(i){const a={};return i.integrity&&(a.integrity=i.integrity),i.referrerPolicy&&(a.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?a.credentials="include":i.crossOrigin==="anonymous"?a.credentials="omit":a.credentials="same-origin",a}function o(i){if(i.ep)return;i.ep=!0;const a=n(i);fetch(i.href,a)}})();const Hi={aVertex:(e,t,n,o,i)=>{let a=0,r=0,l=0,s=0;for(let c=0;c<e.length;++c){const d=e[c],u=d.texture,p=d.scaleX,m=d.scaleY,x=d.anchorX,f=d.anchorY,k=u.trim,$=u.orig;k?(r=k.x-x*$.width,a=r+k.width,s=k.y-f*$.height,l=s+k.height):(a=$.width*(1-x),r=$.width*-x,l=$.height*(1-f),s=$.height*-f),t[o]=r*p,t[o+1]=s*m,t[o+i]=a*p,t[o+i+1]=s*m,t[o+i*2]=a*p,t[o+i*2+1]=l*m,t[o+i*3]=r*p,t[o+i*3+1]=l*m,o+=i*4}},aPosition:(e,t,n,o,i)=>{for(let a=0;a<e.length;++a){const r=e[a],l=r.x,s=r.y;t[o]=l,t[o+1]=s,t[o+i]=l,t[o+i+1]=s,t[o+i*2]=l,t[o+i*2+1]=s,t[o+i*3]=l,t[o+i*3+1]=s,o+=i*4}},aRotation:(e,t,n,o,i)=>{for(let a=0;a<e.length;++a){const r=e[a].rotation;t[o]=r,t[o+i]=r,t[o+i*2]=r,t[o+i*3]=r,o+=i*4}},aUV:(e,t,n,o,i)=>{for(let a=0;a<e.length;++a){const r=e[a].texture.uvs;t[o]=r.x0,t[o+1]=r.y0,t[o+i]=r.x1,t[o+i+1]=r.y1,t[o+i*2]=r.x2,t[o+i*2+1]=r.y2,t[o+i*3]=r.x3,t[o+i*3+1]=r.y3,o+=i*4}},aColor:(e,t,n,o,i)=>{for(let a=0;a<e.length;++a){const r=e[a].color;n[o]=r,n[o+i]=r,n[o+i*2]=r,n[o+i*3]=r,o+=i*4}}};function qi(e){const t=Object.values(e),n=t.filter(i=>i.dynamic),o=t.filter(i=>!i.dynamic);return{dynamicUpdate:kn(n),staticUpdate:kn(o)}}function kn(e){let t=0;const n=[];for(let o=0;o<e.length;o++){const i=e[o],a=vi(i.format).stride/4;t+=a,n.push({stride:a,updateFunction:i.updateFunction||Hi[i.attributeName]})}return(o,i,a)=>{let r=0;for(let l=0;l<n.length;l++){const s=n[l];s.updateFunction(o,i,a,r,t),r+=s.stride}}}function Ri(){return Li}function Li(e,t,n){const o=e.shader._getProgramData(t.glProgram);for(const i in t.groups){const a=t.groups[i],r=a.resources,l=a.layout;if(l)for(const s in l)$n(e,t,o,n,r[l[s]],s);else{const s=t._uniformBindMap[i];for(const c in r)$n(e,t,o,n,r[c],s?.[c])}}}function $n(e,t,n,o,i,a){if(!i)return;const r=e.shader;if(i instanceof _n&&!i.ubo)r.updateUniformGroup(i);else if(i instanceof _n||i instanceof wi)t.glProgram._uniformBlockData[a]&&r.bindUniformBlock(i,a);else if(i instanceof _i||i instanceof ki){e.texture.bind(i,o.textureCount);const l=n.uniformData[a];l&&(l.value!==o.textureCount&&e.gl.uniform1i(l.location,o.textureCount),o.textureCount++)}}const Bi=[(e,t,n,o,i)=>{const a=o[e].toArray(!0);t[n]=a[0],t[n+1]=a[1],t[n+2]=a[2],t[n+4]=a[3],t[n+5]=a[4],t[n+6]=a[5],t[n+8]=a[6],t[n+9]=a[7],t[n+10]=a[8]},(e,t,n,o,i)=>{i=o[e],t[n]=i.x,t[n+1]=i.y,t[n+2]=i.width,t[n+3]=i.height},(e,t,n,o,i)=>{i=o[e],t[n]=i.x,t[n+1]=i.y},(e,t,n,o,i)=>{i=o[e],t[n]=i.red,t[n+1]=i.green,t[n+2]=i.blue,t[n+3]=i.alpha},(e,t,n,o,i)=>{i=o[e],t[n]=i.red,t[n+1]=i.green,t[n+2]=i.blue}],zi={f32:(e,t,n,o,i)=>{t[n]=i},i32:(e,t,n,o,i)=>{t[n]=i},"vec2<f32>":(e,t,n,o,i)=>{t[n]=i[0],t[n+1]=i[1]},"vec3<f32>":(e,t,n,o,i)=>{t[n]=i[0],t[n+1]=i[1],t[n+2]=i[2]},"vec4<f32>":(e,t,n,o,i)=>{t[n]=i[0],t[n+1]=i[1],t[n+2]=i[2],t[n+3]=i[3]},"mat2x2<f32>":(e,t,n,o,i)=>{t[n]=i[0],t[n+1]=i[1],t[n+2]=i[2],t[n+3]=i[3]},"mat3x3<f32>":(e,t,n,o,i)=>{t[n]=i[0],t[n+1]=i[1],t[n+2]=i[2],t[n+4]=i[3],t[n+5]=i[4],t[n+6]=i[5],t[n+8]=i[6],t[n+9]=i[7],t[n+10]=i[8]},"mat4x4<f32>":(e,t,n,o,i)=>{for(let a=0;a<16;a++)t[n+a]=i[a]},"mat3x2<f32>":(e,t,n,o,i)=>{for(let a=0;a<6;a++)t[n+(a/3|0)*4+a%3]=i[a]},"mat4x2<f32>":(e,t,n,o,i)=>{for(let a=0;a<8;a++)t[n+(a/4|0)*4+a%4]=i[a]},"mat2x3<f32>":(e,t,n,o,i)=>{for(let a=0;a<6;a++)t[n+(a/2|0)*4+a%2]=i[a]},"mat4x3<f32>":(e,t,n,o,i)=>{for(let a=0;a<12;a++)t[n+(a/4|0)*4+a%4]=i[a]},"mat2x4<f32>":(e,t,n,o,i)=>{for(let a=0;a<8;a++)t[n+(a/2|0)*4+a%2]=i[a]},"mat3x4<f32>":(e,t,n,o,i)=>{for(let a=0;a<12;a++)t[n+(a/3|0)*4+a%3]=i[a]}},Fi={f32:(e,t,n,o,i)=>{t[n]=i},i32:(e,t,n,o,i)=>{t[n]=i},"vec2<f32>":(e,t,n,o,i)=>{t[n]=i[0],t[n+1]=i[1]},"vec3<f32>":(e,t,n,o,i)=>{t[n]=i[0],t[n+1]=i[1],t[n+2]=i[2]},"vec4<f32>":(e,t,n,o,i)=>{t[n]=i[0],t[n+1]=i[1],t[n+2]=i[2],t[n+3]=i[3]},"mat2x2<f32>":(e,t,n,o,i)=>{t[n]=i[0],t[n+1]=i[1],t[n+4]=i[2],t[n+5]=i[3]},"mat3x3<f32>":(e,t,n,o,i)=>{t[n]=i[0],t[n+1]=i[1],t[n+2]=i[2],t[n+4]=i[3],t[n+5]=i[4],t[n+6]=i[5],t[n+8]=i[6],t[n+9]=i[7],t[n+10]=i[8]},"mat4x4<f32>":(e,t,n,o,i)=>{for(let a=0;a<16;a++)t[n+a]=i[a]},"mat3x2<f32>":(e,t,n,o,i)=>{for(let a=0;a<6;a++)t[n+(a/3|0)*4+a%3]=i[a]},"mat4x2<f32>":(e,t,n,o,i)=>{for(let a=0;a<8;a++)t[n+(a/4|0)*4+a%4]=i[a]},"mat2x3<f32>":(e,t,n,o,i)=>{for(let a=0;a<6;a++)t[n+(a/2|0)*4+a%2]=i[a]},"mat4x3<f32>":(e,t,n,o,i)=>{for(let a=0;a<12;a++)t[n+(a/4|0)*4+a%4]=i[a]},"mat2x4<f32>":(e,t,n,o,i)=>{for(let a=0;a<8;a++)t[n+(a/2|0)*4+a%2]=i[a]},"mat3x4<f32>":(e,t,n,o,i)=>{for(let a=0;a<12;a++)t[n+(a/3|0)*4+a%3]=i[a]}};function Ui(e){return bo(e,Fi,t=>{const n=Math.max($i[t.data.type]/16,1),o=t.data.value.length/t.data.size,i=(4-o%4)%4;return(a,r,l,s,c)=>{let d=0;for(let u=0;u<t.data.size*n;u++){for(let p=0;p<o;p++)r[l++]=c[d++];l+=i}}})}function ji(e){return bo(e,zi,t=>{const{size:n,align:o}=Si[t.data.type],i=(Math.max(n,o)-n)/4;return(a,r,l,s,c)=>{let d=0;for(let u=0;u<t.data.size;u++){for(let p=0;p<n/4;p++)r[l++]=c[d++];l+=i}}})}function bo(e,t,n){const o={};for(const i in e){const a=e[i],r=a.data;let l=!1;o[r.name]={offset:a.offset/4,func:null};for(let s=0;s<lt.length;s++){const c=lt[s];if(r.type===c.type&&c.test(r)){o[r.name].func=Bi[s],l=!0;break}}l||(r.size===1?o[r.name].func=t[r.type]:o[r.name].func=n(a))}return(i,a,r,l)=>{for(const s in o)o[s].func(s,a,l+o[s].offset,i,i[s])}}const Vi={f32(e,t,n,o,i,a,r){n!==o&&(t.value=o,r.uniform1f(i[e].location,o))},"vec2<f32>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1])&&(n[0]=o[0],n[1]=o[1],r.uniform2f(i[e].location,o[0],o[1]))},"vec3<f32>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1]||n[2]!==o[2])&&(n[0]=o[0],n[1]=o[1],n[2]=o[2],r.uniform3f(i[e].location,o[0],o[1],o[2]))},"vec4<f32>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1]||n[2]!==o[2]||n[3]!==o[3])&&(n[0]=o[0],n[1]=o[1],n[2]=o[2],n[3]=o[3],r.uniform4f(i[e].location,o[0],o[1],o[2],o[3]))},i32(e,t,n,o,i,a,r){n!==o&&(t.value=o,r.uniform1i(i[e].location,o))},"vec2<i32>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1])&&(n[0]=o[0],n[1]=o[1],r.uniform2i(i[e].location,o[0],o[1]))},"vec3<i32>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1]||n[2]!==o[2])&&(n[0]=o[0],n[1]=o[1],n[2]=o[2],r.uniform3i(i[e].location,o[0],o[1],o[2]))},"vec4<i32>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1]||n[2]!==o[2]||n[3]!==o[3])&&(n[0]=o[0],n[1]=o[1],n[2]=o[2],n[3]=o[3],r.uniform4i(i[e].location,o[0],o[1],o[2],o[3]))},u32(e,t,n,o,i,a,r){n!==o&&(t.value=o,r.uniform1ui(i[e].location,o))},"vec2<u32>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1])&&(n[0]=o[0],n[1]=o[1],r.uniform2ui(i[e].location,o[0],o[1]))},"vec3<u32>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1]||n[2]!==o[2])&&(n[0]=o[0],n[1]=o[1],n[2]=o[2],r.uniform3ui(i[e].location,o[0],o[1],o[2]))},"vec4<u32>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1]||n[2]!==o[2]||n[3]!==o[3])&&(n[0]=o[0],n[1]=o[1],n[2]=o[2],n[3]=o[3],r.uniform4ui(i[e].location,o[0],o[1],o[2],o[3]))},bool(e,t,n,o,i,a,r){n!==o&&(t.value=o,r.uniform1i(i[e].location,o))},"vec2<bool>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1])&&(n[0]=o[0],n[1]=o[1],r.uniform2i(i[e].location,o[0],o[1]))},"vec3<bool>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1]||n[2]!==o[2])&&(n[0]=o[0],n[1]=o[1],n[2]=o[2],r.uniform3i(i[e].location,o[0],o[1],o[2]))},"vec4<bool>"(e,t,n,o,i,a,r){(n[0]!==o[0]||n[1]!==o[1]||n[2]!==o[2]||n[3]!==o[3])&&(n[0]=o[0],n[1]=o[1],n[2]=o[2],n[3]=o[3],r.uniform4i(i[e].location,o[0],o[1],o[2],o[3]))},"mat2x2<f32>"(e,t,n,o,i,a,r){r.uniformMatrix2fv(i[e].location,!1,o)},"mat3x3<f32>"(e,t,n,o,i,a,r){r.uniformMatrix3fv(i[e].location,!1,o)},"mat4x4<f32>"(e,t,n,o,i,a,r){r.uniformMatrix4fv(i[e].location,!1,o)}},Gi={f32(e,t,n,o,i,a,r){r.uniform1fv(i[e].location,o)},"vec2<f32>"(e,t,n,o,i,a,r){r.uniform2fv(i[e].location,o)},"vec3<f32>"(e,t,n,o,i,a,r){r.uniform3fv(i[e].location,o)},"vec4<f32>"(e,t,n,o,i,a,r){r.uniform4fv(i[e].location,o)},"mat2x2<f32>"(e,t,n,o,i,a,r){r.uniformMatrix2fv(i[e].location,!1,o)},"mat3x3<f32>"(e,t,n,o,i,a,r){r.uniformMatrix3fv(i[e].location,!1,o)},"mat4x4<f32>"(e,t,n,o,i,a,r){r.uniformMatrix4fv(i[e].location,!1,o)},i32(e,t,n,o,i,a,r){r.uniform1iv(i[e].location,o)},"vec2<i32>"(e,t,n,o,i,a,r){r.uniform2iv(i[e].location,o)},"vec3<i32>"(e,t,n,o,i,a,r){r.uniform3iv(i[e].location,o)},"vec4<i32>"(e,t,n,o,i,a,r){r.uniform4iv(i[e].location,o)},u32(e,t,n,o,i,a,r){r.uniform1iv(i[e].location,o)},"vec2<u32>"(e,t,n,o,i,a,r){r.uniform2iv(i[e].location,o)},"vec3<u32>"(e,t,n,o,i,a,r){r.uniform3iv(i[e].location,o)},"vec4<u32>"(e,t,n,o,i,a,r){r.uniform4iv(i[e].location,o)},bool(e,t,n,o,i,a,r){r.uniform1iv(i[e].location,o)},"vec2<bool>"(e,t,n,o,i,a,r){r.uniform2iv(i[e].location,o)},"vec3<bool>"(e,t,n,o,i,a,r){r.uniform3iv(i[e].location,o)},"vec4<bool>"(e,t,n,o,i,a,r){r.uniform4iv(i[e].location,o)}},Zi=[(e,t,n,o,i,a,r)=>{r.uniformMatrix3fv(i[e].location,!1,a[e].toArray(!0))},(e,t,n,o,i,a,r)=>{n=i[e].value,o=a[e],(n[0]!==o.x||n[1]!==o.y||n[2]!==o.width||n[3]!==o.height)&&(n[0]=o.x,n[1]=o.y,n[2]=o.width,n[3]=o.height,r.uniform4f(i[e].location,o.x,o.y,o.width,o.height))},(e,t,n,o,i,a,r)=>{n=i[e].value,o=a[e],(n[0]!==o.x||n[1]!==o.y)&&(n[0]=o.x,n[1]=o.y,r.uniform2f(i[e].location,o.x,o.y))},(e,t,n,o,i,a,r)=>{n=i[e].value,o=a[e],(n[0]!==o.red||n[1]!==o.green||n[2]!==o.blue||n[3]!==o.alpha)&&(n[0]=o.red,n[1]=o.green,n[2]=o.blue,n[3]=o.alpha,r.uniform4f(i[e].location,o.red,o.green,o.blue,o.alpha))},(e,t,n,o,i,a,r)=>{n=i[e].value,o=a[e],(n[0]!==o.red||n[1]!==o.green||n[2]!==o.blue)&&(n[0]=o.red,n[1]=o.green,n[2]=o.blue,r.uniform3f(i[e].location,o.red,o.green,o.blue))}];function Xi(e,t){const n={};for(const o in e.uniformStructures){if(!t[o])continue;const i=e.uniformStructures[o];let a=!1;for(let r=0;r<lt.length;r++){const l=lt[r];if(i.type===l.type&&l.test(i)){n[o]=Zi[r],a=!0;break}}if(!a){const r=i.size===1?Vi:Gi;n[o]=r[i.type]}}return(o,i,a)=>{const r=a.gl;for(const l in n){const s=i[l],c=o[l],d=o[l].value;n[l](l,c,d,s,o,i,r)}}}function Ki(){Object.assign(Ai.prototype,{_unsafeEvalCheck(){}}),Object.assign(Ii.prototype,{_systemCheck(){}}),Object.assign(Ei.prototype,{_generateUniformsSync:Xi}),Object.assign(Ci.prototype,{_generateUboSync:Ui}),Object.assign(Ti.prototype,{_generateUboSync:ji}),Object.assign(Mi.prototype,{_generateShaderSync:Ri}),Object.assign(Pi.prototype,{generateParticleUpdate:qi})}Ki();const M=64,h=32;function V(e,t){return{sx:(e-t)*(M/2),sy:(e+t)*(h/2)}}function vo(e,t){return{tx:t/h+e/M,ty:t/h-e/M}}function wo(e,t){return{tx:Math.round(e),ty:Math.round(t)}}function Yi(e,t){return Math.abs(e.tx-t.tx)+Math.abs(e.ty-t.ty)}function ge(e,t){return(e+t)*1e3}const Qi={id:"furyborn",name:"Furyborn",stat:"strength",resource:"rage",resourceMax:100,resourceRegen:-3,resourceOnHit:12,resourceColor:"#c44a2a",skills:["fb-cleave","fb-whirlwind","fb-charge","fb-roar","fb-frenzy","fb-execute"],baseHp:120,baseAtk:28,baseAtkCooldownMs:450,baseMoveCooldownMs:150},Ji={id:"frostmark",name:"Frostmark",stat:"agility",resource:"mana",resourceMax:100,resourceRegen:5,resourceOnHit:0,resourceColor:"#3a6ec9",skills:["fm-volley","fm-icenova","fm-blink","fm-aspect","fm-shatter","fm-piercing"],baseHp:95,baseAtk:18,baseAtkCooldownMs:320,baseMoveCooldownMs:130},Wi={id:"sealwarden",name:"Sealwarden",stat:"faith",resource:"vigil",resourceMax:100,resourceRegen:2,resourceOnHit:6,resourceColor:"#c8b878",skills:["sw-smite","sw-consecrate","sw-aegis","sw-sanctify","sw-wrath","sw-final-verse"],baseHp:145,baseAtk:24,baseAtkCooldownMs:520,baseMoveCooldownMs:170},_o=[Qi,Ji,Wi];function Q(e){return _o.find(t=>t.id===e)}const Bt="furyborn",ce={maxHp:50,atk:10,atkRange:1,atkCooldownMs:1e3,aggroRange:5,moveCooldownMs:250},ko={maxHp:200,atk:12,atkRange:1,atkCooldownMs:900,aggroRange:8,moveCooldownMs:220},Sn=[.67,.33],ea=[{atkMul:1,cooldownMul:1},{atkMul:1.4,cooldownMul:.8},{atkMul:1.8,cooldownMul:.65}],$o={maxHp:240,atk:16,atkRange:1,atkCooldownMs:1100,aggroRange:8,moveCooldownMs:240},ta=[{atkMul:1,cooldownMul:1},{atkMul:1.2,cooldownMul:.85},{atkMul:1.7,cooldownMul:.55}],So={maxHp:320,atk:22,atkRange:1,atkCooldownMs:1e3,aggroRange:9,moveCooldownMs:230},na=[{atkMul:1,cooldownMul:1},{atkMul:1.5,cooldownMul:.8},{atkMul:2,cooldownMul:.65}],Qe={maxHp:400,atk:28,atkRange:1,atkCooldownMs:950,aggroRange:10,moveCooldownMs:220},oa=[{atkMul:1,cooldownMul:1},{atkMul:1.55,cooldownMul:.75},{atkMul:2.1,cooldownMul:.6}];function ia(e,t){if(t<=0)return 1;const n=e/t;return n>Sn[0]?1:n>Sn[1]?2:3}function X(e,t,n,o){return{id:e,kind:t,stats:n,derivedStats:{atk:n.atk,maxHp:n.maxHp,armor:0},equipment:{},tile:o,hp:n.maxHp,alive:!0,lastAttackAt:Number.NEGATIVE_INFINITY,lastMoveAt:Number.NEGATIVE_INFINITY,goal:null,attackTarget:null}}function aa(e,t,n=0){const o=Q(e);if(!o)throw new Error(`unknown class: ${e}`);const i={maxHp:o.baseHp,atk:o.baseAtk,atkRange:1,atkCooldownMs:o.baseAtkCooldownMs,aggroRange:0,moveCooldownMs:o.baseMoveCooldownMs},a=X("player","player",i,t);return a.classId=e,a.resource=n,a}function vt(e,t){return Yi(e.tile,t.tile)}function Ao(e,t,n){return!(!e.alive||!t.alive||e.id===t.id||vt(e,t)>e.stats.atkRange||n-e.lastAttackAt<e.stats.atkCooldownMs)}function Io(e,t,n){const o=e.derivedStats.atk;e.lastAttackAt=n,t.hp=Math.max(0,t.hp-o);const i=t.hp===0&&t.alive;return i&&(t.alive=!1,t.attackTarget=null,t.goal=null),{attackerId:e.id,targetId:t.id,amount:o,killed:i}}function An(e,t){e.tile={...t},e.hp=e.stats.maxHp,e.alive=!0,e.lastAttackAt=Number.NEGATIVE_INFINITY,e.lastMoveAt=Number.NEGATIVE_INFINITY,e.goal=null,e.attackTarget=null}function tn(e,t,n){if(!e.isWalkable(t.tx,t.ty)||!e.isWalkable(n.tx,n.ty))return null;if(t.tx===n.tx&&t.ty===n.ty)return[{tx:t.tx,ty:t.ty}];const o=new Array(e.w*e.h),i=(c,d)=>d*e.w+c,a={tx:t.tx,ty:t.ty,g:0,f:Tt(t,n),parent:null,closed:!1};o[i(t.tx,t.ty)]=a;const r=[a],l=[1,-1,0,0],s=[0,0,1,-1];for(;r.length>0;){let c=0;for(let u=1;u<r.length;u++)r[u].f<r[c].f&&(c=u);const d=r[c];if(r.splice(c,1),d.closed=!0,d.tx===n.tx&&d.ty===n.ty)return ra(d);for(let u=0;u<4;u++){const p=d.tx+l[u],m=d.ty+s[u];if(p<0||m<0||p>=e.w||m>=e.h||!e.isWalkable(p,m))continue;const x=i(p,m),f=d.g+1,k=o[x];if(k){if(k.closed||f>=k.g)continue;k.g=f,k.f=f+Tt(k,n),k.parent=d}else{const $={tx:p,ty:m,g:f,f:f+Tt({tx:p,ty:m},n),parent:d,closed:!1};o[x]=$,r.push($)}}}return null}function Tt(e,t){return Math.abs(e.tx-t.tx)+Math.abs(e.ty-t.ty)}function ra(e){const t=[];let n=e;for(;n;)t.push({tx:n.tx,ty:n.ty}),n=n.parent;return t.reverse(),t}function sa(e,t){const n=Math.sign(t.tx-e.tx),o=Math.sign(t.ty-e.ty);return n===0&&o===0?{...e}:Math.abs(t.tx-e.tx)>=Math.abs(t.ty-e.ty)?{tx:e.tx+n,ty:e.ty}:{tx:e.tx,ty:e.ty+o}}function la(e,t,n,o){if(!e.alive||!t.alive)return{moved:!1,damage:null};if(vt(e,t)>e.stats.aggroRange)return{moved:!1,damage:null};if(Ao(e,t,n))return{moved:!1,damage:Io(e,t,n)};if(n-e.lastMoveAt<e.stats.moveCooldownMs)return{moved:!1,damage:null};let a;if(o){const r=tn(o,e.tile,t.tile);if(!r||r.length<2)return{moved:!1,damage:null};a=r[1]}else a=sa(e.tile,t.tile);return a.tx===e.tile.tx&&a.ty===e.tile.ty?{moved:!1,damage:null}:(e.tile=a,e.lastMoveAt=n,{moved:!0,damage:null})}var Je={exports:{}},ca=Je.exports,In;function da(){return In||(In=1,(function(e){(function(t,n,o){function i(s){var c=this,d=l();c.next=function(){var u=2091639*c.s0+c.c*23283064365386963e-26;return c.s0=c.s1,c.s1=c.s2,c.s2=u-(c.c=u|0)},c.c=1,c.s0=d(" "),c.s1=d(" "),c.s2=d(" "),c.s0-=d(s),c.s0<0&&(c.s0+=1),c.s1-=d(s),c.s1<0&&(c.s1+=1),c.s2-=d(s),c.s2<0&&(c.s2+=1),d=null}function a(s,c){return c.c=s.c,c.s0=s.s0,c.s1=s.s1,c.s2=s.s2,c}function r(s,c){var d=new i(s),u=c&&c.state,p=d.next;return p.int32=function(){return d.next()*4294967296|0},p.double=function(){return p()+(p()*2097152|0)*11102230246251565e-32},p.quick=p,u&&(typeof u=="object"&&a(u,d),p.state=function(){return a(d,{})}),p}function l(){var s=4022871197,c=function(d){d=String(d);for(var u=0;u<d.length;u++){s+=d.charCodeAt(u);var p=.02519603282416938*s;s=p>>>0,p-=s,p*=s,s=p>>>0,p-=s,s+=p*4294967296}return(s>>>0)*23283064365386963e-26};return c}n&&n.exports?n.exports=r:this.alea=r})(ca,e)})(Je)),Je.exports}var We={exports:{}},ua=We.exports,En;function pa(){return En||(En=1,(function(e){(function(t,n,o){function i(l){var s=this,c="";s.x=0,s.y=0,s.z=0,s.w=0,s.next=function(){var u=s.x^s.x<<11;return s.x=s.y,s.y=s.z,s.z=s.w,s.w^=s.w>>>19^u^u>>>8},l===(l|0)?s.x=l:c+=l;for(var d=0;d<c.length+64;d++)s.x^=c.charCodeAt(d)|0,s.next()}function a(l,s){return s.x=l.x,s.y=l.y,s.z=l.z,s.w=l.w,s}function r(l,s){var c=new i(l),d=s&&s.state,u=function(){return(c.next()>>>0)/4294967296};return u.double=function(){do var p=c.next()>>>11,m=(c.next()>>>0)/4294967296,x=(p+m)/(1<<21);while(x===0);return x},u.int32=c.next,u.quick=u,d&&(typeof d=="object"&&a(d,c),u.state=function(){return a(c,{})}),u}n&&n.exports?n.exports=r:this.xor128=r})(ua,e)})(We)),We.exports}var et={exports:{}},fa=et.exports,Cn;function ha(){return Cn||(Cn=1,(function(e){(function(t,n,o){function i(l){var s=this,c="";s.next=function(){var u=s.x^s.x>>>2;return s.x=s.y,s.y=s.z,s.z=s.w,s.w=s.v,(s.d=s.d+362437|0)+(s.v=s.v^s.v<<4^(u^u<<1))|0},s.x=0,s.y=0,s.z=0,s.w=0,s.v=0,l===(l|0)?s.x=l:c+=l;for(var d=0;d<c.length+64;d++)s.x^=c.charCodeAt(d)|0,d==c.length&&(s.d=s.x<<10^s.x>>>4),s.next()}function a(l,s){return s.x=l.x,s.y=l.y,s.z=l.z,s.w=l.w,s.v=l.v,s.d=l.d,s}function r(l,s){var c=new i(l),d=s&&s.state,u=function(){return(c.next()>>>0)/4294967296};return u.double=function(){do var p=c.next()>>>11,m=(c.next()>>>0)/4294967296,x=(p+m)/(1<<21);while(x===0);return x},u.int32=c.next,u.quick=u,d&&(typeof d=="object"&&a(d,c),u.state=function(){return a(c,{})}),u}n&&n.exports?n.exports=r:this.xorwow=r})(fa,e)})(et)),et.exports}var tt={exports:{}},ma=tt.exports,Tn;function ya(){return Tn||(Tn=1,(function(e){(function(t,n,o){function i(l){var s=this;s.next=function(){var d=s.x,u=s.i,p,m;return p=d[u],p^=p>>>7,m=p^p<<24,p=d[u+1&7],m^=p^p>>>10,p=d[u+3&7],m^=p^p>>>3,p=d[u+4&7],m^=p^p<<7,p=d[u+7&7],p=p^p<<13,m^=p^p<<9,d[u]=m,s.i=u+1&7,m};function c(d,u){var p,m=[];if(u===(u|0))m[0]=u;else for(u=""+u,p=0;p<u.length;++p)m[p&7]=m[p&7]<<15^u.charCodeAt(p)+m[p+1&7]<<13;for(;m.length<8;)m.push(0);for(p=0;p<8&&m[p]===0;++p);for(p==8?m[7]=-1:m[p],d.x=m,d.i=0,p=256;p>0;--p)d.next()}c(s,l)}function a(l,s){return s.x=l.x.slice(),s.i=l.i,s}function r(l,s){l==null&&(l=+new Date);var c=new i(l),d=s&&s.state,u=function(){return(c.next()>>>0)/4294967296};return u.double=function(){do var p=c.next()>>>11,m=(c.next()>>>0)/4294967296,x=(p+m)/(1<<21);while(x===0);return x},u.int32=c.next,u.quick=u,d&&(d.x&&a(d,c),u.state=function(){return a(c,{})}),u}n&&n.exports?n.exports=r:this.xorshift7=r})(ma,e)})(tt)),tt.exports}var nt={exports:{}},xa=nt.exports,Mn;function ga(){return Mn||(Mn=1,(function(e){(function(t,n,o){function i(l){var s=this;s.next=function(){var d=s.w,u=s.X,p=s.i,m,x;return s.w=d=d+1640531527|0,x=u[p+34&127],m=u[p=p+1&127],x^=x<<13,m^=m<<17,x^=x>>>15,m^=m>>>12,x=u[p]=x^m,s.i=p,x+(d^d>>>16)|0};function c(d,u){var p,m,x,f,k,$=[],y=128;for(u===(u|0)?(m=u,u=null):(u=u+"\0",m=0,y=Math.max(y,u.length)),x=0,f=-32;f<y;++f)u&&(m^=u.charCodeAt((f+32)%u.length)),f===0&&(k=m),m^=m<<10,m^=m>>>15,m^=m<<4,m^=m>>>13,f>=0&&(k=k+1640531527|0,p=$[f&127]^=m+k,x=p==0?x+1:0);for(x>=128&&($[(u&&u.length||0)&127]=-1),x=127,f=512;f>0;--f)m=$[x+34&127],p=$[x=x+1&127],m^=m<<13,p^=p<<17,m^=m>>>15,p^=p>>>12,$[x]=m^p;d.w=k,d.X=$,d.i=x}c(s,l)}function a(l,s){return s.i=l.i,s.w=l.w,s.X=l.X.slice(),s}function r(l,s){l==null&&(l=+new Date);var c=new i(l),d=s&&s.state,u=function(){return(c.next()>>>0)/4294967296};return u.double=function(){do var p=c.next()>>>11,m=(c.next()>>>0)/4294967296,x=(p+m)/(1<<21);while(x===0);return x},u.int32=c.next,u.quick=u,d&&(d.X&&a(d,c),u.state=function(){return a(c,{})}),u}n&&n.exports?n.exports=r:this.xor4096=r})(xa,e)})(nt)),nt.exports}var ot={exports:{}},ba=ot.exports,Pn;function va(){return Pn||(Pn=1,(function(e){(function(t,n,o){function i(l){var s=this,c="";s.next=function(){var u=s.b,p=s.c,m=s.d,x=s.a;return u=u<<25^u>>>7^p,p=p-m|0,m=m<<24^m>>>8^x,x=x-u|0,s.b=u=u<<20^u>>>12^p,s.c=p=p-m|0,s.d=m<<16^p>>>16^x,s.a=x-u|0},s.a=0,s.b=0,s.c=-1640531527,s.d=1367130551,l===Math.floor(l)?(s.a=l/4294967296|0,s.b=l|0):c+=l;for(var d=0;d<c.length+20;d++)s.b^=c.charCodeAt(d)|0,s.next()}function a(l,s){return s.a=l.a,s.b=l.b,s.c=l.c,s.d=l.d,s}function r(l,s){var c=new i(l),d=s&&s.state,u=function(){return(c.next()>>>0)/4294967296};return u.double=function(){do var p=c.next()>>>11,m=(c.next()>>>0)/4294967296,x=(p+m)/(1<<21);while(x===0);return x},u.int32=c.next,u.quick=u,d&&(typeof d=="object"&&a(d,c),u.state=function(){return a(c,{})}),u}n&&n.exports?n.exports=r:this.tychei=r})(ba,e)})(ot)),ot.exports}var it={exports:{}};const wa={},_a=Object.freeze(Object.defineProperty({__proto__:null,default:wa},Symbol.toStringTag,{value:"Module"})),ka=Ni(_a);var $a=it.exports,Nn;function Sa(){return Nn||(Nn=1,(function(e){(function(t,n,o){var i=256,a=6,r=52,l="random",s=o.pow(i,a),c=o.pow(2,r),d=c*2,u=i-1,p;function m(v,w,E){var A=[];w=w==!0?{entropy:!0}:w||{};var I=$(k(w.entropy?[v,b(n)]:v??y(),3),A),R=new x(A),z=function(){for(var L=R.g(a),Z=s,U=0;L<c;)L=(L+U)*i,Z*=i,U=R.g(1);for(;L>=d;)L/=2,Z/=2,U>>>=1;return(L+U)/Z};return z.int32=function(){return R.g(4)|0},z.quick=function(){return R.g(4)/4294967296},z.double=z,$(b(R.S),n),(w.pass||E||function(L,Z,U,ee){return ee&&(ee.S&&f(ee,R),L.state=function(){return f(R,{})}),U?(o[l]=L,Z):L})(z,I,"global"in w?w.global:this==o,w.state)}function x(v){var w,E=v.length,A=this,I=0,R=A.i=A.j=0,z=A.S=[];for(E||(v=[E++]);I<i;)z[I]=I++;for(I=0;I<i;I++)z[I]=z[R=u&R+v[I%E]+(w=z[I])],z[R]=w;(A.g=function(L){for(var Z,U=0,ee=A.i,Ze=A.j,ke=A.S;L--;)Z=ke[ee=u&ee+1],U=U*i+ke[u&(ke[ee]=ke[Ze=u&Ze+Z])+(ke[Ze]=Z)];return A.i=ee,A.j=Ze,U})(i)}function f(v,w){return w.i=v.i,w.j=v.j,w.S=v.S.slice(),w}function k(v,w){var E=[],A=typeof v,I;if(w&&A=="object")for(I in v)try{E.push(k(v[I],w-1))}catch{}return E.length?E:A=="string"?v:v+"\0"}function $(v,w){for(var E=v+"",A,I=0;I<E.length;)w[u&I]=u&(A^=w[u&I]*19)+E.charCodeAt(I++);return b(w)}function y(){try{var v;return p&&(v=p.randomBytes)?v=v(i):(v=new Uint8Array(i),(t.crypto||t.msCrypto).getRandomValues(v)),b(v)}catch{var w=t.navigator,E=w&&w.plugins;return[+new Date,t,E,t.screen,b(n)]}}function b(v){return String.fromCharCode.apply(0,v)}if($(o.random(),n),e.exports){e.exports=m;try{p=ka}catch{}}else o["seed"+l]=m})(typeof self<"u"?self:$a,[],Math)})(it)),it.exports}var Mt,Dn;function Aa(){if(Dn)return Mt;Dn=1;var e=da(),t=pa(),n=ha(),o=ya(),i=ga(),a=va(),r=Sa();return r.alea=e,r.xor128=t,r.xorwow=n,r.xorshift7=o,r.xor4096=i,r.tychei=a,Mt=r,Mt}var Ia=Aa();const Ea=Di(Ia);function He(e){const t=typeof e=="number"?String(e):e,n=Ea(t);return{next:()=>n(),int(o){return Math.floor(n()*o)},range(o,i){return Math.floor(n()*(i-o+1))+o},pick(o){if(o.length===0)throw new Error("pick() on empty array");const i=Math.floor(n()*o.length),a=o[i];if(a===void 0)throw new Error("pick: undefined element");return a}}}function qe(e,t){const n=t.reduce((a,[,r])=>a+r,0);if(n<=0)throw new Error("weightedPick: total weight must be > 0");let o=e.next()*n;for(const[a,r]of t)if(o-=r,o<=0)return a;const i=t[t.length-1];if(!i)throw new Error("weightedPick: empty entries");return i[0]}const at={minRoomSize:8,minRoomDim:4,maxRoomDim:7,maxRerolls:16};function wt(e){const t=e.maxRerolls??at.maxRerolls;for(let n=0;n<t;n++){const o=n===0?e.seed:`${e.seed}#r${n}`,i=Ca({...e,seed:o});if(Pa(i))return i}throw new Error(`procgen: validator failed ${t} times for seed ${e.seed} (grid ${e.w}x${e.h}). Likely too small for the room constraints.`)}function Ca(e){const t=e.w,n=e.h,o=e.minRoomSize??at.minRoomSize,i=e.minRoomDim??at.minRoomDim,a=e.maxRoomDim??at.maxRoomDim,r=He(e.seed),l=Array.from({length:n},()=>Array.from({length:t},()=>"wall")),c=Ae(r,{x:0,y:0,w:t,h:n},o).map(p=>Ta(r,p,i,a,l));for(let p=1;p<c.length;p++){const m=c[p-1],x=c[p];Ma(r,m,x,l)}const d=c[0],u=c[c.length-1];return{w:t,h:n,tiles:l.map(p=>Object.freeze(p.slice())),rooms:Object.freeze(c.slice()),entrance:d,boss:u,seed:e.seed}}function Ae(e,t,n){const o=t.w>=2*n,i=t.h>=2*n;if(!o&&!i)return[t];let a;if(o&&!i?a=!0:!o&&i?a=!1:a=t.w===t.h?e.next()<.5:t.w>t.h,a){const r=t.x+n,l=t.x+t.w-n,s=e.range(r,l),c={x:t.x,y:t.y,w:s-t.x,h:t.h},d={x:s,y:t.y,w:t.x+t.w-s,h:t.h};return[...Ae(e,c,n),...Ae(e,d,n)]}else{const r=t.y+n,l=t.y+t.h-n,s=e.range(r,l),c={x:t.x,y:t.y,w:t.w,h:s-t.y},d={x:t.x,y:s,w:t.w,h:t.y+t.h-s};return[...Ae(e,c,n),...Ae(e,d,n)]}}function Ta(e,t,n,o,i){const a=Math.max(n,Math.min(o,t.w-2)),r=Math.max(n,Math.min(o,t.h-2)),l=t.x+t.w-a-1,s=t.y+t.h-r-1,c=e.range(t.x+1,Math.max(t.x+1,l)),d=e.range(t.y+1,Math.max(t.y+1,s)),u={x:c,y:d,w:a,h:r};for(let p=0;p<r;p++)for(let m=0;m<a;m++){const x=i[d+p];x&&(x[c+m]="floor")}return u}function Ma(e,t,n,o){const i=Math.floor(t.x+t.w/2),a=Math.floor(t.y+t.h/2),r=Math.floor(n.x+n.w/2),l=Math.floor(n.y+n.h/2);e.next()<.5?(On(o,i,r,a),Hn(o,a,l,r)):(Hn(o,a,l,i),On(o,i,r,l))}function On(e,t,n,o){const i=Math.min(t,n),a=Math.max(t,n),r=e[o];if(r)for(let l=i;l<=a;l++)r[l]="floor"}function Hn(e,t,n,o){const i=Math.min(t,n),a=Math.max(t,n);for(let r=i;r<=a;r++){const l=e[r];l&&(l[o]="floor")}}function Pa(e){const t=D(e.entrance);return Da(e,t.tx,t.ty)===Na(e)}function Na(e){let t=0;for(let n=0;n<e.h;n++){const o=e.tiles[n];if(o)for(let i=0;i<e.w;i++)o[i]==="floor"&&t++}return t}function Da(e,t,n){const o=Array.from({length:e.h},()=>Array.from({length:e.w},()=>!1)),i=e.tiles[n];if(!i||i[t]!=="floor")return 0;o[n][t]=!0;const a=[[t,n]];let r=0,l=0;const s=[1,-1,0,0],c=[0,0,1,-1];for(;r<a.length;){const d=a[r++],[u,p]=d;l++;for(let m=0;m<4;m++){const x=u+s[m],f=p+c[m];if(x<0||f<0||x>=e.w||f>=e.h)continue;const k=o[f];if(k[x])continue;const $=e.tiles[f];!$||$[x]!=="floor"||(k[x]=!0,a.push([x,f]))}}return l}function D(e){return{tx:Math.floor(e.x+e.w/2),ty:Math.floor(e.y+e.h/2)}}function Y(e,t,n){if(t<0||n<0||t>=e.w||n>=e.h)return!1;const o=e.tiles[n];return!!o&&o[t]==="floor"}const Oa=2893862,Ha=2301725,qa=4867645,Ra=5919050,qn=4011569,Pt=1709586,te=22;function Eo(e,t){const n=[];for(let o=0;o<t.h;o++){const i=t.tiles[o];if(i)for(let a=0;a<t.w;a++)if(i[a]==="wall"){if(!La(t,a,o))continue;const l=za(),{sx:s,sy:c}=V(a,o);l.position.set(s,c),l.zIndex=ge(a,o)+.7,e.addChild(l),n.push(l)}else{const l=Ba((a+o)%2===0),{sx:s,sy:c}=V(a,o);l.position.set(s,c),l.zIndex=ge(a,o),e.addChild(l),n.push(l)}}return n}function La(e,t,n){const o=[1,-1,0,0],i=[0,0,1,-1];for(let a=0;a<4;a++){const r=t+o[a],l=n+i[a];if(r<0||l<0||r>=e.w||l>=e.h)continue;const s=e.tiles[l];if(s&&s[r]==="floor")return!0}return!1}function Ba(e){const t=new H;return t.poly([{x:0,y:-h/2},{x:M/2,y:0},{x:0,y:h/2},{x:-M/2,y:0}]),t.fill(e?Oa:Ha),t.stroke({color:qa,width:1,alpha:.4}),t}function za(){const e=new O,t=new H;t.poly([{x:-M/2,y:0},{x:0,y:h/2},{x:0,y:h/2-te},{x:-M/2,y:-te}]),t.fill(qn),t.stroke({color:Pt,width:1,alpha:.6}),t.poly([{x:M/2,y:0},{x:0,y:h/2},{x:0,y:h/2-te},{x:M/2,y:-te}]),t.fill({color:qn,alpha:.85}),t.stroke({color:Pt,width:1,alpha:.6}),e.addChild(t);const n=new H;return n.poly([{x:0,y:-h/2-te},{x:M/2,y:-te},{x:0,y:h/2-te},{x:-M/2,y:-te}]),n.fill(Ra),n.stroke({color:Pt,width:1,alpha:.7}),e.addChild(n),e}function Fa(){const e=new O,t=new H;return t.rect(-6,-h/2+8,12,14).fill(7047780).stroke({color:1710100,width:1.5}),t.circle(0,-h/2,7).fill(13087354).stroke({color:1710100,width:1.5}),t.rect(-7,-h/2+12,14,4).fill({color:1710100,alpha:.3}),e.addChild(t),e}function rt(){const e=new O,t=new H;return t.rect(-7,-h/2+10,14,12).fill(4864586).stroke({color:1710100,width:1.5}),t.circle(0,-h/2+2,6).fill(14209727).stroke({color:1710100,width:1.5}),t.rect(-3,-h/2+1,1.5,2).fill(1710100),t.rect(1.5,-h/2+1,1.5,2).fill(1710100),e.addChild(t),e}function Ua(){const e=new O,t=new H;return t.poly([{x:-11,y:h/2+12},{x:11,y:h/2+12},{x:7,y:-h/2-4},{x:-7,y:-h/2-4}]).fill(3807786).stroke({color:1706004,width:2}),t.poly([{x:-8,y:-h/2-4},{x:8,y:-h/2-4},{x:6,y:-h/2-16},{x:-6,y:-h/2-16}]).fill(2756122).stroke({color:1706004,width:2}),t.rect(-3,-h/2-12,6,2).fill(12077626),t.poly([{x:-6,y:-h/2-16},{x:6,y:-h/2-16},{x:0,y:-h/2-22}]).fill(13087354).stroke({color:1706004,width:1.5}),e.addChild(t),e}function ja(){const e=new O,t=new H;return t.ellipse(0,h/2+4,14,9).fill(4876874).stroke({color:1714714,width:2}),t.ellipse(0,h/2-6,12,7).fill(5929562).stroke({color:1714714,width:2}),t.ellipse(0,-h/2-2,10,10).fill(6982250).stroke({color:1714714,width:2}),t.poly([{x:-8,y:-h/2-6},{x:-5,y:-h/2+2},{x:-10,y:-h/2+1}]).fill(13154424).stroke({color:1714714,width:1.5}),t.poly([{x:8,y:-h/2-6},{x:5,y:-h/2+2},{x:10,y:-h/2+1}]).fill(13154424).stroke({color:1714714,width:1.5}),t.circle(-3,-h/2-4,1.4).fill(16773530),t.circle(0,-h/2-6,1.4).fill(16773530),t.circle(3,-h/2-4,1.4).fill(16773530),e.addChild(t),e}function Va(){const e=new O,t=new H;return t.poly([{x:-10,y:h/2+8},{x:10,y:h/2+8},{x:7,y:-h/2+4},{x:-7,y:-h/2+4}]).fill(3807770).stroke({color:1706506,width:2}),t.rect(-6,-h/2+6,12,16).fill(6967360).stroke({color:1710100,width:1.5}),t.circle(0,-h/2+12,2).fill(16747066),t.rect(-5,-h/2-6,10,9).fill(10123850).stroke({color:1710100,width:1.5}),t.rect(-4,-h/2-3,8,1.5).fill(16733488),t.rect(11,-h/2-4,1.5,h+8).fill(2759182),t.poly([{x:10,y:-h/2-4},{x:16,y:-h/2-1},{x:11.5,y:-h/2+4}]).fill(13154424).stroke({color:1710100,width:1.5}),e.addChild(t),e}function Ga(){const e=new O,t=new H;return t.poly([{x:-11,y:h/2+10},{x:-8,y:h/2+6},{x:-3,y:h/2+10},{x:0,y:h/2+5},{x:3,y:h/2+10},{x:8,y:h/2+6},{x:11,y:h/2+10},{x:7,y:-h/2+4},{x:-7,y:-h/2+4}]).fill(3811914).stroke({color:1313308,width:2}),t.rect(-6,-h/2+6,12,16).fill(4864602).stroke({color:1313308,width:1.5}),t.circle(0,-h/2+12,3).fill(13150463),t.circle(0,-h/2+12,1.5).fill(16773375),t.rect(-6,-h/2-6,12,9).fill(6969978).stroke({color:1313308,width:1.5}),t.rect(-5,-h/2-3,10,1.8).fill(13150463),t.poly([{x:-16,y:-h/2-1},{x:-13,y:-h/2-5},{x:-11,y:-h/2-1}]).fill(13150463).stroke({color:1313308,width:1}),t.poly([{x:11,y:-h/2-1},{x:14,y:-h/2-5},{x:16,y:-h/2-1}]).fill(13150463).stroke({color:1313308,width:1}),e.addChild(t),e}function Za(){const e=new H;return e.rect(-10,-h/2-2,20,22).fill({color:16773826,alpha:.7}),e.visible=!1,e}function Xa(e){const t=new O,n=new H;switch(e){case"questboard":n.rect(-9,-h/2-8,18,18).fill(9075285).stroke({color:1710100,width:1.5}),n.rect(-1,-h/2+10,2,8).fill(4864550),n.rect(-6,-h/2-4,4,1).fill(13087354),n.rect(-6,-h/2-1,6,1).fill(13087354),n.rect(-6,-h/2+2,5,1).fill(13087354);break;case"smith":n.rect(-7,-h/2+8,14,12).fill(6970703).stroke({color:1710100,width:1.5}),n.circle(0,-h/2,6).fill(13087354).stroke({color:1710100,width:1.5}),n.rect(-3,-h/2+14,6,4).fill(4867645);break;case"imbuer":n.poly([{x:-8,y:h/2+8},{x:8,y:h/2+8},{x:5,y:-h/2+4},{x:-5,y:-h/2+4}]).fill(4864618).stroke({color:1710100,width:1.5}),n.circle(0,-h/2-2,5).fill(13087354).stroke({color:1710100,width:1.5});break;case"stash":n.rect(-9,-h/2+6,18,14).fill(6968624).stroke({color:1710100,width:1.5}),n.rect(-9,-h/2+6,18,4).fill(4864038),n.rect(-2,-h/2+13,4,4).fill(13087354);break;case"wyrdkeeper":n.poly([{x:-9,y:h/2+8},{x:9,y:h/2+8},{x:6,y:-h/2+4},{x:-6,y:-h/2+4}]).fill(2759226).stroke({color:1312800,width:1.5}),n.poly([{x:-7,y:-h/2+4},{x:7,y:-h/2+4},{x:4,y:-h/2-6},{x:-4,y:-h/2-6}]).fill(1706534).stroke({color:1312800,width:1.5}),n.circle(0,-h/2+10,3.2).fill(13150463),n.circle(0,-h/2+10,1.6).fill(16773375);break}return t.addChild(n),t}const Ka=800,Ya=32,Qa=new en({fontFamily:"ui-monospace, monospace",fontSize:14,fontWeight:"bold",fill:13087354,stroke:{color:1710100,width:3}}),Ja=new en({fontFamily:"ui-monospace, monospace",fontSize:16,fontWeight:"bold",fill:12077626,stroke:{color:1710100,width:3}});function nn(e,t,n,o,i,a){const r=new xo({text:String(o),style:i?Ja:Qa});r.anchor.set(.5,1),r.position.set(t,n-8),r.zIndex=99999,e.addChild(r);let l=0;const s=c=>{l+=c.deltaMS;const d=Math.min(1,l/Ka);r.position.y=n-8-Ya*d,r.alpha=1-d,d>=1&&(a.remove(s),r.destroy())};a.add(s)}const Rn="hp-bar-host";function Wa(e){let t=e.querySelector("#"+Rn);t||(t=document.createElement("div"),t.id=Rn,t.style.cssText=`
      position: absolute;
      top: 52px;
      left: 16px;
      width: min(160px, 40vw);
      pointer-events: auto;
      font-family: ui-monospace, monospace;
      font-size: 12px;
      color: #d8d2bf;
      text-align: left;
    `,t.innerHTML=`
      <div data-testid="hp-readout" style="margin-bottom: 4px; opacity: 0.85;">HP 100 / 100</div>
      <div style="height: 14px; border: 1px solid #4a463d; background: #1a1814; border-radius: 2px; overflow: hidden;">
        <div data-testid="hp-fill" style="height: 100%; width: 100%; background: linear-gradient(180deg, #b84a3a, #6b2a26); transition: width 120ms linear;"></div>
      </div>
      <div data-testid="hp-status" style="margin-top: 6px; opacity: 0; transition: opacity 200ms; color: #b84a3a; font-weight: bold; letter-spacing: 0.2em;">DEAD</div>
    `,e.appendChild(t));const n=t.querySelector('[data-testid="hp-readout"]'),o=t.querySelector('[data-testid="hp-fill"]'),i=t.querySelector('[data-testid="hp-status"]');return{set(a,r){const l=r>0?Math.max(0,Math.min(1,a/r)):0;o.style.width=`${l*100}%`,n.textContent=`HP ${a} / ${r}`},setDead(a){i.style.opacity=a?"1":"0"},destroy(){t?.remove()}}}const Ln="resource-bar-host";function er(e){let t=e.querySelector("#"+Ln);t||(t=document.createElement("div"),t.id=Ln,t.style.cssText=`
      position: absolute;
      bottom: 70px;
      left: 16px;
      width: 240px;
      pointer-events: auto;
      font-family: ui-monospace, monospace;
      font-size: 12px;
      color: #d8d2bf;
      text-align: left;
    `,t.innerHTML=`
      <div data-testid="resource-readout" style="margin-bottom: 4px; opacity: 0.85;">Rage 0 / 100</div>
      <div style="height: 10px; border: 1px solid #4a463d; background: #1a1814; border-radius: 2px; overflow: hidden;">
        <div data-testid="resource-fill" style="height: 100%; width: 0%; background: #c44a2a; transition: width 120ms linear;"></div>
      </div>
    `,e.appendChild(t));const n=t.querySelector('[data-testid="resource-readout"]'),o=t.querySelector('[data-testid="resource-fill"]');return{set(i,a,r,l){const s=a>0?Math.max(0,Math.min(1,i/a)):0;o.style.width=`${s*100}%`,o.style.background=r,n.textContent=`${l} ${Math.floor(i)} / ${a}`},setHidden(i){t.style.display=i?"none":"block"},destroy(){t?.remove()}}}const Co=[{id:"fb-cleave",name:"Cleave",icon:"⚔",classId:"furyborn",kind:"basic",cost:0,cooldownMs:0,damageMul:1,summary:"Basic strike. Builds Rage on every landed hit. Left-click.",implemented:!0},{id:"fb-whirlwind",name:"Whirlwind",icon:"🌀",classId:"furyborn",kind:"aoe",cost:25,cooldownMs:1500,damageMul:.7,summary:"Spin and strike every enemy in adjacent tiles. Costs 25 Rage.",implemented:!0},{id:"fb-charge",name:"Charge",icon:"➤",classId:"furyborn",kind:"mobility",cost:30,cooldownMs:4e3,damageMul:0,summary:"Dash up to 5 tiles toward your goal tile. Costs 30 Rage.",implemented:!0},{id:"fb-roar",name:"Battle Roar",icon:"✦",classId:"furyborn",kind:"buff",cost:40,cooldownMs:8e3,damageMul:0,summary:"[v0.7.x] Buff atk for 5 s. Defined; effect lands in v0.7.x.",implemented:!1},{id:"fb-frenzy",name:"Frenzy",icon:"⚡",classId:"furyborn",kind:"buff",cost:25,cooldownMs:6e3,damageMul:0,summary:"[v0.7.x] Stack attack speed on hits. Defined; effect lands in v0.7.x.",implemented:!1},{id:"fb-execute",name:"Execute",icon:"☠",classId:"furyborn",kind:"finisher",cost:50,cooldownMs:5e3,damageMul:3,summary:"[v0.7.x] Massive damage to enemies under 30% HP. Effect lands in v0.7.x.",implemented:!1},{id:"fm-volley",name:"Volley",icon:"➹",classId:"frostmark",kind:"basic",cost:0,cooldownMs:0,damageMul:1,summary:"Frost-tipped strike. Faster than Cleave; mana regenerates idle. Left-click.",implemented:!0},{id:"fm-icenova",name:"Ice Nova",icon:"❄",classId:"frostmark",kind:"aoe",cost:30,cooldownMs:1800,damageMul:.6,summary:"Burst of ice — strikes every adjacent enemy. Costs 30 Mana.",implemented:!0},{id:"fm-blink",name:"Blink",icon:"✦",classId:"frostmark",kind:"mobility",cost:25,cooldownMs:4500,damageMul:0,summary:"Step through frost — dash up to 5 tiles toward your goal. Costs 25 Mana.",implemented:!0},{id:"fm-aspect",name:"Frost Aspect",icon:"◆",classId:"frostmark",kind:"buff",cost:40,cooldownMs:9e3,damageMul:0,summary:"[v0.9.x] +30% move speed for 4 s. Defined; effect lands in v0.9.x.",implemented:!1},{id:"fm-shatter",name:"Shatter",icon:"✺",classId:"frostmark",kind:"finisher",cost:45,cooldownMs:5e3,damageMul:2.5,summary:"[v0.9.x] Massive damage to chilled enemies. Effect lands in v0.9.x.",implemented:!1},{id:"fm-piercing",name:"Piercing Shot",icon:"➶",classId:"frostmark",kind:"projectile",cost:35,cooldownMs:3500,damageMul:1.4,summary:"[v0.9.x] Pierces through enemies in a line. Effect lands in v0.9.x.",implemented:!1},{id:"sw-smite",name:"Smite",icon:"✠",classId:"sealwarden",kind:"basic",cost:0,cooldownMs:0,damageMul:1,summary:"Sealed strike. Builds Vigil on every landed hit. Left-click.",implemented:!0},{id:"sw-consecrate",name:"Consecrate",icon:"✦",classId:"sealwarden",kind:"aoe",cost:30,cooldownMs:1700,damageMul:.7,summary:"Hallowed pulse — every adjacent enemy takes radiant damage. Costs 30 Vigil.",implemented:!0},{id:"sw-aegis",name:"Aegis Step",icon:"⛨",classId:"sealwarden",kind:"mobility",cost:30,cooldownMs:5e3,damageMul:0,summary:"Step under your aegis — dash up to 4 tiles toward your goal. Costs 30 Vigil.",implemented:!0},{id:"sw-sanctify",name:"Sanctify",icon:"◯",classId:"sealwarden",kind:"buff",cost:50,cooldownMs:12e3,damageMul:0,summary:"[v0.10.x] Drop a Vigil ground — heal-over-time within. Effect lands in v0.10.x.",implemented:!1},{id:"sw-wrath",name:"Verdict",icon:"☩",classId:"sealwarden",kind:"finisher",cost:55,cooldownMs:6e3,damageMul:2.8,summary:"[v0.10.x] Finisher — colossal damage. Costs 55 Vigil. Lands in v0.10.x.",implemented:!1},{id:"sw-final-verse",name:"Final Verse",icon:"✶",classId:"sealwarden",kind:"passive",cost:0,cooldownMs:0,damageMul:0,summary:"[v0.10.x] Passive — at low HP, regen Vigil x3. Defined; effect lands in v0.10.x.",implemented:!1}];function tr(e){return Co.find(t=>t.id===e)}function nr(e){return Co.filter(t=>t.classId===e)}const or=[{id:"sharp",name:"Sharp",kind:"prefix",slots:["weapon"],tier:1,mod:{type:"atk_flat",min:2,max:5}},{id:"honed",name:"Honed",kind:"prefix",slots:["weapon"],tier:2,mod:{type:"atk_flat",min:5,max:10}},{id:"savage",name:"Savage",kind:"prefix",slots:["weapon"],tier:3,mod:{type:"atk_flat",min:10,max:18}},{id:"vicious",name:"Vicious",kind:"prefix",slots:["weapon"],tier:4,mod:{type:"atk_flat",min:15,max:25}},{id:"ruinous",name:"Ruinous",kind:"prefix",slots:["weapon"],tier:5,mod:{type:"atk_flat",min:25,max:40}},{id:"sturdy",name:"Sturdy",kind:"prefix",slots:["head","chest","ring"],tier:1,mod:{type:"hp_flat",min:5,max:10}},{id:"stalwart",name:"Stalwart",kind:"prefix",slots:["head","chest","ring"],tier:2,mod:{type:"hp_flat",min:10,max:18}},{id:"ironbound",name:"Ironbound",kind:"prefix",slots:["head","chest","ring"],tier:3,mod:{type:"hp_flat",min:18,max:30}},{id:"warded",name:"Warded",kind:"prefix",slots:["head","chest","ring"],tier:4,mod:{type:"hp_flat",min:30,max:45}},{id:"indomitable",name:"Indomitable",kind:"prefix",slots:["head","chest","ring"],tier:5,mod:{type:"hp_flat",min:45,max:70}}],ir=[{id:"of-the-cub",name:"of the Cub",kind:"suffix",slots:["head","chest","ring","weapon"],tier:1,mod:{type:"hp_flat",min:4,max:8}},{id:"of-the-bear",name:"of the Bear",kind:"suffix",slots:["head","chest","ring","weapon"],tier:2,mod:{type:"hp_flat",min:8,max:14}},{id:"of-the-titan",name:"of the Titan",kind:"suffix",slots:["head","chest","ring","weapon"],tier:3,mod:{type:"hp_flat",min:14,max:24}},{id:"of-malice",name:"of Malice",kind:"suffix",slots:["weapon","ring"],tier:1,mod:{type:"atk_flat",min:1,max:4}},{id:"of-the-wolf",name:"of the Wolf",kind:"suffix",slots:["weapon","ring"],tier:2,mod:{type:"atk_flat",min:4,max:8}},{id:"of-the-storm",name:"of the Storm",kind:"suffix",slots:["weapon","ring"],tier:3,mod:{type:"atk_flat",min:8,max:14}}],ar={prefixes:or,suffixes:ir},rr=[{id:"ruby-chipped",kind:"ruby",quality:"chipped",name:"Chipped Ruby",modType:"atk_flat",value:2},{id:"ruby-flawed",kind:"ruby",quality:"flawed",name:"Flawed Ruby",modType:"atk_flat",value:4},{id:"ruby-normal",kind:"ruby",quality:"normal",name:"Ruby",modType:"atk_flat",value:8},{id:"ruby-flawless",kind:"ruby",quality:"flawless",name:"Flawless Ruby",modType:"atk_flat",value:16},{id:"ruby-perfect",kind:"ruby",quality:"perfect",name:"Perfect Ruby",modType:"atk_flat",value:32},{id:"sapphire-chipped",kind:"sapphire",quality:"chipped",name:"Chipped Sapphire",modType:"hp_flat",value:4},{id:"sapphire-flawed",kind:"sapphire",quality:"flawed",name:"Flawed Sapphire",modType:"hp_flat",value:8},{id:"sapphire-normal",kind:"sapphire",quality:"normal",name:"Sapphire",modType:"hp_flat",value:16},{id:"sapphire-flawless",kind:"sapphire",quality:"flawless",name:"Flawless Sapphire",modType:"hp_flat",value:32},{id:"sapphire-perfect",kind:"sapphire",quality:"perfect",name:"Perfect Sapphire",modType:"hp_flat",value:64},{id:"emerald-chipped",kind:"emerald",quality:"chipped",name:"Chipped Emerald",modType:"armor_flat",value:1},{id:"emerald-flawed",kind:"emerald",quality:"flawed",name:"Flawed Emerald",modType:"armor_flat",value:2},{id:"emerald-normal",kind:"emerald",quality:"normal",name:"Emerald",modType:"armor_flat",value:4},{id:"emerald-flawless",kind:"emerald",quality:"flawless",name:"Flawless Emerald",modType:"armor_flat",value:8},{id:"emerald-perfect",kind:"emerald",quality:"perfect",name:"Perfect Emerald",modType:"armor_flat",value:16},{id:"topaz-chipped",kind:"topaz",quality:"chipped",name:"Chipped Topaz",modType:"atk_flat",value:3},{id:"topaz-flawed",kind:"topaz",quality:"flawed",name:"Flawed Topaz",modType:"atk_flat",value:6},{id:"topaz-normal",kind:"topaz",quality:"normal",name:"Topaz",modType:"atk_flat",value:12},{id:"topaz-flawless",kind:"topaz",quality:"flawless",name:"Flawless Topaz",modType:"atk_flat",value:24},{id:"topaz-perfect",kind:"topaz",quality:"perfect",name:"Perfect Topaz",modType:"atk_flat",value:48},{id:"diamond-chipped",kind:"diamond",quality:"chipped",name:"Chipped Diamond",modType:"hp_flat",value:6},{id:"diamond-flawed",kind:"diamond",quality:"flawed",name:"Flawed Diamond",modType:"hp_flat",value:12},{id:"diamond-normal",kind:"diamond",quality:"normal",name:"Diamond",modType:"hp_flat",value:24},{id:"diamond-flawless",kind:"diamond",quality:"flawless",name:"Flawless Diamond",modType:"hp_flat",value:48},{id:"diamond-perfect",kind:"diamond",quality:"perfect",name:"Perfect Diamond",modType:"hp_flat",value:96}],sr={gems:rr},lr=[{id:"rusty-dagger",name:"Rusty Dagger",slot:"weapon",ilvl:1,baseDamage:5},{id:"iron-sword",name:"Iron Sword",slot:"weapon",ilvl:5,baseDamage:10},{id:"steel-blade",name:"Steel Blade",slot:"weapon",ilvl:10,baseDamage:15},{id:"leather-cap",name:"Leather Cap",slot:"head",ilvl:1,baseArmor:2},{id:"iron-helm",name:"Iron Helm",slot:"head",ilvl:5,baseArmor:5},{id:"winged-helm",name:"Winged Helm",slot:"head",ilvl:10,baseArmor:9},{id:"padded-tunic",name:"Padded Tunic",slot:"chest",ilvl:1,baseArmor:4},{id:"chain-hauberk",name:"Chain Hauberk",slot:"chest",ilvl:5,baseArmor:9},{id:"plate-cuirass",name:"Plate Cuirass",slot:"chest",ilvl:10,baseArmor:15},{id:"tin-band",name:"Tin Band",slot:"ring",ilvl:1},{id:"silver-loop",name:"Silver Loop",slot:"ring",ilvl:5},{id:"gold-signet",name:"Gold Signet",slot:"ring",ilvl:10}],To={bases:lr},cr=[{id:"m-pinnacle-shard",name:"Pinnacle Shard",baseId:"steel-blade",ilvl:30,flavor:"A splinter of the boss's halo. It hums when the bell rings.",fixedAffixes:[{modType:"atk_flat",value:36,affixId:"m-ps-atk",affixName:"+36 to Attack"},{modType:"atk_flat",value:18,affixId:"m-ps-atk2",affixName:"+18 to Attack"},{modType:"hp_flat",value:80,affixId:"m-ps-hp",affixName:"+80 Max HP"}],bonusSockets:3},{id:"m-broken-oath",name:"Broken Oath",baseId:"gold-signet",ilvl:30,flavor:"What the Pact-Bearer swore. What the Pinnacle remembers.",fixedAffixes:[{modType:"atk_flat",value:28,affixId:"m-bo-atk",affixName:"+28 to Attack"},{modType:"hp_flat",value:60,affixId:"m-bo-hp",affixName:"+60 Max HP"},{modType:"armor_flat",value:12,affixId:"m-bo-armor",affixName:"+12 Armor"}],bonusSockets:3},{id:"m-echo-thread",name:"The Echo-Thread",baseId:"chain-hauberk",ilvl:30,flavor:"Stitched from the resonance. It hums against the skin of anyone with a name to lose.",fixedAffixes:[{modType:"armor_flat",value:32,affixId:"m-et-armor",affixName:"+32 Armor"},{modType:"hp_flat",value:100,affixId:"m-et-hp",affixName:"+100 Max HP"},{modType:"atk_flat",value:12,affixId:"m-et-atk",affixName:"+12 to Attack"}],bonusSockets:3},{id:"m-pinnacle-helm",name:"Helm of the Pinnacle",baseId:"winged-helm",ilvl:30,flavor:"Worn once. Worn forever. Worn through every echo.",fixedAffixes:[{modType:"hp_flat",value:80,affixId:"m-ph-hp",affixName:"+80 Max HP"},{modType:"armor_flat",value:14,affixId:"m-ph-armor",affixName:"+14 Armor"},{modType:"atk_flat",value:16,affixId:"m-ph-atk",affixName:"+16 to Attack"}],bonusSockets:3},{id:"m-wyrdblade",name:"Wyrdblade",baseId:"steel-blade",ilvl:30,flavor:"The relic the deeper catacombs whispered of, finally answered.",fixedAffixes:[{modType:"atk_flat",value:44,affixId:"m-wb-atk",affixName:"+44 to Attack"},{modType:"atk_flat",value:22,affixId:"m-wb-atk2",affixName:"+22 to Attack"},{modType:"hp_flat",value:50,affixId:"m-wb-hp",affixName:"+50 Max HP"},{modType:"armor_flat",value:8,affixId:"m-wb-armor",affixName:"+8 Armor"}],bonusSockets:3}],dr={mythics:cr},ur=[{id:"u-fang-of-the-cub",name:"Fang of the Cub",baseId:"rusty-dagger",ilvl:1,flavor:"A child's first claw, kept too long.",fixedAffixes:[{modType:"atk_flat",value:4,affixId:"u-fang-cub-atk",affixName:"+4 to Attack"},{modType:"hp_flat",value:12,affixId:"u-fang-cub-hp",affixName:"+12 Max HP"}],bonusSockets:1},{id:"u-honedwhisper",name:"Honedwhisper",baseId:"iron-sword",ilvl:5,flavor:"It speaks only when it cuts.",fixedAffixes:[{modType:"atk_flat",value:8,affixId:"u-hw-atk",affixName:"+8 to Attack"},{modType:"atk_flat",value:4,affixId:"u-hw-atk2",affixName:"+4 to Attack"}],bonusSockets:0},{id:"u-bishopcleaver",name:"Bishopcleaver",baseId:"steel-blade",ilvl:12,flavor:"Stained where the holy man fell.",fixedAffixes:[{modType:"atk_flat",value:14,affixId:"u-bc-atk",affixName:"+14 to Attack"},{modType:"atk_flat",value:8,affixId:"u-bc-atk2",affixName:"+8 to Attack"},{modType:"hp_flat",value:18,affixId:"u-bc-hp",affixName:"+18 Max HP"}],bonusSockets:2},{id:"u-gravecaller",name:"Gravecaller",baseId:"steel-blade",ilvl:14,flavor:"Each cut answers a thousand silent mouths.",fixedAffixes:[{modType:"atk_flat",value:18,affixId:"u-gc-atk",affixName:"+18 to Attack"},{modType:"hp_flat",value:30,affixId:"u-gc-hp",affixName:"+30 Max HP"}],bonusSockets:1},{id:"u-vyltooth",name:"Vyltooth",baseId:"steel-blade",ilvl:16,flavor:"Pried from the worm-mother's lower jaw.",fixedAffixes:[{modType:"atk_flat",value:22,affixId:"u-vt-atk",affixName:"+22 to Attack"},{modType:"atk_flat",value:10,affixId:"u-vt-atk2",affixName:"+10 to Attack"},{modType:"armor_flat",value:6,affixId:"u-vt-armor",affixName:"+6 Armor"}],bonusSockets:3},{id:"u-rusted-promise",name:"Rusted Promise",baseId:"rusty-dagger",ilvl:1,flavor:"He said he'd come back. He didn't.",fixedAffixes:[{modType:"hp_flat",value:20,affixId:"u-rp-hp",affixName:"+20 Max HP"}],bonusSockets:2},{id:"u-thrice-folded",name:"Thrice-Folded",baseId:"iron-sword",ilvl:6,flavor:"Folded by smiths, by widows, by liars.",fixedAffixes:[{modType:"atk_flat",value:12,affixId:"u-tf-atk",affixName:"+12 to Attack"},{modType:"armor_flat",value:3,affixId:"u-tf-armor",affixName:"+3 Armor"}],bonusSockets:1},{id:"u-sallet-of-the-hollow",name:"Sallet of the Hollow",baseId:"leather-cap",ilvl:2,flavor:"Worn by something that no longer needs eyes.",fixedAffixes:[{modType:"hp_flat",value:18,affixId:"u-sh-hp",affixName:"+18 Max HP"},{modType:"armor_flat",value:3,affixId:"u-sh-armor",affixName:"+3 Armor"}],bonusSockets:1},{id:"u-bishops-mitre",name:"Bishop's Mitre",baseId:"iron-helm",ilvl:8,flavor:"Light still falls through the gap.",fixedAffixes:[{modType:"hp_flat",value:28,affixId:"u-bm-hp",affixName:"+28 Max HP"},{modType:"armor_flat",value:5,affixId:"u-bm-armor",affixName:"+5 Armor"},{modType:"atk_flat",value:4,affixId:"u-bm-atk",affixName:"+4 to Attack"}],bonusSockets:2},{id:"u-frost-wreath",name:"Frost Wreath",baseId:"iron-helm",ilvl:10,flavor:"It cools the brain enough to think clearly.",fixedAffixes:[{modType:"hp_flat",value:36,affixId:"u-fw-hp",affixName:"+36 Max HP"},{modType:"armor_flat",value:6,affixId:"u-fw-armor",affixName:"+6 Armor"}],bonusSockets:1},{id:"u-deepcrown",name:"Deepcrown",baseId:"winged-helm",ilvl:14,flavor:"Deeper than the Catacombs reach.",fixedAffixes:[{modType:"hp_flat",value:50,affixId:"u-dc-hp",affixName:"+50 Max HP"},{modType:"atk_flat",value:8,affixId:"u-dc-atk",affixName:"+8 to Attack"},{modType:"armor_flat",value:8,affixId:"u-dc-armor",affixName:"+8 Armor"}],bonusSockets:3},{id:"u-skin-of-the-stone",name:"Skin of the Stone",baseId:"padded-tunic",ilvl:2,flavor:"Rough enough to draw blood from the wearer.",fixedAffixes:[{modType:"armor_flat",value:6,affixId:"u-sotS-armor",affixName:"+6 Armor"},{modType:"hp_flat",value:14,affixId:"u-sotS-hp",affixName:"+14 Max HP"}],bonusSockets:1},{id:"u-coat-of-many-vows",name:"Coat of Many Vows",baseId:"chain-hauberk",ilvl:7,flavor:"Each ring a promise broken.",fixedAffixes:[{modType:"armor_flat",value:12,affixId:"u-cmv-armor",affixName:"+12 Armor"},{modType:"hp_flat",value:22,affixId:"u-cmv-hp",affixName:"+22 Max HP"}],bonusSockets:2},{id:"u-bishops-vestments",name:"Bishop's Vestments",baseId:"chain-hauberk",ilvl:12,flavor:"Patched where the spear went through.",fixedAffixes:[{modType:"armor_flat",value:14,affixId:"u-bv-armor",affixName:"+14 Armor"},{modType:"hp_flat",value:40,affixId:"u-bv-hp",affixName:"+40 Max HP"},{modType:"atk_flat",value:6,affixId:"u-bv-atk",affixName:"+6 to Attack"}],bonusSockets:2},{id:"u-vyl-carapace",name:"Vyl Carapace",baseId:"plate-cuirass",ilvl:16,flavor:"Worm-chitin, still warm.",fixedAffixes:[{modType:"armor_flat",value:22,affixId:"u-vc-armor",affixName:"+22 Armor"},{modType:"hp_flat",value:60,affixId:"u-vc-hp",affixName:"+60 Max HP"}],bonusSockets:3},{id:"u-tin-lullaby",name:"Tin Lullaby",baseId:"tin-band",ilvl:1,flavor:"Hummed once. Now silent.",fixedAffixes:[{modType:"atk_flat",value:3,affixId:"u-tl-atk",affixName:"+3 to Attack"},{modType:"hp_flat",value:8,affixId:"u-tl-hp",affixName:"+8 Max HP"}],bonusSockets:1},{id:"u-silver-of-malice",name:"Silver of Malice",baseId:"silver-loop",ilvl:6,flavor:"Brighter the more it cuts.",fixedAffixes:[{modType:"atk_flat",value:8,affixId:"u-som-atk",affixName:"+8 to Attack"},{modType:"hp_flat",value:16,affixId:"u-som-hp",affixName:"+16 Max HP"}],bonusSockets:1},{id:"u-coil-of-the-worm",name:"Coil of the Worm",baseId:"silver-loop",ilvl:10,flavor:"Wraps the finger like it's hungry.",fixedAffixes:[{modType:"atk_flat",value:12,affixId:"u-cow-atk",affixName:"+12 to Attack"},{modType:"armor_flat",value:4,affixId:"u-cow-armor",affixName:"+4 Armor"}],bonusSockets:2},{id:"u-gold-of-the-bishop",name:"Gold of the Bishop",baseId:"gold-signet",ilvl:13,flavor:"Faith melts. Gold doesn't.",fixedAffixes:[{modType:"atk_flat",value:16,affixId:"u-gob-atk",affixName:"+16 to Attack"},{modType:"hp_flat",value:24,affixId:"u-gob-hp",affixName:"+24 Max HP"},{modType:"armor_flat",value:4,affixId:"u-gob-armor",affixName:"+4 Armor"}],bonusSockets:2},{id:"u-wyrdknot",name:"Wyrdknot",baseId:"gold-signet",ilvl:15,flavor:"The relic the catacombs whispered of.",fixedAffixes:[{modType:"atk_flat",value:20,affixId:"u-wk-atk",affixName:"+20 to Attack"},{modType:"hp_flat",value:35,affixId:"u-wk-hp",affixName:"+35 Max HP"},{modType:"armor_flat",value:6,affixId:"u-wk-armor",affixName:"+6 Armor"}],bonusSockets:3}],pr={uniques:ur},Bn=ar,on=To,zn=sr,fr=pr,hr=dr,mr=.8,yr=.05,xr=[["common",50],["magic",35],["rare",12],["unique",3]],gr={common:{prefix:[0,0],suffix:[0,0]},magic:{prefix:[1,1],suffix:[0,1]},rare:{prefix:[1,2],suffix:[1,2]},unique:{prefix:[0,0],suffix:[0,0]},mythic:{prefix:[2,3],suffix:[2,3]}},br={common:[[0,90],[1,10]],magic:[[0,70],[1,25],[2,5]],rare:[[0,45],[1,35],[2,17],[3,3]],unique:[[0,1]],mythic:[[0,1]]};function zt(e){const t=He(e.seed);if(e.mythic){const c=_r(t,e);return c||Fn(t,e)}if(!e.guaranteed&&t.next()>mr)return null;const n=e.guaranteed?"unique":qe(t,xr);if(n==="unique"){const c=Fn(t,e);if(c)return c}const o=n==="unique"?"rare":n,i=kr(t,e.monsterLevel);if(!i)return null;const a=Mo(t,i,o),r=Ar(i,a),l=Sr(t,o);return{uid:`item-${e.seed}-${t.int(1e6)}`,baseId:i.id,name:r,rarity:o,slot:i.slot,ilvl:i.ilvl,affixes:a,...i.baseDamage!==void 0?{baseDamage:i.baseDamage}:{},...i.baseArmor!==void 0?{baseArmor:i.baseArmor}:{},...l>0?{sockets:new Array(l).fill(null)}:{}}}function vr(e,t={}){const n=He(`${e.seed}-sigil`);if(!t.forced&&n.next()>.08)return null;const i=t.tierFloor??1,a=t.tierCeil??Math.max(i,3),r=n.range(i,a);return{uid:`item-${e.seed}-sigil-${n.int(1e6)}`,baseId:"sigil",name:`Sigil — Tier ${r}`,rarity:"rare",slot:"ring",ilvl:1,affixes:[],sigil:{tier:r}}}function wr(e){const t=He(`${e.seed}-gem`);if(t.next()>yr)return null;const n=$r(t,e.monsterLevel);if(!n)return null;const o={uid:`gem-${e.seed}-${t.int(1e6)}`,defId:n.id,kind:n.kind,quality:n.quality,name:n.name,modType:n.modType,value:n.value};return{uid:`item-${e.seed}-gem-${t.int(1e6)}`,baseId:"gem",name:n.name,rarity:"magic",slot:"ring",ilvl:1,affixes:[],gem:o}}function _r(e,t){const n=hr.mythics.filter(s=>s.ilvl<=t.monsterLevel);if(n.length===0)return null;const o=e.pick(n),i=on.bases.find(s=>s.id===o.baseId);if(!i)return null;const a=o.fixedAffixes.map((s,c)=>({id:s.affixId,name:s.affixName,kind:c===0?"prefix":"suffix",modType:s.modType,value:s.value})),r=o.bonusSockets??0;return{uid:`item-${t.seed}-${e.int(1e6)}`,baseId:i.id,name:o.name,rarity:"mythic",slot:i.slot,ilvl:o.ilvl,affixes:a,unique:{id:o.id,flavor:o.flavor},...i.baseDamage!==void 0?{baseDamage:i.baseDamage}:{},...i.baseArmor!==void 0?{baseArmor:i.baseArmor}:{},...r>0?{sockets:new Array(r).fill(null)}:{}}}function Fn(e,t){const n=fr.uniques.filter(c=>c.ilvl<=t.monsterLevel);if(n.length===0)return null;const o=n.map(c=>{const d=t.monsterLevel-c.ilvl;return[c,1/(1+d)]}),i=qe(e,o),a=on.bases.find(c=>c.id===i.baseId);if(!a)return null;const r=i.fixedAffixes.map((c,d)=>({id:c.affixId,name:c.affixName,kind:d===0?"prefix":"suffix",modType:c.modType,value:c.value})),l=i.bonusSockets??0;return{uid:`item-${t.seed}-${e.int(1e6)}`,baseId:a.id,name:i.name,rarity:"unique",slot:a.slot,ilvl:i.ilvl,affixes:r,unique:{id:i.id,flavor:i.flavor},...a.baseDamage!==void 0?{baseDamage:a.baseDamage}:{},...a.baseArmor!==void 0?{baseArmor:a.baseArmor}:{},...l>0?{sockets:new Array(l).fill(null)}:{}}}function kr(e,t){const n=on.bases.filter(i=>i.ilvl<=t);if(n.length===0)return null;const o=n.map(i=>{const a=t-i.ilvl;return[i,1/(1+a)]});return qe(e,o)}function $r(e,t){if(zn.gems.length===0)return null;const n=t<=4?{chipped:70,flawed:25,normal:5,flawless:0,perfect:0}:t<=9?{chipped:30,flawed:45,normal:20,flawless:5,perfect:0}:t<=13?{chipped:10,flawed:30,normal:40,flawless:18,perfect:2}:{chipped:5,flawed:15,normal:35,flawless:35,perfect:10},o={ruby:2,sapphire:2,emerald:2,topaz:1,diamond:1},i=zn.gems.map(r=>{const l=n[r.quality]??0,s=o[r.kind]??1;return[r,l*s]});return i.reduce((r,[,l])=>r+l,0)<=0?null:qe(e,i)}function Sr(e,t){const n=br[t];return!n||n.length===0?0:qe(e,n)}function Mo(e,t,n){const o=gr[n],i=e.range(o.prefix[0],o.prefix[1]),a=e.range(o.suffix[0],o.suffix[1]),r=Math.max(1,Math.floor(t.ilvl/5)+1),l=[];return l.push(...Un(e,Bn.prefixes,t.slot,r,i)),l.push(...Un(e,Bn.suffixes,t.slot,r,a)),l}function Un(e,t,n,o,i){const a=t.filter(s=>s.slots.includes(n)&&s.tier<=o),r=[],l=[...a];for(let s=0;s<i&&l.length>0;s++){const c=e.int(l.length),d=l[c];d&&(r.push(d),l.splice(c,1))}return r.map(s=>({id:s.id,name:s.name,kind:s.kind,modType:s.mod.type,value:e.range(s.mod.min,s.mod.max)}))}function Ar(e,t){const n=t.find(a=>a.kind==="prefix"),o=t.find(a=>a.kind==="suffix");let i=e.name;return n&&(i=`${n.name} ${i}`),o&&(i=`${i} ${o.name}`),i}const jn=To;function Ir(e){if(e.length!==3)return{ok:!1,reason:"Imbuing requires exactly 3 items."};if(e.some(c=>c.rarity!=="magic"))return{ok:!1,reason:"All 3 items must be magic."};if(e.some(c=>c.gem))return{ok:!1,reason:"Gems cannot be imbued."};const t=e[0].slot;if(e.some(c=>c.slot!==t))return{ok:!1,reason:"All 3 items must share a slot."};const o=e.map(c=>jn.bases.find(d=>d.id===c.baseId)).filter(c=>!!c).sort((c,d)=>d.ilvl-c.ilvl)[0]??[...jn.bases].filter(c=>c.slot===t).sort((c,d)=>d.ilvl-c.ilvl)[0];if(!o)return{ok:!1,reason:`No base item found for slot ${t}.`};const i=`imbue-${[...e.map(c=>c.uid)].sort().join("|")}`,a=He(i),r=Mo(a,o,"rare"),l=Cr(o,r);return{ok:!0,product:{uid:`item-imbue-${i}-${a.int(1e6)}`,baseId:o.id,name:l,rarity:"rare",slot:o.slot,ilvl:o.ilvl,affixes:r,...o.baseDamage!==void 0?{baseDamage:o.baseDamage}:{},...o.baseArmor!==void 0?{baseArmor:o.baseArmor}:{}}}}function Er(e,t,n){if(!e.sockets||e.sockets.length===0)return{ok:!1,reason:"This item has no sockets."};const o=n!==void 0?n:e.sockets.findIndex(r=>r===null);if(o<0||o>=e.sockets.length)return{ok:!1,reason:"No empty socket."};if(e.sockets[o]!==null)return{ok:!1,reason:"Socket is already filled."};const i=[...e.sockets];return i[o]=t,{ok:!0,item:{...e,sockets:i}}}function Cr(e,t){const n=t.find(a=>a.kind==="prefix"),o=t.find(a=>a.kind==="suffix");let i=e.name;return n&&(i=`${n.name} ${i}`),o&&(i=`${i} ${o.name}`),i}function Po(e,t,n){let o=e,i=t,a=0;for(const r of Object.values(n))if(r){r.baseDamage&&(o+=r.baseDamage),r.baseArmor&&(a+=r.baseArmor);for(const l of r.affixes)switch(l.modType){case"atk_flat":o+=l.value;break;case"hp_flat":i+=l.value;break;case"armor_flat":a+=l.value;break}if(r.sockets){for(const l of r.sockets)if(l)switch(l.modType){case"atk_flat":o+=l.value;break;case"hp_flat":i+=l.value;break;case"armor_flat":a+=l.value;break}}}return{atk:o,maxHp:i,armor:a}}function Tr(e,t){const n=e[t.slot];return e[t.slot]=t,n}function Mr(e,t){const n=e[t];return delete e[t],n}const an=10,rn=4;function Pr(){return{w:an,h:rn,slots:[]}}function No(e){const t=Array.from({length:e.h},()=>Array.from({length:e.w},()=>!1));for(const n of e.slots)for(let o=0;o<n.h;o++)for(let i=0;i<n.w;i++){const a=t[n.y+o];a&&(a[n.x+i]=!0)}return t}function Do(e,t,n,o,i,a,r){if(t<0||n<0||t+o>a||n+i>r)return!1;for(let l=0;l<i;l++)for(let s=0;s<o;s++){const c=e[n+l];if(!c||c[t+s])return!1}return!0}function Oo(e){return{w:1,h:1}}function Re(e,t){const{w:n,h:o}=Oo(),i=No(e);for(let a=0;a<=e.h-o;a++)for(let r=0;r<=e.w-n;r++)if(Do(i,r,a,n,o,e.w,e.h)){const l={item:t,x:r,y:a,w:n,h:o};return e.slots.push(l),l}return null}function Le(e,t){const n=e.slots.findIndex(i=>i.item.uid===t);if(n<0)return;const o=e.slots[n];return e.slots.splice(n,1),o}function Be(e,t){const{w:n,h:o}=Oo(),i=No(e);for(let a=0;a<=e.h-o;a++)for(let r=0;r<=e.w-n;r++)if(Do(i,r,a,n,o,e.w,e.h))return!0;return!1}const ze={common:13157039,magic:7245769,rare:13087354,unique:12094010,mythic:12077626},Nr=new en({fontFamily:"ui-monospace, monospace",fontSize:11,fontWeight:"bold",fill:16777215,stroke:{color:1710100,width:3}});function ie(e,t,n,o){const i=new O;i.label=`groundItem:${n.uid}`;const{sx:a,sy:r}=V(o.tx,o.ty);i.position.set(a,r),i.zIndex=ge(o.tx,o.ty)+.4;const l=ze[n.rarity],s=new H;Dr(s,l);const c=new xo({text:n.name,style:{...Nr,fill:l}});c.anchor.set(.5,1),c.position.set(0,-h/2-4),i.addChild(s,c),e.addChild(i);let d=0;const u=p=>{d+=p.deltaMS;const m=.92+.08*Math.sin(d/280);s.scale.set(m,m),s.alpha=.7+.3*Math.sin(d/280)};return t.add(u),{item:n,tile:o,node:i,destroy(){t.remove(u),i.destroy({children:!0})}}}function Dr(e,t){e.poly([{x:0,y:-h/2+4},{x:M/2-8,y:0},{x:0,y:h/2-4},{x:-M/2+8,y:0}]),e.fill({color:t,alpha:.55}),e.stroke({color:t,width:2,alpha:.95})}const Vn="item-tooltip",Nt={ruby:"#c44a2a",sapphire:"#3a6ec9",emerald:"#3aa75a",topaz:"#c8a64a",diamond:"#dceaf0"};function Dt(e){switch(e){case"atk_flat":return"Atk";case"hp_flat":return"Max HP";case"armor_flat":return"Armor"}}function Or(e){let t=e.querySelector("#"+Vn);t||(t=document.createElement("div"),t.id=Vn,t.style.cssText=`
      position: absolute;
      pointer-events: none;
      max-width: 280px;
      padding: 8px 10px;
      background: rgba(10, 10, 12, 0.94);
      border: 1px solid rgba(72, 68, 60, 0.9);
      border-radius: 3px;
      font-family: ui-monospace, monospace;
      font-size: 12px;
      color: #d8d2bf;
      line-height: 1.4;
      display: none;
      z-index: 20;
    `,e.appendChild(t));function n(o){if(o.gem){const r=Nt[o.gem.kind];return[`<div style="color: ${r}; font-weight: bold;">${ne(o.gem.name)}</div>`,`<div style="opacity: 0.7;">gem &middot; ${ne(o.gem.quality)}</div>`,`<div style="color: ${r};">+${o.gem.value} ${Dt(o.gem.modType)} when socketed</div>`].join("")}if(o.sigil){const r=o.sigil.tier,l=r>=10?"#c44a2a":r>=5?"#c8a64a":"#c7b27a";return[`<div style="color: ${l}; font-weight: bold;">${ne(o.name)}</div>`,`<div style="opacity: 0.7;">sigil &middot; tier ${r}</div>`,`<div style="color: ${l}; font-size: 11px;">Consume at the Wyrdkeeper to enter the Echo.</div>`].join("")}const a=[`<div style="color: ${"#"+ze[o.rarity].toString(16).padStart(6,"0")}; font-weight: bold;">${ne(o.name)}</div>`,`<div style="opacity: 0.7;">${o.rarity} &middot; ilvl ${o.ilvl} &middot; ${o.slot}</div>`];o.baseDamage!==void 0&&a.push(`<div>Damage: ${o.baseDamage}</div>`),o.baseArmor!==void 0&&a.push(`<div>Armor: ${o.baseArmor}</div>`);for(const r of o.affixes)a.push(`<div style="color: #6e8fc9;">+${r.value} ${Dt(r.modType)} (${ne(r.name)})</div>`);if(o.sockets&&o.sockets.length>0){const r=o.sockets.map(l=>l?`<span style="color:${Nt[l.kind]};" title="${ne(l.name)}">&#x25C6;</span>`:'<span style="opacity:0.45;">&#x25CB;</span>').join(" ");a.push(`<div style="margin-top:4px; font-size:13px;">Sockets: ${r}</div>`);for(const l of o.sockets)l&&a.push(`<div style="color: ${Nt[l.kind]}; font-size: 11px; opacity: 0.9;">&nbsp;&nbsp;+${l.value} ${Dt(l.modType)} (${ne(l.name)})</div>`)}return o.unique&&a.push(`<div style="margin-top: 6px; font-style: italic; opacity: 0.75; font-size: 11px;">${ne(o.unique.flavor)}</div>`),a.join("")}return{showFor(o,i,a,r){let l=n(o);i&&i.uid!==o.uid&&(l+='<hr style="border:none; border-top:1px dashed rgba(72,68,60,0.7); margin: 6px 0;">',l+='<div style="opacity:0.7; font-size: 11px; margin-bottom: 4px;">Currently equipped:</div>',l+=n(i)),t.innerHTML=l,t.style.display="block",this.move(a,r)},move(o,i){t.style.left=`${o+14}px`,t.style.top=`${i+14}px`},hide(){t.style.display="none"},destroy(){t?.remove()}}}function ne(e){return e.replace(/[&<>"']/g,t=>{switch(t){case"&":return"&amp;";case"<":return"&lt;";case">":return"&gt;";case'"':return"&quot;";case"'":return"&#39;";default:return t}})}const N="wyrdloom:state-changed",_={inventory:null,equipment:{},derived:{atk:0,maxHp:0,armor:0},baseMaxHp:0,baseAtk:0,hotbar:[null,null,null,null],quests:null,zoneId:null,classId:null,resource:0,resourceMax:0};function Hr(){window.dispatchEvent(new CustomEvent(N))}const Ho="wyrdloom:intent-equip",qo="wyrdloom:intent-unequip",Ro="wyrdloom:intent-drop",Lo="wyrdloom:intent-imbue",Bo="wyrdloom:intent-socket",zo="wyrdloom:intent-echo-enter";/**
 * @license
 * Copyright 2019 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const st=globalThis,sn=st.ShadowRoot&&(st.ShadyCSS===void 0||st.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,ln=Symbol(),Gn=new WeakMap;let Fo=class{constructor(t,n,o){if(this._$cssResult$=!0,o!==ln)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=t,this.t=n}get styleSheet(){let t=this.o;const n=this.t;if(sn&&t===void 0){const o=n!==void 0&&n.length===1;o&&(t=Gn.get(n)),t===void 0&&((this.o=t=new CSSStyleSheet).replaceSync(this.cssText),o&&Gn.set(n,t))}return t}toString(){return this.cssText}};const Ft=e=>new Fo(typeof e=="string"?e:e+"",void 0,ln),B=(e,...t)=>{const n=e.length===1?e[0]:t.reduce((o,i,a)=>o+(r=>{if(r._$cssResult$===!0)return r.cssText;if(typeof r=="number")return r;throw Error("Value passed to 'css' function must be a 'css' function result: "+r+". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.")})(i)+e[a+1],e[0]);return new Fo(n,e,ln)},qr=(e,t)=>{if(sn)e.adoptedStyleSheets=t.map(n=>n instanceof CSSStyleSheet?n:n.styleSheet);else for(const n of t){const o=document.createElement("style"),i=st.litNonce;i!==void 0&&o.setAttribute("nonce",i),o.textContent=n.cssText,e.appendChild(o)}},Zn=sn?e=>e:e=>e instanceof CSSStyleSheet?(t=>{let n="";for(const o of t.cssRules)n+=o.cssText;return Ft(n)})(e):e;/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const{is:Rr,defineProperty:Lr,getOwnPropertyDescriptor:Br,getOwnPropertyNames:zr,getOwnPropertySymbols:Fr,getPrototypeOf:Ur}=Object,_t=globalThis,Xn=_t.trustedTypes,jr=Xn?Xn.emptyScript:"",Vr=_t.reactiveElementPolyfillSupport,Te=(e,t)=>e,ct={toAttribute(e,t){switch(t){case Boolean:e=e?jr:null;break;case Object:case Array:e=e==null?e:JSON.stringify(e)}return e},fromAttribute(e,t){let n=e;switch(t){case Boolean:n=e!==null;break;case Number:n=e===null?null:Number(e);break;case Object:case Array:try{n=JSON.parse(e)}catch{n=null}}return n}},cn=(e,t)=>!Rr(e,t),Kn={attribute:!0,type:String,converter:ct,reflect:!1,useDefault:!1,hasChanged:cn};Symbol.metadata??=Symbol("metadata"),_t.litPropertyMetadata??=new WeakMap;let fe=class extends HTMLElement{static addInitializer(t){this._$Ei(),(this.l??=[]).push(t)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(t,n=Kn){if(n.state&&(n.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(t)&&((n=Object.create(n)).wrapped=!0),this.elementProperties.set(t,n),!n.noAccessor){const o=Symbol(),i=this.getPropertyDescriptor(t,o,n);i!==void 0&&Lr(this.prototype,t,i)}}static getPropertyDescriptor(t,n,o){const{get:i,set:a}=Br(this.prototype,t)??{get(){return this[n]},set(r){this[n]=r}};return{get:i,set(r){const l=i?.call(this);a?.call(this,r),this.requestUpdate(t,l,o)},configurable:!0,enumerable:!0}}static getPropertyOptions(t){return this.elementProperties.get(t)??Kn}static _$Ei(){if(this.hasOwnProperty(Te("elementProperties")))return;const t=Ur(this);t.finalize(),t.l!==void 0&&(this.l=[...t.l]),this.elementProperties=new Map(t.elementProperties)}static finalize(){if(this.hasOwnProperty(Te("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(Te("properties"))){const n=this.properties,o=[...zr(n),...Fr(n)];for(const i of o)this.createProperty(i,n[i])}const t=this[Symbol.metadata];if(t!==null){const n=litPropertyMetadata.get(t);if(n!==void 0)for(const[o,i]of n)this.elementProperties.set(o,i)}this._$Eh=new Map;for(const[n,o]of this.elementProperties){const i=this._$Eu(n,o);i!==void 0&&this._$Eh.set(i,n)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(t){const n=[];if(Array.isArray(t)){const o=new Set(t.flat(1/0).reverse());for(const i of o)n.unshift(Zn(i))}else t!==void 0&&n.push(Zn(t));return n}static _$Eu(t,n){const o=n.attribute;return o===!1?void 0:typeof o=="string"?o:typeof t=="string"?t.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise(t=>this.enableUpdating=t),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach(t=>t(this))}addController(t){(this._$EO??=new Set).add(t),this.renderRoot!==void 0&&this.isConnected&&t.hostConnected?.()}removeController(t){this._$EO?.delete(t)}_$E_(){const t=new Map,n=this.constructor.elementProperties;for(const o of n.keys())this.hasOwnProperty(o)&&(t.set(o,this[o]),delete this[o]);t.size>0&&(this._$Ep=t)}createRenderRoot(){const t=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return qr(t,this.constructor.elementStyles),t}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach(t=>t.hostConnected?.())}enableUpdating(t){}disconnectedCallback(){this._$EO?.forEach(t=>t.hostDisconnected?.())}attributeChangedCallback(t,n,o){this._$AK(t,o)}_$ET(t,n){const o=this.constructor.elementProperties.get(t),i=this.constructor._$Eu(t,o);if(i!==void 0&&o.reflect===!0){const a=(o.converter?.toAttribute!==void 0?o.converter:ct).toAttribute(n,o.type);this._$Em=t,a==null?this.removeAttribute(i):this.setAttribute(i,a),this._$Em=null}}_$AK(t,n){const o=this.constructor,i=o._$Eh.get(t);if(i!==void 0&&this._$Em!==i){const a=o.getPropertyOptions(i),r=typeof a.converter=="function"?{fromAttribute:a.converter}:a.converter?.fromAttribute!==void 0?a.converter:ct;this._$Em=i;const l=r.fromAttribute(n,a.type);this[i]=l??this._$Ej?.get(i)??l,this._$Em=null}}requestUpdate(t,n,o,i=!1,a){if(t!==void 0){const r=this.constructor;if(i===!1&&(a=this[t]),o??=r.getPropertyOptions(t),!((o.hasChanged??cn)(a,n)||o.useDefault&&o.reflect&&a===this._$Ej?.get(t)&&!this.hasAttribute(r._$Eu(t,o))))return;this.C(t,n,o)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(t,n,{useDefault:o,reflect:i,wrapped:a},r){o&&!(this._$Ej??=new Map).has(t)&&(this._$Ej.set(t,r??n??this[t]),a!==!0||r!==void 0)||(this._$AL.has(t)||(this.hasUpdated||o||(n=void 0),this._$AL.set(t,n)),i===!0&&this._$Em!==t&&(this._$Eq??=new Set).add(t))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(n){Promise.reject(n)}const t=this.scheduleUpdate();return t!=null&&await t,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(const[i,a]of this._$Ep)this[i]=a;this._$Ep=void 0}const o=this.constructor.elementProperties;if(o.size>0)for(const[i,a]of o){const{wrapped:r}=a,l=this[i];r!==!0||this._$AL.has(i)||l===void 0||this.C(i,void 0,a,l)}}let t=!1;const n=this._$AL;try{t=this.shouldUpdate(n),t?(this.willUpdate(n),this._$EO?.forEach(o=>o.hostUpdate?.()),this.update(n)):this._$EM()}catch(o){throw t=!1,this._$EM(),o}t&&this._$AE(n)}willUpdate(t){}_$AE(t){this._$EO?.forEach(n=>n.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(t)),this.updated(t)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(t){return!0}update(t){this._$Eq&&=this._$Eq.forEach(n=>this._$ET(n,this[n])),this._$EM()}updated(t){}firstUpdated(t){}};fe.elementStyles=[],fe.shadowRootOptions={mode:"open"},fe[Te("elementProperties")]=new Map,fe[Te("finalized")]=new Map,Vr?.({ReactiveElement:fe}),(_t.reactiveElementVersions??=[]).push("2.1.2");/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const dn=globalThis,Yn=e=>e,dt=dn.trustedTypes,Qn=dt?dt.createPolicy("lit-html",{createHTML:e=>e}):void 0,Uo="$lit$",oe=`lit$${Math.random().toFixed(9).slice(2)}$`,jo="?"+oe,Gr=`<${jo}>`,pe=document,Me=()=>pe.createComment(""),Pe=e=>e===null||typeof e!="object"&&typeof e!="function",un=Array.isArray,Zr=e=>un(e)||typeof e?.[Symbol.iterator]=="function",Ot=`[ 	
\f\r]`,$e=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,Jn=/-->/g,Wn=/>/g,se=RegExp(`>|${Ot}(?:([^\\s"'>=/]+)(${Ot}*=${Ot}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),eo=/'/g,to=/"/g,Vo=/^(?:script|style|textarea|title)$/i,Xr=e=>(t,...n)=>({_$litType$:e,strings:t,values:n}),g=Xr(1),be=Symbol.for("lit-noChange"),C=Symbol.for("lit-nothing"),no=new WeakMap,de=pe.createTreeWalker(pe,129);function Go(e,t){if(!un(e)||!e.hasOwnProperty("raw"))throw Error("invalid template strings array");return Qn!==void 0?Qn.createHTML(t):t}const Kr=(e,t)=>{const n=e.length-1,o=[];let i,a=t===2?"<svg>":t===3?"<math>":"",r=$e;for(let l=0;l<n;l++){const s=e[l];let c,d,u=-1,p=0;for(;p<s.length&&(r.lastIndex=p,d=r.exec(s),d!==null);)p=r.lastIndex,r===$e?d[1]==="!--"?r=Jn:d[1]!==void 0?r=Wn:d[2]!==void 0?(Vo.test(d[2])&&(i=RegExp("</"+d[2],"g")),r=se):d[3]!==void 0&&(r=se):r===se?d[0]===">"?(r=i??$e,u=-1):d[1]===void 0?u=-2:(u=r.lastIndex-d[2].length,c=d[1],r=d[3]===void 0?se:d[3]==='"'?to:eo):r===to||r===eo?r=se:r===Jn||r===Wn?r=$e:(r=se,i=void 0);const m=r===se&&e[l+1].startsWith("/>")?" ":"";a+=r===$e?s+Gr:u>=0?(o.push(c),s.slice(0,u)+Uo+s.slice(u)+oe+m):s+oe+(u===-2?l:m)}return[Go(e,a+(e[n]||"<?>")+(t===2?"</svg>":t===3?"</math>":"")),o]};class Ne{constructor({strings:t,_$litType$:n},o){let i;this.parts=[];let a=0,r=0;const l=t.length-1,s=this.parts,[c,d]=Kr(t,n);if(this.el=Ne.createElement(c,o),de.currentNode=this.el.content,n===2||n===3){const u=this.el.content.firstChild;u.replaceWith(...u.childNodes)}for(;(i=de.nextNode())!==null&&s.length<l;){if(i.nodeType===1){if(i.hasAttributes())for(const u of i.getAttributeNames())if(u.endsWith(Uo)){const p=d[r++],m=i.getAttribute(u).split(oe),x=/([.?@])?(.*)/.exec(p);s.push({type:1,index:a,name:x[2],strings:m,ctor:x[1]==="."?Qr:x[1]==="?"?Jr:x[1]==="@"?Wr:kt}),i.removeAttribute(u)}else u.startsWith(oe)&&(s.push({type:6,index:a}),i.removeAttribute(u));if(Vo.test(i.tagName)){const u=i.textContent.split(oe),p=u.length-1;if(p>0){i.textContent=dt?dt.emptyScript:"";for(let m=0;m<p;m++)i.append(u[m],Me()),de.nextNode(),s.push({type:2,index:++a});i.append(u[p],Me())}}}else if(i.nodeType===8)if(i.data===jo)s.push({type:2,index:a});else{let u=-1;for(;(u=i.data.indexOf(oe,u+1))!==-1;)s.push({type:7,index:a}),u+=oe.length-1}a++}}static createElement(t,n){const o=pe.createElement("template");return o.innerHTML=t,o}}function ve(e,t,n=e,o){if(t===be)return t;let i=o!==void 0?n._$Co?.[o]:n._$Cl;const a=Pe(t)?void 0:t._$litDirective$;return i?.constructor!==a&&(i?._$AO?.(!1),a===void 0?i=void 0:(i=new a(e),i._$AT(e,n,o)),o!==void 0?(n._$Co??=[])[o]=i:n._$Cl=i),i!==void 0&&(t=ve(e,i._$AS(e,t.values),i,o)),t}class Yr{constructor(t,n){this._$AV=[],this._$AN=void 0,this._$AD=t,this._$AM=n}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(t){const{el:{content:n},parts:o}=this._$AD,i=(t?.creationScope??pe).importNode(n,!0);de.currentNode=i;let a=de.nextNode(),r=0,l=0,s=o[0];for(;s!==void 0;){if(r===s.index){let c;s.type===2?c=new Fe(a,a.nextSibling,this,t):s.type===1?c=new s.ctor(a,s.name,s.strings,this,t):s.type===6&&(c=new es(a,this,t)),this._$AV.push(c),s=o[++l]}r!==s?.index&&(a=de.nextNode(),r++)}return de.currentNode=pe,i}p(t){let n=0;for(const o of this._$AV)o!==void 0&&(o.strings!==void 0?(o._$AI(t,o,n),n+=o.strings.length-2):o._$AI(t[n])),n++}}class Fe{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(t,n,o,i){this.type=2,this._$AH=C,this._$AN=void 0,this._$AA=t,this._$AB=n,this._$AM=o,this.options=i,this._$Cv=i?.isConnected??!0}get parentNode(){let t=this._$AA.parentNode;const n=this._$AM;return n!==void 0&&t?.nodeType===11&&(t=n.parentNode),t}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(t,n=this){t=ve(this,t,n),Pe(t)?t===C||t==null||t===""?(this._$AH!==C&&this._$AR(),this._$AH=C):t!==this._$AH&&t!==be&&this._(t):t._$litType$!==void 0?this.$(t):t.nodeType!==void 0?this.T(t):Zr(t)?this.k(t):this._(t)}O(t){return this._$AA.parentNode.insertBefore(t,this._$AB)}T(t){this._$AH!==t&&(this._$AR(),this._$AH=this.O(t))}_(t){this._$AH!==C&&Pe(this._$AH)?this._$AA.nextSibling.data=t:this.T(pe.createTextNode(t)),this._$AH=t}$(t){const{values:n,_$litType$:o}=t,i=typeof o=="number"?this._$AC(t):(o.el===void 0&&(o.el=Ne.createElement(Go(o.h,o.h[0]),this.options)),o);if(this._$AH?._$AD===i)this._$AH.p(n);else{const a=new Yr(i,this),r=a.u(this.options);a.p(n),this.T(r),this._$AH=a}}_$AC(t){let n=no.get(t.strings);return n===void 0&&no.set(t.strings,n=new Ne(t)),n}k(t){un(this._$AH)||(this._$AH=[],this._$AR());const n=this._$AH;let o,i=0;for(const a of t)i===n.length?n.push(o=new Fe(this.O(Me()),this.O(Me()),this,this.options)):o=n[i],o._$AI(a),i++;i<n.length&&(this._$AR(o&&o._$AB.nextSibling,i),n.length=i)}_$AR(t=this._$AA.nextSibling,n){for(this._$AP?.(!1,!0,n);t!==this._$AB;){const o=Yn(t).nextSibling;Yn(t).remove(),t=o}}setConnected(t){this._$AM===void 0&&(this._$Cv=t,this._$AP?.(t))}}let kt=class{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(t,n,o,i,a){this.type=1,this._$AH=C,this._$AN=void 0,this.element=t,this.name=n,this._$AM=i,this.options=a,o.length>2||o[0]!==""||o[1]!==""?(this._$AH=Array(o.length-1).fill(new String),this.strings=o):this._$AH=C}_$AI(t,n=this,o,i){const a=this.strings;let r=!1;if(a===void 0)t=ve(this,t,n,0),r=!Pe(t)||t!==this._$AH&&t!==be,r&&(this._$AH=t);else{const l=t;let s,c;for(t=a[0],s=0;s<a.length-1;s++)c=ve(this,l[o+s],n,s),c===be&&(c=this._$AH[s]),r||=!Pe(c)||c!==this._$AH[s],c===C?t=C:t!==C&&(t+=(c??"")+a[s+1]),this._$AH[s]=c}r&&!i&&this.j(t)}j(t){t===C?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,t??"")}};class Qr extends kt{constructor(){super(...arguments),this.type=3}j(t){this.element[this.name]=t===C?void 0:t}}class Jr extends kt{constructor(){super(...arguments),this.type=4}j(t){this.element.toggleAttribute(this.name,!!t&&t!==C)}}class Wr extends kt{constructor(t,n,o,i,a){super(t,n,o,i,a),this.type=5}_$AI(t,n=this){if((t=ve(this,t,n,0)??C)===be)return;const o=this._$AH,i=t===C&&o!==C||t.capture!==o.capture||t.once!==o.once||t.passive!==o.passive,a=t!==C&&(o===C||i);i&&this.element.removeEventListener(this.name,this,o),a&&this.element.addEventListener(this.name,this,t),this._$AH=t}handleEvent(t){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,t):this._$AH.handleEvent(t)}}class es{constructor(t,n,o){this.element=t,this.type=6,this._$AN=void 0,this._$AM=n,this.options=o}get _$AU(){return this._$AM._$AU}_$AI(t){ve(this,t)}}const ts=dn.litHtmlPolyfillSupport;ts?.(Ne,Fe),(dn.litHtmlVersions??=[]).push("3.3.3");const ns=(e,t,n)=>{const o=n?.renderBefore??t;let i=o._$litPart$;if(i===void 0){const a=n?.renderBefore??null;o._$litPart$=i=new Fe(t.insertBefore(Me(),a),a,void 0,n??{})}return i._$AI(e),i};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const pn=globalThis;class j extends fe{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){const t=super.createRenderRoot();return this.renderOptions.renderBefore??=t.firstChild,t}update(t){const n=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(t),this._$Do=ns(n,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return be}}j._$litElement$=!0,j.finalized=!0,pn.litElementHydrateSupport?.({LitElement:j});const os=pn.litElementPolyfillSupport;os?.({LitElement:j});(pn.litElementVersions??=[]).push("4.2.2");/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const F=e=>(t,n)=>{n!==void 0?n.addInitializer(()=>{customElements.define(e,t)}):customElements.define(e,t)};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const is={attribute:!0,type:String,converter:ct,reflect:!1,hasChanged:cn},as=(e=is,t,n)=>{const{kind:o,metadata:i}=n;let a=globalThis.litPropertyMetadata.get(i);if(a===void 0&&globalThis.litPropertyMetadata.set(i,a=new Map),o==="setter"&&((e=Object.create(e)).wrapped=!0),a.set(n.name,e),o==="accessor"){const{name:r}=n;return{set(l){const s=t.get.call(this);t.set.call(this,l),this.requestUpdate(r,s,e,!0,l)},init(l){return l!==void 0&&this.C(r,void 0,e,l),l}}}if(o==="setter"){const{name:r}=n;return function(l){const s=this[r];t.call(this,l),this.requestUpdate(r,s,e,!0,l)}}throw Error("Unsupported decorator location: "+o)};function Zo(e){return(t,n)=>typeof n=="object"?as(e,t,n):((o,i,a)=>{const r=i.hasOwnProperty(a);return i.constructor.createProperty(a,o),r?Object.getOwnPropertyDescriptor(i,a):void 0})(e,t,n)}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */function S(e){return Zo({...e,state:!0,attribute:!1})}var rs=Object.defineProperty,ss=(e,t,n,o)=>{for(var i=void 0,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=r(t,n,i)||i);return i&&rs(t,n,i),i};const Ut="wyrdloom:panel-toggle";function T(e){window.dispatchEvent(new CustomEvent(Ut,{detail:e}))}class q extends j{constructor(){super(...arguments),this.open=!1,this._onToggle=t=>{const n=t.detail;!n||n.id!==this.panelId||(typeof n.open=="boolean"?this.open=n.open:this.open=!this.open)}}static{this.styles=B`
    :host {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      pointer-events: auto;
      background: rgba(10, 10, 12, 0.94);
      border: 1px solid #4a463d;
      border-radius: 6px;
      box-shadow: 0 4px 24px rgba(0, 0, 0, 0.6);
      color: #d8d2bf;
      font-family: system-ui, sans-serif;
      padding: 16px 20px;
      min-width: 360px;
      display: none;
    }
    @media (max-width: 580px) {
      :host { min-width: 0 !important; box-sizing: border-box; width: calc(100vw - 20px);
        max-height: calc(100% - 36px); overflow: auto; padding: 12px; z-index: 20; }
      .panel-close { min-width: 44px; min-height: 44px; }
    }
    :host([open]) {
      display: block;
    }
    .panel-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #4a463d;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .panel-title {
      font-size: 14px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      opacity: 0.85;
    }
    .panel-close {
      background: transparent;
      color: #c8c2af;
      border: 1px solid #4a463d;
      border-radius: 3px;
      cursor: pointer;
      width: 22px;
      height: 22px;
      line-height: 18px;
      padding: 0;
      font-family: inherit;
    }
    .panel-close:hover {
      background: #2c2a26;
    }
  `}connectedCallback(){super.connectedCallback(),window.addEventListener(Ut,this._onToggle)}disconnectedCallback(){window.removeEventListener(Ut,this._onToggle),super.disconnectedCallback()}close(){this.open=!1}updated(t){t.has("open")&&this.open}render(){return g`
      <div class="panel-header">
        <span class="panel-title">${this.panelTitle}</span>
        <button
          class="panel-close"
          aria-label="Close"
          @click=${()=>this.close()}
        >×</button>
      </div>
      ${this.renderBody()}
    `}}ss([Zo({type:Boolean,reflect:!0})],q.prototype,"open");var ls=Object.defineProperty,cs=Object.getOwnPropertyDescriptor,Xo=(e,t,n,o)=>{for(var i=o>1?void 0:o?cs(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&ls(t,n,i),i};const fn="wyrdloom:skill-trigger";let ut=class extends j{constructor(){super(...arguments),this._tick=0,this._onStateChanged=()=>{this._tick++}}connectedCallback(){super.connectedCallback(),window.addEventListener(N,this._onStateChanged)}disconnectedCallback(){window.removeEventListener(N,this._onStateChanged),super.disconnectedCallback()}_onSlotClick(e){const t=_.hotbar[e];if(t){window.dispatchEvent(new CustomEvent(fn,{detail:{slot:e,skillId:t.skillId}}));return}jt.value=e,T({id:"bind",open:!0})}_onSlotRightClick(e,t){e.preventDefault(),Ko(t,null)}render(){const e=[];for(let t=0;t<4;t++){const n=_.hotbar[t];e.push(g`
        <div
          class="slot"
          data-testid="hotbar-${t}"
          @click=${()=>this._onSlotClick(t)}
          @contextmenu=${o=>this._onSlotRightClick(o,t)}
          title=${n?`${n.label} (key ${t+1})`:`Empty — click to bind (key ${t+1})`}
        >
          ${n?g`<span data-testid="hotbar-${t}-icon">${n.label}</span>`:g`<span class="empty">—</span>`}
          <span class="key">${t+1}</span>
        </div>
      `)}return g`${e}`}};ut.styles=B`
    :host {
      position: absolute;
      bottom: 16px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      gap: 6px;
      pointer-events: auto;
      background: rgba(10, 10, 12, 0.85);
      bottom: max(16px, env(safe-area-inset-bottom));
      border: 1px solid #4a463d;
      border-radius: 4px;
      padding: 4px;
    }
    .slot {
      width: 44px;
      height: 44px;
      background: #0e0d0c;
      border: 1px solid #2c2a26;
      border-radius: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      position: relative;
      color: #d8d2bf;
      font-size: 22px;
    }
    .slot:hover {
      outline: 1px solid #c7b27a;
      outline-offset: -1px;
    }
    .key {
      position: absolute;
      bottom: 2px;
      right: 4px;
      font-size: 10px;
      opacity: 0.55;
      font-family: ui-monospace, monospace;
    }
    .empty {
      opacity: 0.45;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
    }
  `;Xo([S()],ut.prototype,"_tick",2);ut=Xo([F("wyrd-hotbar")],ut);const jt={value:null};function Ko(e,t){const n=[..._.hotbar];n[e]=t,_.hotbar=n,window.dispatchEvent(new CustomEvent(N))}const ds=[{id:"q-intro-descend",title:"Whispers from below",summary:"The catacombs below Whitestone are stirring. Step through the doorway in the southern courtyard.",objective:{kind:"enter_zone",zone:"catacombs",count:1},reward:"200 XP (when XP arrives in v0.7.0)",act:1,main:!0,order:0},{id:"q-act1-bones",title:"Sweep the chambers",summary:"Slay 3 of the wandering catacombs dead to thin them before the bishop arrives.",objective:{kind:"kill_count",zone:"catacombs",count:3},reward:"Magic-tier item",act:1,main:!0,order:1},{id:"q-act1-relic",title:"The Wyrd-knot relic",summary:"Recover any rare-tier item from the catacombs and bring it back to Whitestone.",objective:{kind:"rare_pickup",count:1},reward:"Rare-tier weapon",act:1,main:!0,order:2},{id:"q-act1-bishop",title:"Hollow Bishop",summary:"Reach the boss room and end the Hollow Bishop. The way to Frostmoor opens with their fall.",objective:{kind:"boss_kill",bossId:"hollow-bishop",count:1},reward:"Unique-tier mythic shard (Act II key)",act:1,main:!0,order:3},{id:"q-act2-vyl",title:"Worm-Mother Vyl",summary:"Descend the Frostvein caves and slay Vyl, mother of the ice-worms. Her death ends the corruption that drives them surface-ward.",objective:{kind:"boss_kill",bossId:"worm-mother",count:1},reward:"Unique-tier ice-shard (Act III key)",act:2,main:!0,order:4},{id:"q-act3-pact",title:"The Pact-Bearer",summary:"The west gate of Whitestone burns where the ruins of the old keep still hold their covenant. Pass through Cinderfall and end the Pact-Bearer where their oath was sworn.",objective:{kind:"boss_kill",bossId:"pact-bearer",count:1},reward:"The covenant breaks. The world remembers.",act:3,main:!0,order:5}],us={quests:ds},Ue=us;function Yo(){return Ue.quests}function ps(e){return Ue.quests.find(t=>t.id===e)}function fs(){const e=Ue.quests.find(n=>n.main&&n.order===0),t={};return e&&(t[e.id]={id:e.id,status:"active",current:0}),{progress:t}}function $t(e,t){const n=[];for(const o of Ue.quests){const i=e.progress[o.id];!i||i.status!=="active"||t(o)&&(i.current=Math.min(o.objective.count,i.current+1),i.current>=o.objective.count&&(i.status="completed",n.push(o.id)))}return n}function hs(e,t){return $t(e,n=>n.objective.kind==="enter_zone"&&n.objective.zone===t)}function ms(e,t){return $t(e,n=>n.objective.kind==="kill_count"&&n.objective.zone===t)}function ys(e,t){return $t(e,n=>n.objective.kind==="boss_kill"&&n.objective.bossId===t)}function xs(e){return $t(e,t=>t.objective.kind==="rare_pickup")}function pt(e,t){const n=ps(t);if(!n||!n.main)return null;const o=Ue.quests.filter(i=>i.main&&i.act===n.act&&i.order===n.order+1).at(0);return!o||e.progress[o.id]?.status==="active"?null:(e.progress[o.id]={id:o.id,status:"active",current:0},o.id)}var gs=Object.defineProperty,bs=Object.getOwnPropertyDescriptor,hn=(e,t,n,o)=>{for(var i=o>1?void 0:o?bs(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&gs(t,n,i),i};const Vt="wyrdloom:quest-toggle";let De=class extends j{constructor(){super(...arguments),this._expanded=!1,this._tick=0,this._onStateChanged=()=>{this._tick++},this._onToggle=()=>{this._expanded=!this._expanded,this._expanded?this.setAttribute("open",""):this.removeAttribute("open")}}connectedCallback(){super.connectedCallback(),window.addEventListener(N,this._onStateChanged),window.addEventListener(Vt,this._onToggle)}disconnectedCallback(){window.removeEventListener(N,this._onStateChanged),window.removeEventListener(Vt,this._onToggle),super.disconnectedCallback()}_statusOf(e){return _.quests?.progress[e]?.status??"inactive"}_currentOf(e){return _.quests?.progress[e]?.current??0}render(){const e=Yo(),t=e.filter(o=>this._statusOf(o.id)==="active"),n=e.filter(o=>this._statusOf(o.id)==="completed");if(!this._expanded){const o=t.filter(i=>i.main).sort((i,a)=>i.order-a.order)[0];return g`
        <div class="header"><span>Quest</span><span>Q</span></div>
        ${o?this._renderQuest(o):g`<div class="empty">No active quests.</div>`}
      `}return g`
      <div class="header"><span>Quests · Active</span><span>Q</span></div>
      ${t.length===0?g`<div class="empty">No active quests.</div>`:t.map(o=>this._renderQuest(o))}
      ${n.length>0?g`
            <div class="header" style="margin-top:10px;"><span>Completed</span></div>
            ${n.map(o=>this._renderQuest(o))}
          `:null}
    `}_renderQuest(e){const t=this._statusOf(e.id),n=this._currentOf(e.id),o=e.objective.count,i=o>0?Math.min(100,n/o*100):0;return g`
      <div class="quest" data-testid="quest-${e.id}">
        <div class="title ${t==="completed"?"completed":""}">${e.title}</div>
        <div class="summary">${e.summary}</div>
        <div class="progress">
          <span>${n}/${o}</span>
          <div class="bar"><div class="fill" style="width:${i}%"></div></div>
        </div>
        <div class="reward">Reward: ${e.reward}</div>
      </div>
    `}};De.styles=B`
    :host {
      position: absolute;
      top: 12px;
      right: 220px;
      width: 260px;
      pointer-events: auto;
      font-family: system-ui, sans-serif;
      color: #d8d2bf;
      background: rgba(10, 10, 12, 0.85);
      border: 1px solid #4a463d;
      border-radius: 4px;
      padding: 8px 10px;
      font-size: 12px;
    }
    :host([open]) {
      width: 320px;
    }
    @media (max-width: 620px) {
      :host, :host([open]) { box-sizing: border-box; top: 52px; right: 8px; width: min(170px, 44vw); max-height: 28vh; overflow-y: auto; }
    }
    .header {
      font-size: 11px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      opacity: 0.65;
      margin-bottom: 6px;
      display: flex;
      justify-content: space-between;
    }
    .quest {
      border-top: 1px solid #2c2a26;
      padding: 6px 0;
    }
    .quest:first-of-type {
      border-top: none;
      padding-top: 0;
    }
    .title {
      font-weight: bold;
      margin-bottom: 2px;
    }
    .title.completed {
      text-decoration: line-through;
      opacity: 0.5;
    }
    .summary {
      font-size: 11px;
      opacity: 0.7;
      margin-bottom: 4px;
      line-height: 1.4;
    }
    .progress {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 10px;
      opacity: 0.75;
    }
    .bar {
      flex: 1;
      height: 4px;
      background: #1a1814;
      border: 1px solid #2c2a26;
      overflow: hidden;
    }
    .fill {
      height: 100%;
      background: #6b8a64;
    }
    .reward {
      font-size: 10px;
      opacity: 0.55;
      margin-top: 2px;
    }
    .empty {
      opacity: 0.55;
      font-size: 11px;
    }
  `;hn([S()],De.prototype,"_expanded",2);hn([S()],De.prototype,"_tick",2);De=hn([F("wyrd-questtracker")],De);function vs(e,t,n){return e.doorways.find(o=>o.tx===t&&o.ty===n)}const ft=16,ht=16,oo={tx:8,ty:14},io={tx:14,ty:8},ao={tx:1,ty:8};function ws(){const e=Array.from({length:ht},()=>Array.from({length:ft},()=>"wall"));for(let t=1;t<ht-1;t++)for(let n=1;n<ft-1;n++)e[t][n]="floor";return e}const Ht={x:1,y:1,w:ft-2,h:ht-2};function Qo(){const e=ws();return{id:"whitestone",map:{w:ft,h:ht,tiles:e.map(n=>Object.freeze(n.slice())),rooms:[Ht],entrance:Ht,boss:Ht,seed:"whitestone-hand-authored"},playerEntry:{tx:8,ty:8},doorways:[{tx:oo.tx,ty:oo.ty,target:"catacombs",label:"Catacombs entrance"},{tx:io.tx,ty:io.ty,target:"frostvein",label:"Frostvein caves"},{tx:ao.tx,ty:ao.ty,target:"cinderfall",label:"Cinderfall ruins"}],entryFromZone:{catacombs:{tx:8,ty:13},frostvein:{tx:13,ty:8},cinderfall:{tx:2,ty:8}}}}const _s=[{id:"questboard",kind:"questboard",name:"Quest-board",tile:{tx:8,ty:7}},{id:"imbuer",kind:"imbuer",name:"The Imbuer",tile:{tx:11,ty:10}},{id:"wyrdkeeper",kind:"wyrdkeeper",name:"The Wyrdkeeper",tile:{tx:4,ty:10}}],ks=32,$s=32;function Ss(e){const t=wt({w:ks,h:$s,seed:e}),n=D(t.entrance);return{id:"catacombs",map:t,playerEntry:n,doorways:[{tx:n.tx,ty:n.ty,target:"whitestone",label:"Surface"}],entryFromZone:{whitestone:n}}}const As=32,Is=32;function Es(e){const t=wt({w:As,h:Is,seed:e}),n=D(t.entrance);return{id:"frostvein",map:t,playerEntry:n,doorways:[{tx:n.tx,ty:n.ty,target:"whitestone",label:"Surface"}],entryFromZone:{whitestone:n}}}const Cs=32,Ts=32;function Ms(e){const t=wt({w:Cs,h:Ts,seed:e}),n=D(t.entrance);return{id:"cinderfall",map:t,playerEntry:n,doorways:[{tx:n.tx,ty:n.ty,target:"whitestone",label:"Surface"}],entryFromZone:{whitestone:n}}}const Ps=32,Ns=32;function Ds(e){const t=`echo-t${e.tier}-f${e.floor}`,n=wt({w:Ps,h:Ns,seed:t}),o=D(n.entrance);return{id:"echo",map:n,playerEntry:o,doorways:[{tx:o.tx,ty:o.ty,target:"whitestone",label:"Leave the Echo"}],entryFromZone:{whitestone:o}}}const Gt=(e,t)=>t.some(n=>e instanceof n);let ro,so;function Os(){return ro||(ro=[IDBIndex,IDBObjectStore,IDBCursor,IDBDatabase,IDBTransaction])}function Hs(){return so||(so=["advance","continue","continuePrimaryKey"].map(e=>IDBCursor.prototype[e]))}const Zt=new WeakMap,qt=new WeakMap,St=new WeakMap;function qs(e){const t=new Promise((n,o)=>{const i=()=>{e.removeEventListener("success",a),e.removeEventListener("error",r)},a=()=>{n(ue(e.result)),i()},r=()=>{o(e.error),i()};e.addEventListener("success",a),e.addEventListener("error",r)});return St.set(t,e),t}function Rs(e){if(Zt.has(e))return;const t=new Promise((n,o)=>{const i=()=>{e.removeEventListener("complete",a),e.removeEventListener("error",r),e.removeEventListener("abort",r)},a=()=>{n(),i()},r=()=>{o(e.error||new DOMException("AbortError","AbortError")),i()};e.addEventListener("complete",a),e.addEventListener("error",r),e.addEventListener("abort",r)});Zt.set(e,t)}let Xt={get(e,t,n){if(e instanceof IDBTransaction){if(t==="done")return Zt.get(e);if(t==="store")return n.objectStoreNames[1]?void 0:n.objectStore(n.objectStoreNames[0])}return ue(e[t])},set(e,t,n){return e[t]=n,!0},has(e,t){return e instanceof IDBTransaction&&(t==="done"||t==="store")?!0:t in e}};function Jo(e){Xt=e(Xt)}function Ls(e){return Hs().includes(e)?function(...t){return e.apply(Kt(this),t),ue(this.request)}:function(...t){return ue(e.apply(Kt(this),t))}}function Bs(e){return typeof e=="function"?Ls(e):(e instanceof IDBTransaction&&Rs(e),Gt(e,Os())?new Proxy(e,Xt):e)}function ue(e){if(e instanceof IDBRequest)return qs(e);if(qt.has(e))return qt.get(e);const t=Bs(e);return Object.is(t,e)||(qt.set(e,t),St.set(t,e)),t}const Kt=e=>St.get(e);function zs(e,t,{blocked:n,upgrade:o,blocking:i,terminated:a}={}){const r=indexedDB.open(e,t),l=ue(r);return o&&r.addEventListener("upgradeneeded",s=>{o(ue(r.result),s.oldVersion,s.newVersion,ue(r.transaction),s)}),n&&r.addEventListener("blocked",s=>n(s.oldVersion,s.newVersion,s)),l.then(s=>{a&&s.addEventListener("close",()=>a()),i&&s.addEventListener("versionchange",c=>i(c.oldVersion,c.newVersion,c))}).catch(()=>{}),l}const Fs=["get","getKey","getAll","getAllKeys","count"],Us=["put","add","delete","clear"],Rt={};function lo(e,t){if(!(e instanceof IDBDatabase&&!(t in e)&&typeof t=="string"))return;if(Rt[t])return Rt[t];const n=t.replace(/FromIndex$/,""),o=t!==n,i=Us.includes(n);if(!(n in(o?IDBIndex:IDBObjectStore).prototype)||!(i||Fs.includes(n)))return;const a=async function(r,...l){const s=this.transaction(r,i?"readwrite":"readonly");let c=s.store;return o&&(c=c.index(l.shift())),(await Promise.all([c[n](...l),i&&s.done]))[0]};return Rt[t]=a}Jo(e=>({...e,get:(t,n,o)=>lo(t,n)||e.get(t,n,o),has:(t,n)=>!!lo(t,n)||e.has(t,n)}));const js=["advance","continue","continuePrimaryKey"],co={},Yt=new WeakMap,Wo=new WeakMap,Vs={get(e,t){if(!js.includes(t))return e[t];let n=co[t];return n||(n=co[t]=function(...o){Yt.set(this,Wo.get(this)[t](...o))}),n}};async function*Gs(...e){let t=this;if(t instanceof IDBCursor||(t=await t.openCursor(...e)),!t)return;t=t;const n=new Proxy(t,Vs);for(Wo.set(n,t),St.set(n,Kt(t));t;)yield n,t=await(Yt.get(n)||t.continue()),Yt.delete(n)}function uo(e,t){return t===Symbol.asyncIterator&&Gt(e,[IDBIndex,IDBObjectStore,IDBCursor])||t==="iterate"&&Gt(e,[IDBIndex,IDBObjectStore])}Jo(e=>({...e,get(t,n,o){return uo(t,n)?Gs:e.get(t,n,o)},has(t,n){return uo(t,n)||e.has(t,n)}}));const Ie=6,mn=5;function me(e){return Number.isInteger(e)&&e>=1&&e<=mn}const Zs={1:e=>{const t=e.state??{};return{...e,schemaVersion:2,state:{...t,classId:"furyborn",resource:0}}},2:e=>({...e,schemaVersion:3}),3:e=>{const t=e.state??{};return{...e,schemaVersion:4,state:{...t,endingSeen:!1}}},4:e=>({...e,schemaVersion:5}),5:e=>{const t=e.state??{};return{...e,schemaVersion:6,state:{...t,hardcore:!1}}}};function ei(e){if(e.schemaVersion===Ie)return e;if(e.schemaVersion>Ie)throw new Error(`Save file is from a newer build (schema ${e.schemaVersion}, this build expects ≤ ${Ie}). Update the game first.`);let t=e,n=e.schemaVersion;for(;n<Ie;){const o=Zs[n];if(!o)throw new Error(`No migrator from schema ${n} → ${n+1}. Add an entry to MIGRATIONS in SaveAdapter.ts before bumping.`);t=o(t),n+=1}return t}function Xs(e){return{schemaVersion:Ie,createdAt:e.createdAt,updatedAt:Date.now(),characterName:e.characterName,version:e.appVersion,state:e.state}}const Ks="wyrdloom",Ys=1,he="saves";let Xe=null;async function Ke(){return Xe||(Xe=await zs(Ks,Ys,{upgrade(e){e.objectStoreNames.contains(he)||e.createObjectStore(he)}}),Xe)}class Qs{async list(){const t=await Ke(),n=[];for(let o=1;o<=mn;o++){const i=await t.get(he,o);i&&n.push({slot:o,characterName:i.characterName,zoneId:i.state.zoneId,updatedAt:i.updatedAt,version:i.version,hardcore:i.state.hardcore??!1})}return n}async load(t){if(!me(t))throw new Error(`invalid slot: ${t}`);const o=await(await Ke()).get(he,t);return o?ei(o):null}async save(t,n){if(!me(t))throw new Error(`invalid slot: ${t}`);await(await Ke()).put(he,n,t)}async remove(t){if(!me(t))throw new Error(`invalid slot: ${t}`);await(await Ke()).delete(he,t)}}const Qt="saves";function Ye(e){return`${Qt}/slot_${e}.json`}async function Se(){return await import("@tauri-apps/plugin-fs")}class Js{async ensureDir(){const t=await Se();await t.exists(Qt,{baseDir:t.BaseDirectory.AppData})||await t.mkdir(Qt,{baseDir:t.BaseDirectory.AppData,recursive:!0})}async list(){await this.ensureDir();const t=await Se(),n=[];for(let o=1;o<=mn;o++){const i=Ye(o);if(!await t.exists(i,{baseDir:t.BaseDirectory.AppData}))continue;const a=await t.readTextFile(i,{baseDir:t.BaseDirectory.AppData}),r=JSON.parse(a);n.push({slot:o,characterName:r.characterName,zoneId:r.state.zoneId,updatedAt:r.updatedAt,version:r.version,hardcore:r.state.hardcore??!1})}return n}async load(t){if(!me(t))throw new Error(`invalid slot: ${t}`);await this.ensureDir();const n=await Se(),o=Ye(t);if(!await n.exists(o,{baseDir:n.BaseDirectory.AppData}))return null;const i=await n.readTextFile(o,{baseDir:n.BaseDirectory.AppData}),a=JSON.parse(i);return ei(a)}async save(t,n){if(!me(t))throw new Error(`invalid slot: ${t}`);await this.ensureDir();const o=await Se();await o.writeTextFile(Ye(t),JSON.stringify(n),{baseDir:o.BaseDirectory.AppData})}async remove(t){if(!me(t))throw new Error(`invalid slot: ${t}`);const n=await Se(),o=Ye(t);await n.exists(o,{baseDir:n.BaseDirectory.AppData})&&await n.remove(o,{baseDir:n.BaseDirectory.AppData})}}function Ws(){return typeof window<"u"&&window.__TAURI_INTERNALS__?new Js:new Qs}var el=Object.defineProperty,tl=Object.getOwnPropertyDescriptor,ti=(e,t,n,o)=>{for(var i=o>1?void 0:o?tl(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&el(t,n,i),i};function nl(e){return"#"+ze[e].toString(16).padStart(6,"0")}let mt=class extends q{constructor(){super(...arguments),this.panelId="inventory",this.panelTitle="Inventory",this._tick=0,this._onStateChanged=()=>{this._tick++}}connectedCallback(){super.connectedCallback(),window.addEventListener(N,this._onStateChanged)}disconnectedCallback(){window.removeEventListener(N,this._onStateChanged),super.disconnectedCallback()}_equip(e){const t={uid:e};window.dispatchEvent(new CustomEvent(Ho,{detail:t}))}_drop(e){const t={uid:e};window.dispatchEvent(new CustomEvent(Ro,{detail:t}))}_glyphFor(e){switch(e.item.slot){case"weapon":return"W";case"head":return"H";case"chest":return"C";case"ring":return"R"}}renderBody(){const e=_.inventory,t=new Map;if(e)for(const o of e.slots)for(let i=0;i<o.h;i++)for(let a=0;a<o.w;a++)t.set(`${o.x+a},${o.y+i}`,o);const n=[];for(let o=0;o<rn;o++)for(let i=0;i<an;i++){const a=t.get(`${i},${o}`),r=!!a,l=a&&a.x===i&&a.y===o;n.push(g`
          <div
            class="cell ${r?"occupied":""}"
            data-testid="inv-cell-${i}-${o}"
            @click=${()=>{a&&this._equip(a.item.uid)}}
            @contextmenu=${s=>{s.preventDefault(),a&&this._drop(a.item.uid)}}
            title=${a?a.item.name:""}
          >
            ${l&&a?g`<div
                    class="glyph"
                    data-testid="inv-item-${a.item.uid}"
                    style=${`background:${nl(a.item.rarity)}`}
                  >${this._glyphFor(a)}</div>`:null}
          </div>
        `)}return g`
      <div class="grid" data-testid="inv-grid">${n}</div>
      <div class="footer">
        Click an item to equip · right-click to drop · I or Esc to close
      </div>
    `}};mt.styles=[q.styles,B`
      .grid {
        display: grid;
        grid-template-columns: repeat(${Ft(an)}, 36px);
        grid-template-rows: repeat(${Ft(rn)}, 36px);
        gap: 2px;
        background: #1a1816;
        padding: 4px;
        border: 1px solid #2c2a26;
      }
      .cell {
        width: 36px;
        height: 36px;
        background: #0e0d0c;
        border: 1px solid #2c2a26;
        position: relative;
        cursor: default;
      }
      .cell.occupied {
        cursor: pointer;
      }
      .cell.occupied:hover {
        outline: 1px solid #c7b27a;
        outline-offset: -1px;
      }
      .glyph {
        position: absolute;
        inset: 4px;
        border-radius: 2px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 18px;
        font-weight: bold;
        color: #0a0a0c;
      }
      .footer {
        margin-top: 10px;
        font-size: 11px;
        opacity: 0.55;
        line-height: 1.6;
      }
    `];ti([S()],mt.prototype,"_tick",2);mt=ti([F("wyrd-inventory")],mt);var ol=Object.defineProperty,il=Object.getOwnPropertyDescriptor,ni=(e,t,n,o)=>{for(var i=o>1?void 0:o?il(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&ol(t,n,i),i};function po(e){return"#"+ze[e].toString(16).padStart(6,"0")}const al={ruby:"#c44a2a",sapphire:"#3a6ec9",emerald:"#3aa75a",topaz:"#c8a64a",diamond:"#dceaf0"};let yt=class extends q{constructor(){super(...arguments),this.panelId="character",this.panelTitle="Character",this._tick=0,this._onStateChanged=()=>{this._tick++}}connectedCallback(){super.connectedCallback(),window.addEventListener(N,this._onStateChanged)}disconnectedCallback(){window.removeEventListener(N,this._onStateChanged),super.disconnectedCallback()}_unequip(e){const t={slot:e};window.dispatchEvent(new CustomEvent(qo,{detail:t}))}_glyph(e){switch(e){case"weapon":return"W";case"head":return"H";case"chest":return"C";case"ring":return"R"}}_renderSlot(e,t){if(!t)return g`
        <div class="slot ${e}" data-testid="paperdoll-${e}">
          <span>${e}</span>
        </div>
      `;const n=t.sockets??[];return g`
      <div
        class="slot ${e} equipped"
        data-testid="paperdoll-${e}"
        title="Click to unequip"
        @click=${()=>this._unequip(e)}
      >
        <div class="glyph" style=${`background:${po(t.rarity)}`}>
          ${this._glyph(e)}
        </div>
        <div class="name" style=${`color:${po(t.rarity)}`}>${t.name}</div>
        ${n.length>0?g`<div class="sockets" data-testid="paperdoll-sockets-${e}">
              ${n.map(o=>o?g`<span style=${`color:${al[o.kind]}`} title=${o.name}>&#x25C6;</span>`:g`<span class="empty">&#x25CB;</span>`)}
            </div>`:null}
      </div>
    `}renderBody(){const e=_.equipment,t=_.derived,n=t.atk-_.baseAtk,o=t.maxHp-_.baseMaxHp;return g`
      <div class="layout">
        <div class="doll" data-testid="paperdoll">
          ${this._renderSlot("head",e.head)}
          ${this._renderSlot("chest",e.chest)}
          ${this._renderSlot("weapon",e.weapon)}
          ${this._renderSlot("ring",e.ring)}
        </div>
        <div class="stats" data-testid="char-stats">
          <div class="row">
            <span class="label">Attack</span>
            <span>
              ${t.atk}
              ${n!==0?g`<span class="delta">(base ${_.baseAtk} +${n})</span>`:null}
            </span>
          </div>
          <div class="row">
            <span class="label">Max HP</span>
            <span>
              ${t.maxHp}
              ${o!==0?g`<span class="delta">(base ${_.baseMaxHp} +${o})</span>`:null}
            </span>
          </div>
          <div class="row">
            <span class="label">Armor</span>
            <span>${t.armor}</span>
          </div>
        </div>
      </div>
      <div class="footer">Click an equipped item to unequip · C or Esc to close</div>
    `}};yt.styles=[q.styles,B`
      .layout {
        display: grid;
        grid-template-columns: 180px 1fr;
        gap: 16px;
      }
      .doll {
        display: grid;
        grid-template-areas:
          '.    head .'
          'ring chest ring2'
          '.    weapon .';
        grid-template-columns: 56px 56px 56px;
        grid-template-rows: 56px 56px 56px;
        gap: 6px;
      }
      .slot {
        background: #0e0d0c;
        border: 1px solid #2c2a26;
        border-radius: 3px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        font-size: 10px;
        text-transform: uppercase;
        opacity: 0.65;
        cursor: default;
        position: relative;
      }
      .slot.head { grid-area: head; }
      .slot.chest { grid-area: chest; }
      .slot.weapon { grid-area: weapon; }
      .slot.ring { grid-area: ring; }
      .slot.equipped {
        cursor: pointer;
        opacity: 1;
      }
      .slot.equipped:hover {
        outline: 1px solid #c7b27a;
      }
      .slot .glyph {
        width: 32px;
        height: 32px;
        border-radius: 3px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #0a0a0c;
        font-weight: bold;
        font-size: 18px;
      }
      .slot .name {
        margin-top: 4px;
        font-size: 9px;
        opacity: 0.85;
        text-align: center;
        line-height: 1.1;
        max-width: 50px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .slot .sockets {
        margin-top: 2px;
        font-size: 9px;
        line-height: 1;
        letter-spacing: 1px;
      }
      .slot .sockets .empty {
        opacity: 0.45;
      }
      .stats {
        font-size: 13px;
        line-height: 1.7;
      }
      .stats .row {
        display: flex;
        justify-content: space-between;
        border-bottom: 1px dashed #2c2a26;
      }
      .stats .label {
        opacity: 0.7;
      }
      .stats .delta {
        opacity: 0.55;
        font-size: 11px;
        margin-left: 6px;
      }
      .footer {
        margin-top: 10px;
        font-size: 11px;
        opacity: 0.55;
      }
    `];ni([S()],yt.prototype,"_tick",2);yt=ni([F("wyrd-character")],yt);var rl=Object.defineProperty,sl=Object.getOwnPropertyDescriptor,oi=(e,t,n,o)=>{for(var i=o>1?void 0:o?sl(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&rl(t,n,i),i};let xt=class extends q{constructor(){super(...arguments),this.panelId="bind",this.panelTitle="Bind Skill",this._slotIndex=null,this._captureSlot=e=>{const t=e.detail;!t||t.id!=="bind"||t.open&&(this._slotIndex=jt.value)}}connectedCallback(){super.connectedCallback(),window.addEventListener("wyrdloom:panel-toggle",this._captureSlot)}disconnectedCallback(){window.removeEventListener("wyrdloom:panel-toggle",this._captureSlot),super.disconnectedCallback()}_bind(e){this._slotIndex!==null&&e.implemented&&(Ko(this._slotIndex,{skillId:e.id,label:e.icon}),jt.value=null,T({id:"bind",open:!1}))}renderBody(){const e=this._slotIndex,t=_.classId??"furyborn",n=nr(t).filter(o=>o.kind!=="basic");return g`
      <div class="target" data-testid="bind-target">
        ${e!==null?`Binding to hotbar slot ${e+1}`:"No slot targeted"}
      </div>
      <div class="skills">
        ${n.map(o=>g`
            <div
              class="skill-row ${o.implemented?"":"disabled"}"
              data-testid="bind-skill-${o.id}"
              @click=${()=>this._bind(o)}
              title=${o.summary}
            >
              <div class="skill-icon">${o.icon}</div>
              <div class="skill-name">${o.name}</div>
              <div class="skill-cost">${o.cost>0?`${o.cost} rage`:"free"}</div>
            </div>
          `)}
      </div>
      <div class="empty-note">Bonecaller / Frostmark / Sealwarden skills land in v0.8.0+.</div>
    `}};xt.styles=[q.styles,B`
      .target {
        font-size: 12px;
        opacity: 0.7;
        margin-bottom: 8px;
      }
      .skills {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .skill-row {
        display: flex;
        align-items: center;
        gap: 10px;
        background: #0e0d0c;
        border: 1px solid #2c2a26;
        padding: 8px 10px;
        cursor: pointer;
        border-radius: 3px;
      }
      .skill-row:hover {
        border-color: #c7b27a;
      }
      .skill-icon {
        font-size: 22px;
        width: 28px;
        text-align: center;
      }
      .skill-name {
        flex: 1;
      }
      .skill-cost {
        font-size: 11px;
        opacity: 0.7;
        font-variant-numeric: tabular-nums;
      }
      .skill-row.disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
      .empty-note {
        font-size: 12px;
        opacity: 0.55;
        margin-top: 12px;
      }
    `];oi([S()],xt.prototype,"_slotIndex",2);xt=oi([F("wyrd-bind")],xt);const ll={questboard:{greeting:"Whitestone Quest-board",teaser:"Click an active quest to track it. Speak again on completion."},smith:{greeting:"Smith",teaser:"My forge is cold for now. Return in v0.7.0 with materials."},imbuer:{greeting:"Imbuer",teaser:"Three magic trinkets become a rare. Empty sockets take gems."},stash:{greeting:"Stash-keeper",teaser:"4 tabs × 10×10 storage — wired up in v0.7.0."},wyrdkeeper:{greeting:"The Wyrdkeeper",teaser:"Bring me a sigil. The Echo will hear."}};var cl=Object.defineProperty,dl=Object.getOwnPropertyDescriptor,yn=(e,t,n,o)=>{for(var i=o>1?void 0:o?dl(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&cl(t,n,i),i};const fo="wyrdloom:npc-dialog-open",Lt="wyrdloom:npc-dialog-close";let Oe=class extends j{constructor(){super(...arguments),this._kind=null,this._name="",this._onOpen=e=>{const t=e.detail;t&&(this._kind=t.kind,this._name=t.npcName,this.setAttribute("open",""))},this._onClose=()=>{this.removeAttribute("open"),this._kind=null}}connectedCallback(){super.connectedCallback(),window.addEventListener(fo,this._onOpen),window.addEventListener(Lt,this._onClose)}disconnectedCallback(){window.removeEventListener(fo,this._onOpen),window.removeEventListener(Lt,this._onClose),super.disconnectedCallback()}_close(){window.dispatchEvent(new CustomEvent(Lt))}render(){if(!this._kind)return null;const e=ll[this._kind];return g`
      <div class="header">
        <span class="name" data-testid="npc-name">${this._name}</span>
        <button class="close" aria-label="Close" @click=${()=>this._close()}>×</button>
      </div>
      <div class="greeting">${e.greeting}</div>
      <div class="teaser">${e.teaser}</div>
      ${this._kind==="questboard"?this._renderQuests():null}
    `}_renderQuests(){const e=Yo(),t=_.quests?.progress??{},n=e.filter(o=>{const i=t[o.id]?.status;return i==="active"||i==="completed"});return n.length===0?g`<div class="quests"><div class="qmeta">No active quests yet — descend into the catacombs to begin.</div></div>`:g`
      <div class="quests" data-testid="qb-quests">
        ${n.map(o=>{const i=t[o.id],a=i?.status==="completed";return g`
            <div class="quest" data-testid="qb-quest-${o.id}">
              <div class="qtitle ${a?"completed":""}">${o.title}</div>
              <div class="qsummary">${o.summary}</div>
              <div class="qmeta">
                ${a?`Reward earned: ${o.reward}`:`${i?.current??0}/${o.objective.count} · Reward: ${o.reward}`}
              </div>
            </div>
          `})}
      </div>
    `}};Oe.styles=B`
    :host {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      pointer-events: auto;
      background: rgba(10, 10, 12, 0.94);
      border: 1px solid #4a463d;
      border-radius: 6px;
      box-shadow: 0 4px 24px rgba(0, 0, 0, 0.6);
      color: #d8d2bf;
      font-family: system-ui, sans-serif;
      padding: 16px 20px;
      box-sizing: border-box; width: min(440px, calc(100vw - 20px));
      max-height: calc(100% - 30px); overflow: auto; z-index: 21;
      display: none;
    }
    :host([open]) {
      display: block;
    }
    .header {
      display: flex;
      justify-content: space-between;
      border-bottom: 1px solid #4a463d;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .name {
      font-size: 14px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      opacity: 0.85;
    }
    .close {
      background: transparent;
      color: #c8c2af;
      border: 1px solid #4a463d;
      border-radius: 3px;
      cursor: pointer;
      width: 22px;
      height: 22px;
      line-height: 18px;
      padding: 0;
      font-family: inherit;
    }
    .close:hover {
      background: #2c2a26;
    }
    .greeting {
      font-style: italic;
      opacity: 0.85;
      margin-bottom: 10px;
    }
    .teaser {
      font-size: 12px;
      opacity: 0.7;
      margin-bottom: 12px;
    }
    .quests {
      border-top: 1px solid #2c2a26;
      padding-top: 10px;
      margin-top: 6px;
    }
    .quest {
      padding: 6px 0;
      border-bottom: 1px solid #2c2a26;
    }
    .quest:last-of-type {
      border-bottom: none;
    }
    .qtitle {
      font-weight: bold;
      font-size: 13px;
    }
    .qtitle.completed {
      text-decoration: line-through;
      opacity: 0.55;
    }
    .qsummary {
      font-size: 11px;
      opacity: 0.75;
      margin-top: 2px;
      line-height: 1.4;
    }
    .qmeta {
      font-size: 10px;
      opacity: 0.55;
      margin-top: 3px;
    }
  `;yn([S()],Oe.prototype,"_kind",2);yn([S()],Oe.prototype,"_name",2);Oe=yn([F("wyrd-npcdialog")],Oe);var ul=Object.defineProperty,pl=Object.getOwnPropertyDescriptor,re=(e,t,n,o)=>{for(var i=o>1?void 0:o?pl(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&ul(t,n,i),i};function ho(e){return"#"+ze[e].toString(16).padStart(6,"0")}const mo={ruby:"#c44a2a",sapphire:"#3a6ec9",emerald:"#3aa75a",topaz:"#c8a64a",diamond:"#dceaf0"};let G=class extends q{constructor(){super(...arguments),this.panelId="imbuer",this.panelTitle="The Imbuer",this._tab="imbue",this._selected=[],this._gemUid=null,this._targetUid=null,this._status="",this._statusError=!1,this._tick=0,this._onState=()=>{this._tick++,this._selected=this._selected.filter(e=>this._invItem(e)),this._gemUid&&!this._invItem(this._gemUid)&&(this._gemUid=null),this._targetUid&&!this._anyItem(this._targetUid)&&(this._targetUid=null)}}connectedCallback(){super.connectedCallback(),window.addEventListener(N,this._onState)}disconnectedCallback(){window.removeEventListener(N,this._onState),super.disconnectedCallback()}_invItem(e){const t=_.inventory;if(t)return t.slots.find(n=>n.item.uid===e)?.item}_anyItem(e){const t=this._invItem(e);if(t)return t;for(const n of Object.values(_.equipment))if(n&&n.uid===e)return n}_toggleSelect(e){if(this._selected.indexOf(e)>=0)this._selected=this._selected.filter(n=>n!==e);else if(this._selected.length<3){const n=this._selected[0];if(n){const o=this._invItem(n),i=this._invItem(e);if(o&&i&&o.slot!==i.slot){this._setStatus("Mixed slots — pick three of the same slot.",!0);return}}this._selected=[...this._selected,e]}this._setStatus("",!1)}_setStatus(e,t){this._status=e,this._statusError=t}_doImbue(){if(this._selected.length!==3)return;const e={uids:[...this._selected]};window.dispatchEvent(new CustomEvent(Lo,{detail:e})),this._selected=[],this._setStatus("Imbued.",!1)}_doSocket(){if(!this._gemUid||!this._targetUid)return;const e={gemUid:this._gemUid,targetUid:this._targetUid};window.dispatchEvent(new CustomEvent(Bo,{detail:e})),this._gemUid=null,this._targetUid=null,this._setStatus("Socketed.",!1)}_selectTab(e){this._tab=e,this._selected=[],this._gemUid=null,this._targetUid=null,this._setStatus("",!1)}_bagItems(){const e=_.inventory;if(!e)return[];const t=new Set,n=[];for(const o of e.slots)t.has(o.item.uid)||(t.add(o.item.uid),n.push(o.item));return n}renderBody(){return g`
      <div class="tabs">
        <button
          class=${`tab ${this._tab==="imbue"?"active":""}`}
          data-testid="imbuer-tab-imbue"
          @click=${()=>this._selectTab("imbue")}
        >Imbue (3 → 1)</button>
        <button
          class=${`tab ${this._tab==="socket"?"active":""}`}
          data-testid="imbuer-tab-socket"
          @click=${()=>this._selectTab("socket")}
        >Socket Gem</button>
      </div>
      ${this._tab==="imbue"?this._renderImbue():this._renderSocket()}
      ${this._status?g`<div class="status ${this._statusError?"error":""}" data-testid="imbuer-status">${this._status}</div>`:null}
    `}_renderImbue(){const e=this._bagItems().filter(t=>t.rarity==="magic"&&!t.gem);return g`
      <div class="col">
        <h4>Magic items in your bag (pick 3 of the same slot)</h4>
        <div class="list" data-testid="imbuer-magic-list">
          ${e.length===0?g`<div class="empty">No magic items.</div>`:e.map(t=>g`
                  <div
                    class=${`row-item ${this._selected.includes(t.uid)?"selected":""}`}
                    data-testid="imbuer-row-${t.uid}"
                    @click=${()=>this._toggleSelect(t.uid)}
                  >
                    <span style=${`color:${ho(t.rarity)}`}>${t.name}</span>
                    <span class="meta">${t.slot} · ilvl ${t.ilvl}</span>
                  </div>
                `)}
        </div>
      </div>
      <div class="actions">
        <span class="status">${this._selected.length} / 3 selected</span>
        <button
          class="btn"
          data-testid="imbuer-imbue-btn"
          ?disabled=${this._selected.length!==3}
          @click=${()=>this._doImbue()}
        >Imbue</button>
      </div>
    `}_renderSocket(){const e=this._bagItems(),t=e.filter(o=>!!o.gem),n=[];for(const o of e)o.gem||o.sockets&&o.sockets.some(i=>i===null)&&n.push(o);for(const o of Object.values(_.equipment))o&&o.sockets&&o.sockets.some(i=>i===null)&&n.push(o);return g`
      <div class="row">
        <div class="col">
          <h4>Gems</h4>
          <div class="list" data-testid="imbuer-gem-list">
            ${t.length===0?g`<div class="empty">No loose gems.</div>`:t.map(o=>g`
                    <div
                      class=${`row-item ${this._gemUid===o.uid?"selected":""}`}
                      data-testid="imbuer-gem-${o.uid}"
                      @click=${()=>{this._gemUid=this._gemUid===o.uid?null:o.uid}}
                    >
                      <span style=${`color:${o.gem?mo[o.gem.kind]:"#c8c2af"}`}>${o.name}</span>
                      <span class="meta">${o.gem?.quality}</span>
                    </div>
                  `)}
          </div>
        </div>
        <div class="col">
          <h4>Items with empty sockets</h4>
          <div class="list" data-testid="imbuer-target-list">
            ${n.length===0?g`<div class="empty">No items with open sockets.</div>`:n.map(o=>g`
                    <div
                      class=${`row-item ${this._targetUid===o.uid?"selected":""}`}
                      data-testid="imbuer-target-${o.uid}"
                      @click=${()=>{this._targetUid=this._targetUid===o.uid?null:o.uid}}
                    >
                      <span style=${`color:${ho(o.rarity)}`}>${o.name}</span>
                      <span class="meta">
                        ${(o.sockets??[]).map(i=>i?g`<span class="pip" style=${`color:${mo[i.kind]}`}>&#x25C6;</span>`:g`<span class="pip" style="opacity:0.45;">&#x25CB;</span>`)}
                      </span>
                    </div>
                  `)}
          </div>
        </div>
      </div>
      <div class="actions">
        <span class="status">
          ${this._gemUid&&this._targetUid?"Ready to socket.":"Pick a gem and a target."}
        </span>
        <button
          class="btn"
          data-testid="imbuer-socket-btn"
          ?disabled=${!this._gemUid||!this._targetUid}
          @click=${()=>this._doSocket()}
        >Socket</button>
      </div>
    `}};G.styles=[q.styles,B`
      :host {
        min-width: 480px;
      }
      .tabs {
        display: flex;
        gap: 6px;
        margin-bottom: 10px;
      }
      .tab {
        background: #1a1816;
        border: 1px solid #2c2a26;
        color: #c8c2af;
        padding: 4px 12px;
        font-family: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .tab.active {
        background: #2c2a26;
        border-color: #4a463d;
        color: #d8d2bf;
      }
      .row {
        display: flex;
        gap: 12px;
        align-items: flex-start;
      }
      .col {
        flex: 1;
        min-width: 0;
      }
      .col h4 {
        margin: 0 0 6px 0;
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.12em;
        opacity: 0.7;
      }
      .list {
        max-height: 240px;
        overflow-y: auto;
        border: 1px solid #2c2a26;
        background: #0e0d0c;
        padding: 4px;
      }
      .row-item {
        display: flex;
        justify-content: space-between;
        font-size: 12px;
        padding: 3px 6px;
        cursor: pointer;
        border-radius: 2px;
      }
      .row-item:hover {
        background: #1a1816;
      }
      .row-item.selected {
        outline: 1px solid #c7b27a;
        background: #1a1816;
      }
      .row-item .meta {
        opacity: 0.55;
        font-size: 10px;
        margin-left: 6px;
      }
      .actions {
        margin-top: 12px;
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .btn {
        background: #2c2a26;
        color: #d8d2bf;
        border: 1px solid #4a463d;
        border-radius: 3px;
        padding: 6px 14px;
        cursor: pointer;
        font-family: inherit;
        font-size: 12px;
      }
      .btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
      .btn:hover:not(:disabled) {
        background: #3a3833;
      }
      .status {
        font-size: 11px;
        opacity: 0.65;
      }
      .status.error {
        color: #c44a2a;
        opacity: 1;
      }
      .empty {
        opacity: 0.45;
        font-size: 11px;
        padding: 10px;
        text-align: center;
      }
      .pip {
        margin: 0 1px;
      }
    `];re([S()],G.prototype,"_tab",2);re([S()],G.prototype,"_selected",2);re([S()],G.prototype,"_gemUid",2);re([S()],G.prototype,"_targetUid",2);re([S()],G.prototype,"_status",2);re([S()],G.prototype,"_statusError",2);re([S()],G.prototype,"_tick",2);G=re([F("wyrd-imbuer")],G);var fl=Object.defineProperty,hl=Object.getOwnPropertyDescriptor,ii=(e,t,n,o)=>{for(var i=o>1?void 0:o?hl(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&fl(t,n,i),i};let gt=class extends q{constructor(){super(...arguments),this.panelId="echo-portal",this.panelTitle="The Echo",this._tick=0,this._onState=()=>{this._tick++}}connectedCallback(){super.connectedCallback(),window.addEventListener(N,this._onState)}disconnectedCallback(){window.removeEventListener(N,this._onState),super.disconnectedCallback()}_bagSigils(){const e=_.inventory;if(!e)return[];const t=new Set,n=[];for(const o of e.slots)t.has(o.item.uid)||(t.add(o.item.uid),o.item.sigil&&n.push(o.item));return n.sort((o,i)=>(i.sigil?.tier??0)-(o.sigil?.tier??0)),n}_enter(e){const t={sigilUid:e};window.dispatchEvent(new CustomEvent(zo,{detail:t}))}renderBody(){const e=this._bagSigils();return g`
      <div class="lead">
        Tier scales the Echo's monsters and what falls from them. Floor 5 is
        the Pinnacle.
      </div>
      <div class="list" data-testid="echo-sigil-list">
        ${e.length===0?g`<div class="empty">No sigils carried. The Pact-Bearer drops one.</div>`:e.map(t=>g`
                <div
                  class="row"
                  data-testid="echo-sigil-${t.uid}"
                  @click=${()=>this._enter(t.uid)}
                >
                  <span style="color:#c8a64a;">${t.name}</span>
                  <span class="meta">tier ${t.sigil?.tier} · click to enter</span>
                </div>
              `)}
      </div>
      <div class="footer">Sigils consume on entry. Esc to close.</div>
    `}};gt.styles=[q.styles,B`
      :host {
        min-width: 380px;
      }
      .lead {
        font-size: 12px;
        opacity: 0.75;
        margin-bottom: 12px;
        font-style: italic;
        line-height: 1.5;
      }
      .list {
        max-height: 280px;
        overflow-y: auto;
        border: 1px solid #2c2a26;
        background: #0e0d0c;
        padding: 4px;
      }
      .row {
        display: flex;
        justify-content: space-between;
        padding: 6px 8px;
        cursor: pointer;
        border-radius: 2px;
      }
      .row:hover {
        background: #1a1816;
      }
      .row .meta {
        opacity: 0.55;
        font-size: 10px;
      }
      .empty {
        opacity: 0.5;
        font-size: 12px;
        padding: 14px;
        text-align: center;
      }
      .footer {
        margin-top: 12px;
        font-size: 11px;
        opacity: 0.55;
      }
    `];ii([S()],gt.prototype,"_tick",2);gt=ii([F("wyrd-echo-portal")],gt);const ai="wyrdloom:settings:v1",ml=["none","deuteranopia","protanopia","tritanopia"],ri=["open-inventory","open-character","open-bind","open-imbuer","open-echo-portal","open-settings","manual-save","skill-1","skill-2","skill-3","skill-4"];function Ee(){return{video:{colorBlind:"none",reduceMotion:!1,fontScale:1},audio:{masterVolume:1,sfxVolume:1,musicVolume:.7,muteOnBlur:!0},gameplay:{holdToCast:!1,alwaysSubtitles:!1},keybinds:{"open-inventory":"KeyI","open-character":"KeyC","open-bind":"KeyB","open-imbuer":"KeyM","open-echo-portal":"KeyE","open-settings":"KeyO","manual-save":"KeyS","skill-1":"Digit1","skill-2":"Digit2","skill-3":"Digit3","skill-4":"Digit4"}}}const si="wyrdloom:settings-changed";function At(){if(typeof window>"u"||!window.localStorage)return Ee();try{const e=window.localStorage.getItem(ai);if(!e)return Ee();const t=JSON.parse(e),n=Ee();return{video:{...n.video,...t.video??{}},audio:{...n.audio,...t.audio??{}},gameplay:{...n.gameplay,...t.gameplay??{}},keybinds:{...n.keybinds,...t.keybinds??{}}}}catch{return Ee()}}function yo(e){if(!(typeof window>"u"||!window.localStorage))try{window.localStorage.setItem(ai,JSON.stringify(e)),window.dispatchEvent(new CustomEvent(si,{detail:e}))}catch(t){console.warn("saveSettings failed:",t)}}function yl(e,t){for(const n of ri)if(e.keybinds[n]===t)return n;return null}var xl=Object.defineProperty,gl=Object.getOwnPropertyDescriptor,It=(e,t,n,o)=>{for(var i=o>1?void 0:o?gl(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&xl(t,n,i),i};const bl={"open-inventory":"Inventory","open-character":"Character sheet","open-bind":"Bind skill","open-imbuer":"Imbuer","open-echo-portal":"Echo portal","open-settings":"Settings","manual-save":"Manual save (hubs)","skill-1":"Skill slot 1","skill-2":"Skill slot 2","skill-3":"Skill slot 3","skill-4":"Skill slot 4"};let we=class extends q{constructor(){super(...arguments),this.panelId="settings",this.panelTitle="Settings",this._tab="video",this._state=At(),this._listeningFor=null,this._maybeCaptureBind=e=>{if(!this._listeningFor)return;if(e.preventDefault(),e.stopPropagation(),e.code==="Escape"){this._listeningFor=null;return}const t=this._listeningFor;this._patch({keybinds:{...this._state.keybinds,[t]:e.code}}),this._listeningFor=null}}connectedCallback(){super.connectedCallback(),window.addEventListener("keydown",this._maybeCaptureBind,!0)}disconnectedCallback(){window.removeEventListener("keydown",this._maybeCaptureBind,!0),super.disconnectedCallback()}_patch(e){const t={video:{...this._state.video,...e.video??{}},audio:{...this._state.audio,...e.audio??{}},gameplay:{...this._state.gameplay,...e.gameplay??{}},keybinds:{...this._state.keybinds,...e.keybinds??{}}};this._state=t,yo(t)}_resetDefaults(){const e=Ee();this._state=e,yo(e)}renderBody(){return g`
      <div class="tabs">
        ${["video","audio","gameplay","keybinds"].map(e=>g`
            <button
              class=${`tab ${this._tab===e?"active":""}`}
              data-testid="settings-tab-${e}"
              @click=${()=>{this._tab=e}}
            >${e.charAt(0).toUpperCase()+e.slice(1)}</button>
          `)}
      </div>
      ${this._tab==="video"?this._renderVideo():null}
      ${this._tab==="audio"?this._renderAudio():null}
      ${this._tab==="gameplay"?this._renderGameplay():null}
      ${this._tab==="keybinds"?this._renderKeybinds():null}
      <button class="reset" data-testid="settings-reset" @click=${()=>this._resetDefaults()}>
        Reset to defaults
      </button>
      <div class="footer">Settings persist across saves. Esc to close.</div>
    `}_renderVideo(){const e=this._state.video;return g`
      <div class="row">
        <label>Color-blind preset</label>
        <select
          data-testid="settings-colorblind"
          @change=${t=>{const n=t.target.value;this._patch({video:{...e,colorBlind:n}})}}
        >
          ${ml.map(t=>g`<option value=${t} ?selected=${e.colorBlind===t}>${t}</option>`)}
        </select>
      </div>
      <div class="row">
        <label>Reduce motion</label>
        <input
          type="checkbox"
          data-testid="settings-reducemotion"
          .checked=${e.reduceMotion}
          @change=${t=>this._patch({video:{...e,reduceMotion:t.target.checked}})}
        />
      </div>
      <div class="row">
        <label>Font scale (${(e.fontScale*100).toFixed(0)}%)</label>
        <input
          type="range" min="0.8" max="1.5" step="0.05"
          data-testid="settings-fontscale"
          .value=${String(e.fontScale)}
          @input=${t=>this._patch({video:{...e,fontScale:Number(t.target.value)}})}
        />
      </div>
    `}_renderAudio(){const e=this._state.audio;return g`
      ${[["masterVolume","Master"],["sfxVolume","SFX"],["musicVolume","Music"]].map(([n,o])=>g`
          <div class="row">
            <label>${o} (${(e[n]*100).toFixed(0)}%)</label>
            <input
              type="range" min="0" max="1" step="0.05"
              data-testid="settings-${n}"
              .value=${String(e[n])}
              @input=${i=>this._patch({audio:{...e,[n]:Number(i.target.value)}})}
            />
          </div>
        `)}
      <div class="row">
        <label>Mute on window blur</label>
        <input
          type="checkbox"
          data-testid="settings-muteonblur"
          .checked=${e.muteOnBlur}
          @change=${n=>this._patch({audio:{...e,muteOnBlur:n.target.checked}})}
        />
      </div>
    `}_renderGameplay(){const e=this._state.gameplay;return g`
      <div class="row">
        <label>Hold to cast (vs. toggle)</label>
        <input
          type="checkbox"
          data-testid="settings-holdtocast"
          .checked=${e.holdToCast}
          @change=${t=>this._patch({gameplay:{...e,holdToCast:t.target.checked}})}
        />
      </div>
      <div class="row">
        <label>Always show subtitles</label>
        <input
          type="checkbox"
          data-testid="settings-alwayssubs"
          .checked=${e.alwaysSubtitles}
          @change=${t=>this._patch({gameplay:{...e,alwaysSubtitles:t.target.checked}})}
        />
      </div>
    `}_renderKeybinds(){return g`
      ${ri.map(e=>{const t=this._state.keybinds[e],n=this._listeningFor===e;return g`
          <div class="row">
            <label>${bl[e]}</label>
            <button
              class=${`keybind-key ${n?"listening":""}`}
              data-testid="settings-keybind-${e}"
              @click=${()=>{this._listeningFor=e}}
            >${n?"press a key…":t}</button>
          </div>
        `})}
    `}};we.styles=[q.styles,B`
      :host { min-width: 460px; }
      .tabs {
        display: flex;
        gap: 6px;
        margin-bottom: 12px;
      }
      .tab {
        background: #1a1816;
        border: 1px solid #2c2a26;
        color: #c8c2af;
        padding: 4px 12px;
        font-family: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .tab.active {
        background: #2c2a26;
        border-color: #4a463d;
      }
      .row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 0;
        border-bottom: 1px dashed #2c2a26;
        font-size: 13px;
      }
      .row label { opacity: 0.85; }
      .row input[type='range'] { width: 160px; }
      .row select, .row input[type='number'] {
        background: #0e0d0c;
        color: #d8d2bf;
        border: 1px solid #4a463d;
        font-family: inherit;
        font-size: 12px;
        padding: 2px 6px;
      }
      .row input[type='checkbox'] { transform: scale(1.2); }
      .keybind-key {
        background: #2a2820;
        border: 1px solid #6a5530;
        border-radius: 3px;
        padding: 3px 10px;
        font-family: ui-monospace, monospace;
        font-size: 11px;
        cursor: pointer;
        min-width: 80px;
        text-align: center;
      }
      .keybind-key.listening {
        background: #6a5530;
        color: #1a1814;
      }
      .footer {
        margin-top: 12px;
        font-size: 11px;
        opacity: 0.55;
      }
      .reset {
        margin-top: 12px;
        background: #2c2a26;
        color: #d8d2bf;
        border: 1px solid #4a463d;
        border-radius: 3px;
        padding: 6px 14px;
        cursor: pointer;
        font-family: inherit;
        font-size: 12px;
      }
      .reset:hover { background: #3a3833; }
    `];It([S()],we.prototype,"_tab",2);It([S()],we.prototype,"_state",2);It([S()],we.prototype,"_listeningFor",2);we=It([F("wyrd-settings")],we);var vl=Object.defineProperty,wl=Object.getOwnPropertyDescriptor,li=(e,t,n,o)=>{for(var i=o>1?void 0:o?wl(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&vl(t,n,i),i};const Jt="wyrdloom:ending-show",_l="wyrdloom:ending-dismiss",kl=["The Pact-Bearer kneels in their own ash.","The covenant burns out — first their breath, then the heat in the keep stones, then the colour of the sky.","You walk out under a paler sun.","Whitestone's bell hasn't rung in years. It rings now."];let bt=class extends j{constructor(){super(...arguments),this._open=!1,this._onShow=()=>{this._open=!0,this.setAttribute("open","")}}connectedCallback(){super.connectedCallback(),window.addEventListener(Jt,this._onShow)}disconnectedCallback(){window.removeEventListener(Jt,this._onShow),super.disconnectedCallback()}_dismiss(){this._open=!1,this.removeAttribute("open"),window.dispatchEvent(new CustomEvent(_l))}render(){return this._open?g`
      <div class="frame" data-testid="ending-frame">
        <div class="title">— Wyrdloom —</div>
        ${kl.map(e=>g`<div class="line">${e}</div>`)}
        <button class="btn" data-testid="ending-continue" @click=${()=>this._dismiss()}>
          Continue
        </button>
      </div>
    `:null}};bt.styles=B`
    :host {
      position: absolute;
      inset: 0;
      pointer-events: none;
      display: none;
      z-index: 30;
    }
    :host([open]) {
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: auto;
      background: rgba(8, 6, 6, 0.7);
      backdrop-filter: blur(2px);
    }
    .frame {
      max-width: 520px;
      padding: 28px 36px;
      background: rgba(14, 12, 10, 0.96);
      border: 1px solid #6a5430;
      border-radius: 4px;
      box-shadow: 0 6px 32px rgba(0, 0, 0, 0.7);
      color: #e8d8b4;
      font-family: ui-serif, Georgia, serif;
      text-align: center;
    }
    .title {
      font-size: 14px;
      letter-spacing: 0.32em;
      text-transform: uppercase;
      opacity: 0.7;
      margin-bottom: 18px;
    }
    .line {
      font-size: 14px;
      line-height: 1.7;
      margin: 8px 0;
      opacity: 0;
      animation: fadein 1.4s ease-out forwards;
    }
    .line:nth-child(2) { animation-delay: 0.4s; }
    .line:nth-child(3) { animation-delay: 1.0s; }
    .line:nth-child(4) { animation-delay: 1.6s; }
    .line:nth-child(5) { animation-delay: 2.4s; }
    @keyframes fadein {
      from { opacity: 0; transform: translateY(4px); }
      to   { opacity: 0.92; transform: none; }
    }
    .btn {
      margin-top: 22px;
      background: #2a2018;
      color: #e8d8b4;
      border: 1px solid #6a5430;
      border-radius: 3px;
      padding: 8px 20px;
      cursor: pointer;
      font-family: inherit;
      font-size: 12px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      opacity: 0;
      animation: fadein 0.8s ease-out 3.0s forwards;
    }
    .btn:hover {
      background: #3a2c20;
    }
  `;li([S()],bt.prototype,"_open",2);bt=li([F("wyrd-ending")],bt);var $l=Object.defineProperty,Sl=Object.getOwnPropertyDescriptor,je=(e,t,n,o)=>{for(var i=o>1?void 0:o?Sl(t,n):t,a=e.length-1,r;a>=0;a--)(r=e[a])&&(i=(o?r(t,n,i):r(i))||i);return o&&i&&$l(t,n,i),i};const ci="wyrdloom:character-create",xn="wyrdloom:sealwarden-unlocked:v1",Al=["furyborn","frostmark","sealwarden"];let ae=class extends j{constructor(){super(...arguments),this.open=!1,this._classId="furyborn",this._characterName="Wyrdling",this._hardcore=!1,this._sealwardenUnlocked=!1}connectedCallback(){super.connectedCallback();try{this._sealwardenUnlocked=localStorage.getItem(xn)==="1"}catch{this._sealwardenUnlocked=!1}}_select(e){e==="sealwarden"&&!this._sealwardenUnlocked||(this._classId=e)}_submit(){const e=this._characterName.trim();e&&this.dispatchEvent(new CustomEvent(ci,{bubbles:!0,composed:!0,detail:{classId:this._classId,characterName:e,hardcore:this._hardcore}}))}render(){const e=Al.map(t=>{const n=_o.find(a=>a.id===t),o=t==="sealwarden"&&!this._sealwardenUnlocked,i=this._classId===t;return g`
        <button
          class=${`class-card ${i?"selected":""}`}
          ?disabled=${o||!n}
          data-testid="cc-class-${t}"
          @click=${()=>this._select(t)}
        >
          <div class="class-name">${n?.name??t}</div>
          <div class="class-stat">${n?`${n.stat} · ${n.resource}`:""}</div>
          ${o?g`<div class="class-locked">unlocks after Act III</div>`:g`<div class="class-stat">${n?.baseHp} HP · ${n?.baseAtk} atk</div>`}
        </button>
      `});return g`
      <div class="panel">
        <h1>New Character</h1>
        <div class="subtitle">Choose a class. Hardcore is one life — death deletes the slot.</div>
        <div class="classes">${e}</div>
        <label class="row">
          <span>Character name</span>
          <input
            type="text"
            data-testid="cc-name"
            maxlength="24"
            .value=${this._characterName}
            @input=${t=>{this._characterName=t.target.value}}
          />
        </label>
        <label class="row">
          <span>Hardcore (permadeath)</span>
          <input
            type="checkbox"
            data-testid="cc-hardcore"
            .checked=${this._hardcore}
            @change=${t=>{this._hardcore=t.target.checked}}
          />
        </label>
        ${this._hardcore?g`<div class="hardcore-note">
              On death, your save slot is deleted. No respawn.
            </div>`:null}
        <div class="actions">
          <button
            class="begin"
            data-testid="cc-begin"
            ?disabled=${!this._characterName.trim()}
            @click=${()=>this._submit()}
          >Begin</button>
        </div>
      </div>
    `}};ae.styles=B`
    :host {
      position: absolute;
      inset: 0;
      pointer-events: auto;
      background: rgba(6, 6, 8, 0.92);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 50;
      font-family: system-ui, sans-serif;
      color: #d8d2bf;
    }
    :host([open]) {
      display: flex;
    }
    .panel {
      background: rgba(20, 18, 16, 0.98);
      border: 1px solid #4a463d;
      border-radius: 8px;
      padding: 28px 32px;
      box-sizing: border-box;
      width: min(560px, calc(100vw - 20px));
      max-height: calc(100% - 20px);
      overflow-y: auto;
      box-shadow: 0 8px 36px rgba(0, 0, 0, 0.7);
    }
    h1 {
      font-size: 18px;
      letter-spacing: 0.22em;
      text-transform: uppercase;
      margin: 0 0 4px 0;
      opacity: 0.92;
    }
    .subtitle {
      font-size: 12px;
      opacity: 0.55;
      margin-bottom: 20px;
    }
    label.row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 0;
      border-bottom: 1px dashed #2c2a26;
      font-size: 13px;
    }
    label.row > span { opacity: 0.85; }
    input[type='text'] {
      background: #0e0d0c;
      color: #d8d2bf;
      border: 1px solid #4a463d;
      font-family: inherit;
      font-size: 13px;
      padding: 4px 8px;
      width: 200px;
    }
    input[type='checkbox'] { transform: scale(1.2); }
    .classes {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 10px;
      margin: 12px 0 4px 0;
    }
    @media (max-width: 520px) {
      .panel { padding: 18px; }
      .classes { grid-template-columns: 1fr; gap: 5px; }
      .class-card { min-height: 48px; }
      input[type='text'] { width: min(200px, 52vw); font-size: 16px; }
    }
    .class-card {
      background: #1a1816;
      border: 1px solid #2c2a26;
      border-radius: 4px;
      padding: 12px;
      cursor: pointer;
      text-align: left;
      color: inherit;
      font-family: inherit;
      transition: background 0.12s, border-color 0.12s;
    }
    .class-card:hover:not(:disabled) {
      background: #252320;
      border-color: #4a463d;
    }
    .class-card.selected {
      background: #2c2a26;
      border-color: #c8b878;
      box-shadow: 0 0 0 1px #c8b878 inset;
    }
    .class-card:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }
    .class-name {
      font-size: 14px;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    .class-stat {
      font-size: 11px;
      opacity: 0.7;
      margin-bottom: 6px;
    }
    .class-locked {
      font-size: 10px;
      opacity: 0.55;
      font-style: italic;
    }
    .hardcore-note {
      font-size: 11px;
      opacity: 0.55;
      margin-top: 4px;
      font-style: italic;
    }
    .actions {
      margin-top: 20px;
      display: flex;
      justify-content: flex-end;
    }
    .begin {
      background: #2c2a26;
      color: #d8d2bf;
      border: 1px solid #c8b878;
      border-radius: 3px;
      padding: 8px 24px;
      cursor: pointer;
      font-family: inherit;
      font-size: 13px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
    }
    .begin:hover { background: #3a3833; }
    .begin:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
  `;ae.properties={open:{type:Boolean,reflect:!0}};je([S()],ae.prototype,"_classId",2);je([S()],ae.prototype,"_characterName",2);je([S()],ae.prototype,"_hardcore",2);je([S()],ae.prototype,"_sealwardenUnlocked",2);ae=je([F("wyrd-character-creation")],ae);const di="1.0.0",ui="catacombs-1",Il="frostvein-1",El="cinderfall-1",Cl="Wyrdling",Tl=2e3,Ml=3e3,gn="hollow-bishop",Et="worm-mother",ye="pact-bearer",xe="pinnacle";function Ct(e){return e===gn||e===Et||e===ye||e===xe}async function Pl(){const e=document.getElementById("app"),t=document.getElementById("hud");if(!e||!t)throw new Error("#app or #hud missing");const n=new Oi;await n.init({background:"#0a0a0c",resizeTo:window,antialias:!1,resolution:Math.min(window.devicePixelRatio,matchMedia("(pointer: coarse)").matches?1.35:2),preference:"webgl",autoDensity:!0}),e.appendChild(n.canvas),n.canvas.style.touchAction="none",n.ticker.maxFPS=matchMedia("(pointer: coarse)").matches?45:60;const o=new O;o.label="camera",n.stage.addChild(o);const i=new O;i.label="world",i.sortableChildren=!0,o.addChild(i);const a=Qo(),r=a.map;Eo(i,r),bn(i,a.id);const l=new H;l.visible=!1,i.addChild(l);const s={get w(){return f.dungeon.w},get h(){return f.dungeon.h},isWalkable:(y,b)=>Y(f.dungeon,y,b)},c=aa(Bt,a.playerEntry),d=K(i,c,Fa()),u=Wa(t);u.set(c.hp,c.derivedStats.maxHp);const p=er(t),m=Q(Bt);p.set(c.resource??0,m.resourceMax,m.resourceColor,Wt(m.resource));const x=Or(t);_e(n,o,c.tile);const f={app:n,camera:o,world:i,target:l,hpBar:u,resourceBar:p,skillCdAt:new Map,lastTickMs:0,tooltip:x,player:d,enemies:[],npcs:[],tileSprites:[],inventory:Pr(),saveAdapter:Ws(),settings:At(),currentZone:a,dungeon:r,grid:s,groundItems:[],playerDeadAt:0,enemyRespawnQueue:[],killCount:0,endingSeen:!1,echoTier:0,echoFloor:1,hardcore:!1,activeSaveSlot:1,hoveringItemId:null,playerPath:null,playerPathIx:0,pendingZoneTarget:null,pendingNpcInteract:null,quests:fs(),characterName:Cl,saveCreatedAt:Date.now(),hollowBishopPhase:1,wormMotherPhase:1,pactBearerPhase:1,pinnaclePhase:1};hi(f),fi(f.settings.video.fontScale);const k=Kl(t);P(f),Wl(f),ec(f),Bl(f),Fl(f),n.ticker.add(y=>tc(f,y.lastTime)),document.addEventListener("visibilitychange",()=>{f.lastTickMs=0,document.hidden?n.ticker.stop():n.ticker.start()});const $=["inventory","character","settings"];for(const y of $)document.querySelector('[data-panel="'+y+'"]')?.addEventListener("click",()=>{for(const b of $)b!==y&&T({id:b,open:!1});T({id:y})});Ql(f,k).catch(y=>console.warn("character-creation check failed:",y)),bi(f),window.__wyrdloom={get playerTile(){return{...c.tile}},get playerHp(){return c.hp},get playerAlive(){return c.alive},get playerAtk(){return c.derivedStats.atk},get playerMaxHp(){return c.derivedStats.maxHp},get goal(){return c.goal?{...c.goal}:null},get attackTarget(){return c.attackTarget},get enemies(){return f.enemies.map(y=>({id:y.actor.id,tile:{...y.actor.tile},hp:y.actor.hp,alive:y.actor.alive}))},get groundItems(){return f.groundItems.map(y=>({uid:y.item.uid,name:y.item.name,rarity:y.item.rarity,slot:y.item.slot,tile:{...y.tile},affixCount:y.item.affixes.length}))},get equipped(){return Object.entries(c.equipment).map(([y,b])=>({slot:y,uid:b.uid,name:b.name,rarity:b.rarity}))},get inventory(){return f.inventory.slots.map(y=>({uid:y.item.uid,name:y.item.name,rarity:y.item.rarity,slot:y.item.slot,x:y.x,y:y.y}))},get hotbar(){return _.hotbar.map(y=>y?{skillId:y.skillId,label:y.label}:null)},get dungeon(){return{seed:f.dungeon.seed,w:f.dungeon.w,h:f.dungeon.h,roomCount:f.dungeon.rooms.length,entrance:{...D(f.dungeon.entrance)},boss:{...D(f.dungeon.boss)}}},isFloor(y,b){return Y(f.dungeon,y,b)},get zoneId(){return f.currentZone.id},get npcs(){return f.npcs.map(y=>({id:y.def.id,kind:y.def.kind,name:y.def.name,tile:{...y.def.tile}}))},get quests(){return Object.values(f.quests.progress).map(y=>({id:y.id,status:y.status,current:y.current}))},get hollowBishopPhase(){return f.hollowBishopPhase},get pactBearerPhase(){return f.pactBearerPhase},get pinnaclePhase(){return f.pinnaclePhase},get echoTier(){return f.echoTier},get echoFloor(){return f.echoFloor},get wormMotherPhase(){return f.wormMotherPhase},get classId(){return f.player.actor.classId??null},get resource(){return f.player.actor.resource??0},get resourceMax(){return(f.player.actor.classId?Q(f.player.actor.classId):void 0)?.resourceMax??0},version:di,dev:{setPlayerHp(y){c.hp=Math.max(0,Math.min(c.derivedStats.maxHp,y)),c.hp===0&&c.alive?(c.alive=!1,f.playerDeadAt=f.app.ticker.lastTime,f.hpBar.set(0,c.derivedStats.maxHp),f.hpBar.setDead(!0),f.player.node.visible=!1):f.hpBar.set(c.hp,c.derivedStats.maxHp)},forceDrop(y,b){const v=zt({monsterLevel:5,seed:y});if(!v)return;let w;if(b)w={...b};else{const A=f.enemies[0];if(!A)return;w={...A.actor.tile}}const E=ie(f.world,f.app.ticker,v,w);f.groundItems.push(E)},giveItem(y){const b=zt({monsterLevel:5,seed:y});b&&Be(f.inventory)&&(Re(f.inventory,b),P(f))},openPanel(y){T({id:y,open:!0})},closeAllPanels(){for(const y of["inventory","character","bind","imbuer","echo-portal","settings"])T({id:y,open:!1})},equipFromInventoryByUid(y){yi(f,y)},unequipSlot(y){xi(f,y)},walkTo(y,b){return Y(f.dungeon,y,b)?(le(f,{tx:y,ty:b},null),f.playerPath?f.playerPath.length:0):0},setClass(y){const b=Q(y);return b?y==="sealwarden"&&!f.endingSeen?(console.warn("Sealwarden is locked until the Pact-Bearer falls."),!1):(c.classId=y,c.resource=0,c.stats={maxHp:b.baseHp,atk:b.baseAtk,atkRange:1,atkCooldownMs:b.baseAtkCooldownMs,aggroRange:0,moveCooldownMs:b.baseMoveCooldownMs},Ge(f),c.hp=c.derivedStats.maxHp,f.hpBar.set(c.hp,c.derivedStats.maxHp),f.resourceBar.set(0,b.resourceMax,b.resourceColor,Wt(b.resource)),f.skillCdAt.clear(),P(f),!0):!1},teleportPlayer(y,b){return Y(f.dungeon,y,b)?(c.tile={tx:y,ty:b},c.goal=null,c.attackTarget=null,f.playerPath=null,J(f.player.node,c),_e(f.app,f.camera,c.tile),!0):!1},teleportEnemy(y,b,v){if(!Y(f.dungeon,b,v))return!1;const w=f.enemies.find(E=>E.actor.id===y);return w?(w.actor.tile={tx:b,ty:v},J(w.node,w.actor),!0):!1},attackEnemy(y){const b=f.enemies.find(v=>v.actor.id===y&&v.actor.alive);return b?(le(f,{...b.actor.tile},b.actor.id),!0):!1},changeZone(y){Ve(f,y,f.currentZone.id)},async saveNow(y=1){await W(f,y)},async loadSlot(y=1){return await gi(f,y)},async deleteSlot(y=1){await f.saveAdapter.remove(y)},async listSlots(){return(await f.saveAdapter.list()).map(b=>({slot:b.slot,characterName:b.characterName,zoneId:b.zoneId,updatedAt:b.updatedAt,version:b.version}))},async openNpcByKind(y){const b=f.npcs.find(v=>v.def.kind===y);return b?(vn(f,b.def),!0):!1}}}}function Wt(e){return e.charAt(0).toUpperCase()+e.slice(1)}function Nl(e){if(!e.classId||e.resource===void 0)return;const t=Q(e.classId);t&&(e.resource=Math.min(t.resourceMax,e.resource+t.resourceOnHit))}function Dl(e,t){if(!e.classId||e.resource===void 0)return;const n=Q(e.classId);if(!n||n.resourceRegen===0)return;const o=e.resource+n.resourceRegen*t/1e3;e.resource=Math.max(0,Math.min(n.resourceMax,o))}function Ol(e,t,n){const o=e.player.actor,i=tr(t);if(!i||!i.implemented||i.kind==="basic"||!o.classId||o.resource===void 0||!Q(o.classId))return!1;const r=e.skillCdAt.get(t)??Number.NEGATIVE_INFINITY;if(n-r<i.cooldownMs||o.resource<i.cost)return!1;if(i.kind==="aoe"){const l=Math.floor(o.derivedStats.atk*i.damageMul);for(const s of e.enemies){if(!s.actor.alive||vt(o,s.actor)>1)continue;s.actor.hp=Math.max(0,s.actor.hp-l);const c=s.actor.hp===0&&s.actor.alive;if(!e.settings.video.reduceMotion){wn(s,n);const d=V(s.actor.tile.tx,s.actor.tile.ty);nn(e.world,d.sx,d.sy,l,c,e.app.ticker)}c?(s.actor.alive=!1,s.actor.attackTarget=null,s.actor.goal=null,s.node.visible=!1,pi(e,s,n)):Ct(s.actor.id)&&mi(e,s)}}else if(i.kind==="mobility"){const l=e.playerPath;if(!l||l.length===0)return!1;const s=e.playerPathIx,c=Math.min(l.length-1,s+5),d=l[c];if(!d)return!1;o.tile={tx:d.tx,ty:d.ty},J(e.player.node,o),_e(e.app,e.camera,o.tile),e.playerPathIx=c}return o.resource=Math.max(0,o.resource-i.cost),e.skillCdAt.set(t,n),!0}function pi(e,t,n){const o=t.actor.id,i=Ct(o);e.killCount+=1;const a=e.killCount%10===0;if(a){const d=e.player.actor;d.stats={...d.stats,atk:d.stats.atk+2,maxHp:d.stats.maxHp+8},Ge(e),d.hp=Math.min(d.derivedStats.maxHp,d.hp+8),e.hpBar.set(d.hp,d.derivedStats.maxHp)}const r=i?`boss-${o}-${e.killCount}`:`${o}-${e.killCount}-${Math.floor(n)}`,l=i?o===xe?20+e.echoTier:o===ye?20:o===Et?16:12:e.currentZone.id==="echo"?Math.max(5,5+e.echoTier):5,c=zt({monsterLevel:l,seed:r,guaranteed:i,mythic:o===xe});if(c){const d={...t.actor.tile},u=ie(e.world,e.app.ticker,c,d);e.groundItems.push(u)}if(!i){const d=wr({monsterLevel:l,seed:r});if(d){const u={...t.actor.tile},p=ie(e.world,e.app.ticker,d,u);e.groundItems.push(p)}}if(i){const u=vr({seed:r},{forced:o===ye});if(u){const p={...t.actor.tile},m=ie(e.world,e.app.ticker,u,p);e.groundItems.push(m)}}if(i){const d=ys(e.quests,o);for(const u of d)pt(e.quests,u);W(e).catch(u=>console.error("autoSave failed:",u)),o===ye&&!e.endingSeen&&window.dispatchEvent(new CustomEvent(Jt)),o===xe&&(e.echoTier=0,e.echoFloor=1,setTimeout(()=>Ve(e,"whitestone","echo"),800))}else{const d=ms(e.quests,e.currentZone.id);for(const u of d)pt(e.quests,u);(a||d.length)&&W(e).catch(u=>console.error("autoSave failed:",u))}P(e),i||e.enemyRespawnQueue.push({id:o,spawnAt:n+Ml})}function K(e,t,n){const o=new O;o.label=`actor:${t.id}`;const i=Za();return o.addChild(n),o.addChild(i),e.addChild(o),J(o,t),{actor:t,node:o,flash:i,flashUntil:0}}function Hl(e,t){const n=new O;n.label=`npc:${t.id}`;const o=Xa(t.kind);n.addChild(o);const{sx:i,sy:a}=V(t.tile.tx,t.tile.ty);return n.position.set(i,a),n.zIndex=ge(t.tile.tx,t.tile.ty)+.4,e.addChild(n),{def:t,node:n}}function fi(e){typeof document>"u"||document.documentElement.style.setProperty("--wyrd-font-scale",String(e))}function ql(e){if(e==="none")return null;const t=new go;switch(e){case"deuteranopia":t.hue(15,!1),t.saturate(-.1,!0);break;case"protanopia":t.hue(-12,!1),t.saturate(-.15,!0);break;case"tritanopia":t.hue(25,!1),t.saturate(-.05,!0);break}return t}function bn(e,t){const n=new go;switch(t){case"whitestone":n.brightness(1.05,!1),n.tint(16771512,!0);break;case"catacombs":n.saturate(-.25,!1),n.tint(10135232,!0),n.brightness(.85,!0);break;case"frostvein":n.saturate(-.15,!1),n.tint(12114160,!0),n.brightness(1.05,!0);break;case"cinderfall":n.saturate(.05,!1),n.tint(16756848,!0),n.brightness(.95,!0);break;case"echo":n.saturate(-.3,!1),n.tint(10128080,!0),n.brightness(.75,!0);break}const o=ql(At().video.colorBlind);e.filters=o?[n,o]:[n]}function Rl(e){for(const t of e.tileSprites)t.destroy({children:!0});e.tileSprites=[];for(const t of e.enemies)t.node.destroy({children:!0});e.enemies=[];for(const t of e.npcs)t.node.destroy({children:!0});e.npcs=[];for(const t of e.groundItems)t.destroy();e.groundItems=[],e.enemyRespawnQueue=[],e.hollowBishopPhase=1,e.wormMotherPhase=1,e.pactBearerPhase=1,e.pinnaclePhase=1}function hi(e,t){if(e.npcs=[],e.enemies=[],e.currentZone.id==="whitestone"){for(const n of _s)e.npcs.push(Hl(e.world,n));return}if(e.currentZone.id==="catacombs"){const n=e.currentZone.map,o=X("grunt-1","enemy",ce,{tx:n.entrance.x+n.entrance.w-1,ty:n.entrance.y+n.entrance.h-1});e.enemies.push(K(e.world,o,rt()));const i=D(n.boss),a=X(gn,"enemy",ko,i);e.enemies.push(K(e.world,a,Ua())),e.hollowBishopPhase=1;return}if(e.currentZone.id==="frostvein"){const n=e.currentZone.map,o=X("grunt-fv-1","enemy",ce,{tx:n.entrance.x+n.entrance.w-1,ty:n.entrance.y+n.entrance.h-1});e.enemies.push(K(e.world,o,rt()));const i=D(n.boss),a=X(Et,"enemy",$o,i);e.enemies.push(K(e.world,a,ja())),e.wormMotherPhase=1;return}if(e.currentZone.id==="cinderfall"){const n=e.currentZone.map,o=X("grunt-cf-1","enemy",ce,{tx:n.entrance.x+n.entrance.w-1,ty:n.entrance.y+n.entrance.h-1});e.enemies.push(K(e.world,o,rt()));const i=D(n.boss),a=X(ye,"enemy",So,i);e.enemies.push(K(e.world,a,Va())),e.pactBearerPhase=1;return}e.currentZone.id==="echo"&&Ll(e)}function Ll(e){const t=e.currentZone.map,n=Math.max(1,e.echoTier),o=Math.max(1,Math.min(5,e.echoFloor));if(o<5){const l=Math.min(6,1+Math.floor((n+o)/2)),s={...ce,maxHp:Math.floor(ce.maxHp*(1+n*.15)),atk:Math.floor(ce.atk*(1+n*.15)),atkCooldownMs:Math.max(380,ce.atkCooldownMs-n*30)};for(let c=0;c<l;c++){const d=t.rooms[c%t.rooms.length]??t.entrance,u={tx:d.x+c%d.w,ty:d.y+Math.floor(c/d.w)%d.h};if(!Y(e.dungeon,u.tx,u.ty))continue;const p=X(`echo-grunt-${n}-${o}-${c}`,"enemy",s,u);e.enemies.push(K(e.world,p,rt()))}return}const i=D(t.boss),a={...Qe,maxHp:Math.floor(Qe.maxHp*(1+n*.2)),atk:Math.floor(Qe.atk*(1+n*.12))},r=X(xe,"enemy",a,i);e.enemies.push(K(e.world,r,Ga())),e.pinnaclePhase=1}function Ve(e,t,n,o=!0){let i;t==="whitestone"?i=Qo():t==="frostvein"?i=Es(Il):t==="cinderfall"?i=Ms(El):t==="echo"?i=Ds({tier:e.echoTier>0?e.echoTier:1,floor:e.echoFloor}):i=Ss(ui),Rl(e),e.tileSprites=Eo(e.world,i.map),bn(e.world,i.id),e.currentZone=i,e.dungeon=i.map;const a=(n&&i.entryFromZone?.[n])??i.playerEntry;e.player.actor.tile={...a},e.player.actor.goal=null,e.player.actor.attackTarget=null,e.playerPath=null,e.playerPathIx=0,e.pendingZoneTarget=null,e.pendingNpcInteract=null,J(e.player.node,e.player.actor),_e(e.app,e.camera,e.player.actor.tile),e.target.visible=!1,hi(e),_.zoneId=i.id;const r=hs(e.quests,i.id);for(const l of r)pt(e.quests,l);P(e),o&&W(e).catch(l=>console.error("autoSave failed:",l))}function Bl(e){e.world.eventMode="static",e.world.hitArea={contains:()=>!0},e.world.on("pointerdown",t=>{if(!e.player.actor.alive)return;const n=e.world.toLocal(t.global),o=wo(...Object.values(vo(n.x,n.y)));if(o.tx<0||o.ty<0||o.tx>=e.dungeon.w||o.ty>=e.dungeon.h)return;const i=vs(e.currentZone,o.tx,o.ty);if(i){e.pendingNpcInteract=null,e.pendingZoneTarget=i.target,le(e,o,null),Ce(e,o,!1);return}const a=e.npcs.find(s=>s.def.tile.tx===o.tx&&s.def.tile.ty===o.ty);if(a){e.pendingZoneTarget=null,e.pendingNpcInteract=a.def.id;const s=zl(e,a.def.tile);s?(le(e,s,null),Ce(e,o,!1)):vn(e,a.def);return}const r=e.groundItems.find(s=>s.tile.tx===o.tx&&s.tile.ty===o.ty);if(r){r.tile.tx===e.player.actor.tile.tx&&r.tile.ty===e.player.actor.tile.ty?jl(e,r):(e.pendingZoneTarget=null,e.pendingNpcInteract=null,le(e,o,null));return}const l=e.enemies.find(s=>s.actor.alive&&s.actor.tile.tx===o.tx&&s.actor.tile.ty===o.ty);if(l){e.pendingZoneTarget=null,e.pendingNpcInteract=null,le(e,{...l.actor.tile},l.actor.id),Ce(e,o,!0);return}Y(e.dungeon,o.tx,o.ty)&&(e.pendingZoneTarget=null,e.pendingNpcInteract=null,le(e,o,null),Ce(e,o,!1))})}function zl(e,t){const n=[1,-1,0,0],o=[0,0,1,-1];for(let i=0;i<4;i++){const a=t.tx+n[i],r=t.ty+o[i];if(Y(e.dungeon,a,r))return{tx:a,ty:r}}return null}function vn(e,t){e.pendingNpcInteract=null,window.dispatchEvent(new CustomEvent("wyrdloom:npc-dialog-open",{detail:{kind:t.kind,npcName:t.name}})),t.kind==="imbuer"&&T({id:"imbuer",open:!0}),t.kind==="wyrdkeeper"&&T({id:"echo-portal",open:!0})}function le(e,t,n){const o=e.player.actor;o.attackTarget=n,o.goal=t;const i=tn(e.grid,o.tile,t);e.playerPath=i,e.playerPathIx=0,i&&Ce(e,t,n!==null)}function Fl(e){e.world.on("pointermove",t=>{const n=e.world.toLocal(t.global),o=wo(...Object.values(vo(n.x,n.y))),i=e.groundItems.find(a=>a.tile.tx===o.tx&&a.tile.ty===o.ty);if(i){const a=e.player.actor.equipment[i.item.slot];e.tooltip.showFor(i.item,a,t.global.x,t.global.y),e.hoveringItemId=i.item.uid}else e.tooltip.hide(),e.hoveringItemId=null}),e.world.on("pointerleave",()=>{e.tooltip.hide(),e.hoveringItemId=null})}const Ul={[gn]:{baseStats:ko,mods:ea,phaseField:"hollowBishopPhase"},[Et]:{baseStats:$o,mods:ta,phaseField:"wormMotherPhase"},[ye]:{baseStats:So,mods:na,phaseField:"pactBearerPhase"},[xe]:{baseStats:Qe,mods:oa,phaseField:"pinnaclePhase"}};function mi(e,t){const n=t.actor.id;if(!Ct(n))return;const o=Ul[n],i=ia(t.actor.hp,t.actor.stats.maxHp);if(i===e[o.phaseField])return;e[o.phaseField]=i;const a=o.mods[i-1];t.actor.derivedStats={atk:Math.round(t.actor.stats.atk*a.atkMul),maxHp:t.actor.stats.maxHp,armor:t.actor.derivedStats.armor},t.actor.stats={...t.actor.stats,atkCooldownMs:Math.round(o.baseStats.atkCooldownMs*a.cooldownMul)}}function jl(e,t){if(!Be(e.inventory,t.item))return!1;if(Re(e.inventory,t.item),t.item.rarity==="rare"){const n=xs(e.quests);for(const o of n)pt(e.quests,o)}return e.groundItems=e.groundItems.filter(n=>n.item.uid!==t.item.uid),t.destroy(),e.tooltip.hide(),P(e),W(e).catch(n=>console.error("loot save failed:",n)),!0}function yi(e,t){const n=e.inventory.slots.find(a=>a.item.uid===t);if(!n)return;Le(e.inventory,t);const o=e.player.actor,i=Tr(o.equipment,n.item);if(i)if(Be(e.inventory))Re(e.inventory,i);else{const a=ie(e.world,e.app.ticker,i,{...o.tile});e.groundItems.push(a)}Ge(e),P(e)}function xi(e,t){const n=e.player.actor,o=Mr(n.equipment,t);if(o){if(Be(e.inventory))Re(e.inventory,o);else{const i=ie(e.world,e.app.ticker,o,{...n.tile});e.groundItems.push(i)}Ge(e),P(e)}}function Vl(e,t){if(t.length!==3)return;const n=t.map(i=>e.inventory.slots.find(a=>a.item.uid===i)?.item).filter(i=>!!i);if(n.length!==3)return;const o=Ir(n);if(!o.ok||!o.product){console.warn("imbue failed:",o.reason);return}for(const i of t)Le(e.inventory,i);if(Be(e.inventory,o.product))Re(e.inventory,o.product);else{const i=ie(e.world,e.app.ticker,o.product,{...e.player.actor.tile});e.groundItems.push(i)}P(e)}function Gl(e,t){const n=e.inventory.slots.find(r=>r.item.uid===t.gemUid);if(!n||!n.item.gem)return;let o=e.inventory.slots.find(r=>r.item.uid===t.targetUid)?.item,i=null;if(!o)for(const r of["weapon","head","chest","ring"]){const l=e.player.actor.equipment[r];if(l&&l.uid===t.targetUid){o=l,i=r;break}}if(!o)return;const a=Er(o,n.item.gem,t.socketIx);if(!a.ok||!a.item){console.warn("socket failed:",a.reason);return}if(Le(e.inventory,t.gemUid),i)e.player.actor.equipment[i]=a.item,Ge(e);else{const r=e.inventory.slots.find(l=>l.item.uid===t.targetUid);r&&(r.item=a.item)}P(e)}function Zl(e,t){const n=e.inventory.slots.find(i=>i.item.uid===t);if(!n||!n.item.sigil){console.warn("Echo enter: sigil not found in bag");return}const o=n.item.sigil.tier;Le(e.inventory,t),e.echoTier=o,e.echoFloor=1,T({id:"echo-portal",open:!1}),Ve(e,"echo","whitestone"),W(e).catch(i=>console.error("autoSave (echo enter) failed:",i))}function Xl(e,t){const n=e.inventory.slots.find(i=>i.item.uid===t);if(!n)return;Le(e.inventory,t);const o=ie(e.world,e.app.ticker,n.item,{...e.player.actor.tile});e.groundItems.push(o),P(e)}function Ge(e){const t=e.player.actor;t.derivedStats=Po(t.stats.atk,t.stats.maxHp,t.equipment),t.hp=Math.min(t.hp,t.derivedStats.maxHp),e.hpBar.set(t.hp,t.derivedStats.maxHp)}function P(e){const t=document.querySelector("[data-nora-level]"),o="Ур. "+(Math.floor(e.killCount/10)+1)+" · "+e.killCount%10+"/10";t&&t.textContent!==o&&(t.textContent=o);const i=e.player.actor;_.inventory=e.inventory,_.equipment=i.equipment,_.derived=i.derivedStats,_.baseAtk=i.stats.atk,_.baseMaxHp=i.stats.maxHp,_.quests=e.quests,_.zoneId=e.currentZone.id,_.classId=i.classId??null,_.resource=i.resource??0;const a=i.classId?Q(i.classId):void 0;_.resourceMax=a?.resourceMax??0,a&&i.resource!==void 0&&e.resourceBar.set(i.resource,a.resourceMax,a.resourceColor,Wt(a.resource)),Hr()}function Kl(e){const t=document.createElement("wyrd-inventory"),n=document.createElement("wyrd-character"),o=document.createElement("wyrd-bind"),i=document.createElement("wyrd-hotbar"),a=document.createElement("wyrd-questtracker"),r=document.createElement("wyrd-npcdialog"),l=document.createElement("wyrd-imbuer"),s=document.createElement("wyrd-echo-portal"),c=document.createElement("wyrd-settings"),d=document.createElement("wyrd-ending"),u=document.createElement("wyrd-character-creation");return e.appendChild(t),e.appendChild(n),e.appendChild(o),e.appendChild(i),e.appendChild(a),e.appendChild(r),e.appendChild(l),e.appendChild(s),e.appendChild(c),e.appendChild(d),e.appendChild(u),u}function Yl(e){return{playerHp:e.player.actor.hp,playerStatsAtk:e.player.actor.stats.atk,playerStatsMaxHp:e.player.actor.stats.maxHp,classId:e.player.actor.classId??Bt,resource:e.player.actor.resource??0,inventory:e.inventory,equipment:e.player.actor.equipment,hotbar:_.hotbar.map(t=>t?{skillId:t.skillId,label:t.label}:null),zoneId:e.currentZone.id,catacombsSeed:ui,killCount:e.killCount,quests:e.quests,endingSeen:e.endingSeen,hardcore:e.hardcore,...e.echoTier>0?{echoTier:e.echoTier,echoFloor:e.echoFloor}:{}}}async function W(e,t=e.activeSaveSlot){e.activeSaveSlot=t;const n=Xs({characterName:e.characterName,appVersion:di,state:Yl(e),createdAt:e.saveCreatedAt});await e.saveAdapter.save(t,n)}async function gi(e,t=1){const n=await e.saveAdapter.load(t);if(!n)return!1;const o=n.state,i=e.player.actor,a=Q(o.classId);if(!a)throw new Error("Unknown saved character class");return i.classId=o.classId,i.resource=o.resource,i.stats={...i.stats,atk:o.playerStatsAtk,maxHp:o.playerStatsMaxHp,atkCooldownMs:a.baseAtkCooldownMs,moveCooldownMs:a.baseMoveCooldownMs},e.killCount=o.killCount,e.echoTier=o.echoTier??0,e.echoFloor=o.echoFloor??1,e.quests=o.quests,_.hotbar=[...o.hotbar],Ve(e,o.zoneId,null,!1),e.player.actor.hp=o.playerHp,e.inventory.slots=o.inventory.slots,e.player.actor.equipment=o.equipment,e.player.actor.derivedStats=Po(e.player.actor.stats.atk,e.player.actor.stats.maxHp,e.player.actor.equipment),e.player.actor.hp=Math.min(e.player.actor.hp,e.player.actor.derivedStats.maxHp),e.killCount=o.killCount,e.quests=o.quests,e.endingSeen=o.endingSeen,e.echoTier=o.echoTier??0,e.echoFloor=o.echoFloor??1,e.hardcore=o.hardcore,e.activeSaveSlot=t,e.characterName=n.characterName,e.saveCreatedAt=n.createdAt,e.hpBar.set(e.player.actor.hp,e.player.actor.derivedStats.maxHp),P(e),!0}async function Ql(e,t){const n=await e.saveAdapter.list();n[0]&&await gi(e,n[0].slot)||(t.setAttribute("open",""),window.addEventListener(ci,o=>{const i=o.detail;i&&(Jl(e,i),t.removeAttribute("open"))},{once:!0}))}function Jl(e,t){if(t.classId==="sealwarden"&&!(()=>{try{return localStorage.getItem(xn)==="1"}catch{return!1}})()){console.warn("Sealwarden requested at creation but unlock flag missing.");return}e.characterName=t.characterName,e.hardcore=t.hardcore,e.saveCreatedAt=Date.now();const n=window.__wyrdloom?.dev;n?.setClass&&n.setClass(t.classId),W(e,1).catch(o=>console.error("autoSave (character creation) failed:",o))}function Wl(e){window.addEventListener(Ho,t=>{const n=t.detail;n&&yi(e,n.uid)}),window.addEventListener(qo,t=>{const n=t.detail;n&&xi(e,n.slot)}),window.addEventListener(Ro,t=>{const n=t.detail;n&&Xl(e,n.uid)}),window.addEventListener(Lo,t=>{const n=t.detail;n&&Vl(e,n.uids)}),window.addEventListener(Bo,t=>{const n=t.detail;n&&Gl(e,n)}),window.addEventListener(zo,t=>{const n=t.detail;n&&Zl(e,n.sigilUid)}),window.addEventListener("wyrdloom:ending-dismiss",()=>{e.endingSeen=!0;try{localStorage.setItem(xn,"1")}catch{}W(e).catch(t=>console.error("autoSave (post-ending) failed:",t))}),window.addEventListener(si,()=>{e.settings=At(),bn(e.world,e.currentZone.id),fi(e.settings.video.fontScale)}),window.addEventListener(fn,t=>{const n=t.detail;if(!n)return;Ol(e,n.skillId,performance.now())&&P(e)})}function ec(e){window.addEventListener("keydown",t=>{if(t.repeat)return;const n=t.target;if(n&&(n.tagName==="INPUT"||n.tagName==="TEXTAREA"))return;if(t.key.toLowerCase()==="q"){window.dispatchEvent(new CustomEvent(Vt)),t.preventDefault();return}if(t.code==="Escape"){const i=["inventory","character","bind","imbuer","echo-portal","settings"];for(const a of i)T({id:a,open:!1});window.dispatchEvent(new CustomEvent("wyrdloom:npc-dialog-close")),t.preventDefault();return}const o=yl(e.settings,t.code);if(o)switch(t.preventDefault(),o){case"open-inventory":T({id:"inventory"});break;case"open-character":T({id:"character"});break;case"open-bind":T({id:"bind"});break;case"open-imbuer":T({id:"imbuer"});break;case"open-echo-portal":T({id:"echo-portal"});break;case"open-settings":T({id:"settings"});break;case"manual-save":e.currentZone.id==="whitestone"&&W(e).catch(i=>console.error("manual save failed:",i));break;case"skill-1":case"skill-2":case"skill-3":case"skill-4":{const i=Number(o.slice(-1))-1,a=_.hotbar[i];a&&window.dispatchEvent(new CustomEvent(fn,{detail:{slot:i,skillId:a.skillId}}));break}}})}function tc(e,t){if(e.lastTickMs>0){const n=t-e.lastTickMs;if(n>0){const o=e.player.actor.resource??0;Dl(e.player.actor,n),Math.floor(o)!==Math.floor(e.player.actor.resource??0)&&P(e)}}if(e.lastTickMs=t,!e.player.actor.alive&&e.playerDeadAt>0&&t-e.playerDeadAt>=Tl){const n=D(e.dungeon.entrance);An(e.player.actor,n),e.playerPath=null,e.playerPathIx=0,e.playerDeadAt=0,J(e.player.node,e.player.actor),_e(e.app,e.camera,e.player.actor.tile),e.hpBar.set(e.player.actor.hp,e.player.actor.stats.maxHp),e.hpBar.setDead(!1),e.player.node.visible=!0}for(let n=e.enemyRespawnQueue.length-1;n>=0;n--){const o=e.enemyRespawnQueue[n];if(o&&t>=o.spawnAt){const i=e.enemies.find(a=>a.actor.id===o.id);if(i){const a=ic(e);An(i.actor,a),i.node.visible=!0,J(i.node,i.actor)}e.enemyRespawnQueue.splice(n,1)}}e.player.actor.alive&&nc(e,t);for(const n of e.enemies){const o=la(n.actor,e.player.actor,t,e.grid);if(o.moved&&J(n.node,n.actor),o.damage){if(!e.settings.video.reduceMotion){wn(e.player,t);const i=V(e.player.actor.tile.tx,e.player.actor.tile.ty);nn(e.world,i.sx,i.sy,o.damage.amount,!1,e.app.ticker)}e.hpBar.set(e.player.actor.hp,e.player.actor.stats.maxHp),o.damage.killed&&oc(e,t)}}for(const n of[e.player,...e.enemies])n.flash.visible=t<n.flashUntil;bi(e)}function nc(e,t){const n=e.player.actor;if(n.attackTarget){const a=e.enemies.find(r=>r.actor.id===n.attackTarget);if(!a||!a.actor.alive)n.attackTarget=null,n.goal=null,e.playerPath=null,e.target.visible=!1;else if(vt(n,a.actor)<=n.stats.atkRange){if(Ao(n,a.actor,t)){const r=Io(n,a.actor,t);if(!e.settings.video.reduceMotion){wn(a,t);const l=V(a.actor.tile.tx,a.actor.tile.ty);nn(e.world,l.sx,l.sy,r.amount,r.killed,e.app.ticker)}Nl(n),r.killed?(n.attackTarget=null,n.goal=null,e.playerPath=null,e.target.visible=!1,pi(e,a,t)):(Ct(a.actor.id)&&mi(e,a),P(e))}return}else{const r=a.actor.tile;(!n.goal||n.goal.tx!==r.tx||n.goal.ty!==r.ty||!e.playerPath)&&(n.goal={...r},e.playerPath=tn(e.grid,n.tile,n.goal),e.playerPathIx=0)}}if(!e.playerPath||!n.goal||t-n.lastMoveAt<n.stats.moveCooldownMs)return;const o=e.playerPathIx+1,i=e.playerPath[o];if(!i){if(n.goal=null,e.playerPath=null,e.target.visible=!1,e.pendingZoneTarget){const a=e.pendingZoneTarget,r=e.currentZone.id;e.pendingZoneTarget=null,Ve(e,a,r);return}if(e.pendingNpcInteract){const a=e.npcs.find(r=>r.def.id===e.pendingNpcInteract);a&&vn(e,a.def),e.pendingNpcInteract=null}return}n.tile={tx:i.tx,ty:i.ty},e.playerPathIx=o,n.lastMoveAt=t,J(e.player.node,n),_e(e.app,e.camera,n.tile)}function oc(e,t){e.playerDeadAt=t,e.hpBar.set(0,e.player.actor.stats.maxHp),e.hpBar.setDead(!0),e.player.node.visible=!1,e.hardcore&&e.saveAdapter.remove(e.activeSaveSlot).then(()=>console.warn(`Hardcore: save slot ${e.activeSaveSlot} deleted`)).catch(n=>console.error("Hardcore save delete failed:",n))}function wn(e,t){e.flashUntil=t+80}function J(e,t){const{sx:n,sy:o}=V(t.tile.tx,t.tile.ty);e.position.set(n,o),e.zIndex=ge(t.tile.tx,t.tile.ty)+(t.kind==="player"?.5:.6)}function Ce(e,t,n){const o=V(t.tx,t.ty);e.target.clear(),e.target.poly([{x:o.sx,y:o.sy-h/2},{x:o.sx+M/2,y:o.sy},{x:o.sx,y:o.sy+h/2},{x:o.sx-M/2,y:o.sy}]),e.target.stroke({color:n?12077626:12094010,width:2,alpha:.9}),e.target.zIndex=ge(t.tx,t.ty)+1,e.target.visible=!0}function _e(e,t,n){const{sx:o,sy:i}=V(n.tx,n.ty);t.position.set(e.screen.width/2-o,e.screen.height/2-i)}function ic(e){for(let t=0;t<64;t++){const n=Math.floor(Math.random()*e.dungeon.w),o=Math.floor(Math.random()*e.dungeon.h);if(Y(e.dungeon,n,o))return{tx:n,ty:o}}return D(e.dungeon.boss)}function bi(e){const t=document.querySelector('[data-testid="debug-readout"]');if(!t)return;const n=e.player.actor,o=e.enemies[0]?.actor,i=o?`${o.alive?"alive":"dead"} hp ${o.hp}`:"—",a=n.equipment.weapon?.name??"unarmed";t.textContent=`you ${n.tile.tx},${n.tile.ty}  hp ${n.hp}/${n.derivedStats.maxHp}  atk ${n.derivedStats.atk} (${a})  enemy ${i}  loot ${e.groundItems.length}`}Pl().catch(e=>{console.error("boot failed",e);const t=document.querySelector('[data-testid="debug-readout"]');t&&(t.id="wyrd-boot-error",t.textContent="Не удалось открыть Wyrdloom. Проверь поддержку WebGL.")});
