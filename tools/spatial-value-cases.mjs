// Derive the call list from the player inventory. Generate actual typed C#
// calls including in arguments so value and readonly reference overloads
// cannot silently stand in for one another.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const names=`Vector2 Vector3 Vector4 Quaternion Color Color32 ColorUtility Matrix4x4 Mathf Vector2Int Vector3Int Pose Plane Bounds BoundsInt BoundsInt+PositionEnumerator RectInt RectInt+PositionEnumerator Rect Ray Ray2D Resolution RangeInt RefreshRate`.split(' ');
const profile=JSON.parse(readFileSync(new URL('../Validation/engine-api67.json',import.meta.url))).modules['UnityEngine.CoreModule'];
const scalar={Single:'float',Double:'double',Int32:'int',UInt32:'uint',Boolean:'bool',
    UInt16:'ushort',Byte:'byte',String:'string',Object:'object',Void:'void'};
const short=s=>s.replaceAll('UnityEngine.','').replaceAll('Unity.Mathematics.','')
    .replace(/System\.(\w+)/g,(t,n)=>scalar[n]||t).replaceAll('+','.');
const stem=t=>t.replaceAll('.','_').replace('[]','Array');
const op={Addition:'+',Subtraction:'-',Multiply:'*',Division:'/',Equality:'==',Inequality:'!=',UnaryNegation:'-'};

function instance(o,n,p){
    if(n==='.ctor'||n.startsWith('op_'))return false;
    if(n.startsWith('set_'))return true;
    if(n.startsWith('get_')){
        if(o==='Color')return /^(grayscale|linear|gamma|maxColorComponent|Item)$/.test(n.slice(4));
        if(o==='Pose')return n!=='get_identity';
        if(o==='Rect')return n!=='get_zero';
        return !/^(down|left|negativeInfinity|one|positiveInfinity|right|up|zero|back|forward|fwd|identity)$/.test(n.slice(4))||
            o==='Plane'||o==='Quaternion'&&n!=='get_identity';
    }
    if(['GetHashCode','ToString','Equals'].includes(n))return true;
    if(['Normalize','SqrMagnitude','ToEulerAngles'].includes(n))return p.length===0;
    if(['Scale','Translate'].includes(n))return p.length===1&&o!=='Matrix4x4';
    if(n==='Clamp')return o!=='Mathf';
    if(['Mathf','Color','Color32','ColorUtility'].includes(o))return false;
    if(o==='Quaternion'||o.startsWith('Vector'))return n.startsWith('Set')||n.startsWith('To');
    if(o==='Matrix4x4')return /^(Get|Set|Multiply|TransformPlane|ValidTRS)/.test(n);
    return !['MinMaxRect','NormalizedToPoint','PointToNormalized'].includes(n);
}

function modifier(n,i,t){
    if(!t.endsWith('&'))return '';
    if(n==='OrthoNormalize'||n.startsWith('SmoothDamp')&&i===2||n==='Inverse3DAffine'&&i===1)return 'ref';
    if(n==='ToAngleAxis'||n==='ToAxisAngle'||(n==='RGBToHSV'||n==='TryParseHtmlString'||n==='Raycast'||n==='IntersectRay')&&i>0)return 'out';
    return 'in';
}

export const signatures=names.flatMap(k=>{
    const type='UnityEngine.'+k;
    const owner=short(k);
    return profile[type].map(([signature])=>{
        const [,name,p,r]=short(signature).match(/^([^()]+)\(([^()]*)\)(?:->(.+))?$/);
        const params=p?p.split(','):[];
        return {type,signature,owner,name,result:r||owner,params,instance:instance(owner,name,params)};
    });
});
assert.equal(signatures.length,1060);

