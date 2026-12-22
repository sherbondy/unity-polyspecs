// These fields are part of Unity's public API but have no C accessors
// in the pinned solver. Compile as C with the solver's exact build flags.
// Every caller holds an active, validated body in an unlocked world.
#include "body.h"
#include "shape.h"
#include "aabb.h"
#include "joint.h"
#include "box2d/box2d.h"


// Debug drawing follows each broad-phase tree's traversal order. This
// includes proxies with zero category bits and returns the expanded
// proxy bounds, which differ from the tight bounds of the geometry.
typedef struct
{
    void* user;
    void (*visit)(void*,int,const b2AABB*);
    b2World* world;
} psDrawContext;

static bool psVisitShape(int proxyId,uint64_t data,void* opaque)
{
    (void)proxyId;
    psDrawContext* draw=(psDrawContext*)opaque;
    if(data>=(uint64_t)draw->world->fatAABBs.count)return false;
    draw->visit(draw->user,(int)data+1,&draw->world->fatAABBs.data[data]);
    return true;
}

void psCore2DDrawList(b2WorldId id,void* user,void (*visit)(void*,int,const b2AABB*))
{
    b2World* world=b2GetWorldFromId(id);
    psDrawContext context={user,visit,world};
    const b2AABB all={{-B2_HUGE,-B2_HUGE},{B2_HUGE,B2_HUGE}};
    for(int i=0;i<b2_bodyTypeCount;++i)
        b2DynamicTree_OverlapAABBAll(world->broadPhase.trees+i,all,psVisitShape,&context);
}

void psCore2DReadForces(b2BodyId id, b2Vec2* force, float* torque)
{
    b2World* world=b2GetWorld(id.world0);
    b2BodySim* sim=b2GetBodySim(world,b2GetBodyFullId(world,id));
    *force=sim->force;
    *torque=sim->torque;
}

void psCore2DFastRotation(b2BodyId id, int flag)
{
    b2World* world=b2GetWorld(id.world0);
    b2Body* body=b2GetBodyFullId(world,id);
    if(flag)body->flags|=b2_allowFastRotation;
    else body->flags&=~b2_allowFastRotation;
    b2SyncBodyFlags(world,body);
}

static b2Shape* shapeOf(b2ShapeId id)
{
    b2World* world=b2GetWorld(id.world0);
    return b2Array_Get(world->shapes,id.index1-1);
}
void psCore2DMeasures(b2ShapeId id,b2Vec2* center,float* perimeter)
{
    b2Shape* shape=shapeOf(id);
    *center=b2GetShapeCentroid(shape);
    *perimeter=b2GetShapePerimeter(shape);
}
float psCore2DProjected(b2ShapeId id,b2Vec2 axis)
{
    return b2GetShapeProjectedPerimeter(shapeOf(id),axis);
}
b2CastOutput psCore2DCastBox(b2AABB box,b2RayCastInput ray)
{
    b2CastOutput output=b2AABB_RayCast(box,ray.origin,b2MulAdd(ray.origin,ray.maxFraction,ray.translation));
    output.fraction*=ray.maxFraction;
    return output;
}

float psCore2DSpringReaction(b2JointId id)
{
    b2World* world=b2GetWorld(id.world0);
    b2JointSim* sim=b2GetJointSim(world,b2GetJointFullId(world,id));
    switch(sim->type){
        case b2_distanceJoint:return b2DistanceJoint_GetSpringForce(id);
        case b2_prismaticJoint:return world->inv_h*sim->prismaticJoint.springImpulse;
        case b2_revoluteJoint:return world->inv_h*sim->revoluteJoint.springImpulse;
        case b2_wheelJoint:return world->inv_h*sim->wheelJoint.springImpulse;
        default:return 0;
    }
}

void psCore2DSetForce(b2BodyId id,b2Vec2 force)
{
    b2World* world=b2GetWorld(id.world0);
    b2GetBodySim(world,b2GetBodyFullId(world,id))->force=force;
}
void psCore2DSetTorque(b2BodyId id,float torque)
{
    b2World* world=b2GetWorld(id.world0);
    b2GetBodySim(world,b2GetBodyFullId(world,id))->torque=torque;
}

b2CastOutput psCore2DMoverCast(b2ShapeId id,b2Vec2 origin,const b2ShapeCastInput* input)
{
    const b2Transform frame=b2ToRelativeTransform(b2Body_GetTransform(b2Shape_GetBody(id)),origin);
    return b2ShapeCastShape(input,shapeOf(id),frame);
}

b2PlaneResult psCore2DMoverOverlap(b2ShapeId id,b2Vec2 origin,const b2Capsule* mover)
{
    const b2BodyId body=b2Shape_GetBody(id);
    const b2Transform frame=b2ToRelativeTransform(b2Body_GetTransform(body),origin);
    // The solver returns a relative normal but a point local to the fixture.
    b2PlaneResult plane=b2CollideMover(mover,shapeOf(id),frame);
    if(plane.hit)plane.point=b2Body_GetWorldPoint(body,plane.point);
    return plane;
}

void psCore2DCallbacks(b2ShapeId id,int custom,int preContact)
{
    b2Shape* shape=shapeOf(id);
    shape->enableCustomFiltering=custom!=0;
    b2Shape_EnablePreSolveEvents(id,preContact!=0);
}

int psCore2DUnpinned(b2JointId id)
{
    return b2GetJointSimCheckType(id,b2_revoluteJoint)->revoluteJoint.unpinned;
}
void psCore2DSetUnpinned(b2JointId id,int unpinned)
{
    b2RevoluteJoint* joint=&b2GetJointSimCheckType(id,b2_revoluteJoint)->revoluteJoint;
    if(joint->unpinned==(unpinned!=0))return;
    joint->unpinned=unpinned!=0;
    joint->linearImpulse=b2Vec2_zero;
    joint->motorImpulse=joint->springImpulse=joint->lowerImpulse=joint->upperImpulse=0;
}
