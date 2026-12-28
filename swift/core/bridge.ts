/** @module The client core as the Swift package calls it: the script after `start.ts`. */

import * as client from '../../web/src/client/index.ts';

Object.assign(globalThis, { theorem: { client } });
