import type { ObjectStore } from "../db/types";
export class ProjectFiles {
  constructor(private store?: ObjectStore) {}
  async read(key: string) {
    if (!this.store) throw new Error("File storage is not configured.");
    return this.store.get(key);
  }
  async write(key: string, value: ReadableStream | ArrayBuffer | string) {
    if (!this.store) throw new Error("File storage is not configured.");
    await this.store.put(key, value);
  }
  async remove(key: string) {
    if (!this.store) throw new Error("File storage is not configured.");
    await this.store.delete(key);
  }
}