using System;
using System.Linq;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;
using static PolySpecs.Editor.Format;

namespace PolySpecs.Editor
{
    internal sealed partial class SceneCompiler
    {
        // Unity serializes the private backing fields of these public data
        // classes. Export the public representation used by the bindings.
        JObject ChoiceValue(object dataValue,string path,int depth)
        {
            if(dataValue is not (Dropdown.OptionData or Dropdown.OptionDataList or SpriteState or ColorBlock or AnimationTriggers or Navigation))return null;
            var fields=new JObject{{"$type",TypeKey(dataValue.GetType())}};
            if(dataValue.GetType().IsValueType)fields["$struct"]=true;
            void Add(string name,object value)=>fields[name]=Value(value,path+"."+name,depth+1);
            switch(dataValue){
                case Dropdown.OptionData row:
                    Add("text",row.text);Add("image",row.image);break;
                case Dropdown.OptionDataList rows:Add("options",rows.options);break;
                case SpriteState sprite:
                    Add("highlightedSprite",sprite.highlightedSprite);Add("pressedSprite",sprite.pressedSprite);
                    Add("selectedSprite",sprite.selectedSprite);Add("disabledSprite",sprite.disabledSprite);break;
                case ColorBlock colors:
                    Add("normalColor",colors.normalColor);Add("highlightedColor",colors.highlightedColor);
                    Add("pressedColor",colors.pressedColor);Add("selectedColor",colors.selectedColor);
                    Add("disabledColor",colors.disabledColor);Add("colorMultiplier",colors.colorMultiplier);
                    Add("fadeDuration",colors.fadeDuration);break;
                case AnimationTriggers triggers:
                    Add("normalTrigger",triggers.normalTrigger);Add("highlightedTrigger",triggers.highlightedTrigger);
                    Add("pressedTrigger",triggers.pressedTrigger);Add("selectedTrigger",triggers.selectedTrigger);
                    Add("disabledTrigger",triggers.disabledTrigger);break;
                case Navigation nav:
                    Add("mode",nav.mode);Add("wrapAround",nav.wrapAround);
                    Add("selectOnLeft",nav.selectOnLeft);Add("selectOnRight",nav.selectOnRight);
                    Add("selectOnUp",nav.selectOnUp);Add("selectOnDown",nav.selectOnDown);break;
            }
            return fields;
        }

        JToken Option(string text,Sprite sprite,Color? tint)
        {
            var option=new JObject{{"text",text}};
            if(sprite)option["sprite"]=assets.SpriteId(sprite);
            if(tint.HasValue&&tint.Value!=Color.white)option["color"]=V(tint.Value);
            return option;
        }

        void Choices(JObject control,RectTransform template,Image caption,Graphic label,Image icon,
            float speed,IEnumerable<JToken> rows)
        {
            data["choices"]=true;data["layout"]=true;data["canvasApi"]=true;
            control["options"]=new JArray(rows);
            control["fadeSpeed"]=speed;
            if(template){
                control["template"]=Id(template);
                var toggle=template.GetComponentInChildren<Toggle>(true);
                if(toggle&&toggle.transform!=template)control["item"]=Id(toggle.transform);
            }
            if(caption)control["captionImage"]=Id(caption.transform);
            if(label)control["itemText"]=Id(label.transform);
            if(icon)control["itemImage"]=Id(icon.transform);
        }

        // Preserve inactive transition settings too. Scripts can change
        // modes and expect to recover the colors, swaps and trigger names
        // the designer entered in the Inspector.
        void CaptureTransition(JObject control,Selectable s)
        {
            var mode=s.transition;
            if(mode!=Selectable.Transition.ColorTint)control["transition"]=(int)mode;
            var colors=s.colors;
            if(mode==Selectable.Transition.ColorTint||!colors.Equals(ColorBlock.defaultColorBlock)){
                if(colors.colorMultiplier!=1)control["multiplier"]=colors.colorMultiplier;
                control["fade"]=colors.fadeDuration;
                var tints=new[]{colors.normalColor,colors.highlightedColor,colors.pressedColor,colors.disabledColor,colors.selectedColor};
                control["colors"]=new JArray(tints.Select(t=>V(t*colors.colorMultiplier)));
                if(colors.colorMultiplier==0)control["unscaled"]=new JArray(tints.Select(t=>V(t)));
            }
            var swaps=s.spriteState;
            if(swaps.highlightedSprite||swaps.pressedSprite||swaps.disabledSprite||swaps.selectedSprite){
                control["swaps"]=new JArray(-1,assets.SpriteId(swaps.highlightedSprite),assets.SpriteId(swaps.pressedSprite),
                    assets.SpriteId(swaps.disabledSprite),assets.SpriteId(swaps.selectedSprite));
            }
            var animation=s.animationTriggers;
            if(animation!=null&&(mode==Selectable.Transition.Animation||animation.normalTrigger!="Normal"||
                animation.highlightedTrigger!="Highlighted"||animation.pressedTrigger!="Pressed"||
                animation.disabledTrigger!="Disabled"||animation.selectedTrigger!="Selected")){
                control["triggers"]=new JArray(animation.normalTrigger,animation.highlightedTrigger,animation.pressedTrigger,
                    animation.disabledTrigger,animation.selectedTrigger);
            }
        }

