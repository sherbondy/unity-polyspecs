using System;
using Unity.U2D.Physics;
using UnityEngine;
using UnityEditor;
if(!Application.isBatchMode||EditorApplication.isPlaying||
   !Application.dataPath.EndsWith("/.work/Unity67/Collider/Assets",StringComparison.Ordinal))throw new InvalidOperationException("Project");
const string path="Assets/RuntimeDrawing.asset";
var s=AssetDatabase.LoadAssetAtPath<PhysicsCoreSettings2D>(path);
if(!s){
    s=ScriptableObject.CreateInstance<PhysicsCoreSettings2D>();
    s.renderingMode=PhysicsWorld.RenderingMode.AnyPlayer;
    s.alwaysDrawWorlds=false;
    AssetDatabase.CreateAsset(s,path);
    AssetDatabase.SaveAssets();
}
return new {guid=AssetDatabase.AssetPathToGUID(path),mode=(int)s.renderingMode,always=s.alwaysDrawWorlds};
