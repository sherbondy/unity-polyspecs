import test from 'node:test';
import assert from 'node:assert/strict';
import {polyScene,polyMath} from '../tools/runtime.mjs';

const M=polyMath(), near=(value,reference,e=2e-6)=>assert(Math.abs(value-reference)<=e,value+' vs '+reference);
const mixDoc={
  "mixers": [
    {
      "name": "Ridge",
      "values": {
        "Output": -3,
        "Motor": -6,
        "Rate": 1,
        "Atmosphere": 0
      },
      "parameters": {
        "Output": 0,
        "Motor": 2,
        "Rate": 5,
        "Atmosphere": 6
      },
      "controls": [
        0,
        1,
        0,
        1,
        0,
        1,
        0,
        1
      ],
      "snapshots": [
        {
          "name": "Outside",
          "changes": [
            0,
            -3,
            2,
            -6,
            4,
            -12,
            5,
            1,
            6,
            0
          ],
          "easing": []
        },
        {
          "name": "Cockpit",
          "changes": [
            0,
            -1,
            2,
            -2,
            4,
            -3,
            5,
            1.5,
            6,
            -20
          ],
          "easing": []
        },
        {
          "name": "Muted",
          "changes": [
            0,
            -80,
            2,
            -80,
            4,
            -80,
            5,
            0.5,
            6,
            -80
          ],
          "easing": []
        }
      ],
      "updateMode": 0,
      "start": 0
    }
  ],
  "voices": {
    "sampleRate": 48000,
    "clips": [],
    "groups": [
      {
        "mixer": 0,
        "name": "Master",
        "path": "Master",
        "parent": -1,
        "volume": 0,
        "pitch": 1,
        "mute": false,
        "solo": false
      },
      {
        "mixer": 0,
        "name": "Motors",
        "path": "Master/Motors",
        "parent": 0,
        "volume": 2,
        "pitch": 3,
        "mute": false,
        "solo": false
      },
      {
        "mixer": 0,
        "name": "Interior",
        "path": "Master/Motors/Interior",
        "parent": 1,
        "volume": 4,
        "pitch": 5,
        "mute": false,
        "solo": false
      },
      {
        "mixer": 0,
        "name": "Wind",
        "path": "Master/Wind",
        "parent": 0,
        "volume": 6,
        "pitch": 7,
        "mute": false,
        "solo": false
      }
    ],
    "effects": true
  }
};
function room(options={}){
    const {mixers,voices}=structuredClone(mixDoc);
    voices.environment=true;
    voices.realVoices=options.channels||32;
    voices.virtualVoices=8;
    voices.clips=[{name:'Silence',track:'test',samples:96000,length:2,channels:2,frequency:48000}];
    const speakers=[{clip:{$sound:0},playOnAwake:false,loop:true}];
    const s=polyScene({v:1,scale:100,origin:[0,0,0],rotation:[0,0,0,1],mixers,voices,
        nodes:[{id:1,name:'Engine',p:[4,0,0],speakers},{id:2,name:'Cockpit',listener:{enabled:true}}]},[],{});
    const mixer=s.decode({$mixer:0}),c=s.map[1].speakers[0],ear=s.map[2].components.AudioListener;
    const call=(x,k,...args)=>s.call(x.$type,k,x,args),read=(k,...a)=>call(c,k,...a),set=(k,v)=>read('set_'+k,v);
    const get=k=>read('get_'+k),control=(k,...a)=>call(mixer,k,...a);
    const scene=k=>control('FindSnapshot',k);
    const advance=(x,scaled=x)=>{s.time.deltaTime=scaled;s.sounds.tick(x)};
    const values=()=>['Output','Motor','Atmosphere','Rate'].map(k=>mixer.values[k]);
    advance(0);
    return {s,mixer,c,ear,call,read,set,get,control,scene,advance,values};
}

test('AudioMixer groups and snapshots share identity, preserve nested gain and normalize weighted blends',()=>{
    const {s,mixer,c,call,control,read,set,advance,scene,values}=room();
    const group=control('FindMatchingGroups','/Interior')[0];
    assert.equal(group,s.decode({$group:2}));
    assert.equal(call(group,'get_audioMixer'),mixer);
    assert.deepEqual(Array.from(control('FindMatchingGroups','Motor'),x=>x.name),['Motors','Interior']);
    assert.equal(scene('outside'),null);
    const a=scene('Outside'),b=scene('Cockpit');
    assert.equal(a,s.decode({$snapshot:[0,0]}));
    assert.equal(call(b,'get_audioMixer'),mixer);
    assert.deepEqual(values(),[-3,-6,0,1]);
    set('outputAudioMixerGroup',group);
    near(s.sounds.level(c.sound),10**(-21/20));
    call(b,'TransitionTo',0);
    assert.deepEqual(values(),[-3,-6,0,1]);
    advance(.01);
    assert.deepEqual(values(),[-1,-2,-20,1.5]);
    read('Play');advance(.125);
    assert.equal(read('get_timeSamples'),9000);
    near(s.sounds.level(c.sound),10**(-6/20));
    for(const weights of [[.25,.75],[1,3]]){
        control('TransitionToSnapshots',[a,b],weights,0);
        advance(.01);
        assert.deepEqual(values(),[-1.5,-3,-15,1.375]);
    }
    assert.equal(control('SetFloat','Motor',-12),1);
    assert.equal(control('SetFloat','not exposed',-3),0);
    call(a,'TransitionTo',0);advance(.01);
    assert.deepEqual(values(),[-3,-12,0,1]);
    assert.equal(control('ClearFloat','Motor'),1);
    assert.equal(values()[1],-12);
    advance(.01);
    assert.deepEqual(values(),[-3,-6,0,1]);
    for(const [snapshots,weights] of [[[b],[1,3]],[[null],[1]],[[a],null],[null,[1]]])
        assert.throws(()=>control('TransitionToSnapshots',snapshots,weights,0));
    assert.throws(()=>control('set_outputAudioMixerGroup',group));
});

