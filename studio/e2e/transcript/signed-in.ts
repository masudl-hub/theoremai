/** A host's callback page (`sign-in.spec.ts`): it says the slot in `?slot=` is signed in, then closes. */
import { notifyOAuthComplete } from '@theoremjs/react';

notifyOAuthComplete(new URL(location.href).searchParams.get('slot') ?? '');
globalThis.close();
