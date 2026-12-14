using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.Content.Interaction;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using PolySpecs.XR;

namespace PolySpecs.Measurements
{
    public static class FocusRig
    {
        public static FocusReadout Create(GameObject root)
        {
            root.SetActive(false);
            GameObject Item(string name){
                var go=new GameObject(name);go.transform.SetParent(root.transform,false);return go;
            }
            var manager=Item("Manager").AddComponent<XRInteractionManager>();
            SpecsInteractor Hand(SpatialSource side,out XRInteractionGroup group){
                var hand=Item(side.ToString()).AddComponent<SpecsInteractor>();
                hand.source=side;hand.targeting=TargetMode.RayOnly;hand.pokeButtons=false;
                hand.interactionManager=manager;
                group=Item(side+" group").AddComponent<XRInteractionGroup>();
                group.interactionManager=manager;group.startingGroupMembers=new List<Object>{hand};
                return hand;
            }
            Mesh Quad(string name,float r){
                var m=new Mesh{name=name};
                m.vertices=new[]{new Vector3(-r,-r,0),new Vector3(-r,r,0),new Vector3(r,r,0),new Vector3(r,-r,0)};
                m.triangles=new[]{0,1,2,0,2,3};m.RecalculateNormals();return m;
            }
            var tile=Quad("Tile",.2f);
            var larger=Quad("Selected",.27f);
            XRSimpleInteractable Target(string name,float x,InteractableFocusMode mode){
                var go=Item(name);go.transform.position=new Vector3(x,0,2);
                go.AddComponent<MeshFilter>().sharedMesh=tile;
                var col=go.AddComponent<MeshCollider>();col.sharedMesh=tile;
                var t=go.AddComponent<XRSimpleInteractable>();
                t.interactionManager=manager;t.colliders.Add(col);t.focusMode=mode;
                t.selectMode=InteractableSelectMode.Multiple;
                return t;
            }
            var data=Item("Readout").AddComponent<FocusReadout>();
            data.manager=manager;
            data.left=Hand(SpatialSource.Left,out data.lg);
            data.right=Hand(SpatialSource.Right,out data.rg);
            data.a=Target("Shared",-.48f,InteractableFocusMode.Multiple);
            data.b=Target("Exclusive",.48f,InteractableFocusMode.Single);
            data.updater=root.AddComponent<FocusInteractableUpdater>();
            data.updater.leftInteractionGroup=data.lg;
            data.updater.rightInteractionGroup=data.rg;
            data.updater.focusMeshes=new List<Mesh>{larger};
            root.SetActive(true);
            return data;
        }
    }
}
