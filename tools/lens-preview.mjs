// A CLI client for Lens Studio's project-scoped MCP tools. Never logs the bearer token.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const [project, name, json='{}', output] = process.argv.slice(2);
if (!project) throw Error('Usage: node tools/lens-preview.mjs <open Lens project directory> [tool [JSON arguments [output image]]]');
// An HTTP exception may include the complete outbound request deep in its
// cause chain. Report only the step that failed, including during shutdown.
let failed='Could not read the Lens Studio project configuration.';
async function preview(){
  const config=JSON.parse(await readFile(resolve(project,'.mcp.json'),'utf8')).mcpServers['lens-studio'];
  const endpoint=new URL(config.url);
  const secrets=new Set();
  for(const [keyName,value] of Object.entries(config.headers||{})){
    if(/^(?:content-type|accept|user-agent)$/i.test(keyName))continue;
    if(typeof value!=='string'||!value)continue;
    secrets.add(value);
    const key=/^(?:Bearer|Basic)\s+(.+)$/i.exec(value);
    if(key)secrets.add(key[1]);
  }
  const display=text=>{
    for(const secret of secrets)text=text.replaceAll(secret,'[redacted]');
    console.log(text);
  };
  if (!['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname) || endpoint.username || endpoint.password || endpoint.pathname!='/mcp' || endpoint.protocol!=='http:') {
    failed='Expected local Lens Studio MCP';
    return false;
  }
  failed='Could not connect to Lens Studio. Check that the correct project is open.';
  const client=new Client({name:'PolySpecs-Preview',version:'0.1.0'});
  try {
    await client.connect(new StreamableHTTPClientTransport(endpoint,{requestInit:{headers:config.headers,redirect:'error'}}));
    failed='Could not list Lens Studio tools.';
    const {tools}=await client.listTools();
    if(!name) display(tools.map(t=>t.name).join(' '));
    else if(name==='help') display(JSON.stringify(tools.filter(t=>t.name.toLowerCase().includes(json.toLowerCase())),null,1));
    else {
      if(!tools.some(t=>t.name===name)){
        failed='Tool unavailable in this Lens Studio project.';
        return false;
      }
      failed='Could not parse the Lens Studio tool arguments.';
      const args=JSON.parse(json);
      // Opening a project synchronously imports meshes and compiles shaders.
      // Allow that call to finish before sending another editor command.
      const importing=name==='ExecuteEditorCode'&&/\.openProject\s*\(/.test(args.code);
      const options=importing?{timeout:240000}:
          name==='RunAndCollectLogsTool'&&Number(args.maxWindowMs)>30000?
              {timeout:Math.min(660000,Number(args.maxWindowMs)+60000)}:undefined;
      failed='Lens Studio did not complete the requested tool call.';
      const result=await client.callTool({name,arguments:args},undefined,options);
      for (const part of result.content) {
        if (part.type==='image' && output) await writeFile(output,Buffer.from(part.data,'base64'));
        else if(part.type==='text') display(part.text);
      }
      if(result.isError) process.exitCode=1;
    }
    failed='Could not close the Lens Studio connection.';
  } finally { await client.close(); }
  return true;
}
if(!await preview().catch(()=>false)){
  console.error(failed);
  process.exitCode=1;
}
