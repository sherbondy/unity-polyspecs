import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

test('preview failure reports a step without including configuration, private headers or a raw request',async t=>{
    const run=promisify(execFile);
    const dir=await mkdtemp(join(tmpdir(),'polyspecs-preview-'));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const secret=randomUUID();
    const reject=async (data,message)=>{
        await writeFile(join(dir,'.mcp.json'),data);
        await assert.rejects(run(process.execPath,['tools/lens-preview.mjs',dir],{timeout:10000}),err=>{
            assert.equal(err.code,1);
            assert.equal(err.stdout,'');
            assert(!err.stderr.includes(secret));
            assert(!err.stderr.includes('Authorization'));
            assert.match(err.stderr,message);
            return true;
        });
    };
    await reject('{invalid '+secret,/project configuration/);
    const config=url=>JSON.stringify({mcpServers:{'lens-studio':{url,headers:{Authorization:'Bearer '+secret}}}});
    await reject(config('https://example.invalid/mcp'),/Expected local Lens Studio/);
    let seen=false,drop=true;
    const mock=createServer(async (req,res)=>{
        seen=req.headers.authorization==='Bearer '+secret;
        // Drop a local connection after receipt, while the SDK is initializing.
        if(drop)return res.destroy();
        if(req.method!=='POST')return res.writeHead(405).end();
        let body='';
        for await(const chunk of req)body+=chunk;
        const {id,method,params}=JSON.parse(body);
        if(id==null)return res.writeHead(202).end();
        const result=method==='initialize'?
            {protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'Preview',version:'1'}}:
            method==='tools/list'?{tools:[{name:'Test',inputSchema:{type:'object'}}]}:
            {content:[{type:'text',text:'reply '+req.headers.authorization+' '+secret}]};
        res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({jsonrpc:'2.0',id,result}));
    });
    await new Promise((ready,fail)=>mock.once('error',fail).listen(0,'127.0.0.1',ready));
    t.after(()=>mock.close());
    await reject(config('http://127.0.0.1:'+mock.address().port+'/mcp'),/Could not connect to Lens Studio/);
    assert(seen);
    drop=false;
    const {stdout}=await run(process.execPath,['tools/lens-preview.mjs',dir,'Test'],{timeout:10000});
    assert(!stdout.includes(secret));
    assert.equal(stdout.trim(),'reply [redacted] [redacted]');
});
