using System;
using System.IO;
using System.Linq;
using System.Xml;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class BundleRootChecks
    {
        string root;
        [SetUp] public void Prepare(){
            root=Path.Combine(Path.GetTempPath(),"PolySpecs-Manifest-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(root);
        }
        [TearDown] public void Close(){
            if(Directory.Exists(root))Directory.Delete(root,true);
        }
        string Put(string name,string value){
            var path=Path.Combine(root,name);
            File.WriteAllText(path,value);
            return path;
        }
        const string Header="ManifestFileVersion: 0\nAssetBundleManifest:\n  AssetBundleInfos:\n    Info_0:\n      Name: ";

        [Test]
        public void ResolvesAnIndexWithFoldersAndSpaces(){
            var sub=Directory.CreateDirectory(Path.Combine(root,"night")).FullName;
            var index=Put("demo.manifest",Header+"night/city one\n      Dependencies: {}\n    Info_1:\n      Name: art\n");
            CollectionAssert.AreEqual(new[]{Path.Combine(sub,"city one.manifest"),Path.Combine(root,"art.manifest")},
                BundleRoots.Manifests(index).ToArray());
        }
        [TestCase("../escape",TestName="RejectsParentDirectory")]
        [TestCase("nested/../../escape",TestName="RejectsNestedParent")]
        [TestCase("nested\\..\\escape",TestName="RejectsBackslashParent")]
        [TestCase("/absolute",TestName="RejectsAbsoluteMember")]
        [TestCase("https://example.invalid/remote",TestName="RejectsUriMember")]
        [TestCase("same\n      Name: same",TestName="RejectsDuplicateName")]
        public void RejectsForeignOrAmbiguousMembers(string name){
            var index=Put("demo.manifest",Header+name+"\n");
            Assert.Throws<InvalidDataException>(()=>BundleRoots.Manifests(index).ToArray());
        }
        [Test]
        public void RequiresTheTextIndexAndItsSiblingManifests(){
            var index=Put("demo.manifest",Header+"unknown\n");
            Assert.Throws<InvalidDataException>(()=>BundleRoots.ManifestTypes(index,null).ToArray());
            var child=Put("unknown.manifest","ClassTypes:\n- Class: 1\n  Script: {instanceID: 0}\n");
            Assert.IsEmpty(BundleRoots.ManifestTypes(index,null));
            Assert.Throws<InvalidDataException>(()=>BundleRoots.Manifests(child).ToArray());
            Assert.Throws<InvalidDataException>(()=>BundleRoots.Manifests(Put("binary","UnityFS")).ToArray());
        }
        [Test]
        public void RetainsPhysicsClassesOnPrefabsOutsideThePlayerScene(){
            var index=Put("demo.manifest",Header+"movement\n");
            Put("movement.manifest","ClassTypes:\n- Class: 50\n- Class: 60\n- Class: 54\nAssets:\n- Class: 4\n");
            var ids=new System.Collections.Generic.List<int>();
            Assert.IsEmpty(BundleRoots.ManifestTypes(index,null,ids.Add));
            CollectionAssert.AreEqual(new[]{50,60,54},ids);
            Put("movement.manifest","ClassTypes:\n- Class: missing\n");
            Assert.Throws<InvalidDataException>(()=>BundleRoots.ManifestTypes(index,null,ids.Add).ToArray());
        }
        [Test]
        public void ReadsLinkerDeclarationsForNestedTypesAndWildcards(){
            var file=Put("link.xml","<linker><assembly fullname='City, Version=1.0.0.0'>"+
                "<type fullname='City.Map/Station'/><type fullname='City.Gates.*'/></assembly>"+
                "<assembly fullname='Art' preserve='all'/><assembly fullname='Unused' preserve='nothing'/></linker>");
            CollectionAssert.AreEqual(new[]{("City","City.Map+Station"),("City","City.Gates.*"),("Art","*")},
                BundleRoots.LinkTypes(file).ToArray());
        }
        [Test]
        public void RejectsDocumentTypeDeclarations(){
            var file=Put("link.xml","<!DOCTYPE linker [<!ENTITY name 'City'>]><linker><assembly fullname='&name;'/></linker>");
            Assert.Throws<XmlException>(()=>BundleRoots.LinkTypes(file).ToArray());
        }
    }
}
