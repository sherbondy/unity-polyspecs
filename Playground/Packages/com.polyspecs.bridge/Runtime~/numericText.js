// General, invariant Mono formatting of Mathematics values. Floating-point
// digits and the suffix depend on the declared type, even for shared vectors.
function polyNumericText(N){
    const {at,layout}=N;
    function general(n,precision){
        if(!Number.isFinite(n)||n===0)return String(n);
        const [mantissa,power]=n.toExponential(precision-1).split('e');
        const exponent=Number(power);
        if(exponent>=-4&&exponent<precision)return String(Number(n.toPrecision(precision)));
        return String(Number(mantissa))+'E'+(exponent<0?'-':'+')+String(Math.abs(exponent)).padStart(2,'0');
    }
    function components(v,type){
        const {kind,rows,cols}=layout(type);
        const show=n=>kind==='bool'?n?'True':'False':kind==='float'?general(Math.fround(n),7)+'f':
            kind==='double'?general(n,15):String(n);
        const groups=[];
        for(let i=0;i<rows;i++){
            const part=[];
            for(let j=0;j<cols;j++)part.push(show(at(v,i,j)));
            groups.push(part.join(', '));
        }
        return groups.join(cols>1?',  ':', ');
    }
    return function numericText(type,value){
        let text;
        switch(type){
            case 'quaternion':text=components(value.value,'float4');break;
            case 'RigidTransform':text='('+components(value.rot.value,'float4')+'),  ('+components(value.pos,'float3')+')';break;
            case 'AffineTransform':text='('+components(value.rs,'float3x3')+'), ('+components(value.t,'float3')+')';break;
            default:text=components(value,type);
        }
        return type+'('+text+')';
    };
}
