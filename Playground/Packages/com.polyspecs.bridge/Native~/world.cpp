#include "world.hpp"
#include <PxPhysicsAPI.h>
#include <PxImmediateMode.h>
#include <geomutils/GuContactPoint.h>
#ifdef POLYSPECS_VEHICLES
#include <vehicle/PxVehicleNoDrive.h>
#include <vehicle/PxVehicleUpdate.h>
#include <vehicle/PxVehicleTireFriction.h>
#endif
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <mutex>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

static_assert(PX_PHYSICS_VERSION_MAJOR==4 && PX_PHYSICS_VERSION_MINOR==1 && PX_PHYSICS_VERSION_BUGFIX==2);

namespace ps {
namespace {
using namespace physx;
enum Error { BadMessage=-1, SmallBuffer=-2, BadShape=-3, Missing=-4, Allocation=-5,
             Unsupported=-6, Simulation=-7, Limit=-8, Internal=-9 };

void require(bool ok, Error error=BadMessage) {
    if (!ok) throw error;
}
template<typename T> T* checked(T* ptr) {
    require(ptr!=nullptr,Allocation);
    return ptr;
}

// The ABI view may start on a byte boundary. Never alias it as PxVec3,
// assume alignment, keep a borrowed pointer or accept NaNs from user scripts.
struct Reader {
    std::span<const std::uint8_t> data;
    float number(float lo=-1e8f,float hi=1e8f) {
        require(data.size()>=4);
        float v;
        std::memcpy(&v,data.data(),4);
        data=data.subspan(4);
        require(v>=lo && v<=hi);
        return v;
    }
    PxU32 index(PxU32 upper=16777215, PxU32 lower=0) {
        const float value=number(float(lower),float(upper));
        const auto result=PxU32(value);
        require(value==float(result));
        return result;
    }
    PxU32 id() {return index(16777215,1);}
    PxU32 mask() {
        const PxU32 a=index(65535);
        return a|(index(65535)<<16);
    }
    PxVec3 vector(float lo=-1e7f,float hi=1e7f) {
        return PxVec3{number(lo,hi),number(lo,hi),number(lo,hi)};
    }
    PxQuat rotation() {
        const PxQuat q{number(-1.01f,1.01f),number(-1.01f,1.01f),number(-1.01f,1.01f),number(-1.01f,1.01f)};
        require(q.isSane());
        return q.isUnit()?q:q.getNormalized();
    }
    PxTransform pose() {
        const auto p=vector();
        return PxTransform(p,rotation());
    }
    void end() const {require(data.empty());}
};
struct Writer {
    std::span<std::uint8_t> data;
    void room(size_t n) const {require(data.size()/4>=n,SmallBuffer);}
    void number(float x) {
        room(1);
        require(std::isfinite(x),Simulation);
        std::memcpy(data.data(),&x,4);
        data=data.subspan(4);
    }
    void vector(PxVec3 v) {number(v.x);number(v.y);number(v.z);}
    void rotation(PxQuat q) {number(q.x);number(q.y);number(q.z);number(q.w);}
    void pose(PxTransform p) {vector(p.p);rotation(p.q);}
};
template<class T> struct Release {
    void operator()(T* p) const noexcept {p->release();}
};
template<class T> using Handle=std::unique_ptr<T,Release<T>>;

// Keep work on the calling thread. No worker pool, network debugger or
// file-backed cooking cache is installed inside a Lens.
struct Dispatcher final: PxCpuDispatcher {
    PxU32 getWorkerCount() const override {return 0;}
    void submitTask(PxBaseTask& task) override {task.run();task.release();}
};
struct Service {
    PxDefaultAllocator allocator;
    PxDefaultErrorCallback errors;
    Dispatcher dispatcher;
    Handle<PxFoundation> foundation;
    Handle<PxPhysics> physics;
    Handle<PxCooking> cooking;
    std::mutex cooker;
    Service() {
        foundation.reset(checked(PxCreateFoundation(PX_PHYSICS_VERSION,allocator,errors)));
        physics.reset(checked(PxCreatePhysics(PX_PHYSICS_VERSION,*foundation,PxTolerancesScale(),false,nullptr)));
        PxCookingParams params(physics->getTolerancesScale());
        // Match the BVH34 sweep and seam rules on both SPECS and Simulator.
        params.midphaseDesc.setToDefault(PxMeshMidPhase::eBVH34);
        cooking.reset(checked(PxCreateCooking(PX_PHYSICS_VERSION,*foundation,params)));
#ifdef POLYSPECS_VEHICLES
        require(PxInitVehicleSDK(*physics),Allocation);
        PxVehicleSetBasisVectors(PxVec3(0,1,0),PxVec3(0,0,1));
        PxVehicleSetUpdateMode(PxVehicleUpdateMode::eVELOCITY_CHANGE);
#endif
    }
#ifdef POLYSPECS_VEHICLES
    ~Service(){ PxCloseVehicleSDK(); }
#endif
};
// A module may run several preview scenes at once. PhysX needs one
// foundation per linked image. Serialize the last release with a new open.
struct Lease {
    static inline std::mutex lock;
    static inline std::unique_ptr<Service> sdk;
    static inline size_t users=0;
    Lease() {
        std::lock_guard guard(lock);
        if(!sdk)sdk=std::make_unique<Service>();
        ++users;
    }
    Lease(const Lease&)=delete;
    ~Lease() {
        std::lock_guard guard(lock);
        if(!--users)sdk.reset();
    }
    Service* operator->() const {return sdk.get();}
};
struct Surface {
    size_t words=0;
    Handle<PxTriangleMesh> mesh;
    Handle<PxConvexMesh> hull;
    Handle<PxHeightField> field;
};
struct Shape {
    PxGeometryHolder geometry;
    PxTransform pose;
};
constexpr PxU32 maxMeshes=2048;
constexpr size_t maxMeshWords=8*1024*1024;
constexpr size_t maxSide=4097;
constexpr size_t maxHeightWords=maxSide*maxSide+1024*1024;
constexpr size_t maxHeightPacket=12+2*(maxSide*maxSide+1);
bool concave(PxGeometryType::Enum g) {
    return g==PxGeometryType::eTRIANGLEMESH || g==PxGeometryType::eHEIGHTFIELD;
}

// Stable numeric IDs map callback pairs back to JS components. The JS side
// owns their lifetime. PhysX gets no addresses into the managed heap.
void* handle(PxU32 id) {return reinterpret_cast<void*>(std::uintptr_t(id));}
PxU32 key(const void* p) {return PxU32(reinterpret_cast<std::uintptr_t>(p));}
struct Event {
    PxU32 a,b,phase;
    PxVec3 point,normal,impulse;
    float separation;
};

constexpr unsigned maxEvents=32768;
struct Listener final : PxSimulationEventCallback {
    std::vector<Event> events;
    std::vector<PxU32> broken;
    bool overflow=false;
    // Detailed callback data is optional. The ordinary contact packet stays
    // unchanged and never pays for a velocity stream or retained manifold.
    struct Motion {
        PxVec3 linear[2]={PxVec3(0),PxVec3(0)};
        PxVec3 angular[2]={PxVec3(0),PxVec3(0)};
    };
    struct Detail {
        PxU32 group;
        bool point;
        float face;
    };
    bool detailed=false;
    std::vector<Motion> motions;
    std::vector<Detail> details;
    static float triangle(const PxShape* shape,PxU32 internal) {
        if(internal==~PxU32(0)||shape->getGeometryType()!=PxGeometryType::eTRIANGLEMESH)return -1;
        PxTriangleMeshGeometry g;
        if(!shape->getTriangleMeshGeometry(g)||internal>=g.triangleMesh->getNbTriangles())return -1;
        const auto* remap=g.triangleMesh->getTrianglesRemap();
        return float(remap?remap[internal]:internal);
    }
    void release(){
        decltype(events){}.swap(events);decltype(broken){}.swap(broken);
        decltype(motions){}.swap(motions);decltype(details){}.swap(details);
        overflow=false;
    }
    void clear() {
        events.clear();broken.clear();motions.clear();details.clear();overflow=false;
    }
    void add(const PxShape* a,const PxShape* b,PxU32 phase,const PxContactPairPoint* contact=nullptr) noexcept {
        if(events.size()>=maxEvents){overflow=true;return;}
        try {
            Event hit{key(a->userData),key(b->userData),phase,PxVec3(0),PxVec3(0),PxVec3(0),0};
            if(contact){
                hit.point=contact->position;hit.normal=contact->normal;
                hit.impulse=contact->impulse;hit.separation=contact->separation;
            }
            if(detailed){
                float face=-1;
                if(contact){
                    face=triangle(b,contact->internalFaceIndex1);
                    if(face<0)face=triangle(a,contact->internalFaceIndex0);
                }
                details.push_back({phase>=3?0u:PxU32(motions.size()),contact!=nullptr,face});
            }
            events.push_back(hit);
        }catch(...){overflow=true;}
    }
    void onTrigger(PxTriggerPair* pairs,PxU32 count) override {
        for(PxU32 i=0;i<count;i++){
            const auto& p=pairs[i];
            if(p.flags & (PxTriggerPairFlag::eREMOVED_SHAPE_TRIGGER|PxTriggerPairFlag::eREMOVED_SHAPE_OTHER))continue;
            add(p.triggerShape,p.otherShape,p.status==PxPairFlag::eNOTIFY_TOUCH_FOUND?3:4);
        }
    }
    void onContact(const PxContactPairHeader& header, const PxContactPair* pairs,PxU32 count) override {
        if(!count||overflow)return;
        if(header.flags&(PxContactPairHeaderFlag::eREMOVED_ACTOR_0|PxContactPairHeaderFlag::eREMOVED_ACTOR_1))return;
        // A shape pair may carry up to 255 points after CCD passes.
        PxContactPairPoint contacts[256];
        PxContactPairExtraDataIterator data(header.extraDataStreamSize?header.extraDataStream:
            reinterpret_cast<const PxU8*>(&header),header.extraDataStreamSize);
        bool hasData=detailed&&data.nextItemSet();
        if(detailed){
            if(motions.size()>=maxEvents){overflow=true;return;}
            try{motions.emplace_back();}catch(...){overflow=true;return;}
        }
        for(PxU32 i=0;i<count;++i){
            // The first pass of a header may not include every shape in a
            // compound. A new velocity sample can start with a later CCD pair.
            while(hasData&&data.contactPairIndex<=i){
                if(const auto* speed=data.preSolverVelocity){
                    if(i){
                        if(motions.size()>=maxEvents){overflow=true;return;}
                        try{motions.emplace_back();}catch(...){overflow=true;return;}
                    }
                    for(int k=0;k<2;++k){
                        // PhysX 4.1 can release the CCD island before generating
                        // the touch report. Its velocity stream is then zero.
                        // onContact runs before the simulation buffer swap, so
                        // a swept pair can read both incoming body velocities
                        // here. Keep the per-pass stream for discrete pairs.
                        const auto* actor=header.actors[k];
                        const auto* incoming=(pairs[i].events&PxPairFlag::eNOTIFY_TOUCH_CCD)&&actor?
                            actor->is<PxRigidBody>():nullptr;
                        motions.back().linear[k]=incoming?incoming->getLinearVelocity():speed->linearVelocity[k];
                        motions.back().angular[k]=incoming?incoming->getAngularVelocity():speed->angularVelocity[k];
                    }
                }
                hasData=data.nextItemSet();
            }
            const auto& p=pairs[i];
            if(p.flags & (PxContactPairFlag::eREMOVED_SHAPE_0|PxContactPairFlag::eREMOVED_SHAPE_1))continue;
            if(p.events & (PxPairFlag::eNOTIFY_TOUCH_FOUND|PxPairFlag::eNOTIFY_TOUCH_PERSISTS|PxPairFlag::eNOTIFY_TOUCH_CCD)){
                const auto n=p.extractContacts(contacts,256);
                const PxU32 phase=(p.events&PxPairFlag::eNOTIFY_TOUCH_PERSISTS)?1:0;
                for(PxU32 j=0;j<n;j++)add(p.shapes[0],p.shapes[1],phase,&contacts[j]);
                if(!n)add(p.shapes[0],p.shapes[1],phase);
            }
            if(p.events & PxPairFlag::eNOTIFY_TOUCH_LOST)add(p.shapes[0],p.shapes[1],2);
        }
    }
    void onAdvance(const PxRigidBody*const*,const PxTransform*,const PxU32) override {}
    void onWake(PxActor**,PxU32) override {}
    void onSleep(PxActor**,PxU32) override {}
    void onConstraintBreak(PxConstraintInfo* info,PxU32 count) override {
        try{
            for(PxU32 i=0;i<count;i++)
                if(info[i].externalReference && info[i].type==PxConstraintExtIDs::eJOINT)
                    broken.push_back(key(static_cast<PxJoint*>(info[i].externalReference)->userData));
        }catch(...){overflow=true;}
    }
};

std::uint64_t pairId(PxU32 a,PxU32 b) {
    return (std::uint64_t(std::min(a,b))<<32)|std::max(a,b);
}
struct Filter {
    PxU32 contactPairs=0;
    bool detailed=false;
    struct Rule {PxU32 include,exclude;int priority;};
    std::unordered_set<std::uint64_t> ignored;
    std::unordered_map<PxU32,Rule> rules;
    bool accepts(const PxFilterData& a,const PxFilterData& b,const Rule* first=nullptr) const {
        if(!ignored.empty() && ignored.count(pairId(a.word3,b.word3)))return false;
        const bool allowed=(a.word0&b.word1)&&(b.word0&a.word1);
        if(!first&&rules.empty())return allowed;
        auto vote=[this](PxU32 id,PxU32 layer,const Rule* local=nullptr){
            auto it=rules.find(id);
            if(!local&&it==rules.end())return std::pair<int,int>{0,0};
            const auto& r=local?*local:it->second;
            return std::pair<int,int>{(r.exclude&layer)?-1:(r.include&layer)?1:0,r.priority};
        };
        const auto [x,p]=vote(a.word3,b.word0,first);
        const auto [y,q]=vote(b.word3,a.word0);
        if(x==0&&y==0)return allowed;
        if(x==0||y==0||x==y)return x+y>0;
        return p==q?false:(p>q?x:y)>0;
    }
};
PxFilterFlags filter(PxFilterObjectAttributes a,PxFilterData fa,PxFilterObjectAttributes b,PxFilterData fb,
        PxPairFlags& pair,const void* config,PxU32 configBytes) {
    const Filter* rules=nullptr;
    if(config&&configBytes==sizeof(rules))std::memcpy(&rules,config,sizeof(rules));
    if(!rules||((fa.word2|fb.word2)&16u)||!rules->accepts(fa,fb))return PxFilterFlag::eSUPPRESS;
    if(PxFilterObjectIsTrigger(a)||PxFilterObjectIsTrigger(b)) {
        pair=PxPairFlag::eTRIGGER_DEFAULT;
        return PxFilterFlag::eDEFAULT;
    }
    const bool staticA=PxGetFilterObjectType(a)==PxFilterObjectType::eRIGID_STATIC;
    const bool staticB=PxGetFilterObjectType(b)==PxFilterObjectType::eRIGID_STATIC;
    const bool passive=(staticA||PxFilterObjectIsKinematic(a))&&(staticB||PxFilterObjectIsKinematic(b));
    if(passive&&!(rules->contactPairs&(staticA||staticB?2u:1u)))return PxFilterFlag::eSUPPRESS;
    pair=(passive?PxPairFlag::eDETECT_DISCRETE_CONTACT:PxPairFlag::eCONTACT_DEFAULT)|PxPairFlag::eNOTIFY_TOUCH_FOUND|PxPairFlag::eNOTIFY_TOUCH_PERSISTS|
        PxPairFlag::eNOTIFY_TOUCH_LOST|PxPairFlag::eNOTIFY_CONTACT_POINTS;
    if(rules->detailed)pair|=PxPairFlag::ePRE_SOLVER_VELOCITY;
    if((fa.word2|fb.word2)&8u)pair|=PxPairFlag::eMODIFY_CONTACTS;
    const auto ccdA=fa.word2&3u,ccdB=fb.word2&3u;
    if((staticA&&ccdB)||(staticB&&ccdA)||(ccdA==2&&ccdB)||(ccdB==2&&ccdA))
        pair|=PxPairFlag::eDETECT_CCD_CONTACT|PxPairFlag::eNOTIFY_TOUCH_CCD;
    return PxFilterFlag::eDEFAULT;
}

#include "character.inl"
#include "modify.inl"
#include "chain.inl"
struct Actor {
    Handle<PxRigidActor> actor;
    PxRigidDynamic* body=nullptr;
    PxArticulationLink* link=nullptr;
    PxU32 root=0;
    PxRigidActor* shapeOwner() const {return link?link:actor.get();}
    PxRigidBody* moving() const {return link?static_cast<PxRigidBody*>(link):body;}
    bool kinematic=false,dirty=true,constrained=false;
    std::uint64_t updated=0;
    float mass=1;
    PxU32 customization=0,rotationLocks=0;
    PxVec3 com=PxVec3(0),inertia=PxVec3(1);
    PxQuat inertiaFrame=PxQuat(PxIdentity),automaticFrame=PxQuat(PxIdentity);
    // A zero inverse moment prevents new force-driven acceleration along
    // the locked axis. Existing spin, velocity changes, and contact impulses
    // can still leave a component there. Project after integration in the
    // new principal frame, and keep the result for the following step.
    void projectSpin(const PxQuat& pose,const PxQuat& local) {
        if(!rotationLocks||kinematic||body->isSleeping())return;
        const auto omega=body->getAngularVelocity();
        if(omega.isZero())return;
        if(rotationLocks==112){
            body->setAngularVelocity(PxVec3(0),false);
            return;
        }
        const auto basis=pose*local;
        auto locked=basis.rotateInv(omega);
        if(!(rotationLocks&16))locked.x=0;
        if(!(rotationLocks&32))locked.y=0;
        if(!(rotationLocks&64))locked.z=0;
        if(!locked.isZero())body->setAngularVelocity(omega-basis.rotate(locked),false);
    }
    void updateMass(){
        auto* body=moving();
        if(!dirty||!body)return;
        dirty=false;
        // Kinematic bodies retain the last dynamic mass frame. Unity
        // defers changes to compound inertia until simulation resumes.
        // Concave shapes are legal here but cannot supply mass to PhysX.
        if(kinematic){
            body->setMass(mass);
            return;
        }
        auto* center=customization&1?&com:nullptr;
        if(!PxRigidBodyExt::setMassAndUpdateInertia(*body,mass,center,false)) {
            body->setMass(mass);
            body->setMassSpaceInertiaTensor(PxVec3(1));
            body->setCMassLocalPose(PxTransform(center?*center:PxVec3(0)));
        }
        // A custom tensor can coexist with a computed centre. Keep the
        // intermediate axes so the script side can use the same frame
        // when converting a queued load before the next solver step.
        automaticFrame=body->getCMassLocalPose().q;
        if(customization&2){
            body->setMassSpaceInertiaTensor(inertia);
            body->setCMassLocalPose(PxTransform(body->getCMassLocalPose().p,inertiaFrame));
        }
        // Unity freezes rotation by assigning infinite inertia in the
        // principal frame. PhysX encodes that with zero tensor entries.
        // PxRigidDynamicLockFlags instead suppresses world-space axes.
        if(rotationLocks&&!(customization&4)){
            auto tensor=body->getMassSpaceInertiaTensor();
            if(rotationLocks&16)tensor.x=0;
            if(rotationLocks&32)tensor.y=0;
            if(rotationLocks&64)tensor.z=0;
            body->setMassSpaceInertiaTensor(tensor);
        }
    }
};
struct Collider {
    PxU32 parent;
    Handle<PxShape> sample;
};
#include "joint.inl"
#ifdef POLYSPECS_VEHICLES
#include "vehicle.inl"
#endif
constexpr size_t maxActors=16384,maxShapes=65536,maxJoints=2048;
}

struct World::State {
    Lease service;
    std::unordered_map<PxU32,Surface> surfaces;
    size_t meshWords=0,heightWords=0;
    std::unique_ptr<CharacterQuery> character;

