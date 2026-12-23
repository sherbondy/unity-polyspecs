#include "bake.hpp"
#include <Recast.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <limits>
#include <memory>
#include <vector>

namespace ps::navigation {
namespace {
constexpr int header=16, maxInput=65536, maxVolumes=2048;
constexpr int maxOutput=131072, maxTileCells=1024*1024;
constexpr int maxTotalCells=4*1024*1024;

bool integer(float n,int high) { return n>=0 && n<=high && std::floor(n)==n; }
unsigned char area(float n){return n==1?RC_NULL_AREA:static_cast<unsigned char>(n+1);}
struct Triangle {
    std::array<float,9> p;
    float low, high, left, right;
    unsigned char tag;
};
struct Scene {
    float cs,ch,slope;
    int radius,height,climb,tile,minSize,border;
    float low[3],high[3];
    int tiles[4],limits[4];
    std::int64_t work=0;
    bool spend(float sx,float sz){
        work+=(2+std::int64_t(std::max(0.f,sx)/cs))*(2+std::int64_t(std::max(0.f,sz)/cs));
        return work<=32000000;
    }
    std::vector<Triangle> geometry;
    std::vector<float> positions,indices,samples;
    int format=1;
    std::vector<float> volumes;

    int unpack(std::span<const std::uint8_t> bytes) {
        if (bytes.size()%4 || bytes.size()<4*header || bytes.size()>4*(header+10*maxInput+11*maxVolumes))
            return -1;
        std::vector<float> data(bytes.size()/4);
        std::memcpy(data.data(),bytes.data(),bytes.size());
        for(float n:data)if(!std::isfinite(n)||std::abs(n)>100000)return -2;
        if((data[0]!=1&&data[0]!=3&&data[0]!=4)||!integer(data[14],maxInput)||!integer(data[15],maxVolumes))return -3;
        int count=static_cast<int>(data[14]),modifiers=static_cast<int>(data[15]);
        if(int(data.size())!=header+count*10+modifiers*11)return -1;
        format=int(data[0]);
        cs=data[1];ch=.5f*cs;slope=data[4];
        if(cs<.005f||cs>32||data[2]<0||data[2]/cs>64||data[3]<=0||data[3]/ch>255||
           slope<0||slope>89||data[5]<0||data[5]>data[3]||data[6]<0||
           !integer(data[7],512)||data[7]<16)return -4;
        radius=int(std::ceil(data[2]/cs));
        height=std::max(1,int(std::ceil(data[3]/ch)));
        climb=int(std::floor(data[5]/ch+.0001f));
        tile=int(data[7]);border=radius+3;
        minSize=int(std::min<float>(data[6]/(cs*cs),maxTileCells));
        for(int i=0;i<3;i++){
            low[i]=data[8+i];high[i]=data[11+i];if(high[i]<=low[i])return -4;
        }
        if((high[1]-low[1])/ch>RC_SPAN_MAX_HEIGHT-8)return -5;
        // Round the requested region outwards once, in voxel coordinates.
        // The outermost tile may cover only a fraction of the full tile size.
        for(int i:{0,2}){
            limits[i]=int(std::floor(low[i]/cs));limits[i+1]=int(std::ceil(high[i]/cs));
            tiles[i]=int(std::floor(double(limits[i])/tile));
            tiles[i+1]=int(std::ceil(double(limits[i+1])/tile));
        }
        const std::int64_t nx=tiles[1]-tiles[0],nz=tiles[3]-tiles[2];
        const int side=tile+2*border;
        if(nx<=0||nz<=0||nx*nz>1024||side*side>maxTileCells||nx*nz*side*side>maxTotalCells||
            nx*nz*count>16000000)return -5;
        std::int64_t rasterWork=0;
        for(int i=0;i<count;i++){
            const float* row=data.data()+header+i*10;
            if(!integer(row[0],31))return -6;
            auto& t=geometry.emplace_back();
            t.tag=area(row[0]);
            std::copy_n(row+1,9,t.p.begin());
            auto& a=t.p;
            t.low=std::min({a[2],a[5],a[8]});t.high=std::max({a[2],a[5],a[8]});
            t.left=std::min({a[0],a[3],a[6]});t.right=std::max({a[0],a[3],a[6]});
            const float sx=std::max(0.f,std::min(t.right,high[0])-std::max(t.left,low[0]));
            const float sz=std::max(0.f,std::min(t.high,high[2])-std::max(t.low,low[2]));
            rasterWork+=(2+std::int64_t(sx/cs))*(2+std::int64_t(sz/cs));
            if(rasterWork>16000000)return -5;
        }
        const float* boxes=data.data()+header+10*count;
        for(int j=0;j<modifiers;j++){
            const float* b=boxes+11*j;
            if(!integer(b[0],31)||b[1]>b[2])return -6;
            volumes.insert(volumes.end(),b,b+11);
        }
        return 0;
    }

