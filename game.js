import * as THREE from "three";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8bd8f5);
scene.fog = new THREE.Fog(0x8bd8f5, 25, 65);
const camera = new THREE.PerspectiveCamera(65, innerWidth/innerHeight, .1, 120);
camera.position.set(0,8,12);
const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xffffff,0x806044,2));
const sun = new THREE.DirectionalLight(0xffffff,2.2);
sun.position.set(-8,14,9); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); scene.add(sun);

const mat = (color, roughness=.82) => new THREE.MeshStandardMaterial({color,roughness});
const floor = new THREE.Mesh(new THREE.CylinderGeometry(13,13,.8,64),mat(0x66c96b));
floor.position.y=-.55; floor.receiveShadow=true; scene.add(floor);
const top = new THREE.Mesh(new THREE.CylinderGeometry(12.9,12.9,.12,64),mat(0x8de06f));
top.position.y=-.08; top.receiveShadow=true; scene.add(top);
const ring = new THREE.Mesh(new THREE.TorusGeometry(10.5,.18,12,80),mat(0xffd166));
ring.rotation.x=Math.PI/2; ring.position.y=.02; scene.add(ring);
for(let i=0;i<18;i++){
  const a=i/18*Math.PI*2;
  const post=new THREE.Mesh(new THREE.CylinderGeometry(.28,.38,2.2,12),mat(i%2?0xff6b6b:0x4cc9f0));
  post.position.set(Math.cos(a)*11.7,1,Math.sin(a)*11.7); post.castShadow=true; scene.add(post);
  const ball=new THREE.Mesh(new THREE.SphereGeometry(.48,16,12),mat(0xffe16b));
  ball.position.set(Math.cos(a)*11.7,2.2,Math.sin(a)*11.7); scene.add(ball);
}
for(let i=0;i<10;i++){
 const cloud=new THREE.Group();
 for(let j=0;j<4;j++){const c=new THREE.Mesh(new THREE.SphereGeometry(1.1,16,12),mat(0xffffff));c.position.set(j*.8,Math.random()*.35,Math.random()*.3);cloud.add(c);}
 cloud.position.set((Math.random()-.5)*45,9+Math.random()*8,-18-Math.random()*20); cloud.scale.setScalar(.8+Math.random()*.7);scene.add(cloud);
}

const players = new Map();
let myId=null, myColor="#ff6b6b", socket=null, grabbedBy=null, holding=null;
const keys={};
const me={x:0,y:1,z:0,vx:0,vy:0,vz:0,rot:0,ground:false,stun:0,anim:"",animTime:0,koTimer:0};
const clock=new THREE.Clock();
const msg=document.getElementById("message");
const statusEl=document.getElementById("status");
const countEl=document.getElementById("count");
function say(t,ms=1800){msg.textContent=t;msg.style.display="block";clearTimeout(say.timer);say.timer=setTimeout(()=>msg.style.display="none",ms);}

