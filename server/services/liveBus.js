/** In-process events for live pages (the public leaderboard listens for new points). */
const { EventEmitter } = require('events');

const bus = new EventEmitter();
bus.setMaxListeners(2000); // one listener per open leaderboard tab

module.exports = bus;
