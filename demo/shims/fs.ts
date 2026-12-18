// The preview has no files. Uploads are turned away before they get here.
const nope = async () => {
  throw new Error('Not available in the preview.');
};
export default { existsSync: () => false, promises: { mkdir: async () => {}, rm: async () => {}, writeFile: nope } };
