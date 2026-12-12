"""Profile pinned Unity sources and YAML serializations without opening vendor projects.

The output is a list of migration leads. Every match is lexical, including
mentions in tests. No dependency resolver, type checker or compatibility score.
"""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import argparse
import json
import os
import re
from upstream import PINS, ROOT, git, location

# Unity ClassIDReference (6000.2). Primitive IDs measured with AssetDatabase.
KINDS = {1:"GameObject",4:"Transform",20:"Camera",23:"MeshRenderer",33:"MeshFilter",
         50:"Rigidbody2D",54:"Rigidbody",58:"CircleCollider2D",60:"PolygonCollider2D",
         61:"BoxCollider2D",64:"MeshCollider",65:"BoxCollider",66:"CompositeCollider2D",
         68:"EdgeCollider2D",70:"CapsuleCollider2D",81:"AudioListener",82:"AudioSource",
         95:"Animator",96:"TrailRenderer",102:"TextMesh",108:"Light",111:"Animation",
         114:"MonoBehaviour",120:"LineRenderer",135:"SphereCollider",136:"CapsuleCollider",
         137:"SkinnedMeshRenderer",143:"CharacterController",146:"WheelCollider",154:"TerrainCollider",
         195:"NavMeshAgent",198:"ParticleSystem",212:"SpriteRenderer",218:"Terrain",223:"Canvas",
         224:"RectTransform",328:"VideoPlayer",1001:"PrefabInstance",19719996:"TilemapCollider2D"}
PRIMITIVES={10202:"Cube",10206:"Cylinder",10207:"Sphere",10208:"Capsule",10209:"Plane",10210:"Quad"}
HEADER=re.compile(rb"^--- !u!(\d+) &(-?\d+)( stripped)?\r?$",re.M)
BUILTIN=re.compile(rb"m_Mesh: \{fileID: (\d+), guid: 0000000000000000e000000000000000")
GUID=re.compile(rb"guid: ([0-9a-f]{32})")
COMPILED=re.compile(r'//[^\n]*|/\*.*?\*/|@"(?:""|[^"])*"|"(?:\\.|[^"\\])*"',re.S)
HOOKS=re.compile(r'\b(?:void|IEnumerator)\s+(Awake|Start|OnEnable|OnDisable|OnDestroy|Update|LateUpdate|FixedUpdate|OnTrigger(?:Enter|Stay|Exit)(?:2D)?|OnCollision(?:Enter|Stay|Exit)(?:2D)?|OnMouse\w+|OnGUI|OnRender\w+|OnAudioFilterRead)\s*\(')
GROUPS={
    "XRI": r'\b(?:XRBaseInteractable|XRGrabInteractable|XRInteractionManager|XRRayInteractor|XRSimpleInteractable|NearFarInteractor|XRDirectInteractor|Interaction\.Toolkit)\b',
    "XR Hands": r'\b(?:XRHand\w*|UnityEngine\.XR\.Hands)\b',
    "Spatial SDK": r'\b(?:Unity\.PolySpatial|SpatialAdapter|PXR_\w+|PICO\.XR|Unity\.XR\.PICO|PICO\.Spatial|SpatialApp\w*)\b',
    "Input System": r'\b(?:InputAction\w*|UnityEngine\.InputSystem|PlayerInput)\b',
    "Legacy input": r'\bInput\s*\.',
    "Physics": r'\b(?:Physics|Rigidbody|Collider|CharacterController)\b',
    "Physics 2D": r'\b(?:Physics2D|Rigidbody2D|Collider2D)\b',
    "Instantiation": r'\b(?:Instantiate|Destroy|AddComponent)\s*[<(]',
    "uGUI or TMP": r'\b(?:UnityEngine\.UI|TMPro|TextMeshPro\w*|TMP_Text|RectTransform|Canvas)\b',
    "UI Toolkit": r'\b(?:UnityEngine\.UIElements|UIDocument|VisualElement)\b',
    "Animation": r'\b(?:Animator|Animation|AnimationClip|Playables|PlayableDirector)\b',
    "Scene loading": r'\b(?:SceneManager|Addressables|AssetBundle|Resources\.Load\w*)\b',
    "Render pipeline": r'\b(?:Graphics|Shader|MaterialPropertyBlock|CommandBuffer|ScriptableRender\w*|RenderTexture|QualitySettings|GL)\b',
    "Particles or VFX": r'\b(?:ParticleSystem|VisualEffect|VFXEventAttribute)\b',
    "Compute": r'\b(?:ComputeShader|ComputeBuffer|GraphicsBuffer)\b',
    "ECS or jobs": r'\b(?:Unity\.Entities|Unity\.Jobs|NativeArray|IJob\w*|EntityManager|BurstCompile|ISystem)\b',
    "Navigation": r'\b(?:NavMesh\w*|UnityEngine\.AI)\b',
    "AR Foundation": r'\b(?:ARPlaneManager|ARSession|ARTrackedImage|XR\.ARFoundation)\b',
    "Cinemachine": r'\bCinemachine\w*\b',
    "Networking": r'\b(?:UnityWebRequest|Netcode|NetworkBehaviour|NetworkVariable|NetworkManager|Photon|Unity\.Transport)\b',
    "Files or threads": r'\b(?:System\.IO|System\.Threading|System\.Reflection|DllImport|Thread|Task)\b',
}
TOKENS={k:re.compile(v) for k,v in GROUPS.items()}
DROP={"Library","node_modules","Temp","Logs","obj",".git"}
MAX=48*1024*1024

