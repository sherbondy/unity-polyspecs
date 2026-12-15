"""Stage pinned URP examples and original PolySpecs color checks in a private SampleLab."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from component_lab import ROOT, verify_inputs

def main():
    cases = json.loads((ROOT/"Validation/renderer-cases.json").read_text())
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("case", nargs="?", choices=sorted([*cases,"cubic","hdr","distant","ramp","minimum"]))
    args = parser.parse_args()
    lab = ROOT/".work/SampleLab"
    if lab.resolve() != lab or not (lab/"ProjectSettings/ProjectVersion.txt").is_file():
        raise ValueError("Use a private .work/SampleLab Unity project.")
    spec = json.loads((ROOT/"Validation/feature-sources.json").read_text())
    packages = [p for p in (lab/"Library/PackageCache").glob(spec["package"]+"@*")
                if p.resolve()==p and (p/"package.json").is_file()
                and json.loads((p/"package.json").read_text()).get("version")==spec["version"]]
    if len(packages) != 1:
        raise ValueError("Install "+spec["package"]+" "+spec["version"]+" in SampleLab first.")
    original = packages[0]/"Samples~"
    contents = {}
    for path, digest in spec["files"].items():
        source = original/path
        if (source.resolve()!=source or not source.is_relative_to(original) or
                source.suffix not in {".cs",".shader"} or source.name in contents):
            raise ValueError("Unexpected sample path")
        data = source.read_bytes()
        if sha256(data).hexdigest()!=digest:
            raise ValueError("Review the digest of "+source.name)
        contents[source.name]=data
    own = ["SurveyFeature.cs","GradeDial.cs","HarborGrade.shader","RejectColor.shader","HarborGradeFeature.cs","PolySpecs.PassLab.asmdef"]
    for name in own:
        if name in contents:
            raise ValueError("Name collision")
        contents[name]=(ROOT/"Validation/Runtime"/name).read_bytes()
    dest=lab/"Assets/PassLab"
    for shader in dest.rglob("*.shader"):
        if shader.resolve()!=shader or shader.parent!=dest or shader.name not in contents:
            raise ValueError("Unexpected shader")
        if shader.name not in own and shader.read_bytes()!=contents[shader.name]:
            raise ValueError("Unexpected shader change")
    verify_inputs(dest,contents,own,args.check)

    def stage(path,data):
        if path.resolve()!=path:
            raise ValueError("Unexpected trial path")
        if not args.check:
            path.parent.mkdir(parents=True,exist_ok=True)
            if not path.is_file() or path.read_bytes()!=data:
                path.write_bytes(data)
        if path.read_bytes()!=data:
            raise ValueError("Restage "+path.name)

    stage(lab/"Inputs/FilterTrace.js",(ROOT/"Validation/Interop/FilterTrace.js").read_bytes())
    stage(lab/"AgentScripts/FilterTrials.cs",(ROOT/"Validation/Editor/FilterTrials.cs").read_bytes())
    if args.case:
        selection=cases.get(args.case,"HarborGradeFeature")
        stage(lab/"Inputs/filters.txt",(args.case+" "+selection+"\n").encode())
    print(len(spec["files"]),"pinned URP files and",len(own)+2,"PolySpecs files verified.")

if __name__=="__main__":
    main()