        // Record the sprite reference and dimensions separately from the
        // initial Unity mesh. Only a later change of frame or shape needs
        // a new vertex stream on the target.
        void CaptureImages(JArray nodes)
        {
            var targets=new HashSet<int>();
            if(data["clipLibrary"] is JArray library){
                var paths=library.SelectMany(c=>c["tracks"]?.Children()??Enumerable.Empty<JToken>())
                    .Where(t=>(string)t["key"]=="imageSprite"||(string)t["key"]=="imageFill")
                    .Select(t=>(string)t["path"]).Where(p=>p!=null).Distinct(StringComparer.Ordinal).ToArray();
                if(paths.Length>0)foreach(var obj in animationRoots)foreach(string path in paths){
                    var target=string.IsNullOrEmpty(path)?obj.transform:obj.transform.Find(path);
                    if(target)targets.Add(Id(target));
                }
            }
            foreach(var track in nodes.SelectMany(n=>n["animator"]?["clips"]?.Children()??Enumerable.Empty<JToken>())
                .SelectMany(c=>c["tracks"]?.Children()??Enumerable.Empty<JToken>())){
                if((string)track["key"]=="imageSprite"||(string)track["key"]=="imageFill")targets.Add((int)track["id"]);
            }
            foreach(var n in nodes){
                if(n["ui"]?["control"] is not JObject control)continue;
                if(control["options"]!=null){
                    if(control["captionImage"]!=null)targets.Add((int)control["captionImage"]);
                    if(control["itemImage"]!=null)targets.Add((int)control["itemImage"]);
                }
                if((int?)control["transition"]==2||control["swaps"]!=null)
                    targets.Add((int)control["target"]);
            }
            if(program.Contains("Dropdown+Option")||program.Contains("\"UI.ToggleGroup\"")){data["ui"]=true;data["choices"]=true;}
            if(program.Contains("\"UI.SpriteState\"")||program.Contains("\"UI.AnimationTriggers\"")||program.Contains("\"UI.ColorBlock\""))
                data["ui"]=true;
            bool referenced=live||program.Contains("Dropdown+OptionData")||program.Contains("set_captionImage")||
                program.Contains("set_itemImage")||program.Contains("\"UI.Image\"")||program.Contains("\"UI.RawImage\"")||
                program.Contains("\"UI.SpriteState\"")||program.Contains("\"get_mainTexture\"")||
                program.Contains("\"SetNativeSize\"")||program.Contains("\"set_transition\"")||
                program.Contains("\"set_image\"")||program.Contains("\"set_targetGraphic\"");
            // A read of the threshold alone doesn't require storing any pixels.
            bool threshold=program.Contains("\"set_alphaHitTestMinimumThreshold\"");
            bool assign=program.Contains("\"set_sprite\"")||program.Contains("\"set_overrideSprite\"")||
                program.Contains("\"set_spriteState\"")||program.Contains("\"set_options\"")||
                program.Contains("\"AddOptions\"")||program.Contains("\"set_targetGraphic\"")||
                program.Contains("\"set_image\"")||program.Contains("\"set_itemImage\"")||
                program.Contains("\"set_captionImage\"");
            bool otherSprites=false;
            var alpha=new HashSet<Texture2D>();
            bool shapes=false;
            if(live)foreach(var t in objects)if(t.TryGetComponent<Selectable>(out var selectable)&&
                selectable.transition==Selectable.Transition.SpriteSwap){
                var swaps=selectable.spriteState;
                assets.SpriteId(swaps.highlightedSprite);assets.SpriteId(swaps.pressedSprite);
                assets.SpriteId(swaps.selectedSprite);assets.SpriteId(swaps.disabledSprite);
            }
            for(int i=0;i<nodes.Count;i++){
                var node=nodes[i];
                if(node["ui"] is not JObject ui)continue;
                if((string)node["kind"]=="UI.RawImage"){
                    if(referenced)data["pictures"]=true;
                    continue;
                }
                if((string)node["kind"]!="UI.Image"||!objects[i].TryGetComponent<Image>(out var image))continue;
                var active=image.overrideSprite;
                bool padded=active&&UnityEngine.Sprites.DataUtility.GetPadding(active)!=Vector4.zero;
                bool changing=referenced||padded||ui["effects"]!=null||ui["mask"]?["stencil"]!=null||image.type!=Image.Type.Simple||image.preserveAspect||
                    image.useSpriteMesh||image.alphaHitTestMinimumThreshold>0||targets.Contains((int)node["id"])||image.overrideSprite!=image.sprite;
                if(!changing)continue;
                data["pictures"]=true;shapes=true;
                ui["sprite"]=assets.SpriteId(image.sprite);
                if(active!=image.sprite)ui["overrideSprite"]=assets.SpriteId(active);
                ui["shape"]=(int)image.type;
                if(ui["effects"]!=null||padded&&image.type==Image.Type.Simple)ui["rebuild"]=true;
                if(image.preserveAspect)ui["aspect"]=true;
                if(image.useSpriteMesh)ui["spriteMesh"]=true;
                if(!image.fillCenter)ui["fillCenter"]=false;
                if(!image.fillClockwise)ui["clockwise"]=false;
                if(image.pixelsPerUnitMultiplier!=1)ui["multiplier"]=image.pixelsPerUnitMultiplier;
                if(image.type!=Image.Type.Filled){
                    if(image.fillMethod!=Image.FillMethod.Radial360)ui["fillMethod"]=(int)image.fillMethod;
                    if(image.fillOrigin!=0)ui["fillOrigin"]=image.fillOrigin;
                }
                if(image.alphaHitTestMinimumThreshold>0){
                    data["alphaHits"]=true;
                    ui["alphaThreshold"]=image.alphaHitTestMinimumThreshold;
                }
                if(threshold||image.alphaHitTestMinimumThreshold>0){
                    if(active&&active.texture)alpha.Add(active.texture);
                    if(image.sprite&&image.sprite.texture)alpha.Add(image.sprite.texture);
                    otherSprites|=assign||targets.Contains((int)node["id"]);
                }
            }
            // Built-in textures keep Unity's object identity and dimensions.
            // A graphic with a null sprite still has a white mainTexture.
            void Builtin(string key,Texture2D image,bool needed=false){
                if(!needed&&!program.Contains("\"get_"+key+"\""))return;
                if(data["builtins"]==null)data["builtins"]=new JObject();
                data["builtins"][key]=assets.TextureId(image);
            }
            bool white=(data["pictures"]!=null||data["graphicMeshes"]!=null)&&(program.Contains("\"get_mainTexture\"")||program.Contains("\"SetNativeSize\""));
            Builtin("whiteTexture",Texture2D.whiteTexture,white);
            Builtin("blackTexture",Texture2D.blackTexture);
            Builtin("grayTexture",Texture2D.grayTexture);
            Builtin("normalTexture",Texture2D.normalTexture);
            Builtin("redTexture",Texture2D.redTexture);
            Builtin("linearGrayTexture",Texture2D.linearGrayTexture);
            if(data["pictures"]==null)return;
            if(program.Contains("IsRaycastLocationValid")){data["canvasApi"]=true;data["layout"]=true;}
            if(program.Contains("SetNativeSize"))data["layout"]=true;
            if(shapes||assets.sprites.Count>0)assets.SpriteRects(true);
            if(threshold) data["alphaHits"]=true;
            if(data["alphaHits"]==null)return;
            // Sprite swaps are permitted during play. Include available CPU
            // alpha for their atlases without retaining a second RGB image.
            if(otherSprites)foreach(var sprite in assets.spriteCache.Keys)
                if(sprite&&sprite.texture&&sprite.texture.isReadable)alpha.Add(sprite.texture);
            foreach(var texture in alpha)assets.PrepareAlpha(texture);
        }
    }