function makeDoll(color){
 const group=new THREE.Group();
 const rig=new THREE.Group();rig.position.y=.9;group.add(rig);
 const bodyMat=mat(color), dark=mat(0x263238), white=mat(0xffffff), black=mat(0x171717);
 const torso=new THREE.Mesh(new THREE.SphereGeometry(.48,20,16),bodyMat); torso.scale.set(.85,1.05,.65);torso.position.y=1.05;torso.castShadow=true;rig.add(torso);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.39,20,16),bodyMat);head.position.y=1.82;head.castShadow=true;rig.add(head);
 for(const x of [-.14,.14]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.055,12,8),white);eye.position.set(x,1.88,.34);rig.add(eye);const pupil=new THREE.Mesh(new THREE.SphereGeometry(.027,10,8),black);pupil.position.set(x,1.88,.39);rig.add(pupil);}
 const mouth=new THREE.Mesh(new THREE.TorusGeometry(.09,.025,8,16,Math.PI),dark);mouth.position.set(0,1.68,.36);mouth.rotation.z=Math.PI;rig.add(mouth);
 const limbs=[],arms=[],legs=[];
 for(const side of [-1,1]){
  const arm=new THREE.Group();arm.position.set(side*.48,1.35,0);
  const upper=new THREE.Mesh(new THREE.CapsuleGeometry(.16,.42,4,8),bodyMat);upper.position.y=-.24;upper.rotation.z=side*-.18;upper.castShadow=true;arm.add(upper);
  const hand=new THREE.Mesh(new THREE.SphereGeometry(.2,14,10),bodyMat);hand.position.set(side*-.04,-.52,.03);arm.add(hand);rig.add(arm);limbs.push(arm);arms.push(arm);
  const leg=new THREE.Group();leg.position.set(side*.23,.58,0);
  const thigh=new THREE.Mesh(new THREE.CapsuleGeometry(.18,.38,4,8),bodyMat);thigh.position.y=-.22;leg.add(thigh);
  const foot=new THREE.Mesh(new THREE.SphereGeometry(.22,14,10),bodyMat);foot.scale.set(1,.65,1.25);foot.position.set(0,-.48,.08);leg.add(foot);rig.add(leg);limbs.push(leg);legs.push(leg);
 }
 rig.children.forEach(child=>child.position.y-=.9);
 group.userData.limbs=limbs;group.userData.arms=arms;group.userData.legs=legs;group.userData.rig=rig;group.userData.torso=torso;group.userData.head=head;
 return group;
}
const myDoll=makeDoll(myColor);scene.add(myDoll);
function addPlayer(p){
 if(p.id===myId)return;
 const doll=makeDoll(p.color);scene.add(doll);
 players.set(p.id,{...p,mesh:doll,target:{x:p.x,y:p.y,z:p.z,rot:p.rot||0},vx:0,vy:0,vz:0,stun:0,anim:"",animTime:0,koTimer:0});
}
function removePlayer(id){const p=players.get(id);if(p){scene.remove(p.mesh);players.delete(id);}}
function animateAction(entity,action){entity.anim=action;entity.animTime=action === "punch" ? .38 : action === "grab" ? .55 : action === "throw" ? .65 : action === "hit" ? .45 : action === "recover" ? .7 : .5;}
function entityFor(id){return id===myId?me:players.get(id);}
function applyPose(doll,entity,dt,phase=0,moving=false){
 const {rig,arms,legs,torso}=doll.userData;
 entity.animTime=Math.max(0,entity.animTime-dt);
 arms[0].rotation.x=Math.sin(phase)*.5;
 arms[1].rotation.x=-Math.sin(phase)*.5;
 legs[0].rotation.x=-Math.sin(phase)*.4;
 legs[1].rotation.x=Math.sin(phase)*.4;
 torso.rotation.z=Math.sin(phase)*.06;
 arms.forEach(arm=>arm.rotation.z=0);
 const t=entity.animTime;
 if(entity.anim==="punch"&&t>0){
  arms[1].rotation.x=-1.65*Math.sin(Math.PI*(1-t/.38));
  torso.rotation.z=-.12*Math.sin(Math.PI*(1-t/.38));
 }else if(entity.anim==="grab"&&t>0){
  arms[0].rotation.z=-.85;arms[1].rotation.z=.85;
  arms[0].rotation.x=arms[1].rotation.x=-.3;
 }else if(entity.anim==="throw"&&t>0){
  arms[0].rotation.x=arms[1].rotation.x=-1.35*Math.sin(Math.PI*(1-t/.65));
  torso.rotation.z=.18*Math.sin(Math.PI*(1-t/.65));
 }else if(entity.anim==="hit"&&t>0){
  arms[0].rotation.x=arms[1].rotation.x=.9;
  torso.rotation.z=.2;
 }else if(entity.anim==="thrown"&&t>0){
  arms[0].rotation.z=-1;arms[1].rotation.z=1;
  arms[0].rotation.x=arms[1].rotation.x=-.9;
  rig.rotation.x=THREE.MathUtils.damp(rig.rotation.x,Math.sin(t*18)*.45,8,dt);
 }else if(entity.anim==="grabbed"&&t>0){
  arms[0].rotation.z=-.55;arms[1].rotation.z=.55;
 }
 if(entity.koTimer>0){
  rig.rotation.z=THREE.MathUtils.damp(rig.rotation.z,Math.PI/2,10,dt);
  arms[0].rotation.x=arms[1].rotation.x=.7;
  legs[0].rotation.x=legs[1].rotation.x=-.55;
 }else{
  rig.rotation.z=THREE.MathUtils.damp(rig.rotation.z,0,8,dt);
 }
 if(entity.anim!=="thrown"||entity.animTime<=0)rig.rotation.x=THREE.MathUtils.damp(rig.rotation.x,0,8,dt);
}

