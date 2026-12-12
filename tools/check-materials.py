"""Find numeric URP/HDRP material properties for an optional, in-memory scene check.

No shader, plug-in, art or project script is imported. Match GUIDs within the
owning Unity project, since separate HDRP and URP samples can reuse a GUID.
"""
import json
import re
from hashlib import sha256
from pathlib import Path
from survey import GUID,HEADER
from upstream import ROOT, PINS, location, git

def read_properties(meta):
    mat=meta.with_suffix("")
    if not mat.is_file() or mat.is_symlink() or mat.stat().st_size>65536:return
    data=mat.read_text(errors="strict")
    if not data.startswith("%YAML") or not re.search(r'^--- !u!21 ',data,re.M):return
    floats=dict(re.findall(r'^\s*- (_\w+): ([-+0-9.eE]+)\s*$',data,re.M))
    colors=dict(re.findall(r'^\s*- (_\w+): \{(r: [^}]+)\}',data,re.M))
    color=next((colors[prop] for prop in ("_BaseColor","_Color","_UnlitColor") if prop in colors),None)
    if not color:return
    rgba=[float(c) for c in re.findall(r'[rgba]: ([-+0-9.eE]+)',color)]
    if len(rgba)!=4:return
    return dict(color=rgba,metallic=float(floats.get('_Metallic',0)),smoothness=float(floats.get('_Smoothness',.5)),
                transparent=float(floats.get('_Surface',floats.get('_SurfaceType',0)))==1)

def collect():
    scenes=[r for r in json.loads((ROOT/"Validation"/"scenes.json").read_text()) if r["scripts"]==0 and r["prefabs"]==0]
    items={}
    for repo in sorted({s['project'] for s in scenes}):
        path=location(repo)
        if git(path,"rev-parse","HEAD")!=PINS[repo]:raise ValueError(repo)
        git(path,"sparse-checkout","add","--stdin",data="*.mat\n*.mat.meta\n")
        for s in scenes:
            if s["project"]!=repo:continue
            text=(path/s["path"]).read_bytes()
            if sha256(text).hexdigest()!=s['sha256']:raise ValueError(s['path'])
            root=path / Path(s['path'].split('Assets/')[0]) / "Assets"
            headers=list(HEADER.finditer(text))
            requested={}
            for i,match in enumerate(headers):
                if match[1]!=b'23':continue
                part=text[match.end():headers[i+1].start() if i+1<len(headers) else len(text)]
                section=re.search(rb'  m_Materials:\r?\n((?:  - [^\n]*\n)+)',part)
                if not section:continue
                guids=GUID.findall(section[1])
                if len(guids)==1 and not guids[0].startswith(b"0000000000000000"):
                    requested.setdefault(guids[0],[]).append(match[2].decode())
            overrides={}
            if requested:
                for meta in sorted(root.rglob("*.mat.meta")):
                    if meta.is_symlink():continue
                    identifier=GUID.search(meta.read_bytes())
                    if not identifier or identifier[1] not in requested:continue
                    sample=read_properties(meta)
                    if not sample:continue
                    for obj in requested[identifier[1]]:
                        if obj in overrides:raise ValueError(f"Duplicate material in {root}")
                        overrides[obj]=sample
            items[s["project"]+"/"+s["path"]]=overrides
    return items

if __name__=="__main__":
    folder=ROOT/".work"/"SampleLab"/"Inputs"
    folder.mkdir(exist_ok=True)
    result=collect()
    (folder/"materials.json").write_text(json.dumps(result,allow_nan=False,indent=1))
    print(sum(map(len,result.values())),"renderer property sets across",sum(bool(i) for i in result.values()),"scenes")