const pick=(...s)=>s.slice(0,-1).map((t,i)=>'phase==='+i+'?'+t+':').join('').replaceAll('===','==')+s.at(-1);
const samples={
    float:'(i+1)*0.1875f+offset',int:'(i+2)*3+phase',byte:'(byte)((i*47+phase*13+19)&255)',
    ushort:'(ushort)(0x3c02+i*19+phase*628)',bool:'(phase&1)==0',
    string:'"F3"','System.IFormatProvider':'System.Globalization.CultureInfo.InvariantCulture',
    'int[]':'new int[]{i+2,17,-5-i,142+phase}', 'float[]':'new float[]{-2.1f,4.75f*i,-9.1f,1.2f*phase}',
    Vector2:'new Vector2(1.25f+i+offset,2.5f-i*0.5f)',
    Vector3:'new Vector3(-0.75f+2*i+offset,1.5f+i,2.25f-i*0.25f)',
    Vector4:'new Vector4(0.5f+offset,i+2.25f,-i-2.5f,1.5f-i)',
    Vector2Int:'new Vector2Int(i*3+phase-5,9+i)',
    Vector3Int:'new Vector3Int(i*5+phase-6,9+i,12-i*2)',
    Quaternion:'phase==0?new Quaternion(0,0.6f,0,0.8f):i%2==0?new Quaternion(0.5f,-0.5f,0.5f,0.5f):new Quaternion(-0.6f,0,0,0.8f)',
    Color:'new Color(0.1875f*i+offset,0.25f+i*0.125f,1.125f-i*0.1875f,0.625f-i*0.125f)',
    Color32:'new Color32((byte)(13+i*2),(byte)(123+i),(byte)(149-i*7),(byte)(255-phase*8))',
    Matrix4x4:'new Matrix4x4(new Vector4(0,0,-2,0),new Vector4(0,1.5f,0,0),new Vector4(0.5f,0,0,0),new Vector4(3+i,2,1+offset,1))',
    FrustumPlanes:'new FrustumPlanes{left=-2f,right=1.5f,bottom=-1.25f,top=1.75f,zNear=0.25f,zFar=123f}',
    Pose:'new Pose(Sample_Vector3(i),Sample_Quaternion(i))',
    Plane:'new Plane(new Vector3(0,1,0),i-1.25f)',
    Bounds:'new Bounds(Sample_Vector3(i),new Vector3(4+i,3,7))',
    BoundsInt:'new BoundsInt(Sample_Vector3Int(i),new Vector3Int(3+i,6,4))',
    Rect:'new Rect(i+offset,1.25f-i,3.5f,4.75f)',
    RectInt:'new RectInt(i-2,phase,4,6)',
    'BoundsInt.PositionEnumerator':'Sample_BoundsInt(i).allPositionsWithin',
    'RectInt.PositionEnumerator':'Sample_RectInt(i).allPositionsWithin',
    Ray:'new Ray(Sample_Vector3(i),new Vector3(0,1,0))',
    Ray2D:'new Ray2D(Sample_Vector2(i),new Vector2(0,1))',
    Resolution:'new Resolution{width=1280+i*160,height=720,refreshRateRatio=Sample_RefreshRate(i)}',
    RefreshRate:'new RefreshRate{numerator=(uint)(60000+1000*i),denominator=(uint)(1001+phase)}',
    RangeInt:'new RangeInt(i+phase,7)',
    Transform:'anchor',
    float2:'new float2(1.25f+i,-2.5f)',float3:'new float3(1.25f+i,2.5f,3.75f)',
    float4:'new float4(-3.75f,2.5f+i,1.25f,0.75f)',
    float4x4:'new float4x4(Sample_float4(i),Sample_float4(i+1),Sample_float4(i+2),Sample_float4(i+3))',
    int2:'new int2(9+i,-4)',int3:'new int3(-5,11,i+123)',quaternion:'new quaternion(0,0.8f,0,0.6f)'
};


// The second band includes large integer coordinates, signed rectangles,
// skewed matrices and nearly collinear points that amplify single rounding.
const stress={
    float:'(i-2)*0.1f+offset',
    int:'phase==0?-3:phase==1?157:phase==2?98765:phase==3?11:1',
    Vector2:'new Vector2(-4.125f+i*0.935f+offset,-3.931f+i*0.372f)',
    Vector3:'new Vector3(0.17f*i+0.10237f,-1.50323f-2*i,-12.8725f+i+offset)',
    Vector4:'new Vector4(15.157f+offset,3.459f-i,-i+0.0387f,0.793f*i)',
    Vector2Int:'new Vector2Int(-51735+i*3793,96748+i*43)',
    Vector3Int:'new Vector3Int(-37501+i,1934+i,12-i*2)',
    Quaternion:'phase==0?new Quaternion(0f,0f,0f,1f):i%2==0?new Quaternion(0.452651f,0.35112f,-0.282045f,0.7696f).normalized:new Quaternion(0.5945f,0.092f,0.335f,-0.727f).normalized',
    Color:'new Color(1.065f*i+offset,0.321f-i*0.81f,0.3972f+i*0.0837f,0.5f)',
    Color32:'new Color32((byte)(243-21*i),(byte)(153+i*17),(byte)(43+i*7),(byte)(128+i*8))',
    Matrix4x4:'new Matrix4x4(new Vector4(1.5f,0.23f,-0.75f,0),new Vector4(-0.02f,1.65f,0.375f,0),new Vector4(0.5f,-0.25f,0.85f,0),new Vector4(1.2f+i,1.235f,6.74f+offset,1))',
    Plane:'new Plane(new Vector3(0.2f,-0.45f,0.65f),i+3.75f)',
    Bounds:'new Bounds(Sample_Vector3(i),new Vector3(12.32f+i,0.231f,2.54f))',
    BoundsInt:'new BoundsInt(Sample_Vector3Int(i),new Vector3Int(-4+i,-7,phase-2))',
    Rect:'new Rect(i+offset,1.111f-i,-2.43f,-0.54f)',
    RectInt:'new RectInt(i-2,phase,-4,phase-2)',
    Ray:'new Ray(Sample_Vector3(i),new Vector3(0.021f,-0.34f,-1.235f))',
    Ray2D:'new Ray2D(Sample_Vector2(i),new Vector2(-0.541f,0.14f))',
    RefreshRate:'new RefreshRate{numerator=(uint)(144*2),denominator=(uint)2}',
    'float[]':'new float[]{8.71f,4.75f*i,-9.1f,1.2f*phase}'
};