    // One sample per source vertex, row-major in Unity's [z,x] order.
    // Bits 0..14 hold the unscaled elevation. Bit 15 removes both faces
    // of the cell starting here. PhysX stores rows along X instead.
    void uploadHeightField(Reader& r) {
        const auto id=r.id(),side=r.index(maxSide,33);
        const size_t count=size_t(side)*side;
        require(!((side-1)&(side-2)) && !surfaces.count(id));
        require(r.data.size()==2*(count+1));
        require(r.data[2*count]==0 && r.data[2*count+1]==0);
        require(surfaces.size()<maxMeshes && count<=maxHeightWords-heightWords,Limit);
        std::vector<PxHeightFieldSample> samples(count);
        for(PxU32 z=0;z<side;z++)for(PxU32 x=0;x<side;x++){
            const size_t k=2*(z*side+x);
            const PxU16 raw=r.data[k]|(PxU16(r.data[k+1])<<8);
            const bool hole=raw&0x8000;
            require((raw&0x7fff)<=32766 && (!hole||(x+1<side && z+1<side)),BadShape);
            auto& sample=samples[x*side+z];
            sample.height=PxI16(raw&0x7fff);
            sample.materialIndex0=sample.materialIndex1=PxU8(hole?PxHeightFieldMaterial::eHOLE:0);
            sample.setTessFlag();
        }
        PxHeightFieldDesc d;
        d.nbRows=d.nbColumns=side;
        d.samples.data=samples.data();d.samples.stride=sizeof(PxHeightFieldSample);
        d.flags=PxHeightFieldFlag::eNO_BOUNDARY_EDGES;
        require(d.isValid(),BadShape);
        Surface result;
        std::lock_guard guard(service->cooker);
        auto& insert=service->physics->getPhysicsInsertionCallback();
        result.field.reset(service->cooking->createHeightField(d,insert));
        require(result.field!=nullptr,BadShape);
        result.words=count;
        surfaces.emplace(id,std::move(result));heightWords+=count;
    }

