using System;
using System.IO;
using System.Linq;
using System.Reflection;
using Newtonsoft.Json;
using Unity.Collections;
using Unity.Mathematics;
using UnityEngine;
using UnityEngine.SceneManagement;
using PolySpecs.Lab;
using Courtyard.VFX;

if(!Application.isPlaying||SceneManager.GetActiveScene().path!=File.ReadAllText("Builds/latest-path-scene.txt"))
    throw new InvalidOperationException("Capture only the generated playback scene.");
var record=UnityEngine.Object.FindFirstObjectByType<PathRecording>();
if(!record||record.positions.Count<128)return new{ready=false,frames=record?record.positions.Count:0};
var controller=record.subject.controller;
var data=(NativeArray<float4>)typeof(VfxFollowPath).GetField("m_FollowerPaths",BindingFlags.NonPublic|BindingFlags.Instance).GetValue(controller);
if(!data.IsCreated||data.Length!=256)throw new InvalidDataException("Expected one complete 256-entry path.");
var path=data.ToArray().Select(q=>new[]{q.x,q.y,q.z,q.w}).ToArray();
var positions=record.positions.Select(p=>new[]{p.x,p.y,p.z}).ToArray();
if(record.elapsed.Last()<2||Vector3.Distance(record.positions.Last(),new Vector3(.57f,0,0))>.0001f)
    throw new InvalidDataException("The reference did not reach the destination.");
if(record.motes.Count!=384)throw new InvalidDataException("Missing particle samples.");
var json=JsonConvert.SerializeObject(new{path,positions,steps=record.steps,elapsed=record.elapsed,motes=record.motes});
File.WriteAllText("Builds/path-reference.json",json);
return new{ready=true,rows=path.Length,steps=record.steps.Take(5).ToArray(),start=positions.First(),end=positions.Last()};
