using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;
using Asset = UnityEngine.Object;

namespace PolySpecs.Checks.Editor
{
    public sealed class AssetKeyChecks
    {
        static string Folder<T>()=>typeof(T).Name;
        static string Join(string prefix,string suffix)=>prefix+"/"+suffix;
        static string First(bool flag)=>flag?"red":"green";
        static string Unknown(string token)=>"map/"+token;
        static string Recurse(bool stop)=>stop?"first":Recurse(true);
        static void Set(ref string value,string key)=>value=key;
        static Asset Named(bool local)
        {
            string key=local?Folder<Texture2D>():string.Format("Settings/{0}",Folder<Texture2D>());
            return Resources.Load(key) as Texture2D;
        }
        static Asset Variables(bool local,string key)=>Resources.Load<TextAsset>(local?"Defaults":Unknown(key));
        static Asset Escape(string token)
        {
            string key="fixed";
            Set(ref key,token);
            return Resources.Load<TextAsset>(key);
        }
        static Asset Loop(int n)
        {
            string key="a";
            while(n-->0)key+="b";
            return Resources.Load(key);
        }
        static Asset Recursive(bool condition)=>Resources.Load(Recurse(condition));
        static Asset DynamicFormat(string pattern)=>Resources.Load(string.Format(pattern,"test"));
        static Asset Combination(bool theme,bool room)
        {
            string area;
            if(room)area="Gallery";else area="Office";
            return Resources.Load(Join(area,First(theme)),theme?typeof(Sprite):typeof(Texture2D));
        }
        static Asset[] Many(int room)
        {
            string path=room switch {1=>"west",2=>"east",3=>"south",4=>"north",5=>"sky",_=>"sea"};
            return Resources.LoadAll<Sprite>("Tiles/"+path);
        }
        static ResourceRequest Async(bool room)=>Resources.LoadAsync<TextAsset>(room?"L01":"L02");
        static Asset Large(bool a,bool b,bool c,bool d,bool e)=>
            Resources.Load(Join(Join(Join(a?"1":"2",b?"3":"4"),Join(c?"5":"6",d?"7":"8")),e?"9":"0"));
        static Asset Stored(bool flag)
        {
            var value=Resources.Load(flag?"A":"B");
            return (Texture2D)value;
        }
        static Asset DynamicName(string key)=>Resources.Load(key) as Texture2D;

        sealed class Record
        {
            public Type type,test;
            public string[] keys;
            public bool all;
        }
        static List<Record> Analyze(string name)
        {
            var entry=typeof(AssetKeyChecks).GetMethod(name,BindingFlags.Static|BindingFlags.NonPublic);
            var events=new List<Record>();
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            compiler.CaptureResource=(type,keys,all,test)=>events.Add(new Record{type=type,keys=keys,all=all,test=test});
            compiler.CaptureTypes(()=>{
                // The Editor-only fixture is outside the player's assembly set.
                compiler.Register(typeof(AssetKeyChecks));
                compiler.RegisterCallback(entry);
                compiler.Compile();
            });
            Assert.IsFalse(report.issues.Any(i=>i.severity=="error"),string.Join("\n",report.issues.Select(i=>i.message)));
            return events;
        }

        [Test]
        public void OptionalSettingsKeepTheObjectLookupAndBothPossibleNames()
        {
            var entry=Analyze(nameof(Named)).Single();
            Assert.AreEqual(typeof(Asset),entry.type);
            Assert.AreEqual(typeof(Texture2D),entry.test);
            CollectionAssert.AreEquivalent(new[]{"Settings/Texture2D","Texture2D"},entry.keys);
            Assert.IsNull(Analyze(nameof(Stored)).Single().test);
            var unknown=Analyze(nameof(DynamicName)).Single();
            Assert.AreEqual(typeof(Texture2D),unknown.test);
            Assert.IsNull(unknown.keys);
        }

        [Test]
        public void LocalsAndStaticHelpersRetainAllAlternativesAcrossJoins()
        {
            var events=Analyze(nameof(Combination));
            CollectionAssert.AreEquivalent(new[]{typeof(Sprite),typeof(Texture2D)},events.Select(e=>e.type));
            foreach(var entry in events){
                Assert.IsFalse(entry.all);
                Assert.IsNull(entry.test);
                CollectionAssert.AreEquivalent(new[]{"Gallery/red","Gallery/green","Office/red","Office/green"},entry.keys);
            }
        }

        [Test]
        public void SwitchFoldersAndAsyncRequestsUseTheSameAnalysis()
        {
            var folder=Analyze(nameof(Many)).Single();
            Assert.IsTrue(folder.all);
            CollectionAssert.AreEquivalent(new[]{"Tiles/west","Tiles/east","Tiles/south","Tiles/north","Tiles/sky","Tiles/sea"},folder.keys);
            var asyncRequest=Analyze(nameof(Async)).Single();
            Assert.AreEqual(typeof(TextAsset),asyncRequest.type);
            CollectionAssert.AreEquivalent(new[]{"L01","L02"},asyncRequest.keys);
        }

        [Test]
        public void UnknownInputsEscapesCyclesAndExhaustedBoundsNeverStripAssets()
        {
            foreach(var name in new[]{nameof(Variables),nameof(Escape),nameof(Loop),nameof(Recursive),nameof(DynamicFormat),nameof(Large)})
                Assert.IsNull(Analyze(name).Single().keys,name);
        }
    }
}
