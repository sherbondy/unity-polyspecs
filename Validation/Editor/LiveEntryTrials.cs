using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEditor;
using PolySpecs.Editor;
using System;
using System.IO;
if(!Application.isBatchMode||EditorApplication.isPlayingOrWillChangePlaymode||PlayToLens.Enabled||
   SceneManager.sceneCount!=1||SceneManager.GetActiveScene().isDirty)
    throw new InvalidOperationException("Use a clean batch project with no active relay");
var dir=Path.GetFullPath("Builds/LiveEntry-"+Guid.NewGuid().ToString("N"));
try{
    PlayToLens.TextInput=true;
    PlayToLens.Start();
    if(PlayToLens.WiFi||PlayToLens.Endpoint!="ws://127.0.0.1:7568")throw new InvalidOperationException("Loopback only");
    var report=PlayToLens.BuildHost(dir,true);
    if(report.Failed||!report.accepted||!report.signatureVerified){
        PlayToLens.RotateKeys();
        return new{report.issues};
    }
    File.WriteAllText("Builds/latest-liveentry.txt",dir);
    return new{dir,report.accepted,report.signatureVerified,report.packageBytes,PlayToLens.Enabled,
        PlayToLens.TextInput,PlayToLens.WiFi,unity=Application.unityVersion};
}catch{
    PlayToLens.RotateKeys();
    throw;
}
