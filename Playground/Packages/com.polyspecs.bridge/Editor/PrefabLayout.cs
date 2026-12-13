using System;
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // A prefab often stores driven RectTransforms as zero. Resolve their
        // positions through Unity's layout engine, never by modifying the asset
        // or introducing the temporary instances into the export ID table.
        readonly Dictionary<RectTransform,RectTransform> measuredRects=new Dictionary<RectTransform,RectTransform>();
        readonly Dictionary<Transform,GameObject> layoutRoots=new Dictionary<Transform,GameObject>();

        RectTransform Measured(RectTransform rect)
        {
            if(!Standalone||!templates.Contains(rect)||!EditorUtility.IsPersistent(rect))return rect;
            var root=rect.root;
            if(!layoutRoots.ContainsKey(root))
            {
                layoutRoots.Add(root,null);
                var path=AssetDatabase.GetAssetPath(root);
                if(!path.EndsWith(".prefab",StringComparison.OrdinalIgnoreCase)||
                   !root.GetComponentsInChildren<MonoBehaviour>(true).Any(c=>c is ILayoutController))
                    return rect;
                var preview=PrefabUtility.LoadPrefabContents(path);
                layoutRoots[root]=preview;
                if(!preview.activeSelf)preview.SetActive(true);
                Canvas.ForceUpdateCanvases();
                foreach(var layout in preview.GetComponentsInChildren<RectTransform>(true))
                {
                    if(!layout.TryGetComponent<ILayoutController>(out _))continue;
                    if(layout.parent is RectTransform parent&&parent.GetComponentInParent<ILayoutController>(true)!=null)continue;
                    LayoutRebuilder.ForceRebuildLayoutImmediate(layout);
                }
                Canvas.ForceUpdateCanvases();
                MapLayout(root,preview.transform);
            }
            return measuredRects.TryGetValue(rect,out var result)&&result?result:rect;
        }
        void MapLayout(Transform source,Transform preview)
        {
            if(source is RectTransform rect&&preview is RectTransform measured)
                measuredRects[rect]=measured;
            for(int i=0;i<Math.Min(source.childCount,preview.childCount);i++){
                var child=source.GetChild(i);
                var copy=preview.GetChild(i);
                if(child.name==copy.name)MapLayout(child,copy);
            }
        }
        void ReleaseLayouts()
        {
            foreach(var item in layoutRoots.Values)
                if(item)PrefabUtility.UnloadPrefabContents(item);
            layoutRoots.Clear();
            measuredRects.Clear();
        }
    }
}
