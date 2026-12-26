// Optional self-hosting: serves the game and runs its own matchmaking server.
// (The game also works from any static host, using PeerJS's public server.)
import express from 'express';
import { ExpressPeerServer } from 'peer';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 8080;
const app = express();

app.get('/peerconfig.json', (req, res) => res.json({ local: true }));
app.get('/', (req, res) => res.sendFile(path.join(root, 'index.html')));
for (const dir of ['js', 'css', 'vendor', 'assets']) app.use(`/${dir}`, express.static(path.join(root, dir)));
app.get('/manifest.webmanifest', (req, res) => res.sendFile(path.join(root, 'manifest.webmanifest')));

const server = app.listen(port, () => {
  console.log(`\n  TOTALLY ONE GUY is running:  http://localhost:${port}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) console.log(`  On your network:            http://${net.address}:${port}`);
    }
  }
  console.log('\n  Browsers only allow the microphone on https or localhost. For friends elsewhere,');
  console.log('  put this behind an https tunnel, or host the folder on any static https host.\n');
});
app.use('/peer', ExpressPeerServer(server, { path: '/' }));
