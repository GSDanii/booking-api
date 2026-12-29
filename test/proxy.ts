import { once } from 'node:events';
import { connect, createServer, type Socket } from 'node:net';
import { testDatabase } from './database.js';

// Stands between the app and MySQL so a test can make the database disappear.
export async function startDatabaseProxy() {
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    const database = connect(testDatabase.DB_PORT, testDatabase.DB_HOST);
    for (const socket of [client, database]) {
      sockets.add(socket);
      socket.on('error', () => socket.destroy());
    }
    client.pipe(database).pipe(client);
  });
  server.listen(0, testDatabase.DB_HOST);
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The proxy has no port');

  return {
    port: address.port,
    stop(): void {
      server.close();
      for (const socket of sockets) socket.destroy();
    },
  };
}