function connect(){
 const proto=location.protocol==="https:"?"wss":"ws";
 socket=new WebSocket(`${proto}://${location.host}`);
 socket.onopen=()=>{statusEl.textContent="🟢 Conectado";socket.send(JSON.stringify({type:"hello",name:localStorage.getItem("mbname")||"Massinha"}));};
 socket.onclose=()=>{statusEl.textContent="🔴 Desconectado";say("Conexão perdida. Atualize a página para tentar novamente.",5000);};
 socket.onerror=()=>{statusEl.textContent="Erro de conexão";};
 socket.onmessage=e=>{
  const m=JSON.parse(e.data);
  if(m.type==="welcome"){myId=m.id;myColor=m.color;myDoll.traverse(o=>{if(o.isMesh&&o.material.color.getHex()===0xff6b6b)o.material.color.set(myColor);});m.players.forEach(addPlayer);say("Bem-vindo ao MASSA BRAWL!");}
  if(m.type==="full")say("Sala cheia! Já existem 8 jogadores.",5000);
  if(m.type==="join"){addPlayer(m.player);say(`${m.player.name} entrou na arena!`);}
  if(m.type==="leave"){removePlayer(m.id);say("Um jogador saiu.");}
  if(m.type==="rename"){const p=players.get(m.id);if(p)p.name=m.name;}
  if(m.type==="move"){
   if(m.id===myId){me.x=m.x;me.y=m.y;me.z=m.z;me.rot=m.rot;}
   else{const p=players.get(m.id);if(p)p.target={x:m.x,y:m.y,z:m.z,rot:m.rot};}
  }
  if(m.type==="count")countEl.textContent=`${m.count} / ${m.max} jogadores`;
  if(m.type==="action"){const actor=entityFor(m.id);if(actor)animateAction(actor,m.action);}
  if(m.type==="hit"){me.vx=m.vx;me.vz=m.vz;me.vy=m.vy;me.ground=false;me.stun=.5;animateAction(me,"hit");say("POW! Você levou um socão!");}
  if(m.type==="grabbed"){grabbedBy=m.by;animateAction(me,"grabbed");say("TE AGARRARAM!");}
  if(m.type==="grabbedTarget"){holding=m.target;animateAction(me,"grab");say("AGARRADO! Aperte Q para jogar!");}
  if(m.type==="released"){
   if(m.id===myId)grabbedBy=null;
   const p=players.get(m.id);if(p)p.grabbedBy=null;
   if(holding===m.id)holding=null;
  }
  if(m.type==="throw"){
   if(m.from===myId){holding=null;animateAction(me,"throw");}
   else{const thrower=players.get(m.from);if(thrower)animateAction(thrower,"throw");}
   if(m.target===myId){grabbedBy=null;me.vx=m.vx;me.vz=m.vz;me.vy=m.vy;me.ground=false;me.stun=1.8;animateAction(me,"thrown");}
   else{const p=players.get(m.target);if(p)animateAction(p,"thrown");}
  }
  if(m.type==="knockout"){
   const target=entityFor(m.id);
   if(target){target.koTimer=m.duration/1000;target.stun=Math.max(target.stun,m.duration/1000);if(target.anim!=="thrown")animateAction(target,"hit");}
   say(m.id===myId?"Você foi nocauteado!":"Nocaute!",m.id===myId?m.duration:1200);
  }
  if(m.type==="recover"){
   const target=entityFor(m.id);if(target){target.koTimer=0;target.stun=0;animateAction(target,"recover");}
   if(m.id===myId)say("Você voltou! Continue lutando!");
  }
  if(m.type==="bonk")say("BOOOOM!");
 };
}
connect();

function send(obj){if(socket&&socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify(obj));}
function action(a){send({type:"action",action:a});}
document.addEventListener("keydown",e=>{keys[e.code]=true;if(e.repeat)return;
 if(e.code==="Space"){jump();}
 if(e.code==="KeyF"||e.code==="KeyJ")action("punch");
 if(e.code==="KeyE")action("grab");
 if(e.code==="KeyQ")action("throw");
});
document.addEventListener("keyup",e=>keys[e.code]=false);
document.addEventListener("mousedown",e=>{if(e.button===0)action("punch");});
function jump(){if(me.ground&&me.stun<=0&&!grabbedBy){me.vy=8;me.ground=false;}}
document.querySelectorAll("[data-action]").forEach(b=>b.addEventListener("pointerdown",e=>{e.preventDefault();const a=b.dataset.action;if(a==="jump")jump();else action(a);}));

