using Unity.Localization;
using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine.SceneManagement;
using UnityEditor.Build.Reporting;

var previous=SceneManager.GetActiveScene();
if(!Application.isBatchMode||Application.isPlaying||previous.isDirty||SceneManager.sceneCount!=1||
    !Application.dataPath.EndsWith("/.work/Unity67/Accessors/Assets",StringComparison.Ordinal)||
    EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use a clean private test project.");
var path=previous.path;
const string source="Assets/AccessorCases/AccessorClient.unity";
string dir=Path.GetFullPath("Builds/AccessorCase-"+Guid.NewGuid().ToString("N"));
if(File.Exists(source)||Directory.Exists(dir))throw new InvalidOperationException("Use an empty folder.");
const string ui="Assets/AccessorCases/TestPanel.asset";
if(File.Exists(ui))throw new InvalidOperationException("Use an empty panel path.");
bool panel=false;
bool created=false;
const string configKey="com.unity.localization.runtime.settings";
if(EditorBuildSettings.TryGetConfigObject<LocalizationSettings>(configKey,out var oldSettings))
    throw new Exception("Expected empty test configuration.");
string languageFolder="Assets/AccessorCases/Strings"+Guid.NewGuid().ToString("N");
bool registered=false;
const string logicalGuid="af0034000800112233445566778899aa";
try{
    if(!AssetDatabase.IsValidFolder(languageFolder)){
        AssetDatabase.CreateFolder("Assets/AccessorCases",Path.GetFileName(languageFolder));
    }else throw new InvalidOperationException();
    var config=ScriptableObject.CreateInstance<LocalizationSettings>();
    config.StartupSelectors.Clear();
    var english=new Locale("en","English");
    config.AddLocale(english);config.AddLocale(new Locale("fr","French"){FallbackCode="en"});
    config.AddLocale(new Locale("ja","Japanese"){FallbackCode="fr"});
    config.ProjectLocale=english;
    var provider=new Unity.Localization.Providers.ReferencedAssetProvider();
    config.Database.AssetProvider.AddProvider(provider);
    config.SelectedProvider=provider;
    if(config.SelectedProvider!=provider)throw new Exception("Provider not installed.");
    using(var serialized=new SerializedObject(config)){
        serialized.FindProperty("m_PreferredLoading").intValue=1;
        serialized.FindProperty("m_DeferInitialization").boolValue=true;
        serialized.ApplyModifiedPropertiesWithoutUndo();
    }
    var shared=ScriptableObject.CreateInstance<SharedTableData>();
    shared.TableCollectionName="Workshop";
    if(!UnityEngine.GUID.TryParse(logicalGuid,out var uid))throw new Exception("Expected valid GUID.");
    typeof(SharedTableData).GetField("m_TableCollectionNameGuid",System.Reflection.BindingFlags.Instance|
        System.Reflection.BindingFlags.NonPublic).SetValue(shared,uid);
    const long baseId=896277910590963712L;
    shared.AddKey("header",baseId);
    shared.AddKey("adjacent",baseId+1);
    shared.AddKey("count",baseId+2);
    shared.AddKey("missing",baseId+3);
    shared.AddKey("item",baseId+4);
    shared.AddKey("inventory",baseId+5);
    AssetDatabase.CreateAsset(shared,languageFolder+"/Shared.asset");
    foreach(var code in new[]{"en","fr","ja"}){
        var tab=ScriptableObject.CreateInstance<ResourceTable>();
        tab.SharedData=shared;tab.LocaleIdentifier=code;
        tab.AddStringEntry("header",code=="en"?"Workshop":code=="fr"?"Atelier":"工房",false);
        tab.AddStringEntry("adjacent",code=="en"?"Maps":code=="fr"?"Cartes":"地図",false);
        tab.AddStringEntry("count",code=="en"?"{0:plural(en):{} coin|{} coins}":code=="fr"?"{0:plural(fr):{} pièce|{} pièces}":"{0}枚",true);
        tab.AddStringEntry("inventory",code=="en"?"{amount:plural(en):{} key|{} keys}":"{amount:plural(fr):{} clé|{} clés}",true);
        if(code=="en")tab.AddStringEntry("missing","Only English",false);
        if(code!="ja")tab.AddStringEntry("item",code=="en"?"Bag":"Sac",false);
        AssetDatabase.CreateAsset(tab,languageFolder+"/"+code+".asset");
        provider.Add("Workshop_"+code,tab);
        provider.Add(logicalGuid+"_"+code,tab);
    }
    EditorUtility.SetDirty(shared);
    AssetDatabase.CreateAsset(config,languageFolder+"/Settings.asset");
    EditorUtility.SetDirty(config);
    AssetDatabase.SaveAssets();
    EditorBuildSettings.AddConfigObject(configKey,config,false);registered=true;
    var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    var camera=new GameObject("Camera").AddComponent<Camera>();
    camera.tag="MainCamera";
    var client=new GameObject("Client").AddComponent<AccessorTrial>();
    client.inventory=new LocalizedString();
    client.inventory.SetReference("Workshop","inventory");
    client.inventory.LocalVariables.Add(new Unity.SmartStrings.PersistentVariables.IntVariable{Value=7},"amount");
    client.heading=new LocalizedString();
    client.heading.SetReference(TableReference.FromGuid(logicalGuid),baseId+1);
    client.palette=AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.StyleSheet>("Assets/AccessorCases/Gallery.uss");
    if(!client.palette)throw new InvalidOperationException("Missing test styles.");
    client.card=AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.VisualTreeAsset>("Assets/AccessorCases/Card.uxml");
    client.asset=AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.VisualTreeAsset>("Assets/AccessorCases/Control.uxml");
    var ps=ScriptableObject.CreateInstance<UnityEngine.UIElements.PanelSettings>();
    ps.themeStyleSheet=AssetDatabase.LoadAssetAtPath<UnityEngine.UIElements.ThemeStyleSheet>("Assets/UI Toolkit/UnityThemes/UnityDefaultRuntimeTheme.tss");
    if(!ps.themeStyleSheet)throw new Exception("Expected the Unity runtime panel theme.");
    ps.referenceResolution=new Vector2Int(800,640);
    // This comparison expects a one-pixel grid. Keep physical scaling on.
    // When the display supplies no DPI, use the authored reference density.
    ps.scaleMode=UnityEngine.UIElements.PanelScaleMode.ConstantPhysicalSize;
    ps.fallbackDpi=ps.referenceDpi;
    AssetDatabase.CreateAsset(ps,ui);panel=true;
    var screen=new GameObject("Screen");screen.SetActive(false);
    client.doc=screen.AddComponent<UnityEngine.UIElements.UIDocument>();
    client.doc.panelSettings=ps;client.doc.visualTreeAsset=client.asset;
    screen.SetActive(true);
    if(!EditorSceneManager.SaveScene(scene,source))throw new InvalidOperationException("Cannot save client");
    created=true;
    var report=PolySpecs.Editor.LensBuild.Build(dir,new PolySpecs.Editor.BuildOptions{
        mode=PolySpecs.Editor.BuildMode.Standalone,gameView=true,packageId="dev.polyspecs.tests.accessor",
        extension=Path.GetFullPath("Inputs/AccessorTrace.js"),apiUsageFrame=-1
    });
    int player=-1;
    {
        var result=BuildPipeline.BuildPlayer(new BuildPlayerOptions{
            scenes=new[]{source},locationPathName=dir+"/Accessor.app",target=BuildTarget.StandaloneOSX,
            extraScriptingDefines=new[]{"POLYSPECS_TEST_PLAYER"},options=BuildOptions.StrictMode
        });
        player=(int)result.summary.totalErrors;
        if(result.summary.result!=BuildResult.Succeeded||player!=0)
            throw new InvalidOperationException("Unity player failed "+result.summary.result);
        File.WriteAllText("Builds/latest-accessor.txt",dir);
    }
    return new{dir,player,report.accepted,report.signatureVerified,report.packageBytes,
        issues=report.issues.Where(i=>i.severity=="error").GroupBy(v=>v.code).Select(g=>new{g.Key,n=g.Count(),first=g.First()}).Take(9)};
}finally{
    if(string.IsNullOrEmpty(path))EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
    else EditorSceneManager.OpenScene(path,OpenSceneMode.Single);
    if(registered)EditorBuildSettings.RemoveConfigObject(configKey);
    if(AssetDatabase.IsValidFolder(languageFolder)&&!AssetDatabase.DeleteAsset(languageFolder))throw new InvalidOperationException("Table cleanup failed");
    if(panel&&!AssetDatabase.DeleteAsset(ui))throw new InvalidOperationException("Panel cleanup failed");
    if(created&&!AssetDatabase.DeleteAsset(source))throw new InvalidOperationException("Could not remove the temporary scene.");
}
