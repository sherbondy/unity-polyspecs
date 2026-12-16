// CPU Cloth support. Unity meters and handedness are preserved throughout
// the solver. Only the Lens mesh upload changes the handedness.
#include "solver.hpp"
#include <NvCloth/Callbacks.h>
#include <NvCloth/Factory.h>
#include <NvCloth/Cloth.h>
#include <NvCloth/Solver.h>
#include <NvCloth/Fabric.h>
#include <NvCloth/PhaseConfig.h>
#include <NvClothExt/ClothFabricCooker.h>
#include <NvClothExt/ClothMeshDesc.h>
#include <foundation/PxAllocatorCallback.h>
#include <foundation/PxErrorCallback.h>
#include <foundation/PxQuat.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <map>
#include <vector>

namespace ps::cloth {
namespace {
using namespace nv::cloth;
using V3=physx::PxVec3;
using V4=physx::PxVec4;
using Q=physx::PxQuat;
using Index=std::uint32_t;
using std::vector;

constexpr Index maxPerMesh=16384,maxScene=32768,maxGarments=64,maxId=16777215;
constexpr Index maxBones=255,maxShapes=32,maxWeights=256;
constexpr int malformed=-1,unknown=-2,budget=-3,badMesh=-4,outputTooSmall=-5,simulationFailed=-6;
thread_local bool solverError=false;
struct Callbacks final:physx::PxAllocatorCallback,physx::PxErrorCallback,PxAssertHandler{
    void* allocate(size_t size,const char*,const char*,int)override{
        void* p=nullptr;
        if(posix_memalign(&p,16,std::max(size,size_t(16))))solverError=true;
        return p;
    }
    void deallocate(void* p)override{std::free(p);}
    void reportError(physx::PxErrorCode::Enum code,const char*,const char*,int)override{
        using E=physx::PxErrorCode;
        if(code!=E::eDEBUG_INFO&&code!=E::eDEBUG_WARNING)solverError=true;
    }
    void operator()(const char*,const char*,int,bool&)override{solverError=true;}
    Callbacks(){InitializeNvCloth(this,this,this,nullptr);}
};
struct DisposeFactory{void operator()(Factory* f)const{NvClothDestroyFactory(f);}};
struct DisposeFabric{void operator()(Fabric* f)const{f->decRefCount();}};
template<class T> Range<const T> span(const vector<T>& v){
    return v.empty()?Range<const T>{}:Range<const T>(v.data(),v.data()+v.size());
}

// Check every integer before converting to an array length or index.
// memcpy also supports unaligned host buffers.
struct Cursor{
    std::span<const uint8_t> data;
    bool valid=true;
    float number(float lo=-1.e6f,float hi=1.e6f){
        if(!valid||data.size()<4){valid=false;return 0;}
        float v;
        std::memcpy(&v,data.data(),4);
        data=data.subspan(4);
        if(!std::isfinite(v)||v<lo||v>hi){valid=false;return 0;}
        return v;
    }
    Index count(Index hi,Index lo=0){
        float n=number(float(lo),float(hi));
        if(n!=std::floor(n)){valid=false;return 0;}
        return Index(n);
    }
    V3 point(){return V3{number(),number(),number()};}
    V4 row(){return V4{number(),number(),number(),number()};}
    float unit(){return number(0,1);}
    bool complete()const{return valid&&data.empty();}
};
struct Skin{
    V3 point,normal;
    std::array<Index,4> joints{};
    std::array<float,4> weights{};
};
struct Matrix{
    V4 x,y,z;
    V3 times(const V4& v)const{return V3{x.dot(v),y.dot(v),z.dot(v)};}
};
struct Limit{float radius,offset;};
struct Config{
    vector<Limit> limits;
    vector<Index> selected,virtualIndices;
    vector<V3> virtualWeights;
    bool separation=false;
    bool read(Cursor& r,Index n,const vector<Index>& triangles){
        const Index count=r.count(n),triples=r.count(n*16),weights=r.count(maxWeights);
        const bool centroids=r.count(1);
        if(!r.valid||(triples&&!weights))return false;
        limits.resize(n);
        for(auto& limit:limits){
            limit.radius=r.number(0,3.402823466e38F);
            limit.offset=r.number(-1.e6f,3.402823466e38F);
            if(limit.offset<1.e6f)separation=true;
        }
        vector<bool> marked(n);
        selected.resize(count);
        for(auto& index:selected){
            index=r.count(n-1);
            if(!r.valid||marked[index])return false;
            marked[index]=true;
        }
        virtualWeights.resize(weights);
        for(auto& w:virtualWeights){
            w=r.point();
            if(!r.valid||w.x<0||w.y<0||w.z<0||std::abs(w.x+w.y+w.z-1)>1.e-3f)return false;
        }
        if(triples){
            virtualIndices.resize(triples*4);
            for(Index j=0;j<triples;j++){
                auto* t=&virtualIndices[4*j];
                for(int k=0;k<3;k++)t[k]=r.count(n-1);
                t[3]=r.count(weights-1);
                if(!r.valid||t[0]==t[1]||t[0]==t[2]||t[1]==t[2])return false;
            }
        }else if(centroids){
            // The default automatic layout places one centroid on each
            // simulation triangle even when the explicit index list is empty.
            virtualWeights.assign(1,V3(1.f/3.f));
            virtualIndices.reserve(triangles.size()/3*4);
            for(size_t i=0;i<triangles.size();i+=3)
                virtualIndices.insert(virtualIndices.end(),{triangles[i],triangles[i+1],triangles[i+2],0});
        }
        return r.valid;
    }
};
struct Frame{
    Index id=0,flags=0;
    float frequency,stiffness,stretch,bend,damping,friction,mass;
    float velocity,inertia,sleep,distance,repulsion,blend;
    V3 position,acceleration,random;
    Q rotation;
    vector<V4> spheres;
    vector<Index> links;
    vector<Matrix> bones;
    void matrices(Cursor& r,Index count){
        bones.resize(count);
        for(auto& b:bones)b=Matrix{r.row(),r.row(),r.row()};
    }
    bool read(Cursor& r,Index boneCount){
        flags=r.count(63);
        frequency=r.number(.01f,1000);
        stiffness=r.number(0,1000);
        stretch=r.unit();bend=r.unit();damping=r.unit();friction=r.unit();mass=r.number(0,1000);
        velocity=r.number(-1000,1000);inertia=r.number(-1000,1000);sleep=r.number(0,1000);distance=r.number(0,100);
        repulsion=r.unit();blend=r.unit();
        position=r.point();
        rotation=Q{r.number(),r.number(),r.number(),r.number()};
        if(!r.valid||std::abs(rotation.magnitudeSquared()-1)>1.e-3f)return false;
        rotation.normalize();
        acceleration=r.point();
        random=r.point();
        auto ns=r.count(maxShapes),nc=r.count(maxShapes);
        if(!r.valid||(ns<2&&nc))return false;
        spheres.resize(ns);links.resize(nc*2);
        for(auto& s:spheres)s=V4{r.point(),r.number(0,1.e5f)};
        for(Index i=0;i<links.size();i+=2){
            links[i]=r.count(ns-1);links[i+1]=r.count(ns-1);
            if(!r.valid||links[i]==links[i+1])return false;
        }
        matrices(r,boneCount);
        return r.valid;
    }
};

struct Sheet{
    vector<Skin> vertices;
    vector<Index> triangles,links;
    vector<V3> normals,posed,posedNormals;
    vector<int32_t> types;
    vector<PhaseConfig> phases;
    Config config;
    std::unique_ptr<Fabric,DisposeFabric> fabric;
    std::unique_ptr<Cloth> body;
    Index count=0,boneCount=0;
    bool active=false,first=true;
    float bend=-1,stretch=-1,extent=0;
    Index seed=1;
    float noise(){
        seed^=seed<<13;seed^=seed>>17;seed^=seed<<5;
        return float(seed>>8)*(2.f/16777216.f)-1.f;
    }
    bool load(Cursor& r){
        count=r.count(maxPerMesh,3);
        Index faces=r.count(count*4,1);
        boneCount=r.count(maxBones);
        if(!r.valid)return false;
        vertices.resize(count);
        normals.resize(count);posed.resize(count);posedNormals.resize(count);
        triangles.resize(faces*3);
        for(auto& v:vertices){
            v.point=r.point();v.normal=r.point();
            if(!r.valid)return false;
            if(!boneCount)continue;
            float total=0;
            for(int i=0;i<4;i++){
                v.joints[i]=r.count(boneCount-1);
                v.weights[i]=r.unit();
                total+=v.weights[i];
            }
            if(!r.valid||std::abs(total-1)>1.e-3f)return false;
            for(auto& w:v.weights)w/=total;
        }
        vector<Index> incidence(count,0);
        for(auto& q:triangles){
            q=r.count(count-1);
            if(!r.valid||++incidence[q]>256)return false;
        }
        if(std::find(incidence.begin(),incidence.end(),0)!=incidence.end())return false;
        Frame f;
        f.matrices(r,boneCount);
        if(!r.valid||!skin(f))return false;
        for(size_t i=0;i<triangles.size();i+=3){
            V3 a=posed[triangles[i]],b=posed[triangles[i+1]],c=posed[triangles[i+2]];
            if((b-a).cross(c-a).magnitudeSquared()<1.e-22f)return false;
        }
        V3 lo=posed.front(),hi=lo;
        for(const auto& point:posed){lo=lo.minimum(point);hi=hi.maximum(point);}
        extent=.5f*(hi-lo).magnitude();
        return config.read(r,count,triangles);
    }
    bool skin(const Frame& f){
        for(Index i=0;i<count;i++){
            const Skin& v=vertices[i];
            if(!boneCount){
                posed[i]=v.point;posedNormals[i]=v.normal.getNormalized();continue;
            }
            V3 p(0.f),n(0.f);
            for(int j=0;j<4;j++)if(v.weights[j]>0){
                const Matrix& m=f.bones[v.joints[j]];
                p+=m.times(V4(v.point,1))*v.weights[j];
                n+=m.times(V4(v.normal,0))*v.weights[j];
            }
            if(!p.isFinite()||p.magnitudeSquared()>1.e12f)return false;
            posed[i]=p;posedNormals[i]=n.getNormalized();
        }
        return true;
    }
    float mass(Index i)const{return config.limits[i].radius>0?1.f:0.f;}
    void configure(){
        Cloth& c=*body;
        auto cur=c.getCurrentParticles();
        auto prev=c.getPreviousParticles();
        for(Index i=0;i<count;i++)cur[i].w=prev[i].w=mass(i);
        c.setSelfCollisionIndices(span(config.selected));
        const auto& v=config.virtualIndices;
        if(v.empty())c.setVirtualParticles({},{});
        else{
            const auto* a=reinterpret_cast<const Index(*)[4]>(v.data());
            c.setVirtualParticles(Range<const Index[4]>(a,a+v.size()/4),span(config.virtualWeights));
        }
        if(!config.separation&&c.getNumSeparationConstraints())c.clearSeparationConstraints();
        c.wakeUp();
    }
    bool cook(Factory& factory){
        // Limits live in the per-instance constraints. Editing a painted pin
        // must not recook the shared topology or zero neighboring velocities.
        vector<float> inverse(count,1);
        ClothMeshDesc d;
        d.points.data=posed.data();d.points.stride=sizeof(V3);d.points.count=count;
        d.invMasses.data=inverse.data();d.invMasses.stride=sizeof(float);d.invMasses.count=count;
        d.triangles.data=triangles.data();d.triangles.stride=3*sizeof(Index);d.triangles.count=Index(triangles.size()/3);
        if(!d.isValid())return false;
        Vector<int32_t>::Type layout;
        fabric.reset(NvClothCookFabricFromMesh(&factory,d,V3(0,-1,0),&layout,true));
        if(!fabric||layout.empty()||layout.size()>65535||solverError)return false;
        types.assign(layout.begin(),layout.end());
        for(size_t i=0;i<types.size();i++)phases.emplace_back(uint16_t(i));
        vector<V4> start;
        start.reserve(count);
        for(Index i=0;i<count;i++)start.emplace_back(posed[i],mass(i));
        body.reset(factory.createCloth(span(start),*fabric));
        if(!body||solverError)return false;
        body->setRestPositions(span(start));
        body->setUserData(this);
        configure();
        return !solverError;
    }
    void shapes(const Frame& f){
        Cloth& c=*body;
        // Capsule links index the sphere array. Clear links before shrinking
        // or changing the topology. Preserve moving endpoints for CCD.
        if(c.getNumSpheres()!=f.spheres.size()||links!=f.links){
            if(c.getNumCapsules())c.setCapsules({},0,c.getNumCapsules());
            c.setSpheres(span(f.spheres),0,c.getNumSpheres());
            links=f.links;
            if(!links.empty())c.setCapsules(span(links),0,0);
            c.clearInterpolation();
        }else if(!f.spheres.empty())c.setSpheres(span(f.spheres),0,c.getNumSpheres());
    }
    void prepare(const Frame& f,const V3& gravity){
        Cloth& c=*body;
        if(f.bend!=bend||f.stretch!=stretch){
            bend=f.bend;stretch=f.stretch;
            for(size_t i=0;i<types.size();i++){
                phases[i].mStiffness=types[i]==ClothFabricPhaseType::eBENDING?bend:
                    types[i]==ClothFabricPhaseType::eSHEARING?1.f:stretch;
            }
            c.setPhaseConfig(span(phases));
        }
        c.setSolverFrequency(f.frequency);
        c.setStiffnessFrequency(f.stiffness);
        c.setTetherConstraintStiffness((f.flags&2)?1.f:0.f);
        c.setDamping(V3(f.damping));
        c.setGravity((f.flags&1)?gravity:V3(0.f));
        c.setFriction(f.friction);
        c.setCollisionMassScale(f.mass);
        c.enableContinuousCollision(f.flags&4);
        c.setSleepThreshold(f.sleep);
        c.setTranslation(f.position);
        c.setRotation(f.rotation);
        // Unity 6.2 serializes worldVelocityScale. Its moving root
        // uses acceleration scale for inertia with no per-iteration drag.
        // Feeding velocity scale into drag integrates the motion twice.
        c.setLinearDrag(V3(0.f));
        c.setAngularDrag(V3(0.f));
        c.setLinearInertia(V3(f.inertia));
        c.setAngularInertia(V3(f.inertia));
        c.setCentrifugalInertia(V3(f.inertia));
        // Self contacts require painted particles. Inter-cloth contact
        // also uses the whole mesh if no particles are painted.
        c.setSelfCollisionDistance(config.selected.empty()?0.f:f.distance);
        c.setSelfCollisionStiffness(f.repulsion);
        if(first||(f.flags&16)){
            auto cur=c.getCurrentParticles();
            auto prev=c.getPreviousParticles();
            for(Index i=0;i<count;i++)cur[i]=prev[i]=V4(posed[i],mass(i));
        }
        if(first||(f.flags&24))c.clearInertia();
        shapes(f);
        auto motion=c.getMotionConstraints();
        auto forces=c.getParticleAccelerations();
        const V3 wind=f.rotation.rotateInv(f.acceleration);
        const bool turbulent=!f.random.isZero();
        for(Index i=0;i<count;i++){
            motion[i]=V4(posed[i],std::min(config.limits[i].radius,1.e6f));
            V3 a=wind;
            if(turbulent)a+=f.rotation.rotateInv(V3{noise()*f.random.x,noise()*f.random.y,noise()*f.random.z});
            forces[i]=V4(a,0);
        }
        if(config.separation){
            auto back=c.getSeparationConstraints();
            for(Index i=0;i<count;i++){
                const float d=config.limits[i].offset;
                // The painted distance is the signed gap to the near
                // surface. The sphere radius is the vertex motion limit.
                const float radius=std::min(extent,config.limits[i].radius);
                back[i]=d>=1.e6f||radius>=1.e6f||radius<=0.f
                    ?V4(posed[i],0.f):V4(posed[i]-posedNormals[i]*(radius+d),radius);
            }
        }
        if(first||(f.flags&24))c.clearInterpolation();
        first=false;
    }
    bool result(float blend,vector<float>& out){
        const auto cur=body->getCurrentParticles();
        const size_t start=out.size();
        out.resize(start+count*6);
        std::fill(normals.begin(),normals.end(),V3(0.f));
        for(Index i=0;i<count;i++){
            const V3 p=cur[i].getXYZ()*blend+posed[i]*(1.f-blend);
            if(!p.isFinite()||p.magnitudeSquared()>1.e12f)return false;
            posed[i]=p;
            const auto offset=start+3*i;
            out[offset]=p.x;out[offset+1]=p.y;out[offset+2]=p.z;
        }
        for(size_t k=0;k<triangles.size();k+=3){
            const Index a=triangles[k],b=triangles[k+1],c=triangles[k+2];
            // Unity Cloth accumulates unit face normals. Area weighting flips
            // the shading at highly stretched folds during capsule contact.
            V3 n=(posed[b]-posed[a]).cross(posed[c]-posed[a]).getNormalized();
            normals[a]+=n;normals[b]+=n;normals[c]+=n;
        }
        for(Index i=0;i<count;i++){
            const auto offset=start+3*(i+count);
            V3 n=normals[i].getNormalized();
            if(!n.isFinite())return false;
            if(n.isZero())n=posedNormals[i];
            out[offset]=n.x;out[offset+1]=n.y;out[offset+2]=n.z;
        }
        return true;
    }
};
bool collide(void* a,void* b){
    // The Unity Metal player and the CPU solver both interpret a missing
    // selection as the full mesh. A populated list restricts broad phase.
    return a&&b&&a!=b;
}
} // namespace

struct World::State{
    std::unique_ptr<Factory,DisposeFactory> factory;
    std::unique_ptr<Solver> solver;
    std::map<Index,std::unique_ptr<Sheet>> sheets;
    Index particles=0;
    vector<Frame> frames;
    vector<float> result;
    State(){
        static Callbacks callbacks;
        factory.reset(NvClothCreateFactoryCPU());
        if(factory)solver.reset(factory->createSolver());
        if(solver)solver->setInterCollisionFilter(&collide);
    }
    ~State(){clear();}
    void clear(){
        for(auto& [id,s]:sheets)if(s->active)solver->removeCloth(s->body.get());
        sheets.clear();
        particles=0;
    }
    int advance(Cursor& input,std::span<uint8_t> target){
        Index n=input.count(maxGarments);
        float dt=input.number(0,1);
        V3 gravity=input.point();
        float distance=input.number(0,100);
        float stiffness=input.unit();
        if(!input.valid||n>sheets.size())return malformed;
        frames.resize(n);
        size_t length=0;
        std::array<Sheet*,maxGarments> active{};
        for(Index i=0;i<n;i++){
            Frame& f=frames[i];
            f.id=input.count(maxId,1);
            auto it=sheets.find(f.id);
            if(it==sheets.end())return unknown;
            Sheet* s=it->second.get();
            if(std::find(active.begin(),active.begin()+i,s)!=active.begin()+i)return malformed;
            if(!f.read(input,s->boneCount))return malformed;
            active[i]=s;
            length+=s->count*6;
        }
        if(!input.complete())return malformed;
        if(target.size()/4<length)return outputTooSmall;
        for(Index i=0;i<n;i++)if(!active[i]->skin(frames[i]))return malformed;
        // Disabled renderers still need their current skinned pose. Keep
        // them out of both simulation and inter-cloth collision.
        Index participants=0;
        for(Index i=0;i<n;i++)if(!(frames[i].flags&32))participants++;
        for(auto& [id,s]:sheets){
            const auto found=std::find(active.begin(),active.begin()+n,s.get());
            if(s->active&&(found==active.begin()+n||(frames[found-active.begin()].flags&32))){
                solver->removeCloth(s->body.get());
                s->active=false;
                s->first=true;
            }
        }
        if(!n)return 0;
        if(dt>0&&participants){
            for(Index i=0;i<n;i++){
                if(frames[i].flags&32)continue;
                auto* s=active[i];
                s->prepare(frames[i],gravity);
                if(!s->active){
                    solver->addCloth(s->body.get());
                    s->active=true;
                }
            }
            solver->setInterCollisionDistance(distance);
            solver->setInterCollisionStiffness(stiffness);
            solver->setInterCollisionNbIterations(distance>0&&stiffness>0&&participants>1?1:0);
            if(solverError||!solver->beginSimulation(dt))return simulationFailed;
            for(int i=0;i<solver->getSimulationChunkCount();i++)solver->simulateChunk(i);
            solver->endSimulation();
            if(solverError||solver->hasError())return simulationFailed;
        }
        result.clear();
        result.reserve(length);
        for(Index i=0;i<n;i++)if(!active[i]->result(frames[i].blend,result))return simulationFailed;
        std::memcpy(target.data(),result.data(),length*4);
        return int(length);
    }
    int run(Cursor& input,std::span<uint8_t> target){
        if(!factory||!solver)return simulationFailed;
        auto op=input.count(5,1);
        if(!input.valid)return malformed;
        if(op==3)return advance(input,target);
        if(op==5){
            if(!input.complete())return malformed;
            clear();return 0;
        }
        Index id=input.count(maxId,1);
        if(!input.valid)return malformed;
        auto it=sheets.find(id);
        if(op==1){
            if(it!=sheets.end())return malformed;
            if(sheets.size()>=maxGarments)return budget;
            auto s=std::make_unique<Sheet>();
            if(!s->load(input)||!input.complete())return badMesh;
            if(particles+s->count>maxScene)return budget;
            s->seed=id;
            if(!s->cook(*factory))return badMesh;
            particles+=s->count;
            sheets.emplace(id,std::move(s));
            return 0;
        }
        if(it==sheets.end())return unknown;
        Sheet& s=*it->second;
        if(op==2){
            Config q;
            if(!q.read(input,s.count,s.triangles)||!input.complete())return malformed;
            s.config=std::move(q);
            s.configure();
            return solverError?simulationFailed:0;
        }
        if(!input.complete())return malformed;
        if(s.active)solver->removeCloth(s.body.get());
        particles-=s.count;
        sheets.erase(it);
        return 0;
    }
};
World::World():state(std::make_unique<State>()){}
World::~World()=default;
int World::execute(std::span<const uint8_t> source,std::span<uint8_t> target){
    static_assert(sizeof(float)==4);
    if(source.empty()||source.size()%4||target.size()%4||source.size()>32*1024*1024)return malformed;
    Cursor input{source};
    solverError=false;
    const int code=state->run(input,target);
    if(code==simulationFailed||solverError)state=std::make_unique<State>();
    return code;
}
} // namespace ps::cloth
