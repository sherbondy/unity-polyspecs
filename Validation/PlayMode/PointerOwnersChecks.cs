using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class PointerOwnersChecks : InputTestFixture
    {
        [UnityTest]
        public IEnumerator DragAndRelease()
        {
            var screen=InputSystem.AddDevice<Touchscreen>();
            var root=new GameObject("World");
            try{
                var client=PointerOwnersTrial.SetUp(root);
                yield return null;
                yield return null;
                Vector2 At(float x)=>new Vector2(Screen.width*(.5f+x/1280f),Screen.height*.5f);
                var steps=new (int id,char phase,int x)[]{
                    (1,'d',-220),(2,'d',220),(1,'m',-155),(2,'u',220),(1,'m',-284),(1,'u',-284),
                    (3,'d',-220),(3,'m',220),(3,'u',220),
                    (4,'d',220),(4,'m',0),(4,'u',0),(5,'d',220),(5,'u',220)
                };
                foreach(var (id,phase,x) in steps){
                    if(phase=='d')BeginTouch(id,At(x),screen:screen);
                    else if(phase=='m')MoveTouch(id,At(x),screen:screen);
                    else EndTouch(id,At(x),screen:screen);
                    yield return null;
                    yield return null;
                }
                var count=client.count;
                Assert.Greater(count,0);
                Assert.AreEqual(client.checks*17,count);
                Debug.Log("PointerOwners checks "+client.checks+", measurements "+count);
                if(Application.isBatchMode&&new DirectoryInfo(Path.GetDirectoryName(Application.dataPath)).Name=="Playground"){
                    Directory.CreateDirectory("Builds");
                    using var output=new BinaryWriter(File.Create("Builds/pointerowners.values"));
                    output.Write(client.checks);
                    for(int i=0;i<count;i++)output.Write(client.samples[i]);
                }
            }finally{Object.Destroy(root);}
        }
    }
}