    int emit(const rcPolyMesh& mesh,const rcPolyMeshDetail* detail) {
        // Preserve the convex polygon's vertex fan. The portable layer
        // recovers shared spans between cells and separate neighbouring tiles.
        for(int i=0;i<mesh.npolys;i++){
            const auto* polygon=mesh.polys+i*2*mesh.nvp;
            const int offset=int(positions.size()/3);
            if(mesh.areas[i]<1||mesh.areas[i]>32)return -8;
            for(int j=0;j<mesh.nvp&&polygon[j]!=RC_MESH_NULL_IDX;j++){
                if(polygon[j]>=mesh.nverts)return -8;
                const auto* p=mesh.verts+polygon[j]*3;
                positions.push_back(mesh.bmin[0]+p[0]*cs);
                positions.push_back(mesh.bmin[1]+p[1]*ch);
                positions.push_back(mesh.bmin[2]+p[2]*cs);
                if(j<2)continue;
                if(indices.size()>=maxOutput*4)return -9;
                indices.push_back(float(offset));indices.push_back(float(offset+j-1));
                indices.push_back(float(offset+j));indices.push_back(float(mesh.areas[i]-1));
            }
            if(!detail)continue;
            const auto* desc=detail->meshes+i*4;
            const unsigned first=desc[0],points=desc[1],start=desc[2],count=desc[3];
            const unsigned corners=unsigned(positions.size()/3-offset);
            if(first+points>unsigned(detail->nverts)||start+count>unsigned(detail->ntris)||
               corners>points||points>255||count>255)return -8;
            // A flat polygon is already fully described by its fan. Detour
            // uses the polygon's original corners, then the extra vertices.
            if(corners==points){
                bool level=true;
                for(unsigned j=1;j<corners;j++)
                    if(positions[(offset+j)*3+1]!=positions[offset*3+1])level=false;
                if(level)continue;
            }
            if(samples.size()+count*10>maxOutput*10)return -9;
            for(unsigned j=0;j<count;j++){
                const auto* face=detail->tris+(start+j)*4;
                samples.push_back(float(offset));
                for(int k=0;k<3;k++){
                    if(face[k]>=points)return -8;
                    const auto* v=face[k]<corners?&positions[(offset+face[k])*3]:
                        detail->verts+(first+face[k])*3;
                    for(int axis=0;axis<3;axis++){
                        if(!std::isfinite(v[axis]))return -8;
                        samples.push_back(v[axis]);
                    }
                }
            }
        }
        return 0;
    }

