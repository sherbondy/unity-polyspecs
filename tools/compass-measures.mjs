import {numericPairs} from './numeric-pairs.mjs';
import {program,inputs} from './spatial-value-cases.mjs';

export const compass=program();

// Projection, color parsing and intersection calls can return a boolean
// followed by four or more float channels through byref arguments.
function channel({result,owner,name},index){
    if(name==='GetHashCode'||name==='Equals'||result==='string'||result==='int'||result==='byte'||
        result==='uint'||result==='ushort'||result==='Color32')return 'exact';
    if(result==='bool')return index>0&&['Inverse3DAffine','TryParseHtmlString','Raycast','IntersectRay'].includes(name)?'float':'exact';
    if(result==='double')return 'double';
    if(name==='get_Item'||name==='set_Item'||name==='op_Implicit'||name==='op_Explicit')return 'exact';
    const type=result==='void'?owner:result;
    if(/Int|Enumerator/.test(type)||['Resolution','RefreshRate','ColorUtility','Color32','int2','int3'].includes(type))return 'exact';
    return 'float';
}

export const {compare:compareCompass,decode:readCompass,callBits:compassBits,
    verifyBits:verifyCompassBits,capture:captureCompass,verify:verifyCompass}=
    numericPairs('Compass',compass,{phases:inputs,limit:4096,values:55967,kind:channel});
