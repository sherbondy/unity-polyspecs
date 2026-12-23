// Only bundled when Application.systemLanguage is used and the author
// enables device language. Resolve locally, never record the locale string.
function polyDeviceLanguage(){
    let raw;
    try{raw=global.localizationSystem?.getLanguage()}catch{return 43}
    if(typeof raw!=='string')return 43;
    const [tag,second]=raw.trim().toLowerCase().split(/[-_]/);
    if(tag==='zh'){
        if(second==='hant')return 41;
        if(second==='hans')return 40;
        if(['hk','mo','tw'].includes(second))return 41;
        if(['cn','sg'].includes(second))return 40;
        return 6;
    }
    const language={af:0,ar:1,eu:2,be:3,bg:4,ca:5,cs:7,da:8,nl:9,en:10,et:11,fo:12,fi:13,fr:14,de:15,
        el:16,he:17,iw:17,hu:18,is:19,id:20,in:20,it:21,ja:22,ko:23,lv:24,lt:25,no:26,nb:26,nn:26,pl:27,
        pt:28,ro:29,ru:30,sh:31,sr:31,hr:31,sk:32,sl:33,es:34,sv:35,th:36,tr:37,uk:38,vi:39,hi:42};
    return Object.prototype.hasOwnProperty.call(language,tag)?language[tag]:43;
}

