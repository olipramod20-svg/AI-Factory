export interface Statement {
  bind(...values: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface Database { prepare(sql: string): Statement; batch?(statements: Statement[]): Promise<unknown> }
export interface ObjectStore {
  get(key: string): Promise<{ body: ReadableStream } | null>;
  put(key: string, value: ReadableStream | ArrayBuffer | string): Promise<unknown>;
  delete(key: string): Promise<unknown>;
}
export interface Bindings {
  DB?: Database; FILES?: ObjectStore; FREE_ONLY_MODE?: string;
  AI?: import("../ai/providers/workers-ai").WorkersAiBinding;
  WORKERS_AI_FREE_PLAN?: string;
  BUILDER_MAX_FILES?: string; BUILDER_STORAGE_BYTES?: string;
}