    int buildTile(int x,int z) {
        const int left=std::max(limits[0],x*tile)-border,right=std::min(limits[1],(x+1)*tile)+border;
        const int nearZ=std::max(limits[2],z*tile)-border,farZ=std::min(limits[3],(z+1)*tile)+border;
        const int width=right-left,depth=farZ-nearZ;
        if(width<=2*border||depth<=2*border)return 0;
        const float lo[3]={left*cs,low[1],nearZ*cs};
        const float hi[3]={right*cs,high[1],farZ*cs};
        rcContext context(false);
        std::unique_ptr<rcHeightfield,decltype(&rcFreeHeightField)> field(rcAllocHeightfield(),rcFreeHeightField);
        if(!field||!rcCreateHeightfield(&context,*field,width,depth,lo,hi,cs,ch))return -7;
        const float slopeLimit=std::cos(slope*.01745329251994329577f);
        int inserted=0;
        for(const auto& t:geometry){
            if(t.high<lo[2]||t.low>hi[2]||t.right<lo[0]||t.left>hi[0])continue;
            const auto* a=t.p.data();
            float u[3],v[3],normal[3];
            rcVsub(u,a+3,a);rcVsub(v,a+6,a);rcVcross(normal,u,v);
            const float distance=rcVdot(normal,normal);
            if(distance<=1.e-16f)continue;
            const auto tag=normal[1]>slopeLimit*std::sqrt(distance)?t.tag:static_cast<unsigned char>(RC_NULL_AREA);
            if(!spend(std::min(t.right,hi[0])-std::max(t.left,lo[0]),
                      std::min(t.high,hi[2])-std::max(t.low,lo[2])))return -5;
            if(!rcRasterizeTriangle(&context,a,a+3,a+6,tag,*field,climb))return -7;
            inserted++;
        }
        if(!inserted)return 0;
        rcFilterLowHangingWalkableObstacles(&context,climb,*field);
        rcFilterLedgeSpans(&context,height,climb,*field);
        rcFilterWalkableLowHeightSpans(&context,height,*field);
        // Bound compact spans before allocating the heightfield and regions.
        int spans=0;
        for(int i=0;i<width*depth;i++){
            int count=0;
            for(const auto* span=field->spans[i];span;span=span->next){
                if(span->area==RC_NULL_AREA)continue;
                if(++count>RC_NOT_CONNECTED||++spans>maxTileCells)return -5;
            }
        }
        if(spans==0)return 0;
        rcCompactHeightfield compact;
        if(!rcBuildCompactHeightfield(&context,height,climb,*field,compact))return -7;
        field.reset();
        if(radius&&!rcErodeWalkableArea(&context,radius,compact))return -7;
        for(size_t i=0;i<volumes.size();i+=11){
            auto* b=volumes.data()+i;
            float polygon[12];
            float x0=hi[0],z0=hi[2],x1=lo[0],z1=lo[2];
            for(int k=0;k<4;k++){
                const float px=b[3+2*k],pz=b[4+2*k];
                x0=std::min(x0,px);x1=std::max(x1,px);
                z0=std::min(z0,pz);z1=std::max(z1,pz);
                polygon[3*k]=px;polygon[3*k+1]=0;polygon[3*k+2]=pz;
            }
            const float sx=std::min(x1,hi[0])-std::max(x0,lo[0]);
            const float sz=std::min(z1,hi[2])-std::max(z0,lo[2]);
            if(sx<=0||sz<=0)continue;
            if(!spend(sx,sz))return -5;
            rcMarkConvexPolyArea(&context,polygon,4,b[1],b[2],area(b[0]),compact);
        }
        if(std::min(width,depth)<=2*border+2){
            // A one-voxel border strip has no interior watershed seed.
            if(!rcBuildRegionsMonotone(&context,compact,border,minSize,400))return -7;
        }else if(!rcBuildDistanceField(&context,compact)||
                 !rcBuildRegions(&context,compact,border,minSize,400))return -7;
        rcContourSet contours;
        if(!rcBuildContours(&context,compact,1.3f,0,contours,0))return -7;
        if(!contours.nconts)return 0;
        rcPolyMesh mesh;
        if(!rcBuildPolyMesh(&context,contours,6,mesh))return -7;
        if(format==1||!mesh.npolys)return emit(mesh,nullptr);
        // Detail triangles refine the projected height. They never split a
        // walkable polygon or change the topology passed to the pathfinder.
        if(mesh.npolys>maxOutput-int(indices.size()/4))return -9;
        rcPolyMeshDetail detail;
        const float spacing=cs*(format==4?2.f:6.f);
        if(!rcBuildPolyMeshDetail(&context,mesh,compact,spacing,ch,detail)||
           detail.nmeshes!=mesh.npolys)return -7;
        return emit(mesh,&detail);
    }
};
}
int bake(std::span<const std::uint8_t> source,std::span<std::uint8_t> dest) {
    Scene scene{};
    if(auto error=scene.unpack(source))return error;
    for(int z=scene.tiles[2];z<scene.tiles[3];z++)for(int x=scene.tiles[0];x<scene.tiles[1];x++)
        if(auto error=scene.buildTile(x,z))return error;
    const int count=3+int(scene.positions.size()+scene.indices.size()+scene.samples.size());
    if(dest.size()<count*4u)return count;
    float info[3]={float(scene.format),float(scene.positions.size()/3),float(scene.indices.size()/4)};
    auto p=dest.data();
    std::memcpy(p,info,sizeof(info));p+=sizeof(info);
    for(const auto& data:{&scene.positions,&scene.indices,&scene.samples}){
        if(!data->empty())std::memcpy(p,data->data(),data->size()*4);
        p+=data->size()*4;
    }
    return count;
}
}