    void upload(Reader& r) {
        const PxU32 id=r.id(),kind=r.index(5,4),nv=r.index(131072,3),nt=r.index(131072);
        require(kind==4?nt>0:nt==0 && nv>=4,BadShape);
        const size_t required=3*(nv+nt);
        require((r.data.size()==4*required||r.data.size()==4*(required+1))&&!surfaces.count(id));
        require(surfaces.size()<maxMeshes && required<=maxMeshWords-meshWords,Limit);
        std::vector<PxVec3> points;
        points.reserve(nv);
        for(PxU32 i=0;i<nv;++i)points.push_back(r.vector());
        std::vector<PxU32> indices;
        indices.reserve(3*nt);
        for(PxU32 i=0;i<3*nt;i++)indices.push_back(r.index(nv-1));
        const auto flags=r.data.empty()?30u:r.index(30);
        require(!(flags&1u));r.end();
        Surface result;
        std::lock_guard guard(service->cooker);
        auto& insert=service->physics->getPhysicsInsertionCallback();
        if(kind==4) {
            // The cooker belongs to the process. Keep every alternate
            // configuration inside the lock and restore it on every exit.
            struct Defaults {
                PxCooking& cooker;
                PxCookingParams params;
                ~Defaults(){cooker.setParams(params);}
            } saved{*service->cooking,service->cooking->getParams()};
            auto params=saved.params;
            const bool faster=flags&2u,clean=flags&4u,weld=flags&8u,fastTree=flags&16u;
            if(!faster)params.meshPreprocessParams|=PxMeshPreprocessingFlag::eDISABLE_ACTIVE_EDGES_PRECOMPUTE;
            if(!clean)params.meshPreprocessParams|=PxMeshPreprocessingFlag::eDISABLE_CLEAN_MESH;
            if(clean&&weld){
                params.meshPreprocessParams|=PxMeshPreprocessingFlag::eWELD_VERTICES;
                params.meshWeldTolerance=1e-6f;
            }
            if(!fastTree){
                params.midphaseDesc.setToDefault(PxMeshMidPhase::eBVH33);
                params.midphaseDesc.mBVH33Desc.meshCookingHint=faster?PxMeshCookingHint::eSIM_PERFORMANCE:
                    PxMeshCookingHint::eCOOKING_PERFORMANCE;
            }
            service->cooking->setParams(params);
            PxTriangleMeshDesc d;
            d.points.data=points.data();d.points.count=nv;d.points.stride=sizeof(PxVec3);
            d.triangles.data=indices.data();d.triangles.count=nt;d.triangles.stride=3*sizeof(PxU32);
            require(d.isValid(),BadShape);
            result.mesh.reset(service->cooking->createTriangleMesh(d,insert));
            require(result.mesh!=nullptr,BadShape);
        } else {
            PxConvexMeshDesc d;
            d.points.data=points.data();d.points.count=nv;d.points.stride=sizeof(PxVec3);
            d.flags=PxConvexFlag::eCOMPUTE_CONVEX;
            require(d.isValid(),BadShape);
            result.hull.reset(service->cooking->createConvexMesh(d,insert));
            require(result.hull!=nullptr,BadShape);
        }
        result.words=required;
        surfaces.emplace(id,std::move(result));meshWords+=required;
    }
    // Edited geometry replaces the shape at the next simulation boundary.
    // Keep the cooking charge until PhysX has detached the last old shape.
    void retireMesh(Reader& r,Writer& w) {
        const PxU32 id=r.id();r.end();
        auto it=surfaces.find(id);
        require(it!=surfaces.end(),Missing);
        const auto& surface=it->second;
        // Drop query-only references before testing ownership. A detached
        // mesh ID can then be reused safely on the next Move.
        character.reset();
        const auto count=surface.field?surface.field->getReferenceCount():
            surface.mesh?surface.mesh->getReferenceCount():surface.hull->getReferenceCount();
        if(count!=1){w.number(0);return;}
        w.number(1);
        if(surface.field)heightWords-=surface.words;
        else meshWords-=surface.words;
        surfaces.erase(it);
    }
    // [type, position.xyz, rotation.xyzw, dimensions.xyz, mesh ID].
    // Capsules use PhysX's X axis and half the length between cap centres.
    Shape geometry(Reader& r) {
        const auto kind=r.index(6,1);
        Shape item;
        item.pose=r.pose();
        const auto size=r.vector(-1e6f,1e6f);
        const auto id=r.index();
        if(kind==1) {
            require(size.minElement()>0,BadShape);
            item.geometry.storeAny(PxBoxGeometry(size));
        } else if(kind==2) {
            require(size.x>0,BadShape);
            item.geometry.storeAny(PxSphereGeometry(size.x));
        } else if(kind==3) {
            require(size.x>0&&size.y>0,BadShape);
            item.geometry.storeAny(PxCapsuleGeometry(size.x,size.y));
        } else {
            const auto it=surfaces.find(id);
            require(it!=surfaces.end(),Missing);
            if(kind==6) {
                auto* field=it->second.field.get();
                require(field!=nullptr,BadShape);
                const auto n=PxReal(field->getNbRows()-1);
                PxHeightFieldGeometry g(field,{},size.y/32766.f,size.x/n,size.z/n);
                require(g.isValid(),BadShape);
                item.geometry.storeAny(g);
            } else if(kind==4) {
                require(it->second.mesh!=nullptr,BadShape);
                PxTriangleMeshGeometry g(it->second.mesh.get(),PxMeshScale(size));
                require(g.isValid(),BadShape);
                item.geometry.storeAny(g);
            } else {
                require(it->second.hull!=nullptr,BadShape);
                PxConvexMeshGeometry g(it->second.hull.get(),PxMeshScale(size.abs()));
                require(g.isValid(),BadShape);
                item.geometry.storeAny(g);
            }
        }
        return item;
    }
    void penetration(Reader& r,Writer& w) {
        const auto a=geometry(r),b=geometry(r);
        r.end();w.room(5);
        require(!concave(a.geometry.getType()) ||
                !concave(b.geometry.getType()),Unsupported);
        PxVec3 normal(0.f);
        float depth=0.f;
        const bool hit=PxGeometryQuery::computePenetration(normal,depth,a.geometry.any(),a.pose,b.geometry.any(),b.pose);
        w.number(hit?1.f:0.f);
        w.number(hit?depth:0.f);
        w.vector(hit?normal:PxVec3(0.f));
    }
    void raycast(Reader& r,Writer& w) {
        const auto target=geometry(r);
        const auto origin=r.vector(),direction=r.vector(-1.001f,1.001f);
        const auto distance=r.number(0,1e8f);
        const auto flags=r.index(1);
        r.end();w.room(11);
        require(direction.isNormalized());
        PxHitFlags query=PxHitFlag::eDEFAULT|PxHitFlag::eUV;
        if(flags&1)query|=PxHitFlag::eMESH_BOTH_SIDES;
        PxRaycastHit hit;
        if(!PxGeometryQuery::raycast(origin,direction,target.geometry.any(),target.pose,distance,query,1,&hit)||
            hit.distance<=0||hit.distance>distance){
            w.number(0);return;
        }
        float face=-1;
        if(target.geometry.getType()==PxGeometryType::eTRIANGLEMESH){
            auto* mesh=target.geometry.triangleMesh().triangleMesh;
            if(hit.faceIndex<mesh->getNbTriangles()){
                const auto* remap=mesh->getTrianglesRemap();
                face=float(remap?remap[hit.faceIndex]:hit.faceIndex);
            }
        }
        w.number(1);w.number(hit.distance);w.vector(hit.position);w.vector(hit.normal);w.number(face);
        w.number(hit.flags.isSet(PxHitFlag::eUV)?hit.u:0);
        w.number(hit.flags.isSet(PxHitFlag::eUV)?hit.v:0);
    }
    void sweep(Reader& r,Writer& w) {
        const auto a=geometry(r),b=geometry(r);
        const auto direction=r.vector();
        const auto distance=r.number(0,1e8f);
        const auto flags=r.index(7);
        r.end();w.room(9);
        require(!concave(a.geometry.getType()),Unsupported);
        // Array overloads in Unity 6.7 pass the original direction through.
        // Keep the unit-vector contract for all ordinary queries.
        require(flags&4 ? direction.magnitudeSquared()>0 : direction.isNormalized());
        PxHitFlags query=PxHitFlag::eDEFAULT;
        if(flags&1)query|=PxHitFlag::eMESH_BOTH_SIDES;
        if(flags&2)query|=PxHitFlag::ePRECISE_SWEEP;
        // Scene queries shorten the narrow phase to the segment crossing
        // the combined bounds. GJK uses the full displacement as a vector,
        // so its convergence depends on this length even for the same ray.
        // Match the 4.1 scene pruner's two margins and approach distance.
        const PxBounds3 moving=PxGeometryQuery::getWorldBounds(a.geometry.any(),a.pose,1.01f);
        const PxBounds3 fixed=PxGeometryQuery::getWorldBounds(b.geometry.any(),b.pose,1.f);
        const PxVec3 width=(moving.getExtents()+fixed.getExtents())*1.01f+PxVec3(1.e-5f);
        const PxVec3 origin=moving.getCenter()-fixed.getCenter();
        float enter=0,exit=distance;
        for(unsigned i=0;i<3;++i){
            const float speed=direction[i];
            if(!speed){
                if(PxAbs(origin[i])>width[i]){w.number(0);return;}
                continue;
            }
            const float inv=1.f/std::copysign(PxMax(PxAbs(speed),1.e-9f),speed);
            const float low=(-width[i]-origin[i])*inv, high=(width[i]-origin[i])*inv;
            enter=PxMax(enter,PxMin(low,high));
            exit=PxMin(exit,PxMax(low,high));
        }
        if(enter>exit){w.number(0);return;}
        const float approach=PxMax(0.f,enter-10.f);
        const PxVec3 delta=direction*approach;
        const PxTransform target(b.pose.p-delta,b.pose.q);
        PxSweepHit hit;
        if(!PxGeometryQuery::sweep(direction,exit-approach,a.geometry.any(),a.pose,b.geometry.any(),target,hit,query)){
            w.number(0);return;
        }
        hit.distance+=approach;
        const bool initial=hit.hadInitialOverlap();
        if(!initial)hit.position+=delta;
        float face=-1;
        if(b.geometry.getType()==PxGeometryType::eTRIANGLEMESH){
            auto* mesh=b.geometry.triangleMesh().triangleMesh;
            if(hit.faceIndex<mesh->getNbTriangles()){
                const auto* remap=mesh->getTrianglesRemap();
                face=float(remap?remap[hit.faceIndex]:hit.faceIndex);
            }
        }
        w.number(initial?2.f:1.f);w.number(hit.distance);
        w.vector(initial?PxVec3(0):hit.position);w.vector(initial?-direction:hit.normal);w.number(face);
    }
    void overlap(Reader& r,Writer& w) {
        const auto a=geometry(r),b=geometry(r);
        r.end();w.room(1);
        require(!concave(a.geometry.getType()) ||
                !concave(b.geometry.getType()),Unsupported);
        w.number(PxGeometryQuery::overlap(a.geometry.any(),a.pose,b.geometry.any(),b.pose)?1.f:0.f);
    }
    void closest(Reader& r,Writer& w) {
        const auto a=geometry(r);
        const auto p=r.vector();
        r.end();w.room(3);
        require(!concave(a.geometry.getType()),Unsupported);
        PxVec3 result;
        const float d=PxGeometryQuery::pointDistance(p,a.geometry.any(),a.pose,&result);
        require(d>=0,BadShape);
        w.vector(d>0?result:p);
    }



