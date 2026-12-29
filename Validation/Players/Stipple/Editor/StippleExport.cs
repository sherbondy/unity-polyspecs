using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Stipple/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Stipple project.");
var lastPath = last.path;
const string source = "Assets/StippleClient.unity";
const string client="Stipple";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;

try
{
    var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    var camera = new GameObject("Main Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    camera.transform.position = new Vector3(0, 0, -10);
    var trial = new GameObject("Client").AddComponent<StippleTrial>();
    const string program = "Assets/PrimitivePaint.shader";
    File.WriteAllText(program, @"Shader ""PolySpecs/Validation/PaintedVertices""
{
    Properties { _Ink (""Ink"", Color) = (1, 0, 0, 1) }
    SubShader
    {
        Cull Off ZWrite Off ZTest Always
        Pass
        {
            CGPROGRAM
            #pragma target 4.5
            #pragma vertex vert
            #pragma fragment frag
            #include ""UnityCG.cginc""
            StructuredBuffer<float4> _Locations;
            float4 _Ink;
            struct Varyings
            {
                float4 position : SV_POSITION;
                float4 tint : COLOR;
            };
            Varyings vert(uint vertexID : SV_VertexID, uint instanceID : SV_InstanceID)
            {
                Varyings output;
                float2 location = _Locations[vertexID].xy;
                location.x += instanceID * 1.0;
                output.position = float4(location, 0.5, 1);
                output.tint = instanceID == 0 ? _Ink : _Ink.grba;
                return output;
            }
            float4 frag(Varyings i) : SV_Target { return i.tint; }
            ENDCG
        }
    }
}");
    AssetDatabase.ImportAsset(program, ImportAssetOptions.ForceSynchronousImport);
    var shader = AssetDatabase.LoadAssetAtPath<Shader>(program);
    if (!shader || ShaderUtil.ShaderHasError(shader)) throw new InvalidOperationException("Primitive shader");
    var material = new Material(shader) { name = "Paint", enableInstancing = true };
    AssetDatabase.CreateAsset(material, "Assets/InkStroke.mat");
    trial.eye = camera;
    trial.paint = material;
    const string second = "Assets/PrimitiveTile.shader";
    File.WriteAllText(second, @"Shader ""PolySpecs/Validation/PaintedMesh""
{
    Properties { _Ink (""Ink"", Color) = (1, 0, 0, 1) }
    SubShader
    {
        Cull Off ZWrite Off ZTest Always
        Pass
        {
            CGPROGRAM
            #pragma target 4.5
            #pragma vertex vert
            #pragma fragment frag
            #include ""UnityCG.cginc""
            float4 _Ink;
            struct Attributes
            {
                float4 vertex : POSITION;
                float2 offset : TEXCOORD0;
                float4 rgb : COLOR;
                uint index : SV_InstanceID;
            };
            struct Varyings
            {
                float4 clip : SV_POSITION;
                float4 shade : COLOR;
            };
            Varyings vert(Attributes v)
            {
                Varyings output;
                float2 p = v.vertex.xy + v.offset;
                p.x += v.index * 1.0;
                output.clip = float4(p, 0.5, 1);
                output.shade = v.rgb * (v.index == 0 ? _Ink : _Ink.grba);
                return output;
            }
            float4 frag(Varyings i) : SV_Target { return i.shade; }
            ENDCG
        }
    }
}");
    AssetDatabase.ImportAsset(second, ImportAssetOptions.ForceSynchronousImport);
    var tileShader = AssetDatabase.LoadAssetAtPath<Shader>(second);
    if (!tileShader || ShaderUtil.ShaderHasError(tileShader)) throw new InvalidOperationException("Tile shader");
    var tileInk = new Material(tileShader) { name = "Tile Ink", enableInstancing = true };
    AssetDatabase.CreateAsset(tileInk, "Assets/TileInk.mat");
    trial.tileInk = tileInk;
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/StippleTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 640f / 480f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_STIPPLE_PLAYER" },
        options = UnityEditor.BuildOptions.StrictMode
    });
    if (result.summary.result != UnityEditor.Build.Reporting.BuildResult.Succeeded)
        throw new InvalidOperationException("Reference player failed.");
    File.WriteAllText("Builds/latest-" + client.ToLowerInvariant() + ".txt", dir);
    return new { dir, report.methods, report.packageBytes, report.accepted, report.signatureVerified,
        report.objects, report.triangles, report.textures,
        issues = report.issues.Select(i => i.code).Distinct().ToArray() };
}
finally
{
    AssetDatabase.DeleteAsset("Assets/InkStroke.mat");
    AssetDatabase.DeleteAsset("Assets/PrimitivePaint.shader");
    AssetDatabase.DeleteAsset("Assets/TileInk.mat");
    AssetDatabase.DeleteAsset("Assets/PrimitiveTile.shader");
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