const fields={
    Vector2:'x y',Vector3:'x y z',Vector4:'x y z w',
    Vector2Int:'x y',Vector3Int:'x y z',Quaternion:'x y z w',Color:'r g b a',Color32:'r g b a',
    Matrix4x4:'m00 m10 m20 m30 m01 m11 m21 m31 m02 m12 m22 m32 m03 m13 m23 m33',
    Plane:'normal distance',Bounds:'center extents',BoundsInt:'position size',Rect:'x y width height',RectInt:'x y width height',
    FrustumPlanes:'left right bottom top zNear zFar',Pose:'position rotation',Ray:'origin direction',Ray2D:'origin direction',
    Resolution:'width height refreshRateRatio',RefreshRate:'numerator denominator',RangeInt:'start length',
    float2:'x y',float3:'x y z',float4:'x y z w',float4x4:'c0 c1 c2 c3',int2:'x y',int3:'x y z',quaternion:'value'
};
const scalarOut=['float','double','int','uint','byte','ushort'];
function read(t){
    const code=(()=>{
        if(scalarOut.includes(t))return 'data[used++]=a;';
        if(t==='bool')return 'data[used++]=a?1:0;';
        if(t==='string')return 'Put(a.Length);for(int i=0;i<a.Length;++i)Put((int)a[i]);';
        if(t==='ColorUtility')return 'Put(a!=null);';
        if(t.endsWith('.PositionEnumerator'))return 'Put(a.Current);Put(a.MoveNext());Put(a.Current);';
        return fields[t].split(' ').map(k=>'Put(a.'+k+');').join('');
    })();
    return '    void Put('+t+' a){'+code+'}';
}
function input(t,index,{owner:o,name:n,instance,params}){
    const slot=index+(instance?1:0);
    if(t==='object')return '(object)Sample_'+stem(o)+'(phase==0?0:2)';
    if((n==='get_Item'||n==='set_Item')&&index<params.length-(n==='set_Item'?1:0)){
        const dimension=/^Vector2/.test(o)?2:/^Vector3/.test(o)?3:4;
        return '(phase+'+index+')%'+dimension;
    }
    if(t==='int'&&o==='Matrix4x4')return 'phase%4';
    if(t==='Vector2Int'&&o==='Vector2Int'&&n==='op_Division')return 'new Vector2Int(3,4)';
    if(t==='Vector3Int'&&o==='Vector3Int'&&n==='op_Division')return 'new Vector3Int(2,3,4)';
    if(n==='CorrelatedColorTemperatureToRGB')return 'stress?40000f-phase*5850f:1100f+phase*2050f';
    if(n==='TryParseHtmlString')return 'stress?('+pick('"#ffe100"','"Blue"','"#999"','"#ABCX"','"lime"')+'):'+pick('"#BC13A6CD"','"red"','"#B3D"','"bad hex"','"#aa03"');
    if(n==='HSVToRGB'&&t==='float')return '(phase+'+index+')*0.125f';
    if(n==='get_decomposeProjection')throw Error(n);
    if(n==='Perspective')return ['57f','1.777f','0.3f','401f'][index];
    if((n==='Frustum'||n==='Ortho')&&params.length===6)return ['-3f','3.5f','-1.2f','2.1f','0.2f','54f'][index];
    if(n.startsWith('SmoothDamp')&&index>=3)return ['0.48f','25f','0.02f'][index-3];
    if(n==='LookAt'&&index===2)return 'new Vector3(0,1,0)';
    if(o==='Mathf'&&/^(Pow|Log|Log10|Sqrt|Gamma|Repeat|PingPong)$/.test(n))return ['phase+0.625f','2.75f','5.25f'][index];
    if(o==='Mathf'&&/^(Acos|Asin)$/.test(n))return 'phase*0.375f-0.75f';
    if(n==='GetTransformedBy'&&t==='Transform')return 'anchor';
    if(!Object.hasOwn(samples,t))throw Error('Missing type '+t);
    return 'Sample_'+stem(t)+'('+(n==='Equals'?'phase==0?0:1':slot)+')';
}

