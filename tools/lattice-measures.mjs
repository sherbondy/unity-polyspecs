import {numericPairs} from './numeric-pairs.mjs';
import {program,cohorts} from './mathematics-cases.mjs';

export const lattice=program(cohorts);

function scalarType(entry,index,length){
    if(entry.owner==='Random'&&index===length-1)return 'exact';
    const {result:r,owner:t,name,params}=entry;
    if(name==='ToString'||name==='GetHashCode'||name==='Equals')return 'exact';
    const kind=r==='void'?t:r;
    if(t==='Random'&&name.startsWith('Next')&&!name.includes('Direction')&&name!=='NextQuaternionRotation')return 'exact';
    if(entry.group.startsWith('lanes')||name==='get_Item'||name==='set_Item'||name.startsWith('shuffle'))return 'exact';
    if(params.some(p=>/^double.*&$/.test(p)))return 'double';
    if(/^(?:float|double|quaternion|RigidTransform|AffineTransform|Geometry\.)/.test(kind)||
        params.some(p=>/^(?:float|double|quaternion).*&$/.test(p)))
        return kind.startsWith('double')?'double':'float';
    return 'exact';
}

export const {compare:compareLattice,decode:readLattice,callBits:latticeBits,
    verifyBits:verifyLatticeBits,capture:captureLattice,verify:verifyLattice}=
    numericPairs('Lattice',lattice,{phases:9,limit:2048,values:514932,kind:scalarType});