def paths(root):
    for current,dirs,files in os.walk(root,followlinks=False):
        dirs[:]=sorted(item for item in dirs if item not in DROP and not (Path(current)/item).is_symlink())
        for f in sorted(files):
            path=Path(current)/f
            if not path.is_symlink():yield path

def tracked_files(root, suffix):
    return (p for p in paths(root) if p.suffix==suffix)

def key(path,root):
    return path.relative_to(root).as_posix()

def read(path):
    if path.stat().st_size>MAX:return None
    return path.read_bytes()

def project(repo, scenes):
    root=location(repo)
    if git(root,"rev-parse","HEAD")!=PINS[repo]:
        raise ValueError(f"Check pin {repo}")
    totals=Counter()
    support=Counter()
    evidence={}
    classes=Counter()
    hooks=Counter()
    primitives=Counter()
    editors=Counter()
    pkgs=set()
    for p in paths(root):
        path=key(p,root)
        if p.name=="ProjectVersion.txt" and p.parent.name=="ProjectSettings":
            version=re.search(r'^m_EditorVersion:\s*([^\s]+)',p.read_text(errors="ignore"),re.M)
            if version:editors[version.group(1)]+=1
        elif p.name=="manifest.json" and p.parent.name=="Packages":
            try:
                packages=json.loads(p.read_text(encoding="utf-8-sig"))
                pkgs.update(x for x in packages.get("dependencies",{}) if re.fullmatch(r'[a-z0-9.\-_]+',x))
            except (ValueError,UnicodeError,AttributeError):totals["manifestParseFailures"]+=1
        elif p.suffix in (".cs",".unity",".prefab",".shader"):
            ext=p.suffix[1:]
            totals[ext]+=1
            data=read(p)
            if data is None:totals["over48MiB"]+=1;continue
            if data.startswith(b'version https://git-lfs.github.com/spec/'):
                totals["lfsPointers"]+=1;continue
            if p.suffix==".cs":
                if "Editor" in p.parts or "Editor~" in p.parts:totals['editorCs']+=1;continue
                if b'\x00' in data:totals["nonTextCs"]+=1;continue
                text=COMPILED.sub(lambda m:'\n'*m[0].count('\n'),data.decode("utf-8","ignore"))
                totals['inspectedCs']+=1
                hooks.update(HOOKS.findall(text))
                for name,token in TOKENS.items():
                    match=token.search(text)
                    if not match:continue
                    support[name]+=1
                    if name not in evidence:
                        evidence[name]=[path,text.count('\n',0,match.start())+1,match[0].strip()]
            elif p.suffix in ('.unity','.prefab'):
                if not data.startswith(b"%YAML"):totals["nonYaml"]+=1;continue
                totals[ext+"Yaml"]+=1
                profile=Counter(KINDS.get(int(m[1]),"Other") for m in HEADER.finditer(data) if m[3] is None)
                classes.update(profile)
                if p.suffix!='.unity':continue
                meshes=Counter(PRIMITIVES.get(int(x),"Other") for x in BUILTIN.findall(data))
                primitives.update(meshes)
                if not meshes:continue
                refs={x for x in GUID.findall(data) if not x.startswith(b'0000000000000000')}
                scenes.append({"project":repo,"path":path,"sha256":sha256(data).hexdigest(),
                               "meshes":dict(meshes),"objects":profile["GameObject"],"scripts":profile["MonoBehaviour"],
                               "prefabs":profile["PrefabInstance"],"externalGUIDs":len(refs)})
    return {"project":repo,"revision":PINS[repo],"versions":dict(editors),"files":dict(totals),
            "components":dict(classes),"scenePrimitives":dict(primitives),"callbacks":dict(hooks),
            "scriptSignals":dict(support),"evidence":evidence,"packages":sorted(pkgs)}

def save(path,values):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(values,sort_keys=True,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',default=ROOT/'Validation',type=Path)
    ns=parser.parse_args()
    scenes=[]
    projects=[]
    for repo in sorted(PINS):
        p=project(repo,scenes)
        projects.append(p)
        print(repo,p["files"].get("inspectedCs",0),p["files"].get("unityYaml",0),sum(p["scenePrimitives"].values()),flush=True)
    save(ns.output/'survey.json',projects)
    save(ns.output/'scenes.json',scenes)
    print(len(projects),"projects",len(scenes),"primitive-bearing scenes",len(set(s["project"] for s in scenes)),"projects with such scenes")
