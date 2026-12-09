// HQ never uses live updates, so the database client gets this empty stand-in instead of the real
// live-update library: about 15 KB less for the phone to download at start.
/* eslint-disable @typescript-eslint/no-unused-vars */
export class RealtimeClient {
  constructor(_url: string, _opts?: unknown) {}
  setAuth(_token?: string | null) {
    return Promise.resolve();
  }
  channel(): never {
    throw new Error("Live updates are not part of HQ.");
  }
  getChannels() {
    return [];
  }
  removeChannel() {
    return Promise.resolve("ok" as const);
  }
  removeAllChannels() {
    return Promise.resolve([]);
  }
}
