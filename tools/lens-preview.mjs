// A CLI client for Lens Studio's project-scoped MCP tools. Never logs the bearer token.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const [project, name, json='{}', output] = process.argv.slice(2);
if (!project) throw Error('Usage: node tools/lens-preview.mjs <open Lens project directory> [tool [JSON arguments [output image]]]');
const config=JSON.parse(await readFile(resolve(project,'.mcp.json'),'utf8')).mcpServers['lens-studio'];
const endpoint=new URL(config.url);
if (!['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname) || endpoint.pathname!='/mcp' || endpoint.protocol!=='http:') throw Error('Expected local Lens Studio MCP');
const client=new Client({name:'PolySpecs-Preview',version:'0.1.0'});
try {
  await client.connect(new StreamableHTTPClientTransport(endpoint,{requestInit:{headers:config.headers,redirect:'error'}}));
  const {tools}=await client.listTools();
  if(!name) console.log(tools.map(t=>t.name).join(' '));
  else if(name==='help') console.log(JSON.stringify(tools.filter(t=>t.name.toLowerCase().includes(json.toLowerCase())),null,1));
  else {
    if(!tools.some(t=>t.name===name)) throw Error('Tool unavailable: '+name);
    const args=JSON.parse(json);
    // Opening a project synchronously imports meshes and compiles shaders.
    // Allow that call to finish before sending another editor command.
    const importing=name==='ExecuteEditorCode'&&/\.openProject\s*\(/.test(args.code);
    const options=importing?{timeout:240000}:
        name==='RunAndCollectLogsTool'&&Number(args.maxWindowMs)>30000?
            {timeout:Math.min(660000,Number(args.maxWindowMs)+60000)}:undefined;
    const result=await client.callTool({name,arguments:args},undefined,options);
    for (const part of result.content) {
      if (part.type==='image' && output) await writeFile(output,Buffer.from(part.data,'base64'));
      else if(part.type==='text') console.log(part.text);
    }
    if(result.isError) process.exitCode=1;
  }
} finally { await client.close(); }
