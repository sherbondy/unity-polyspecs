using UnityEngine;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Comfort;
using System.Collections.Generic;

namespace PolySpecs.Checks
{
    [DefaultExecutionOrder(-50)]
    public sealed class ComfortProbe : MonoBehaviour, ITunnelingVignetteProvider
    {
        public TunnelingVignetteController controller;
        public VignetteParameters accent;
        public int frame, checks;
        public bool running=true;
        public float aperture, feather, vertical;
        public Color inner, outer;
        public bool locked;
        LocomotionVignetteProvider slow;
        VignetteParameters identity;

        VignetteParameters ITunnelingVignetteProvider.vignetteParameters=>accent;

        public static void Configure(ComfortProbe probe,TunnelingVignetteController controller)
        {
            probe.controller=controller;
            probe.accent=new VignetteParameters{
                apertureSize=.31f,featheringEffect=.14f,easeInTime=.11f,easeOutTime=.23f,easeInTimeLock=true,
                easeOutDelayTime=.065f,vignetteColor=new Color(.1f,.2f,.3f,.8f),
                vignetteColorBlend=new Color(.05f,.8f,.45f,.95f),apertureVerticalPosition=.09f
            };
            controller.defaultParameters=new VignetteParameters{
                apertureSize=.62f,featheringEffect=.22f,easeInTime=.135f,easeOutTime=.175f,easeOutDelayTime=.035f,
                vignetteColor=new Color(.09f,.03f,.22f,.6f),vignetteColorBlend=new Color(.3f,.1f,.77f,1),
                apertureVerticalPosition=-.04f
            };
            controller.locomotionVignetteProviders=new List<LocomotionVignetteProvider>{
                new LocomotionVignetteProvider{enabled=false,overrideDefaultParameters=true,
                    overrideParameters=new VignetteParameters{apertureSize=.42f}}
            };
        }

        void Start()
        {
            identity=controller.currentParameters;
            if(identity.apertureSize==1&&identity.featheringEffect==0)checks++;
            var providers=controller.locomotionVignetteProviders;
            if(providers.Count==1&&!providers[0].enabled&&providers[0].vignetteParameters.apertureSize==.42f)checks++;
            var p=new VignetteParameters();
            if(p.apertureSize==.7f&&p.easeOutTime==.3f&&p.vignetteColor==Color.black)checks++;
            p.CopyFrom(controller.defaultParameters);
            p.apertureSize=.58f;
            if(controller.defaultParameters.apertureSize==.62f&&p.featheringEffect==.22f)checks++;
            slow=new LocomotionVignetteProvider{enabled=true,overrideParameters=p};
            if(slow.vignetteParameters==null&&slow.locomotionProvider==null)checks++;
            providers.Add(slow);
            if(controller.locomotionVignetteProviders.Count==2)checks++;
            ITunnelingVignetteProvider self=this;
            if(self.vignetteParameters.apertureSize==.31f)checks++;
        }

        void Update()
        {
            if(!running||frame>=72)return;
            switch(frame){
                case 1: controller.BeginTunnelingVignette(slow);break;
                case 4: controller.BeginTunnelingVignette(this);break;
                case 6: controller.EndTunnelingVignette(this);break;
                case 7: Time.timeScale=0;break;
                case 14: controller.EndTunnelingVignette(slow);break;
                case 17: Time.timeScale=1;break;
                case 28: slow.overrideDefaultParameters=true;controller.BeginTunnelingVignette(slow);break;
                case 31: controller.EndTunnelingVignette(slow);break;
                case 33: controller.BeginTunnelingVignette(slow);break;
                case 39: slow.overrideParameters.apertureSize=.4f;break;
                case 41: controller.EndTunnelingVignette(slow);break;
                case 56:
                    accent.easeInTime=0;accent.easeOutTime=0;accent.easeInTimeLock=false;accent.easeOutDelayTime=0;
                    controller.BeginTunnelingVignette(this);break;
                case 61: controller.EndTunnelingVignette(this);break;
            }
            frame++;
        }

        void LateUpdate()
        {
            var p=controller.currentParameters;
            if(p!=identity)checks=-1;
            aperture=p.apertureSize;feather=p.featheringEffect;vertical=p.apertureVerticalPosition;
            inner=p.vignetteColor;outer=p.vignetteColorBlend;locked=p.easeInTimeLock;
        }
    }
}
