"""Stage original terrain tests plus a pinned pair of upstream scripts in SampleLab."""
from argparse import ArgumentParser
from component_lab import ROOT, stage

def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    check = parser.parse_args().check
    lab = ROOT / ".work/SampleLab"
    stage("SummitLab", "summit.lock.json",
          ["SummitProbe.cs", "PolySpecs.SummitLab.asmdef"],check)
    def install(directory,folder,filename):
        target=lab/folder/filename
        if target.resolve()!=target:
            raise ValueError("Unexpected trial location")
        data=(ROOT/"Validation"/directory/filename).read_bytes()
        if not check:
            target.parent.mkdir(parents=True,exist_ok=True)
            if not target.is_file() or target.read_bytes()!=data:
                target.write_bytes(data)
        if target.read_bytes()!=data:
            raise ValueError("Restage "+filename)
    for name in ("Highland","Ridge","Granite","Summit"):
        install("Editor","AgentScripts",name+"Trials.cs")
        install("Interop","Inputs",name+"Trace.js")
        if name!="Summit":
            install("Runtime","Assets/HighlandLab",name+"Probe.cs")
    install("Runtime","Assets/HighlandLab","PolySpecs.HighlandLab.asmdef")

if __name__=="__main__":
    main()
