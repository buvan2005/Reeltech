'use strict';
/* Vercel serverless entry point: every /api/* request lands here and is
 * handled by the same zero-dependency server used locally. The static
 * frontend in public/ is served by Vercel directly. */
module.exports = require('../server').server;