    // Geometry snapshots never borrow managed memory or create scene actors.
    // PhysX owns the temporary manifold until the immediate call returns.
    // Pages are aligned as required by PxCacheAllocator and reused across
    // pairs. A new PxCache keeps results independent of pair ordering.
    struct Manifolds final: PxCacheAllocator {
        struct alignas(16) Word { PxU8 bytes[16]; };
        std::vector<std::vector<Word>> pages;
        size_t used=0;
        PxU8* allocateCacheData(PxU32 n) override {
            if(used==pages.size())pages.emplace_back();
            auto& page=pages[used++];
            page.resize((size_t(n)+15)/16);
            return reinterpret_cast<PxU8*>(page.data());
        }
    };
    struct Points final: immediate::PxContactRecorder {
        struct Point { PxVec3 normal,position; float separation; };
        // One PxGenerateContacts pair uses one Gu::ContactBuffer.
        std::array<Point,64> values;
        PxU32 count=0;
        bool overflow=false;
        bool recordContacts(const Gu::ContactPoint* contacts,PxU32 n,PxU32 index) override {
            if(index!=0||n>values.size()-count){overflow=true;return false;}
            for(PxU32 i=0;i<n;++i){
                const auto& c=contacts[i];
                values[count++]={c.normal,c.point,c.separation};
            }
            return true;
        }
    };
    Shape snapshot(Reader& r) {
        auto item=geometry(r);
        const auto axis=r.rotation();
        switch(item.geometry.getType()){
            case PxGeometryType::eCONVEXMESH:item.geometry.convexMesh().scale.rotation=axis;break;
            case PxGeometryType::eTRIANGLEMESH:item.geometry.triangleMesh().scale.rotation=axis;break;
            default:break;
        }
        return item;
    }
    void generate(Reader& r,Writer& w) {
        const auto pairs=r.index(32,1);
        const float distance=r.number(0,1e5f);
        require(r.data.size()==pairs*32*sizeof(float));
        Manifolds scratch;
        Points points;
        for(PxU32 i=0;i<pairs;++i){
            const auto a=snapshot(r),b=snapshot(r);
            require(!concave(a.geometry.getType())||!concave(b.geometry.getType()),Unsupported);
            const auto *first=&a.geometry.any(), *second=&b.geometry.any();
            PxCache cache;
            points.count=0;scratch.used=0;
            const bool ok=immediate::PxGenerateContacts(&first,&second,&a.pose,&b.pose,&cache,1,
                points,PxMax(distance,1.e-7f),.01f,1.f,scratch);
            require(ok&&!points.overflow,Simulation);
            w.room(1+7*points.count);
            w.number(float(points.count));
            for(PxU32 j=0;j<points.count;++j){
                const auto& p=points.values[j];
                w.vector(p.normal);w.vector(p.position);w.number(p.separation);
            }
        }
        r.end();
    }

