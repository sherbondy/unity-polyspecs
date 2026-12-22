using System;
using System.Linq;
using System.IO;
using System.Collections.Generic;
using System.Reflection;
using UnityEditor;
using UnityEngine;
using PolySpecs.Editor;
using Newtonsoft.Json;

if(!Application.isBatchMode||Application.isPlaying||EditorApplication.isCompiling||EditorUtility.scriptCompilationFailed||
 !Application.dataPath.EndsWith("/.work/Unity67/Collider/Assets",StringComparison.Ordinal)||
 EditorUserBuildSettings.activeBuildTarget!=BuildTarget.StandaloneOSX)
    throw new InvalidOperationException("Use the private Collider project.");

// Compile the closed public C# bodies as one graph. This diagnostic does
// not export a Lens and must never contribute to executed-method counts.
var module=typeof(Unity.U2D.Physics.PhysicsWorld).Assembly;
var surface=module.GetExportedTypes().Where(t=>!t.ContainsGenericParameters&&!t.IsEnum&&t.Namespace=="Unity.U2D.Physics").OrderBy(t=>t.FullName).ToArray();
const BindingFlags pub=BindingFlags.Static|BindingFlags.Instance|BindingFlags.Public|BindingFlags.DeclaredOnly;
const BindingFlags inside=BindingFlags.Instance|BindingFlags.NonPublic;
var ignored=new Dictionary<string,int>();
var roots=new List<MethodBase>();
void Skip(string name){ignored.TryGetValue(name,out int n);ignored[name]=n+1;}
foreach(var type in surface)
foreach(var m in type.GetMethods(pub).Cast<MethodBase>().Concat(type.GetConstructors(pub))){
    if(m.ContainsGenericParameters){Skip("open");continue;}
    if(m.GetCustomAttribute<ObsoleteAttribute>()?.IsError==true){Skip("obsolete");continue;}
    if(m.IsAbstract||m.GetMethodBody()==null){Skip("noIL");continue;}
    roots.Add(m);
}
var r=new PolySpecs.Editor.BuildReport();
var ct=typeof(PolySpecs.Editor.BuildReport).Assembly.GetType("PolySpecs.Editor.ScriptCompiler",true);
var c=Activator.CreateInstance(ct,inside,null,new object[]{r,null},null);
var id=ct.GetMethod("Id",inside,null,new[]{typeof(MethodBase)},null);
// Use the same transform observer as the end-to-end player trial.
// An interface with no implementation is invalid in the closed graph.
var listener=typeof(CoreTrial).GetMethod(nameof(CoreTrial.OnTransformChanged));
ct.GetMethod("RegisterCallback",inside).Invoke(c,new object[]{listener});
foreach(var m in roots)id.Invoke(c,new object[]{m});
var code=(string)ct.GetMethod("Compile",inside).Invoke(c,new object[]{null});
var path=Path.GetFullPath("Builds/Surface-"+Guid.NewGuid().ToString("N")+".json");
var failures=r.issues.Where(x=>x.severity=="error").GroupBy(x=>x.path+" "+x.message).Select(g=>g.Key).ToArray();
File.WriteAllText(path,JsonConvert.SerializeObject(new {roots=roots.Select(m=>m.DeclaringType.FullName+"."+m.ToString()),ignored,failures,r.managedMethods,r.apiReferences}));
return new{path,types=surface.Length,count=roots.Count,ignored,r.methods,code.Length,errors=failures.Length,first=failures.Take(4).ToArray()};
