using System.Linq;
using UnityEditor;
using UnityEngine.SceneManagement;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using UnityEngine.XR.Interaction.Toolkit.UI;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using UnityEngine.XR.Interaction.Toolkit.Transformers;
using Object=UnityEngine.Object;

namespace PolySpecs.XR.Editor
{
    /// <summary>Installer for scene-local XRI interaction and a two-hand grab preset.</summary>
    public static class XrSetup
    {
        static T Existing<T>() where T:Component
        {
            var scene=SceneManager.GetActiveScene();
            return Object.FindObjectsByType<T>(FindObjectsSortMode.InstanceID).FirstOrDefault(t=>t.gameObject.scene==scene);
        }
        /// <summary>Create an editor and SPECS interactor for each source. Reuse the scene's existing manager.</summary>
        [MenuItem("Tools/PolySpecs/XR/Add hand rig",false,21)]
        public static void AddRig()
        {
            var existing=Existing<PolyHands>();
            if(existing){Selection.activeObject=existing.gameObject;return;}
            var rig=new GameObject("SPECS Interaction");
            Undo.RegisterCreatedObjectUndo(rig,"Add SPECS interaction rig");
            var manager=Existing<XRInteractionManager>();
            if(!manager)manager=Undo.AddComponent<XRInteractionManager>(rig);
            Undo.AddComponent<PolyHands>(rig);
            foreach(SpatialSource slot in System.Enum.GetValues(typeof(SpatialSource)))
            {
                var go=new GameObject(slot+" pointer");
                Undo.RegisterCreatedObjectUndo(go,"Add "+slot+" pointer");
                Undo.SetTransformParent(go.transform,rig.transform,"Set pointer parent");
                var interactor=Undo.AddComponent<SpecsInteractor>(go);
                interactor.source=slot;interactor.interactionManager=manager;
                EditorUtility.SetDirty(interactor);
                if(slot!=SpatialSource.Touch)VisualSetup.Install(interactor);
            }
            Selection.activeGameObject=rig;
        }
        /// <summary>Configure a native XRI poke interactor. A tracked index tip drives it in Play Mode.
        /// Use a separate rig or disable other near interactors for the same hand.</summary>
        public static XRPokeInteractor AddPoke(PolyHands hands,SpatialSource side,bool ui=true)
        {
            if(!hands||side==SpatialSource.Touch)throw new System.ArgumentException("Supply a rig and a left or right hand.");
            var hand=side==SpatialSource.Left?InteractorHandedness.Left:InteractorHandedness.Right;
            var item=hands.GetComponentsInChildren<XRPokeInteractor>(true).FirstOrDefault(p=>p.handedness==hand);
            if(!item)
            {
                var go=new GameObject(side+" XR Poke");
                Undo.RegisterCreatedObjectUndo(go,"Add XR Poke Interactor");
                Undo.SetTransformParent(go.transform,hands.transform,"Parent poke");
                item=Undo.AddComponent<XRPokeInteractor>(go);
                item.handedness=hand;item.interactionManager=Existing<XRInteractionManager>();
            }
            Undo.RecordObject(item,"Set UI Interaction");
            item.enableUIInteraction=ui;
            if(!item.GetComponent<SpecsPokeDriver>())Undo.AddComponent<SpecsPokeDriver>(item.gameObject);
            EditorUtility.SetDirty(item);
            return item;
        }
        [MenuItem("Tools/PolySpecs/XR/Drive selected XR Poke Interactor",false,26)]
        static void HookPoke()
        {
            var obj=Selection.activeGameObject;
            if(!obj.GetComponent<SpecsPokeDriver>())Undo.AddComponent<SpecsPokeDriver>(obj);
        }
        [MenuItem("Tools/PolySpecs/XR/Drive selected XR Poke Interactor",true)]
        static bool SelectedPoke()=>SelectionExists()&&Selection.activeGameObject.GetComponent<XRPokeInteractor>();
        [MenuItem("Tools/PolySpecs/XR/Enable spatial UI on Canvas",false,23)]
        static void PrepareSelectedCanvas()
        {
            PrepareCanvas(Selection.activeGameObject.GetComponentInParent<Canvas>());
        }
        [MenuItem("Tools/PolySpecs/XR/Enable spatial UI on Canvas",true)]
        static bool CanvasSelected()=>SelectionExists()&&Selection.activeGameObject.GetComponentInParent<Canvas>();

