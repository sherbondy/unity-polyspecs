// Generate typed C# callers from the public player signatures. The same
// source goes through Unity's compiler and the normal standalone exporter.
// This file only creates inputs and records results. All expected values
// come from a separately built Unity player.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const moduleName='UnityEngine.MathematicsModule',ns='Unity.Mathematics.';
const profile=JSON.parse(readFileSync(new URL('../Validation/engine-api67.json',import.meta.url))).modules[moduleName];
const scalar={Single:'float',Double:'double',Int32:'int',UInt32:'uint',Boolean:'bool',UInt64:'ulong',
    Int64:'long',String:'string',Object:'object',Void:'void'};
const short=s=>s.replaceAll(ns,'').replace(/System\.(\w+)/g,(t,n)=>scalar[n]||t).replaceAll('+','.');
const shape=/^(half|float|bool|int|uint|double)([234])?(?:x([234]))?$/;
const sequence=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const op={
    Addition:'+',Subtraction:'-',Division:'/',Multiply:'*',Modulus:'%',BitwiseAnd:'&',BitwiseOr:'|',ExclusiveOr:'^',
    LeftShift:'<<',RightShift:'>>',LessThan:'<',GreaterThan:'>',LessThanOrEqual:'<=',GreaterThanOrEqual:'>=',
    Equality:'==',Inequality:'!=',Increment:'++',Decrement:'--',UnaryPlus:'+',UnaryNegation:'-',OnesComplement:'~',LogicalNot:'!'
};
function instance(o,n){
    if(n==='.ctor'||o==='half'&&/^get_(?:Min|Max)/.test(n))return false;
    return /^(?:get_|set_|Next)/.test(n)||['InitState','Equals','GetHashCode','ToString','Contains','Overlaps',
        'Encapsulate','Expand','SignedDistanceToPoint','Projection'].includes(n);
}
function category(o,n,params,result){
    if(n==='ToString')return 'display';
    if(n==='Equals'||n==='GetHashCode'||n==='hash'||n==='hashwide')return 'identity';
    if(o==='Random'||o==='noise')return 'patterns';
    if(o.startsWith('Geometry.')||o==='svd'||[o,result,...params].some(t=>['quaternion','RigidTransform','AffineTransform'].includes(t)))return 'spatial';
    if(/^(?:get|set)_[xyzw]+$/.test(n))return 'lanes'+o[0];
    if(o==='math'){
        if(shape.test(n))return 'factory';
        if(n==='shuffle')return 'mix';
        if(n==='mul'||n==='inverse'||n==='transpose'||n==='determinant'||n==='fastinverse')return 'products';
        if(/^(?:a|b|c|d|e|f)/.test(n))return 'functions';
        return 'transforms';
    }
    return 'types'+o[0];
}
export const signatures=Object.entries(profile).flatMap(([type,items])=>items.map(([signature])=>{
    const owner=short(type),[,name,raw,ret]=short(signature).match(/^([^()]+)\(([^()]*)\)(?:->(.+))?$/);
    const params=raw?raw.split(','):[],result=ret||owner;
    return {type,signature,owner,name,params,result,instance:instance(owner,name),group:category(owner,name,params,result)};
}));
assert.equal(signatures.length,9311);
export const cohorts=[...new Set(signatures.map(s=>s.group))].sort();

