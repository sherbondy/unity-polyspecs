// Optional maintenance command. Input is dist/pako.cjs.js from pako@3.0.3.
// Verify before transforming. Keep the low-level stream implementation only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {transformSync} from 'esbuild';

const source=readFileSync(process.argv[2],'utf8');
assert.equal(createHash('sha256').update(source).digest('hex'),'9d77cca1a16d2b4ad830f1772d6eee60151b02ada29552ba0c4b53a3524d9dde');
const start=source.indexOf('//#region src/zlib/trees.mjs'),end=source.indexOf('//#region src/zlib/gzheader.mjs');
assert(start>0&&end>start);
const body=source.slice(start,end);
assert(!/\b(?:require|exports|process|document|eval|Function)\b/.test(body.replace(/\/\/.*/g,'')));
const raw='function polyCompressionLibrary(){\n'+body+
    '\nreturn {ZStream,deflateInit2,inflateInit2,deflate:deflate$1,inflate:inflate$1,deflateEnd,inflateEnd};\n}';
const {code}=transformSync(raw,{target:'es2020',treeShaking:false,minify:true,legalComments:'none',charset:'ascii'});
assert(code.startsWith('function polyCompressionLibrary(')&&!code.includes('require('));
const root=new URL('../Playground/Packages/com.polyspecs.bridge/',import.meta.url);
const license=readFileSync(new URL('Tools~/pako-LICENSE.txt',root),'utf8');
assert(license.includes('Jean-loup Gailly')&&!license.includes('*/'));
writeFileSync(new URL('Runtime~/compressionCore.js',root),'/*! '+license.trim()+'\n*/\n'+code);
