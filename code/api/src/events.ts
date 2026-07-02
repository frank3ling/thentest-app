type Listener = (data: any) => Promise<void> | void;
const listeners = new Map<string, Listener[]>();

export const events = {
  on(event: string, listener: Listener) {
    const list = listeners.get(event) || [];
    list.push(listener);
    listeners.set(event, list);
  },
  async emit(event: string, data: any): Promise<void> {
    const list = listeners.get(event) || [];
    for (const listener of list) {
      await listener(data);
    }
  },
};
