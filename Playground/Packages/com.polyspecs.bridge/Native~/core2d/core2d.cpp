#include "core2d.hpp"
#include "commands.hpp"
#include "packet.hpp"

#include <algorithm>
#include <array>
#include <limits>
#include <mutex>
#include <map>
#include <clipper2/clipper.engine.h>
#include <clipper2/clipper.triangulation.h>
#include <vector>

namespace ps::core2d {
namespace {
// Box2D owns a process-wide table of worlds. Guard allocation only.
// Separate contexts never step or touch the same world.
extern "C" void psCore2DReadForces(b2BodyId,b2Vec2*,float*);
extern "C" int psCore2DUnpinned(b2JointId);
extern "C" void psCore2DSetUnpinned(b2JointId,int);
extern "C" void psCore2DCallbacks(b2ShapeId,int,int);
extern "C" void psCore2DSetTrigger(b2ShapeId,int);
extern "C" void psCore2DSetRule(b2WorldId,unsigned);
extern "C" void psCore2DSetForce(b2BodyId,b2Vec2);
extern "C" void psCore2DSetTorque(b2BodyId,float);
extern "C" void psCore2DFastRotation(b2BodyId,int);
extern "C" void psCore2DDrawList(b2WorldId,void*,void (*)(void*,int,const b2AABB*));

// Low word stores friction. High word stores bounce. Sorting the packed
// pair resolves equal priorities by taking the larger mixing mode.
float combine(float a,uint32_t keyA,float b,uint32_t keyB){
    switch(std::max(keyA,keyB)&7u){
        case 0:return .5f*a+.5f*b;
        case 1:return std::sqrt(a*b);
        case 2:return a*b;
        case 3:return std::min(a,b);
        default:return std::max(a,b);
    }
}
float mixFriction(float a,uint64_t x,float b,uint64_t y){return combine(a,uint32_t(x),b,uint32_t(y));}
float mixBounce(float a,uint64_t x,float b,uint64_t y){return combine(a,uint32_t(x>>32),b,uint32_t(y>>32));}
std::mutex allocation;
using Slots=std::array<uint32_t,B2_MAX_WORLDS>;

#include "fluid.inl"
#include "mover.inl"
int createWorld(Slots& live,Input& r,Output& w){
    auto def=b2DefaultWorldDef();
    def.frictionCallback=mixFriction;def.restitutionCallback=mixBounce;
    def.gravity=r.point();
    def.enableSleep=r.flag();
    def.enableContinuous=r.flag();
    def.restitutionThreshold=r.real(0);
    def.restitutionIterations=r.word();
    def.enableRestitutionPropagation=r.flag();
    def.hitEventThreshold=r.real(0);
    def.contactHertz=r.real(0);
    def.contactDampingRatio=r.real(0);
    def.contactSpeed=r.real(0);
    def.maximumLinearSpeed=r.real(1e-10f);
    const float margin=r.real(0);
    if(!r.done()||def.restitutionIterations<0||def.restitutionIterations>B2_MAX_RESTITUTION_ITERATIONS)return invalid;
    std::lock_guard<std::mutex> lock(allocation);
    auto id=b2CreateWorld(&def);
    if(B2_IS_NULL(id))return capacity;
    live[id.index1-1]=b2StoreWorldId(id);
    b2World_SetContactRecycleDistance(id,margin);
    w.word(live[id.index1-1]);
    return w.count;
}

int createBody(b2WorldId id,Input& r,Output& w){
    auto def=b2DefaultBodyDef();
    auto type=r.word();
    def.position=r.point();
    def.rotation=r.rotation();
    def.linearVelocity=r.point();
    def.angularVelocity=r.real();
    def.linearDamping=r.real(0);
    def.angularDamping=r.real(0);
    def.gravityScale=r.real();
    def.sleepThreshold=r.real(0);
    def.safetyFactor=r.real(0);
    def.motionLocks=r.locks();
    def.enableSleep=r.flag();
    def.isAwake=r.flag();
    def.isBullet=r.flag();
    def.isEnabled=r.flag();
    def.allowFastRotation=r.flag();
    def.enableContactRecycling=r.flag();
    if(type>2||!r.done())return invalid;
    def.type=static_cast<b2BodyType>(type);
    auto body=b2CreateBody(id,&def);
    if(B2_IS_NULL(body))return capacity;
    w.body(body);
    return w.count;
}

int worldValue(Op op,b2WorldId id,Input& r,Output& w){
    switch(op){
        case Op::PairRule:{
            const auto mode=r.word();
            if(!r.done()||mode>3)return invalid;
            psCore2DSetRule(id,mode);
            break;
        }
        case Op::DrawList:{
            const auto bounds=r.flag();
            if(!r.done())return malformed;
            struct Sink{Output& out;bool full;} sink{w,bounds};
            psCore2DDrawList(id,&sink,[](void* user,int index,const b2AABB* box){
                auto& s=*static_cast<Sink*>(user);
                s.out.word(static_cast<uint32_t>(index));
                if(s.full)s.out.box(*box);
            });
            break;
        }
        case Op::WorldBounds:
            if(!r.done())return malformed;
            w.box(b2World_GetBounds(id));break;
        case Op::WorldChecksum:
            if(!r.done())return malformed;
            w.wide(b2World_GetStateHash(id));break;
        case Op::WorldCounters:{
            if(!r.done())return malformed;
            const auto c=b2World_GetCounters(id);
            w.wide(c.byteCount);w.word(c.bodyCount);w.word(c.shapeCount);
            w.word(c.contactCount);w.word(c.awakeContactCount);w.word(c.recycledContactCount);
            w.word(c.jointCount);w.word(c.islandCount);w.word(c.stackUsed);
            w.word(c.staticTreeHeight);w.word(c.treeHeight);w.word(c.taskCount);
            for(int count:c.colorCounts)w.word(count);
            break;
        }
        case Op::WorldPeaks:{
            if(!r.done())return malformed;
            const auto c=b2World_GetMaxCapacity(id);
            w.word(c.staticShapeCount);w.word(c.dynamicShapeCount);
            w.word(c.staticBodyCount);w.word(c.dynamicBodyCount);
            w.word(c.contactCount);w.word(c.arenaByteCount);
            break;
        }
        case Op::WorldTimings:{
            if(!r.done())return malformed;
            const auto p=b2World_GetProfile(id);
            for(float x:{p.step,p.pairs,p.collide,p.solve,p.solverSetup,p.constraints,p.prepareConstraints,
                         p.integrateVelocities,p.warmStart,p.solveImpulses,p.integratePositions,p.relaxImpulses,
                         p.restitution,p.storeImpulses,p.splitIslands,p.transforms,p.sensorHits,p.jointEvents,
                         p.hitEvents,p.refit,p.bullets,p.sleepIslands,p.sensors})w.real(x);
            break;
        }
        case Op::WorldStats:{
            if(!r.done())return malformed;
            auto stats=b2World_GetCounters(id);
            w.word(stats.bodyCount);w.word(stats.shapeCount);w.word(stats.contactCount);
            w.word(stats.jointCount);w.word(stats.islandCount);w.word(b2World_GetAwakeBodyCount(id));
            w.point(b2World_GetGravity(id));w.real(b2World_GetContactRecycleDistance(id));
            w.real(b2World_GetMaxLinearSpeed(id));
            break;
        }
        case Op::Tune:{
            float hertz=r.real(0),damping=r.real(0),speed=r.real(0);
            if(!r.done())return invalid;
            b2World_SetContactTuning(id,hertz,damping,speed);break;
        }
        case Op::CreateBody:return createBody(id,r,w);
        case Op::RestitutionSteps:{
            unsigned value=r.word();
            if(!r.done()||value>B2_MAX_RESTITUTION_ITERATIONS)return invalid;
            b2World_SetRestitutionIterations(id,value);break;
        }
        case Op::WarmStart:case Op::Gravity:case Op::Sleep:case Op::Continuous:case Op::RestitutionThreshold:
        case Op::Propagate:case Op::HitThreshold:case Op::RecycleDistance:case Op::SpeedLimit:{
            auto apply=[&](auto fn,auto value){
                if(!r.done())return int(invalid);
                fn(id,value);return 0;
            };
            switch(op){
                case Op::WarmStart:return apply(b2World_EnableWarmStarting,r.flag());
                case Op::Gravity:return apply(b2World_SetGravity,r.point());
                case Op::Sleep:return apply(b2World_EnableSleeping,r.flag());
                case Op::Continuous:return apply(b2World_EnableContinuous,r.flag());
                case Op::Propagate:return apply(b2World_EnableRestitutionPropagation,r.flag());
                case Op::RestitutionThreshold:return apply(b2World_SetRestitutionThreshold,r.real(0));
                case Op::HitThreshold:return apply(b2World_SetHitEventThreshold,r.real(0));
                case Op::RecycleDistance:return apply(b2World_SetContactRecycleDistance,r.real(0));
                default:return apply(b2World_SetMaxLinearSpeed,r.real(1e-10f));
            }
        }
        default:return unsupported;
    }
    return w.count;
}

// Read pose and velocity as one coherent snapshot. Handles are validated by
// the caller before any native lookup, including those used only for queries.
int bodyValue(Op op,b2BodyId id,Input& r,Output& w){
    auto apply=[&](auto fn,auto value){
        if(!r.done())return int(invalid);
        fn(id,value);return 0;
    };
    switch(op){
        case Op::DestroyBody:
            if(!r.done())return malformed;
            b2DestroyBody(id);return 0;
        case Op::BodyPose:{
            auto transform=b2Body_GetTransform(id);
            w.point(transform.p);w.rotation(transform.q);
            w.point(b2Body_GetLinearVelocity(id));
            w.real(b2Body_GetAngularVelocity(id));
            w.word(b2Body_IsAwake(id));w.word(b2Body_IsEnabled(id));
            break;
        }
        case Op::BodyInfo:{
            auto locks=b2Body_GetMotionLocks(id);
            w.word(b2Body_GetType(id));
            w.word(unsigned(locks.linearX)|(unsigned(locks.linearY)<<1)|(unsigned(locks.angularZ)<<2));
            w.real(b2Body_GetGravityScale(id));w.real(b2Body_GetLinearDamping(id));w.real(b2Body_GetAngularDamping(id));
            w.real(b2Body_GetSleepThreshold(id));w.real(b2Body_GetSafetyFactor(id));
            w.word(b2Body_IsSleepingEnabled(id));w.word(b2Body_IsBullet(id));
            w.word(b2Body_IsContactRecyclingEnabled(id));
            w.word(b2Body_GetShapeCount(id));w.word(b2Body_GetJointCount(id));
            break;
        }
        case Op::BodyBox:w.box(b2Body_ComputeBounds(id));break;
        case Op::BodyMass:
            w.mass(b2Body_GetMassData(id));w.point(b2Body_GetWorldCenter(id));
            w.real(b2Body_GetMinExtent(id));w.real(b2Body_GetMaxExtent(id));
            w.real(b2Body_GetMaxExtentFromOrigin(id));break;
        case Op::SetMass:{
            b2MassData m{};
            m.mass=r.real(0);m.center=r.point();m.rotationalInertia=r.real(0);
            return apply(b2Body_SetMassData,m);
        }
        case Op::RefreshMass:
            if(!r.done())return malformed;
            b2Body_UpdateMassFromShapes(id);return 0;
        case Op::BodyTransform:case Op::TargetPose:{
            auto pos=r.point();auto rot=r.rotation();
            if(op==Op::BodyTransform){
                if(!r.done())return invalid;
                b2Body_SetTransform(id,pos,rot);
            }else{
                float dt=r.real(1e-10f,10);bool wake=r.flag();
                if(!r.done())return invalid;
                b2Body_SetTargetTransform(id,{pos,rot},dt,wake);
            }
            return 0;
        }
        case Op::Velocity:return apply(b2Body_SetLinearVelocity,r.point());
        case Op::Spin:return apply(b2Body_SetAngularVelocity,r.real());
        case Op::ApplyForce:case Op::Impulse:{
            auto force=r.point(),point=r.point();bool wake=r.flag();
            if(!r.done())return invalid;
            if(op==Op::Impulse)b2Body_ApplyLinearImpulse(id,force,point,wake);
            else b2Body_ApplyForce(id,force,point,wake);
            return 0;
        }
        case Op::CenterForce:case Op::CenterImpulse:{
            auto force=r.point();bool wake=r.flag();
            if(!r.done())return invalid;
            if(op==Op::CenterImpulse)b2Body_ApplyLinearImpulseToCenter(id,force,wake);
            else b2Body_ApplyForceToCenter(id,force,wake);
            return 0;
        }
        case Op::Torque:case Op::AngularImpulse:{
            auto amount=r.real();bool wake=r.flag();
            if(!r.done())return invalid;
            if(op==Op::AngularImpulse)b2Body_ApplyAngularImpulse(id,amount,wake);
            else b2Body_ApplyTorque(id,amount,wake);
            return 0;
        }
        case Op::ClearForces:
            if(!r.done())return malformed;
            b2Body_ClearForces(id);return 0;
        case Op::LocalPoint:w.point(b2Body_GetLocalPoint(id,r.point()));break;
        case Op::WorldPoint:w.point(b2Body_GetWorldPoint(id,r.point()));break;
        case Op::LocalVector:w.point(b2Body_GetLocalVector(id,r.point()));break;
        case Op::WorldVector:w.point(b2Body_GetWorldVector(id,r.point()));break;
        case Op::LocalVelocity:w.point(b2Body_GetLocalPointVelocity(id,r.point()));break;
        case Op::WorldVelocity:w.point(b2Body_GetWorldPointVelocity(id,r.point()));break;
        case Op::Awake:return apply(b2Body_SetAwake,r.flag());
        case Op::WakeContacts:
            if(!r.done())return malformed;
            b2Body_WakeTouching(id);return 0;
        case Op::AllowSleep:return apply(b2Body_EnableSleeping,r.flag());
        case Op::EnableBody:{
            bool enable=r.flag();
            if(!r.done())return invalid;
            if(enable)b2Body_Enable(id);else b2Body_Disable(id);
            return 0;
        }
        case Op::BodyGravity:return apply(b2Body_SetGravityScale,r.real());
        case Op::Drag:return apply(b2Body_SetLinearDamping,r.real(0));
        case Op::SpinDrag:return apply(b2Body_SetAngularDamping,r.real(0));
        case Op::SleepThreshold:return apply(b2Body_SetSleepThreshold,r.real(0));
        case Op::SafetyFactor:return apply(b2Body_SetSafetyFactor,r.real(0));
        case Op::MotionLocks:return apply(b2Body_SetMotionLocks,r.locks());
        case Op::Bullet:return apply(b2Body_SetBullet,r.flag());
        case Op::ContactRecycling:return apply(b2Body_EnableContactRecycling,r.flag());
        case Op::BodyType:{
            auto t=r.word();
            if(t>2)return invalid;
            return apply(b2Body_SetType,static_cast<b2BodyType>(t));
        }
        case Op::SetTotalForce:return apply(psCore2DSetForce,r.point());
        case Op::SetTotalTorque:return apply(psCore2DSetTorque,r.real());
        case Op::BodyContactEvents:return apply(b2Body_EnableContactEvents,r.flag());
        case Op::BodyHitEvents:return apply(b2Body_EnableHitEvents,r.flag());
        case Op::ReadForces:{
            b2Vec2 f{};float t;
            psCore2DReadForces(id,&f,&t);
            w.point(f);w.real(t);break;
        }
        case Op::FastRotation:return apply(psCore2DFastRotation,r.flag());
        case Op::BodyShapes:{
            int count=b2Body_GetShapeCount(id);
            std::vector<b2ShapeId> ids(count);
            if(count){
                count=b2Body_GetShapes(id,ids.data(),count);
                for(int i=0;i<count;i++)w.shape(ids[i]);
            }
            break;
        }
        default:return unsupported;
    }
    if(!r.done())return malformed;
    return w.count;
}
// A serialized PolygonGeometry is already ordered. Feeding it back
// through point-cloud welding can rotate the first edge, change contact
// order or erase narrow fixtures constructed by CreateBox.
bool polygon(Input& r,b2Polygon& poly,bool cloud=false){
    const unsigned count=r.word();
    const float radius=r.real(0,1e5f);
    if(count<3||count>B2_MAX_POLYGON_VERTICES)return false;
    b2Hull hull{};
    hull.count=int(count);
    for(unsigned i=0;i<count;++i)hull.points[i]=r.point();
    if(!r.good)return false;
    if(cloud){
        hull=b2ComputeHull(hull.points,hull.count);
        if(hull.count<3||!b2ValidateHull(&hull))return false;
        poly=b2MakePolygon(&hull,radius);
        return true;
    }
    // Explicit vertices must form a strictly convex CCW perimeter. The
    // hull builder's UI-scale slop is not a minimum fixture thickness.
    poly={};
    poly.count=hull.count;
    poly.radius=radius;
    for(unsigned i=0;i<count;++i){
        const unsigned next=(i+1)%count;
        const auto a=hull.points[i];
        const auto direction=b2Normalize(b2Sub(hull.points[next],a));
        for(unsigned k=0;k<count;++k){
            if(k!=i&&k!=next&&!(b2Cross(direction,b2Sub(hull.points[k],a))>0))return false;
        }
        poly.vertices[i]=a;
        poly.normals[i]=b2RightPerp(direction);
    }
    const auto origin=hull.points[0];
    b2Vec2 moment{};
    float area=0;
    for(unsigned i=2;i<count;++i){
        const auto u=b2Sub(hull.points[i-1],origin),v=b2Sub(hull.points[i],origin);
        const float a=0.5f*b2Cross(u,v);
        if(!(a>0))return false;
        area+=a;
        moment=b2MulAdd(moment,a*(1.f/3.f),b2Add(u,v));
    }
    if(!(area>std::numeric_limits<float>::epsilon()))return false;
    poly.centroid=b2MulAdd(origin,1.f/area,moment);
    return true;
}
void emitPolygon(Output& w,const b2Polygon& p){
    w.word(p.count);w.real(p.radius);w.point(p.centroid);
    for(int i=0;i<p.count;i++)w.point(p.vertices[i]);
    for(int i=0;i<p.count;i++)w.point(p.normals[i]);
}
extern "C" b2ShapeId psCore2DClosingEdge(b2BodyId,const b2ShapeDef*,const b2ChainSegment*);
extern "C" bool psCore2DMoveClosingEdge(b2ShapeId,const b2ChainSegment*);
constexpr unsigned closingEdge=0x100u|b2_chainSegmentShape;
bool readEdge(Input& r,b2ChainSegment& edge,bool closing=false){
    edge.ghost1=r.point();edge.segment={r.point(),r.point()};edge.ghost2=r.point();
    edge.chainId=B2_NULL_INDEX;
    return r.good&&(closing||b2Distance(edge.segment.point1,edge.segment.point2)>B2_LINEAR_SLOP);
}
int createShape(b2BodyId id,Input& r,Output& w){
    auto def=b2DefaultShapeDef();
    def.filter=r.filter();def.material=r.material();
    def.density=r.real(0);
    def.isSensor=r.flag();
    def.enableSensorEvents=r.flag();def.enableContactEvents=r.flag();def.enableHitEvents=r.flag();
    def.enableCustomFiltering=r.flag();def.enablePreSolveEvents=r.flag();
    def.invokeContactCreation=r.flag();def.updateBodyMass=r.flag();
    b2ShapeId sid{};
    const auto kind=r.word();
    switch(kind){
        case b2_circleShape:{
            b2Circle c{r.point(),r.real(0,1e5f)};
            if(!r.done())return invalid;
            sid=b2CreateCircleShape(id,&def,&c);break;
        }
        case b2_capsuleShape:{
            b2Capsule c{r.point(),r.point(),r.real(0,1e5f)};
            if(!r.done())return invalid;
            sid=b2CreateCapsuleShape(id,&def,&c);break;
        }
        case b2_segmentShape:{
            b2Segment c{r.point(),r.point()};
            if(!r.done()||b2Distance(c.point1,c.point2)<=B2_LINEAR_SLOP)return invalid;
            sid=b2CreateSegmentShape(id,&def,&c);break;
        }
        case closingEdge:
        case b2_chainSegmentShape:{
            b2ChainSegment edge{};
            if(!readEdge(r,edge,kind==closingEdge)||!r.done())return invalid;
            sid=kind==closingEdge?psCore2DClosingEdge(id,&def,&edge):b2CreateChainSegmentShape(id,&def,&edge);break;
        }
        case b2_polygonShape:{
            b2Polygon poly{};
            if(!polygon(r,poly)||!r.done())return invalid;
            sid=b2CreatePolygonShape(id,&def,&poly);break;
        }
        default:return invalid;
    }
    if(B2_IS_NULL(sid))return invalid;
    w.shape(sid);
    return w.count;
}

int shapeValue(Op op,b2ShapeId id,Input& r,Output& w){
    auto apply=[&](auto fn,auto value){
        if(!r.done())return int(invalid);
        fn(id,value);return 0;
    };
    switch(op){
        case Op::DestroyShape:return apply(b2DestroyShape,r.flag());
        case Op::ShapeInfo:{
            auto f=b2Shape_GetFilter(id);
            w.word(b2Shape_GetType(id));w.body(b2Shape_GetBody(id));
            w.wide(f.categoryBits);w.wide(f.maskBits);w.word(f.groupIndex);
            w.material(b2Shape_GetSurfaceMaterial(id));
            w.real(b2Shape_GetDensity(id));w.word(b2Shape_IsSensor(id));
            w.word(b2Shape_AreSensorEventsEnabled(id));w.word(b2Shape_AreContactEventsEnabled(id));
            w.word(b2Shape_AreHitEventsEnabled(id));break;
        }
        case Op::ShapeMass:w.mass(b2Shape_ComputeMassData(id));break;
        case Op::ShapeBounds:w.box(b2Shape_GetBounds(id));break;
        case Op::SetDensity:{
            float density=r.real(0);bool update=r.flag();
            if(!r.done())return invalid;
            b2Shape_SetDensity(id,density,update);return 0;
        }
        case Op::SetMaterial:{
            auto m=r.material();return apply(b2Shape_SetSurfaceMaterial,&m);
        }
        case Op::SetFilter:return apply(b2Shape_SetFilter,r.filter());
        case Op::ShapeCallbacks:{
            const bool custom=r.flag(),pre=r.flag();
            if(!r.done())return malformed;
            psCore2DCallbacks(id,custom,pre);break;
        }
        case Op::ToggleSensor:return apply(psCore2DSetTrigger,r.flag());
        case Op::SensorEvents:return apply(b2Shape_EnableSensorEvents,r.flag());
        case Op::ContactEvents:return apply(b2Shape_EnableContactEvents,r.flag());
        case Op::HitEvents:return apply(b2Shape_EnableHitEvents,r.flag());
        case Op::TestPoint:w.word(b2Shape_TestPoint(id,r.point()));break;
        case Op::ClosestPoint:w.point(b2Shape_GetClosestPoint(id,r.point()));break;
        case Op::ShapeGeometry:{
            auto t=b2Shape_GetType(id);
            w.word(t);
            switch(t){
                case b2_circleShape:{
                    auto c=b2Shape_GetCircle(id);w.point(c.center);w.real(c.radius);break;
                }
                case b2_capsuleShape:{
                    auto c=b2Shape_GetCapsule(id);w.point(c.center1);w.point(c.center2);w.real(c.radius);break;
                }
                case b2_segmentShape:{
                    auto c=b2Shape_GetSegment(id);w.point(c.point1);w.point(c.point2);break;
                }
                case b2_chainSegmentShape:{
                    auto edge=b2Shape_GetChainSegment(id);
                    w.point(edge.ghost1);w.point(edge.segment.point1);
                    w.point(edge.segment.point2);w.point(edge.ghost2);break;
                }
                case b2_polygonShape:emitPolygon(w,b2Shape_GetPolygon(id));break;
                default:return unsupported;
            }
            break;
        }
        default:return unsupported;
    }
    if(!r.done())return malformed;
    return w.count;
}

// Copy value data while the world's post-step buffers are still valid.
// End events may contain the handle of a shape destroyed since the last
// completed step. Do not dereference either endpoint while collecting them.
void contactId(Output& w,b2ContactId id){
    w.word(id.index1);w.word(id.world0);w.word(id.generation);
}
void emitManifold(Output& w,b2ShapeId aId,b2ShapeId bId,const b2Manifold& m){
    w.point(m.normal);w.real(m.rollingImpulse);w.word(m.pointCount);
    auto a=b2Shape_GetBody(aId),b=b2Shape_GetBody(bId);
    auto originA=b2Body_GetPosition(a),originB=b2Body_GetPosition(b);
    auto centerA=b2Body_GetWorldCenter(a),centerB=b2Body_GetWorldCenter(b);
    for(int i=0;i<m.pointCount;++i){
        const auto& p=m.points[i];
        auto x=b2OffsetPos(centerA,p.anchorA),y=b2OffsetPos(centerB,p.anchorB);
        w.point(b2SubPos(x,originA));w.point(b2SubPos(y,originB));
        w.point(b2OffsetPos(x,b2MulSV(-.5f*p.separation,m.normal)));
        w.point(b2OffsetPos(y,b2MulSV(.5f*p.separation,m.normal)));
        w.real(p.separation);w.real(p.normalImpulse);w.real(p.tangentImpulse);
        w.real(p.totalNormalImpulse);w.real(p.normalVelocity);
        w.real(p.baseSeparation);w.word(p.id);w.word(p.persisted);
    }
}
void contact(Output& w,const b2ContactData& entry){
    contactId(w,entry.contactId);w.shape(entry.shapeIdA);w.shape(entry.shapeIdB);
    emitManifold(w,entry.shapeIdA,entry.shapeIdB,entry.manifold);
}
template<class Item> int contactList(Item id,Input& r,Output& w,
                                     int (*size)(Item),int (*read)(Item,b2ContactData*,int)){
    if(!r.done())return malformed;
    int count=size(id);
    if(count<0||count>262144)return capacity;
    if(!count)return 0;
    std::vector<b2ContactData> items(count);
    int used=read(id,items.data(),count);
    for(int i=0;i<used;++i)contact(w,items[i]);
    return w.count;
}
int overlaps(b2ShapeId id,Input& r,Output& w){
    if(!r.done())return malformed;
    if(!b2Shape_IsSensor(id))return 0;
    int size=b2Shape_GetSensorCapacity(id);
    if(size<=0)return 0;
    std::vector<b2ShapeId> ids(size);
    int count=b2Shape_GetSensorData(id,ids.data(),size);
    for(int i=0;i<count;i++)w.shape(ids[i]);
    return w.count;
}
int eventList(Op op,b2WorldId id,Input& r,Output& w){
    if(!r.done())return malformed;
    if(op==Op::BodyMoves){
        auto batch=b2World_GetBodyEvents(id);
        for(int i=0;i<batch.moveCount;++i){
            const auto& e=batch.moveEvents[i];
            w.body(e.bodyId);w.point(e.transform.p);w.rotation(e.transform.q);
            w.word(e.fellAsleep);
        }
    }else if(op==Op::Sensors){
        auto batch=b2World_GetSensorEvents(id);
        auto emit=[&](auto e,bool begin){
            w.word(begin);w.shape(e.sensorShapeId);w.shape(e.visitorShapeId);
        };
        for(int i=0;i<batch.beginCount;i++)emit(batch.beginEvents[i],true);
        for(int i=0;i<batch.endCount;i++)emit(batch.endEvents[i],false);
    }else{
        auto batch=b2World_GetContactEvents(id);
        if(op==Op::Impacts){
            for(int i=0;i<batch.hitCount;++i){
                const auto& e=batch.hitEvents[i];
                contactId(w,e.contactId);w.shape(e.shapeIdA);w.shape(e.shapeIdB);
                w.point(e.point);w.point(e.normal);w.real(e.approachSpeed);
            }
        }else{
            auto emit=[&](auto e,bool begin){
                w.word(begin);contactId(w,e.contactId);w.shape(e.shapeIdA);w.shape(e.shapeIdB);
            };
            for(int i=0;i<batch.beginCount;i++)emit(batch.beginEvents[i],true);
            for(int i=0;i<batch.endCount;i++)emit(batch.endEvents[i],false);
        }
    }
    return w.count;
}

bool found(b2ShapeId shape,void* context){
    static_cast<Output*>(context)->shape(shape);return true;
}
float hit(b2ShapeId shape,b2Pos p,b2Vec2 normal,float fraction,void* context){
    auto& w=*static_cast<Output*>(context);
    w.shape(shape);w.point(p);w.point(normal);w.real(fraction);
    return 1.f;
}
int castOne(b2ShapeId id,Input& r,Output& w){
    auto origin=r.point(),delta=r.point();
    if(!r.done())return invalid;
    auto x=b2Shape_CastRay(id,origin,delta);
    if(x.hit)hit(id,x.point,x.normal,x.fraction,&w);
    return w.count;
}
int query(Op op,b2WorldId id,Input& r,Output& w){
    if(op==Op::Explosion){
        auto x=b2DefaultExplosionDef();
        x.maskBits=r.wide();x.position=r.point();x.radius=r.real(0,1e5f);
        x.falloff=r.real(0,1e5f);x.impulsePerLength=r.real();
        if(!r.done())return invalid;
        b2World_Explode(id,&x);return 0;
    }
    auto filter=b2DefaultQueryFilter();
    filter.categoryBits=r.wide();filter.maskBits=r.wide();
    auto p=r.point();
    if(op==Op::OverlapBox){
        auto low=r.point(),high=r.point();
        if(!r.done()||low.x>high.x||low.y>high.y)return invalid;
        b2World_OverlapAABB(id,p,{low,high},filter,found,&w);
    }else if(op==Op::CastRay){
        auto delta=r.point();
        if(!r.done())return invalid;
        b2World_CastRay(id,p,delta,filter,hit,&w);
    }else{
        unsigned count=r.word();
        float radius=r.real(0,1e5f);
        if(!count||count>B2_MAX_POLYGON_VERTICES)return invalid;
        b2Vec2 points[B2_MAX_POLYGON_VERTICES];
        for(unsigned i=0;i<count;i++)points[i]=r.point();
        auto delta=op==Op::CastShape?r.point():b2Vec2{};
        if(!r.done())return invalid;
        auto proxy=b2MakeProxy(points,count,radius);
        if(op==Op::CastShape)b2World_CastShape(id,p,&proxy,delta,filter,hit,&w);
        else b2World_OverlapShape(id,p,&proxy,filter,found,&w);
    }
    return w.count;
}

// Wire types follow PhysicsJoint.JointType. Do not cast to b2JointType,
// which also includes constraints without an equivalent Unity API.
int jointCode(b2JointType type){
    switch(type){
        case b2_distanceJoint:return 0;
        case b2_filterJoint:return 1;
        case b2_motorJoint:return 2;
        case b2_prismaticJoint:return 3;
        case b2_revoluteJoint:return 4;
        case b2_weldJoint:return 5;
        case b2_wheelJoint:return 6;
        default:return unsupported;
    }
}

int bodyJoints(b2BodyId id,Input& r,Output& w){
    if(!r.done())return malformed;
    int n=b2Body_GetJointCount(id);
    if(n<=0)return 0;
    if(static_cast<size_t>(n)>w.data.size()/8)return n*2;
    std::vector<b2JointId> ids(n);
    n=b2Body_GetJoints(id,ids.data(),n);
    for(int i=0;i<n;++i)w.joint(ids[i]);
    return w.count;
}

extern "C" float psCore2DSpringReaction(b2JointId id);
int jointStatus(Op op,b2JointId id,Input& r,Output& w){
    switch(op){
        case Op::JointData:{
            if(!r.done())return malformed;
            w.word(jointCode(b2Joint_GetType(id)));
            w.body(b2Joint_GetBodyA(id));w.body(b2Joint_GetBodyB(id));
            w.frame(b2Joint_GetLocalFrameA(id));w.frame(b2Joint_GetLocalFrameB(id));
            w.real(b2Joint_GetForceThreshold(id));w.real(b2Joint_GetTorqueThreshold(id));
            float hertz{},damping{};
            b2Joint_GetConstraintTuning(id,&hertz,&damping);
            w.real(hertz);w.real(damping);w.word(b2Joint_GetCollideConnected(id));
            break;
        }
        case Op::JointSpringReaction:
            if(!r.done())return malformed;
            w.real(psCore2DSpringReaction(id));break;
        case Op::JointPose:
            if(!r.done())return malformed;
            w.point(b2Joint_GetConstraintForce(id));
            w.real(b2Joint_GetConstraintTorque(id));
            w.real(b2Joint_GetLinearSeparation(id));
            w.real(b2Joint_GetAngularSeparation(id));break;
        case Op::DestroyJoint:
            if(!r.done())return malformed;
            b2DestroyJoint(id);break;
        case Op::JointWake:
            if(!r.done())return malformed;
            b2Joint_WakeBodies(id);break;
        case Op::JointAnchorA:case Op::JointAnchorB:{
            auto frame=r.frame();
            if(!r.done())return invalid;
            if(op==Op::JointAnchorA)b2Joint_SetLocalFrameA(id,frame);
            else b2Joint_SetLocalFrameB(id,frame);
            break;
        }
        case Op::JointCollision:{
            bool enable=r.flag();
            if(!r.done())return invalid;
            b2Joint_SetCollideConnected(id,enable);break;
        }
        case Op::JointForceLimit:case Op::JointTorqueLimit:{
            float limit=r.magnitude();
            if(!r.done())return invalid;
            if(op==Op::JointForceLimit)b2Joint_SetForceThreshold(id,limit);
            else b2Joint_SetTorqueThreshold(id,limit);
            break;
        }
        case Op::JointTuning:{
            float hz=r.natural(),damping=r.natural();
            if(!r.done())return invalid;
            b2Joint_SetConstraintTuning(id,hz,damping);break;
        }
        default:return unsupported;
    }
    return w.count;
}

int createJoint(b2WorldId world,Input& r,Output& w){
    auto type=r.word();
    const b2BodyId a=b2LoadBodyId(r.wide()),b=b2LoadBodyId(r.wide());
    if(!r.good||a.index1<1||b.index1<1||a.world0!=world.index1-1||b.world0!=a.world0||
       !b2Body_IsValid(a)||!b2Body_IsValid(b))return stale;
    if(B2_ID_EQUALS(a,b))return invalid;
    b2JointDef base{};
    base.bodyIdA=a;base.bodyIdB=b;
    base.localFrameA=r.frame();base.localFrameB=r.frame();
    base.forceThreshold=r.magnitude();base.torqueThreshold=r.magnitude();
    base.constraintHertz=r.natural();base.constraintDampingRatio=r.natural();
    base.collideConnected=r.flag();
    base.drawScale=1;
    if(!r.good)return invalid;
    b2JointId id{};
    switch(type){
        case 0:{
            auto def=b2DefaultDistanceJointDef();def.base=base;
            def.length=r.positive();
            def.enableSpring=r.flag();
            def.hertz=r.natural();
            def.dampingRatio=r.natural();
            def.lowerSpringForce=r.full();def.upperSpringForce=r.full();
            if(def.lowerSpringForce>def.upperSpringForce)return invalid;
            def.enableMotor=r.flag();
            def.motorSpeed=r.real();
            def.maxMotorForce=r.magnitude();
            def.enableLimit=r.flag();
            def.minLength=r.magnitude();def.maxLength=r.magnitude();
            if(def.minLength>def.maxLength)return invalid;
            if(!r.done())return invalid;
            id=b2CreateDistanceJoint(world,&def);break;
        }
        case 1:{
            auto def=b2DefaultFilterJointDef();def.base=base;
            if(!r.done())return invalid;
            id=b2CreateFilterJoint(world,&def);break;
        }
        case 2:{
            auto def=b2DefaultMotorJointDef();def.base=base;
            def.linearVelocity=r.point();
            def.angularVelocity=r.real();
            def.maxVelocityForce=r.magnitude();
            def.maxVelocityTorque=r.magnitude();
            def.linearHertz=r.natural();
            def.linearDampingRatio=r.natural();
            def.angularHertz=r.natural();
            def.angularDampingRatio=r.natural();
            def.maxSpringForce=r.magnitude();
            def.maxSpringTorque=r.magnitude();
            if(!r.done())return invalid;
            id=b2CreateMotorJoint(world,&def);break;
        }
        case 3:{
            auto def=b2DefaultPrismaticJointDef();def.base=base;
            def.enableSpring=r.flag();
            def.hertz=r.natural();
            def.dampingRatio=r.natural();
            def.targetTranslation=r.real();
            def.enableMotor=r.flag();
            def.motorSpeed=r.real();
            def.maxMotorForce=r.magnitude();
            def.enableLimit=r.flag();
            def.lowerTranslation=r.real();def.upperTranslation=r.real();
            if(def.lowerTranslation>def.upperTranslation)return invalid;
            if(!r.done())return invalid;
            id=b2CreatePrismaticJoint(world,&def);break;
        }
        case 4:{
            auto def=b2DefaultRevoluteJointDef();def.base=base;
            def.enableSpring=r.flag();
            def.hertz=r.natural();
            def.dampingRatio=r.natural();
            def.targetAngle=r.real();
            def.enableMotor=r.flag();
            def.motorSpeed=r.real();
            def.maxMotorTorque=r.magnitude();
            def.enableLimit=r.flag();
            def.lowerAngle=r.real();def.upperAngle=r.real();
            if(def.lowerAngle>def.upperAngle)return invalid;
            const auto unpinned=r.flag();
            if(!r.done())return invalid;
            id=b2CreateRevoluteJoint(world,&def);
            if(B2_IS_NON_NULL(id)&&unpinned)psCore2DSetUnpinned(id,true);
            break;
        }
        case 5:{
            auto def=b2DefaultWeldJointDef();def.base=base;
            def.linearHertz=r.natural();
            def.linearDampingRatio=r.natural();
            def.angularHertz=r.natural();
            def.angularDampingRatio=r.natural();
            if(!r.done())return invalid;
            id=b2CreateWeldJoint(world,&def);break;
        }
        case 6:{
            auto def=b2DefaultWheelJointDef();def.base=base;
            def.enableSpring=r.flag();
            def.hertz=r.natural();
            def.dampingRatio=r.natural();
            def.enableMotor=r.flag();
            def.motorSpeed=r.real();
            def.maxMotorTorque=r.magnitude();
            def.enableLimit=r.flag();
            def.lowerTranslation=r.real();def.upperTranslation=r.real();
            if(def.lowerTranslation>def.upperTranslation)return invalid;
            if(!r.done())return invalid;
            id=b2CreateWheelJoint(world,&def);break;
        }
        default:return unsupported;
    }
    if(B2_IS_NULL(id))return invalid;
    w.joint(id);return w.count;
}

// Separate reads from configuration. The selected solver type comes from
// the joint, never from a caller-supplied cast. Each property update invokes
// just its setter so the solver can keep unrelated warm-start impulses.
int jointSettings(b2JointId id,Input& r,Output& w){
    if(!r.done())return malformed;
    int code=jointCode(b2Joint_GetType(id));
    w.word(code);
    switch(code){
        case 0:{
            w.real(b2DistanceJoint_GetRestLength(id));
            w.word(b2DistanceJoint_IsSpringEnabled(id));
            w.real(b2DistanceJoint_GetSpringHertz(id));
            w.real(b2DistanceJoint_GetSpringDampingRatio(id));
            float lower{},upper{};
            b2DistanceJoint_GetSpringForceRange(id,&lower,&upper);w.real(lower);w.real(upper);
            w.word(b2DistanceJoint_IsMotorEnabled(id));
            w.real(b2DistanceJoint_GetTargetMotorSpeed(id));
            w.real(b2DistanceJoint_GetMaxMotorForce(id));
            w.word(b2DistanceJoint_IsLimitEnabled(id));
            w.real(b2DistanceJoint_GetLowerLimit(id));w.real(b2DistanceJoint_GetUpperLimit(id));
            w.real(b2DistanceJoint_GetCurrentLength(id));
            w.real(b2DistanceJoint_GetCurrentMotorForce(id));
            break;
        }
        case 1:{
            break;
        }
        case 2:{
            w.point(b2MotorJoint_GetLinearVelocity(id));
            w.real(b2MotorJoint_GetAngularVelocity(id));
            w.real(b2MotorJoint_GetMaxVelocityForce(id));
            w.real(b2MotorJoint_GetMaxVelocityTorque(id));
            w.real(b2MotorJoint_GetLinearHertz(id));
            w.real(b2MotorJoint_GetLinearDampingRatio(id));
            w.real(b2MotorJoint_GetAngularHertz(id));
            w.real(b2MotorJoint_GetAngularDampingRatio(id));
            w.real(b2MotorJoint_GetMaxSpringForce(id));
            w.real(b2MotorJoint_GetMaxSpringTorque(id));
            break;
        }
        case 3:{
            w.word(b2PrismaticJoint_IsSpringEnabled(id));
            w.real(b2PrismaticJoint_GetSpringHertz(id));
            w.real(b2PrismaticJoint_GetSpringDampingRatio(id));
            w.real(b2PrismaticJoint_GetTargetTranslation(id));
            w.word(b2PrismaticJoint_IsMotorEnabled(id));
            w.real(b2PrismaticJoint_GetTargetMotorSpeed(id));
            w.real(b2PrismaticJoint_GetMaxMotorForce(id));
            w.word(b2PrismaticJoint_IsLimitEnabled(id));
            w.real(b2PrismaticJoint_GetLowerLimit(id));w.real(b2PrismaticJoint_GetUpperLimit(id));
            w.real(b2PrismaticJoint_GetCurrentTranslation(id));
            w.real(b2PrismaticJoint_GetCurrentSpeed(id));
            w.real(b2PrismaticJoint_GetCurrentMotorForce(id));
            break;
        }
        case 4:{
            w.word(b2RevoluteJoint_IsSpringEnabled(id));
            w.real(b2RevoluteJoint_GetSpringHertz(id));
            w.real(b2RevoluteJoint_GetSpringDampingRatio(id));
            w.real(b2RevoluteJoint_GetTargetAngle(id));
            w.word(b2RevoluteJoint_IsMotorEnabled(id));
            w.real(b2RevoluteJoint_GetTargetMotorSpeed(id));
            w.real(b2RevoluteJoint_GetMaxMotorTorque(id));
            w.word(b2RevoluteJoint_IsLimitEnabled(id));
            w.real(b2RevoluteJoint_GetLowerLimit(id));w.real(b2RevoluteJoint_GetUpperLimit(id));
            w.word(psCore2DUnpinned(id));
            w.real(b2RevoluteJoint_GetCurrentAngle(id));
            w.real(b2RevoluteJoint_GetCurrentSpeed(id));
            w.real(b2RevoluteJoint_GetCurrentMotorTorque(id));
            break;
        }
        case 5:{
            w.real(b2WeldJoint_GetLinearHertz(id));
            w.real(b2WeldJoint_GetLinearDampingRatio(id));
            w.real(b2WeldJoint_GetAngularHertz(id));
            w.real(b2WeldJoint_GetAngularDampingRatio(id));
            break;
        }
        case 6:{
            w.word(b2WheelJoint_IsSpringEnabled(id));
            w.real(b2WheelJoint_GetSpringHertz(id));
            w.real(b2WheelJoint_GetSpringDampingRatio(id));
            w.word(b2WheelJoint_IsMotorEnabled(id));
            w.real(b2WheelJoint_GetTargetMotorSpeed(id));
            w.real(b2WheelJoint_GetMaxMotorTorque(id));
            w.word(b2WheelJoint_IsLimitEnabled(id));
            w.real(b2WheelJoint_GetLowerLimit(id));w.real(b2WheelJoint_GetUpperLimit(id));
            w.real(b2WheelJoint_GetCurrentMotorTorque(id));
            break;
        }
        default:return unsupported;
    }
    return w.count;
}
int configureJoint(b2JointId id,Input& r){
    auto property=r.word();
    auto apply=[&](auto operation,auto value){
        if(!r.done())return int(invalid);
        operation(id,value);return 0;
    };
    auto pair=[&](auto operation,auto get){
        auto lower=(r.*get)(),upper=(r.*get)();
        if(!r.done()||lower>upper)return int(invalid);
        operation(id,lower,upper);return 0;
    };
    switch(jointCode(b2Joint_GetType(id))){
        case 0: // Distance
            switch(property){
                case 0:return apply(b2DistanceJoint_SetRestLength,r.positive());
                case 1:return apply(b2DistanceJoint_EnableSpring,r.flag());
                case 2:return apply(b2DistanceJoint_SetSpringHertz,r.natural());
                case 3:return apply(b2DistanceJoint_SetSpringDampingRatio,r.natural());
                case 4:return pair(b2DistanceJoint_SetSpringForceRange,&Input::full);
                case 5:return apply(b2DistanceJoint_EnableMotor,r.flag());
                case 6:return apply(b2DistanceJoint_SetTargetMotorSpeed,r.real());
                case 7:return apply(b2DistanceJoint_SetMaxMotorForce,r.magnitude());
                case 8:return apply(b2DistanceJoint_EnableLimit,r.flag());
                case 9:return pair(b2DistanceJoint_SetLimits,&Input::magnitude);
                default:return unsupported;
            }
        case 2: // Motor
            switch(property){
                case 0:return apply(b2MotorJoint_SetLinearVelocity,r.point());
                case 1:return apply(b2MotorJoint_SetAngularVelocity,r.real());
                case 2:return apply(b2MotorJoint_SetMaxVelocityForce,r.magnitude());
                case 3:return apply(b2MotorJoint_SetMaxVelocityTorque,r.magnitude());
                case 4:return apply(b2MotorJoint_SetLinearHertz,r.natural());
                case 5:return apply(b2MotorJoint_SetLinearDampingRatio,r.natural());
                case 6:return apply(b2MotorJoint_SetAngularHertz,r.natural());
                case 7:return apply(b2MotorJoint_SetAngularDampingRatio,r.natural());
                case 8:return apply(b2MotorJoint_SetMaxSpringForce,r.magnitude());
                case 9:return apply(b2MotorJoint_SetMaxSpringTorque,r.magnitude());
                default:return unsupported;
            }
        case 3: // Prismatic
            switch(property){
                case 0:return apply(b2PrismaticJoint_EnableSpring,r.flag());
                case 1:return apply(b2PrismaticJoint_SetSpringHertz,r.natural());
                case 2:return apply(b2PrismaticJoint_SetSpringDampingRatio,r.natural());
                case 3:return apply(b2PrismaticJoint_SetTargetTranslation,r.real());
                case 4:return apply(b2PrismaticJoint_EnableMotor,r.flag());
                case 5:return apply(b2PrismaticJoint_SetTargetMotorSpeed,r.real());
                case 6:return apply(b2PrismaticJoint_SetMaxMotorForce,r.magnitude());
                case 7:return apply(b2PrismaticJoint_EnableLimit,r.flag());
                case 8:return pair(b2PrismaticJoint_SetLimits,&Input::scalar);
                default:return unsupported;
            }
        case 4: // Revolute
            switch(property){
                case 0:return apply(b2RevoluteJoint_EnableSpring,r.flag());
                case 1:return apply(b2RevoluteJoint_SetSpringHertz,r.natural());
                case 2:return apply(b2RevoluteJoint_SetSpringDampingRatio,r.natural());
                case 3:return apply(b2RevoluteJoint_SetTargetAngle,r.real());
                case 4:return apply(b2RevoluteJoint_EnableMotor,r.flag());
                case 5:return apply(b2RevoluteJoint_SetTargetMotorSpeed,r.real());
                case 6:return apply(b2RevoluteJoint_SetMaxMotorTorque,r.magnitude());
                case 7:return apply(b2RevoluteJoint_EnableLimit,r.flag());
                case 8:return pair(b2RevoluteJoint_SetLimits,&Input::scalar);
                case 9:return apply(psCore2DSetUnpinned,r.flag());
                default:return unsupported;
            }
        case 5: // Weld
            switch(property){
                case 0:return apply(b2WeldJoint_SetLinearHertz,r.natural());
                case 1:return apply(b2WeldJoint_SetLinearDampingRatio,r.natural());
                case 2:return apply(b2WeldJoint_SetAngularHertz,r.natural());
                case 3:return apply(b2WeldJoint_SetAngularDampingRatio,r.natural());
                default:return unsupported;
            }
        case 6: // Wheel
            switch(property){
                case 0:return apply(b2WheelJoint_EnableSpring,r.flag());
                case 1:return apply(b2WheelJoint_SetSpringHertz,r.natural());
                case 2:return apply(b2WheelJoint_SetSpringDampingRatio,r.natural());
                case 3:return apply(b2WheelJoint_EnableMotor,r.flag());
                case 4:return apply(b2WheelJoint_SetTargetMotorSpeed,r.real());
                case 5:return apply(b2WheelJoint_SetMaxMotorTorque,r.magnitude());
                case 6:return apply(b2WheelJoint_EnableLimit,r.flag());
                case 7:return pair(b2WheelJoint_SetLimits,&Input::scalar);
                default:return unsupported;
            }
        default:return unsupported;
    }
}

// Unity's public rotation functions do not use Box2D's quick angle
// approximation. Keep that error out of authored poses and geometry.
b2Rot makeRotation(float radians){return {std::cos(radians),std::sin(radians)};}
int mathValue(Op op,Input& r,Output& w){
    switch(op){
        case Op::MathAtan2:{
            auto a=r.real();auto b=r.real();
            if(!r.done())return invalid;
            w.real(std::atan2(a,b));break;
        }
        case Op::MathCosSin:{
            auto a=r.real();
            if(!r.done())return invalid;
            w.rotation(makeRotation(a));break;
        }
        case Op::MathSpringDamper:{
            auto a=r.real();auto b=r.real();auto c=r.real();auto d=r.real();auto e=r.real();
            if(!r.done())return invalid;
            w.real(b2SpringDamper(a,b,c,d,e));break;
        }
        case Op::RotateCreateAngle:{
            auto a=r.real();
            if(!r.done())return invalid;
            w.rotation(makeRotation(a));break;
        }
        case Op::RotateGetAngle:{
            auto a=r.rotation();
            if(!r.done())return invalid;
            w.real(std::atan2(a.s,a.c));break;
        }
        case Op::RotateGetRelativeAngle:{
            auto a=r.rotation();auto b=r.rotation();
            if(!r.done())return invalid;
            w.real(std::atan2(a.c*b.s-a.s*b.c,a.c*b.c+a.s*b.s));break;
        }
        case Op::RotateUnwindAngle:{
            auto a=r.real();
            if(!r.done())return invalid;
            w.real(b2UnwindAngle(a));break;
        }
        case Op::RotateIntegrateRotation:{
            auto a=r.rotation();auto b=r.real();
            if(!r.done())return invalid;
            w.rotation(b2IntegrateRotation(a,b));break;
        }
        case Op::RotateLerpRotation:{
            auto a=r.rotation();auto b=r.rotation();auto c=r.real();
            if(!r.done())return invalid;
            w.rotation(b2NLerp(a,b,c));break;
        }
        case Op::RotateAngularVelocity:{
            auto a=r.rotation();auto b=r.rotation();auto c=r.real();
            if(!r.done())return invalid;
            w.real(c>0?b2ComputeAngularVelocity(a,b,1.0f/c):0);break;
        }
        case Op::RotateNormalize:{
            auto a=r.point();
            if(!r.done())return invalid;
            w.rotation(b2NormalizeRot({a.x,a.y}));break;
        }
        case Op::RotateMultiplyRotation:{
            auto a=r.rotation();auto b=r.rotation();
            if(!r.done())return invalid;
            w.rotation(b2MulRot(a,b));break;
        }
        case Op::RotateInverseMultiplyRotation:{
            auto a=r.rotation();auto b=r.rotation();
            if(!r.done())return invalid;
            w.rotation(b2InvMulRot(a,b));break;
        }
        case Op::RotateRotateVector:{
            auto a=r.rotation();auto b=r.point();
            if(!r.done())return invalid;
            w.point(b2RotateVector(a,b));break;
        }
        case Op::RotateInverseRotateVector:{
            auto a=r.rotation();auto b=r.point();
            if(!r.done())return invalid;
            w.point(b2InvRotateVector(a,b));break;
        }
        case Op::RotateRotate:{
            auto a=r.rotation();auto b=r.real();
            if(!r.done())return invalid;
            w.rotation(b2MulRot(a,makeRotation(b)));break;
        }
        case Op::TransformTransformPoint:{
            auto a=r.frame();auto b=r.point();
            if(!r.done())return invalid;
            w.point(b2TransformPoint(a,b));break;
        }
        case Op::TransformInverseTransformPoint:{
            auto a=r.frame();auto b=r.point();
            if(!r.done())return invalid;
            w.point(b2InvTransformPoint(a,b));break;
        }
        case Op::TransformMultiplyTransform:{
            auto a=r.frame();auto b=r.frame();
            if(!r.done())return invalid;
            w.frame(b2MulTransforms(a,b));break;
        }
        case Op::TransformInverseMultiplyTransform:{
            auto a=r.frame();auto b=r.frame();
            if(!r.done())return invalid;
            w.frame(b2InvMulTransforms(a,b));break;
        }
        default:return unsupported;
    }
    return w.count;
}

extern "C" void psCore2DMeasures(b2ShapeId,b2Vec2*,float*);
extern "C" float psCore2DProjected(b2ShapeId,b2Vec2);
extern "C" b2CastOutput psCore2DCastBox(b2AABB,b2RayCastInput);
void emitCast(Output& w,const b2CastOutput& hit){
    w.point(hit.normal);w.point(hit.point);w.real(hit.fraction);w.word(hit.iterations);w.word(hit.hit);
}
bool readCast(Input& r,b2ShapeCastInput& cast){
    unsigned n=r.word();
    cast.proxy.radius=r.real(0,1e5f);
    if(!n||n>B2_MAX_POLYGON_VERTICES)return false;
    cast.proxy.count=n;
    for(unsigned i=0;i<n;i++)cast.proxy.points[i]=r.point();
    cast.translation=r.point();cast.maxFraction=r.real(0,1e5f);cast.canEncroach=r.flag();
    return r.done();
}

struct Geometry {
    uint32_t type=0;
    b2Circle circle{};
    b2Capsule capsule{};
    b2Segment segment{};
    b2Polygon poly{};
    b2ChainSegment edge{};

