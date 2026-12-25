// Maps each item type to the function that builds its 3D model. Register a new type here.
import { buildCad } from './cad.js';
import { buildConveyor } from './conveyor.js';
import { buildCustom } from './custom.js';
import { buildLinear } from './linear.js';
import { buildPart } from './part.js';
import { buildProduct } from './product.js';
import { buildRotary } from './rotary.js';
import { buildPusher, buildSensor } from './sensor.js';
import { buildArm, buildBase, buildPost } from './structure.js';
import { buildCamera, buildLight } from './vision.js';

export const BUILD = { conveyor: buildConveyor, rotary: buildRotary, linear: buildLinear, base: buildBase, post: buildPost, arm: buildArm, camera: buildCamera, light: buildLight, product: buildProduct, sensor: buildSensor, pusher: buildPusher, part: buildPart, custom: buildCustom, cad: buildCad };
