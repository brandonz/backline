// Hosts a party from Node so a single simulator can exercise the join path.
// Prints {"code","hostName"} as one JSON line once the party exists, then starts
// the game as soon as a participant named --start-when-joined has joined.
import { parseArgs } from "node:util";
import { io } from "socket.io-client";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://127.0.0.1:3001" },
    name: { type: "string", default: "E2E Host" },
    "start-when-joined": { type: "string" }
  }
});

const socket = io(values.url, { transports: ["websocket"], reconnection: false });

function emitAck(event, payload) {
  return new Promise((resolve, reject) => {
    socket.timeout(5_000).emit(event, payload, (error, response) => {
      if (error) reject(error);
      else if (!response.ok) reject(new Error(`${event} failed: ${response.error.code} ${response.error.message}`));
      else resolve(response.data);
    });
  });
}

function fail(error) {
  console.error(error instanceof Error ? error.message : error);
  socket.close();
  process.exit(1);
}

socket.on("connect_error", fail);
socket.on("party:error", (error) => console.error(`party:error ${error.code}: ${error.message}`));

let started = false;
socket.on("party:state", (party) => {
  const guest = values["start-when-joined"];
  if (!guest || started || party.phase !== "lobby") return;
  if (!party.participants.some((p) => p.name === guest && p.status === "joined")) return;
  started = true;
  emitAck("party:start-game", { excludePending: true }).catch(fail);
});

socket.once("connect", async () => {
  try {
    const session = await emitAck("party:create", {});
    await emitAck("party:set-name", { name: values.name });
    console.log(JSON.stringify({ code: session.code, hostName: values.name }));
  } catch (error) {
    fail(error);
  }
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    socket.close();
    process.exit(0);
  });
}
