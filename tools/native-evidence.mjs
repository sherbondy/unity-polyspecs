import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {componentEvidence} from './component-evidence.mjs';

const revision='e626a72bc2321cd320e953a0ccf1584cad60f363';
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const upstream={
    'xxhash.c':'5c3591fe6e6c86a619eb26760e9520e37a6fd5152882ab5ad93f912e2a855966',
    'xxhash.h':'17973c0dc49d9854ca26caa191f0e12f7a424b68858d9a78de3860d959d85e4b',
    'LICENSE':'6ffedbc0f7878612d2b23589f1ff2ab15633e1df7963a5d9fc750ec5500c7e7a'
};

export function nativeEvidence(options,units,entries){
    const sources=()=>Object.fromEntries(units.map(name=>[name,sha('Validation/Native/'+name)]));
    const evidence=componentEvidence({...options,tolerance:0,validate(expected,observed,proof){
        const p=proof.plugins;
        assert.equal(p.entries,entries);
        assert.equal(p.revision,revision);
        assert.equal(p.notice,upstream.LICENSE);
        assert.deepEqual(p.inputs,{...sources(),...upstream});
        assert(p.bytes>0&&p.bytes<proof.nativeBytes);
        for(const key of ['arm64','macOS'])assert.match(p[key],/^[a-f0-9]{64}$/);
        assert.notEqual(p.arm64,p.macOS);
        options.validate(expected,observed,proof);
    }});
    function capture(lines,proof,folder){
        const local='.work/SampleLab/Assets/Plugins/';
        for(const [name,pin] of Object.entries(sources()))assert.equal(sha(local+name),pin);
        for(const [name,pin] of Object.entries(upstream))assert.equal(sha(local+'xxhash/'+name),pin);
        const license=readFileSync(local+'xxhash/LICENSE','utf8').trim().replaceAll('\r\n','\n');
        assert(readFileSync(join(folder,'..','Licenses.txt'),'utf8').includes(license));
        assert(readFileSync(join(folder,'Assets','Bridge.js'),'utf8').includes(JSON.stringify(license).slice(1,-1)));
        const report=JSON.parse(readFileSync(join(folder,'..','report.json')));
        const module=join(folder,'Assets','NativeModules','libpolyspecsplugins');
        const elf=readFileSync(module+'.so');
        assert.equal(elf.readUInt16LE(18),183);
        assert.equal(readFileSync(module+'.dylib').readUInt32LE(4),0x100000c);
        assert.equal(sha(module+'.so'),report.pluginSha256);
        proof.plugins={entries:report.nativeImports,arm64:report.pluginSha256,macOS:sha(module+'.dylib'),
            bytes:elf.length,revision,notice:sha(local+'xxhash/LICENSE'),inputs:{...sources(),...upstream}};
        evidence.capture(lines,proof,folder);
    }
    return {capture,verify:evidence.verify};
}