const stick=document.getElementById("stick"), knob=document.getElementById("knob");
let stickOn=false,joyX=0,joyY=0;
function setJoy(e){const r=stick.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let dx=e.clientX-cx,dy=e.clientY-cy;const d=Math.hypot(dx,dy),max=36;if(d>max){dx=dx/d*max;dy=dy/d*max;}joyX=dx/max;joyY=dy/max;knob.style.transform=`translate(${dx}px,${dy}px)`;}
stick.addEventListener("pointerdown",e=>{stickOn=true;stick.setPointerCapture(e.pointerId);setJoy(e);});
stick.addEventListener("pointermove",e=>{if(stickOn)setJoy(e);});
function stopJoy(){stickOn=false;joyX=joyY=0;knob.style.transform="translate(0,0)";}
stick.addEventListener("pointerup",stopJoy);stick.addEventListener("pointercancel",stopJoy);

document.getElementById("nameBtn").onclick=()=>{const n=prompt("Qual será seu nome no jogo?",localStorage.getItem("mbname")||"Massinha");if(n){localStorage.setItem("mbname",n.slice(0,16));send({type:"hello",name:n.slice(0,16)});}};
let sendTimer=0,walkTime=0;
function update(dt){
 const forward=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)-joyY;
 const side=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+joyX;
 let dx=side,dz=forward;const len=Math.hypot(dx,dz);if(len>1){dx/=len;dz/=len;}
 const speed=6.2;
 me.stun=Math.max(0,me.stun-dt);me.koTimer=Math.max(0,me.koTimer-dt);
 if(grabbedBy){
  me.vx=me.vy=me.vz=0;
  const holder=players.get(grabbedBy);
  if(holder){me.x=holder.target.x+Math.sin(holder.target.rot)*1.05;me.y=holder.target.y;me.z=holder.target.z+Math.cos(holder.target.rot)*1.05;me.rot=holder.target.rot;}
 }else{
  if(me.stun<=0){me.vx=THREE.MathUtils.damp(me.vx,dx*speed,9,dt);me.vz=THREE.MathUtils.damp(me.vz,dz*speed,9,dt);}
  me.vy-=18*dt;me.x+=me.vx*dt;me.y+=me.vy*dt;me.z+=me.vz*dt;
  if(me.y<1){me.y=1;me.vy=0;me.ground=true;}
  const dist=Math.hypot(me.x,me.z);if(dist>11.8){me.x*=11.8/dist;me.z*=11.8/dist;me.vx*=-.5;me.vz*=-.5;}
  if(len>.1&&me.stun<=0){me.rot=Math.atan2(dx,dz);walkTime+=dt*10;}else walkTime*=.9;
 }
 myDoll.position.set(me.x,me.y-1,me.z);myDoll.rotation.y=me.rot;
 applyPose(myDoll,me,dt,walkTime,len>.1&&!grabbedBy);
 for(const p of players.values()){
   p.stun=Math.max(0,p.stun-dt);p.koTimer=Math.max(0,p.koTimer-dt);
   p.mesh.position.x=THREE.MathUtils.damp(p.mesh.position.x,p.target.x,10,dt);
   p.mesh.position.y=THREE.MathUtils.damp(p.mesh.position.y,p.target.y-1,10,dt);
   p.mesh.position.z=THREE.MathUtils.damp(p.mesh.position.z,p.target.z,10,dt);
   p.mesh.rotation.y=p.target.rot||0;
   applyPose(p.mesh,p,dt,clock.elapsedTime*8,Math.hypot(p.target.x-p.mesh.position.x,p.target.z-p.mesh.position.z)>.1);
 }
 const desired=new THREE.Vector3(me.x,me.y+6,me.z+10);
 camera.position.lerp(desired,1-Math.exp(-4*dt));camera.lookAt(me.x,me.y+.6,me.z);
 sendTimer+=dt;if(sendTimer>.05){sendTimer=0;send({type:"move",x:me.x,y:me.y,z:me.z,rot:me.rot});}
}
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);update(dt);renderer.render(scene,camera);}
animate();
addEventListener("resize",()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
