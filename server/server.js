const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = 5000;

const users = {}; // socket.id -> { username, room }
const rooms = new Map(); // roomName -> Set of usernames

function getRoomUsers(room) {
  return rooms.has(room) ? Array.from(rooms.get(room)) : [];
}

function getRoomList() {
  return Array.from(rooms.keys());
}

io.on('connection', (socket) => {
  console.log('User  connected:', socket.id);

  // Send current room list on connection
  socket.emit('roomList', getRoomList());

  socket.on('joinRoom', ({ username, room }, callback) => {
    username = username?.trim();
    room = room?.trim();

    if (!username || !room) {
      return callback('Username and room are required.');
    }

    // Create room if it doesn't exist
    if (!rooms.has(room)) {
      rooms.set(room, new Set());
      io.emit('roomList', getRoomList()); // notify all clients about new room
      console.log(`Room created: ${room}`);
    }

    // Check if username is taken in the room
    if (rooms.get(room).has(username)) {
      return callback('Username is taken in this room.');
    }

    // Save user info
    users[socket.id] = { username, room };
    rooms.get(room).add(username);

    socket.join(room);

    // Welcome message to user
    socket.emit('message', {
      username: 'System',
      text: `Welcome to room ${room}, ${username}!`,
      time: new Date().toISOString()
    });

    // Broadcast to others in room
    socket.to(room).emit('message', {
      username: 'System',
      text: `${username} has joined the room.`,
      time: new Date().toISOString()
    });

    // Update user list in room
    io.in(room).emit('roomUsers', getRoomUsers(room));

    callback();
  });

  socket.on('chatMessage', (text) => {
    const user = users[socket.id];
    if (!user) return;

    text = text.trim();
    if (!text) return; // ignore empty messages

    // Basic formatting: **bold**, *italic*, links
    let formattedText = text
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/\*(.+?)\*/g, '<i>$1</i>')
      .replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');

    io.in(user.room).emit('message', {
      username: user.username,
      text: formattedText,
      time: new Date().toISOString()
    });
  });

  socket.on('disconnect', () => {
    const user = users[socket.id];
    if (user) {
      const { username, room } = user;
      rooms.get(room).delete(username);
      if (rooms.get(room).size === 0) {
        rooms.delete(room);
        io.emit('roomList', getRoomList()); // update room list globally
        console.log(`Room deleted: ${room}`);
      } else {
        io.in(room).emit('message', {
          username: 'System',
          text: `${username} has left the room.`,
          time: new Date().toISOString()
        });
        io.in(room).emit('roomUsers', getRoomUsers(room));
      }
      delete users[socket.id];
    }
    console.log('User  disconnected:', socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
