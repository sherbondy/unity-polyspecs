// The vector and matrix families expose the same operations on several shapes.
// Keep the compiler allowlist and the docs in sync without hand-editing thousands
// of identifiers. Verify signatures against NumericOracle in a Unity project.
import {readFileSync,writeFileSync} from 'node:fs';
const path='Playground/Packages/com.polyspecs.bridge/Runtime~/bindings.json';
const source=readFileSync(path,'utf8');
const names={};
const add=(key,ops)=>{
    const unique=new Set(ops.trim().split(/\s+/));
    if(key!=='Random'&&key!=='math'){unique.add('GetHashCode');unique.add('ToString')}
    names['Unity.Mathematics.'+key]=Array.from(unique).join(' ');
};
const rotations='AxisAngle Euler EulerXYZ EulerXZY EulerYXZ EulerYZX EulerZXY EulerZYX RotateX RotateY RotateZ';
const orientation=rotations+' LookRotation LookRotationSafe';
const scalar='abs acos all any asfloat asin asint asuint atan atan2 bitmask ceil ceillog2 ceilpow2 chgsign clamp cmax cmin cos cosh countbits cross csum degrees distance distancesq dot exp exp10 exp2 faceforward floor floorlog2 fmod frac isfinite isinf isnan ispow2 length lengthsq lerp log log10 log2 lzcnt mad max min modf normalize normalizesafe pow project projectsafe radians rcp reflect refract remap reversebits rol ror round rsqrt saturate select sign sin sincos sinh smoothstep sqrt square step tan tanh trunc tzcnt unlerp';
const linear='mul determinant inverse fastinverse transpose rotate transform orthonormalize quaternion RigidTransform angle conjugate nlerp slerp Euler EulerXYZ EulerXZY EulerYXZ EulerYZX EulerZXY EulerZYX up down left right forward back';
const dimensions=[2,3,4],factories=[];
for(const kind of ['float','int','uint','bool','double']){
    let ops='.ctor get_Item op_Implicit op_Equality op_Inequality Equals';
    if(kind!=='bool')ops+=' op_Explicit op_Addition op_Subtraction op_Multiply op_Division op_Modulus op_Increment op_Decrement op_UnaryNegation op_UnaryPlus op_LessThan op_LessThanOrEqual op_GreaterThan op_GreaterThanOrEqual';
    if(kind==='int'||kind==='uint')ops+=' op_RightShift op_LeftShift op_OnesComplement';
    if(kind==='bool'||kind==='int'||kind==='uint')ops+=' op_BitwiseAnd op_BitwiseOr op_ExclusiveOr';
    if(kind==='bool')ops+=' op_LogicalNot';
    for(const rows of dimensions){
        const letters='xyzw'.slice(0,rows),swizzles=[];
        function expand(prefix){
            if(prefix.length>=2){
                swizzles.push('get_'+prefix);
                if(new Set(prefix).size===prefix.length)swizzles.push('set_'+prefix);
            }
            if(prefix.length<4)for(const k of letters)expand(prefix+k);
        }
        expand('');
        const vector=kind+rows;
        factories.push(vector);
        add(vector,ops+' set_Item '+swizzles.join(' '));
        for(const cols of dimensions){
            const shape=vector+'x'+cols;
            factories.push(shape);
            const extras={
                float2x2:'Rotate Scale',float3x3:orientation+' Scale',float4x4:rotations+' Translate Scale TRS LookAt Ortho OrthoOffCenter PerspectiveFov PerspectiveOffCenter'
            }[shape];
            add(shape,ops+(extras?' '+extras:''));
        }
    }
}
add('math',[scalar,linear,...factories,'AffineTransform hash hashwide pseudoinverse rotation decompose'].join(' '));
add('AffineTransform','.ctor Equals op_Implicit');
add('quaternion','.ctor Equals op_Implicit '+orientation);
add('RigidTransform','.ctor Equals Translate '+rotations);
add('Random','.ctor InitState CreateFromIndex NextFloat2Direction NextDouble2Direction NextFloat3Direction NextDouble3Direction NextQuaternionRotation '+
    ['Bool','Int','UInt','Float','Double'].flatMap(kind=>['',2,3,4].map(n=>'Next'+kind+n)).join(' '));
const rows=Object.entries(names).map(([key,value])=>'  '+JSON.stringify(key)+':'+JSON.stringify(value)+',');
let inserted=false;
const next=source.split('\n').flatMap(line=>{
    if(!line.startsWith('  "Unity.Mathematics.'))return [line];
    if(inserted)return [];
    inserted=true;
    return rows;
}).join('\n');
if(!inserted)throw Error('Missing Mathematics section');
JSON.parse(next);
if(process.argv.includes('--check')){
    if(next!==source)throw Error('Run node tools/math-bindings.mjs to regenerate the compiler allowlist');
}else writeFileSync(path,next);
