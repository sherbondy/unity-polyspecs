#!/usr/bin/env python3
"""Check the C# examples in Manual against a local Unity installation."""

import argparse
import os
from pathlib import Path
import re
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[1]
MANUAL = ROOT / "Manual"
PROJECT = ROOT / "Playground"
TARGET = "6000.7.1f1"
OPTIONAL = ("Unity.Addressables", "Unity.ResourceManager", "Unity.XR.ARFoundation", "Unity.XR.ARSubsystems")


# Small fragments in the manual rely on the caller's variables and context.
# Supply only their enclosing declarations. APIs come from Unity assemblies.
XRI = "UnityEngine.XR.Interaction.Toolkit UnityEngine.XR.Interaction.Toolkit.Interactables"
ELEMENTS = "UnityEngine.UIElements"
INPUT = "UnityEngine.InputSystem"
COMPLETE = re.compile(r"^\s*(?:(?:public|sealed|abstract|protected|unsafe|static|partial|internal|readonly)\s+)*"
                      r"(?:class|struct|interface|enum|record)\s+", re.MULTILINE)
FENCES = re.compile(r"^\x60\x60\x60csharp\n([\s\S]*?)^\x60\x60\x60\s*$", re.MULTILINE)
IMPORTS = re.compile(r"^using ([\w.]+);[ \t]*$", re.MULTILINE)


def fragment(code, *, imports="", fields="", args="", base="MonoBehaviour", members=False, result="void"):
    namespaces = set(imports.split()) | set(IMPORTS.findall(code)) | {"UnityEngine"}
    header = "".join(f"using {ns};\n" for ns in sorted(namespaces))
    code = IMPORTS.sub("", code)
    if not members:
        # Keep the original line numbers for diagnostics.
        code = f"{result} Example({args}) {{" + code + "\n}"
    return header, base, fields, code


def context(page, code):
    if page in {"AssetBundles", "Build", "Games"} or (page == "Text" and "BuildOptions" in code):
        return fragment(code)
    if page == "Cameras":
        if "TakePhoto(" in code:
            return fragment(code, members=True)
        return fragment(code, args="Camera feed, Transform bird, RectTransform marker, UnityEngine.UI.RawImage display")
    if page == "Composition":
        return fragment(code, imports="TMPro", args="TMP_InputField field, TMP_InputValidator rules")
    if page == "Compute":
        return fragment(code, imports="System.Collections.Generic")
    if page == "Controls":
        return fragment(code, imports=XRI, base="XRBaseInteractable", fields="public GameObject focusBar;",
                        members="override" in code, args="XRInteractionUpdateOrder.UpdatePhase updatePhase")
    if page == "Effects":
        return fragment(code, args="ParticleSystem system")
    if page == "Elements":
        if "LocalizedString" in code:
            return fragment(code, imports=ELEMENTS, args="Label caption")
        return fragment(code, imports=ELEMENTS+" System.Collections.Generic", args="IStyle style, VisualElement grid")
    if page == "Forms":
        return fragment(code, imports=ELEMENTS+" System.Collections.Generic",
                        args="ListView routes, List<string> departures")
    if page == "Input":
        return fragment(code, members=True)
    if page in {"InputRecording", "Interactions"}:
        return fragment(code, imports=INPUT+" UnityEngine.InputSystem.Controls")
    if page == "Lightwell":
        return fragment(code, imports=XRI+" System.Collections.Generic", members=True,
                        fields="public Dictionary<IXRSelectInteractable,int> index; public System.Action<int> Rotate;")
    if page == "LocalAssets":
        return fragment(code, members=True, imports="System.Collections System.IO System.Threading.Tasks "
                        "UnityEngine.AddressableAssets UnityEngine.ResourceManagement.AsyncOperations")
    if page == "Objects":
        return fragment(code, members=True)
    if page == "Panels":
        return fragment(code, imports="UnityEngine.Tilemaps",
                        args="TilemapCollider2D wall, CompositeCollider2D outline, Vector2 hit")
    if page == "Performance":
        return fragment(code, members=True, fields="public System.Action<float> Flight;")
    if page == "Physics":
        return fragment(code, members=True, imports="Unity.Collections")
    if page == "Playables":
        return fragment(code, imports="UnityEngine.Playables", members="void Scrub(" in code,
                        args="PlayableGraph graph, Light lamp" if "ScriptPlayable" in code
                        else "PlayableDirector director, Animator next")
    if page == "Requests":
        if code.lstrip().startswith("static System.Collections.IEnumerator "):
            return fragment(code, members=True)
        return fragment(code, imports="System.Collections.Generic UnityEngine.Networking", args="string url",
                        result="System.Collections.IEnumerator")
    if page == "Rig":
        return fragment(code, args="SkinnedMeshRenderer hand")
    if page == "RendererFeatures":
        return fragment(code, imports="UnityEngine.Rendering", args="Camera camera")
    if page == "Sprites":
        return fragment(code, args="Texture2D front, Texture2D back, SpriteRenderer face")
    if page == "Tabletop":
        return fragment(code, members=True, imports="System.Collections.Generic UnityEngine.XR.ARFoundation "
                        "UnityEngine.XR.ARSubsystems", fields="""
            public ARRaycastManager rays;
            public ARPlaneManager planes;
            public List<ARRaycastHit> hits;
            public (Ray aim, Camera eye) game;
            public System.Func<ARPlane,Vector3,bool> Inside;
        """)
    if page == "Terrain":
        return fragment(code, args="Terrain shore, Vector3 probe, float waterY" if "SampleHeight" in code
                        else "MeshFilter filter, MeshCollider surface")
    if page == "Text":
        return fragment(code, imports="TMPro", args="TMP_Text label")
    if page == "Toolkit":
        return fragment(code, imports=ELEMENTS+" Unity.Properties", base="VisualElement", members=True,
                        fields="public int owner, captures; public bool locked; public System.Action<Vector2> Aim;")
    if page == "Touch":
        return fragment(code)
    if page == "UI":
        return fragment(code, args="UnityEngine.UI.Graphic pulse")
    raise ValueError(f"{page} needs an enclosing declaration for {code[:70]!r}")


