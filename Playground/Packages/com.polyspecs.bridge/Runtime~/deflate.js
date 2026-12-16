// RFC 1951. Both the encoded stream and the exact decoded length are
// supplied by the exporter. Never trust a distance or allocate from a stream.
function polyInflate(bytes,size){
    if(!Number.isInteger(size)||size<0||size>0x1000000)throw Error('Invalid deflate size');
    const output=new Uint8Array(size);
    let pos=0,at=0,hold=0,bits=0;
    const invalid=()=>{throw Error('Invalid deflate data')};
    function fill(n){
        while(bits<n&&at<bytes.length){
            hold|=bytes[at++]<<bits;
            bits+=8;
        }
    }
    function take(n){
        if(bits<n)fill(n);
        if(bits<n)invalid();
        const value=hold&((1<<n)-1);
        hold>>>=n;bits-=n;
        return value;
    }
    function tree(lengths,max){
        const counts=new Uint16Array(max+1),next=new Uint16Array(max+1);
        let width=0;
        for(const n of lengths)if(n){
            if(n>max)invalid();
            counts[n]++;
            if(n>width)width=n;
        }
        const table=new Uint16Array(1<<width);
        let code=0;
        for(let n=1;n<=width;n++){
            code=(code+counts[n-1])*2;
            if(code+counts[n]>(1<<n))invalid();
            next[n]=code;
        }
        for(let i=0;i<lengths.length;i++){
            const n=lengths[i];
            if(!n)continue;
            let value=next[n]++,key=0;
            for(let k=0;k<n;k++){key=key*2+(value&1);value>>>=1}
            for(;key<table.length;key+=1<<n)table[key]=(i<<4)|n;
        }
        return {width,mask:table.length-1,table};
    }
    function decode(t){
        if(bits<t.width)fill(t.width);
        const item=t.table[hold&t.mask],n=item&15;
        if(!n||bits<n)invalid();
        bits-=n;hold>>>=n;
        return item>>>4;
    }
    let fixed;
    function dictionaries(kind){
        if(kind===1){
            if(!fixed)fixed=[tree(new Uint8Array(288).fill(8,0,144).fill(9,144,256).fill(7,256,280).fill(8,280),9),
                tree(new Uint8Array(32).fill(5),5)];
            return fixed;
        }
        if(kind!==2)invalid();
        const n=take(5)+257,d=take(5)+1,c=take(4)+4;
        if(n>286)invalid();
        const order=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
        const codes=new Uint8Array(19);
        for(let i=0;i<c;i++)codes[order[i]]=take(3);
        const t=tree(codes,7),lengths=new Uint8Array(n+d);
        for(let i=0;i<n+d;){
            const x=decode(t);
            if(x<16){lengths[i++]=x;continue}
            const count=x===16?take(2)+3:x===17?take(3)+3:take(7)+11;
            if((x===16&&!i)||i+count>lengths.length)invalid();
            if(x===16)lengths.fill(lengths[i-1],i,i+count);
            i+=count;
        }
        if(!lengths[256])invalid();
        return [tree(lengths.subarray(0,n),15),tree(lengths.subarray(n),15)];
    }
    const sizes=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
    let last=0;
    do{
        last=take(1);
        const kind=take(2);
        if(!kind){
            take(bits&7);
            const n=take(16);
            if(take(16)!==(n^65535)||pos+n>size)invalid();
            for(let i=0;i<n;i++)output[pos++]=take(8);
            continue;
        }
        const [lit,dist]=dictionaries(kind);
        for(;;){
            const symbol=decode(lit);
            if(symbol===256)break;
            if(symbol<256){
                if(pos>=size)invalid();
                output[pos++]=symbol;continue;
            }
            const k=symbol-257;
            if(k>=sizes.length)invalid();
            const len=sizes[k]+(k>=8&&k<28?take((k>>2)-1):0);
            const id=decode(dist),n=(id>>1)-1;
            if(id>=30)invalid();
            const offset=id<4?id+1:1+((2+(id&1))<<n)+take(n);
            if(pos<offset||pos+len>size)invalid();
            for(let i=0;i<len;i++){output[pos]=output[pos-offset];pos++}
        }
    }while(!last);
    if(pos!==size||bits>=8||at!==bytes.length)invalid();
    return output;
}
