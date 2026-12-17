using UnityEngine;
using UnityEditor;
using PolySpecs.Editor;
using System;
using System.IO;
if(!Application.isBatchMode||EditorApplication.isPlaying||PlayToLens.Enabled)
    throw new InvalidOperationException("Run in an idle test project before starting a preview.");
var dir=Path.GetFullPath("Builds/Tests/live-geometry-"+Guid.NewGuid().ToString("N"));
PlayToLens.Start();
try{
    var report=PlayToLens.BuildHost(dir,true,extension:Path.GetFullPath("../Validation/Interop/LiveGeometryTrace.js"));
    if(report.Failed||!report.accepted){PlayToLens.Stop();return new{report.issues};}
    File.WriteAllText("Builds/latest-live-geometry.txt",dir);
    return new{report.accepted,report.signatureVerified,report.packageBytes,PlayToLens.Enabled,PlayToLens.WiFi};
}catch{
    PlayToLens.Stop();
    throw;
}
