import { startProductionRuntime } from './runtimeMain.js';
import { legacyRuntimeBindings } from '../legacyRuntimeBindings.js';

// The JavaScript entry delegates here too, so both existing entry points start
// the same server once and share all startup and shutdown behavior.
startProductionRuntime(legacyRuntimeBindings);
