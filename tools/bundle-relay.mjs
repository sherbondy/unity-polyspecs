import {build} from 'esbuild';
import {copyFile} from 'node:fs/promises';
const folder='Playground/Packages/com.polyspecs.bridge/Tools~/';
await build({entryPoints:['tools/relay.cjs'],bundle:true,platform:'node',target:'node20',minify:true,external:['bufferutil','utf-8-validate'],outfile:folder+'relay.cjs'});
await copyFile('node_modules/ws/LICENSE',folder+'ws-LICENSE.txt');
for(const part of ['ciphers','hashes'])await copyFile('node_modules/@noble/'+part+'/LICENSE',folder+'noble-'+part+'-LICENSE.txt');
await build({entryPoints:['tools/lan.cjs'],bundle:true,platform:'neutral',target:'es2020',minify:true,format:'iife',
  globalName:'polyLan',outfile:folder+'lan.js'});
