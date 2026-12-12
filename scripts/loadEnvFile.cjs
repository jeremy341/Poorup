'use strict';

// The PM2 ecosystem still requires the same CommonJS entry without a compiler.
module.exports = require('../server/typed/loadEnvFile.cjs');
