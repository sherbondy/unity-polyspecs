using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class ChoiceChecks
    {
        [UnityTest] public IEnumerator SelectionEventsAndMutableOptions()
        {
            var root = new GameObject("Choice test",typeof(RectTransform),typeof(Canvas),typeof(GraphicRaycaster));
            var art = Sprite.Create(Texture2D.whiteTexture,new Rect(0,0,2,2),Vector2.one*.5f);
            try
            {
                var p = ChoiceSetup.Make(root.GetComponent<Canvas>(),art);
                yield return null;
                Assert.AreEqual(25,p.checks);
                Assert.AreEqual(5,p.groupEvents);
                Assert.AreEqual(1,p.routeEvents);
                Assert.AreEqual(4,p.listEvents);
            }
            finally
            {
                Object.Destroy(root);Object.Destroy(art);
            }
        }
    }
}
