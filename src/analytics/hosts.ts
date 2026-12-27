// Keep local development, republished copies and standalone builds out of KittyKit telemetry.
export const kittyKitHost=/^(?:(?:www\.)?kittykit\.app|(?:[a-z0-9-]+\.)?(?:kittykit-direct-trial|kittykit-app)\.pages\.dev)$/.test(location.hostname)
