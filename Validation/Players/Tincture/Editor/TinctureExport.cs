using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    !Application.dataPath.EndsWith("/.work/Unity67/Tincture/Assets", StringComparison.Ordinal) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Tincture project.");
var lastPath = last.path;
const string source = "Assets/TinctureClient.unity";
const string client="Tincture";
var dir = Path.GetFullPath("Builds/" + client + "-" + Guid.NewGuid().ToString("N"));
if (Directory.Exists(dir) || File.Exists(source)) throw new InvalidOperationException("Expected unused paths.");
Directory.CreateDirectory(dir);
bool saved = false;
string temporary=null;
try
{
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    new GameObject("Main Camera"){tag="MainCamera"}.AddComponent<Camera>();
    var folder=AssetDatabase.CreateFolder("Assets","TinctureAssets-" + Guid.NewGuid().ToString("N"));
    temporary=AssetDatabase.GUIDToAssetPath(folder);
    if (string.IsNullOrEmpty(temporary))throw new InvalidOperationException("Cannot create test folder.");
    Material Make(string sourcePath, string name)
    {
        var shader=AssetDatabase.LoadAssetAtPath<Shader>("Assets/Graph/Materials/"+sourcePath+".shader");
        if (!shader||ShaderUtil.ShaderHasError(shader))throw new InvalidOperationException("Shader import failed: "+sourcePath);
        var m=new Material(shader){name=name};
        AssetDatabase.CreateAsset(m,temporary+"/"+name+".mat");
        return m;
    }
    var paint=Make("Shaders/LiquidDrop","Drop");
    var flow=Make("CustomRenderTexture/CauldronFlowMap","Current");
    paint.SetFloat("_Dv",.4f);
    paint.SetFloat("_Feed",.05f);
    paint.SetFloat("_Add",.05f);
    paint.SetVector("_Position",new Vector4(.5f,.5f,0,0));
    flow.SetFloat("_FlowmapStrength",.125f);
    // Add an independent pass-state comparison after the unchanged sample.
    // Bracketed values exercise updates to the same material between calls.
    var gradePath=temporary+"/Tint.shader";
    File.WriteAllText(gradePath,@"Shader ""PolySpecs/Test Tint""
{
    Properties {
        _ReadFactor (""Source factor"", Float) = 5
        _KeepFactor (""Destination factor"", Float) = 10
        _Operation (""Equation"", Float) = 0
        _Channels (""Write channels"", Float) = 15
    }
    SubShader {
        Cull Off ZWrite Off ZTest Always
        Blend One One
        CGINCLUDE
        #include ""UnityCustomRenderTexture.cginc""
        float4 tint(v2f_customrendertexture input):SV_Target
        {
            float2 blend=input.globalTexcoord.xy;
            return float4(blend,0.25,0.5);
        }
        ENDCG
        Pass {
            ColorMask RB
            CGPROGRAM
            #pragma vertex CustomRenderTextureVertexShader
            #pragma fragment tint
            ENDCG
        }
        Pass {
            Blend SrcAlpha OneMinusSrcAlpha, One Zero
            BlendOp Add, Sub
            CGPROGRAM
            #pragma vertex CustomRenderTextureVertexShader
            #pragma fragment tint
            ENDCG
        }
        Pass {
            Blend [_ReadFactor] [_KeepFactor]
            BlendOp [_Operation]
            ColorMask [_Channels]
            CGPROGRAM
            #pragma vertex CustomRenderTextureVertexShader
            #pragma fragment tint
            ENDCG
        }
        Pass {
            Blend Off
            ColorMask 0
            CGPROGRAM
            #pragma vertex CustomRenderTextureVertexShader
            #pragma fragment tint
            ENDCG
        }
    }
}");
    AssetDatabase.ImportAsset(gradePath,ImportAssetOptions.ForceSynchronousImport);
    var grading=AssetDatabase.LoadAssetAtPath<Shader>(gradePath);
    if(!grading||ShaderUtil.ShaderHasError(grading))throw new InvalidOperationException("Tint pass compilation failed.");
    var grade=new Material(grading){name="Comparison"};
    AssetDatabase.CreateAsset(grade,temporary+"/Comparison.mat");
    var target=new CustomRenderTexture(17,17,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear){
        name="Pigment", doubleBuffered=true,updateMode=CustomRenderTextureUpdateMode.OnDemand,
        initializationMode=CustomRenderTextureUpdateMode.OnDemand,initializationColor=Color.clear,
        material=paint,filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp,shaderPass=0,
        useMipMap=false,autoGenerateMips=false
    };
    AssetDatabase.CreateAsset(target,temporary+"/Pigment.renderTexture");
    var actor=new GameObject("Drop");
    actor.SetActive(false);
    var pulse=actor.AddComponent<RDSystem.LiquidDropUpdater>();
    var so=new SerializedObject(pulse);
    so.FindProperty("_texture").objectReferenceValue=target;
    so.ApplyModifiedPropertiesWithoutUndo();
    pulse.simulationDuration=.1f;
    pulse.hitPosition=new Vector2(.5f,.5f);
    pulse.hitColor=Color.green;
    actor.SetActive(true);
    var probe=new GameObject("Client").AddComponent<TinctureTrial>();
    probe.pulse=pulse;
    probe.surface=target;
    probe.flow=flow;
    probe.grade=grade;
    EditorUtility.SetDirty(paint);
    EditorUtility.SetDirty(flow);
    AssetDatabase.SaveAssets();
    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/TinctureTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 4f / 3f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_TINCTURE_PLAYER" },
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
    if (string.IsNullOrEmpty(lastPath)) EditorSceneManager.NewScene(NewSceneSetup.EmptyScene);
    else EditorSceneManager.OpenScene(lastPath);
    if (!string.IsNullOrEmpty(temporary)&&!AssetDatabase.DeleteAsset(temporary))throw new InvalidOperationException("Cannot remove test folder.");
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
