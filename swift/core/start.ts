/** @module A script of its own, which JavaScriptCore runs before the one with the client core. */

import type { TheoremHost } from './host.ts';
import { install } from './install.ts';

const { theoremHost } = globalThis as { theoremHost?: TheoremHost };
if (!theoremHost) throw new Error('Set the global theoremHost before the core is loaded');
install(theoremHost);
