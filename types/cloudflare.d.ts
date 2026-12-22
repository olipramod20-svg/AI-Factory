declare module "cloudflare:workers" {
  export const env: import("../lib/db/types").Bindings;
}