    Filter filters;
    Listener listener;
    Modifier modifier;
    Handle<PxScene> scene;
    std::unordered_map<PxU32,Actor> actors;
#include "chain-actions.inl"
    std::unordered_map<PxU32,Collider> colliders;
    std::unordered_map<PxU32,Connection> joints;
#ifdef POLYSPECS_VEHICLES
    Vehicles vehicles;
#endif
    size_t dynamics=0;
    bool improvedFriction=false;
    std::uint64_t batch=0;

    std::vector<PxU32> regions;
    void rebuildRegions(Reader& r){
        const auto lo=r.vector(),hi=r.vector();
        const PxU32 count=r.index(16,1);
        r.end();
        require(scene&&hi.x>lo.x&&hi.y>lo.y&&hi.z>lo.z);
        if(scene->getBroadPhaseType()!=PxBroadPhaseType::eMBP)return;
        for(auto id:regions)require(scene->removeBroadPhaseRegion(id),BadShape);
        regions.clear();
        regions.reserve(count*count);
        const float dx=(hi.x-lo.x)/count,dz=(hi.z-lo.z)/count;
        for(PxU32 z=0;z<count;++z)for(PxU32 x=0;x<count;++x){
            PxBroadPhaseRegion region;
            region.bounds=PxBounds3(PxVec3(lo.x+dx*x,lo.y,lo.z+dz*z),
                PxVec3(x+1<count?lo.x+dx*(x+1):hi.x,hi.y,z+1<count?lo.z+dz*(z+1):hi.z));
            region.userData=nullptr;
            auto id=scene->addBroadPhaseRegion(region,true);
            require(id!=0xffffffffu,Limit);
            regions.push_back(id);
        }
    }
    void patchFriction(Reader& r){
        const bool improved=r.index(1)!=0;r.end();
        require(scene!=nullptr);
        if(improved==improvedFriction)return;
        for(auto& [_,c]:colliders){
            PxMaterial* material=nullptr;
            require(c.sample->getMaterials(&material,1)==1&&material,BadShape);
            material->setFlag(PxMaterialFlag::eIMPROVED_PATCH_FRICTION,improved);
        }
        improvedFriction=improved;
    }
    void initialize(Reader& r){
        require(!scene);
        PxSceneDesc desc(service->physics->getTolerancesScale());
        desc.cpuDispatcher=&service->dispatcher;
        desc.simulationEventCallback=&listener;
        desc.contactModifyCallback=&modifier;
        desc.ccdContactModifyCallback=&modifier;
        desc.gravity=r.vector();
        desc.bounceThresholdVelocity=r.number(.0001f,1e6f);
        const auto flags=r.index(383),friction=r.index(2);
        const bool detailed=!r.data.empty()&&r.index(1);
        r.end();
        filters.contactPairs=(flags>>5)&3;
        listener.detailed=filters.detailed=detailed;
        if(flags&128)desc.broadPhaseType=PxBroadPhaseType::eSAP;
        if(flags&256)desc.broadPhaseType=PxBroadPhaseType::eMBP;
        const Filter* rules=&filters;
        desc.filterShader=filter;
        desc.filterShaderData=&rules;
        desc.filterShaderDataSize=sizeof(rules);
        desc.flags|=PxSceneFlag::eENABLE_CCD;
        if(flags&1)desc.flags|=PxSceneFlag::eENABLE_ENHANCED_DETERMINISM;
        if(flags&2)desc.flags|=PxSceneFlag::eADAPTIVE_FORCE;
        if(flags&4)desc.flags&=~PxSceneFlag::eENABLE_PCM;
        if(flags&8)desc.solverType=PxSolverType::eTGS;
        improvedFriction=(flags&16)!=0;
        desc.frictionType=PxFrictionType::Enum(friction);
        desc.kineKineFilteringMode=PxPairFilteringMode::eKEEP;
        desc.staticKineFilteringMode=PxPairFilteringMode::eKEEP;
        require(desc.isValid(),BadMessage);
        scene.reset(checked(service->physics->createScene(desc)));
    }
    Actor& get(PxU32 id) {
        auto it=actors.find(id);
        require(it!=actors.end(),Missing);
        return it->second;
    }
    void setActor(Reader& r) {
        require(scene!=nullptr);
        const PxU32 id=r.id(),kind=r.index(2);
        const auto pose=r.pose();
        const PxU32 constraints=r.index(126),gravity=r.index(1),ccd=r.index(3);
        const auto drag=r.number(0),spinDrag=r.number(0);
        const auto maxVelocity=r.number(0),maxSpin=r.number(0),depenetration=r.number(0);
        const auto sleep=r.number(0);
        const auto positionIterations=r.index(255,1),velocityIterations=r.index(255,1);
        const auto mass=r.number(.000001f);
        // Bit 2 keeps the supplied tensor unmasked on versions that
        // apply rotation constraints after manual mass configuration.
        const auto custom=r.index(7);
        require(custom<=3||custom==7);
        const auto com=r.vector(),inertia=r.vector(0);
        const auto frame=r.rotation();
        r.end();
        const bool dynamic=kind!=0;
        auto it=actors.find(id);
        const bool created=it==actors.end();
        if(created){
            require(actors.size()<maxActors,Limit);
            Actor a;
            if(dynamic){
                a.body=checked(service->physics->createRigidDynamic(pose));a.actor.reset(a.body);
            }else a.actor.reset(checked(service->physics->createRigidStatic(pose)));
            a.actor->userData=handle(id);
            it=actors.emplace(id,std::move(a)).first;
            if(dynamic)++dynamics;
        }
        auto& a=it->second;
        require(!a.link&&(a.body!=nullptr)==dynamic);
        if(auto* body=a.body){
            const bool kinematic=kind==2;
#ifdef POLYSPECS_VEHICLES
            if(kinematic)vehicles.active.erase(id);
#endif
            if(!kinematic&&a.kinematic){
                for(auto& [_,c]:colliders)
                    if(c.parent==id)require(!concave(c.sample->getGeometryType()),BadShape);
            }
            PxRigidBodyFlags flags;
            if(kinematic)flags|=PxRigidBodyFlag::eKINEMATIC;
            if(!kinematic&&(ccd==1||ccd==2))flags|=PxRigidBodyFlag::eENABLE_CCD;
            if(ccd==3)flags|=PxRigidBodyFlag::eENABLE_SPECULATIVE_CCD;
            body->setRigidBodyFlags(flags);
            a.kinematic=kinematic;
            body->setActorFlag(PxActorFlag::eDISABLE_GRAVITY,!gravity);
            body->setRigidDynamicLockFlags(PxRigidDynamicLockFlags(PxU8((constraints&14)>>1)));
            a.rotationLocks=constraints&112;
            // A constrained Rigidbody still uses static and dynamic friction,
            // but Unity does not carry its patch anchors across solver ticks.
            // Shape materials are private, so updates also cover compounds
            // without changing the behavior of a shared Unity asset.
            if(a.constrained!=(constraints!=0)){
                a.constrained=constraints!=0;
                for(auto& [_,c]:colliders)if(c.parent==id){
                    PxMaterial* material=nullptr;
                    require(c.sample->getMaterials(&material,1)==1&&material,BadShape);
                    material->setFlag(PxMaterialFlag::eDISABLE_STRONG_FRICTION,a.constrained);
                }
            }
            body->setLinearDamping(drag);
            body->setAngularDamping(spinDrag);
            body->setMaxLinearVelocity(maxVelocity);
            body->setMaxAngularVelocity(maxSpin);
            body->setMaxDepenetrationVelocity(depenetration);
            body->setSleepThreshold(sleep);
            body->setSolverIterationCounts(positionIterations,velocityIterations);
            a.mass=mass;a.customization=custom;a.com=com;a.inertia=inertia;a.inertiaFrame=frame;
            a.dirty=true;
        }else if(!created)a.actor->setGlobalPose(pose);
        if(created)scene->addActor(*a.actor);
    }
    void removeShape(PxU32 id) {
        auto i=colliders.find(id);
        if(i==colliders.end())return;
        auto& a=get(i->second.parent);
        a.shapeOwner()->detachShape(*i->second.sample);
        a.dirty=true;
        filters.rules.erase(id);
        colliders.erase(i);
    }
    void removeActor(PxU32 id) {
        const auto it=actors.find(id);
        if(it==actors.end())return;
        const auto key=it->second.root;
        if(!key){eraseActor(id);return;}
        auto& tree=chain(key);
        for(const auto& link:tree.links)eraseActor(link.id);
        chains.erase(key);
    }
    void eraseActor(PxU32 id) {
#ifdef POLYSPECS_VEHICLES
        vehicles.active.erase(id);
#endif
        auto it=actors.find(id);
        if(it==actors.end())return;
        for(auto i=joints.begin();i!=joints.end();){
            if(i->second.a==id||i->second.b==id)i=joints.erase(i);
            else ++i;
        }
        for(auto i=colliders.begin();i!=colliders.end();){
            if(i->second.parent==id){filters.rules.erase(i->first);i=colliders.erase(i);}
            else ++i;
        }
        if(it->second.body)--dynamics;
        actors.erase(it);
    }
    void setShape(Reader& r) {
        const PxU32 id=r.id(),parent=r.id(),trigger=r.index(1),layer=r.index(31),mask=r.mask(),ccd=r.index(27);
        require(!(ccd&4u));
        const PxU32 include=r.mask(),exclude=r.mask();
        const int priority=int(r.number(-16777215.f,16777215.f));
        const float offset=r.number(.000001f,1e5f);
        const auto stat=r.number(0,1e5f),friction=r.number(0,1e5f),bounce=r.number(0,1);
        const auto mixFriction=r.index(3),mixBounce=r.index(3);
        const auto g=geometry(r);
        r.end();
        auto& a=get(parent);
        require(colliders.count(id)||colliders.size()<maxShapes,Limit);
        const bool surface=concave(g.geometry.getType());
        require(!surface||(!trigger&&(!a.moving()||a.kinematic)),BadShape);
        Handle<PxMaterial> mat(checked(service->physics->createMaterial(stat,friction,bounce)));
        constexpr PxCombineMode::Enum mix[]={PxCombineMode::eAVERAGE,PxCombineMode::eMULTIPLY,PxCombineMode::eMIN,PxCombineMode::eMAX};
        mat->setFrictionCombineMode(mix[mixFriction]);
        mat->setRestitutionCombineMode(mix[mixBounce]);
        mat->setFlag(PxMaterialFlag::eIMPROVED_PATCH_FRICTION,improvedFriction);
        mat->setFlag(PxMaterialFlag::eDISABLE_STRONG_FRICTION,a.constrained);
        const auto mode=trigger?PxShapeFlag::eTRIGGER_SHAPE:PxShapeFlag::eSIMULATION_SHAPE;
        // Keep mass properties when Rigidbody.detectCollisions is false.
        // Query flags and the pair filter independently exclude this shape.
        PxShapeFlags flags=mode;
        if(!(ccd&16u))flags|=PxShapeFlag::eSCENE_QUERY_SHAPE;
        Handle<PxShape> shape(checked(service->physics->createShape(g.geometry.any(),*mat,true,flags)));
        shape->userData=handle(id);
        shape->setSimulationFilterData(PxFilterData(1u<<layer,mask,ccd,id));
#ifdef POLYSPECS_VEHICLES
        shape->setQueryFilterData(PxFilterData(1u<<layer,mask,trigger?0:parent,id));
#endif
        shape->setContactOffset(offset);
        shape->setLocalPose(g.pose);
        removeShape(id);
        if(include||exclude)filters.rules[id]=Filter::Rule{include,exclude,priority};
        require(a.shapeOwner()->attachShape(*shape),BadShape);
        colliders.emplace(id,Collider{parent,std::move(shape)});
        a.dirty=true;
    }
    // Only changed state crosses from the script. A body left alone can
    // sleep, and contact caches survive from one simulation tick to the next.
    // Validate a whole frame before the first body mutation. Reject duplicate
    // updates, even if the last one would otherwise overwrite the first.
    void validateUpdates(Reader r,PxU32 updates) {
        ++batch;
        require(updates<=dynamics);
        for(PxU32 i=0;i<updates;i++){
            auto& a=get(r.id());
            require(a.body!=nullptr&&a.updated!=batch);
            a.updated=batch;
            const auto flags=r.index(16383);
            if(flags&1)r.pose();
            if(flags&2)r.vector();
            if(flags&4)r.vector();
            if(flags&8)r.pose();
            for(PxU32 k=0;k<8;k++)if(flags&(64u<<k))r.vector();
        }
        r.end();
    }
    void apply(Reader& r) {
        auto& a=get(r.id());
        const PxU32 flags=r.index(16383);
        auto* body=a.body;
        require(body!=nullptr);
        if(flags&1)body->setGlobalPose(r.pose());
        if(flags&2){auto v=r.vector();if(!a.kinematic)body->setLinearVelocity(v);}
        if(flags&4){auto v=r.vector();if(!a.kinematic)body->setAngularVelocity(v);}
        if(flags&8){
            auto t=r.pose();
            if(a.kinematic)body->setKinematicTarget(t);else body->setGlobalPose(t);
        }
        if(!a.kinematic&&(flags&32))body->wakeUp();
        for(PxU32 i=0;i<8;i++)if(flags&(64u<<i)){
            const auto vec=r.vector();
            if(a.kinematic)continue;
            constexpr PxForceMode::Enum modes[]={PxForceMode::eFORCE,PxForceMode::eIMPULSE,PxForceMode::eVELOCITY_CHANGE,PxForceMode::eACCELERATION};
            if(i&1)body->addTorque(vec,modes[i/2]);
            else body->addForce(vec,modes[i/2]);
        }
        if(!a.kinematic&&(flags&16))body->putToSleep();
    }
    void step(Reader& r,Writer& w,const ContactSink* sink) {
        require(scene!=nullptr);
        const float dt=r.number(0,1);
        const auto gravity=r.vector();
        const auto updates=r.index(maxActors);
        w.room(3+25*dynamics);
        validateUpdates(r,updates);
        if(scene->getGravity()!=gravity)scene->setGravity(gravity);
        for(auto& [_,a]:actors)a.updateMass();
        for(PxU32 i=0;i<updates;++i)apply(r);
        r.end();
        listener.clear();
        if(dt>0){
#ifdef POLYSPECS_VEHICLES
            vehicles.step(dt,gravity);
#endif
            struct Scope {
                Modifier& modifier;
                ~Scope(){modifier.sink=nullptr;}
            } scope{modifier};
            modifier.failed=false;modifier.sink=sink;
            scene->simulate(dt);
            PxU32 error=0;
            require(scene->fetchResults(true,&error)&&!error&&!modifier.failed,Simulation);
        }
        require(!listener.overflow,Limit);
        w.number(float(dynamics));w.number(float(listener.events.size()));w.number(float(listener.broken.size()));
        for(auto& [id,a]:actors)if(auto* b=a.body){
            w.number(float(id));
            const auto pose=b->getGlobalPose(),frame=b->getCMassLocalPose();
            if(dt>0)a.projectSpin(pose.q,frame.q);
            w.pose(pose);
            w.vector(b->getLinearVelocity());w.vector(b->getAngularVelocity());
            w.number(b->isSleeping()?1.f:0.f);
            w.vector(frame.p);w.vector(b->getMassSpaceInertiaTensor());w.rotation(frame.q);
        }
    }
    void contacts(Reader& r,Writer& w) {
        r.end();
        w.room(listener.events.size()*13+listener.broken.size());
        for(const auto& c:listener.events){
            w.number(float(c.a));w.number(float(c.b));w.number(float(c.phase));
            w.vector(c.point);w.vector(c.normal);w.vector(c.impulse);w.number(c.separation);
        }
        for(PxU32 id:listener.broken)w.number(float(id));
    }

