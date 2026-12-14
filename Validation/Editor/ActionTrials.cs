using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Samples.ProjectWideActions;
using UnityEngine.InputSystem.Samples.RebindUI;
using UnityEngine.SceneManagement;
using UnityEngine.Tilemaps;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using PolySpecs;
using PolySpecs.Editor;
using PolySpecs.Lab;
using Object=UnityEngine.Object;

var prev=SceneManager.GetActiveScene();
if(Path.GetFileName(Path.GetDirectoryName(Application.dataPath))!="SampleLab"||
    Application.isPlaying||prev.isDirty||string.IsNullOrEmpty(prev.path))
    throw new InvalidOperationException("Use a clean saved scene in the private SampleLab project.");
var asset=InputSystem.actions;
if(!asset||asset.actionMaps.Count!=2||asset.FindActionMap("Player",true).actions.Count!=9)
    throw new InvalidOperationException("Use Unity's default Project-Wide Actions with the Player and UI maps.");
var jump=asset.FindAction("Player/Jump",true);
if(jump.bindings[0].path!="<Keyboard>/space")throw new InvalidOperationException("Check Jump binding zero.");
var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
SceneManager.SetActiveScene(scene);
var tag=Guid.NewGuid().ToString("N");
var output=Path.GetFullPath("Builds/ActionTrial-"+tag);
var track="Assets/ActionLab/Direction-"+tag+".controller";
var temp=new List<Object>();
try{
    var eye=new GameObject("Eye").AddComponent<Camera>();
    eye.tag="MainCamera";eye.transform.position=Vector3.back*3;
    eye.orthographic=true;eye.orthographicSize=1.15f;
    var screen=eye.gameObject.AddComponent<PolyScreen>();
    screen.aspectRatio=1.6f;screen.pointerOnly=false;
    GameObject Marker(string name,float x,float y,Color tint){
        var go=GameObject.CreatePrimitive(PrimitiveType.Cube);
        Object.DestroyImmediate(go.GetComponent<BoxCollider>());
        go.name=name;go.transform.position=new Vector3(x,y,0);
        go.transform.localScale=Vector3.one*.155f;
        var material=new Material(Shader.Find("Universal Render Pipeline/Unlit"));
        material.color=tint;go.GetComponent<Renderer>().sharedMaterial=material;
        temp.Add(material);return go;
    }
    var controller=new GameObject("Controls").AddComponent<ProjectWideActionsExample>();
    controller.cube=Marker("Cube",-.7f,.47f,new Color(.16f,1,.74f));
    var brick=Marker("Slider",-.3f,.05f,new Color(1,.74f,.15f));
    brick.transform.localScale=new Vector3(.44f,.08f,.1f);
    brick.AddComponent<Rigidbody2D>().gravityScale=0;
    brick.AddComponent<Brick>().moveSpeed=1.2f;
    var avatar=new GameObject("Walker");
    avatar.transform.position=new Vector3(.72f,.39f);
    var body=avatar.AddComponent<Rigidbody2D>();body.gravityScale=0;
    var model=Marker("Compass",.72f,.39f,new Color(.38f,.66f,1));
    model.transform.SetParent(avatar.transform,true);
    var graph=AnimatorController.CreateAnimatorControllerAtPath(track);
    var machine=graph.layers[0].stateMachine;
    int i=0;
    foreach(string name in IsometricCharacterRenderer.staticDirections.Concat(IsometricCharacterRenderer.runDirections)){
        var clip=new AnimationClip{name=name};
        var s=(i<8?.09f:.15f)+(i%8)*.012f;
        AnimationUtility.SetEditorCurve(clip,EditorCurveBinding.FloatCurve("",typeof(Transform),"m_LocalScale.x"),AnimationCurve.Constant(0,1,s));
        AssetDatabase.AddObjectToAsset(clip,graph);
        machine.AddState(name).motion=clip;i++;
    }
    var animator=model.AddComponent<Animator>();
    animator.runtimeAnimatorController=graph;animator.cullingMode=AnimatorCullingMode.AlwaysAnimate;
    model.AddComponent<IsometricCharacterRenderer>();
    avatar.AddComponent<IsometricPlayerMovementController>();

    var grid=new GameObject("Grid").AddComponent<Grid>();
    grid.cellSize=new Vector3(.18f,.18f,0);grid.transform.position=new Vector3(-.63f,-.48f);
    Tilemap Map(string name){
        var layer=new GameObject(name,typeof(Tilemap),typeof(TilemapRenderer));
        layer.transform.SetParent(grid.transform,false);
        return layer.GetComponent<Tilemap>();
    }
    var map=Map("Palette");
    var swap=map.gameObject.AddComponent<TilePaletteSwap>();
    var shades=new[]{new Color(.36f,.53f,.95f),new Color(.1f,1f,.74f),new Color(1f,.51f,.29f)};
    for(int index=0;index<shades.Length;index++){
        var palette=Map("Palette "+index);
        var texture=new Texture2D(16,16,TextureFormat.RGBA32,false){filterMode=FilterMode.Point};
        temp.Add(texture);
        for(int y=0;y<16;y++)for(int x=0;x<16;x++){
            float dist=(new Vector2(x-7.5f,y-7.5f)).magnitude;
            texture.SetPixel(x,y,dist<6.75f?shades[index]:Color.clear);
        }
        texture.Apply();
        var sprite=Sprite.Create(texture,new Rect(0,0,16,16),Vector2.one*.5f,90,0,SpriteMeshType.FullRect);
        var tile=ScriptableObject.CreateInstance<Tile>();
        tile.name="Swatch "+index;tile.sprite=sprite;tile.flags=TileFlags.None;tile.colliderType=Tile.ColliderType.None;
        temp.Add(sprite);temp.Add(tile);
        palette.SetTile(Vector3Int.zero,tile);
        palette.CompressBounds();palette.GetComponent<TilemapRenderer>().enabled=false;
        swap.m_TilePalettes.Add(palette.gameObject);
        if(index==0)for(int k=0;k<7;k++)map.SetTile(new Vector3Int(k,0,0),tile);
    }
    map.CompressBounds();
    var root=new GameObject("Hint",typeof(RectTransform),typeof(Canvas));
    var canvas=root.GetComponent<Canvas>();canvas.renderMode=RenderMode.WorldSpace;
    canvas.worldCamera=eye;root.transform.localScale=Vector3.one*.003f;
    var frame=root.GetComponent<RectTransform>();frame.sizeDelta=new Vector2(510,92);frame.position=new Vector3(0,-.7f,0);
    Text Label(string name,int x){
        var t=new GameObject(name,typeof(RectTransform),typeof(CanvasRenderer),typeof(Text)).GetComponent<Text>();
        t.font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");t.fontSize=36;t.alignment=TextAnchor.MiddleCenter;
        t.horizontalOverflow=HorizontalWrapMode.Overflow;t.verticalOverflow=VerticalWrapMode.Overflow;
        t.rectTransform.SetParent(root.transform,false);t.rectTransform.sizeDelta=new Vector2(200,72);
        t.rectTransform.anchoredPosition=new Vector2(x,0);
        t.raycastTarget=false;return t;
    }
    var reference=InputActionReference.Create(jump);temp.Add(reference);
    var rebind=root.AddComponent<RebindActionUI>();
    rebind.actionReference=reference;rebind.bindingId=jump.bindings[0].id.ToString();
    rebind.actionLabel=Label("Action",-96);
    rebind.bindingText=Label("Binding",96);rebind.bindingText.color=new Color(1,.85f,.31f);
    var probe=new GameObject("Probe").AddComponent<ActionDriver>();
    probe.widget=rebind;probe.original=reference;probe.label=rebind.bindingText;
    var options=new PolySpecs.Editor.BuildOptions{packageId="dev.polyspecs.lab.actions",includeAudio=false,
        extension=Path.GetFullPath("Inputs/RebindTrace.js")};
    var r=LensBuild.Build(output,options);
    if(!r.accepted||!r.signatureVerified)return new{r.Failed,issues=r.issues.Take(14)};
    File.WriteAllText("Builds/latest-actions.txt",output);
    return new{dir=output,r.methods,r.packageBytes,r.issues};
}finally{
    SceneManager.SetActiveScene(prev);EditorSceneManager.CloseScene(scene,true);
    foreach(var item in temp)if(item)Object.DestroyImmediate(item);
    if(AssetDatabase.LoadAssetAtPath<AnimatorController>(track))AssetDatabase.DeleteAsset(track);
}
