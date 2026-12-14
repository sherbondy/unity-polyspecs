using System;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using Newtonsoft.Json;
using PolySpecs.Lab;

if(!Application.isPlaying||SceneManager.GetActiveScene().path!=File.ReadAllText("Builds/latest-motion-scene.txt"))
    throw new InvalidOperationException("Only capture our generated scene.");
var recorder=UnityEngine.Object.FindFirstObjectByType<MotionRecording>();
if(!recorder||recorder.frames.Count<240||recorder.physics.Count<181)
    return new{ready=false,frames=recorder?recorder.frames.Count:0};
var frames=recorder.frames;
var physics=recorder.physics;
var actor=recorder.input;
var builder=actor.pathObject.GetComponent<PathCreation.Examples.PathFollower>().pathCreator;
var path=builder.path;
object[] V(Vector3[] vs)=>vs.Select(v=>(object)new[]{v.x,v.y,v.z}).ToArray();
var controls=Enumerable.Range(0,builder.bezierPath.NumPoints).Select(i=>builder.bezierPath[i]).ToArray();
var vertices=new{points=V(path.localPoints),normals=V(path.localNormals),tangents=V(path.localTangents),
    controls=V(controls),path.length,path.times,path.cumulativeLengthAtEachVertex};
var output=new{frames,physics,fixedStep=Time.fixedDeltaTime,vertices};
File.WriteAllText("Builds/motion-reference.json",JsonConvert.SerializeObject(output));
return new{ready=true,path.NumPoints,path.length,counts=new[]{frames.Count,physics.Count},start=frames.First(),mid=frames[120],end=frames.Last(),
    first=physics.First(),last=physics.Last(),actor.landings,actor.crouches,actor.releases,peak=physics.Max(p=>p[2])};
