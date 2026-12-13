using UnityEditor;
using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactables;
using PolySpecs.XR;
using PolySpecs.XR.Editor;
using Object = UnityEngine.Object;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        [MenuItem("Tools/PolySpecs/Samples/Dusk Rally")]
        static void RallyMenu() => Rally();

        /// <summary>Build a three-stop driving course with two WheelJoint2D motors and XRI ray and poke buttons.</summary>
        public static string Rally()
        {
            var root=StartScene("Dusk Rally");
            var volume=root.GetComponent<PolyVolume>();
            volume.centimetersPerUnit=2.35f;volume.offset=new Vector3(0,0,.084f);
            Camera.main.transform.position=Vector3.back*18;
            Camera.main.fieldOfView=32;
            XrSetup.AddRig();
            var rig=Object.FindFirstObjectByType<PolyHands>();
            foreach(var hand in rig.GetComponentsInChildren<SpecsInteractor>()){
                hand.directRadius=.76f;hand.pokeRadius=.19f;hand.rayDistance=55;
            }
            foreach(var visual in rig.GetComponentsInChildren<SpecsPointerVisual>())visual.idleDepth=18;
            var manager=rig.GetComponent<XRInteractionManager>();
            var game=root.gameObject.AddComponent<DuskRally>();
            var positions=new[]{-2.3f,.9f,4.1f};
            var heights=new[]{-.42f,-1.04f,-.45f};
            float Track(float x)
            {
                float start=-4.8f,y=-1.06f;
                for(int i=0;i<3;i++){
                    float t=Mathf.InverseLerp(start+.58f,positions[i]-.88f,x);
                    y=Mathf.SmoothStep(y,heights[i],t);
                    start=positions[i]+.28f;
                }
                return y;
            }
            var points=new Vector2[129];
            for(int i=0;i<=128;i++){
                float x=(i-64)*.1f;
                points[i]=new Vector2(x,Track(x));
            }

            Sprite Art(Texture2D page,string name,float x,float y,float width,float height,float units)
            {
                var sprite=Sprite.Create(page,new Rect(x,y,width,height),new Vector2(.5f,.5f),width/units,0,SpriteMeshType.FullRect);
                sprite.name=name;
                AssetDatabase.CreateAsset(sprite,dir+"/"+name+".asset");
                return sprite;
            }
            SpriteRenderer Place(Transform parent,string label,Sprite sprite,float x,float y,float z,int order)
            {
                var visual=Group(label,parent,x,y,z).gameObject.AddComponent<SpriteRenderer>();
                visual.sprite=sprite;visual.sortingOrder=order;return visual;
            }
            var landscape=ReefTexture(SpriteArt.Pass(points));
            var atlas=ReefTexture(SpriteArt.RallyAtlas());
            var horizon=Art(landscape,"Ridgeline",0,0,1280,720,12.8f);
            var tire=Art(atlas,"Tread",388,11,160,160,.45f);
            var coupe=Art(atlas,"Rally body",0,0,384,256,1.636f);
            var arrow=Art(atlas,"Waypoint",609,65,86,98,.54f);
            var flare=Art(atlas,"Glow",600,182,72,72,.42f);
            Place(root,"Mountain pass",horizon,0,0,.045f,1);
            var terrain=Group("Terrain",root);
            var rubber=new PhysicsMaterial2D("Rubber"){friction=1.25f,bounciness=0};
            AssetDatabase.CreateAsset(rubber,dir+"/Rubber.physicsMaterial2D");
            var road=game.road=terrain.gameObject.AddComponent<EdgeCollider2D>();
            road.points=points;road.sharedMaterial=rubber;
            for(int i=-1;i<=1;i+=2){
                var wall=Group("Buffer",terrain,i*6.17f,-.44f).gameObject.AddComponent<BoxCollider2D>();
                wall.size=new Vector2(.3f,2.4f);
                for(int j=0;j<3;j++)
                    Box(terrain,"Guard rail",j%2==0?"FFBA5C":Ink,i*6.04f,Track(i*6)+.085f+j*.17f,-.01f,.16f,.17f,.04f);
            }
            var buggy=Group("Buggy",root);
            var home=game.home=new Vector2(-5.07f,Track(-5.07f)+.477f);
            Rigidbody2D Body(string name,Vector2 center,float mass)
            {
                var body=Group(name,buggy,center.x,center.y,0).gameObject.AddComponent<Rigidbody2D>();
                body.mass=mass;body.gravityScale=1.4f;
                body.interpolation=RigidbodyInterpolation2D.Interpolate;
                body.collisionDetectionMode=CollisionDetectionMode2D.Continuous;
                return body;
            }
            var chassis=game.chassis=Body("Chassis",home,1.1f);
            chassis.angularDamping=1.75f;
            var shell=chassis.gameObject.AddComponent<CapsuleCollider2D>();
            shell.direction=CapsuleDirection2D.Horizontal;shell.size=new Vector2(1.41f,.35f);
            shell.offset=new Vector2(0,.015f);
            Place(chassis.transform,"Canopy",coupe,0,0,-.10f,10);
            WheelJoint2D Wheel(string name,int side,out Rigidbody2D wheel)
            {
                var p=new Vector2(side*game.wheelBase*.5f,-game.clearance);
                wheel=Body(name,home+p,.4f);
                var link=wheel.gameObject.AddComponent<CircleCollider2D>();
                link.radius=.215f;link.sharedMaterial=rubber;
                Place(wheel.transform,"Hub",tire,0,0,-.135f,12);
                var axle=chassis.gameObject.AddComponent<WheelJoint2D>();
                axle.connectedBody=wheel;
                axle.autoConfigureConnectedAnchor=false;
                axle.anchor=p;axle.connectedAnchor=Vector2.zero;
                axle.suspension=new JointSuspension2D{frequency=6,dampingRatio=.75f,angle=90};
                axle.motor=new JointMotor2D{motorSpeed=0,maxMotorTorque=2.35f};
                axle.useMotor=true;
                return axle;
            }
            game.rearAxle=Wheel("Rear",-1,out game.rear);
            game.frontAxle=Wheel("Front",1,out game.front);
            game.stops=new Transform[3];game.stamps=new GameObject[3];game.lamps=new GameObject[3];
            for(int i=0;i<3;i++){
                var t=game.stops[i]=Group("Stop "+(i+1),root,positions[i],heights[i],0);
                var marker=game.lamps[i]=Group("Lit strip",t).gameObject;
                var cleared=game.stamps[i]=Group("Recorded",t).gameObject;
                Box(t,"Strip","484564",0,-.14f,-.025f,1.18f,.16f,.03f);
                Box(marker.transform,"Light",Gold,0,-.135f,-.05f,1.14f,.105f,.025f);
                Box(cleared.transform,"Receipt",Mint,0,-.135f,-.055f,1.14f,.105f,.025f);
                for(int side=-1;side<=1;side+=2){
                    Box(t,"Post",Ink,side*.56f,.155f,-.012f,.047f,.34f,.05f);
                    Box(t,"Cap",White,side*.56f,.34f,-.012f,.10f,.08f,.055f);
                    Place(marker.transform,"Lamp",flare,side*.56f,.34f,-.055f,7);
                }
                Disc(t,"Tag","302745",0,1.32f,-.023f,.62f,.042f);
                Disc(marker.transform,"Gold rim",Gold,0,1.32f,0,.72f,.024f);
                Disc(cleared.transform,"Mint rim",Mint,0,1.32f,0,.72f,.024f);
                Label(t,"Stop number","0"+(i+1),White,0,1.32f,-.064f,.31f);
                marker.SetActive(i==0);cleared.SetActive(false);
            }
            game.progress=Box(root,"Stop progress",Mint,0,0,-.08f,1,.065f,.035f);
            game.progress.gameObject.SetActive(false);
            game.pointer=Place(root,"Next stop",arrow,positions[0],heights[0]+1.94f,-.06f,8).transform;

            var hud=Group("Instrument panel",root);
            Label(hud,"Title","DUSK RALLY",White,-4.12f,2.975f,-.05f,.365f);
            game.prompt=Label(hud,"Hint","Tap Drive to start",White,0,2.975f,-.05f,.38f);
            game.score=Label(hud,"Stops","0 / 3",Mint,3.45f,2.975f,-.05f,.39f);
            game.timeLabel=Label(hud,"Time","0.0 s",Gold,5.00f,2.975f,-.05f,.34f);
            game.modeLights=new GameObject[3];
            XRSimpleInteractable Button(string name,int i,string color,out TextMesh text)
            {
                var t=Group(name,hud,(i-1.5f)*2.98f,-2.78f,-.17f);
                const float width=2.80f;
                t.gameObject.AddComponent<BoxCollider>().size=new Vector3(width,.89f,.13f);
                var button=t.gameObject.AddComponent<XRSimpleInteractable>();button.interactionManager=manager;
                var art=Art(atlas,name,10+(i%2)*384,255+(i/2)*124,360,120,width);
                Place(t,"Pad",art,0,0,0,15);
                text=Label(t,"Caption",name,color,0,.03f,-.09f,.43f);
                FocusButton(button,text,White);
                var fx=t.GetComponent<SpecsFocus>();
                if(i==1||i==2){fx.hoverTint=C("193C53");fx.pressedTint=C("0C1F36");}
                if(i<3){
                    var indicator=Box(t,"Selected gear",i==1?Gold:Mint,0,-.56f,-.04f,1.14f,.06f,.04f);
                    game.modeLights[i]=indicator.gameObject;indicator.gameObject.SetActive(i==1);
                }
                return button;
            }
            game.reverse=Button("Reverse",0,White,out _);
            game.brake=Button("Brake",1,Ink,out _);
            game.drive=Button("Drive",2,Ink,out game.driveLabel);
            game.reset=Button("Reset",3,White,out _);
            foreach(var label in root.GetComponentsInChildren<TextMesh>(true))
                label.GetComponent<MeshRenderer>().sortingOrder=20;
            Selection.activeGameObject=root.gameObject;
            return Save("Dusk Rally");
        }
    }
}
