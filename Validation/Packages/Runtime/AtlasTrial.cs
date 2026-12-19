using System;
using TMPro;
using UnityEngine;
using UnityEngine.TextCore.LowLevel;

// Begin with an empty dynamic font. Extend it while its old pages are still
// referenced by both a world label and a canvas. Compare the mesh submitted
// for every character, including those on secondary materials.
public sealed class AtlasTrial : PackageTrial
{
    public Font source;
    public TMP_Text world, panel;
    TMP_FontAsset face;
    int frame, initial;

    void Describe(TMP_Text label, string text)
    {
        label.text=text;
        label.ForceMeshUpdate();
        var info=label.textInfo;
        var materials=label.fontSharedMaterials;
        int pages=face.atlasTextureCount;
        Check(pages>=2&&info.materialCount==pages,"page coverage");
        Check(info.characterCount==text.Length,"character count");
        Check(materials.Length>=pages,"material count");
        Record(pages);
        Record(info.materialCount);
        int total=0;
        for(int i=0;i<info.materialCount;i++){
            var data=info.meshInfo[i];
            Check(data.mesh&&data.vertexCount>=4,"missing submesh");
            total+=data.vertexCount;
            var xyz=data.mesh.vertices;
            var uv=data.mesh.uv;
            var colors=data.mesh.colors32;
            var order=data.mesh.triangles;
            Record(data.vertexCount);
            for(int j=0;j<info.characterCount;j++){
                var ch=info.characterInfo[j];
                if(ch.materialReferenceIndex!=i)continue;
                int page=ch.textElement.glyph.atlasIndex;
                Check(ch.isVisible&&ch.character==text[j],"visible character");
                Check(page>=0&&page<pages&&materials[i].mainTexture==face.atlasTextures[page],"glyph texture");
                int start=ch.vertexIndex;
                Check(start>=0&&start%4==0&&start+4<=data.vertexCount,"vertex range");
                Record(j);Record(i);Record(page);Record(start);
                for(int v=start;v<start+4;v++){
                    Record(xyz[v].x);Record(xyz[v].y);
                    Record(uv[v].x);Record(uv[v].y);
                }
                Record(colors[start].r);Record(colors[start].g);
                Record(colors[start].b);Record(colors[start].a);
                for(int k=0;k<6;k++)Record(order[start/4*6+k]);
            }
        }
        Check(total==4*text.Length,"missing or duplicate quads");
    }

    void Update()
    {
        if(complete)return;
        try{
            if(frame==0){
                face=TMP_FontAsset.CreateFontAsset(source,48,5,GlyphRenderMode.SDFAA,
                    128,128,AtlasPopulationMode.Dynamic,true);
                Check(face&&face.isMultiAtlasTexturesEnabled&&face.atlasTextureCount==1,"empty dynamic font");
                world.font=panel.font=face;
                world.fontSharedMaterial=panel.fontSharedMaterial=face.material;
            }
            if(frame==1){
                const string first="CDEFGHIJKLMNOPQRSTUV";
                Describe(world,first);
                Describe(panel,first);
                initial=face.atlasTextureCount;
            }
            if(frame==4){
                const string second="ABXYZ0123456789VUTSRQPONMLKJIHGFEDC";
                Describe(panel,second);
                Describe(world,second);
                Check(face.atlasTextureCount>initial,"new page");
                Finish();
            }
            frame++;
        }catch(Exception error){
            failure=error.Message;
            Finish();
        }
    }
}
