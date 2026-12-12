"""Extract numeric transforms, built-in mesh IDs and collision parameters for isolated Unity checks.

No vendor scripts, textures, model assets, names, prefab variants or materials
are loaded into Unity in this test. This is a limited YAML reader, not an importer.
"""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
import math
import re

from survey import HEADER, KINDS, PRIMITIVES, BUILTIN, tracked_files, read, save
from upstream import PINS, ROOT, location, git

TRANSFORM={4,224}
SHAPE={65,135,136,58,61,70}
BODY={54,50}
FIELD=re.compile(rb'^  (m_\w+): ([^\r\n]*)',re.M)
NUMBER=rb"[-+]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?\d+)?"
COORD=re.compile(rb"\b[xyzw]: ("+NUMBER+rb")")
REFERENCE=re.compile(rb"fileID: (-?\d+)")

def vec(key,values,default):
    found=[float(x) for x in COORD.findall(values.get(key,b''))]
    if len(found)!=len(default) or not all(math.isfinite(n) and abs(n)<1e9 for n in found):return default
    return found

def ref(key,values):
    match=REFERENCE.search(values.get(key,b''))
    return match[1] if match else b'0'

def number(key,values,default):
    raw=values.get(key,b'')
    if not re.fullmatch(NUMBER,raw):return default
    result=float(raw)
    return result if math.isfinite(result) and abs(result)<1e9 else default

def shape(t,values):
    dims=2 if t in (58,61,70) else 3
    center=vec(b'm_Offset' if dims==2 else b'm_Center',values,[0]*dims)
    size=vec(b'm_Size',values,[1]*dims)
    radius=number(b'm_Radius',values,.5)
    direction=int(number(b'm_Direction',values,1 if dims==3 else 0))
    return {"kind":t,"center":center,"size":size,"radius":radius,
            "height":number(b'm_Height',values,2),"direction":direction,"enabled":bool(number(b'm_Enabled',values,1)),
            "trigger":bool(number(b'm_IsTrigger',values,0))}

def fixture(data):
    objects={}
    anchors={}
    transforms={}
    header=list(HEADER.finditer(data))
    def entry(obj):return objects.setdefault(obj,{})
    for i,match in enumerate(header):
        code=int(match[1])
        if match[3] or code not in TRANSFORM|SHAPE|BODY|{1,33,64}:continue
        end=header[i+1].start() if i+1<len(header) else len(data)
        source=data[match.end():end]
        values=dict(FIELD.findall(source))
        if code==1:
            entry(match[2]).update({"layer":int(number(b'm_Layer',values,0)),
                                    "active":bool(number(b'm_IsActive',values,1))})
            continue
        obj=ref(b'm_GameObject',values)
        if obj==b'0':continue
        if code in TRANSFORM:
            transforms[obj]=match[2]
            anchors[match[2]]=(obj,ref(b'm_Father',values),{
                "p":vec(b'm_LocalPosition',values,[0,0,0]),
                "q":vec(b'm_LocalRotation',values,[0,0,0,1]),
                "s":vec(b'm_LocalScale',values,[1,1,1])})
        elif code in (33,64):
            mesh=BUILTIN.search(source)
            if mesh and int(mesh[1]) in PRIMITIVES:
                entry(obj)["mesh" if code==33 else "meshBounds"]=PRIMITIVES[int(mesh[1])]
        elif code in SHAPE:
            entry(obj).setdefault('shapes',[]).append(shape(code,values))
        elif code in BODY:
            entry(obj)["body"]={"kind":code,"mass":number(b'm_Mass',values,1),
                "gravity":number(b'm_GravityScale' if code==50 else b'm_UseGravity',values,1),
                "constraints":int(number(b'm_Constraints',values,0)),
                "kinematic":bool(number(b'm_IsKinematic',values,0) or number(b'm_BodyType',values,0))}
    result=[]
    placed={}
    def visit(anchor,ancestors):
        if anchor in placed:return placed[anchor]
        if anchor not in anchors or anchor in ancestors or len(ancestors)>100:return -1
        obj,parent,tr=anchors[anchor]
        ancestor=visit(parent,ancestors|{anchor})
        item=objects.get(obj,{})
        index=len(result)
        result.append({"parent":ancestor,**tr,**item})
        placed[anchor]=index
        return index
    for obj,fields in objects.items():
        if fields.keys()&{'mesh','meshBounds','shapes','body'}:visit(transforms.get(obj),set())
    return result

def main():
    lab=ROOT/'.work'/'SampleLab'
    fixtures=[]
    for repo in sorted(PINS):
        base=location(repo)
        if git(base,"rev-parse","HEAD")!=PINS[repo]:raise ValueError('Pin mismatch '+repo)
        for path in tracked_files(base,'.unity'):
            data=read(path)
            if not data or not data.startswith(b'%YAML'):continue
            nodes=fixture(data)
            if not nodes:continue
            fixtures.append({"id":str(len(fixtures)+1).zfill(4),"project":repo,
                "path":path.relative_to(base).as_posix(),"sha256":sha256(data).hexdigest(),"nodes":nodes})
    (lab/'Inputs').mkdir(exist_ok=True)
    (lab/'Inputs'/'fixtures.json').write_text(json.dumps(fixtures,allow_nan=False,separators=(',',':')))
    print(len(fixtures),"fixtures from",len({f['project'] for f in fixtures}),"projects")
    print(sum(len(f["nodes"]) for f in fixtures),"nodes",max(len(f["nodes"]) for f in fixtures),"largest")
    print(Counter(n["mesh"] for f in fixtures for n in f["nodes"] if "mesh" in n))
    print(Counter(KINDS[s["kind"]] for f in fixtures for n in f["nodes"] for s in n.get("shapes",[])))

if __name__=="__main__":main()
