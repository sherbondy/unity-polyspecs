using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace PolySpecs.Checks
{
    public sealed class LayoutProbe : MonoBehaviour
    {
        public RectTransform board,strip,template,flex,inner,portrait;
        public HorizontalLayoutGroup row;
        public VerticalLayoutGroup stack;
        public GridLayoutGroup grid;
        public LayoutElement left,center,right;
        public RectTransform copy;
        public AspectRatioFitter aspect;
        public int phase,total,shown,parents;
        public float preferred;
        readonly List<LayoutElement> cache=new List<LayoutElement>();
        readonly List<LayoutGroup> groups=new List<LayoutGroup>();
        public readonly Vector3[] corners=new Vector3[4];

        public void Change()
        {
            phase++;
            switch(phase)
            {
                case 1:
                    copy=Instantiate(template,strip,false);
                    copy.name="Inserted keys";
                    center.preferredWidth+=27;
                    left.flexibleWidth=2;
                    grid.constraintCount=3;
                    flex.anchorMin=new Vector2(.18f,.23f);
                    flex.offsetMax=new Vector2(-12,-15);
                    break;
                case 2:
                    copy.SetAsFirstSibling();
                    left.gameObject.SetActive(false);
                    grid.startCorner=GridLayoutGroup.Corner.LowerRight;
                    row.reverseArrangement=true;
                    row.padding=new RectOffset(4,17,9,8);
                    portrait.SetInsetAndSizeFromParentEdge(RectTransform.Edge.Right,5,50);
                    aspect.aspectRatio=1.6f;
                    inner.SetSizeWithCurrentAnchors(RectTransform.Axis.Horizontal,344);
                    break;
                case 3:
                    left.gameObject.SetActive(true);
                    right.ignoreLayout=true;
                    grid.startAxis=GridLayoutGroup.Axis.Vertical;
                    grid.constraint=GridLayoutGroup.Constraint.FixedRowCount;
                    grid.cellSize=new Vector2(22,19);
                    grid.spacing=new Vector2(6,4);
                    flex.pivot=new Vector2(.2f,.9f);
                    flex.offsetMin=new Vector2(22,6);
                    row.padding.left=15;
                    break;
                case 4:
                    center.transform.SetSiblingIndex(1);
                    right.ignoreLayout=false;
                    row.spacing=6;
                    grid.constraint=GridLayoutGroup.Constraint.Flexible;
                    grid.startCorner=GridLayoutGroup.Corner.UpperLeft;
                    grid.startAxis=GridLayoutGroup.Axis.Horizontal;
                    stack.childControlWidth=true;
                    inner.sizeDelta=new Vector2(182,175);
                    flex.anchoredPosition3D=new Vector3(-1,8,2);
                    copy.SetAsLastSibling();
                    break;
                case 5:
                    row.childControlWidth=false;
                    row.childForceExpandWidth=true;
                    row.reverseArrangement=false;
                    row.childScaleWidth=true;
                    center.transform.localScale=new Vector3(.8f,1,1);
                    copy.gameObject.SetActive(false);
                    aspect.aspectMode=AspectRatioFitter.AspectMode.FitInParent;
                    aspect.aspectRatio=.6f;
                    break;
            }
            Measure();
        }

        public void Measure()
        {
            board.GetComponentsInChildren(true,cache);
            total=cache.Count;
            board.GetComponentsInChildren(false,cache);
            shown=cache.Count;
            center.GetComponentsInParent(true,groups);
            parents=groups.Count;
            LayoutRebuilder.ForceRebuildLayoutImmediate(board);
            Canvas.ForceUpdateCanvases();
            preferred=LayoutUtility.GetPreferredWidth(strip);
            flex.GetWorldCorners(corners);
        }
    }
}
