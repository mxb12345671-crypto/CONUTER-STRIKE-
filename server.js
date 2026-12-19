
const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: true },
  maxHttpBufferSize: 1e5
});

const rooms = new Map();

// تشغيل ملفات اللعبة
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "MIRAGE Online" });
});

function makeCode() {
  let code;
  do {
    code = crypto.randomBytes(3).toString("hex").toUpperCase();
  } while (rooms.has(code));
  return code;
}

function leaveRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;

  const room = rooms.get(code);
  socket.data.roomCode = null;

  if (!room) return;

  room.delete(socket.id);
  socket.to(code).emit("peer:left", { id: socket.id });

  if (room.size === 0) rooms.delete(code);
}

io.on("connection", socket => {

  socket.on("room:create", callback => {
    leaveRoom(socket);

    const code = makeCode();
    rooms.set(code, new Map([[socket.id, {}]]));

    socket.data.roomCode = code;
    socket.join(code);

    callback?.({ ok: true, code });
    socket.emit("room:joined", { code, peers: [] });
  });

  socket.on("room:join", ({ code } = {}, callback) => {
    code = String(code || "").trim().toUpperCase();

    const room = rooms.get(code);

    if (!room) {
      return callback?.({
        ok: false,
        error: "رمز الغرفة غير صحيح أو انتهت."
      });
    }

    if (socket.data.roomCode === code) {
      return callback?.({ ok: true, code });
    }

    if (room.size >= 2) {
      return callback?.({
        ok: false,
        error: "الغرفة ممتلئة (لاعبان فقط)."
      });
    }

    leaveRoom(socket);

    room.set(socket.id, {});
    socket.data.roomCode = code;
    socket.join(code);

    const peers = [...room.entries()]
      .filter(([id]) => id !== socket.id)
      .map(([id, presence]) => ({ id, presence }));

    callback?.({ ok: true, code });
    socket.emit("room:joined", { code, peers });

    socket.to(code).emit("peer:joined", {
      id: socket.id,
      presence: {}
    });
  });

  socket.on("presence:update", presence => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);

    if (!room || !room.has(socket.id) ||
        !presence || typeof presence !== "object") return;

    const safe = {
      t: presence.t === "b" ? "b" : "r",
      m: presence.m ? 1 : 0,
      x: Number(presence.x) || 0,
      z: Number(presence.z) || 0,
      yw: Number(presence.yw) || 0,
      hp: Math.max(0, Math.min(100, Number(presence.hp) || 0)),
      k: Math.max(0, Number(presence.k) || 0),
      w: presence.w === "m4" ? "m4" : "ak",
      sh: Math.max(0, Number(presence.sh) || 0),
      dc: Math.max(0, Number(presence.dc) || 0),
      lk: typeof presence.lk === "string"
        ? presence.lk.slice(0, 64)
        : null,
      h: Array.isArray(presence.h)
        ? presence.h.slice(-30).map(q => ({
            t: String(q.t || "").slice(0, 64),
            n: Number(q.n) || 0,
            d: Math.max(0, Math.min(100, Number(q.d) || 0))
          }))
        : []
    };

    room.set(socket.id, safe);

    socket.to(code).emit("presence:update", {
      id: socket.id,
      presence: safe
    });
  });

  socket.on("disconnect", () => leaveRoom(socket));
});

const port = process.env.PORT || 3000;

server.listen(port, () => {
  console.log(`MIRAGE Online listening on ${port}`);
});