test('Mixer update modes, interrupted transitions and override recovery follow the Unity player clock',()=>{
    const {control,scene,values,advance,call}=room();
    call(scene('Cockpit'),'TransitionTo',.32);
    advance(.16,0);
    assert.deepEqual(values(),[-3,-6,0,1]);
    control('set_updateMode',1);
    for(const [time,db,motor,air,pitch] of [
        [.05505437,-2.654377,-5.308754,-3.45623,1.08640575],
        [.11024773,-2.309362,-4.618723,-6.906383,1.17265952],
        [.16544467,-1.964381,-3.928762,-10.356188,1.2589047],
        [.22064495,-1.619327,-3.238653,-13.806735,1.34516835],
        [.2758456,-1.274378,-2.548756,-17.25622,1.43140554],
        [.3310439,-1,-2,-20,1.5]
    ]){
        const copy=room();
        copy.control('set_updateMode',1);
        copy.call(copy.scene('Cockpit'),'TransitionTo',.32);
        copy.advance(time,0);
        copy.values().forEach((v,i)=>near(v,[db,motor,air,pitch][i],.03));
    }
    advance(.16,0);assert.deepEqual(values(),[-2,-4,-10,1.25]);
    control('SetFloat','Motor',-7);
    call(scene('Outside'),'TransitionTo',.08);
    advance(.04,0);assert.deepEqual(values(),[-2.5,-7,-5,1.125]);
    control('ClearFloat','Motor');advance(.04,0);
    assert.deepEqual(values(),[-3,-6,0,1]);
});

test('Distance curve copies, key normalization, scalar replacement and native range handling',()=>{
    const {s,c,call,ear,get,set,read}=room();
    assert.equal(call(ear,'get_velocityUpdateMode'),0);
    call(ear,'set_velocityUpdateMode',2);assert.equal(call(ear,'get_velocityUpdateMode'),2);
    for(const [k,v,limit] of [['pitch',10,10],['dopplerLevel',8,5],['spread',445,360],['reverbZoneMix',2,1.1],['spatialBlend',2,1]]){
        set(k,v);near(get(k),limit);
    }
    const linear=s.call('AnimationCurve','Linear',null,[-.5,1,3,.3]);
    for(let i=0;i<4;i++){
        read('SetCustomCurve',i,linear);
        const copy=read('GetCustomCurve',i);
        assert.notEqual(copy,linear);
        near(copy.keys[0].time,-1/6);near(copy.keys[1].time,1);
        near(copy.keys[0].outTangent,-.6);
        copy.keys.splice(0,1);
        read('SetCustomCurve',i,{keys:[]});
        assert.equal(read('GetCustomCurve',i).keys.length,2);
        assert.throws(()=>read('SetCustomCurve',i,null));
    }
    set('spread',90);near(read('GetCustomCurve',3).keys[0].value,.25);
    set('spatialBlend',.4);near(read('GetCustomCurve',1).keys[0].value,.4);
    assert.equal(read('GetCustomCurve',4),null);
    assert.equal(get('rolloffMode'),0);
    const other=s.call('Object','Instantiate',null,[c]);
    assert.equal(call(other,'get_spread'),90);
    assert.equal(call(other,'GetCustomCurve',0).keys.length,2);
});

test('Attenuation, separation and Doppler follow listener and emitter motion',()=>{
    const {s,c,ear,set,read,advance}=room();
    set('spatialBlend',1);set('maxDistance',7);read('Play');advance(.05);
    near(s.sounds.level(c.sound),.25);
    set('rolloffMode',1);advance(.05);
    near(s.sounds.level(c.sound),.5);
    set('spatialBlend',.5);advance(.05);
    near(s.sounds.level(c.sound),.75);
    near(c.sound.output.azimuth,.5);
    set('spread',180);advance(.05);
    near(c.sound.output.azimuth,0);
    set('rolloffMode',2);set('spatialBlend',1);
    const linear=s.call('AnimationCurve','Linear',null,[0,1,1,0]);
    read('SetCustomCurve',0,linear);advance(.05);
    near(s.sounds.level(c.sound),3/7);
    s.move(c.$node,M.v(5,0,0));advance(.1);
    near(c.sound.output.pitch,343/353);
    s.move(ear.$node,M.v(1,0,0));s.move(c.$node,M.v(6,0,0));advance(.1);
    near(c.sound.output.pitch,1);
    set('dopplerLevel',0);
    s.move(c.$node,M.v(7,0,0));advance(.1);
    near(c.sound.output.pitch,1);
});

test('A virtual voice keeps its cursor and resumes without restarting when priority changes',()=>{
    const {s,c,advance,get,call,read}=room({channels:1});
    const other=s.call('GameObject','AddComponent',c.$node.components.GameObject,[],'AudioSource');
    call(other,'set_clip',get('clip'));
    call(other,'set_priority',2);
    read('Play');call(other,'Play');advance(.1);
    assert.equal(get('isVirtual'),1);
    assert.equal(call(other,'get_isVirtual'),0);
    assert.equal(get('isPlaying'),1);
    assert.equal(get('timeSamples'),4800);
    call(other,'Stop');advance(.1);
    assert.equal(get('isVirtual'),0);
    assert.equal(get('timeSamples'),9600);
});
