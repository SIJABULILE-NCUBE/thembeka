// src/ai/qvac.js
// Loads the QVAC SDK only when the AI is actually used.
// The SDK is large (over 2 GB with its native parts), so on small cloud
// servers I install the app without it and run with the code rules only.
// On a laptop, npm install includes it and the AI runs on the device.

let sdk = null;

export async function getQvac() {
  if (!sdk) {
    sdk = await import('@qvac/sdk');
  }
  return sdk;
}

export function isQvacLoaded() {
  return sdk !== null;
}
