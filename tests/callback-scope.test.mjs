import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {parse} from 'acorn';

function duplicateFunctions(source,file){
    const failures=[];
    function visit(node){
        if(!node||typeof node!=='object')return;
        if(node.type==='Program'||node.type==='BlockStatement'){
            const names=new Map();
            for(const item of node.body){
                if(item.type!=='FunctionDeclaration')continue;
                const name=item.id.name,line=item.loc.start.line;
                if(names.has(name))failures.push(file+':'+line+' masks '+name+' at line '+names.get(name));
                names.set(name,line);
            }
        }
        for(const value of Object.values(node)){
            if(Array.isArray(value))value.forEach(visit);
            else if(typeof value?.type==='string')visit(value);
        }
    }
    visit(parse(source,{ecmaVersion:'latest',locations:true}));
    return failures;
}

test('a same-scope declaration cannot silently replace a bridge callback',()=>{
    assert.deepEqual(duplicateFunctions('function run(){function test(){}\nfunction test(){}}','fixture'),
        ['fixture:2 masks test at line 1']);
    assert.deepEqual(duplicateFunctions('function test(){function test(){}}','fixture'),[]);
    const root='Playground/Packages/com.polyspecs.bridge/Runtime~/';
    const files=readdirSync(root).filter(name=>name.endsWith('.js')).sort();
    assert(files.includes('interaction.js'));
    const errors=files.flatMap(name=>duplicateFunctions(readFileSync(root+name,'utf8'),name));
    assert.deepEqual(errors,[]);
});
