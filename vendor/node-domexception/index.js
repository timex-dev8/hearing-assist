// fetch-blob (via @google/genai → gaxios → node-fetch) imports the deprecated node-domexception package.
// Node has DOMException built in, so this stand-in hands back the native one and npm stops warning.
module.exports = globalThis.DOMException;
