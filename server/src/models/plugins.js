/**
 * Shared schema behaviour.
 *
 * This is applied explicitly by each schema (`schema.plugin(apiJsonPlugin)`)
 * rather than registered globally with `mongoose.plugin()`. A global plugin
 * only reaches schemas compiled *after* it is registered, which made the
 * behaviour depend on module import order - and in the first version of this
 * project it silently did nothing, leaking `passwordHash` into the register
 * response. A test caught it; being explicit means load order cannot break it
 * again.
 */

/** @param {import('mongoose').Schema} schema */
export function apiJsonPlugin(schema) {
  schema.set('toJSON', {
    virtuals: true,
    versionKey: false,
    transform(_doc, ret) {
      if (ret._id) {
        ret.id = String(ret._id);
        delete ret._id;
      }
      // Belt and braces: `select: false` keeps the hash out of most queries,
      // this guarantees it can never be serialised even when it is loaded.
      delete ret.passwordHash;
      return ret;
    },
  });
}