function call(item){
    const {name:n,owner:o,params:p,result:r,instance}=item;
    const target=instance?'v':o;
    const locals=[],writes=[];
    if(instance){
        const origin=n==='get_decomposeProjection'?'Matrix4x4.Frustum(-2f,3f,-1.5f,1.2f,0.25f,125f)':'Sample_'+stem(o)+'(0)';
        locals.push(o+' v='+origin+';');
    }
    const a=p.map((type,i)=>{
        const mod=modifier(n,i,type);
        const t=type.replace('&','');
        const x='a'+i;
        const source=mod==='out'?'':'='+input(t,i,item);
        locals.push(t+' '+x+source+';');
        if(mod==='out'||mod==='ref')writes.push('Put('+x+');');
        return (mod?mod+' ':'')+x;
    });
    const args=a.join(',');
    let expr=target+'.'+n+'('+args+')';
    if(n==='.ctor')expr='new '+o+'('+args+')';
    else if(n==='get_Item')expr='v['+args+']';
    else if(n==='set_Item')expr='v['+a.slice(0,-1).join(',')+']='+a.at(-1);
    else if(n.startsWith('get_'))expr=target+'.'+n.slice(4);
    else if(n.startsWith('set_'))expr=target+'.'+n.slice(4)+'='+a[0];
    else if(n.startsWith('op_')){
        const sym=n.slice(3);
        if(sym==='Explicit'||sym==='Implicit')expr='('+r+')'+a[0];
        else if(op[sym])expr=a.length===1?op[sym]+a[0]:a.join(op[sym]);
        else throw Error(n);
    }
    // HashCode.Combine is randomized per process. Compare each result
    // against the same process's combination of the documented values.
    if(n==='GetHashCode'&&o==='Resolution')
        expr='v.GetHashCode()==System.HashCode.Combine(v.width,v.height,v.refreshRateRatio)';
    if(n==='GetHashCode'&&o==='RefreshRate'){
        locals.push('uint d=v.numerator,f=v.denominator;while(f!=0){uint m=d%f;d=f;f=m;}');
        expr='v.GetHashCode()==System.HashCode.Combine(v.numerator/d,v.denominator/d)';
    }
    if(r==='void'||instance&&n==='MoveNext'){
        if(instance)writes.push('Put(v);');
        assert(writes.length);
    }
    return '{ '+locals.join(' ')+(r==='void'?expr+';':'Put('+expr+');')+writes.join('')+' End(); }';
}

export const inputs=10;
export function program({size=16,where=()=>true}={}){
    const items=signatures.filter(where);
    const pages=Array.from({length:Math.ceil(items.length/size)},(_,i)=>items.slice(i*size,i*size+size));
    const src=[
        'using UnityEngine;','using Unity.Mathematics;',
        '#pragma warning disable 0618',
        'public sealed class SpatialValues {',
        '    public Transform anchor;',
        '    public readonly double[] data=new double[4096];',
        '    public readonly int[] boundaries=new int['+size+'];',
        '    public int used,steps;',
        '    int phase;',
        '    float offset;',
        '    bool stress;',
        '    void End(){boundaries[steps++]=used;}',
        ...[...scalarOut,'bool','string','ColorUtility','BoundsInt.PositionEnumerator','RectInt.PositionEnumerator',...Object.keys(fields)].map(read),
        ...Object.entries(samples).map(([t,source])=>{
            const branch=stress[t]?'if(stress)return '+stress[t]+';':'';
            return '    '+t+' Sample_'+stem(t)+'(int i){'+branch+'return '+source+';}';
        }),
        '    public const int Inputs='+inputs+';',
        '    public const int Pages='+pages.length+';',
        '    public void Run(int page,int input){',
        '        used=steps=0;stress=input>=5;input%=5;phase=input;offset=input==0?0.375f:input==1?-1.5f:input==2?2.25f:input==3?-0.0625f:0.125f;',
        '        switch(page){',
        ...pages.map((p,i)=>'            case '+i+': Set'+i+'();break;'),
        '        }','    }',
        ...pages.map((p,i)=>'    void Set'+i+'(){\n'+p.map(s=>'        '+call(s)).join('\n')+'\n    }'),
        '}',''
    ].join('\n');
    return {src,pages};
}
