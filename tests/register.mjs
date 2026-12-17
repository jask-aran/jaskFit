// Let Node load the same extensionless local TypeScript imports as Vite, and JSON imports without the import
// attribute Node otherwise requires (the browser rejects that attribute on Vite's transformed JSON).
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && context.parentURL?.endsWith(".ts") && !/\.\w+$/.test(specifier)) {
      return next(specifier + ".ts", context);
    }
    const resolved = next(specifier, context);
    return resolved.url.endsWith(".json") ? { ...resolved, importAttributes: { type: "json" } } : resolved;
  },
});
