// Build the two original test patterns and serve only those files to
// Unity and the macOS Lens Studio Simulator on a loopback port.
import {readFileSync,existsSync,mkdirSync,realpathSync,lstatSync,copyFileSync,constants} from 'node:fs';
import {resolve,join,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

export const patterns=[
    ['Crossing','160x90',30,false],
    ['Echo','128x96',24,true]
];

function createPatterns(directory){
    for(const [name] of patterns)assert(!existsSync(join(directory,name+'.mp4')),'Use an empty Patterns directory.');
    mkdirSync(directory,{recursive:true});
    for(const [name,size,rate,audio] of patterns){
        const args=['-nostdin','-v','error','-n','-f','lavfi','-i','testsrc2=size='+size+':rate='+rate+':duration=2'];
        if(audio)args.push('-f','lavfi','-i','sine=frequency=523:duration=2:sample_rate=48000','-ac','2',
            '-c:a','aac','-b:a','96k','-metadata:s:a:0','language=eng');
        args.push('-c:v','libx264','-pix_fmt','yuv420p','-g',String(rate),'-movflags','+faststart',join(directory,name+'.mp4'));
        execFileSync(process.env.POLYSPECS_FFMPEG||'ffmpeg',args,{timeout:30000});
    }
}

// A signed Projector build contains the port of the server used for its
// reference run. Only serve the two generated media files, even on replay.
export function projectorPort(scene){
    const origin=scene?.webOrigins?.[0];
    const value=typeof origin==='string'&&/^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})$/.exec(origin);
    const port=value&&Number(value[1]);
    assert(Array.isArray(scene?.webOrigins)&&scene.webOrigins.length===1&&port>=1024&&port<=65535,
        'Expected a Projector loopback origin with an unprivileged port');
    const movies=scene.nodes.flatMap(n=>n.videoPlayers||[]);
    assert(movies.some(v=>v.url===origin+'/Crossing.mp4'),'Check the exported media origin');
    return port;
}

function previousPort(lab){
    const folder=join(realpathSync(lab),'Builds');
    function local(path){
        assert(realpathSync(path)===path&&lstatSync(path).isFile(),'Use a local file from the Films build');
        return readFileSync(path,'utf8');
    }
    const root=local(join(folder,'latest-projector.txt')).trim();
    assert(/^Projector-[a-f0-9]{32}$/.test(basename(root))&&join(folder,basename(root))===root,
        'Use the latest Projector build in this Films project');
    return projectorPort(JSON.parse(local(join(root,'scene.json'))));
}

export function servePatterns(files,record=()=>{}){
    return createServer((req,res)=>{
        const fail=(status,headers={})=>{res.writeHead(status,headers);res.end()};
        if(req.method!=='HEAD'&&req.method!=='GET')return fail(405,{Allow:'GET, HEAD'});
        const bytes=files.get(req.url);
        if(!bytes)return fail(404);
        const range=req.headers.range;
        const size=bytes.length;
        const invalid=()=>fail(416,{'Content-Range':'bytes */'+size});
        let start=0,end=size-1;
        const headers={'Cache-Control':'no-store','Content-Type':'video/mp4','Accept-Ranges':'bytes'};
        if(range!==undefined){
            const match=/^bytes=(\d*)-(\d*)$/.exec(range);
            if(!match||!(match[1]||match[2]))return invalid();
            if(!match[1])start=Math.max(0,size-Number(match[2]));
            else{
                start=Number(match[1]);
                if(match[2])end=Math.min(end,Number(match[2]));
            }
            if(start>=size||start>end)return invalid();
            headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
        }
        const length=end-start+1;
        record({file:req.url.slice(1),method:req.method,start,length});
        res.writeHead(range?206:200,{...headers,'Content-Length':length});
        res.end(req.method==='HEAD'?undefined:bytes.subarray(start,end+1));
    });
}

if(import.meta.main||process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const [task,lab]=process.argv.slice(2);
    assert(lab&&basename(lab)==='Films'&&existsSync(join(lab,'ProjectSettings/ProjectVersion.txt')),
        'Use node tools/film-lab.mjs create|serve|replay <path to the private Films project>');
    const directory=join(realpathSync(lab),'Assets/Patterns');
    assert.equal(realpathSync(join(lab,'Assets')),join(realpathSync(lab),'Assets'));
    if(existsSync(directory))assert.equal(realpathSync(directory),directory);
    if(task==='create'){
        const streaming=join(realpathSync(lab),'Assets/StreamingAssets');
        mkdirSync(streaming,{recursive:true});
        assert.equal(realpathSync(streaming),streaming);
        const destination=join(streaming,'Film reel.mp4');
        assert(!existsSync(destination),'Use an empty Films project.');
        createPatterns(directory);
        copyFileSync(join(directory,'Crossing.mp4'),destination,constants.COPYFILE_EXCL);
    }
    else{
        assert(task==='serve'||task==='replay');
        const port=task==='replay'?previousPort(lab):0;
        const files=new Map(patterns.map(([name])=>{
            const local=join(directory,name+'.mp4');
            assert(lstatSync(local).isFile()&&lstatSync(local).size<=500000);
            return ['/'+name+'.mp4',readFileSync(local)];
        }));
        const server=servePatterns(files,row=>console.log(JSON.stringify(row)));
        server.listen(port,'127.0.0.1',()=>console.log('Film lab '+server.address().port));
    }
}