    bool read(Input& r,bool set=false){
        type=r.word();
        if(set&&type==closingEdge)return readEdge(r,edge,true);
        switch(type){
            case b2_circleShape:circle={r.point(),r.real(0,1e5f)};break;
            case b2_capsuleShape:capsule={r.point(),r.point(),r.real(0,1e5f)};break;
            case b2_segmentShape:
                segment={r.point(),r.point()};
                if(b2Distance(segment.point1,segment.point2)<=B2_LINEAR_SLOP)return false;
                break;
            case b2_polygonShape:return polygon(r,poly);
            case b2_chainSegmentShape:return readEdge(r,edge);
            default:return false;
        }
        return r.good;
    }

    b2ShapeProxy proxy()const{
        switch(type){
            case b2_circleShape:return b2MakeProxy(&circle.center,1,circle.radius);
            case b2_capsuleShape:{
                b2Vec2 p[]={capsule.center1,capsule.center2};return b2MakeProxy(p,2,capsule.radius);
            }
            case b2_segmentShape:{
                b2Vec2 p[]={segment.point1,segment.point2};return b2MakeProxy(p,2,0);
            }
            default:return b2MakeProxy(poly.vertices,poly.count,poly.radius);
        }
    }

    int assign(b2ShapeId id)const{
        switch(type){
            case b2_circleShape:b2Shape_SetCircle(id,&circle);break;
            case b2_capsuleShape:b2Shape_SetCapsule(id,&capsule);break;
            case b2_segmentShape:b2Shape_SetSegment(id,&segment);break;
            case b2_polygonShape:b2Shape_SetPolygon(id,&poly);break;
            case closingEdge:return psCore2DMoveClosingEdge(id,&edge)?0:invalid;
            case b2_chainSegmentShape:b2Shape_SetChainSegment(id,&edge);break;
            default:return unsupported;
        }
        return 0;
    }