const stem=t=>t.replaceAll('.','_');
function input(t,i){
    const ph=i%3,band=Math.floor(i/3);
    if(t==='long')return ['87122921183029017L','-41312017624820L','781298378136L'][ph];
    if(t==='ulong')return ['11308071593221648075UL','52776181645613UL','628191733823566UL'][ph];
    if(t==='quaternion')return 'new quaternion('+['0.5f,0.5f,0.5f,0.5f','0.5f,-0.5f,0.5f,0.5f','-0.5f,0.5f,0.5f,0.5f'][ph]+')';
    if(t==='Random')return 'new Random('+[827312,16242833,724891][ph]+'u)';
    if(t==='RigidTransform')return 'new RigidTransform('+input('quaternion',i)+', '+input('float3',i)+')';
    if(t==='AffineTransform')return 'new AffineTransform('+input('float3',i)+', '+input('quaternion',i)+', new float3(0.75f,1.5f,2f))';
    if(t==='Geometry.MinMaxAABB')return 'new Geometry.MinMaxAABB(new float3(-2f,-1f,-3f), '+input('float3',i)+')';
    if(t==='Geometry.Plane')return 'new Geometry.Plane('+['1f,0f,0f,1f','0f,1f,0f,-2f','0f,0f,1f,0.5f'][ph]+')';
    const [,kind,d,w]=shape.exec(t);
    const v=(lane,diag=false)=>{
        // Inputs are data only. Unity computes the reference for every
        // operation, including string conversions, out parameters and hashes.
        if(band===2){
            const x=lane+ph*5;
            if(kind==='bool')return String(!!(([10,3,11][ph]>>(lane%4))&1));
            if(kind==='int')return ['int.MaxValue','-17','int.MinValue','-4312','3112371','1048573','19'][x%7];
            if(kind==='uint')return [0xFFFFFFFF,0x80000000,7,9090909,1,0x7fffffff,12378][x%7]+'u';
            if(kind==='half')return 'new half{value='+([0x1,0xFC00,0x7c01,0x7e00,0x8000,0x7bff,0x0400,0x03ff,0xC555,0x0,0x7C00,0x20,0xfaaa][x%13])+'}';
            const suffix=kind==='float'?'f':'d';
            const samples=['-0.0'+suffix,'0.0'+suffix,kind+'.Epsilon','-'+kind+'.Epsilon','1.1238'+suffix,
              kind+'.PositiveInfinity',kind+'.NegativeInfinity',kind+'.NaN','-3.14159265359'+suffix,'2.75e-10'+suffix,
              '428847.47'+suffix,'-4.500001'+suffix,'123.45679'+suffix,'-0.233'+suffix,kind+'.MaxValue'];
            return samples[x%samples.length];
        }
        if(band===1){
            const x=lane+ph*4;
            if(kind==='bool')return String(!!(([10,3,11][ph]>>(lane%4))&1));
            if(kind==='int')return ['int.MaxValue','-17','int.MinValue','-4312','3112371','1048573','19'][x%7];
            if(kind==='uint')return [0xFFFFFFFF,0x80000000,7,9090909,1,0x7fffffff,12378][x%7]+'u';
            if(kind==='half')return 'new half{value='+([0x1,0x3C23,0x39a4,0x7b41,0x8000,0x7bff,0x0400,0x03ff,0xC555,0x0,0x37a2,0x20,0xfaaa][x%13])+'}';
            const v=[-0.002345,0.945228,0.167532,0.0957302,1.1238,-0.12934721,0.0831,0.56357,-3.14159265359,0.031415,0.81169,1.66312,0.507372];
            return (v[x%v.length]+(diag?4.13:0))+(kind==='float'?'f':'d');
        }
        // Exactly representable inputs with distinct lanes. Keep integer
        // divisors nonzero and matrices away from singularity.
        const x=(7*ph+3*lane)%29+1;
        if(kind==='bool')return String(!!(([5,9,3][ph]>>(lane%4))&1));
        if(kind==='int')return String((ph===1&&lane%2===0?-1:1)*(1147+13*x));
        if(kind==='uint')return (11103+503*x)+'u';
        if(kind==='half')return 'new half{value='+((ph===1?0xb800:0x3800)+x*8)+'}';
        return ((ph===1&&lane%2===0?-1:1)*(x/32+(diag?2:0)))+(kind==='float'?'f':'d');
    };
    if(!d)return v(0);
    if(kind==='half')return 'new '+t+'('+sequence(d,v.bind(null)).join(',')+')';
    return 'new '+t+'('+sequence(d*(w||1),k=>v(k,w!=null&&k%Number(w)===Math.floor(k/Number(w)))).join(',')+')';
}
function fields(t){
    if(t==='AffineTransform')return ['rs','t'];
    if(t==='Geometry.MinMaxAABB')return ['Min','Max'];
    if(t==='Geometry.Plane')return ['NormalAndDistance'];
    if(t==='RigidTransform')return ['rot','pos'];
    if(t==='Random')return ['state'];
    if(t==='quaternion'||t==='half')return ['value'];
    const [,kind,d,w]=shape.exec(t);
    return w?sequence(w,i=>'c'+i):Array.from('xyzw'.slice(0,+d));
}
function reader(t){
    let body;
    if(t==='bool')body='data[used++]=v?1:0;';
    else if(t==='string')body='Read(v.Length);for(int k=0;k<v.Length;k++)Read((int)v[k]);';
    else if(t==='long'||t==='ulong')body='Read((uint)v);Read((uint)(v>>32));';
    else if(['int','uint','float','double'].includes(t))body='data[used++]=v;';
    else body=fields(t).map(f=>'Read('+(f==='value'&&t==='half'?'(int)':'')+'v.'+f+');').join('');
    return '    void Read('+t+' v){'+body+'}';
}
function sample(t){
    const variants=sequence(9,i=>(i===8?'default':'case '+i)+':return '+input(t,i)+';');
    return '    '+t+' Sample_'+stem(t)+'(int offset){switch(band+(phase+offset)%3){'+variants.join('')+'}}';
}
function argument(t,i,{owner:o,name:n,params}){
    if(o==='Random'&&n==='CreateFromIndex')return 'band!=0&&phase==0?uint.MaxValue-1:Sample_uint(0)';
    // Include cancellation, a double whose shorter round-trip decimal
    // loses one bit in JavaScript, and ill-conditioned inverses.
    if(n==='csum'&&/^(?:float|double)[34]$/.test(t)){
        const unit=t.startsWith('float')?'16777216f':'9007199254740992d';
        return '(phase==0&&band==3?new '+t+'('+unit+',1,-'+unit+(t.endsWith('4')?',1':'')+'):Sample_'+t+'(0))';
    }
    if((n==='hash'||n==='hashwide')&&t==='double2')
        return '(phase==0&&band==3?new double2(-0.09479222429217771d,1.0d):Sample_double2(0))';
    if(n==='inverse'&&t==='float3x3')
        return '(phase==0&&band==3?new float3x3(16777216f,1,-16777216f,1,16777216f,1,-16777216f,1,16777216f):Sample_float3x3(0))';
    if(t.endsWith('*'))return 'ptr';
    if(t.endsWith('&'))return 'out var o'+i;
    if(t==='string')return '"F2"';
    if(t==='System.IFormatProvider')return 'System.Globalization.CultureInfo.InvariantCulture';
    if(t==='object')return '(object)Sample_'+stem(o)+'(phase==0?0:1)';
    if(t==='math.RotationOrder')return '(math.RotationOrder)((phase+band)%6)';
    if(t==='math.ShuffleComponent'){
        const lanes=Number(shape.exec(params[0])[2]);
        return '(math.ShuffleComponent)((((band+phase+'+i+')%2)*4)+(band+phase+'+i+')%'+lanes+')';
    }
    if(i===0&&n.endsWith('_Item')){
        const [,kind,d,w]=shape.exec(o);
        return '(phase+band)%'+(w||d);
    }
    if(o==='Random'&&n.startsWith('Next')){
        // The first argument of the two-argument overload is the lower bound.
        const k=shape.exec(t)[1],lower=i===0&&params.length===2;
        if(k==='float'||k==='double'){
            const suffix=k==='float'?'f':'d';
            const arg=lower?'(band==3?-103.41234'+suffix+':2'+suffix+')':'(band==3?3.1483'+suffix+':113'+suffix+')';
            return t===k?arg:'new '+t+'('+arg+')';
        }
        const arg=lower?'2':'113';
        return (t===k?'('+t+')':'new '+t)+'('+arg+(k==='uint'?'u':'')+')';
    }
    if(o==='Geometry.Plane'&&t==='float3'&&i===0&&n.startsWith('CreateFromUnit'))
        return 'new float3(0,0,1)';
    if(o==='math'&&n==='orthonormal_basis'&&i===0)return 'new '+t+'(0,1,0)';
    return 'Sample_'+stem(t)+'('+(n==='Equals'?'phase==0?0:1':i+(instance(o,n)?1:0))+')';
}
function call(item){
    const {owner:o,name:n,params:p,result:r,instance}=item;
    const args=p.map((t,i)=>argument(t,i,item));
    const recv=instance?'v':o;
    let expr=recv+'.'+n+'('+args.join(',')+')';
    let pre=instance?'var v=Sample_'+stem(o)+'(0); ':'';
    let post='';
    if(n==='.ctor')expr='new '+o+'('+args.join(',')+')';
    if(n==='get_Item')expr='v['+args[0]+']';
    else if(n==='set_Item')expr='v['+args[0]+']='+args[1];
    else if(n.startsWith('get_'))expr=recv+'.'+n.slice(4);
    else if(n.startsWith('set_'))expr=recv+'.'+n.slice(4)+'='+args[0];
    else if(n==='op_Implicit'||n==='op_Explicit')expr='('+r+')'+args[0];
    else if(n.startsWith('op_')){
        const sign=op[n.slice(3)];
        assert(sign,n);
        if(args.length===2)expr=args[0]+' '+sign+' '+args[1];
        else if(sign==='++'||sign==='--'){
            pre='var v='+args[0]+'; ';expr=sign+'v';
        }else expr=sign+args[0];
    }
    if(p[0]?.endsWith('*')){
        const kind=p[0].slice(0,-1);
        pre='{ var buffer=new '+(kind==='void'?'uint':kind)+'[]{1,2,3,4,5,6,7,8}; fixed('+(kind==='void'?'uint':kind)+'* ptr=buffer){';
        if(n==='hash')expr='math.hash(ptr+phase,15+phase,673917u)';
        else expr='math.compress(ptr,1,'+args[2]+','+args[3]+')';
        post='for(int k=0;k<8;k++)Read(buffer[k]); }}';
    }
    const note=p.map((t,i)=>t.endsWith('&')?' Read(o'+i+');':'').join('');
    const write=r==='void'?expr+';':('Read('+expr+');');
    return '{ '+pre+write+note+(instance&&(r==='void'||o==='Random')?' Read(v);':'')+post+' End(); }';
}
const numeric=['float','int','uint','double','bool','long','ulong','string',...Object.keys(profile).map(short)
    .filter(t=>!['math','noise','svd','Geometry.Math'].includes(t))];
