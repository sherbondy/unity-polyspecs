using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PolySpecs.Lab
{
    public sealed class MenuDriver : MonoBehaviour
    {
        public MenuSelectionHandler menu;
        public MultiInputButton first,second;
        public InputReader input;
        public UIFrame frame;
        public MultiInputSelectableElement background;
        public int countA,countB,checks;
        public int command;
        public int queryChecks;

        void Start()
        {
            first.onClick.AddListener(First);
            second.onClick.AddListener(Second);
            var n=new Navigation();
            n.mode=Navigation.Mode.Explicit;
            n.selectOnRight=second;
            first.navigation=n;
            n.selectOnRight=null;
            n.selectOnLeft=first;
            second.navigation=n;
            menu.UpdateDefault(first.gameObject);
        }
        void First()=>countA++;
        void Second()=>countB++;
        void Queries(EventSystem system)
        {
            var camera=Camera.main;
            var caster=GetComponent<GraphicRaycaster>();
            var point=(Vector2)camera.WorldToScreenPoint(first.transform.position);
            var data=new PointerEventData(system){position=point};
            var results=new List<RaycastResult>{default};
            system.RaycastAll(data,results);
            if(results.Count==2&&results[0].gameObject==first.gameObject&&results[1].gameObject==background.gameObject)
                queryChecks++;
            if(results.Count==0)return;
            var top=results[0];
            if(top.isValid&&top.module==caster&&top.module.eventCamera==camera)queryChecks++;
            if(top.screenPosition==point&&Vector3.Distance(top.worldPosition,first.transform.position)<.0001f&&
                top.worldNormal==Vector3.back&&top.depth==first.image.depth&&top.index==0)queryChecks++;
            data.pointerCurrentRaycast=top;
            top.Clear();
            if(!top.isValid&&data.pointerCurrentRaycast.isValid&&data.enterEventCamera==camera)queryChecks++;
            var group=first.GetComponent<CanvasGroup>();
            group.blocksRaycasts=false;
            system.RaycastAll(data,results);
            if(results.Count==1&&results[0].gameObject==background.gameObject&&!first.image.Raycast(point,camera))queryChecks++;
            group.blocksRaycasts=true;
            if(first.image.Raycast(point,camera)&&frame.GetComponent<Graphic>()==frame)queryChecks++;
            caster.Raycast(data,results);
            if(results.Count==3&&results[1].gameObject==first.gameObject&&results[1].index==1)queryChecks++;
            data.position=-Vector2.one;
            system.RaycastAll(data,results);
            if(results.Count==0)queryChecks++;
        }
        void Update()
        {
            var system=EventSystem.current;
            switch(command){
                case 1:
                    Queries(system);
                    if(first.IsSelected&&system.currentSelectedGameObject==first.gameObject)checks++;
                    if(first.FindSelectableOnRight()==second&&second.FindSelectableOnLeft()==first)checks++;
                    second.Select();
                    if(second.IsSelected&&system.currentSelectedGameObject==second.gameObject)checks++;
                    second.OnSubmit(new BaseEventData(system));
                    if(countB==1)checks++;
                    break;
                case 2:
                    frame.width=7;
                    frame.offset=3;
                    frame.rectTransform.sizeDelta=new Vector2(318,132);
                    frame.SetVerticesDirty();
                    input.Move();
                    input.Aim();
                    break;
                case 3:
                    first.Select();
                    input.held=true;
                    first.OnPointerExit(new PointerEventData(system));
                    int before=countA;
                    first.OnSubmit(new BaseEventData(system));
                    if(countA==before)checks++;
                    input.held=false;
                    first.OnSubmit(new BaseEventData(system));
                    if(countA==before+1)checks++;
                    break;
                case 4:
                    system.SetSelectedGameObject(background.gameObject);
                    system.SetSelectedGameObject(null);
                    input.Move();
                    if(system.currentSelectedGameObject==background.gameObject)checks++;
                    menu.Unselect();
                    input.Move();
                    input.Aim();
                    if(system.currentSelectedGameObject==background.gameObject)checks++;
                    break;
            }
            command=0;
        }
    }
}