    int query(Op op,Input& r,Output& w)const{
        switch(op){
            case Op::GeometryMass:{
                const float density=r.real(0);
                if(!r.done())return invalid;
                switch(type){
                    case b2_circleShape:w.mass(b2ComputeCircleMass(&circle,density));break;
                    case b2_capsuleShape:w.mass(b2ComputeCapsuleMass(&capsule,density));break;
                    case b2_polygonShape:w.mass(b2ComputePolygonMass(&poly,density));break;
                    default:return unsupported;
                }
                break;
            }
            case Op::GeometryBox:{
                auto t=b2MakeWorldTransform(r.frame());
                if(!r.done())return invalid;
                switch(type){
                    case b2_circleShape:w.box(b2ComputeCircleBounds(&circle,t));break;
                    case b2_capsuleShape:w.box(b2ComputeCapsuleBounds(&capsule,t));break;
                    case b2_segmentShape:w.box(b2ComputeSegmentBounds(&segment,t));break;
                    default:w.box(b2ComputePolygonBounds(&poly,t));break;
                }
                break;
            }
            case Op::GeometryPoint:{
                auto p=r.point();
                if(!r.done())return invalid;
                switch(type){
                    case b2_circleShape:w.word(b2PointInCircle(&circle,p));break;
                    case b2_capsuleShape:w.word(b2PointInCapsule(&capsule,p));break;
                    case b2_polygonShape:w.word(b2PointInPolygon(&poly,p));break;
                    default:return unsupported;
                }
                break;
            }
            case Op::GeometryNear:{
                const auto p=r.point();
                if(!r.done())return invalid;
                const auto origin=b2Vec2_zero;
                b2DistanceInput in{proxy(),b2MakeProxy(&origin,1,0),{p,b2Rot_identity},true};
                b2SimplexCache cache{};
                const auto hit=b2ComputeShapeDistance(&in,&cache,nullptr,0);
                w.point(hit.pointA);break;
            }
            case Op::GeometryRay:{
                const b2RayCastInput ray{r.point(),r.point(),r.real(0,1e5f)};
                bool oneSided=r.flag();
                if(!r.done())return invalid;
                switch(type){
                    case b2_circleShape:emitCast(w,b2CastRayCircle(&circle,&ray));break;
                    case b2_capsuleShape:emitCast(w,b2CastRayCapsule(&capsule,&ray));break;
                    case b2_segmentShape:emitCast(w,b2CastRaySegment(&segment,&ray,oneSided));break;
                    default:emitCast(w,b2CastRayPolygon(&poly,&ray));break;
                }
                break;
            }
            case Op::GeometryCast:{
                b2ShapeCastInput cast{};
                if(!readCast(r,cast))return invalid;
                switch(type){
                    case b2_circleShape:emitCast(w,b2CastShapeCircle(&circle,&cast));break;
                    case b2_capsuleShape:emitCast(w,b2CastShapeCapsule(&capsule,&cast));break;
                    case b2_segmentShape:emitCast(w,b2CastShapeSegment(&segment,&cast));break;
                    default:emitCast(w,b2CastShapePolygon(&poly,&cast));break;
                }
                break;
            }
            default:return unsupported;
        }
        return w.count;
    }
};

int queryGeometry(Op op,Input& r,Output& w){
    if(op==Op::BoxRay){
        b2AABB box{r.point(),r.point()};
        const b2RayCastInput ray{r.point(),r.point(),r.real(0,1e5f)};
        if(!r.done()||!b2IsValidAABB(box))return invalid;
        emitCast(w,psCore2DCastBox(box,ray));
        return w.count;
    }
    Geometry g;
    if(!g.read(r))return invalid;
    return g.query(op,r,w);
}

#include "composition.inl"
#include "destruction.inl"

struct PairGeometry {
    Geometry g{};
    b2Transform pose{};
    b2ChainSegment edge{};
    int rank{};
    bool read(Input& r){
        pose=r.frame();
        if(r.flag()){
            rank=4;
            return readEdge(r,edge);
        }
        if(!g.read(r))return false;
        // Segment has priority over polygon in the solver's dispatch table.
        rank=g.type==b2_segmentShape?3:g.type==b2_polygonShape?2:int(g.type);
        return true;
    }
};
b2LocalManifold localPair(const PairGeometry& a,const PairGeometry& b){
    auto x=b2InvMulTransforms(a.pose,b.pose);
    const auto& g=a.g;
    const auto& h=b.g;
    b2SimplexCache cache{};
    switch(5*a.rank+b.rank){
        case 0:return b2CollideCircles(&g.circle,&h.circle,x);
        case 5:return b2CollideCapsuleAndCircle(&g.capsule,&h.circle,x);
        case 6:return b2CollideCapsules(&g.capsule,&h.capsule,x);
        case 10:return b2CollidePolygonAndCircle(&g.poly,&h.circle,x);
        case 11:return b2CollidePolygonAndCapsule(&g.poly,&h.capsule,x);
        case 12:return b2CollidePolygons(&g.poly,&h.poly,x);
        case 15:return b2CollideSegmentAndCircle(&g.segment,&h.circle,x);
        case 16:return b2CollideSegmentAndCapsule(&g.segment,&h.capsule,x);
        case 17:return b2CollideSegmentAndPolygon(&g.segment,&h.poly,x);
        case 20:return b2CollideChainSegmentAndCircle(&a.edge,&h.circle,x);
        case 21:return b2CollideChainSegmentAndCapsule(&a.edge,&h.capsule,x,&cache);
        case 22:return b2CollideChainSegmentAndPolygon(&a.edge,&h.poly,x,&cache);
        default:return {}; // Two zero-thickness segments have no contact manifold.
    }
}
int pairManifold(Input& r,Output& w){
    PairGeometry a{},b{};
    if(!a.read(r)||!b.read(r)||!r.done())return invalid;
    const bool flip=b.rank>a.rank;
    const auto& first=flip?b:a;
    const auto& second=flip?a:b;
    const auto m=localPair(first,second);
    auto normal=b2RotateVector(first.pose.q,m.normal);
    if(flip)normal=b2Neg(normal);
    w.point(normal);w.real(0);w.word(m.pointCount);
    for(int i=0;i<m.pointCount;i++){
        const auto& info=m.points[i];
        auto center=b2TransformPoint(first.pose,info.point);
        w.point(b2Sub(center,a.pose.p));w.point(b2Sub(center,b.pose.p));
        w.point(b2MulAdd(center,-.5f*info.separation,normal));
        w.point(b2MulAdd(center,.5f*info.separation,normal));
        w.real(info.separation);
        for(int j=0;j<5;j++)w.real(0); // Impulses and velocity exist only in a solved contact.
        w.word(info.id);w.word(0);
    }
    return w.count;
}
bool readProxy(Input& r,b2ShapeProxy& proxy){
    auto n=r.word();
    if(!n||n>B2_MAX_POLYGON_VERTICES)return false;
    proxy.count=int(n);proxy.radius=r.real(0,1e5f);
    for(unsigned i=0;i<n;i++)proxy.points[i]=r.point();
    return r.good;
}
b2Sweep sweep(Input& r){return {r.point(),r.point(),r.point(),r.rotation(),r.rotation()};}
int pairQuery(Op op,Input& r,Output& w){
    if(op==Op::PairManifold)return pairManifold(r,w);
    if(op==Op::LineDistance){
        const auto a=r.frame(),b=r.frame();
        const auto p=b2TransformPoint(a,r.point()),q=b2TransformPoint(a,r.point());
        const auto x=b2TransformPoint(b,r.point()),y=b2TransformPoint(b,r.point());
        if(!r.done())return invalid;
        const auto d=b2ComputeSegmentDistance(p,q,x,y);
        w.point(d.closest1);w.point(d.closest2);w.real(d.fraction1);w.real(d.fraction2);w.real(d.distanceSquared);
        return w.count;
    }
    b2ShapeProxy a{},b{};
    if(!readProxy(r,a)||!readProxy(r,b))return invalid;
    if(op==Op::TimeOfImpact){
        const b2TOIInput input{a,b,sweep(r),sweep(r),r.real(0,1)};
        if(!r.done())return invalid;
        const auto t=b2ComputeTimeOfImpact(&input);
        w.word(t.state);w.point(t.point);w.point(t.normal);w.real(t.fraction);
        return w.count;
    }
    const auto x=r.frame(),y=r.frame();
    const auto relative=b2InvMulTransforms(x,y);
    if(op==Op::ProxyDistance){
        const b2DistanceInput input{a,b,relative,r.flag()};
        if(!r.done())return invalid;
        b2SimplexCache cache{};
        const auto d=b2ComputeShapeDistance(&input,&cache,nullptr,0);
        w.point(b2TransformPoint(x,d.pointA));w.point(b2TransformPoint(x,d.pointB));
        w.point(b2RotateVector(x.q,d.normal));w.real(d.distance);
        w.word(d.iterations);w.word(d.simplexCount);
    }else if(op==Op::PairCast){
        const b2ShapeCastPairInput input{a,b,relative,b2InvRotateVector(x.q,r.point()),r.real(0,1e5f),r.flag()};
        if(!r.done())return invalid;
        auto hit=b2CastShape(&input);
        if(hit.hit){
            hit.point=b2TransformPoint(x,hit.point);
            hit.normal=b2RotateVector(x.q,hit.normal);
        }
        emitCast(w,hit);
    }else return unsupported;
    return w.count;
}

}
#include "space.inl"
#include "snapshot.inl"
#include "notify.inl"
struct World::Impl {
    bool locked=false;
    SpatialIndexes indexes;
    SnapshotStore captures;
    Slots live{};
    bool owns(unsigned index) const {return index<live.size()&&live[index]!=0;}
    ~Impl(){
        std::lock_guard<std::mutex> lock(allocation);
        for(auto token:live)if(token)b2DestroyWorld(b2LoadWorldId(token));
    }
    int run(Op op,Input& r,Output& w,ContactSink* sink){
        if(locked&&!duringSolve(op))return unsupported;
        if(sink&&op!=Op::Step)return malformed;
        if(op==Op::Release)return captures.release(r);
        if(op==Op::FloatShapes||op==Op::WindShapes)return fluid::run(op,r,live);
        if(op==Op::WorldLimit){
            if(!r.done())return malformed;
            w.word(B2_MAX_WORLDS);return w.count;
        }
        if(op>=Op::TreeOpen&&op<=Op::TreeCast)return indexes.run(op,r,w);
        if(op>=Op::MathAtan2&&op<=Op::TransformInverseMultiplyTransform)return mathValue(op,r,w);
        if(op>=Op::GeometryMass&&op<=Op::BoxRay)return queryGeometry(op,r,w);
        if(op>=Op::PairManifold&&op<=Op::TimeOfImpact)return pairQuery(op,r,w);
        if(op==Op::HasContact||op==Op::ContactData){
            uint32_t data[]{r.word(),r.word(),r.word()};
            if(!r.done())return malformed;
            const auto id=b2LoadContactId(data);
            const bool valid=owns(data[1])&&id.index1>0&&b2Contact_IsValid(id);
            if(op==Op::HasContact)w.word(valid?1:0);
            else if(valid)contact(w,b2Contact_GetData(id));
            else return stale;
            return w.count;
        }
        if(op==Op::Compose||op==Op::Slice||op==Op::Fragment||op==Op::FragmentMasked){
#if defined(__cpp_exceptions)
            try{return op==Op::Compose?composition::run(r,w):composition::destroy(op,r,w);}catch(const std::exception&){return invalid;}
#else
            return op==Op::Compose?composition::run(r,w):composition::destroy(op,r,w);
#endif
        }
        if(op==Op::Open)return createWorld(live,r,w);
        if(op==Op::PolygonHull||op==Op::CheckedHull){
            b2Polygon poly{};
            if(!polygon(r,poly,true)||!r.done())return op==Op::CheckedHull&&r.done()?0:invalid;
            emitPolygon(w,poly);return w.count;
        }
        if(op>Op::CreateJoint&&op<=Op::JointSpringReaction){
            auto id=b2LoadJointId(r.wide());
            if(!r.good||id.index1<1||!owns(id.world0)||!b2Joint_IsValid(id))return stale;
            if(op==Op::JointSettings)return jointSettings(id,r,w);
            if(op==Op::ConfigureJoint)return configureJoint(id,r);
            return jointStatus(op,id,r,w);
        }
        if(op>Op::CreateShape&&op<Op::OverlapBox){
            auto id=b2LoadShapeId(r.wide());
            if(!r.good||id.index1<1||!owns(id.world0)||!b2Shape_IsValid(id))return stale;
            if(op==Op::SetGeometry){
                Geometry g;
                if(!g.read(r,true)||!r.done())return invalid;
                return g.assign(id);
            }
            if(op==Op::ShapeMeasures){
                if(!r.done())return malformed;
                b2Vec2 center;float length;
                psCore2DMeasures(id,&center,&length);
                w.point(center);w.real(length);return w.count;
            }
            if(op==Op::ShapeProjection){
                const auto axis=r.point();
                if(!r.done())return invalid;
                w.real(psCore2DProjected(id,axis));return w.count;
            }
            if(op==Op::SensorOverlaps)return overlaps(id,r,w);
            if(op==Op::ShapeRay)return castOne(id,r,w);
            if(op==Op::ShapeContacts)return contactList(id,r,w,b2Shape_GetContactCapacity,b2Shape_GetContactData);
            return shapeValue(op,id,r,w);
        }
        if(op>Op::CreateBody&&op<=Op::CreateShape){
            auto id=b2LoadBodyId(r.wide());
            if(!r.good||id.index1<1||!owns(id.world0)||!b2Body_IsValid(id))return stale;
            if(op==Op::CreateShape)return createShape(id,r,w);
            if(op==Op::BodyJoints)return bodyJoints(id,r,w);
            if(op==Op::BodyContacts)return contactList(id,r,w,b2Body_GetContactCapacity,b2Body_GetContactData);
            return bodyValue(op,id,r,w);
        }
        auto token=r.word();
        auto id=b2LoadWorldId(token);
        if(!r.good||!owns(id.index1-1)||live[id.index1-1]!=token)return stale;
        if(op==Op::Close){
            if(!r.done())return malformed;
            std::lock_guard<std::mutex> lock(allocation);
            b2DestroyWorld(id);live[id.index1-1]=0;return 0;
        }
        if(op==Op::Capture||op==Op::Restore||op==Op::ResetWorld)return captures.run(op,id,r,w);
        if(op==Op::Step){
            auto seconds=r.real(0,10);
            auto steps=r.word();
            const unsigned flags=sink?r.word():0;
            if(!r.done()||!steps||steps>1024||flags>3||(sink&&!sink->invoke))return invalid;
            ContactDelivery delivery{sink};
            if(flags&1)b2World_SetCustomFilterCallback(id,ContactDelivery::filter,&delivery);
            if(flags&2)b2World_SetPreSolveCallback(id,ContactDelivery::solve,ContactDelivery::continuous,&delivery);
            locked=true;
            b2World_Step(id,seconds,steps);
            locked=false;
            if(flags&1)b2World_SetCustomFilterCallback(id,nullptr,nullptr);
            if(flags&2)b2World_SetPreSolveCallback(id,nullptr,nullptr,nullptr);
            return delivery.fault?invalid:0;
        }
        if(op==Op::MoveCharacter)return mover::move(id,r,w);
        if(op==Op::CreateJoint)return createJoint(id,r,w);
        if(op==Op::Thresholds){
            if(!r.done())return malformed;
            const auto events=b2World_GetJointEvents(id);
            for(int i=0;i<events.count;++i)w.joint(events.jointEvents[i].jointId);
            return w.count;
        }
        if(op>=Op::BodyMoves&&op<=Op::Sensors)return eventList(op,id,r,w);
        if(op>=Op::OverlapBox&&op<=Op::Explosion)return query(op,id,r,w);
        return worldValue(op,id,r,w);
    }
};

World::World():impl(std::make_unique<Impl>()){}
World::~World()=default;
int World::execute(std::span<const uint8_t> in,std::span<uint8_t> out,ContactSink* sink){
    if(in.size()<4||in.size()%4||out.size()%4||out.size()<4*48||
       in.size()>64*1024*1024||out.size()>64*1024*1024)return malformed;
    Input reader{in};Output writer{out};
    auto op=static_cast<Op>(reader.word());
    return impl->run(op,reader,writer,sink);
}
}
