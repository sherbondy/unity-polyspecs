// Recompress fresh Unity 6.7 inputs with the same archive reader, writer and
// C/C++ codecs as the Lens. Unity Editor must then accept those exact bytes.
import {strict as assert} from 'node:assert';
import {existsSync,readFileSync,mkdirSync,writeFileSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import {verifyBundle} from './bundle-evidence.mjs';

const lab='.work/SampleLab',builds=lab+'/Builds',output=builds+'/ArchiveReadback';
const player='Validation/simulator/bundle67.json',report='Validation/asset-unity67.json';
const runtime='Playground/Packages/com.polyspecs.bridge/Runtime~/';
const read=file=>readFileSync(file,'utf8'),json=file=>JSON.parse(read(file));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const hash=file=>digest(readFileSync(file));
const inputs=['raw','chunk','full','lean','manifest'],modes=[0,2];
const source='Validation/Editor/BundleReadback.cs';
export function verifyArchives(evidence=json(report),proof=json(player)){
    assert.equal(verifyBundle(proof),0);
    assert.equal(evidence.unity,proof.unity);
    assert.match(evidence.unity,/^6000\.7\./);
    assert.equal(evidence.script,hash(source));
    assert.equal(evidence.packageSha256,proof.packageSha256);
    assert.deepEqual(evidence.packs.map(p=>p.input),inputs);
    let checked=0;
    for(const {input,format,serialized,embedded,objects,sha256,crc,repacked} of evidence.packs){
        assert.equal(format,9);assert.equal(serialized,26);
        assert.equal(embedded,input!=='lean');
        assert.equal(objects,input==='manifest'?2:12);
        assert.equal(sha256,proof.player.assets[input]);
        assert(Number.isInteger(crc)&&crc>=0&&crc<=0xffffffff);
        assert.deepEqual(repacked.map(x=>x.method),modes);
        for(const entry of repacked){
            assert.match(entry.hash,/^[0-9a-f]{64}$/);
            assert(Number.isSafeInteger(entry.bytes)&&entry.bytes>0);
            checked+=objects;
        }
    }
    assert.equal(checked,100);
    const expected=evidence.packs.slice(0,3).flatMap(({input,crc,repacked})=>
        repacked.map(({method,hash,bytes})=>({filename:input+'-'+method,hash,crc,bytes,objects:6,
            checkedBytes:262273,mips:5,vertices:4,child:'Tip'})));
    assert.deepEqual(evidence.readback,expected);
    return {objects:checked,unityLoads:expected.length};
}
function prepare(stage){
    const codec=createRequire(import.meta.url)(resolve(process.env.POLYSPECS_ARCHIVE_DRIVER||
        '.work/archive/host/archive_driver.node'));
    const program=['utf8','unityArchive','archiveSchemas','serializedFile'].map(name=>read(runtime+name+'.js')).join('\n');
    const {polyUnityArchive,polySerializedFile,polyArchiveSchemas}=runInNewContext(program+
        '\n;({polyUnityArchive,polySerializedFile,polyArchiveSchemas})');
    const decode=bytes=>Buffer.from(bytes).toString('utf8'),fail=message=>{throw Error(message)};
    const api=polyUnityArchive(codec,decode,fail),parser=polySerializedFile(api,decode,fail,polyArchiveSchemas());
    const folder=lab+'/Assets/StreamingAssets/ArchiveCheck/';
    const index=Object.fromEntries(read(folder+'index.txt').trim().split(/\r?\n/).map(row=>{
        const [id,bytes,crc]=row.split(' ');
        return [id,{bytes:Number(bytes),crc:Number(crc)}];
    }));
    const packs=[];
    if(stage)mkdirSync(output,{recursive:true});
    assert(lstatSync(output).isDirectory());
    for(const input of inputs){
        const source=readFileSync(folder+input),crc=index[input]?.crc??0;
        if(input!=='manifest')assert.equal(source.length,index[input].bytes);
        const archive=api.read(source,crc);
        assert.equal(archive.files.length,1);
        const data=parser.metadata(archive.extract(archive.files[0]));
        assert.equal(data.unity.split('\n')[0],archive.engine);
        const repacked=[];
        for(const method of modes){
            const bytes=api.repack(archive,method),copy=api.read(bytes,crc);
            assert.deepEqual(archive.files,copy.files);
            assert.equal(Buffer.compare(archive.data,copy.data),0);
            const table=parser.metadata(copy.extract(copy.files[0]));
            assert.equal(table.objects.size,data.objects.size);
            for(const row of table.objects.values())parser.readObject(row);
            repacked.push({method,hash:digest(bytes),bytes:bytes.length});
            if(input!=='lean'&&input!=='manifest'){
                const file=join(output,input+'-'+method);
                if(stage&&!existsSync(file))writeFileSync(file,bytes,{flag:'wx'});
                assert(lstatSync(file).isFile());
                assert.equal(hash(file),digest(bytes),'Use the same generated inputs in a fresh ArchiveReadback folder');
            }
        }
        packs.push({input,format:archive.format,serialized:data.format,embedded:!!data.embedded,
            objects:data.objects.size,sha256:digest(source),crc,repacked});
    }
    return packs;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
    const command=process.argv[2];
    if(command==='--stage'){
        prepare(true);
        console.log('Run Validation/Editor/BundleReadback.cs in Unity before recording.');
    }else if(command==='--write'){
        const proof=json(player),{unity,rows}=json(builds+'/archive-readback.json');
        assert.equal(hash(lab+'/AgentScripts/BundleReadback.cs'),hash(source));
        const evidence={unity,script:hash(source),packageSha256:proof.packageSha256,packs:prepare(false),readback:rows};
        verifyArchives(evidence,proof);
        writeFileSync(report,JSON.stringify(evidence,null,2)+'\n');
    }else{
        assert.equal(command,undefined,'Use --stage or --write');
        console.log(verifyArchives());
    }
}
