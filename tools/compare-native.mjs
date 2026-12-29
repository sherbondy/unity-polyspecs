// Replay exports from the Unity editor against the optional CPU module.
// This uses exactly the packet reader and PhysX code linked into the two
// Lens libraries. It exercises neither Lens rendering nor headset timing.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {play,root} from './runtime.mjs';
import {casts,surfaces} from './compare-physics.mjs';

const driver=resolve(root,process.env.POLYSPECS_PHYSICS_DRIVER||'.work/ps-physics/host/world_driver.node');
export const available=existsSync(driver);
export function openDriver(){
    if(!available)throw Error('Build Native~/build-physics.py .work/ps-physics --targets host --node-include <node header directory> first');
    return createRequire(import.meta.url)(driver);
}
const location=key=>resolve(root,'Validation/Fixtures',key);
export function digest(key){
    const hash=createHash('sha256');
    for(const file of ['methods.js','scene.json','reference.json'])hash.update(readFileSync(resolve(location(key),file)));
    return hash.digest('hex');
}
const difference=(a,b,i)=>Math.hypot(a.x-b[i],a.y-b[i+1],a.z-b[i+2]);
const degrees=(r,p)=>{
    const value=r.x*p[3]+r.y*p[4]+r.z*p[5]+r.w*p[6];
    const norm=Math.hypot(r.x,r.y,r.z,r.w)*Math.hypot(p[3],p[4],p[5],p[6]);
    return Math.acos(Math.min(1,Math.abs(value)/norm))*360/Math.PI;
};
const wrap=angle=>Math.abs(((angle+180)%360+360)%360-180);
export function replay(key,native=openDriver()){
    const ref=JSON.parse(readFileSync(resolve(location(key),'reference.json'),'utf8'));
    const app=play(location(key),new Map(),{native}),s=app.state;
    try{
        if(!s.physics.world3D)throw Error(key+' lacks a PhysX world');
        if(!(ref.dt>0)||Math.fround(s.time.fixedDeltaTime)!==Math.fround(ref.dt))
            throw Error('Unity and the exported project must have the same fixed timestep');
        const nodes=ref.names.map(name=>s.find(name));
        const result={unity:ref.unity,fixedTimeStep:ref.dt,bodies:nodes.length,steps:ref.rows.length,
            samples:0,within1mmAnd1deg:0,maxPositionErrorMm:0,maxAngleErrorDegrees:0,
            maxVelocityError:0,maxAngularVelocityError:0,firstMiss:null};
        const hinge=app.script('HingeProbe');
        if(hinge)Object.assign(result,{maxMotorAngleError:0,maxMotorSpeedError:0,maxForceError:0,maxTorqueError:0});
        for(const row of ref.rows){
            // The engine supplies an initial FixedUpdate when the Lens starts.
            app.tick(1,row.step===1?.0001:ref.dt);
            if((hinge||app.script('RigidProbe')).steps!==row.step)throw Error('Unmatched step '+row.step);
            nodes.forEach((n,i)=>{
                const w=s.world(n),b=n.body,t=row.poses[i];
                const mm=difference(w.p,t,0)*1000,angle=degrees(w.q,t);
                const velocity=difference(b.velocity,t,7),spin=difference(b.angular,t,10);
                if(![mm,angle,velocity,spin].every(Number.isFinite))throw Error('Invalid pose for '+n.name);
                result.samples++;
                if(mm<=1&&angle<=1)result.within1mmAnd1deg++;
                else result.firstMiss??={body:n.name,step:row.step};
                result.maxPositionErrorMm=Math.max(result.maxPositionErrorMm,mm);
                result.maxAngleErrorDegrees=Math.max(result.maxAngleErrorDegrees,angle);
                result.maxVelocityError=Math.max(result.maxVelocityError,velocity);
                result.maxAngularVelocityError=Math.max(result.maxAngularVelocityError,spin);
            });
            if(hinge){
                const motor=hinge.rotor.$joint3D;
                const joints=[hinge.pendulum.$node.joints3D[0],hinge.dynamicJoint,hinge.rail];
                result.maxMotorAngleError=Math.max(result.maxMotorAngleError,wrap(motor.angle-row.angle));
                result.maxMotorSpeedError=Math.max(result.maxMotorSpeedError,Math.abs(motor.velocity-row.velocity));
                result.maxForceError=Math.max(result.maxForceError,...joints.map((c,i)=>Math.abs(c.$joint3D.currentForce.y-row.forces[i])));
                result.maxTorqueError=Math.max(result.maxTorqueError,Math.abs(motor.currentTorque.y-row.forces[3]));
            }
        }
        app.tick(1,ref.dt);
        const message=app.messages.find(([topic])=>topic===key+'.results');
        if(!message||app.logs.length)throw Error('Missing trace for '+key+' '+app.logs.join(', '));
        result.checks=Number(message[1].split(' ')[0]);
        return result;
    }finally{s.physics.world3D?.close()}
}
export function nativeReport(native=openDriver()){
    const samples=['rigid','hinges','surfaces','sweeps'];
    const obj={source:'Unity Edit Mode and PolySpecs native CPU replay',sdk:'PhysX 4.1.2',
        host:process.platform+' '+process.arch,
        scope:'Synthetic scenes. Positions in mm, angles in degrees, velocity in m/s, angular velocity in rad/s and motor speed in degrees/s.',
        fixtures:Object.fromEntries(samples.map(k=>[k,digest(k)])),
        rigid:replay('rigid',native),hinges:replay('hinges',native),...surfaces(native),sweeps:casts(native)};
    return JSON.parse(JSON.stringify(obj,(k,v)=>{
        if(typeof v!=='number'||k==='fixedTimeStep')return v;
        if(!Number.isFinite(v))throw Error('Non-finite '+k);
        return +v.toFixed(6);
    }));
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
    const data=JSON.stringify(nativeReport(),null,2)+'\n';
    if(process.argv.includes('--write'))writeFileSync(resolve(root,'Validation/native-physics.json'),data);
    else process.stdout.write(data);
}
