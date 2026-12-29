// Lens scripts don't always have TextEncoder, TextDecoder or atob. Keep byte
// conversion independent of the transport so save files and forms agree.
function polyByteText(S){
    const fail=msg=>{throw S.exception(msg)};
    const abc='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const unit=c=>String.fromCharCode(c);
    function base64(input,breaks=false){
        let out='';
        for(let i=0;i<input.length;i+=3){
            if(breaks&&i&&i%57===0)out+='\r\n';
            const n=input[i]<<16|input[i+1]<<8|input[i+2];
            out+=abc[n>>>18]+abc[n>>12&63]+(i+1<input.length?abc[n>>6&63]:'=')+(i+2<input.length?abc[n&63]:'=');
        }
        return out;
    }
    // Return -1 on malformed input or a short destination. A Try call
    // can leave complete triples in the prefix of the caller's span.
    function unpack(s,out,first,room){
        let used=0;
        for(let i=0;i<s.length;i+=4){
            if(i+4>s.length)return -1;
            const last=i+4===s.length;
            const bytes=last&&s[i+3]==='='?s[i+2]==='='?1:2:3;
            const a=abc.indexOf(s[i]),b=abc.indexOf(s[i+1]);
            const c=bytes<2?0:abc.indexOf(s[i+2]),d=bytes<3?0:abc.indexOf(s[i+3]);
            if((a|b|c|d)<0||used+bytes>room)return -1;
            const bits=a<<18|b<<12|c<<6|d;
            out[first+used++]=bits>>16;
            if(bytes>1)out[first+used++]=bits>>8&255;
            if(bytes>2)out[first+used++]=bits&255;
        }
        return used;
    }
    const compact=s=>s.replace(/[ \r\n\t]/g,'');
    function tryBinary(s,out,first,room){return unpack(compact(s),out,first,room)}
    function binary(s){
        if(s==null)throw S.exception('Expected a Base64 string','System.ArgumentNullException');
        s=compact(s);
        const n=s.length%4?0:s.length/4*3-(s.endsWith('==')?2:s.endsWith('=')?1:0);
        const bytes=new Uint8Array(n);
        if(unpack(s,bytes,0,n)<0)throw S.exception('Invalid Base64 string','System.FormatException');
        return bytes;
    }
    function charset(value){
        if(value?.webName)return value.webName;
        switch(String(value).toLowerCase().replace(/[-_ ]/g,'')){
            case 'utf8':case '65001':return 'utf-8';
            case 'ascii':case 'usascii':case '20127':return 'us-ascii';
            case 'latin1':case 'iso88591':case '28591':return 'iso-8859-1';
            case 'unicode':case 'utf16le':case 'utf16':case '1200':return 'utf-16';
            case 'bigendianunicode':case 'utf16be':case '1201':return 'utf-16BE';
            case 'utf32':case 'utf32le':case '12000':return 'utf-32';
            case 'utf32be':case '12001':return 'utf-32BE';
            default:fail('Unsupported text encoding '+value);
        }
    }
    function encode(text,enc='utf-8'){
        if(typeof text!=='string')fail('Expected a string');
        const type=charset(enc);
        if(type==='utf-8')return polyUtf8(text);
        const out=[],be=type.endsWith('BE'),wide=type.startsWith('utf-32');
        if(type==='us-ascii'||type==='iso-8859-1'){
            const max=type==='us-ascii'?127:255;
            for(let i=0;i<text.length;i++){const n=text.charCodeAt(i);out.push(n<=max?n:63)}
            return out;
        }
        function word(c){if(be)out.push(c>>8&255,c&255);else out.push(c&255,c>>8&255)}
        for(let i=0;i<text.length;i++){
            let c=text.codePointAt(i);
            if(c>65535)i++;
            if(c>=0xd800&&c<0xe000)c=65533;
            if(wide){word(be?c>>16:c);word(be?c:c>>16)}
            else if(c<=65535)word(c);
            else{word(0xd800+((c-65536)>>10));word(0xdc00+(c&1023))}
        }
        return out;
    }
    function decode(bytes,enc='utf-8',bom=false){
        if(bytes==null)fail('Expected a byte array');
        let type=charset(enc),i=0;
        if(bom){
            if(bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf){type='utf-8';i=3}
            else if(bytes[0]===255&&bytes[1]===254){
                const wide=bytes[2]===0&&bytes[3]===0;
                type=wide?'utf-32':'utf-16';i=wide?4:2;
            }else if(bytes[0]===254&&bytes[1]===255){type='utf-16BE';i=2}
            else if(bytes[0]===0&&bytes[1]===0&&bytes[2]===254&&bytes[3]===255){type='utf-32BE';i=4}
        }
        return decodeRange(bytes,type,i,false,false);
    }
    function decodeRange(bytes,type,i,strict,managed){
        let out='';
        if(type==='us-ascii'||type==='iso-8859-1'){
            while(i<bytes.length){const c=bytes[i++];out+=unit(c>=128&&type==='us-ascii'?63:c)}
        }else if(type!=='utf-8'){
            const be=type.endsWith('BE'),wide=type.startsWith('utf-32');
            const word=k=>be?bytes[k]<<8|bytes[k+1]:bytes[k+1]<<8|bytes[k];
            while(i<bytes.length){
                if(i+(wide?4:2)>bytes.length){if(strict)return null;out+='\ufffd';break}
                let c=word(i);i+=2;
                if(wide){const x=word(i);i+=2;c=be?c*65536+x:c+x*65536}
                else if(c>=0xd800&&c<0xdc00&&i+2<=bytes.length&&word(i)>=0xdc00&&word(i)<0xe000){
                    c=65536+(c-0xd800)*1024+word(i)-0xdc00;i+=2;
                }
                if(c>0x10ffff||c>=0xd800&&c<0xe000){if(strict)return null;c=65533}
                out+=String.fromCodePoint(c);
            }
        }else while(i<bytes.length){
            const b=bytes[i++];
            if(b<128){out+=unit(b);continue}
            const count=b>=194&&b<224?1:b>=224&&b<240?2:b>=240&&b<245?3:0;
            let n=b&(63>>count),valid=count>0;
            for(let j=0;j<count;j++){
                const t=bytes[i];
                if((t&192)!==128||!j&&(b===224&&t<160||b===237&&t>=160||b===240&&t<144||b===244&&t>=144)){
                    if(managed&&(t&192)===128)i++;
                    valid=false;break;
                }
                i++;n=n*64+(t&63);
            }
            if(strict&&!valid)return null;
            out+=String.fromCodePoint(valid?n:0xfffd);
        }
        return out;
    }
    // TextAsset.DecodeString tries its strict BOM encodings in descending
    // order, then applies the player's replacement fallback to the *whole*
    // input. A malformed UTF-32 LE payload can still be valid UTF-16 LE.
    function assetText(b){
        const attempt=(type,start)=>decodeRange(b,type,start,true,true);
        let result=null;
        if(b[0]===0&&b[1]===0&&b[2]===254&&b[3]===255)result=attempt('utf-32BE',4);
        else if(b[0]===255&&b[1]===254){
            if(b[2]===0&&b[3]===0)result=attempt('utf-32',4);
            if(result===null)result=attempt('utf-16',2);
        }else if(b[0]===254&&b[1]===255)result=attempt('utf-16BE',2);
        else if(b[0]===239&&b[1]===187&&b[2]===191)result=attempt('utf-8',3);
        return result===null?decodeRange(b,'utf-8',0,false,true):result;
    }
    return {base64,binary,tryBinary,charset,encode,decode,assetText};
}
