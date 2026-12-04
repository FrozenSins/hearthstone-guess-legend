/** Tracks durable writes that must succeed before a newer snapshot may be saved. */
export function createPendingWriteBarrier() {
  const pending = new Map<string, Promise<void>>();

  function track(key: string, operation: Promise<void>): Promise<void> {
    if (!key.trim()) throw new Error("Не задан ключ сохраняемой операции.");
    pending.set(key, operation);
    void operation.then(() => {
      if (pending.get(key) === operation) pending.delete(key);
    }, () => {
      // Keep failed writes pending. A newer snapshot must not hide lost progress.
    });
    return operation;
  }

  async function wait(): Promise<void> {
    while (pending.size) {
      const batch = [...pending.entries()];
      await Promise.all(batch.map(([, operation]) => operation));
      for (const [key, operation] of batch) {
        if (pending.get(key) === operation) pending.delete(key);
      }
    }
  }

  return { track, wait, get pendingCount() { return pending.size; } };
}
