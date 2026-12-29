// Maps each item type to the function that builds its 3D model. Register a new type here.
import { buildCad } from './cad.js';
import { buildConveyor } from './conveyor.js';
import { buildCustom } from './custom.js';
import { buildLinear } from './linear.js';
import { buildAircyl, buildAngle, buildBearing, buildBelt, buildCaster, buildCoupling, buildCup, buildFence, buildFoot, buildGripper, buildGuide, buildProfile, buildScrew, buildServo } from './mech.js';
import { buildPart } from './part.js';
import { buildProduct } from './product.js';
import { buildRotary } from './rotary.js';
import { buildPusher, buildSensor } from './sensor.js';
import { buildArm, buildBase, buildPost } from './structure.js';
import { buildCamera, buildLight } from './vision.js';

export const BUILD = { conveyor: buildConveyor, rotary: buildRotary, linear: buildLinear, base: buildBase, post: buildPost, arm: buildArm,
  profile: buildProfile, angle: buildAngle, foot: buildFoot, caster: buildCaster, fence: buildFence, guide: buildGuide, screw: buildScrew, servo: buildServo, coupling: buildCoupling, bearing: buildBearing, belt: buildBelt, aircyl: buildAircyl, gripper: buildGripper, cup: buildCup,
  camera: buildCamera, light: buildLight, product: buildProduct, sensor: buildSensor, pusher: buildPusher, part: buildPart, custom: buildCustom, cad: buildCad };
