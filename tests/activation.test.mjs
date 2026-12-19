import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';
import {available,openDriver} from '../tools/compare-native.mjs';

const {v}=polyMath();
for(const backend of ['portable','PhysX'])test(backend+' gives a pooled 3D actor live limits on activation',
    {skip:backend==='PhysX'&&!available&&'Build the native replay driver'},()=>{
    const settings={iterations:9,velocityIterations:2,sleepThreshold:.0125,maxAngularVelocity:12,depenetration:11};
    const inactive={mass:2,gravity:0,iterations:0,velocityIterations:0,maxLinearVelocity:0,
        maxAngularVelocity:0,depenetration:0,sleepThreshold:0};
    const s=polyScene({v:1,physicsVersion:67,world3D:settings,nodes:[
        {id:1,active:false},
        {id:2,parent:1,p:[0,0,2],body:inactive,shapes:[{enabled:true,size:[1,1,1],center:[0,0,0]}]},
        {id:3,p:[3,0,7],body:{...inactive,iterations:9,velocityIterations:2,depenetration:11}}
    ]},[],{},backend==='PhysX'?openDriver():null);
    const body=s.component(s.map[2],'Rigidbody'),stop=s.component(s.map[3],'Rigidbody');
    const call=(name,...args)=>s.call('Rigidbody',name,body,args);
    const enable=value=>s.call('GameObject','SetActive',s.map[1].components.GameObject,[value]);
    try{
        assert.equal(!!s.physics.world3D,backend==='PhysX');
        assert.equal(call('get_solverIterations'),0);
        enable(true);
        assert.equal(call('get_mass'),2);
        assert.equal(call('get_solverIterations'),9);
        assert.equal(call('get_solverVelocityIterations'),2);
        assert.equal(call('get_maxLinearVelocity'),1e16);
        assert.equal(call('get_maxAngularVelocity'),12);
        assert.equal(call('get_maxDepenetrationVelocity'),11);
        assert.equal(call('get_sleepThreshold'),.0125);
        for(const key of ['maxLinearVelocity','maxAngularVelocity','sleepThreshold'])
            assert.equal(s.call('Rigidbody','get_'+key,stop,[]),0);
        call('set_linearVelocity',v(2,0,0));
        call('set_angularVelocity',v(0,0,10));
        s.physics.step(.02);
        assert(Math.abs(call('get_position').x-.04)<.0001);
        assert(Math.abs(call('get_angularVelocity').z-10)<.0001);
        call('set_solverIterations',19);
        call('set_solverVelocityIterations',4);
        call('set_maxLinearVelocity',3);
        call('set_maxAngularVelocity',5);
        call('set_maxDepenetrationVelocity',7);
        call('set_sleepThreshold',.03);
        enable(false);
        assert.equal(call('get_maxAngularVelocity'),0);
        enable(true);
        s.physics.step(.02);
        assert.equal(call('get_maxLinearVelocity'),1e16);
        assert.equal(call('get_solverIterations'),19);
        assert.equal(call('get_solverVelocityIterations'),4);
        assert.equal(call('get_maxAngularVelocity'),5);
        assert.equal(call('get_maxDepenetrationVelocity'),7);
        assert.equal(call('get_sleepThreshold'),.03);
    }finally{s.physics.close()}
});