def examples(manual):
    for doc in sorted(manual.glob("*.md")):
        text = doc.read_text()
        matches = list(FENCES.finditer(text))
        if text.count("\x60\x60\x60csharp") != len(matches):
            raise ValueError(f"Unmatched C# fence in {doc.name}")
        for i, match in enumerate(matches, 1):
            first = text[:match.start()].count("\n") + 2
            code = match.group(1)
            line = f'#line {first} "Manual/{doc.name}"\n'
            if COMPLETE.search(code):
                source = line + code
            else:
                imports, base, fields, body = context(doc.stem, code)
                source = f"{imports}class Host{i} : {base} {{\n{fields}\n{line}{body}\n}}"
            # Examples on one page may intentionally refer to each other.
            yield f"{doc.stem}-{i}.cs", "namespace Guides"+doc.stem+" {\n"+source+"\n}\n"


def references(extra):
    """Read reference paths only. Never pass a project response file to Roslyn."""
    library = PROJECT / "Library"
    artifacts = library / "Bee" / "artifacts"
    candidates = sorted(artifacts.glob("*/PolySpecs.Checks.Editor.rsp"), key=lambda f: f.stat().st_mtime)
    if not candidates or not (library / "ScriptAssemblies/PolySpecs.Editor.dll").is_file():
        raise ValueError(f"Open Playground in Unity {TARGET} and wait for script compilation")
    refs = {}
    for value in re.findall(r'^-r:"(.*?)"', candidates[-1].read_text(), re.MULTILINE):
        path = PROJECT / value
        if not path.name.endswith(".ref.dll") and path.is_file():
            refs[path.name] = path
    for path in sorted((library / "ScriptAssemblies").glob("*.dll")):
        if path.name.startswith(("Unity", "PolySpecs.")):
            refs.setdefault(path.name, path)
    for name in OPTIONAL:
        filename = name + ".dll"
        for directory in extra:
            path = directory.resolve() / filename
            if path.is_file():
                refs.setdefault(filename, path)
        if filename not in refs:
            raise ValueError(f"Provide --assemblies with {filename} from a Unity {TARGET} project")
    if "UnityEngine.CoreModule.dll" not in refs:
        raise ValueError("Check that the Editor used to compile Playground is still installed")
    return refs.values()


def compile_examples(editor, extra, rally, blocks):
    if not rally or not rally.is_file():
        raise ValueError("Use --rally with the C# file generated from Validation/Fixtures/Rally.inputactions")
    if rally.name != "Rally.cs" or "class @Rally" not in rally.read_text() or not rally.with_suffix(".inputactions").is_file():
        raise ValueError("Keep the generated Rally.cs next to its input action asset")
    if rally.with_suffix(".inputactions").read_bytes() != (ROOT / "Validation/Fixtures/Rally.inputactions").read_bytes():
        raise ValueError("Rally.inputactions differs from the checked-in action asset")
    sdk = editor.resolve() / "Contents/Resources/Scripting/DotNetSdk"
    compilers = sorted(sdk.glob("sdk/*/Roslyn/bincore/csc.dll"))
    if len(compilers) != 1 or not (sdk / "dotnet").is_file():
        raise ValueError(f"Use --editor with the path to the Unity {TARGET} app")
    refs = references(extra)
    with tempfile.TemporaryDirectory(prefix="polyspecs-guides-") as work:
        sources = []
        for name, text in blocks:
            path = Path(work) / name
            path.write_text(text)
            sources.append(path)
        # No Unity project changes. Only compile the snippets, never execute them.
        cmd = [sdk / "dotnet", compilers[0], "-nologo", "-nostdlib+", "-noconfig", "-t:library",
               "-langversion:9", "-unsafe+", "-nowarn:0649,0169,0414,0219", "-out:Guides.dll",
               *("-r:" + str(path) for path in refs), rally.resolve(), *sources]
        env = {**os.environ, "DOTNET_CLI_HOME": work, "DOTNET_NOLOGO": "1", "DOTNET_CLI_TELEMETRY_OPTOUT": "1"}
        result = subprocess.run(cmd, env=env, cwd=work)
        if result.returncode:
            raise SystemExit(result.returncode)
    print(f"Compiled {len(sources)} guide examples against {len(refs)} assembly references")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--editor", type=Path, default=Path("/Applications/Unity/Hub/Editor") / TARGET / "Unity.app")
    parser.add_argument("--assemblies", type=Path, action="append", default=[],
                        help="Additional Library/ScriptAssemblies directory. Repeat for separate projects.")
    parser.add_argument("--rally", type=Path, help="Unity-generated Rally.cs for the Input System section")
    parser.add_argument("--list", action="store_true", help="Check extraction and show the examples without compiling")
    args = parser.parse_args()
    blocks = list(examples(MANUAL))
    if not blocks:
        raise ValueError("No C# examples found")
    if args.list:
        for name, _ in blocks:
            print(name)
    else:
        compile_examples(args.editor, args.assemblies, args.rally, blocks)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        raise SystemExit(f"Guide check failed. {error}") from None
