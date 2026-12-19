using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using UnityEngine;

// Run in a clean batch project with the target Editor. No packages, scenes,
// or authored transforms participate in these reference calls.
if (!Application.isBatchMode || Application.isPlaying || !Application.unityVersion.StartsWith("6000.7."))
    throw new InvalidOperationException("Use a Unity 6.7 batch Editor.");
var random = new System.Random(71049);
float Signed() => (float)(2.0 * random.NextDouble() - 1.0);
Vector3 Unit() => new Vector3(Signed(), Signed(), Signed()).normalized;
float[] V(Vector3 a) => new[]{a.x,a.y,a.z};
float[] Q(Quaternion q) => new[]{q.x,q.y,q.z,q.w};
var rows = new List<object>();
void Record(Vector3 a, Vector3 b)
{
    Quaternion q = Quaternion.Euler(43,32,-1);
    q.SetFromToRotation(a,b);
    var expected = Quaternion.FromToRotation(a,b);
    if (!q.Equals(expected)) throw new InvalidOperationException("Quaternion methods disagree");
    rows.Add(new {a=V(a), b=V(b), rotation=Q(q)});
}
var axes = new[]{Vector3.right,Vector3.left,Vector3.up,Vector3.down,Vector3.forward,Vector3.back,
    new Vector3(1,1,1).normalized,new Vector3(-3,4,-1).normalized};
var small = new[]{0f,1e-22f,1e-17f,1e-14f,1e-12f,1e-10f,1e-8f,1e-7f,1e-6f,9.999e-6f,
    1e-5f,1.0001e-5f,1e-4f,1f,1e4f};
for (int i=0; i<64; i++) {
    var direction = i<axes.Length?axes[i]:Unit();
    var rotator = Vector3.Cross(direction,Unit()).normalized;
    var ortho = Vector3.Cross(direction,rotator);
    foreach (var length in small) {
        Record(direction*length,rotator);
        Record(ortho,direction*length);
    }
    // Neighbouring representable inputs at zero and 180, with non-unit arguments.
    foreach (float angle in new[]{0f,.00001f,.0001f,.001f,.003f,.01f,.015f,.02f,.03f,.04f,
        .05f,.06f,.065f,.07f,.075f,.078f,.079f,.08f,.081f,.082f,.083f,.084f,.085f,.086f,
        .09f,.1f,.12f,.15f,.16f,.17f,.18f,.2f,.24f,.25f,.3f,.4f,.5f,1f,2f,5f,10f,45f,90f}) {
        var a=direction*Mathf.Pow(2,4*Signed());
        var b=(Quaternion.AngleAxis(angle,rotator)*direction)*Mathf.Pow(2,4*Signed());
        Record(a,b);
        Record(a,-b);
    }
    foreach(var axis in axes) Record(direction,axis);
    for(int k=0;k<8;k++) Record(direction,Unit());
}
var poles=new List<object>();
foreach (var span in new[]{0,1e-12f,1e-9f,1e-7f,1e-6f,9.99e-6f,1e-5f,1.001e-5f,1e-4f,3.16e-4f,5e-4f,9.99e-4f,1e-3f,1.001e-3f,1e-2f,.1f}) {
    foreach(var sign in new[]{1f,-1f}) {
        var from=new Vector3(sign,span,span*0.25f);
        var target=new Vector3(span,span*.25f,-sign);
        Record(from,-from);
        Record(target,-target);
        poles.Add(new{from=V(target),rotation=Q(Quaternion.LookRotation(target,target))});
    }
}
Directory.CreateDirectory("Builds");
File.WriteAllText("Builds/directions67.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,rows,poles}));
return new {rows.Count};
