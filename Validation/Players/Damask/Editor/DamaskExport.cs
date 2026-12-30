using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.UIElements;
using UnityEngine.SceneManagement;

var last = SceneManager.GetActiveScene();
if (!Application.isBatchMode || Application.isPlaying || EditorApplication.isCompiling || EditorUtility.scriptCompilationFailed ||
    (!Application.dataPath.EndsWith("/.work/Unity67/Damask/Assets", StringComparison.Ordinal) &&
     !Application.dataPath.EndsWith("/.work/Unity67/PanelTrials/Assets", StringComparison.Ordinal)) ||
    last.isDirty || SceneManager.sceneCount != 1 || EditorUserBuildSettings.activeBuildTarget != BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean, private Damask project.");
var lastPath = last.path;
const string source = "Assets/DamaskClient.unity";
const string client="Damask";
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
    var trial = new GameObject("Client").AddComponent<DamaskTrial>();
    const string program = "Assets/DamaskProgram.shader";
    const string materialPath = "Assets/DamaskBrush.mat";
    var shaderText = @"Shader ""Tests/Damask""
{
    Properties
    {
        _MainTex(""Source"",2D)=""white"" {}
        _Weight(""Amount"",Float)=0.5
        _Paint(""Ink"",Color)=(1,1,1,1)
    }
    SubShader
    {
        Cull Off ZTest Always ZWrite Off Blend One Zero
        Pass
        {
            CGPROGRAM
            #pragma vertex Coverage
            #pragma fragment Ink
            #pragma multi_compile _ _UIE_OUTPUT_LINEAR
            #include ""UnityCG.cginc""
            #include ""UnityUIEFilter.cginc""
            struct UV { float4 vertex : SV_POSITION; float2 st : TEXCOORD0; nointerpolation uint region : TEXCOORD1; };
            sampler2D _MainTex;
            float4 _MainTex_TexelSize;
            float _Weight;
            float4 _Paint;
            UV Coverage(FilterVertexInput q)
            {
                UV v;
                v.vertex=UnityObjectToClipPos(q.vertex);
                v.st=q.uv;
                v.region=GetFilterRectIndex(q);
                return v;
            }
            float4 Ink(UV i) : SV_Target
            {
                float2 st=UIEClampToFilterSource(i.st,_MainTex_TexelSize);
                float4 source=tex2D(_MainTex,st);
                float3 painted=source.brg*_Paint.rgb;
                return float4(lerp(source.rgb,painted,saturate(_Weight)),source.a);
            }
            ENDCG
        }
        Pass
        {
            CGPROGRAM
            #pragma vertex Coverage
            #pragma fragment Ink
            #pragma multi_compile _ _UIE_OUTPUT_LINEAR
            #include ""UnityCG.cginc""
            #include ""UnityUIEFilter.cginc""
            struct UV { float4 vertex : SV_POSITION; float2 st : TEXCOORD0; nointerpolation uint region : TEXCOORD1; };
            sampler2D _MainTex;
            float4 _MainTex_TexelSize;
            float _Weight;
            float4 _Paint;
            UV Coverage(FilterVertexInput q)
            {
                UV v;
                v.vertex=UnityObjectToClipPos(q.vertex);
                v.st=q.uv;
                v.region=GetFilterRectIndex(q);
                return v;
            }
            float4 Ink(UV i) : SV_Target
            {
                float2 st=UIEClampToFilterSource(i.st,_MainTex_TexelSize);
                float4 source=tex2D(_MainTex,st);
                float4 box=GetFilterUVRect(i.region);
                float2 p=(i.st-box.xy)/box.zw;
                float3 painted=source.gbr*lerp(_Paint.rgb,float3(1.0,1.0,1.0),step(0.5,p.x));
                return float4(lerp(source.rgb,painted,saturate(_Weight)),source.a);
            }
            ENDCG
        }
    }
}";
    if(!File.Exists(program))
    {
        File.WriteAllText(program, shaderText);
        AssetDatabase.ImportAsset(program,ImportAssetOptions.ForceSynchronousImport);
    }
    else if(File.ReadAllText(program)!=shaderText) throw new InvalidOperationException("Program path in use");
    var shader = AssetDatabase.LoadAssetAtPath<Shader>(program);
    if (!shader || ShaderUtil.ShaderHasError(shader)) throw new InvalidOperationException("Compile the filter shader");
    var brush = AssetDatabase.LoadAssetAtPath<Material>(materialPath);
    if (!brush)
    {
        if (File.Exists(materialPath)) throw new InvalidOperationException("Material path in use");
        brush = new Material(shader);
        brush.SetFloat("_Weight",.5f);
        brush.SetColor("_Paint",new Color(1f,.5f,.25f,1f));
        AssetDatabase.CreateAsset(brush,materialPath);
    }
    for(int sets=0;sets<3;sets++)
    {
        var file = sets==0 ? "Assets/DamaskFirst.asset" : sets==1 ? "Assets/DamaskBoth.asset" : "Assets/DamaskOrdered.asset";
        var definition = AssetDatabase.LoadAssetAtPath<FilterFunctionDefinition>(file);
        if (!definition)
        {
            if (File.Exists(file)) throw new InvalidOperationException("Definition path in use");
            definition=ScriptableObject.CreateInstance<FilterFunctionDefinition>();
            definition.filterName=sets==0?"one-layer":sets==1?"two-layers":"ordered";
            definition.parameters=new []{
                new FilterParameterDeclaration{name="dye",interpolationDefaultValue=new FilterParameter(Color.white)},
                new FilterParameterDeclaration{name="amount",interpolationDefaultValue=new FilterParameter(0f)}
            };
            var entries = new PostProcessingPass[sets==1?2:1];
            entries[0]=new PostProcessingPass{
                material=brush,passIndex=0,parameterBindings=new[]{
                    new ParameterBinding{name="_Weight",index=1},new ParameterBinding{name="_Paint",index=0}
                }
            };
            if(sets==1) entries[1]=new PostProcessingPass{
                material=brush,passIndex=1,parameterBindings=Array.Empty<ParameterBinding>()
            };
            if(sets==2) entries[0].parameterBindings=new[]{
                new ParameterBinding{name="_Paint",index=0},new ParameterBinding{name="_Weight",index=1}
            };
            definition.passes=entries;
            AssetDatabase.CreateAsset(definition,file);
            AssetDatabase.SaveAssets();
        }
        if(sets==0) trial.first=definition;
        else if(sets==1) trial.second=definition;
        else trial.ordered=definition;
    }
    const string panelAsset = "Assets/DamaskPanel.asset";
    var panel = AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.PanelSettings>(panelAsset);
    if (!panel)
    {
        if (File.Exists(panelAsset)) throw new InvalidOperationException("Panel name in use");
        panel = ScriptableObject.CreateInstance<UnityEngine.UIElements.PanelSettings>();
        panel.scaleMode = UnityEngine.UIElements.PanelScaleMode.ConstantPixelSize;
        panel.scale = 1f;
        panel.clearColor = true;
        panel.colorClearValue = Color.clear;
        var surface = new RenderTexture(128, 80, 24, RenderTextureFormat.ARGB32);
        AssetDatabase.CreateAsset(surface,"Assets/DamaskSheet.renderTexture");
        panel.targetTexture = surface;
        AssetDatabase.CreateAsset(panel, panelAsset);
        AssetDatabase.SaveAssets();
    }
    trial.board = new GameObject("Panel").AddComponent<UnityEngine.UIElements.UIDocument>();
    trial.board.panelSettings = panel;
    trial.surface = panel.targetTexture;

    saved = EditorSceneManager.SaveScene(scene, source);
    if (!saved) throw new InvalidOperationException("Cannot save client.");
    var report = PolySpecs.Editor.LensBuild.Build(dir, new PolySpecs.Editor.BuildOptions {
        mode = PolySpecs.Editor.BuildMode.Standalone, packageId = "dev.polyspecs.tests." + client.ToLowerInvariant(),
        extension = Path.GetFullPath("Inputs/DamaskTrace.js"), apiUsageFrame = -1,
        gameView = true, displayAspect = 800f / 600f
    });
    if (!report.accepted || !report.signatureVerified)
        return new { dir, report.Failed, first = report.issues.Where(i => i.severity == "error").Take(5).ToArray() };
    var result = BuildPipeline.BuildPlayer(new BuildPlayerOptions {
        scenes = new[] { source }, locationPathName = dir + "/" + client + ".app", target = BuildTarget.StandaloneOSX,
        extraScriptingDefines = new[] { "POLYSPECS_DAMASK_PLAYER" },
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
    if (saved && !AssetDatabase.DeleteAsset(source)) throw new InvalidOperationException("Could not remove the temporary scene.");
}
