using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.UI;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    public sealed class ScrollChecks
    {
        [Serializable] sealed class Measurements { public List<Row> cases = new List<Row>(); }
        [Serializable] sealed class Row { public float[] values; }
        static float[] Read(ScrollProbe p)
        {
            var fields = new List<float>();
            void RectOf(RectTransform t)
            {
                var r = t.rect;
                fields.Add(t.localPosition.x);fields.Add(t.localPosition.y);
                fields.Add(r.width);fields.Add(r.height);
            }
            void Bar(Scrollbar bar)
            {
                fields.Add(bar.gameObject.activeSelf ? 1 : 0);
                fields.Add(bar.size);fields.Add(bar.value);
                RectOf((RectTransform)bar.transform);
                if (bar.gameObject.activeSelf) RectOf(bar.handleRect);
                else fields.AddRange(new float[4]);
            }
            RectOf(p.scroll.viewport);RectOf(p.scroll.content);
            Bar(p.scroll.horizontalScrollbar);Bar(p.scroll.verticalScrollbar);
            Bar(p.loose);RectOf(p.slider.fillRect);RectOf(p.slider.handleRect);
            return fields.ToArray();
        }

        [UnityTest] public IEnumerator MeasureViewportAndScrollbars()
        {
            var root = new GameObject("Scroll test",typeof(RectTransform),typeof(Canvas));
            try
            {
                var p = ScrollSetup.Make(root);
                var results = new Measurements();
                for (int i = 1; i <= ScrollProbe.Cases; i++)
                {
                    for (int j = 0; p.step < i && j < 8; j++) yield return null;
                    Assert.That(p.step,Is.EqualTo(i));
                    results.cases.Add(new Row { values = Read(p) });
                }
                Assert.That(p.checks,Is.EqualTo(ScrollProbe.Cases));
                Assert.IsFalse(results.cases[0].values[8] > 0);
                Assert.IsTrue(results.cases[3].values[8] > 0);
                Assert.IsTrue(results.cases[3].values[19] > 0);
                Directory.CreateDirectory("Builds");
                File.WriteAllText("Builds/scroll-reference.json",JsonUtility.ToJson(results));
            }
            finally { Object.Destroy(root); }
        }
    }
}
