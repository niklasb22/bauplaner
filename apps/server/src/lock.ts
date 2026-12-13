/** Lese-/Schreibsperre: Uploads und Backups laufen parallel, die Wiederherstellung exklusiv. */
export class ReadWriteLock {
  private readers = 0;
  private writer = false;
  private waiting: (() => void)[] = [];

  get exclusiveActive(): boolean {
    return this.writer;
  }

  async shared<T>(task: () => Promise<T>): Promise<T> {
    while (this.writer) await this.wait();
    this.readers++;
    try {
      return await task();
    } finally {
      this.readers--;
      this.wake();
    }
  }

  async exclusive<T>(task: () => Promise<T>): Promise<T> {
    while (this.writer) await this.wait();
    this.writer = true;
    try {
      while (this.readers > 0) await this.wait();
      return await task();
    } finally {
      this.writer = false;
      this.wake();
    }
  }

  private wait(): Promise<void> {
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  private wake(): void {
    for (const resolve of this.waiting.splice(0)) resolve();
  }
}
