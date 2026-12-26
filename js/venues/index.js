import mansion from './mansion.js';
import museum from './museum.js';
import cruise from './cruise.js';
import casino from './casino.js';
import clubhouse from './clubhouse.js';

export const VENUES = [mansion, museum, cruise, casino]; // where heists happen
export const CLUB = clubhouse;
export const venueById = (id) => (id === CLUB.id ? CLUB : VENUES.find((v) => v.id === id) || mansion);
