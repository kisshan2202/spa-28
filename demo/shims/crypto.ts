function randomBytes(n: number) {
  const bytes = new Uint8Array(n);
  globalThis.crypto.getRandomValues(bytes);
  return {
    toString: () => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  };
}
export default { randomBytes, randomUUID: () => globalThis.crypto.randomUUID() };
