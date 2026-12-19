// Starts the in-page API for the Claude artifact build (loaded only by that build).
export const startPlatform = async (progress) => (await import('./boot.js')).boot(progress);