    void contactDetails(Reader& r,Writer& w) {
        r.end();
        require(listener.detailed&&listener.details.size()==listener.events.size()&&!listener.overflow);
        w.room(listener.details.size()*15);
        const Listener::Motion silent;
        for(const auto& item:listener.details){
            require(item.group<=listener.motions.size());
            const auto& m=item.group?listener.motions[item.group-1]:silent;
            w.number(float(item.group));w.number(item.point?1.f:0.f);w.number(item.face);
            for(int i=0;i<2;++i){w.vector(m.linear[i]);w.vector(m.angular[i]);}
        }
    }
    void ignore(Reader& r){
        const auto id=r.id(),other=r.id();
        const bool disable=r.index(1)!=0;
        r.end();
        const auto pair=pairId(id,other);
        if(disable){
            require(filters.ignored.size()<65536,Limit);
            filters.ignored.insert(pair);
        }else filters.ignored.erase(pair);
        auto it=colliders.find(id);
        if(it!=colliders.end()){
            auto* shape=it->second.sample.get();
            scene->resetFiltering(*get(it->second.parent).shapeOwner(),&shape,1);
        }
    }
    void mass(Reader& r,Writer& w){
        auto& a=get(r.id());
        const bool axes=!r.data.empty()&&r.index(1);
        r.end();w.room(axes?14:10);
        require(a.moving()!=nullptr);
        a.updateMass();
        const auto center=a.moving()->getCMassLocalPose();
        w.vector(center.p);w.vector(a.moving()->getMassSpaceInertiaTensor());w.rotation(center.q);
        if(axes)w.rotation(a.automaticFrame);
    }
    void joint(Reader& r) {
        const JointSetup s(r);
        auto* a=s.a?get(s.a).moving():nullptr;
        auto* b=s.b?get(s.b).moving():nullptr;
        require((!s.a||a)&&(!s.b||b));
        for(auto id:{s.a,s.b})if(id&&get(id).link)chain(get(id).root).ready();
        auto i=joints.find(s.id);
        if(i==joints.end()||i->second.a!=s.a||i->second.b!=s.b||i->second.kind!=s.kind||
            i->second.joint->getConstraintFlags().isSet(PxConstraintFlag::eBROKEN)){
            require(i!=joints.end()||joints.size()<maxJoints,Limit);
            i=joints.insert_or_assign(s.id,s.create(*service->physics,a,b)).first;
        }
        s.apply(*i->second.joint);
        for(auto id:{s.a,s.b})if(id){
            auto& side=get(id);
            if(side.link)chain(side.root).wake();
            else if(!side.kinematic)side.body->wakeUp();
        }
    }
    void jointResults(Reader& r,Writer& w) {
        r.end();
        w.room(9*joints.size());
        for(const auto& [id,c]:joints){
            auto* j=c.joint.get();
            PxVec3 linear(0),angular(0);
            float angle=0,speed=0;
            if(!j->getConstraintFlags().isSet(PxConstraintFlag::eBROKEN)){
                j->getConstraint()->getForce(linear,angular);
                if(c.kind==JointSetup::Hinge||c.kind==JointSetup::D6){
                    angle=c.kind==JointSetup::Hinge?static_cast<PxRevoluteJoint*>(j)->getAngle():
                        static_cast<PxD6Joint*>(j)->getTwistAngle();
                    // PxJoint::getRelativeAngularVelocity in 4.1 transforms a
                    // direction as a point. Project in world space instead.
                    auto* a=c.a?get(c.a).moving():nullptr;
                    auto* b=c.b?get(c.b).moving():nullptr;
                    auto axis=j->getLocalPose(PxJointActorIndex::eACTOR0).q.getBasisVector0();
                    if(a)axis=a->getGlobalPose().q.rotate(axis);
                    const auto va=a?a->getAngularVelocity():PxVec3(0);
                    const auto vb=b?b->getAngularVelocity():PxVec3(0);
                    speed=axis.dot(vb-va);
                }
            }
            w.number(float(id));w.vector(linear);w.vector(angular);
            w.number(angle);w.number(speed);
        }
    }
    void dispatch(Reader& r,Writer& w,const ContactSink* sink) {
        switch(r.index()) {
            case 0:r.end();w.number(412);break;
            case 1:upload(r);break;
            case 2:penetration(r,w);break;
            case 3:closest(r,w);break;
            case 4:sweep(r,w);break;
            case 5:overlap(r,w);break;
            case 6:retireMesh(r,w);break;
            case 7:uploadHeightField(r);break;
            case 8:raycast(r,w);break;
            case 9:generate(r,w);break;
            case 10:initialize(r);break;
            case 11:setActor(r);break;
            case 12:setShape(r);break;
            case 13:{auto id=r.id();r.end();removeShape(id);break;}
            case 14:{auto id=r.id();r.end();removeActor(id);break;}
            case 15:ignore(r);break;
            case 16:mass(r,w);break;
            case 17:{
                const auto threshold=r.number(.0001f,1e6f);
                r.end();require(scene!=nullptr);
                scene->setBounceThresholdVelocity(threshold);break;
            }
            case 18:patchFriction(r);break;
            case 19:rebuildRegions(r);break;
            case 20:step(r,w,sink);break;
            case 21:contacts(r,w);break;
            case 22:contactDetails(r,w);break;
            case 23:r.end();listener.release();decltype(modifier.buffer){}.swap(modifier.buffer);break;
            case 24:
                if(!character)character=std::make_unique<CharacterQuery>(*service->physics,service->dispatcher);
                character->move(r,w,[this](Reader& input){return geometry(input);});
                break;
            case 50:createChain(r);break;
            case 51:attachChain(r,w);break;
            case 55:changeDrive(r);break;
            case 52:setChain(r);break;
            case 53:sampleChain(r,w);break;
            case 54:deriveChain(r,w);break;
            case 56:loadLink(r);break;
            case 57:linkVelocity(r);break;
            case 30:joint(r);break;
            case 31:{auto id=r.id();r.end();joints.erase(id);break;}
            case 32:jointResults(r,w);break;
#ifdef POLYSPECS_VEHICLES
            case 40:{
                require(scene!=nullptr);
                auto id=r.id();
                vehicles.configure(r,w,*service->physics,*scene,filters,get(id),id);
                break;
            }
            case 41:{auto id=r.id();r.end();vehicles.active.erase(id);break;}
            case 42:vehicles.find(r.id()).control(r);break;
            case 43:{auto id=r.id();r.end();vehicles.find(id).sample(w);break;}
#endif
            default:throw Unsupported;
        }
    }
};

World::World()=default;
World::~World()=default;
int World::execute(std::span<const std::uint8_t> input,std::span<std::uint8_t> output,const ContactSink* sink) noexcept {
    if(active)return Simulation;
    struct Scope {bool& busy;~Scope(){busy=false;}} scope{active};
    active=true;
    if(input.size()%4 || output.size()%4 || input.empty() || input.size()>maxHeightPacket) return BadMessage;
    try {
        Reader r{input};Writer w{output};
        if(input.size()>16*1024*1024 && r.index()!=7)return BadMessage;
        if(input.size()==4 && r.index()==99){state.reset();return 0;}
        r.data=input;
        if(!state)state=std::make_unique<State>();
        state->dispatch(r,w,sink);
        return static_cast<int>((output.size()-w.data.size())/4);
    } catch (Error code) {
        return code;
    } catch (...) {
        return Internal;
    }
}
} // namespace ps
