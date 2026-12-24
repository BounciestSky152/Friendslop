import mansion from './mansion.js';
import museum from './museum.js';
import cruise from './cruise.js';
import casino from './casino.js';

export const VENUES = [mansion, museum, cruise, casino];
export const venueById = (id) => VENUES.find((v) => v.id === id) || mansion;