    internal sealed partial class AssetCompiler
    {
        internal void PrepareAlpha(Texture2D image)
        {
            var id=TextureId(image);
            var info=textureInfo[id];
            if(info==null||info["alpha"]!=null)return;
            if(!image.isReadable||(long)image.width*image.height>16777216){
                report.Warn("PS232",image.name,"Alpha hit testing needs a readable sprite texture of at most 16 megapixels. Using rectangular input.");
                return;
            }
            try{
                var colors=image.GetPixels32(0);
                var bytes=new byte[colors.Length];
                for(int i=0;i<bytes.Length;i++)bytes[i]=colors[i].a;
                if(bytes.Length==0||bytes.All(b=>b==255))return;
                // Encode uniform stretches compactly without expanding a
                // photograph or a noisy mask beyond its raw alpha size.
                var run=new List<byte>();
                for(int at=0;at<bytes.Length&&run.Count<bytes.Length;){
                    byte a=bytes[at];int end=at+1;
                    while(end<bytes.Length&&end-at<255&&bytes[end]==a)end++;
                    run.Add((byte)(end-at));run.Add(a);at=end;
                }
                bool packed=run.Count<bytes.Length;
                var raw=packed?run.ToArray():bytes;
                info["alpha"]=Convert.ToBase64String(raw);
                if(packed)info["packedAlpha"]=true;
                report.assets["alpha/"+image.name+"/"+id.Substring(0,8)]=raw.Length;
            }catch(UnityException error){
                report.Warn("PS232",image.name,"Alpha hit testing needs a readable texture. Using rectangular input. "+error.Message);
            }
        }
    }
}
