using System;
using System.Collections.Generic;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.Playables;

namespace PolySpecs.Checks.Editor
{
    public sealed class PlayableFieldChecks
    {
        [Serializable]
        public struct Options
        {
            public bool active;
            public Color color;
            public Vector4 position;
            public Quaternion rotation;
        }
        public class Parent : PlayableBehaviour
        {
            [SerializeField] float opacity = 1f;
            public float Opacity => opacity;
        }
        public sealed class Card : Parent
        {
            public Options options;
            public List<Color> palette;
            public Color[] stops;
            public GameObject model;
            public string title;
            public int index;
            [NonSerialized] public float hidden;
            public readonly float fixedValue = 1;
            public static float global;
        }

        static string Kind(string path) => ScriptCompiler.AnimationFieldKind(typeof(Card),path);

        [Test] public void PathsReachSerializedComponentsAndInheritedFields()
        {
            Assert.AreEqual("f",Kind("opacity"));
            Assert.AreEqual("f",Kind("options.color.a"));
            Assert.AreEqual("f",Kind("options.position.z"));
            Assert.AreEqual("f",Kind("options.rotation.w"));
            Assert.AreEqual("i",Kind("index"));
            Assert.AreEqual("b",Kind("options.active"));
        }

        [Test] public void OnlySerializedScalarPathsAreEligible()
        {
            foreach(var path in new[]{"","Opacity","options","title","global","fixedValue","hidden","model",
                "model.enabled","palette.0.r","stops.0.r","options.color","options.color.a.length","options..r",
                "options.Bad","options.color.__proto__","options.$struct","constructor"})
                Assert.IsNull(Kind(path),path);
        }
    }
}
