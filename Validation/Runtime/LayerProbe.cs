using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Playables;
using UnityEngine.Timeline;

namespace PolySpecs.Checks
{
    public sealed class LayerProbe : MonoBehaviour
    {
        public PlayableDirector director;
        public SignalReceiver receiver;
        public Transform rig, tip, tail;
        public int phase, count;
        public List<float> values;
        public List<int> flags;

        public void Ring() => count++;
        void Flag(bool value) => flags.Add(value?1:0);
        public void Start()
        {
            values=new List<float>();
            flags=new List<int>();
            var asset=(TimelineAsset)director.playableAsset;
            flags.Add(asset.outputTrackCount);
            var root=asset.GetOutputTrack(0);
            var events=asset.GetOutputTrack(1);
            Flag(root.parent==asset);
            foreach(var layer in root.GetChildTracks()){
                var animation=layer as AnimationTrack;
                Flag(animation!=null&&animation.parent==root);
                Flag(animation.applyAvatarMask&&animation.avatarMask!=null);
                flags.Add(animation.avatarMask.transformCount);
            }
            flags.Add(events.GetMarkerCount());
            var marker=events.GetMarker(0);
            Flag(marker.parent==events);
            var emitter=(SignalEmitter)marker;
            Flag(emitter.emitOnce);
            Flag(emitter.retroactive);
            Flag(marker.time==.75);
            var signal=emitter.asset;
            flags.Add(receiver.Count());
            Flag(receiver.GetSignalAssetAtIndex(0)==signal);
            var reaction=receiver.GetReaction(signal);
            Flag(reaction==receiver.GetReactionAtIndex(0));
            reaction.Invoke();
            flags.Add(count);
            receiver.Remove(signal);
            flags.Add(receiver.Count());
            receiver.AddReaction(signal,reaction);
            var index=receiver.AddEmptyReaction(reaction);
            flags.Add(index);
            flags.Add(receiver.Count());
            receiver.RemoveAtIndex(index);
            foreach(var item in receiver.GetRegisteredSignals())Flag(item==signal);
        }

        public void Update()
        {
            if(phase>=64)return;
            director.time=(phase<32?phase:63-phase)*.0625;
            director.Evaluate();
            phase++;
            values.Add(rig.localPosition.x);
            values.Add(tip.localPosition.x);
            values.Add(tail.localPosition.x);
            values.Add(tip.localScale.y);
            values.Add(tail.localScale.y);
            if(phase==64)director.Stop();
        }
    }
}