        /// <summary>Use a world-space Canvas with an XRI raycaster and a scene-local XR UI Input Module.</summary>
        public static SpecsCanvas PrepareCanvas(Canvas canvas)
        {
            if(!canvas||canvas.renderMode!=RenderMode.WorldSpace)
                throw new System.ArgumentException("Choose a world-space Canvas.");
            if(!canvas.worldCamera)
            {
                var cam=Existing<Camera>();
                if(!cam)throw new System.InvalidOperationException("A camera in the active scene is required.");
                Undo.RecordObject(canvas,"Assign event camera");canvas.worldCamera=cam;
            }
            var system=Existing<EventSystem>();
            if(!system){
                var go=new GameObject("SPECS Event System");
                Undo.RegisterCreatedObjectUndo(go,"Create SPECS event system");
                system=Undo.AddComponent<EventSystem>(go);
            }
            if(!system.TryGetComponent<XRUIInputModule>(out var module))module=Undo.AddComponent<XRUIInputModule>(system.gameObject);
            Undo.RecordObject(module,"Enable XRI UI module");
            module.enabled=true;module.enableXRInput=true;
            // The rig has its own Touch interactor, so sending mouse and touch
            // from the module too would deliver two clicks for the same tap.
            module.enableMouseInput=false;module.enableTouchInput=false;
            foreach(var other in system.GetComponents<BaseInputModule>())
                if(other!=module&&other.enabled){Undo.RecordObject(other,"Use the XRI UI module");other.enabled=false;}
            var obj=canvas.gameObject;
            if(!obj.TryGetComponent<TrackedDeviceGraphicRaycaster>(out var caster))
                caster=Undo.AddComponent<TrackedDeviceGraphicRaycaster>(obj);
            Undo.RecordObject(caster,"Enable tracked UI");caster.enabled=true;caster.checkFor3DOcclusion=true;
            if(!obj.TryGetComponent<SpecsCanvas>(out var result))result=Undo.AddComponent<SpecsCanvas>(obj);
            Undo.RecordObject(result,"Enable SPECS canvas");result.enabled=true;
            AddRig();
            EditorUtility.SetDirty(module);EditorUtility.SetDirty(caster);EditorUtility.SetDirty(result);
            return result;
        }
        [MenuItem("Tools/PolySpecs/XR/Make selection grabbable",false,22)]
        static void MakeGrabbable()
        {
            foreach(var obj in Selection.gameObjects)ConfigureGrab(obj,true);
        }
        [MenuItem("Tools/PolySpecs/XR/Make selection grabbable",true)]
        static bool SelectionExists()=>Selection.activeGameObject&&!EditorUtility.IsPersistent(Selection.activeGameObject);

        /// <summary>Prepare a floating rigidbody for one- or two-hand manipulation with dynamic attach.</summary>
        public static XRGrabInteractable ConfigureGrab(GameObject target,bool twoHands=true)
        {
            if(!target.GetComponentInChildren<Collider>())Undo.AddComponent<BoxCollider>(target);
            if(!target.TryGetComponent<Rigidbody>(out var body))body=Undo.AddComponent<Rigidbody>(target);
            Undo.RecordObject(body,"Configure floating body");body.useGravity=false;body.isKinematic=true;
            if(!target.TryGetComponent<XRGrabInteractable>(out var grab))grab=Undo.AddComponent<XRGrabInteractable>(target);
            Undo.RecordObject(grab,"Configure hand interaction");
            grab.movementType=XRBaseInteractable.MovementType.Instantaneous;
            grab.useDynamicAttach=true;grab.trackScale=twoHands;grab.throwOnDetach=false;grab.attachEaseInTime=0;
            grab.selectMode=twoHands?InteractableSelectMode.Multiple:InteractableSelectMode.Single;
            if(!target.TryGetComponent<XRGeneralGrabTransformer>(out var transformer))transformer=Undo.AddComponent<XRGeneralGrabTransformer>(target);
            Undo.RecordObject(transformer,"Configure two hand scale");
            transformer.allowTwoHandedScaling=twoHands;transformer.thresholdMoveRatioForScale=.02f;
            if(twoHands&&!grab.startingMultipleGrabTransformers.Contains(transformer))grab.startingMultipleGrabTransformers.Add(transformer);
            EditorUtility.SetDirty(body);EditorUtility.SetDirty(grab);EditorUtility.SetDirty(transformer);
            return grab;
        }
    }
}