export function program(groups,{size=26,className='LinearCases',filter=()=>true}={}){
    const items=signatures.filter(x=>groups.includes(x.group)&&filter(x));
    assert(items.length);
    const pages=sequence(Math.ceil(items.length/size),i=>items.slice(i*size,i*size+size));
    const src=[
        'using Unity.Mathematics;',
        'using Geometry=Unity.Mathematics.Geometry;',
        'using Random=Unity.Mathematics.Random;',
        'public sealed unsafe class '+className+' {',
        '    public readonly double[] data=new double[2048];',
        '    public readonly int[] boundaries=new int['+size+'];',
        '    public int used,steps;',
        '    int phase,band;',
        '    void End(){boundaries[steps++]=used;}',
        ...numeric.map(reader),
        ...numeric.filter(t=>t!=='string').map(sample),
        '    public const int Inputs=9;',
        '    public const int Pages='+pages.length+';',
        '    public void Run(int page,int input){used=steps=0;phase=input%3;band=input-phase;switch(page){',
        ...pages.map((page,i)=>'        case '+i+': Set'+i+'();break;'),
        '    }}',
        ...pages.map((page,i)=>'    void Set'+i+'(){\n'+page.map(s=>'        '+call(s)).join('\n')+'\n    }'),
        '}',''
    ].join('\n');
    return {src,pages};
}
