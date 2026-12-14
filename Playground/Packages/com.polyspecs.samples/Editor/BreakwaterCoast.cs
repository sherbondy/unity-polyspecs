using UnityEditor;
using UnityEngine;

namespace PolySpecs.Arcade.Editor
{
    public static partial class ArcadeBuilder
    {
        static void CoastalBanks(Transform root,Breakwater game,HarborArt art)
        {
            var grid=new TerrainData{name="Channel",heightmapResolution=33,size=new Vector3(1.92f,.32f,1.08f),
                alphamapResolution=32,baseMapResolution=64};
            AssetDatabase.CreateAsset(grid,dir+"/Channel.asset");
            float Island(float x,float z,float cx,float cz,float rx,float rz)
            {
                float u=(x-cx)/rx,w=(z-cz)/rz;
                return Mathf.Clamp01((1-u*u-w*w)*1.53f);
            }
            float Shore(float x,float z)
            {
                float edge=Island(x,z,-.64f,.35f,.355f,.195f);
                edge=Mathf.Max(edge,Island(x,z,.683f,.366f,.326f,.207f));
                edge=Mathf.Max(edge,Island(x,z,-.778f,-.364f,.241f,.15f)*.93f);
                edge=Mathf.Max(edge,Island(x,z,.796f,-.374f,.226f,.13f)*.95f);
                return Mathf.Min(1,.04f+edge*(.69f+.031f*Mathf.Sin(x*31+z*17)));
            }
            var h=new float[33,33];
            for(int z=0;z<=32;z++)for(int x=0;x<=32;x++)h[z,x]=Shore((x-16)*.06f,(z-16)*.03375f);
            grid.SetHeights(0,0,h);
            Breakwater.Sculpt(grid,new float[9,19],new[]{1f,1,0});
            var sand=C("FFD479");var dune=C("FFAC54");var grass=C("9EE65F");var green=C("49BF75");
            Texture2D pigment=new Texture2D(128,96,TextureFormat.RGBA32,false){wrapMode=TextureWrapMode.Clamp,name="Coast"};
            for(int z=0;z<pigment.height;z++)for(int x=0;x<pigment.width;x++){
                float u=(x+.5f)/pigment.width,w=(z+.5f)/pigment.height;
                float px=(u-.5f)*1.92f,pz=(w-.5f)*1.08f;
                float edge=Shore(px,pz);
                var c=edge>.68f?green:edge>.53f?grass:sand;
                if(Mathf.Abs(pz)<.165f){
                    float radius=Island(px,pz,Mathf.Round(px/.36f)*.36f,0,.16f,.132f);
                    if(radius>.9f)c=dune;
                }
                if((x*7+z*17)%33==0)c=Color.Lerp(c,Color.white,.21f);
                pigment.SetPixel(x,z,c);
            }
            pigment.Apply();
            AssetDatabase.CreateAsset(pigment,dir+"/Coast.asset");
            var layer=new TerrainLayer{name="Estuary",diffuseTexture=pigment,tileSize=new Vector2(1.92f,1.08f)};
            AssetDatabase.CreateAsset(layer,dir+"/Estuary.terrainlayer");
            grid.terrainLayers=new[]{layer};
            var weights=new float[32,32,1];
            for(int z=0;z<32;z++)for(int x=0;x<32;x++)weights[z,x,0]=1;
            grid.SetAlphamaps(0,0,weights);
            var tile=Terrain.CreateTerrainGameObject(grid);tile.name="Estuary";
            tile.transform.SetParent(root,false);tile.transform.localPosition=new Vector3(-.96f,-.24f,-.54f);
            var field=game.shore=tile.GetComponent<Terrain>();
            field.drawTreesAndFoliage=false;field.heightmapPixelError=1;field.allowAutoConnect=false;
            game.seabed=tile.GetComponent<TerrainCollider>();
            var sea=Breakwater.Sea;
            art.Block("122C45",0,-.27f,0,2.06f,.151f,1.218f,.07f);
            art.Block("F2BE63",0,-.203f,0,2.063f,.026f,1.224f,.072f);
            art.Block("286779",0,-.183f,0,2.04f,.027f,1.207f,.069f);
            art.Block("4BBCC3",0,sea-.038f,0,1.98f,.071f,1.148f,.052f);
            art.Block("148EAD",0,sea-.005f,0,1.905f,.01f,1.077f,.04f);
            for(int i=0;i<104;i++){
                float x=-.921f+(i*197%109)/109f*1.83f,z=-.505f+(i*43%113)/113f*1.02f;
                if(Mathf.Abs(z)<.095f)continue;
                art.Block(i%5==0?"9DEAD9":"38B4BE",x,sea+.001f,z,.009f+i%5*.007f,.001f,.005f);
            }
            for(int i=-12;i<=12;i++)
                art.Block("9FE4D5",.058f*i,sea+.002f,0,.027f,.002f,.006f);
            for(int side=-1;side<=1;side+=2){
                for(int j=-4;j<=4;j++)
                    art.Block("DE9656",side*.837f,sea+.016f,j*.032f,.119f,.045f,.03f,.002f);
                for(int j=-1;j<=1;j+=2)for(int k=-1;k<=1;k+=2){
                    art.Round("553333",side*.837f+.052f*j,sea,k*.132f,.012f,.076f);
                    art.Round("FFCC8C",side*.837f+.052f*j,sea+.071f,k*.132f,.012f,.008f);
                }
            }
            void Fir(float x,float z,float height)
            {
                float y=tile.transform.position.y+field.SampleHeight(new Vector3(x,0,z));
                art.Round("783D26",x,y-.013f,z,.013f,.063f,1,6);
                art.Round("17675F",x,y+.023f,z,height*.35f,height*.7f,.1f,7);
                art.Round("32AC7F",x,y+height*.45f,z,height*.278f,height*.67f,.05f,7);
            }
            for(int i=0;i<6;i++){
                Fir(-.836f+i*.028f,.328f+(i%3)*.043f,.086f+.036f*(i%3));
                Fir(.706f+i*.024f,.399f-(i%2)*.085f,.09f+.026f*((i+1)%3));
            }
            Fir(-.85f,-.367f,.096f);Fir(-.755f,-.387f,.071f);Fir(.813f,-.38f,.093f);
            // Harbor office and its striped awning.
            art.Block("FEC269",.596f,.048f,.351f,.201f,.164f,.129f,.009f);
            art.Block("E54B34",.596f,.136f,.351f,.226f,.031f,.156f,.009f);
            for(int i=0;i<3;i++){
                float x=.53f+i*.066f;
                art.Block("FFE9AA",x,.07f,.284f,.042f,.052f,.01f);
                art.Block("173C55",x,.07f,.275f,.033f,.042f,.012f);
            }
            for(int i=0;i<9;i++)art.Block(i%2==0?"F75236":"FFF1BA",.502f+i*.023f,.109f,.268f,.023f,.018f,.047f);
            // Stripes taper with the lighthouse.
            float lx=-.562f,lz=.354f;
            for(int j=0;j<4;j++)art.Round(j%2==0?"FFF5D8":"FF5035",lx,-.027f+j*.071f,lz,.084f-.008f*j,.071f,.902f,12);
            art.Round("173448",lx,.25f,lz,.078f,.02f,1,12);
            art.Round("FFE27F",lx,.267f,lz,.048f,.067f,1,10);
            art.Round("FB4734",lx,.334f,lz,.076f,.052f,.11f);
            art.Round("F9A04A",lx,.384f,lz,.011f,.043f);
            art.Make(root,"Breakwater quay");
            art.Block("FFF8CF",0,0,0,.134f,.02f,.016f);
            game.lightHouse=art.Make(root,"Beacon",lx,.296f,lz);
            Tug(root,game,art);
        }
    }
}
