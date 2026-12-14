function polyUtf8(text){
    const out=[];
    for(let i=0;i<text.length;i++){
        let c=text.codePointAt(i);
        if(c>65535)i++;
        if(c>=0xd800&&c<=0xdfff)c=65533;
        if(c<128)out.push(c);
        else if(c<2048)out.push(192|c>>6,128|c&63);
        else if(c<=65535)out.push(224|c>>12,128|c>>6&63,128|c&63);
        else out.push(240|c>>18,128|c>>12&63,128|c>>6&63,128|c&63);
    }
    return out;
}
