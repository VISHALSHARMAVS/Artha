import { Worker, MessageChannel, receiveMessageOnPort } from 'node:worker_threads';

// The existing repositories use synchronous transactions. A dedicated worker
// owns the pg connection and keeps every statement on its transaction session.
export class PostgresDatabase {
  private readonly channel = new MessageChannel();
  private readonly signal = new Int32Array(new SharedArrayBuffer(4));
  private readonly worker = new Worker(new URL('./postgres-worker.mjs', import.meta.url), {
    execArgv: [],
    workerData: { port: this.channel.port2, signal: this.signal },
    transferList: [this.channel.port2],
  });

  private query(sql: string, params: unknown[] = []) {
    Atomics.store(this.signal, 0, 0);
    this.channel.port1.postMessage({ sql, params });
    if (Atomics.wait(this.signal, 0, 0, 20000) === 'timed-out') {
      // A lost reply leaves the session's transaction state unknown.
      process.exit(1);
    }
    const result = receiveMessageOnPort(this.channel.port1)!.message;
    if (result.error) throw new Error(result.error);
    return result;
  }

  exec(sql: string) { this.query(sql); }
  prepare(sql: string) {
    let index = 0;
    const query = sql.replace(/\?/g, () => '$' + ++index);
    return {
      get: (...args: unknown[]) => this.query(query, args).rows[0],
      all: (...args: unknown[]) => this.query(query, args).rows,
      run: (...args: unknown[]) => ({ changes: this.query(query, args).count }),
    };
  }
  close() { this.channel.port1.close(); void this.worker.terminate(); }
}

