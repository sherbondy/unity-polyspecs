// Run after tools/binding-links.mjs --refresh with Unity 6000.7's local index.
// Only reference page IDs for the public player API are shipped.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const file='docs/engine-links.json';
const source=readFileSync('.work/unityrefs/6000.7/core-index','utf8');
const entries=JSON.parse(source.split('var pages =')[1].split('var info =')[0].trim().replace(/;$/,''));
const pages=new Set(entries.map(([id])=>id));
assert(pages.size>20000&&pages.has('Transform-position')&&pages.has('Unity.U2D.Physics.PhysicsWorld.CreateBody'));

const operators={
    '.ctor':'ctor',op_Addition:'operator_add',op_Subtraction:'operator_subtract',
    op_Equality:'operator_eq',op_Inequality:'operator_ne',op_Multiply:'operator_multiply',
    op_Division:'operator_divide',Item:'Index_operator',op_GreaterThan:'operator_gt',
    op_GreaterThanOrEqual:'operator_gte',op_LessThan:'operator_lt',op_LessThanOrEqual:'operator_lte',
};
for(const op of ['BitwiseAnd','BitwiseOr','ExclusiveOr','LogicalNot','Decrement','Increment','Modulus',
    'OnesComplement','LeftShift','RightShift','UnaryPlus'])operators['op_'+op]='operator_'+op.toLowerCase();

const {modules}=JSON.parse(readFileSync('Validation/engine-api67.json'));
const links=Object.create(null);
let count=0;
for(const [key,methods] of Object.values(modules).flatMap(types=>Object.entries(types))){
    const full=key.replaceAll('+','.').replaceAll('\x60','_');
    const short=full.replace(/^UnityEngine\./,'');
    const stems=Array.from(new Set([full,short]));
    const stem=stems.find(s=>pages.has(s));
    if(!stem)continue;
    const suffixes=Object.create(null);
    for(const [signature] of methods){
        const member=signature.split(/[\(#]/,1)[0].replace(/^(?:get|set|add|remove)_/,'');
        if(suffixes[member])continue;
        const suffix=operators[member]??member;
        for(const prefix of stems){
            const suffixesToTry=['-'+suffix,'.'+suffix];
            if(member==='op_Implicit'||member==='op_Explicit')suffixesToTry.push('-operator_'+prefix);
            const tail=suffixesToTry.find(s=>pages.has(prefix+s));
            if(!tail)continue;
            suffixes[member]=prefix===stem?tail:prefix+tail;
            count++;
            break;
        }
    }
    links[key]=[stem,suffixes];
}
const saved=JSON.stringify({index:createHash('sha256').update(source).digest('hex'),links})+'\n';
assert.equal(links['UnityEngine.Transform'][1].position,'-position');
assert.equal(links['Unity.U2D.Physics.PhysicsWorld'][1].CreateBody,'.CreateBody');
if(process.argv.includes('--check'))assert(saved===readFileSync(file,'utf8'),'Regenerate the engine reference links');
else writeFileSync(file,saved);
console.log(Object.keys(links).length,'Unity types and',count,'member references.');
